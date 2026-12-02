/**
 * Eventopia — E2E test backend (test-only fixture, never used by the app).
 *
 * The automated Playwright suites (`npm run test:e2e`, `npm run test:lab`) start this server with a throwaway
 * database so every run is deterministic and never touches a real Supabase project. It implements the same API
 * contract as `backend/` (see docs/BACKEND.md):
 *
 *   • Accounts with hashed passwords (scrypt) and an HttpOnly session cookie ("Remember me" = 30 days).
 *   • Seeded staff accounts — one organizer and one admin (owner); see e2e/fixtures/mock-backend/README.md.
 *   • GET /auth/me · POST /auth/login|register|logout|password/*.
 *   • GET /public/data · GET /workspace (scoped per role) · GET /guest/:token · POST /public/status · POST /assistant/chat.
 *   • POST /actions/:name — applied with the app's OWN store logic (src/store, loaded through Vite), so the
 *     server ends up in exactly the state the browser computed. Ids / codes / RSVP tokens the browser created
 *     (the `result` of the call) are adopted, as the contract asks.
 *
 * Not a product feature: the real deployment runs `backend/` against Supabase. See e2e/README.md.
 */
import http from 'node:http';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createVite } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
// MOCK_DB_FILE lets the automated browser tests use their own throwaway database (see e2e/README.md).
const DB_FILE = process.env.MOCK_DB_FILE ? resolve(process.env.MOCK_DB_FILE) : join(HERE, 'db.json');
mkdirSync(dirname(DB_FILE), { recursive: true });
const PORT = Number(process.env.MOCK_API_PORT || 8787);
const COOKIE = 'eventopia_session';
const REMEMBER_DAYS = 30;

/* ------------------------------------------------------------------ the app's store, loaded through Vite */
const vite = await createVite({ root: ROOT, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
const { useData } = await vite.ssrLoadModule('/src/store/data.ts');
const { DATA_KEYS } = await vite.ssrLoadModule('/src/types/index.ts');

/* ------------------------------------------------------------------ database (db.json) */
const nowISO = () => new Date().toISOString();
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const hashPassword = (pw, salt = randomBytes(16).toString('hex')) => ({ salt, hash: scryptSync(pw, salt, 64).toString('hex') });
const checkPassword = (pw, c) => !!c && timingSafeEqual(Buffer.from(scryptSync(pw, c.salt, 64).toString('hex')), Buffer.from(c.hash));

/** The two staff accounts that exist "on the server" from the start. */
const SEED = [
  { user: { id: 'u-organizer', name: 'Olivia Santos', email: 'organizer@eventopia.test', role: 'organizer', department: 'Eventopia', jobTitle: 'Event Organizer', status: 'active', review: 'approved' }, password: 'Organizer#2026' },
  { user: { id: 'u-admin', name: 'Adrian Cruz', email: 'admin@eventopia.test', role: 'admin', department: 'Eventopia', jobTitle: 'Platform Administrator', status: 'active', adminLevel: 'owner' }, password: 'Admin#2026' },
];

function freshDb() {
  const t = nowISO();
  return {
    data: { users: SEED.map((s) => ({ ...s.user, joinedAt: t, lastActiveAt: t })) },
    credentials: Object.fromEntries(SEED.map((s) => [s.user.id, hashPassword(s.password)])),
    sessions: {},
    resetCodes: {},
  };
}

let db = existsSync(DB_FILE) ? JSON.parse(readFileSync(DB_FILE, 'utf8')) : freshDb();
// Make sure the seeded accounts are always there (e.g. after an older db.json).
for (const s of SEED) {
  if (!db.data.users?.some((u) => u.id === s.user.id)) { const t = nowISO(); (db.data.users ??= []).push({ ...s.user, joinedAt: t, lastActiveAt: t }); }
  db.credentials[s.user.id] ??= hashPassword(s.password);
}
useData.getState().hydrate(Object.fromEntries(DATA_KEYS.map((k) => [k, db.data[k] ?? []])));

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const s = useData.getState();
    db.data = Object.fromEntries(DATA_KEYS.map((k) => [k, s[k]]));
    // OneDrive / antivirus / indexers can briefly lock the file on Windows (EPERM on rename). The in-memory
    // database is authoritative while the fixture runs, so a failed persist must never take the server down.
    try {
      writeFileSync(DB_FILE + '.tmp', JSON.stringify(db, null, 1));
      renameSync(DB_FILE + '.tmp', DB_FILE);
    } catch (err) {
      console.error(`[mock] could not persist ${DB_FILE}:`, err?.message ?? err);
    }
  }, 150);
}
save();

/* ------------------------------------------------------------------ helpers */
const state = () => useData.getState();
const pick = (k) => state()[k] ?? [];
const publicUser = (u) => u && { ...u };
const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => p.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));

function currentUser(req) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  const sess = sid && db.sessions[sid];
  if (!sess) return null;
  if (sess.expires && sess.expires < Date.now()) { delete db.sessions[sid]; save(); return null; }
  const u = pick('users').find((x) => x.id === sess.userId);
  return u && u.status !== 'suspended' && u.role !== 'participant' ? u : null;
}

function startSession(res, user, remember) {
  const sid = randomBytes(24).toString('base64url');
  db.sessions[sid] = { userId: user.id, created: Date.now(), expires: remember ? Date.now() + REMEMBER_DAYS * 864e5 : null };
  const maxAge = remember ? `; Max-Age=${REMEMBER_DAYS * 86400}` : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax${maxAge}`);
  useData.setState((s) => ({ users: s.users.map((u) => (u.id === user.id ? { ...u, lastActiveAt: nowISO() } : u)) }));
  save();
}

/**
 * Every response: JSON, `Cache-Control` (no-store unless the route says otherwise), compressed when it is worth it
 * (br, else gzip, from 1 KB), and timed — `Server-Timing: app;dur=…, ser;dur=…, total;dur=…` plus `X-Request-Id`
 * (the caller's id when it sent a sane one). Nothing secret goes into either header or the log.
 */
const COMPRESS_MIN = 1024;
const send = (res, code, body, extra = {}) => {
  const t1 = process.hrtime.bigint();
  const text = body === undefined ? '' : JSON.stringify(body);
  const t2 = process.hrtime.bigint();
  const ms = (a, b) => (Number(b - a) / 1e6).toFixed(1);
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', ...extra };
  let payload = text;
  const accept = String(res.req?.headers['accept-encoding'] ?? '');
  if (code !== 304 && Buffer.byteLength(text) >= COMPRESS_MIN) {
    if (/\bbr\b/.test(accept)) { payload = brotliCompressSync(text, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } }); headers['Content-Encoding'] = 'br'; }
    else if (/\bgzip\b/.test(accept)) { payload = gzipSync(text, { level: 6 }); headers['Content-Encoding'] = 'gzip'; }
  }
  const t3 = process.hrtime.bigint();
  const t0 = res.t0 ?? t1;
  headers['Server-Timing'] = `app;dur=${ms(t0, t1)}, ser;dur=${ms(t1, t2)}, enc;dur=${ms(t2, t3)}, total;dur=${ms(t0, t3)}`;
  if (res.requestId) headers['X-Request-Id'] = res.requestId;
  res.writeHead(code, headers);
  res.end(code === 304 ? undefined : payload);
};
const fail = (res, code, message) => send(res, code, { message });

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 5e6) throw Object.assign(new Error('Too large'), { code: 413 }); }
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON'), { code: 400 }); }
}

/* ------------------------------------------------------------------ data scoping */
/** Published events with their venues, sessions and the public platform copy. No personal data. */
function publicData() {
  const s = state();
  const events = pick('events').filter((e) => e.status === 'published');
  const ids = new Set(events.map((e) => e.id));
  const venueIds = new Set(events.map((e) => e.venueId));
  // Counts only - the same aggregate shape the production backend sends (never guest rows).
  const availability = new Map();
  for (const r of s.registrations) {
    if (!ids.has(r.eventId)) continue;
    const c = availability.get(r.eventId) ?? { taken: 0, confirmed: 0, attended: 0, vipTaken: 0 };
    if (r.status === 'pending' || r.status === 'approved') {
      c.taken += 1;
      if (r.tier === 'vip') c.vipTaken += 1;
    }
    if (r.status === 'approved' && (r.rsvp === undefined || r.rsvp === 'accepted')) c.confirmed += 1;
    if (r.checkedInAt) c.attended += 1;
    availability.set(r.eventId, c);
  }
  return {
    events: events.map((e) => ({ ...e, availability: availability.get(e.id) ?? { taken: 0, confirmed: 0, attended: 0, vipTaken: 0 } })),
    venues: pick('venues').filter((v) => venueIds.has(v.id)),
    sessions: pick('sessions').filter((x) => ids.has(x.eventId)), platform: pick('platform'),
  };
}

const WORKSPACE_ACTIVITY = 100;
const newest = (list, n) => [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)).slice(0, n);
/** Admins see the whole platform; an organizer sees their own events and everything under them. */
function workspaceFor(user) {
  const s = state();
  // The activity log is paged (GET /workspace/activity); the workspace only carries the newest entries for dashboards.
  if (user.role === 'admin') return { ...Object.fromEntries(DATA_KEYS.map((k) => [k, s[k]])), activities: newest(s.activities, WORKSPACE_ACTIVITY) };
  const events = s.events.filter((e) => e.organizerId === user.id);
  const ids = new Set(events.map((e) => e.id));
  const mine = (x) => ids.has(x.eventId);
  const registrations = s.registrations.filter(mine);
  const guestIds = new Set(registrations.map((r) => r.userId));
  return {
    users: s.users.filter((u) => u.id === user.id || guestIds.has(u.id)),
    events, venues: s.venues,
    sessions: s.sessions.filter(mine), registrations,
    reservations: s.reservations.filter((r) => r.requestedBy === user.id || (r.eventId && ids.has(r.eventId))),
    expenses: s.expenses.filter(mine), team: s.team, tasks: s.tasks.filter(mine),
    evaluationForms: s.evaluationForms.filter(mine), evaluationResponses: s.evaluationResponses.filter(mine),
    certificateTemplates: s.certificateTemplates.filter(mine),
    notifications: s.notifications.filter((n) => n.userId === user.id),
    inboxMessages: newest(s.inboxMessages.filter((message) => message.organizerId === user.id), 200),
    activities: newest(s.activities.filter((a) => a.actorId === user.id), WORKSPACE_ACTIVITY),
    invitations: s.invitations.filter(mine), outbox: s.outbox.filter((m) => m.eventId && ids.has(m.eventId)),
    tables: s.tables.filter(mine), reports: s.reports.filter(mine),
    announcements: s.announcements.filter((a) => a.status === 'sent'),
    templates: s.templates, tickets: s.tickets.filter((t) => t.email === user.email), platform: s.platform,
  };
}

/** One invitation's private slice, for whoever holds the token. */
function guestSlice(token) {
  const s = state();
  const inv = s.invitations.find((i) => i.tokenHash && i.tokenHash === sha256(token));
  if (!inv) return {};
  const reg = s.registrations.find((r) => r.id === inv.registrationId);
  const event = s.events.find((e) => e.id === inv.eventId);
  const of = (k) => s[k].filter((x) => x.eventId === inv.eventId);
  return {
    invitations: [inv], registrations: reg ? [reg] : [], users: s.users.filter((u) => u.id === inv.guestId),
    events: event ? [event] : [], venues: event ? s.venues.filter((v) => v.id === event.venueId) : [],
    sessions: of('sessions'), tables: reg?.tableId ? s.tables.filter((t) => t.id === reg.tableId) : [],
    evaluationForms: of('evaluationForms').filter((f) => f.published),
    evaluationResponses: s.evaluationResponses.filter((response) => response.eventId === inv.eventId && response.userId === inv.guestId),
    certificateTemplates: of('certificateTemplates'),
    // Platform settings carry the company logo shown on guest pages (no personal data).
    platform: s.platform,
  };
}

function statusSlice(reference = '', email = '') {
  const s = state();
  const reg = s.registrations.find((r) => r.reference?.toUpperCase() === String(reference).trim().toUpperCase());
  const guest = reg && s.users.find((u) => u.id === reg.userId);
  if (!reg || !guest || guest.email.toLowerCase() !== String(email).trim().toLowerCase()) return {};
  return { registrations: [reg], users: [guest], invitations: s.invitations.filter((i) => i.registrationId === reg.id) };
}

/* ------------------------------------------------------------------ activity log (paged) */
/**
 * GET /workspace/activity?limit=&cursor=&q=&actor=&type=&role= — newest first, keyset pagination on
 * (createdAt, id) so pages stay stable while new entries arrive. Admins see everything; an organizer their own.
 */
function activityPage(user, p) {
  const s = state();
  const limit = Math.max(1, Math.min(100, Number(p.get('limit')) || 40));
  const q = String(p.get('q') ?? '').trim().toLowerCase(), actor = p.get('actor'), type = p.get('type'), role = p.get('role');
  const byId = new Map(s.users.map((u) => [u.id, u]));
  let rows = user.role === 'admin' ? s.activities : s.activities.filter((a) => a.actorId === user.id);
  if (actor) rows = rows.filter((a) => a.actorId === actor);
  if (type && type !== 'all') rows = rows.filter((a) => a.type === type);
  if (role && role !== 'all') rows = rows.filter((a) => byId.get(a.actorId)?.role === role);
  if (q) rows = rows.filter((a) => `${byId.get(a.actorId)?.name ?? ''} ${a.message}`.toLowerCase().includes(q));
  rows = [...rows].sort((a, b) => (a.createdAt === b.createdAt ? (a.id < b.id ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
  const total = rows.length;
  let start = 0;
  const cursor = p.get('cursor');
  if (cursor) {
    try {
      const [at, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString());
      start = rows.findIndex((a) => a.createdAt < at || (a.createdAt === at && a.id < id));
      if (start < 0) start = rows.length;
    } catch { start = rows.length; }
  }
  const items = rows.slice(start, start + limit);
  const last = items[items.length - 1];
  const nextCursor = start + limit < rows.length && last ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString('base64url') : null;
  return { items, nextCursor, total };
}

/* ------------------------------------------------------------------ idempotency */
/**
 * `Idempotency-Key` on POST /actions/*: the first answer is kept (per signed-in user, 24 h, in memory here — a real
 * server keeps it in its database, in the same transaction as the change). A repeat with the same key gets the same
 * answer without applying the change again; the same key with different arguments is a 422.
 */
const IDEMPOTENCY_TTL = 24 * 3600e3;
const idempotency = new Map();
function idemGet(req, user, name, body) {
  const key = String(req.headers['idempotency-key'] ?? '');
  if (!key) return null;
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(key)) return { error: 'Invalid Idempotency-Key.' };
  const id = `${user?.id ?? 'anon'}:${key}`;
  const fingerprint = sha256(`${name}\n${JSON.stringify(body.args ?? [])}`);
  const hit = idempotency.get(id);
  if (hit && hit.expires > Date.now()) return hit.fingerprint === fingerprint ? { replay: hit } : { error: 'This Idempotency-Key was already used for a different request.' };
  return { store: (code, payload) => {
    idempotency.set(id, { code, payload, fingerprint, expires: Date.now() + IDEMPOTENCY_TTL });
    if (idempotency.size > 5000) for (const [k, v] of idempotency) if (v.expires < Date.now() || idempotency.size > 5000) idempotency.delete(k);
  } };
}

/* ------------------------------------------------------------------ actions */
const PUBLIC_ACTIONS = new Set(['apply', 'respondInvitation', 'updateDietary', 'requestAccessLink', 'cancelRegistration', 'submitEvaluation', 'lookupInvitation', 'reportEvent', 'contactHost']);
const ADMIN_ACTIONS = new Set(['addUser', 'deleteUser', 'bulkUpdateUsers', 'setUserStatus', 'reviewOrganizer', 'setAdminLevel', 'adminSetEventStatus', 'handleReport',
  'saveAnnouncement', 'sendAnnouncement', 'deleteAnnouncement', 'saveTemplate', 'resetTemplate', 'replyTicket', 'setTicketStatus', 'updatePlatform']);
const NEVER = new Set(['hydrate', 'merge', 'clearData', 'notify', 'log', 'sendMail']);
/**
 * Argument position of the acting user for actions that take one. The server never trusts the id the browser
 * sends there: it is replaced with the signed-in user (so logs, ownership and "skip yourself" rules are real).
 */
const ACTOR_ARG = { bulkUpdateUsers: 2, createTasksBatch: 2, updateUser: 2, saveTask: 1, bulkDecide: 2, bulkCheckIn: 1, decideRegistration: 2, notifyCertificates: 2, autoSeat: 1, markInboxMessageRead: 1 };
/** Profile fields anyone may change on their own account (everything else on a user is admin-only). */
const SELF_FIELDS = new Set(['name', 'phone', 'department', 'bio', 'avatar', 'jobTitle', 'interests']);

/**
 * Walk the server's return value next to the browser's `result` and collect every generated value that differs
 * (ids, ticket codes, references, RSVP tokens inside links). The server then adopts the browser's values, so later
 * calls from the browser refer to the same records.
 */
/** Values the app generates at random: uid() ids (prefix-xxxxxxxxxx), ticket codes (EV-XXXX-XXXX), references (EVT-XXXXXX). */
// uid() is prefix + exactly 10 base-36 characters (6 random + 4 from the clock), which may contain no digit at all
// (~4% of ids) — so match the shape, not "has a digit". Only values that differ between server and browser are
// renamed, so ordinary words of the same shape are never touched.
const generated = (v) => /^[a-z]+(?:-[a-z]+)*-[a-z0-9]{10}$/.test(v) || /^EV-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v) || /^EVT-[A-Z0-9]{6}$/.test(v);

function collectRenames(serverV, clientV, out = new Map()) {
  if (typeof serverV === 'string' && typeof clientV === 'string') {
    if (serverV === clientV) return out;
    const a = serverV.match(/\/(?:rsvp|guest)\/([A-Za-z0-9_-]{20,})/), b = clientV.match(/\/(?:rsvp|guest)\/([A-Za-z0-9_-]{20,})/);
    if (a && b) { out.set(a[1], b[1]); out.set(sha256(a[1]), sha256(b[1])); }
    else if (generated(serverV) && generated(clientV)) out.set(serverV, clientV);
    return out;
  }
  if (serverV && clientV && typeof serverV === 'object' && typeof clientV === 'object') {
    if (Array.isArray(serverV) && Array.isArray(clientV)) serverV.forEach((v, i) => i < clientV.length && collectRenames(v, clientV[i], out));
    else for (const k of Object.keys(serverV)) if (k in clientV) collectRenames(serverV[k], clientV[k], out);
  }
  return out;
}

function applyRenames(renames) {
  if (!renames.size) return;
  let text = JSON.stringify(Object.fromEntries(DATA_KEYS.map((k) => [k, state()[k]])));
  for (const [from, to] of renames) text = text.split(from).join(to);
  useData.getState().hydrate(JSON.parse(text));
}

function runAction(name, body, user, res, req) {
  const idem = idemGet(req, user, name, body);
  if (idem?.error) return fail(res, 422, idem.error);
  if (idem?.replay) return send(res, idem.replay.code, idem.replay.payload, { 'Idempotent-Replayed': 'true' });
  const done = (code, payload) => { idem?.store?.(code, payload); return send(res, code, payload); };
  const fn = state()[name];
  if (NEVER.has(name) || typeof fn !== 'function') return fail(res, 404, 'Unknown action.');
  if (!PUBLIC_ACTIONS.has(name) && !user) return fail(res, 401, 'Please sign in to continue.');
  if (ADMIN_ACTIONS.has(name) && user?.role !== 'admin') return fail(res, 403, 'You don’t have access to this.');
  const args = Array.isArray(body.args) ? [...body.args] : [];
  if (name in ACTOR_ARG && user) args[ACTOR_ARG[name]] = user.id;
  // updateUser: non-admins may only edit their own profile fields (never role, status, email or another account).
  if (name === 'updateUser' && user?.role !== 'admin') {
    const patch = args[1] && typeof args[1] === 'object' ? args[1] : {};
    if (args[0] !== user.id || Object.keys(patch).some((k) => !SELF_FIELDS.has(k))) return fail(res, 403, 'You don’t have access to this.');
    args[2] = undefined;
  }
  // Venues: any staff member can add a room (e.g. from the event wizard); editing or removing one is admin-only.
  const editsVenue = name === 'deleteVenue' || (name === 'saveVenue' && args[0]?.id);
  if (editsVenue && user?.role !== 'admin') return fail(res, 403, 'Only an administrator can change or remove a venue.');
  const previousMailIds = new Set(state().outbox.map((message) => message.id));
  let out;
  // Each action validates before it changes anything, so a throw leaves the data untouched (all-or-nothing for the
  // bulk actions). A real server runs the action and the idempotency record in one database transaction.
  try { out = fn(...args); } catch (err) { console.error(`[mock] action ${name} failed:`, err?.message ?? err); return done(400, { message: 'That change couldn’t be applied.' }); }
  applyRenames(collectRenames(out, body.result));
  const deliveredAt = new Date().toISOString();
  useData.setState((current) => ({
    outbox: current.outbox.map((message) => previousMailIds.has(message.id)
      ? message
      : { ...message, deliveryStatus: 'sent', deliveredAt }),
  }));
  save();
  done(200, {});
}

/* ------------------------------------------------------------------ routes */
async function handle(req, res) {
  res.t0 = process.hrtime.bigint();
  const incoming = String(req.headers['x-request-id'] ?? '');
  res.requestId = /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : randomBytes(8).toString('hex');
  const url = new URL(req.url, 'http://x');
  const path = url.pathname.replace(/^\/api(?=\/)/, '');
  const user = currentUser(req);
  const GET = req.method === 'GET', POST = req.method === 'POST';

  if (GET && path === '/auth/me') return send(res, 200, { user: publicUser(user) });
  if (GET && path === '/auth/google/config') return send(res, 200, { clientId: null });
  if (GET && path === '/bootstrap') return send(res, 200, { user: publicUser(user), workspace: user ? workspaceFor(user) : {} });
  if (GET && path === '/public/data') {
    // Same for everyone, no personal data: cacheable, but always revalidated (no-cache) so a publish shows at once.
    const data = publicData();
    const etag = `"${sha256(JSON.stringify(data)).slice(0, 27)}"`;
    const cache = { 'Cache-Control': 'no-cache', ETag: etag };
    const inm = String(req.headers['if-none-match'] ?? '').split(',').map((v) => v.trim().replace(/^W\//, ''));
    if (inm.includes(etag)) return send(res, 304, undefined, cache);
    return send(res, 200, data, cache);
  }
  if (GET && path === '/workspace/activity') return user ? send(res, 200, activityPage(user, url.searchParams)) : fail(res, 401, 'Please sign in to continue.');
  if (GET && path === '/workspace/inbox') return user ? send(res, 200, {
    notifications: state().notifications.filter((notification) => notification.userId === user.id),
    inboxMessages: newest(state().inboxMessages.filter((message) => message.organizerId === user.id), 200),
  }) : fail(res, 401, 'Please sign in to continue.');
  if (GET && path === '/workspace') return user ? send(res, 200, workspaceFor(user)) : fail(res, 401, 'Please sign in to continue.');
  if (GET && path.startsWith('/guest/')) return send(res, 200, guestSlice(decodeURIComponent(path.slice(7))));
  if (!POST) return fail(res, 404, 'Not found.');

  const body = await readBody(req);
  if (path === '/auth/login') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const u = pick('users').find((x) => x.email.toLowerCase() === email && x.role !== 'participant');
    if (!u || !checkPassword(String(body.password ?? ''), db.credentials[u.id])) return fail(res, 401, 'That email and password don’t match.');
    if (u.status === 'suspended') return fail(res, 403, 'This account is suspended. Contact the platform administrator.');
    if (u.role === 'participant') return fail(res, 403, 'Guests don’t sign in — use the link in your invitation email.');
    startSession(res, u, !!body.remember);
    return send(res, 200, { user: publicUser(u) });
  }
  if (path === '/auth/register') {
    const name = String(body.name ?? '').trim(), email = String(body.email ?? '').trim().toLowerCase(), password = String(body.password ?? '');
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return fail(res, 422, 'Please check your name, email and password (8+ characters).');
    if (pick('users').some((u) => u.email.toLowerCase() === email && u.role !== 'participant')) return fail(res, 409, 'An account with this email already exists.');
    const t = nowISO();
    const u = { id: `u-${randomBytes(5).toString('hex')}`, name, email, role: 'organizer', department: String(body.company ?? '').trim() || name,
      jobTitle: String(body.jobTitle ?? '').trim() || undefined, status: 'active', review: 'pending', joinedAt: t, lastActiveAt: t };
    useData.setState((s) => ({ users: [...s.users, u] }));
    db.credentials[u.id] = hashPassword(password);
    startSession(res, u, false);
    return send(res, 200, { user: u });
  }
  if (path === '/auth/logout') {
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    if (sid) { delete db.sessions[sid]; save(); }
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return send(res, 200, {});
  }
  if (path === '/auth/password/forgot') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const u = pick('users').find((x) => x.email.toLowerCase() === email && x.role !== 'participant');
    if (u) {
      const code = String(randomInt(0, 1e6)).padStart(6, '0');
      db.resetCodes[email] = { code, expires: Date.now() + 15 * 60e3 }; save();
      console.log(`[mock] password reset code for ${email}: ${code}  (a real server would email this)`);
    }
    return send(res, 200, {});
  }
  if (path === '/auth/password/reset') {
    const email = String(body.email ?? '').trim().toLowerCase(), entry = db.resetCodes[email];
    const u = pick('users').find((x) => x.email.toLowerCase() === email);
    if (!u || !entry || entry.expires < Date.now() || entry.code !== String(body.code ?? '').trim()) return fail(res, 400, 'That code is invalid or has expired.');
    if (String(body.password ?? '').length < 8) return fail(res, 422, 'Use at least 8 characters.');
    db.credentials[u.id] = hashPassword(String(body.password)); delete db.resetCodes[email]; save();
    return send(res, 200, {});
  }
  if (path === '/auth/password/change') {
    if (!user) return fail(res, 401, 'Please sign in to continue.');
    if (!checkPassword(String(body.current ?? ''), db.credentials[user.id])) return fail(res, 400, 'Your current password isn’t right.');
    if (String(body.next ?? '').length < 8) return fail(res, 422, 'Use at least 8 characters.');
    db.credentials[user.id] = hashPassword(String(body.next)); save();
    return send(res, 200, {});
  }
  if (path === '/assistant/chat') {
    if (!user) return fail(res, 401, 'Please sign in to use the AI Concierge.');
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const surface = body?.surface;
    const history = body?.history;
    if (!message || message.length > 2000 || (surface !== 'concierge' && surface !== 'planning')) {
      return fail(res, 400, 'Send a message of up to 2,000 characters.');
    }
    if (history !== undefined && (!Array.isArray(history) || history.length > 12)) {
      return fail(res, 400, 'Conversation history is invalid.');
    }
    if (Array.isArray(history) && history.slice(-8).some((turn) =>
      !turn || (turn.role !== 'user' && turn.role !== 'assistant') ||
      typeof turn.text !== 'string' || turn.text.length > 1500,
    )) {
      return fail(res, 400, 'Conversation history is invalid.');
    }
    return send(res, 200, {
      reply: surface === 'planning'
        ? 'Review the planning recommendations below.'
        : 'I can help with your current Eventopia data.',
    });
  }
  if (path === '/public/status') return send(res, 200, statusSlice(body.reference, body.email));
  if (path.startsWith('/actions/')) return runAction(decodeURIComponent(path.slice(9)), body, user, res, req);
  return fail(res, 404, 'Not found.');
}

http.createServer((req, res) => {
  handle(req, res).catch((err) => { console.error('[mock]', err); if (!res.headersSent) fail(res, err.code === 400 || err.code === 413 ? err.code : 500, err.message); });
}).listen(PORT, '0.0.0.0', () => {
  console.log(`[mock] Eventopia mock backend on http://localhost:${PORT}  (data: ${DB_FILE.replace(ROOT + '/', '')})`);
  for (const s of SEED) console.log(`[mock]   ${s.user.role.padEnd(9)} ${s.user.email}  /  ${s.password}`);
});
