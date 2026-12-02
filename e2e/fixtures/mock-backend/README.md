# E2E test backend (fixture)

Test-only server used by the Playwright suites. It is **not** part of the app and is never deployed — the real
deployment runs [`backend/`](../../../backend/README.md) against Supabase.

`playwright.config.ts` and `playwright.lab.config.ts` start it on ports 8788 / 8789 with a throwaway database under
`e2e/.output/`, so each run starts from the same seeded data and never touches production data.

It implements the contract in [`docs/BACKEND.md`](../../../docs/BACKEND.md) using the app's own store logic
(`src/store`, loaded through Vite), which keeps the browser and the test server in exactly the same state.

## Seeded accounts

| Role | Name | Email | Password |
|---|---|---|---|
| Organizer | Olivia Santos | `organizer@eventopia.test` | `Organizer#2026` |
| Admin (owner) | Adrian Cruz | `admin@eventopia.test` | `Admin#2026` |

Passwords are hashed (scrypt), sessions are an HttpOnly cookie (`eventopia_session`), and every change is applied with
the app's store logic. Emails are not sent; they appear in the app's outbox exactly as the real backend would queue
them. One process, one JSON file: it is a test fixture, not a server for real users.
