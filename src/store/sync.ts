import { useEffect, useState } from 'react';
import { dataApi, errorMessage, isApiConfigured } from '@/api';
import { getAuthEpoch, isAbortError, randomId } from '@/api/client';
import { invalidatePublicData } from '@/api/data';
import type { DataSnapshot, User } from '@/types';
import { useData, setServerSync } from './data';
import { toast } from './toast';

/**
 * Keeps the in-memory store in step with the backend. With no backend configured all of this is inert:
 * the store simply stays empty and nothing is sent anywhere.
 *
 * Which shared collections (events, venues, sessions) the store holds depends on the page: the public catalogue on
 * public pages, the staff workspace on /organizer and /admin. `scope` records which one is loaded so a page
 * change only fetches what is missing.
 */
let scope: 'public' | 'workspace' | null = null;
export const dataScope = () => scope;
/** After sign-out the store is empty: the next page loads its data again. */
export const resetScope = () => { scope = null; guestSlices.clear(); };

/** Guest slices merged on this page view; re-applied if the public catalogue is refreshed underneath them. */
const guestSlices = new Map<string, Partial<DataSnapshot>>();
const reapplyGuests = () => guestSlices.forEach((s) => useData.getState().merge(s));

/* ------------------------------------------------------------------ public */
/**
 * Published events (and their venues, sessions and public copy) for the public site. Served from the tab's
 * revalidated copy when it is fresh; otherwise one conditional GET (304 when nothing changed).
 */
export async function loadPublicData(opts: { force?: boolean; signal?: AbortSignal; stillWanted?: () => boolean } = {}) {
  if (!isApiConfigured) return;
  try {
    const { data, changed } = await dataApi.publicData(opts);
    // Don't swap the workspace's collections out from under a staff page the visitor moved to meanwhile.
    if (opts.stillWanted && !opts.stillWanted()) return;
    if (changed || scope !== 'public') { useData.getState().hydrate(data); reapplyGuests(); }
    scope = 'public';
  } catch { /* public pages fall back to their empty states */ }
}

/* ------------------------------------------------------------------ workspace */
let workspaceSeq = 0;
/** Bumped every time a change is sent; a workspace read that started before it may not reflect it. */
let mutationSeq = 0;
/**
 * Everything the signed-in staff member may see. Responses are applied newest-first only: a load that was
 * overtaken by a newer one, by a sign-in/sign-out, or by a change sent while it was on the way is not applied
 * over newer local state (it is fetched again once the pending changes have reached the server).
 */
export async function loadWorkspace(signal?: AbortSignal): Promise<void> {
  if (!isApiConfigured) return;
  for (let tries = 0; ; tries++) {
    const seq = ++workspaceSeq, epoch = getAuthEpoch(), mutations = mutationSeq;
    const data = await dataApi.workspace(signal);
    if (seq !== workspaceSeq || epoch !== getAuthEpoch()) return; // superseded, or a different account now
    if ((mutations !== mutationSeq || pending > 0) && tries < 3) { await settled(); continue; }
    useData.getState().hydrate(data);
    scope = 'workspace';
    return;
  }
}

/** Refresh just the organizer's private message inbox and notifications. */
export async function loadInbox(signal?: AbortSignal): Promise<void> {
  if (!isApiConfigured || scope !== 'workspace') return;
  const epoch = getAuthEpoch();
  const data = await dataApi.inbox(signal);
  if (epoch !== getAuthEpoch() || scope !== 'workspace') return;
  useData.getState().merge(data);
}

/** Apply a staff bootstrap atomically, avoiding a separate session-plus-workspace round trip. */
export function applyWorkspaceBootstrap(user: User, workspace: Partial<DataSnapshot>): void {
  const { users, hydrate } = useData.getState();
  hydrate({ ...workspace, users: [user, ...(workspace.users ?? users).filter((candidate) => candidate.id !== user.id)] });
  scope = 'workspace';
}

/* ------------------------------------------------------------------ guests */
/** The scoped slice for one guest token (RSVP and guest pages). */
export async function loadGuest(token: string, signal?: AbortSignal): Promise<boolean> {
  if (!isApiConfigured) return true;
  if (!token) return false;
  try {
    const slice = await dataApi.guest(token, signal);
    if (signal?.aborted) return false;
    guestSlices.set(token, slice);
    useData.getState().merge(slice);
    return true;
  } catch (err) {
    if (!isAbortError(err)) return false;
    return false;
  }
}

/** Status lookup: merges the matching application (if any) so the page can read it. Returns false if superseded. */
let statusSeq = 0;
export async function loadStatus(reference: string, email: string) {
  if (!isApiConfigured) return true;
  const seq = ++statusSeq;
  try {
    const slice = await dataApi.status(reference, email);
    if (seq !== statusSeq) return false; // a newer lookup was started: never show an older answer over it
    useData.getState().merge(slice);
  } catch { /* neutral "not found" message */ }
  return seq === statusSeq;
}

/** True once a guest token's data has been requested (immediately true with no backend). */
export function useGuestData(token: string) {
  const [ready, setReady] = useState(!isApiConfigured);
  useEffect(() => {
    if (!isApiConfigured) return;
    const ctrl = new AbortController();
    setReady(false);
    // Leaving the page (or opening another token) cancels the request; its answer is never applied.
    loadGuest(token, ctrl.signal).finally(() => { if (!ctrl.signal.aborted) setReady(true); });
    return () => ctrl.abort();
  }, [token]);
  return ready;
}

/* ------------------------------------------------------------------ changes → server */
/**
 * Changes are sent one after another, in the order they were made, so the server applies them in the same order
 * as the screen did (a "create" always lands before the "edit" of the same record). Each carries an idempotency
 * key; a request that never got an answer is retried once with the same key, which the server applies at most once.
 */
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
const waiters: (() => void)[] = [];
/** Resolves when every change sent so far has been answered. */
export const settled = () => (pending === 0 ? Promise.resolve() : new Promise<void>((r) => waiters.push(r)));

/** Actions that can change what the public catalogue shows (events, seats left, turnout). */
const PUBLIC_IMPACT = /^(createEvent|updateEvent|deleteEvent|togglePublish|adminSetEventStatus|saveVenue|deleteVenue|saveSession|deleteSession|updatePlatform|cancelEvent|apply|decideRegistration|cancelRegistration|manualRegister|checkIn|undoCheckIn|bulkDecide|bulkCheckIn)/;

if (isApiConfigured) {
  setServerSync((name, args, result) => {
    mutationSeq++;
    pending++;
    const key = randomId();
    const epoch = getAuthEpoch();
    const send = () => dataApi.action(name, args, result, key);
    const run = queue.then(send, send).then(() => null, (err: unknown) => err ?? new Error('failed'));
    queue = run;
    void run.then(async (err) => {
      if (--pending === 0) waiters.splice(0).forEach((w) => w());
      if (!err) { if (PUBLIC_IMPACT.test(name)) invalidatePublicData(); return; }
      if (epoch !== getAuthEpoch()) return; // signed out meanwhile: nothing to reconcile on this screen
      toast.error('That change wasn’t saved', errorMessage(err));
      // Re-sync so the screen shows what the server has.
      if (scope === 'workspace') await loadWorkspace().catch(() => undefined);
      else await loadPublicData({ force: true });
    });
  });
}
