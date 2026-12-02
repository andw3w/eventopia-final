import { create } from 'zustand';
import type { Role, User } from '@/types';
import { useData } from './data';
import { authApi, errorMessage, isApiConfigured } from '@/api';
import type { GoogleAuthStart } from '@/api/auth';
import { bumpAuthEpoch } from '@/api/client';
import { applyWorkspaceBootstrap, dataScope, loadPublicData, loadWorkspace, resetScope } from './sync';

/**
 * Staff sessions (organizers and admins). Guests have NO session — they never sign in; they reach their
 * event info through private RSVP links (/rsvp/:token, /guest/:token).
 *
 * The session lives on the server (an HttpOnly cookie). This store only remembers, in memory, who is
 * signed in for the current page view; on a full reload `restoreSession()` asks the server again.
 */
interface SessionState {
  userId: string | null;
  /** `unknown` until the server has answered (or straight to `signed-out` when no server is configured). */
  status: 'unknown' | 'signed-in' | 'signed-out';
  login: (email: string, password: string, remember?: boolean) => Promise<{ ok: true; user: User } | { ok: false; error: string }>;
  register: (input: { name: string; email: string; password: string; company?: string; jobTitle?: string }) => Promise<{ ok: true; user: User } | { ok: false; error: string }>;
  googleStart: (credential: string) => Promise<
    | { ok: true; result: GoogleAuthStart }
    | { ok: false; error: string }
  >;
  googleVerify: (input: { credential: string; code: string; company: string; jobTitle?: string }) => Promise<
    | { ok: true; user: User }
    | { ok: false; error: string }
  >;
  logout: () => Promise<void>;
}

export const homeFor = (role: Role) => (role === 'admin' ? '/admin' : role === 'organizer' ? '/organizer' : '/guest/access');
export const isStaff = (u: Pick<User, 'role'> | null | undefined): u is User => !!u && u.role !== 'participant';

/** Put the signed-in user into the store and (unless told otherwise) load their workspace. */
async function startSession(user: User, workspace: boolean | (() => boolean) = true) {
  bumpAuthEpoch();
  const { users, hydrate } = useData.getState();
  hydrate({ users: [user, ...users.filter((u) => u.id !== user.id)] });
  useSession.setState({ userId: user.id, status: 'signed-in' });
  if (typeof workspace === 'function' ? workspace() : workspace) await loadWorkspace().catch(() => undefined);
}

export const useSession = create<SessionState>()((set) => ({
  userId: null,
  status: isApiConfigured ? 'unknown' : 'signed-out',
  login: async (email, password, remember = false) => {
    try {
      const user = await authApi.login(email.trim().toLowerCase(), password, remember);
      if (!isStaff(user)) return { ok: false, error: 'Guests don’t sign in — use the link in your invitation email.' };
      if (user.status === 'suspended') return { ok: false, error: 'This account is suspended. Contact the platform administrator.' };
      await startSession(user);
      return { ok: true, user };
    } catch (err) { return { ok: false, error: errorMessage(err) }; }
  },
  register: async (input) => {
    try {
      const user = await authApi.register({ ...input, email: input.email.trim().toLowerCase() });
      await startSession(user);
      return { ok: true, user };
    } catch (err) { return { ok: false, error: errorMessage(err) }; }
  },
  googleStart: async (credential) => {
    try {
      const result = await authApi.googleStart(credential);
      if (result.requiresVerification) return { ok: true, result };
      if (!isStaff(result.user)) return { ok: false, error: 'Guests don’t sign in — use the link in your invitation email.' };
      if (result.user.status === 'suspended') return { ok: false, error: 'This account is suspended. Contact the platform administrator.' };
      await startSession(result.user);
      return { ok: true, result };
    } catch (err) { return { ok: false, error: errorMessage(err) }; }
  },
  googleVerify: async (input) => {
    try {
      const user = await authApi.googleVerify(input);
      if (!isStaff(user)) return { ok: false, error: 'Google sign-up did not create an organizer account.' };
      await startSession(user);
      return { ok: true, user };
    } catch (err) { return { ok: false, error: errorMessage(err) }; }
  },
  logout: async () => {
    await authApi.logout().catch(() => undefined);
    bumpAuthEpoch(); // anything still loading for the old session is dropped, not applied
    useData.getState().clearData();
    resetScope();
    set({ userId: null, status: 'signed-out' });
  },
}));

/**
 * On page load: ask the server whether a session cookie is still valid. The workspace is only fetched when the
 * page needs it (a staff page); public pages need no more than who is signed in.
 */
export async function restoreSession({ workspace = true }: { workspace?: boolean | (() => boolean) } = {}) {
  if (!isApiConfigured) return;
  try {
    const wantsWorkspace = typeof workspace === 'function' ? workspace() : workspace;
    if (wantsWorkspace && STAFF_PATH.test(window.location.pathname)) {
      try {
        const result = await authApi.bootstrap();
        if (!STAFF_PATH.test(window.location.pathname)) return;
        if (result.user && isStaff(result.user)) {
          bumpAuthEpoch();
          applyWorkspaceBootstrap(result.user, result.workspace);
          useSession.setState({ userId: result.user.id, status: 'signed-in' });
          return;
        }
        useSession.setState({ status: 'signed-out' });
        return;
      } catch {
        // Compatibility with older backends: fall back to the original two-request restore.
        const user = await authApi.me();
        if (user && isStaff(user)) await startSession(user, workspace);
        else useSession.setState({ status: 'signed-out' });
        return;
      }
    }
    const user = await authApi.me();
    if (user && isStaff(user)) await startSession(user, workspace);
    else useSession.setState({ status: 'signed-out' });
  } catch { useSession.setState({ status: 'signed-out' }); }
}

const STAFF_PATH = /^\/(admin|organizer)(\/|$)/;
/** Pages that load no shared data at all: the sign-in / sign-up screen. */
const NO_DATA_PATH = /^\/(login|signup|forgot-password|reset-password)\/?$/;

/**
 * Load what the current route needs, once:
 *  - first page view: `/auth/me` (session restore) — plus the workspace on staff pages, or the public catalogue on public pages;
 *  - later page changes: only what is missing (the public catalogue when arriving on a public page from a staff
 *    page, the workspace when arriving on a staff page). Nothing on the sign-in screen.
 */
let restored = false;
export function loadRouteData(pathname: string) {
  if (!isApiConfigured) return;
  const staff = STAFF_PATH.test(pathname);
  // Decided when /auth/me answers: the visitor may have moved to a staff page meanwhile.
  if (!restored) { restored = true; void restoreSession({ workspace: () => STAFF_PATH.test(window.location.pathname) }); }
  if (staff) {
    if (useSession.getState().status === 'signed-in' && dataScope() !== 'workspace') void loadWorkspace().catch(() => undefined);
  } else if (!NO_DATA_PATH.test(pathname)) void loadPublicData({ stillWanted: () => !STAFF_PATH.test(window.location.pathname) });
}

export const useCurrentUser = () => {
  const userId = useSession((s) => s.userId);
  return useData((s) => s.users.find((u) => u.id === userId) ?? null);
};
