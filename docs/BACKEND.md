# Eventopia — backend contract

Eventopia ships as a **frontend only**. It has no data, no accounts and no browser storage
(no localStorage, sessionStorage, IndexedDB or app cookies). Everything comes from a server you provide.

```bash
VITE_API_URL=https://api.example.com npm run build
```

With no `VITE_API_URL`:

- every page shows its empty state;
- sign-in, sign-up and password reset show *"Eventopia isn't connected to a server yet…"*;
- the organizer and admin areas redirect to `/login`.

## Conventions

| | |
|---|---|
| Transport | JSON over HTTPS. Requests send `Accept: application/json` and, with a body, `Content-Type: application/json`. Methods: `GET` for reads, `POST` for everything else. |
| Session | **HttpOnly cookie** set by your server. The app calls `fetch(..., { credentials: 'include' })` and never handles a token. |
| CORS | **Recommended: serve the API on the same origin** (e.g. `https://site/api/*` routed to the backend): no preflights, first-party cookies. If it must live on another origin, set `Access-Control-Allow-Origin: <site origin>` (not `*`), `Access-Control-Allow-Credentials: true`, `Access-Control-Allow-Headers: Content-Type, Idempotency-Key, X-Request-Id`, `Access-Control-Expose-Headers: ETag, Server-Timing, X-Request-Id`, and **`Access-Control-Max-Age: 600`** so the browser caches each preflight instead of paying one extra round trip per POST. Use `SameSite=None; Secure` cookies across sites. The build adds `<link rel="preconnect">` for a cross-origin `VITE_API_URL` automatically. |
| Time limits | The app gives up on a GET after 15 s and on a write after 20 s (`src/api/client.ts` → `TIMEOUT`). |
| Retries | GETs are retried twice on network errors, timeouts, 408/429/5xx with exponential backoff (≈300 ms, 600 ms, ±25 % jitter; `Retry-After` honoured up to 10 s). 4xx are never retried. A write is retried **once**, only when no answer arrived at all, and only with the same `Idempotency-Key`. |
| `Idempotency-Key` | Sent on every `POST /actions/:name` (a random UUID per change). **Store the first answer per (user, key) for ≥ 24 h in the same transaction as the change**; answer a repeat with the stored status/body (+ `Idempotent-Replayed: true`) without applying it again. Same key with different arguments → 422. |
| `X-Request-Id` | Accept a sane incoming id (`[A-Za-z0-9._-]{8,64}`), otherwise generate one; return it on every response and put it in your logs. Never log cookies, tokens, passwords or request bodies with personal data. |
| `Server-Timing` | Return `app;dur=…, db;dur=…, ser;dur=…, total;dur=…` (ms) on every API response. The browser tests read `total`. Never put secrets or ids in it. |
| Compression | Brotli (preferred) or gzip for JSON responses ≥ 1 KB when `Accept-Encoding` allows; `Vary: Accept-Encoding`. |
| Caching | `GET /public/data`: `Cache-Control: no-cache` + a strong `ETag`; answer `If-None-Match` with **304** and no body. **Everything else** (`/workspace*`, `/auth/*`, `/guest/:token`, `/public/status`, `/actions/*`): `Cache-Control: no-store`. Never let a shared cache/CDN store a response that depends on the session cookie or a token. |
| Application status lookup | `Status.tsx` waits at least 450 ms before showing any answer so "found" and "not found" look the same. That only protects the UI: anyone can call `POST /public/status` directly. **Recommended on the server:** answer found/not-found in a constant time (pad to a fixed floor, e.g. 400–500 ms), identical response shape and size, and rate-limit per IP + per email. Keep the client delay too (it is harmless and keeps the UX). |
| Static HTML revalidation | `vite preview` (and the `productionDelivery` plugin) answers HTML with `Cache-Control: no-cache` + `ETag`/`Last-Modified` → 304. That is only the local preview: the real host must do the same via `public/_headers` (Netlify/Cloudflare Pages read it) or its own config — verify with `curl -I` on staging. |
| Errors | Non-2xx status with an optional `{ "message": "…" }`, which is shown to the user. Mapping: 400/422 → validation, 401 → "Please sign in", 403 → forbidden, 404 → not found, 409 → conflict, other → server error. |
| Currency | All money fields are **Philippine pesos (PHP)**, stored as plain numbers. The app has no conversion. |
| Ids & dates | String ids; ISO-8601 timestamps; `YYYY-MM-DD` dates and `HH:mm` times where the types say so. |
| Types | `src/types/index.ts` is the source of truth for every record (`User`, `CampusEvent`, `Registration`, `Invitation`, `Venue`, …). |

## Authentication — staff only

Guests never sign in; they use private links (see *Guest links*).

| Endpoint | Body | Response |
|---|---|---|
| `GET /auth/me` | — | `{ user: User \| null }`, the current session |
| `POST /auth/login` | `{ email, password, remember }` | `{ user }` and set the session cookie. `remember: true` (the **Remember me** box) → a persistent cookie (e.g. 30 days, with `Max-Age`); `false` → a browser-session cookie with no `Max-Age`. |
| `POST /auth/register` | `{ name, email, password, company?, jobTitle? }` | `{ user }`. **Always create role `organizer`**; never accept a role from the client. |
| `GET /auth/google/config` | — | `{ clientId }`, the public Google OAuth client ID for the sign-in button |
| `POST /auth/google/start` | `{ credential }` | Existing Google-verified staff accounts sign in; new accounts are sent a 6-digit email code |
| `POST /auth/google/verify` | `{ credential, code, company, jobTitle? }` | Verify the code, create an organizer account and set its session cookie |
| `POST /auth/logout` | — | clear the cookie |
| `POST /auth/password/forgot` | `{ email }` | always 2xx (don't reveal whether the account exists); email a reset code |
| `POST /auth/password/reset` | `{ email, code, password }` | 2xx or 400 |
| `POST /auth/password/change` | `{ current, next }` | 2xx, or 400 when `current` is wrong |

- **Admin accounts** exist only on the server. Seed the first owner yourself (`role: 'admin'`, `adminLevel: 'owner'`).
- **Staff created in the admin area** (`addUser`) arrive without a password. Email them a set-password link.
- Users with `status: 'suspended'` must be refused at login and on every request.
- Google sign-up requires a Google-verified email, a 6-digit code delivered through configured Gmail SMTP, and a company name. Codes are hashed, expire after 15 minutes and allow at most five guesses.

## Data

| Endpoint | Who | Returns |
|---|---|---|
| `GET /public/data` | anyone | `Partial<DataSnapshot>` holding only **published** events and their venues, sessions and public `platform` copy. Each event carries an `availability` object with **counts only** (`taken`, `confirmed`, `attended`, `vipTaken`) so public cards show honest seats left without any guest rows leaving the server. No personal data. |
| `GET /bootstrap` | signed-out or signed-in staff | `{ user, workspace }`: one staff-page reload request that resolves the session and scoped workspace together; both are empty/null for visitors. |
| `GET /workspace` | signed-in staff | `Partial<DataSnapshot>` scoped to the user. An organizer gets their own events and everything under them; admins get the whole platform. |
| `GET /workspace/inbox` | signed-in staff | Lightweight private refresh containing the caller's notifications and, for organizers, up to 200 newest guest messages. The organizer shell polls this while visible. |
| `GET /guest/:token` | anyone holding the token | The slice for one invitation: the `invitations` entry, its `registrations` entry, the guest in `users`, the event, venue, sessions, `tables`, `evaluationForms`, `certificateTemplates` and `platform` (for the company logo, `platform[0].rsvpBranding`). Unknown token → `{}` or 404. |
| `GET /workspace/activity` | signed-in staff | The activity log, **newest first, one page at a time**: `?limit=1..100` (default 40) `&cursor=` (opaque, from the previous page) and optional filters `q` (text in actor name / message), `actor` (user id), `type`, `role` (actor's role). Returns `{ items: Activity[], nextCursor: string \| null, total }`. Keyset pagination on `(createdAt, id)` so pages don't shift while new entries arrive; index `activities(createdAt DESC, id DESC)` (+ `(actorId, createdAt DESC)`). Admins page through everything, organizers through their own entries. `/workspace` itself only carries the newest 100 entries (dashboards). |
| `POST /assistant/chat` | signed-in staff | `{ surface: "concierge" \| "planning", message, history? }` → `{ reply }`. Uses a server-side Gemini key and role-scoped event summaries; guest-identifying fields and private RSVP data are never sent. Rate-limited to 12 requests/minute per staff account. |
| `POST /public/status` | anyone | Body `{ reference, email }` (reference looks like `EVT-7K2Q9M`). Returns the matching registration, guest and invitation as `Partial<DataSnapshot>`, or `{}` on a miss. **Rate-limit this server-side**; the client throttle is per-tab only. |

- `DataSnapshot` collections are `users, venues, events, sessions, registrations, reservations, expenses, team, tasks, evaluationForms, evaluationResponses, certificateTemplates, notifications, inboxMessages, activities, invitations, outbox, tables, reports, announcements, templates, tickets, platform`.
- Omitted collections stay as they are. `/public/data` and `/workspace` **replace** the collections they include; the guest and status lookups **upsert by id**.

## Actions — `POST /actions/:name`

Every store action (see `DataState` in `src/store/data.ts` and `WorkflowActions` in `src/store/workflow.ts`) runs locally first, so the UI responds instantly. It is then sent as:

```json
POST /actions/createEvent
{ "args": [ { "title": "…" }, "u1" ], "result": "e-lx8…" }
```

- `args` are the exact call arguments. `result` is the local return value, which carries any **ids the browser generated**. Reuse those ids so later actions refer to the same records.
- **Validate and authorize everything.** Ignore client-supplied actor ids and use the session user. The route guards in the app only shape the UI.
- A non-2xx response makes the app show "That change wasn't saved" and re-fetch `/workspace`, which rolls the screen back to the server state.
- **Public actions** arrive from anonymous visitors and must be validated and rate-limited: `contactHost` accepts a message only for a published event (5 per IP / 10 min) and creates an organizer-scoped inbox record plus notification; RSVP and status actions must be authorized by their token or reference: `apply`, `respondInvitation` (`args[2]` = optional food preferences), `updateDietary` (token, preferences; confirmed guests only, until the event starts), `requestAccessLink`, `cancelRegistration` (status-page withdraw), `submitEvaluation` (published form or built-in guest feedback; approved, checked-in guest only), and `lookupInvitation` with `args[1] === true` (marks the invitation *opened*). Pure `lookupInvitation` reads are never sent.
- **Venues:** any staff member may *add* a venue (`saveVenue` without an `id`, e.g. "Add a room" in the event wizard); the call returns the new id as `result`. Updating a venue (`saveVenue` with an `id`) and `deleteVenue` are admin-only. Every staff member's `/workspace` includes all venues, so a room added by one organizer can be picked by others.
- **Food preferences** are stored on the registration as `dietary: { none, prefs[], allergies[], otherAllergies?, notes?, updatedAt }` (values listed in `src/lib/dietary.ts`). Accept only known `prefs`/`allergies` values, cap `otherAllergies` at 120 and `notes` at 200 characters, and show them only to the event's organizer and admins.
- **Company logo:** `updatePlatform` (admin-only, *settings* level) can carry `rsvpBranding: { logo, logoDark, companyName, size, placement, plate, cobrand }`. `logo`/`logoDark` are `data:image/(png|jpeg|webp|svg+xml);base64,…` URLs up to 700 KB; reject anything else. A production server may prefer to move the image to a file store and save its URL instead. Serve SVG logos only through `<img>` (as the app does), never inline.
- `register` is the *event registration* action. Account sign-up is `/auth/register`.
- **Not sent:** `hydrate`, `merge`, `clearData`, `notify`, `log` and `sendMail`. Create notifications, audit log entries and emails as side effects of the actions above.

## Bulk actions — one request, one transaction

Changes that touch many records are **one action**, validated as a whole and applied all-or-nothing (a database
transaction in production). The app never loops single-record actions for these.

| Action | Args | Rules |
|---|---|---|
| `addTablesBatch` | `(eventId, items: Partial<SeatTable>[])` → `result: string[]` (browser ids, in order) | Seating presets. 1–200 items, known shapes, `x`/`y` within 0–100; seats clamped per shape. Organizer of the event or admin. Keep the browser's ids. Any invalid item → 400 and nothing saved. |
| `createTasksBatch` | `(eventId, tasks[], actorId)` → `result: string[]` | Assistant plans. 1–100 tasks; each needs a title, `priority ∈ low/medium/high`, `deadline` `YYYY-MM-DD`; `status` defaults to `todo`; keeps `description` and `assigneeId`. Organizer of the event or admin. All or nothing. |
| `bulkUpdateUsers` | `(ids[], { status: 'active' \| 'suspended' }, actorId)` → `result: number` | **Admin only (403 otherwise).** Only `status` may change in bulk (400 for anything else). The acting admin's own account is skipped. Unknown id → 400, nothing changed. One audit entry per changed account. |
| `bulkDecide` / `bulkCheckIn` | `(regIds[], status?, actorId)` | Reference pattern (existing). |

- **Actor ids are never trusted:** the server replaces the actor argument with the session user (the mock does this
  for `bulkUpdateUsers`, `createTasksBatch`, `updateUser`, `saveTask`, `bulkDecide`, `bulkCheckIn`, `decideRegistration`,
  `autoSeat`; a production server should do it for every action).
- **`updateUser`** from a non-admin: only their own account and only profile fields (`name, phone, department, bio,
  avatar, jobTitle, interests`); anything else → 403.
- **Order:** the app sends changes one at a time, in the order they were made (a create always arrives before the
  edit of the same record), so the server never has to reorder them.
- **Nested calls aren't sent twice:** when one action calls others (e.g. `bulkDecide` → `decideRegistration`), only the
  outer call is sent; the server runs the same code and gets the same inner changes.
- **One seating drag = one `updateTable`** (sent on release, not while moving); a burst of arrow-key nudges is one
  save 400 ms after the last press.

## Email

The app never sends email. The `outbox` collection is a record of messages for display. Deliver these from the server:

- application received, approved and declined;
- RSVP invitations;
- access-link requests;
- reminders, announcements, selected certificate releases (email a private Event Passport link), and evaluation responses (email the organizer the feedback);
- staff set-password links;
- password-reset codes and Google sign-up verification codes.

## AI assistant

The floating Concierge and organizer Planning Assistant call `POST /assistant/chat`. Configure `GEMINI_API_KEY`
only on the backend; `GEMINI_MODEL` is optional (defaults to `gemini-3.5-flash-lite`). The backend builds context from
the signed-in user's accessible events and includes aggregate registrations, budget totals, venue details, schedule
and task counts. It does not send guest names, emails, RSVP tokens, ticket codes, or credentials. Answers do not
perform actions; actionable planning cards are still calculated and applied through the existing Eventopia workflow.

## Pre-rendering

`npm run build` pre-renders `/`, `/events`, `/privacy` and, when `VITE_API_URL` is set and reachable at build time, one page per published event from `GET /public/data`, with a matching `sitemap.xml`. Without an API the build still succeeds with the three static pages.
