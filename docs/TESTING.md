# Automated testing

Eventopia has an automated **browser test suite** (Playwright Test, TypeScript). It opens the real production build in
Chrome, acts like a visitor, and checks the result: on desktop and phone, against a deterministic E2E test backend
with a fresh database each run.

- **Run locally:** `npm run test:e2e` (one command: build, start the test backend, run everything).
- **On every push / pull request:** GitHub Actions (`.github/workflows/e2e.yml`). A failed run attaches the full
  report with screenshots, video and step-by-step traces.
- **How to run, debug and write tests:** [`e2e/README.md`](../e2e/README.md).

## Suites

| Command | What | Where |
|---|---|---|
| `npm run test:e2e` | Functional suite (desktop + `@phone`), **API request counts** (`e2e/network.spec.ts`) and **API contracts** (`e2e/api-contract.spec.ts`) | `e2e/*.spec.ts`, ports 4174/8788 |
| `npm run test:network` | Only the request-count and contract specs (desktop) | writes `e2e/.output/network/*.json` |
| `npm run lab:build` | Production build + SSR + prerender for the lab (run once; then `LAB_REUSE_BUILD=1`) | `e2e/.output/lab-site` |
| `npm run test:perf` | Lab Core Web Vitals, transfer, requests, INP, scrolling, memory, caching audit; fails on budget breaches and regressions against `e2e/perf/baseline.json` | report: `e2e/.output/perf/report.md` |
| `npm run test:visual` | Screenshot comparison, desktop 1440 / tablet 834 / phone 390, dark + light | approved images: `e2e/visual/__screenshots__/` |
| `npm run test:visual:update` | Re-record screenshots — **only after a reviewed, approved design change** | |

### What the API tests guarantee

- One completed seating drag → exactly one `updateTable`, none while the pointer is down; 8 arrow-key nudges → ≤ 2 saves.
- A seating preset → one `addTablesBatch`; an assistant plan → one `createTasksBatch`; a bulk suspend → one `bulkUpdateUsers`.
- An organizer calling `bulkUpdateUsers` → 403; spoofed actor ids are ignored; only `status` changes in bulk.
- Batches are all-or-nothing and keep the browser's ids; a repeated `Idempotency-Key` is applied once (same key + different body → 422).
- `/login` loads no catalogue and one `/auth/me`; a staff page loads `/auth/me` and `/workspace` once each, no catalogue, no overlapping duplicate GETs; public in-app navigation reuses the catalogue.
- Every API response has `Server-Timing` (`total;dur=`) and `X-Request-Id`; `/public/data` is `no-cache` + ETag and answers 304; `/workspace` and `/auth/me` are `no-store`; JSON ≥ 1 KB is compressed.

### Visual tests: determinism

Fixed data (`e2e/lab/data.ts`), clock, locale, time zone, viewport and fonts; CSS animations disabled during capture.
Things that move forever are excluded from pixels only: the hero light canvas and the hero Event pass are hidden by
`e2e/visual/screenshot.css`, the marquees and the "intelligently" light sweep are masked. A dedicated test
("the animations still run") checks that these animations really run. Pages without a theme switch are opened in
light mode by switching on the landing page and navigating in-app.

### CI

`.github/workflows/e2e.yml`: job **e2e** (tsc, e2e typecheck, `npm run build`, functional + network + contract tests,
reports as artefacts) and job **lab** (`lab:build`, perf, visual; perf tables and screenshot diffs as artefacts). No
fixed waits for synchronisation: tests wait on state (`expect.poll`, network idle); the only timed pauses are the
scroll-settle in visual tests and the 400 ms key-burst window being tested.

## Team rules

1. **No feature without a test.** The pull request says which spec covers it.
2. **Bug fix = failing test first**, then the fix, so the bug can't return silently.
3. **Select by what users see** (`getByRole`, `getByLabel`, `getByPlaceholder`, `getByText`); `data-testid` only as a
   last resort; never Tailwind classes.
4. **No fixed sleeps.** Playwright waits automatically; use `expect(...)` / `expect.poll()`.
5. **Both viewports pass** before merging.
6. **Protect the main branch** on GitHub (Settings → Branches → require the "Browser tests" check) so a red suite
   blocks the merge.
