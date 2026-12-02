/**
 * The workspace shell (sidebar, top bar, command palette, concierge, live traffic) is its own chunk, so
 * public visitors never download it. It is fetched ahead of need: on a full load of a workspace URL
 * (main.tsx waits for it before mounting — no fallback flash) and as soon as the sign-in page opens.
 */
let promise: Promise<typeof import('@/layouts/AppShell')> | null = null;
export const loadShell = () => (promise ??= import('@/layouts/AppShell'));
export const preloadShell = () => { void loadShell().catch(() => { promise = null; }); };
