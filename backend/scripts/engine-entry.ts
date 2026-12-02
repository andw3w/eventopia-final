/**
 * Build-time entry for the shared domain engine.
 *
 * The browser and this server apply exactly the same business rules. Rather than maintaining a second
 * implementation of ~80 store actions (event lifecycle, applications, RSVP tokens, seating, budgets…), the
 * backend bundles the app's own store (`src/store`) — the contract explicitly expects the server to run
 * "the same code" as the browser (docs/BACKEND.md → Bulk actions).
 *
 * `scripts/build-engine.mjs` bundles this file into `src/generated/engine.mjs`.
 */
export { useData } from '@/store/data';
export { DATA_KEYS } from '@/types';
export { defaultPlatform } from '@/lib/platform';
export { DEFAULT_TEMPLATES } from '@/lib/mail';
