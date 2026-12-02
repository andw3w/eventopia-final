# Eventopia backend

A production-minded Node.js API for Eventopia, backed by **Supabase Postgres**. It implements the contract in
[`../docs/BACKEND.md`](../docs/BACKEND.md): staff auth, the public catalogue, scoped workspaces, private RSVP links,
application status lookups, the paged activity log, idempotent actions and the outbox.

```
Browser (Vite/React)  ──JSON + HttpOnly cookie──▶  Node.js (Express)  ──service role──▶  Supabase Postgres
        │                                                  │
        └────────── same domain engine (src/store) ────────┘
```

## Why the backend reuses the app's store

`docs/BACKEND.md` says the server must run *"the same code"* as the browser for actions such as
`bulkDecide → decideRegistration` or `autoSeat → assignTable`. Instead of maintaining a second implementation of
~80 business actions (and letting the two drift), the build bundles the app's own store (`src/store`, plus the pure
helpers in `src/lib`) into `src/generated/engine.mjs`. The backend hydrates that store from Postgres, runs the exact
action the browser sent, and persists only the rows that changed.

That is why: ticket codes, references, slugs, RSVP tokens, invitation expiry, capacity rules, seating constraints
and notification side effects all behave identically online and offline.

Generated files are git-ignored and rebuilt automatically by `npm run dev` / `start` / `build` / `seed`.

## Requirements

- Node.js **20+**
- A Supabase project (free tier is fine) — or `DB_DRIVER=file` for local development

## 1. Create the database

In your Supabase project, stop the backend, then run [`supabase/schema.sql`](supabase/schema.sql) in **SQL Editor**. It migrates existing event, reservation, and venue rows out of `records`; re-running it is safe.

It creates:

| Object | Purpose |
|---|---|
| `records` | Other app records, keyed `(collection, id)`, with `event_id` / `organizer_id` generated columns and indexes |
| `events` | Event name and organizer name, plus the domain payload |
| `reservations` | Event name and venue name, plus the domain payload |
| `venues` | Venue name and location, plus the domain payload |
| `staff_credentials` | staff name, role, and scrypt salt + hash |
| `sessions` | hashed session tokens (`id = sha256(token)`), expiry |
| `password_reset_codes` | hashed 6-digit codes, 15-minute lifetime |
| `idempotency_keys` | first answer per `(user, key)` for 24 h |
| `eventopia_commit(...)` | one transaction for record upserts/deletes **and** the idempotency record |
| `eventopia_activity_page(...)` | server-side keyset pagination for the audit log |

RLS is enabled on every table and no `anon` / `authenticated` policies exist: only the API (service role) can read
or write. Never expose the service-role key to the browser.

## 2. Configure

```bash
cd backend
cp .env.example .env
```

Fill in **Project Settings → API**:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...           # service_role, server-side only
APP_ORIGIN=http://localhost:5173           # your frontend origin (comma-separated list allowed)
PUBLIC_SITE_URL=http://localhost:5173      # used in email links
DB_DRIVER=supabase
```

Then install and create the first accounts:

```bash
npm install
npm run seed
```

`npm run seed` is idempotent. It creates one organizer, one admin (owner) and the platform settings row, and does
not overwrite existing passwords.

| Role | Email | Password |
|---|---|---|
| Organizer | `organizer@eventopia.test` | `Organizer#2026` |
| Admin (owner) | `admin@eventopia.test` | `Admin#2026` |

Change these in `.env` before seeding a real deployment (or sign in and change the passwords).

## 3. Run

```bash
npm run dev      # http://localhost:8787, restarts on change
npm start        # same, without watch
npm run build    # bundles to dist/server.mjs
npm run serve    # runs the production bundle
```

Health check: `GET /healthz`.

## 4. Connect the frontend

The app reads `VITE_API_URL` **at build time**. Either run the API on another origin:

```bash
# from the repository root
VITE_API_URL=http://localhost:8787 npm run dev
```

…with `APP_ORIGIN` in `backend/.env` pointing at the site (`http://localhost:5173`), or put both behind one origin
and use `/api`:

```bash
VITE_API_URL=/api npm run dev
```

The server accepts an optional `/api` prefix on every route (`/api/workspace` → `/workspace`), so a reverse proxy or
the existing Vite `/api` proxy can forward to it. Cross-origin cookies are `SameSite=Lax` by default; for a truly
cross-site frontend set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` (HTTPS required).

## Local development without Supabase

Set `DB_DRIVER=file` (or leave the Supabase variables empty) to persist to `backend/.data/dev.json`:

```bash
DB_DRIVER=file npm run seed
DB_DRIVER=file npm run dev
```

It implements the same contract, writes atomically (with a retry/fallback for Windows file locks), and is handy for UI
work and CI. It is **single-process only** and is not meant for real users.

## API

Base URL: `http://localhost:8787`. All responses are JSON; errors are `{ "message": "…" }`.

| Method & path | Auth | Notes |
|---|---|---|
| `GET /auth/me` | cookie | `{ user \| null }` |
| `POST /auth/login` | — | `{ email, password, remember }`; sets the HttpOnly cookie |
| `POST /auth/register` | — | always creates an `organizer` (role is never taken from the client) |
| `GET /auth/google/config` | — | public OAuth client ID for the Google button |
| `POST /auth/google/start` | — | verifies Google identity; sign in existing staff or email a code for new accounts |
| `POST /auth/google/verify` | — | verify code, require company name, create organizer and set session |
| `POST /auth/logout` | cookie | clears the cookie and the session row |
| `POST /auth/password/forgot` | — | always 2xx; emails a 6-digit code when the account exists |
| `POST /auth/password/reset` | — | `{ email, code, password }` |
| `POST /auth/password/change` | cookie | `{ current, next }` |
| `GET /public/data` | — | published events + venues + sessions + platform; `ETag`, `304` |
| `GET /workspace` | staff | scoped snapshot (admin = everything, organizer = own events) |
| `GET /workspace/inbox` | staff | organizer's guest messages and notifications; polled while the workspace is open |
| `GET /workspace/activity` | staff | `?limit=1..100&cursor=&q=&actor=&type=&role=` → `{ items, nextCursor, total }` |
| `GET /guest/:token` | token | one invitation's private slice |
| `POST /public/status` | — | `{ reference, email }`; padded to a 450 ms floor, rate-limited |
| `POST /actions/:name` | varies | store action; `contactHost` accepts public event messages (5 per IP / 10 min); `Idempotency-Key` supported |
| `POST /assistant/chat` | staff | Gemini-backed answers with role-scoped, aggregate Eventopia context |
| `GET /healthz` | — | liveness + driver info |

Every response carries `X-Request-Id` and `Server-Timing` (`app`, `db`, `ser`, `enc`, `total`). JSON ≥ 1 KB is
compressed with Brotli (or gzip). `/public/data` is `no-cache` + strong `ETag`; everything else is `no-store`.

## Security model

- **Sessions**: 256-bit random token in an `HttpOnly`, `SameSite` cookie; only its SHA-256 is stored.
  `remember: true` → persistent (`SESSION_DAYS`, default 30); otherwise a browser-session cookie.
- **Passwords**: scrypt with a random salt, constant-time comparison. Reset codes are hashed too (15 min).
- **Google sign-up**: Google ID tokens are verified against the configured client ID. New accounts must verify
  a hashed, 6-digit email code (15-minute expiry, five attempts) and provide a company name before creation.
- **Authorisation**: every action is checked server-side. Admin-only actions are listed explicitly; event-scoped
  actions require the session user to own the event (admins bypass); organizers may only edit their own profile
  fields; notification rows are private; venue edits are admin-only (adding one is allowed for any staff member).
  Client-supplied actor ids are always replaced with the session user.
- **Idempotency**: a write is applied at most once per `(user, Idempotency-Key)`. A repeat gets the stored answer
  with `Idempotent-Replayed: true`; the same key with different arguments is `422`. The answer is stored in the same
  transaction as the change.
- **Rate limits** (in-process): sign-in 10 / 10 min per IP+email; sign-up 10 / h per IP; Google sign-in 10 / 15 min per IP,
  code sends 3 / 15 min per email, code checks 15 / 15 min per IP; reset 5 / 15 min per IP;
  status lookups 20 / 10 min per IP (6 per reference+email); anonymous actions 60 / 10 min per IP.
- **Constant-time status lookup**: found and not-found take the same 450 ms and have the same shape.
- **Body limit** 6 MB (logos/pictures are data URLs).
- `X-Powered-By` is disabled; CORS only echoes configured origins and always allows credentials.

## Deployment

1. Run `supabase/schema.sql` against the production project.
2. `npm ci && npm run build` in `backend/`, then `npm run serve` (or point your platform at `dist/server.mjs`).
3. Environment: `NODE_ENV=production`, `DB_DRIVER=supabase`, `SUPABASE_*`, `APP_ORIGIN=https://your.site`,
   `PUBLIC_SITE_URL=https://your.site`, `COOKIE_SECURE=auto`, `TRUST_PROXY=true` if behind a proxy.
4. Build the frontend with the same public origin baked in:
   `VITE_API_URL=https://api.your.site npm run build` (from the repository root). Rebuild whenever the API URL changes.
   Behind a same-origin `/api` proxy, build with `VITE_API_URL=/api` **and**
   `VITE_PRERENDER_API_ORIGIN=https://api.your.site`; the first is what the browser calls, the second is only used to
   fetch published events while pre-rendering (Node cannot fetch a relative URL).
5. Terminate TLS in front of the API and keep it on the same site as the app when possible (first-party cookie).
6. Seed once: `npm run seed` (uses the `SEED_*` values; change them first).
7. Email: configure `GMAIL_USER` and `GMAIL_APP_PASSWORD` (a Google App Password; 2-Step Verification must be on).
   Set `MAIL_FROM` to the same Gmail address. `SMTP_URL`, when set, overrides the Gmail settings. Without SMTP,
   messages remain in the database outbox with a failed delivery status; they are not reported as sent.
8. Google sign-in: create a Web OAuth Client ID in Google Cloud Console, allow the local frontend origin
   (`http://localhost:5173`) and deployed site origin, then set `GOOGLE_CLIENT_ID` in the backend environment.
   The frontend receives this public ID from `/auth/google/config`; no client secret is needed.
9. AI assistant: set `GEMINI_API_KEY` in the backend deployment environment (never in a frontend `VITE_*` variable).
    `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. Only role-scoped event summaries, aggregate counts and planning
    data are sent; guest names, emails, RSVP links, ticket codes and credentials are excluded.
10. Test the deployed origin before the demo: `GET /healthz`, sign in (cookie survives a reload), load `/workspace`,
   and open an RSVP link from a real email — links use `PUBLIC_SITE_URL`, so that value must be the live site.
11. Free tiers that sleep add tens of seconds to the first request. Keep the instance warm for the demo (a 5-minute
   ping to `/healthz`, or an always-on plan).
12. Rate limits are in-memory and configurable without a code change: `RATE_ACTIONS_PER_MINUTE` (signed-in, default
    300), `RATE_ACTIONS_ANON_PER_10_MINUTES` (default 60 per IP), `RATE_STATUS_PER_10_MINUTES` (default 20 per IP) and
    `RATE_STATUS_EMAIL_PER_10_MINUTES` (default 6). Raise the anonymous ones when many guests share one venue network.
13. Put the API in the same region as the Supabase project — every action is 2–3 database round-trips, so a distant
    region shows up directly in click-to-response time. Sessions are cached in memory for 60 seconds per instance, so
    authenticated reads avoid one of those round-trips.

### Separate frontend and API domains

`SameSite=Lax` cookies are not sent on cross-site requests. If the app is on `https://app.example.com` and the API on
`https://api.example.com`, set:

```env
APP_ORIGIN=https://app.example.com
PUBLIC_SITE_URL=https://app.example.com
COOKIE_SAME_SITE=none
COOKIE_SECURE=true
TRUST_PROXY=true
```

Alternatively, proxy `/api/*` from the frontend host to the API so the cookie stays first-party (`SameSite=Lax`).

On Vercel the proxy is one rewrite that must come **before** the SPA fallback in `vercel.json`, with
`VITE_API_URL=/api` (and `VITE_PRERENDER_API_ORIGIN=https://api.example.com`) at build time:

```json
"rewrites": [
  { "source": "/api/:path*", "destination": "https://api.example.com/api/:path*" },
  { "source": "/(.*)", "destination": "/app.html" }
]
```

The catch-all alone would answer `/api/*` with the app shell. If a host does not forward `Set-Cookie` through a
proxy, use the separate-domain setup above instead.

### Scaling note

The domain engine is in-process, so **one API instance owns the data**. Actions are serialised inside the process
and committed transactionally to Postgres. Running several instances would give each its own copy of the store; if
you need horizontal scaling, add a shared lock/queue (or move each action's write path to a Postgres function) before
scaling out. Reads can already be served by any instance.

## Project layout

```
backend/
  src/
    index.ts            boot: config → database → hydrate engine → listen
    app.ts              Express routes, CORS, /api prefix, error handling
    config.ts           env parsing/validation
    http.ts             JSON + compression + ETag + Server-Timing + X-Request-Id
    auth.ts             cookies, sessions, current user, /auth/*
    actions.ts          POST /actions/:name — authz, idempotency, diff + commit
    domain.ts           in-memory snapshot, scoped reads, record helpers
    crypto.ts           scrypt, SHA-256, tokens, ids
    mailer.ts           SMTP delivery (or console) for outbox messages
    rate-limit.ts       in-process fixed-window limits
    store/
      types.ts          Persistence contract
      supabase.ts       Postgres driver (RPCs)
      file.ts           local JSON driver
    engine/
      zustand-shim.ts   React-free zustand for the bundled store
    generated/          engine.mjs (built from ../../src, git-ignored)
  scripts/
    build-engine.mjs    esbuild: src/store → src/generated/engine.mjs
    engine-entry.ts     the bundle's entry point
  supabase/schema.sql   tables, indexes, RLS, RPCs
  .env.example
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Supabase is not reachable or the schema is missing` | Run `supabase/schema.sql`, and check `SUPABASE_URL` / service-role key |
| Sign-in works but the app says "Please sign in" | Cookie blocked: same-site? `APP_ORIGIN` exact origin? `COOKIE_SECURE` matches HTTPS? |
| `CORS` error in the browser | Add the site origin to `APP_ORIGIN` (no trailing slash, exact scheme+host+port) |
| No accounts after boot | Run `npm run seed` |
| Emails don't arrive | Check the outbox delivery status and backend logs for `[mail]` errors. Configure `GMAIL_USER` and `GMAIL_APP_PASSWORD`, and ensure outbound SMTP is allowed. |
| `No staff accounts yet` warning | Expected on a fresh database before seeding |
| Changes rejected with 403 | The action is admin-only, or the event belongs to another organizer |
