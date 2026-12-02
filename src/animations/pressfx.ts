/**
 * Global press feedback — one delegated listener instead of per-component wiring, so every
 * button-like control on every page responds the same way:
 *
 *  • Squish & rebound: the control dips (scaled to its size — small icons dip more, wide cards
 *    barely) and springs back with a hint of overshoot on release. A quick tap still shows the
 *    full dip. Uses the independent CSS `scale` property via WAAPI, so it composes with any
 *    existing transform (hover lifts, framer motion) instead of fighting it.
 *  • Ripple: a soft disc of the control's own text colour blooms from the exact touch point.
 *  • Keyboard: Enter / Space on a focused control plays the same squish.
 *
 * Skipped for disabled/busy controls, draggable items, anything inside [data-no-press], and
 * entirely under reduced motion. Pure DOM, no React state — negligible cost.
 */
const SEL = [
  'button', '[role="button"]', '[role="tab"]', '[role="radio"]', '[role="switch"]', '[role="menuitem"]', '[role="option"]',
  'a.btn', 'a.press', 'a.pill-champagne', 'a.chip', 'a[data-press]', 'summary',
].join(',');

const reduced = () =>
  document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

const skip = (el: HTMLElement) =>
  el.matches(':disabled, [aria-disabled="true"], [aria-busy="true"], [draggable="true"]') || !!el.closest('[data-no-press], #boot');

const depth = (r: DOMRect) => Math.max(0.93, Math.min(0.985, 1 - 5 / Math.max(r.width, r.height * 1.6, 24)));
const SPRING_OUT = 'cubic-bezier(0.22, 1.4, 0.36, 1)';

function squish(el: HTMLElement, r: DOMRect) {
  const s = depth(r);
  const t0 = performance.now();
  const down = el.animate([{ scale: '1' }, { scale: String(s) }], { duration: 130, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'forwards' });
  let released = false;
  const release = () => {
    if (released) return; released = true;
    removeEventListener('pointerup', release, true); removeEventListener('pointercancel', release, true);
    const cur = parseFloat(getComputedStyle(el).scale) || s;
    down.cancel();
    const quick = performance.now() - t0 < 110;
    el.animate(
      quick
        ? [{ scale: String(cur) }, { scale: String(s), offset: 0.22 }, { scale: String(1 + (1 - s) * 0.3), offset: 0.62 }, { scale: '1' }]
        : [{ scale: String(cur) }, { scale: String(1 + (1 - s) * 0.3), offset: 0.5 }, { scale: '1' }],
      { duration: quick ? 520 : 460, easing: quick ? 'ease-out' : SPRING_OUT },
    );
  };
  addEventListener('pointerup', release, true); addEventListener('pointercancel', release, true);
  return release;
}

function ripple(el: HTMLElement, x: number, y: number, r: DOMRect) {
  const cs = getComputedStyle(el);
  if (cs.position === 'static' || cs.display === 'inline' || el.matches('[role="switch"]')) return;
  const wrap = document.createElement('span');
  wrap.className = 'fx-ripple';
  wrap.setAttribute('aria-hidden', 'true');
  const d = 2 * Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y));
  const dot = document.createElement('span');
  dot.style.cssText = `left:${x - r.left - el.clientLeft - d / 2}px;top:${y - r.top - el.clientTop - d / 2}px;width:${d}px;height:${d}px`;
  wrap.appendChild(dot);
  el.appendChild(wrap);
  const a = dot.animate(
    [{ transform: 'scale(0)', opacity: 0.3 }, { transform: 'scale(0.6)', opacity: 0.22, offset: 0.4 }, { transform: 'scale(1)', opacity: 0 }],
    { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
  a.onfinish = a.oncancel = () => wrap.remove();
}

let installed = false;
export function installPressFX() {
  if (installed || typeof window === 'undefined' || !('animate' in Element.prototype)) return;
  installed = true;
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || reduced()) return;
    const el = (e.target as Element | null)?.closest?.(SEL) as HTMLElement | null;
    if (!el || skip(el)) return;
    const r = el.getBoundingClientRect();
    squish(el, r);
    ripple(el, e.clientX, e.clientY, r);
  }, { capture: true, passive: true });
  addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat || reduced()) return;
    const el = document.activeElement as HTMLElement | null;
    if (!el?.matches?.(SEL) || skip(el)) return;
    const release = squish(el, el.getBoundingClientRect());
    window.setTimeout(release, 90);
  }, { capture: true });
}
