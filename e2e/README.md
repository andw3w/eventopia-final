# Browser tests (Playwright)

Automated tests that open Eventopia in a real Chrome, click around like a visitor, and check that everything still
works. They run with one command locally and automatically on every push (GitHub Actions).

## Run them

```bash
npm run test:e2e             # everything: builds the site, starts a test backend, runs desktop + phone
npm run test:e2e:ui          # interactive: pick tests, watch them run, time-travel through each step
npm run test:e2e:report      # open the HTML report of the last run (screenshots, video, trace on failures)
npm run typecheck:e2e        # type-check the test code
```

First time on a new machine: `npx playwright install --with-deps chromium`.

Run a subset:

```bash
npx playwright test e2e/auth.spec.ts             # one file
npx playwright test -g "wizard"                  # tests whose name matches
npx playwright test --project=setup --project=phone   # phone only
npx playwright test --headed                     # watch the browser
```

Handy switches (environment variables):

| Variable | Effect |
|---|---|
| `E2E_REUSE_BUILD=1` | Skip the build and reuse the last one in `e2e/.output/site` (saves ~20 s when only tests changed) |
| `E2E_WORKERS=N` | How many browsers run in parallel (default: half the CPU cores; 2 on CI). Use 1–2 on small machines |
| `CI=1` | CI behaviour: one retry for flaky tests, GitHub annotations |

## How it works

`npm run test:e2e` does all of this by itself (see `playwright.config.ts`):

1. Builds the **production** site (`vite build`, same as what users get) into `e2e/.output/site`.
2. Starts the **E2E test backend** (`e2e/fixtures/mock-backend/server.mjs`) on port 8788 with a **fresh, throwaway
   database** (`e2e/.output/db.json`), so every run starts from the same seeded data and never touches real data.
3. Serves the site on port 4174 (`vite preview`, with `/api` proxied to the test backend). Your normal dev ports
   (5173, 8787, 4173) are left alone, so you can keep the real backend running.
4. Signs in once as the organizer and the admin (`auth.setup.ts`) and saves the sessions, so most tests start
   already signed in.
5. Runs every spec as **desktop** (1440×900). Tests tagged `@phone` also run as **phone** (Pixel 7, 390×844).

Every test fails automatically if the page throws a JavaScript error or logs a console error, or shows the
"Something went wrong" screen.

Everything generated goes into `e2e/.output/` (git-ignored): report, failure screenshots/videos/traces, the build,
the test database.

## What's covered

| File | What it checks |
|---|---|
| `pages.spec.ts` | Every page loads: public pages, every organizer and admin page in the navigation, editors and detail pages, 404, invalid links, old addresses redirect. No `$` amounts anywhere. |
| `auth.spec.ts` | Sign in (both roles), wrong password, validation, redirect back after sign-in, admin pages and admin actions refused to organizers, sign out, sign up (new organizer appears for admin review), duplicate email, password reset with the emailed code, sign-in/sign-up layout doesn't shift. |
| `flows.spec.ts` | Organizer creates and publishes an event with the wizard (adding a venue inline) → public page. Visitor applies (3 steps) → checks status → organizer approves → guest accepts the RSVP → guest page with pass → door check-in by code (and "already checked in" the second time). Direct invitation → decline → accept after all. Admin approves a new organizer. |
| `features.spec.ts` | Public event search, peso prices and "Free", no sideways scrolling on phones, search palette (Ctrl+K), theme switch, event status filters, phone "More" menu. Regression checks for bugs fixed earlier (venue form focus, "Free" in the price field, closed search palette blocking clicks). |

## Writing a new test

```ts
import { test, expect, STORAGE, seedEvent } from './support/fixtures';

test.describe('organizer', () => {
  test.use({ storageState: STORAGE.organizer });           // start signed in (or STORAGE.admin)

  test('does the thing @phone', async ({ page, orgApi }) => { // @phone = also run on the phone project
    const { event } = await seedEvent(orgApi);               // create test data through the API (fast)
    await page.goto(`/organizer/events/${event.id}`);        // then use the UI like a person would
    await page.getByRole('button', { name: 'Unpublish' }).click();
    await expect(page.getByText('Draft')).toBeVisible();
  });
});
```

Helpers in `support/fixtures.ts`:

| Helper | Use |
|---|---|
| `orgApi`, `adminApi` (fixtures) / `apiAs(baseURL, role)` | Call backend actions directly: `api.action('createEvent', …)`, `api.workspace()` to read data back |
| `seedEvent(api, { access, prices, status, … })` | A fresh venue + event, returns `{ event, venue }` |
| `applyAs(baseURL, eventId, name, tier)` | A public application, returns the applicant's email |
| `confirmedGuests(api, eventId, names)` | Invited guests who have accepted, with their RSVP tokens |
| `rsvpTokens(api, emails)` | The RSVP link token from each guest's (mock) email |
| `signIn(page, role)` | Sign in through the real form |
| `allowConsoleErrors(/401/)` | For tests that expect an error response (e.g. wrong password) |
| `uniq()`, `isoDay(n)` | Unique names, dates n days from today |

Rules of thumb:

- **Make your own data.** Tests run in parallel against one backend, so never depend on another test's data or on
  the exact number of items. Use `seedEvent` and `uniq()`.
- **Find things the way users do:** `getByRole`, `getByLabel`, `getByPlaceholder`, `getByText`. Use `data-testid`
  only when there's nothing visible to go by. Never select by Tailwind classes.
- **No fixed waits.** `expect(...)` retries until it passes (10 s); `expect.poll()` for computed values.
- **Bug fix = a test that fails before the fix.**
- The landing intro is skipped under automation unless the URL has `?intro`.

## When a test fails

- Locally: `npm run test:e2e:report` and open the failed test. You get the screenshot, a video, and a **trace**
  (every step, DOM snapshot, network call and console message). Or `npx playwright show-trace <trace.zip>`.
- On GitHub: open the failed run → **Artifacts** → download `playwright-report`, unzip, open `index.html`.
- If a run was interrupted and the next one says a port "is already used", stop the leftover servers:
  `pkill -f "e2e/.output"` (macOS/Linux).
