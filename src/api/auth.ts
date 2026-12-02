import type { DataSnapshot, User } from '@/types';
import { request } from './client';

export type GoogleAuthStart =
  | { requiresVerification: false; user: User }
  | { requiresVerification: true; email: string; name: string };

/**
 * Staff authentication (organizers and admins). Guests never sign in — they use private RSVP links.
 * Contract: docs/BACKEND.md → "Authentication".
 */
export const authApi = {
  /** Current session (from the server's session cookie); null when signed out. */
  me: () => request<{ user: User | null }>('/auth/me').then((r) => r.user),
  /** Session identity and scoped workspace in one staff-page reload. */
  bootstrap: () => request<{ user: User | null; workspace: Partial<DataSnapshot> }>('/bootstrap'),
  /** `remember`: the server issues a persistent session cookie (e.g. 30 days) instead of a browser-session cookie. */
  login: (email: string, password: string, remember = false) => request<{ user: User }>('/auth/login', { body: { email, password, remember } }).then((r) => r.user),
  /** New accounts are always organizers. Admin accounts are created on the server. */
  register: (input: { name: string; email: string; password: string; company?: string; jobTitle?: string }) =>
    request<{ user: User }>('/auth/register', { body: input }).then((r) => r.user),
  googleConfig: () => request<{ clientId: string | null }>('/auth/google/config').then((r) => r.clientId),
  googleStart: (credential: string) => request<GoogleAuthStart>('/auth/google/start', { body: { credential } }),
  googleVerify: (input: { credential: string; code: string; company: string; jobTitle?: string }) =>
    request<{ user: User }>('/auth/google/verify', { body: input }).then((r) => r.user),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),
  requestPasswordReset: (email: string) => request<void>('/auth/password/forgot', { body: { email } }),
  resetPassword: (input: { email: string; code: string; password: string }) => request<void>('/auth/password/reset', { body: input }),
  changePassword: (input: { current: string; next: string }) => request<void>('/auth/password/change', { body: input }),
};
