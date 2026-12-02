import { animate } from 'framer-motion';
import { getLenis, glideEase } from './smooth';

/**
 * Section travel for the landing page: a visible, unhurried glide to the target (no cuts, no veil).
 * With Lenis active the glide is handed to Lenis (so momentum and the glide never fight); otherwise a
 * framer-motion tween drives window.scrollTo. Wheel / touch / keys cancel it. Reduced motion → jump.
 */
let stop: (() => void) | null = null;
let traveling = false;
/** True while a glide is running (the masthead uses it to keep its state steady). */
export const isTraveling = () => traveling;

const reducedNow = () =>
  document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Header height to keep clear of (sections also carry scroll-margin-top). */
const offsetFor = (el: HTMLElement | null) => (el ? parseFloat(getComputedStyle(el).scrollMarginTop) || 0 : 0);

export function travelTo(target: string) {
  const el = target === 'top' ? null : document.getElementById(target);
  if (target !== 'top' && !el) return;
  const margin = offsetFor(el);
  const to = el ? Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - margin)) : 0;
  const from = window.scrollY;
  const hash = target === 'top' ? location.pathname + location.search : `#${target}`;
  history.replaceState(null, '', hash);
  if (Math.abs(to - from) < 4) return;
  stop?.();

  const html = document.documentElement;
  if (reducedNow()) { html.style.scrollBehavior = 'auto'; window.scrollTo(0, to); html.style.scrollBehavior = ''; return; }
  const dur = Math.min(1.8, 0.9 + Math.abs(to - from) / 6000);

  const lenis = getLenis();
  traveling = true;
  if (lenis) {
    lenis.scrollTo(to, { duration: dur, easing: glideEase, lock: false, onComplete: () => { traveling = false; } });
    stop = () => { traveling = false; stop = null; };
    return;
  }
  html.style.scrollBehavior = 'auto';
  const controls = animate(from, to, { duration: dur, ease: [0.65, 0, 0.35, 1], onUpdate: (v) => window.scrollTo(0, v), onComplete: () => finish() });
  const cancel = () => { controls.stop(); finish(); };
  const finish = () => {
    traveling = false; html.style.scrollBehavior = '';
    removeEventListener('wheel', cancel); removeEventListener('touchstart', cancel); removeEventListener('keydown', cancel);
    if (stop === cancel) stop = null;
  };
  addEventListener('wheel', cancel, { passive: true }); addEventListener('touchstart', cancel, { passive: true }); addEventListener('keydown', cancel);
  stop = cancel;
}

/** Delegated click handler: any same-page "#section" link inside the landing glides instead of jumping. */
export function onAnchorClick(e: React.MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
  if (!a) return;
  const id = a.getAttribute('href')!.slice(1);
  if (!id || !(id === 'top' || document.getElementById(id))) return;
  e.preventDefault();
  travelTo(id);
  // Keyboard activation (Enter on a link, incl. the skip link): move focus to the destination too.
  if (e.detail === 0) {
    const el = id === 'top' ? document.querySelector<HTMLElement>('[data-masthead] a') : document.getElementById(id);
    if (el && id !== 'top' && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el?.focus({ preventScroll: true });
  }
}
