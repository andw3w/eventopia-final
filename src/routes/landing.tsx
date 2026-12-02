import { lazy, type ComponentType } from 'react';

/**
 * The landing page is code-split (it carries GSAP, which no other page needs) but must never show a
 * loading state. main.tsx preloads it before the first render on "/", and once the module is in memory
 * <Landing> renders it directly — React.lazy would otherwise suspend for one tick even on a cached chunk,
 * which is what used to flash a skeleton behind the intro.
 */
type Mod = { default: ComponentType };
let mod: Mod | null = null;
let pending: Promise<Mod> | null = null;

export function preloadLanding(): Promise<Mod> {
  pending ??= import('@/pages/Landing').then((m) => (mod = m), (err) => { pending = null; throw err; });
  return pending;
}

/**
 * Background prefetch for pages that link "Home" (sign-in, floating back button): waits `delay` ms, then
 * for an idle moment, so the ~70 KB chunk (GSAP) never competes with the current page's own loading or
 * first interactions. Skipped on Save-Data / 2G connections — there the intro covers the on-demand load.
 * Returns a cancel function for effect cleanup.
 */
export function preloadLandingWhenIdle(delay = 1200): () => void {
  type Conn = { saveData?: boolean; effectiveType?: string };
  const conn = (navigator as Navigator & { connection?: Conn }).connection;
  if (mod || conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '')) return () => undefined;
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
  let idle = 0;
  const run = () => { idle = 0; void preloadLanding().catch(() => undefined); };
  const t = window.setTimeout(() => { if (w.requestIdleCallback) idle = w.requestIdleCallback(run, { timeout: 4000 }); else run(); }, delay);
  return () => { window.clearTimeout(t); if (idle && w.cancelIdleCallback) w.cancelIdleCallback(idle); };
}

const LazyLanding = lazy(preloadLanding);

export function Landing() {
  const Page = mod?.default;
  return Page ? <Page /> : <LazyLanding />;
}
