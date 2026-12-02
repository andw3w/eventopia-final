# Eventopia — performance, API communication and testing

How the app talks to its backend, what was optimised, how it is measured and what still depends on the production
server and host. **Lab numbers in this file were measured in the sandbox described below; production numbers need
a staging/production backend and real visitors (field data).** Nothing here is an estimate presented as a
measurement — every number is labelled with where it came from.

Measurement environment (lab): Intel Xeon @ 2.6 GHz ×2, 2 GB RAM, Linux, headless Chromium (software rendering),
production build + prerender served by `vite preview` (pre-compressed br/gz), E2E test backend
(`e2e/fixtures/mock-backend/server.mjs`)
on the same machine. Desktop profile 10 Mbps / 40 ms; mobile profile Slow 4G + 4× CPU throttling. Medians of 3 cold
runs per page. Raw data: `qa/perf/before/`, `qa/perf/after/`, `qa/network/before/`, `qa/network/after/`.

---

## 1. Architecture and compatibility

Unchanged stack: React 18.3.1, TypeScript 5.6, Vite 6, Zustand 5, React Router 6, native `fetch`, Playwright.
**No dependency was added.** Compression, ETags, request ids, timing headers and idempotency use Node built-ins
(`node:zlib`, `node:crypto`) in the mock and the platform `fetch` / `AbortController` / `crypto.randomUUID` in the
browser.

Central layers (still the only places that talk to the network):

| Layer | File | Role |
|---|---|---|
| HTTP client | `src/api/client.ts` | `request()`: time limits, cancellation, shared in-flight GETs, GET retry with backoff, idempotency keys, auth epoch |
| Endpoints | `src/api/data.ts`, `src/api/auth.ts` | contracts; `/public/data` revalidated copy; paged activity log |
| Sync | `src/store/sync.ts` | route-scoped loaders, ordered change queue, stale-response guards, reconciliation |
| Session | `src/store/session.ts` | session restore, `loadRouteData()` (what each route needs) |

The store still applies every change locally first (instant UI) and mirrors it to `POST /actions/:name`; the server
re-runs the same action and stays the source of truth.

## 2. Bottlenecks found (before)

Measured with `e2e/network.spec.ts` against the unchanged code (`qa/network/before/*.json`):

| Operation | Requests before | Why |
|---|---|---|
| Drag one table across the floor | one `updateTable` **per pointer move** (dozens per drag) | `onItemPointerMove` wrote to the store → each write was a POST |
| 8 arrow-key nudges | **8** `updateTable` | one save per key press |
| Banquet preset (7 items) | **7** `addTable` | `onPreset` looped `addTable` |
| Assistant plan (3 tasks) | **3** `saveTask` | loop |
| Admin bulk suspend (3 users) | **3** `updateUser` | frontend loop, no server-side bulk rules |
| Any nested action (`bulkDecide`, `autoSeat`, …) | outer call **plus every inner call** sent | the sync wrapper forwarded nested calls (and the server applied them twice) |
| Open `/login` | `/public/data` + `/auth/me` | public catalogue loaded on every route |
| Open a staff page | `/public/data` + `/auth/me` + `/workspace` | public catalogue loaded on staff pages, then overwritten — a race decided which `events` won |
| API responses | uncompressed, `no-store` everywhere, no ETag, no timing, no request id | mock `send()` |

Other findings: changes were sent concurrently (a "create" could overtake its own "edit"); a workspace response that
started before a change could overwrite it; after sign-out an in-flight workspace response could still land; any
signed-in organizer could call `updateUser` on **any** account (role/status) — fixed (see §12).

## 3. Files and functions modified

| File | Change |
|---|---|
| `src/pages/organizer/Seating.tsx` | Live position state (`live`) drawn at most once per frame (rAF); `endMove()` commits **one** `updateTable` on `pointerup`; `pointercancel` / `lostpointercapture` restore the original position and send nothing; keyboard nudges move instantly and save 400 ms after the last press (`flushKeys`, also on blur/unmount); presets use `addTablesBatch`. Visuals, transitions and keyboard/ARIA behaviour unchanged. |
| `src/store/workflow.ts` | `addTablesBatch(eventId, items)` (validate all → insert all). |
| `src/store/data.ts` | `bulkUpdateUsers(ids, {status}, actorId)`, `createTasksBatch(eventId, tasks, actorId)`; `saveTask` returns its id; `withServerSync` only forwards the **outermost** call. |
| `src/pages/organizer/Assistant.tsx` | plan → one `createTasksBatch` (deadline, priority, description, assignee kept). |
| `src/pages/admin/Users.tsx` | bulk activate/suspend → one `bulkUpdateUsers`. |
| `src/pages/admin/Audit.tsx` | server-paged log (`usePagedActivity`): filters/search on the server, cursor "Show more", debounced search with cancellation, CSV export pages through the server. Same markup. |
| `src/pages/admin/Organizers.tsx` | "Recent actions" asks the paged log for that organizer (`RecentActions`). |
| `src/api/client.ts` | rewritten internals, same `request()` signature (+ options). |
| `src/api/data.ts` | `/public/data` ETag copy, `invalidatePublicData`, `activity()` pages, idempotency keys on actions. |
| `src/store/sync.ts` | route scope, ordered queue, `settled()`, sequence/epoch/mutation guards, guest-request cancellation. |
| `src/store/session.ts`, `src/App.tsx` | `loadRouteData(pathname)` replaces "load everything on mount". |
| `src/layouts/Sidebar.tsx`, `Masthead.tsx`, `Marquee.tsx` | `contains(relatedTarget)` guarded (`instanceof Node`) — fixed a page error the tests caught during pointer drags. |
| `e2e/fixtures/mock-backend/server.mjs` | compression, ETag/304, `Server-Timing`, `X-Request-Id`, idempotency store, `/workspace/activity`, admin gate + session actor for bulk actions, `updateUser` self-only rule, workspace activity trimmed to newest 100. |
| `vite.config.ts` | `apiPreconnect()` (cross-origin API only); preview serves ETag/Last-Modified/304 for pre-compressed files. |
| `playwright.lab.config.ts`, `package.json` | `lab:build`, `test:network`; lab build timeout 600 s. |
| `e2e/*` | `network.spec.ts`, `api-contract.spec.ts`, `support/network.ts`, visual masks/`screenshot.css`, caching-audit fix for worker scripts. |
| `.github/workflows/e2e.yml` | production build step, network artefact, new `lab` job (perf + visual). |

## 4. New endpoints and contracts

Full contract: `docs/BACKEND.md` → *Conventions*, *Data*, *Bulk actions*.

- `POST /actions/addTablesBatch` · `createTasksBatch` · `bulkUpdateUsers` — one request, validated as a whole, all-or-nothing, ids kept.
- `GET /workspace/activity?limit&cursor&q&actor&type&role` → `{ items, nextCursor, total }` (keyset pagination).
- Headers: `Idempotency-Key` (requests), `X-Request-Id`, `Server-Timing`, `ETag`/`If-None-Match`, `Content-Encoding`, `Idempotent-Replayed`.

## 5. Optimisations

**Fewer requests:** one save per drag / per key burst / per preset / per plan / per bulk user change; nested actions
sent once; route-aware loading (no catalogue on `/login` or staff pages; workspace only on staff pages; `/auth/me`
once per page load); identical in-flight GETs shared (keyed by URL + headers + auth epoch, removed on settle, never
for writes); the public catalogue is reused across public pages for 60 s and then revalidated with its ETag (304, no
body) — and invalidated after any change that can affect it (publish, event/venue/session/platform edits).

The organizer inbox refreshes every 30 seconds while the tab is visible and immediately when the tab becomes visible again.

**Smaller responses:** br/gz for JSON ≥ 1 KB; `/workspace` carries only the newest 100 activity entries (older ones
are paged on demand).

**Reliability:** time limits (15 s GET / 20 s write); cancellation via `AbortSignal` (guest pages on leave, audit
searches when superseded; a shared GET is only cancelled when *every* caller has left); GET retry with exponential
backoff + jitter (`Retry-After` honoured, never on 4xx); writes never retried blindly — one retry only when no answer
arrived, with the same idempotency key; changes sent in order; stale responses never applied (sequence numbers, auth
epoch, "was a change sent meanwhile?" check with refetch after `settled()`).

**Not done on purpose:** no `Promise.all` was added — the only parallel loads (catalogue + session) were already
independent, and the workspace genuinely depends on `/auth/me`. No bootstrap endpoint: after route-aware loading a
staff page needs exactly `/auth/me` → `/workspace` (a bootstrap would save one round trip on staff reloads only;
documented as optional in §13).

## 6. Requests before / after

See the tables filled from `qa/network/*` in the final report section at the end of this file (§14).

## 7. Timings before / after

Lab tables: `qa/perf/before/report.md` vs `qa/perf/after/report.md`; summary in §14. Per-call API durations (browser
side) are in `qa/network/after/*.json`. `Server-Timing` is asserted present by `api-contract.spec.ts` but its values are
not recorded there: the mock's numbers are sub-millisecond and say nothing about production.

## 8. Cold / warm cache

The perf suite loads every page cold (empty cache) and warm (second visit). Warm visits re-use hashed assets
(1-year immutable) and revalidate HTML (ETag/Last-Modified → 304) and `/public/data` (ETag → 304). Private data
(`/workspace`, `/auth/me`, `/guest/:token`, `/public/status`, `/actions/*`) is `no-store`: never in the HTTP cache, never
in a shared cache, never reused across accounts (the in-memory dedup key includes the auth epoch, which changes on
sign-in/sign-out, and loaders drop answers from an older epoch).

## 9. Core Web Vitals

Budgets (`e2e/perf/budgets.ts`): LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1, plus FCP/TTFB/transfer/JS/request budgets and
regression limits against `e2e/perf/baseline.json` (recorded from the unchanged code). Lab values are medians of 3
runs; **p95 needs ≥ 20 runs** (`PERF_RUNS=20`) and is reported only when collected. Field CWV (real visitors) must be
collected separately (e.g. `web-vitals` → analytics, or CrUX); this repository has no field data.

## 10. Browser tests

- `npm run test:e2e` — functional suite + `network.spec.ts` (request counts per operation, duplicates, methods, sizes,
  timings, route loads, headers) + `api-contract.spec.ts` (idempotency, all-or-nothing, permissions, pagination,
  compression, request ids, no-store).
- `npm run test:perf` — lab CWV, transfer, requests, INP, scrolling, memory, caching audit.
- `npm run test:visual` — screenshot comparison.

## 11. Visual regression

`toHaveScreenshot` on desktop 1440, tablet 834, phone 390, dark + light (tablet: dark). Never updated automatically.
Elements that move forever (marquee, the hero pass and the "intelligently" light sweep, the hero light canvas) are
masked/hidden **only in screenshots**; a separate test proves the animations still run.

## 12. Security and consistency

- Bulk actions are checked on the server (`bulkUpdateUsers` admin-only → 403 for organizers; own account skipped).
- The server replaces client actor ids with the session user for the actions listed in `BACKEND.md`.
- `updateUser` by a non-admin: own account, profile fields only (was: any account, any field).
- Idempotency keys make retries and double submissions safe; same key + different body → 422.
- No private data in shared caches; ETag only on the public catalogue.
- Stale responses never overwrite newer state; failed changes trigger a re-fetch of the server state.
- Tokens: the session stays an HttpOnly cookie; guest tokens appear only in the path of `/guest/:token` (never logged
  by the mock; production logs must redact that path segment). `X-Request-Id` values are sanitised.
- `Status.tsx` keeps its 450 ms equal-delay. **Recommendation:** also enforce a constant-time answer and rate limiting
  on the server (`POST /public/status`), because a client delay can be bypassed by calling the API directly.

## 13. Remaining work and production dependencies

Needs the production backend / host (not available here — **no claim is made about them**):

- HTTP/2 or HTTP/3, keep-alive, TLS and same-origin `/api` routing at the host/CDN; `Access-Control-Max-Age` if the
  API stays cross-origin. Verify with `curl -I --http2` and the browser's protocol column on staging.
- Brotli/gzip for API responses in production (the mock proves the client handles it; measure on staging).
- Database indexes (`activities(createdAt DESC, id DESC)`, `(actorId, createdAt)`, `registrations(eventId, status)`,
  `tables(eventId)`, `tasks(eventId)`), N+1 checks and **transactions** for bulk actions and idempotency records —
  inspect the real backend before claiming any of this.
- `Server-Timing` with real `db;dur` from the production server; request-id propagation into its logs.
- Field CWV collection; p95 from ≥ 20 lab runs or field data; latency tests against staging (lab latency is local).
- Workspace trimming beyond the activity log: Attendees, check-in, analytics and seating still compute from the full
  `registrations` list in `/workspace`. `Attendees.tsx` paginates the *display* only. Moving them to server pages
  (`/workspace/registrations?event&status&q&cursor`) and aggregates (`/workspace/analytics?event`) is the next step;
  it touches ~15 pages that read `registrations` from the store, so it was not done in this pass.
- Optional `GET /bootstrap` (session + workspace in one response) — saves one round trip on staff reloads.
- Images without `loading="lazy"`/`decoding` (Branding, GuestShell, Dashboard, CompanyLogo, Misc) — small, unchanged
  here to keep screenshots identical; candidates for a reviewed follow-up.
- Over budget in **both** runs (not caused by this work, not fixed by it): mobile LCP on every page (throttled 4× CPU +
  slow 4G, software rendering: 3.0–6.6 s), landing INP (desktop 608 ms, mobile 664 ms), organizer INP (256 ms) and
  desktop landing CLS (0.101 vs 0.1). Desktop landing LCP (2344 ms) is **within** the 2.5 s budget. Landing fixes need
  design-approved changes to the hero, which this task excluded.
- The scroll FPS metric of the lab reports 0 (measurement bug in the probe); TBT-while-scrolling is the usable number.
- Visual suite: `organizer-new-event` has a preview card that floats forever (`y: [0,-6,0]`, 6 s) and tilts toward the
  pointer; it is not frozen in screenshots, so that test passes or fails by timing. Needs a reviewed decision (see §14).

## 14. Measured results (before → after)

Machine: 2 vCPU Xeon, 2 GB RAM, headless Chromium, local mock API (so network latency ≈ 0 and API times are tiny).
Lab medians of 3 cold runs; **no p95** (needs ≥ 20 runs). Everything below is measured; nothing is estimated.

### Requests per operation (`qa/network/before|after/*.json`)

| Operation | Before | After |
|---|---|---|
| Drag a table across the floor | a save on every move + a page error (`contains`) | 0 while dragging, **1** `updateTable` on release |
| 8 arrow-key nudges | 8 × `updateTable` | **1** (400 ms after the last press) |
| Apply a 7-table preset | 7 × `addTable` | **1** `addTablesBatch` |
| Assistant plan (3 tasks) | 3 × `saveTask` | **1** `createTasksBatch` |
| Suspend 3 users | 3 × `updateUser` | **1** `bulkUpdateUsers` |
| Open `/login` | `/public/data` + `/auth/me` | `/auth/me` only |
| Public page navigation | `/public/data` + `/auth/me` | same 2, each once (no duplicates) |
| Staff page load | `/public/data` + `/auth/me` + `/workspace` | `/auth/me` + `/workspace` |
| Repeat `/public/data` | 200 with full body | 304 (ETag) |

### Lab timings (`qa/perf/before|after/report.md`)

| Desktop | LCP | Requests | Warm transfer | JS exec |
|---|---|---|---|---|
| landing | 2384 → 2344 ms | 23 → 23 | 26.1 → 0.9 KB | 447 → 430 ms |
| login | 636 → 632 ms | 32 → 31 | 10.9 → 0.5 KB | 138 → 120 ms |
| organizer | 932 → 832 ms (TBT 49 → 0) | 26 → 25 | 18.2 → 2.7 KB | 188 → 152 ms |
| events | 616 → 604 ms | 27 → 27 | 13.6 → 0.9 KB | 156 → 126 ms |
| event detail | 524 → 520 ms | 23 → 23 | 10.9 → 0.9 KB | — |

Mobile LCP (throttled): landing 6756 → 6552 ms, login 4880 → 4604, organizer 5716 → 5680, events 5000 → 5032,
event detail 5040 → 5028, guest access 3972 → 3980, privacy 3008 → 3020 (differences under ~1 % are noise).
Mobile JS execution: landing 2601 → 2265 ms, login 772 → 322 ms. Mobile TBT while scrolling: 638 → 79 ms.

INP (desktop / mobile): landing 1184 → 608 / 936 → 664 ms; organizer 360 → 256 / 680 → 256 ms; events 80 → 48 /
96 → 96 ms; login 72 → 24 / 112 → 56 ms. Mixed results: landing TBT on mobile 595 → 718 ms; idle CPU on mobile, hero
70 → 62 %, footer 57 → 70 % (single runs; the footer number is within run-to-run variation seen on this machine).

Caching audit "Problems": before — HTML without ETag, API responses uncompressed; after — none.

### Tests

- Functional + network + contract e2e: **151 passed, 3 skipped, 0 failed** (desktop + phone; before this work: 132/3).
- Network + contract: 18/18 on two consecutive runs.
- Visual (against baselines recorded from the *unchanged* code): **60 passed, 1 failed, 18 skipped** (skips = phone/tablet
  variants not defined). The failure, `organizer-new-event · light` (desktop), is test timing, not a UI change: the
  floating preview card (see §13) and, in the old recording, the sidebar rail caught collapsed because the pointer was
  parked before the shell mounted. `open()` now waits for the shell, so the rail state is deterministic (expanded under
  the parked pointer, as in all other workspace baselines). Re-recording that one baseline and freezing the preview
  card in screenshots needs a human decision; nothing was updated automatically.

