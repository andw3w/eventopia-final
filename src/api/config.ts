/**
 * Backend connection.
 *
 * Eventopia ships as a frontend only. Every piece of data — accounts, events, applications, passes,
 * budgets — lives on a server you connect by setting `VITE_API_URL` at build time, e.g.
 *
 *   VITE_API_URL=https://api.example.com npm run build
 *
 * Nothing is stored in the browser (no localStorage, sessionStorage, IndexedDB or app cookies). Until a
 * server is connected the site runs with no data: public pages show their empty states and signing in
 * or signing up reports that the server isn't connected yet. See docs/BACKEND.md for the API contract.
 */
const raw = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? '';

/** Base URL of the API, without a trailing slash ('' when no server is configured). */
export const API_BASE_URL = raw.replace(/\/+$/, '');

/**
 * Absolute base used by the build-time prerenderer. A relative browser base such as `/api` is fine behind a
 * proxy, but Node's fetch needs an origin; set `VITE_PRERENDER_API_ORIGIN=https://api.your.domain` at build
 * time so published events still get their own static page. Ignored in the browser.
 */
const prerenderOrigin = (import.meta.env.VITE_PRERENDER_API_ORIGIN as string | undefined)?.trim().replace(/\/+$/, '') ?? '';
export const PRERENDER_API_BASE_URL =
  /^\//.test(API_BASE_URL) && prerenderOrigin ? `${prerenderOrigin}${API_BASE_URL}` : API_BASE_URL;

/** True when a backend URL was provided at build time. */
export const isApiConfigured = API_BASE_URL.length > 0;
