import type { Activity, DataSnapshot } from '@/types';
import { randomId, request } from './client';

/**
 * Data endpoints. Contract: docs/BACKEND.md → "Data".
 *  - `publicData()`  — what anonymous visitors may see: published events, their venues and sessions,
 *                      public platform copy. Cacheable: ETag + `Cache-Control: no-cache` (see below).
 *  - `workspace()`   — everything the signed-in staff member may see (scoped by the server). Never cached.
 *  - `guest()` / `status()` — the small, scoped slice an anonymous guest may see for one invitation or application.
 *  - `action()`      — one call per store action (e.g. `createEvent`, `decideRegistration`) with its
 *                      arguments and the local result (ids created in the browser), so the server can
 *                      apply the same change and stay the source of truth. Each call carries an
 *                      `Idempotency-Key`, so a retry after a dropped connection is applied at most once.
 *  - `activity()`    — the activity log, newest first, one cursor page at a time (it grows without bound).
 */

/* ------------------------------------------------------------------ public data cache */
/**
 * `/public/data` is the same for every visitor and holds no personal data, so it is the one response kept between
 * page views: in memory for this tab only, revalidated with its ETag (an unchanged catalogue costs a 304 with no
 * body). Seats left arrive as counts only (never guest rows), so public cards show honest capacity;
 * anything else transactional — applications, check-ins, permissions — is never read from here: those
 * come from the server at the moment they matter (apply, status, workspace).
 */
export const PUBLIC_FRESH_MS = 60_000;
let publicCache: { etag: string | null; data: Partial<DataSnapshot>; at: number } | null = null;

/** Drop the freshness of the public copy (after a change that could affect it); the ETag still saves the body. */
export const invalidatePublicData = () => { if (publicCache) publicCache.at = 0; };
async function publicData(opts: { signal?: AbortSignal; force?: boolean } = {}): Promise<{ data: Partial<DataSnapshot>; changed: boolean }> {
  if (publicCache && !opts.force && Date.now() - publicCache.at < PUBLIC_FRESH_MS) return { data: publicCache.data, changed: false };
  const prev = publicCache;
  // First load: let the browser revalidate its own HTTP cache ('no-cache'). Later: ask with our ETag and get a 304.
  const res = await request<Partial<DataSnapshot>>('/public/data', prev?.etag
    ? { raw: true, signal: opts.signal, headers: { 'If-None-Match': prev.etag }, cache: 'no-store' }
    : { raw: true, signal: opts.signal, cache: 'no-cache' });
  if (res.status === 304 && prev) { prev.at = Date.now(); return { data: prev.data, changed: false }; }
  publicCache = { etag: res.headers.get('ETag'), data: res.data ?? {}, at: Date.now() };
  return { data: publicCache.data, changed: true };
}

export interface Page<T> { items: T[]; nextCursor: string | null; total: number }

export const dataApi = {
  publicData,
  workspace: (signal?: AbortSignal) => request<Partial<DataSnapshot>>('/workspace', { signal }),
  inbox: (signal?: AbortSignal) => request<Partial<DataSnapshot>>('/workspace/inbox', { signal }),
  /** One invitation's private view (guest pages): the invitation, its registration, guest, event, venue, sessions, table, forms. */
  guest: (token: string, signal?: AbortSignal) => request<Partial<DataSnapshot>>(`/guest/${encodeURIComponent(token)}`, { signal }),
  /** Application status lookup by reference + email. Returns the same scoped shape, or empty collections on a miss. */
  status: (reference: string, email: string, signal?: AbortSignal) =>
    request<Partial<DataSnapshot>>('/public/status', { body: { reference, email }, signal }),
  /** `key` makes a repeat of the same call (retry, double submit) harmless: the server answers it from its record. */
  action: (name: string, args: unknown[], result: unknown, key = randomId()) =>
    request<unknown>(`/actions/${encodeURIComponent(name)}`, { body: { args, result }, idempotencyKey: key, retries: 1 }),
  /** Activity log page (newest first). `cursor` comes from the previous page; filters run on the server. */
  activity: (q: { cursor?: string | null; limit?: number; q?: string; actor?: string; type?: string; role?: string } = {}, signal?: AbortSignal) => {
    const p = new URLSearchParams();
    if (q.cursor) p.set('cursor', q.cursor);
    if (q.limit) p.set('limit', String(q.limit));
    if (q.q) p.set('q', q.q);
    if (q.actor) p.set('actor', q.actor);
    if (q.type && q.type !== 'all') p.set('type', q.type);
    if (q.role && q.role !== 'all') p.set('role', q.role);
    return request<Page<Activity>>(`/workspace/activity${p.size ? `?${p}` : ''}`, { signal });
  },
};
