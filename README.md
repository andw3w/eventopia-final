# Eventopia

Eventopia is an event management frontend: invitation-only and application-based events, private RSVP links, QR passes, seating,
door check-in, budgets, feedback and certificates.

It ships **frontend only and empty**. It has no sample data, no demo accounts and no browser storage. All data comes from a
backend you connect (see [`docs/BACKEND.md`](docs/BACKEND.md)). All amounts are in **Philippine pesos (₱)**.

## Quick start

Requirements: Node 18+ and npm 9+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check → client build → SSR build → pre-render (dist/)
npm run preview    # serve the production build
```

### Trying it with accounts

Start the bundled backend (below) and open the site against it, then sign in with the seeded accounts:

| Role | Email | Password |
|---|---|---|
| Organizer | `organizer@eventopia.test` | `Organizer#2026` |
| Admin | `admin@eventopia.test` | `Admin#2026` |

The backend implements `docs/BACKEND.md`, keeps sessions in an HttpOnly cookie and saves everything to Supabase.
See [`backend/README.md`](backend/README.md).

### Connecting a backend

```bash
VITE_API_URL=https://api.example.com npm run build
```

Without `VITE_API_URL` the site still runs and is fully navigable: public pages show empty states, sign-in and sign-up explain that no
server is connected, and the workspaces stay locked. With it, the app loads public events, staff sessions (HttpOnly cookie),
workspaces and guest links from your API, and sends every change as an action. The full contract is in `docs/BACKEND.md`.

### Bundled backend (Node.js + Supabase)

A complete implementation of that contract lives in [`backend/`](backend/README.md): Node.js + Express, Supabase Postgres,
scrypt passwords and HttpOnly sessions, idempotent actions, scoped workspaces, the paged activity log and email outbox.

```bash
cd backend
cp .env.example .env   # add SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
npm install
npm run seed           # creates the organizer + admin accounts
npm run dev            # http://localhost:8787
```

Then point the site at it (`VITE_API_URL=http://localhost:8787 npm run dev`). The backend reuses the app's own store as
its domain engine, so both sides apply exactly the same rules. See [`backend/README.md`](backend/README.md) for the
Supabase setup (one SQL file), configuration, deployment and the local `DB_DRIVER=file` fallback.

From the repository root you can also run `npm run dev:backend` and `npm run seed:backend`.

## Automated tests

Browser tests (Playwright) open the real site in Chrome and click through it like a visitor: every page, sign-in and
sign-up, and the main flows (create event → apply → approve → RSVP → check-in), on desktop and phone. They run
automatically on every push via GitHub Actions.

```bash
npx playwright install --with-deps chromium   # once per machine
npm run test:e2e          # run everything (builds the site, starts a throwaway test backend)
npm run test:e2e:ui       # interactive runner
npm run test:e2e:report   # open the last report (screenshots, video, traces of failures)
```

`E2E_REUSE_BUILD=1` skips the build; `E2E_WORKERS=N` sets how many browsers run at once. Details and how to write tests:
`e2e/README.md`; coverage and plan: `docs/TESTING.md`.

## Who uses it

| Area | Path | Access |
|---|---|---|
| Public site | `/`, `/events`, `/events/:slug`, `/status`, `/privacy` | Anyone. Guests apply without an account. |
| Guest links | `/rsvp/:token`, `/guest/:token` | Anyone with the private link from their email |
| Organizer workspace | `/organizer/*` | Organizer accounts (anyone can sign up as an organizer) |
| Admin workspace | `/admin/*` | Admin accounts, created on the server only |

## Tech stack

Vite 6, React 18, TypeScript 5, Tailwind CSS 3, framer-motion, GSAP and Lenis (landing motion), Zustand (in-memory state), React Router 6,
react-hook-form with zod, date-fns, jsPDF, qrcode and html5-qrcode. Fonts are bundled locally.

## Project structure

```
src/
  api/          backend client: config (VITE_API_URL), fetch wrapper, auth and data endpoints
  store/        in-memory state: data collections, session, sync with the API, UI, toasts
  types/        record types (the shape the backend returns)
  pages/        public, auth, guest, organizer, admin, studio and shared screens
  components/   UI kit, landing sections, event and studio components, motion primitives
  layouts/      workspace shell: sidebar, top bar, mobile nav, command palette
  lib/          formatting, selectors, PDF/CSV export, QR, certificates, planning assistant
  styles/       design tokens and global CSS
  entry-server.tsx + scripts/prerender.mjs   build-time pre-rendering of public pages
public/         favicon, robots.txt, placeholder artwork
docs/BACKEND.md the API contract (docs/TESTING.md: test coverage and plan)
e2e/fixtures/mock-backend/  deterministic test-only backend for the Playwright suites
backend/        Node.js + Express + Supabase implementation of the contract (see backend/README.md)
e2e/            Playwright browser tests (pages, auth, flows, features) + .github/workflows/e2e.yml
playwright.config.ts
```

## Deployment notes

### Frontend

- Build with the public API origin baked in: `VITE_API_URL=https://api.your.domain npm run build` (it is read at build
  time, so rebuild whenever the API URL changes). Use `VITE_API_URL=/api` only when a proxy serves the API on the same
  origin; in that case also set `VITE_PRERENDER_API_ORIGIN=https://api.your.domain` so the build-time prerenderer can
  fetch published events (Node cannot fetch a relative URL).
- Serve `dist/` as static files. Unknown paths must fall back to `dist/app.html`; the pre-rendered pages have their own
  `index.html`. The build writes a Netlify/Cloudflare `_redirects` rule (`/* /app.html 200`); `vercel.json` contains the
  equivalent rewrite for Vercel.
- Cache headers and basic security headers ship in `vercel.json` (Vercel) and `dist/_headers` (Netlify/Cloudflare).
  Hashed `/assets/*` are immutable for a year, `/images/*` for a week, HTML revalidates.
- **`/api` is not proxied by the catch-all rewrite.** If you build with `VITE_API_URL=/api` on a static host, add a
  rewrite for `/api/*` to the API origin *before* the SPA fallback (Vercel: see
  [`backend/README.md`](backend/README.md#separate-frontend-and-api-domains)); otherwise build with the absolute API
  origin. The prerender step warns when a relative base has no origin to fetch from.
- Set the site origin used in canonical URLs and the sitemap with `SITE_URL` at build time. It defaults to
  `https://eventopia.app`, and the build prints a warning when it is not set.
- Event photos are not bundled. Every image currently uses `public/images/placeholder.svg`
  (see `src/lib/eventImages.ts` to point images at your own storage or CDN).

### API

- Run `backend/` against Supabase (`DB_DRIVER=supabase`) and set `APP_ORIGIN` to the exact deployed frontend origin,
  `PUBLIC_SITE_URL` to the deployed site (email links use it), and `TRUST_PROXY=true` behind a proxy.
- If the frontend and API are on **different sites**, set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` (HTTPS
  required) and list the exact frontend origin in `APP_ORIGIN`. Same-origin (a reverse proxy at `/api`) keeps the
  default `SameSite=Lax` cookie and needs no CORS configuration.
- See [`backend/README.md`](backend/README.md#deployment) for the full checklist.
