/**
 * Brand intro controller — "First light". The markup/CSS live in index.html so the intro paints before
 * any JS; an inline script there starts the CSS timeline (.boot-go) once the brand font is ready.
 *
 *  • Plays on every full page load (open, refresh, new tab). In-app navigation never reloads the document,
 *    so it never repeats while browsing. Automated browsers skip it (index.html adds html.boot-skip) unless ?intro.
 *  • One controller decides when it ends: ~1.6s after the timeline starts (once the app has mounted),
 *    Esc at any time, or a hard cap 4s after navigation start. The CSS fail-safe only covers a JS failure.
 *  • Every page (landing included): the intro dissolves in place: the star and name fade out where they are,
 *    with no movement towards the header. The header logo then enters with the rest of the header.
 *  • Hero entrance animations subscribe with onBootDone() and start exactly once, at the handoff.
 *  • replayBoot(): the same intro, played again in-app when going from the sign-in pages back to the
 *    landing page (routes/TransitionRouter.tsx). It reuses a pristine copy of the #boot markup.
 */
const HOLD_MS = 1600;     // timeline start → handoff (letters + ignite have finished by ~1.1s)
const HOLD_REDUCED = 1500; // calm fade-only version (logo + name fully visible for ~0.8s)
const CAP_MS = 4000;      // never keep anyone behind the intro longer than this

let done = false;
let mounted = false;
/** Pristine copy of the intro markup (taken before first use) for replayBoot(). */
let template: HTMLElement | null = null;
const listeners = new Set<() => void>();

export const bootDone = () => done;
/** Subscribe to the moment the intro starts leaving (hero entrance animations wait for this). */
export function onBootDone(cb: () => void): () => void { if (done) { cb(); return () => undefined; } listeners.add(cb); return () => { listeners.delete(cb); }; }
/** App calls this after its first commit, so the intro never lifts onto an empty page. */
let onMounted: (() => void) | null = null;
let settling = false;
export function markAppMounted() {
  if (mounted || settling) return;
  settling = true;
  settle(() => { mounted = true; onMounted?.(); });
}

/**
 * Perf: wait until the freshly mounted page has painted and the main thread is quiet again before the intro
 * lifts — two consecutive frames without a long task in between (the first commit, its layout and the mount effects have run) — so
 * the fade and the hero entrance start on smooth frames instead of right behind the big first commit.
 * On a fast device the app mounts long before the hold ends, so this never delays anything there; on a slow
 * one it adds at most SETTLE_CAP_MS (and the overall CAP_MS still applies). Background tabs (no rAF) fall
 * back to the timer.
 */
const SETTLE_CAP_MS = 600;
function settle(cb: () => void) {
  let fired = false, last = 0, calm = 0;
  const fire = () => { if (!fired) { fired = true; window.clearTimeout(cap); cb(); } };
  const cap = window.setTimeout(fire, SETTLE_CAP_MS);
  const frame = (now: number) => {
    if (fired) return;
    calm = last && now - last < 50 ? calm + 1 : 0; // < 50 ms: no long task in between
    last = now;
    if (calm >= 2) fire(); else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function handoff(el: HTMLElement) {
  if (done) return;
  done = true;
  document.documentElement.dataset.boot = 'done';
  const reduced = document.documentElement.classList.contains('boot-reduced');
  el.classList.add('boot-out');
  el.setAttribute('aria-busy', 'false');
  listeners.forEach((l) => l()); listeners.clear();
  window.setTimeout(() => el.remove(), reduced ? 560 : 680);
}

export function startBoot() {
  const el = document.getElementById('boot');
  const html = document.documentElement;
  if (el && !template) {
    template = el.cloneNode(true) as HTMLElement;
    template.classList.remove('boot-go', 'boot-out');
    template.removeAttribute('aria-busy');
  }
  if (!el || html.classList.contains('boot-skip')) {
    done = true; html.dataset.boot = 'done'; el?.remove(); return;
  }
  const reduced = html.classList.contains('boot-reduced');
  const end = () => handoff(el);

  // Handoff when the timeline has had its moment AND the app has rendered (whichever is later)…
  let timed = false;
  const maybe = () => { if (timed && mounted) end(); };
  onMounted = maybe;
  const startHold = () => window.setTimeout(() => { timed = true; maybe(); }, reduced ? HOLD_REDUCED : HOLD_MS);
  if (el.classList.contains('boot-go')) {
    const t0 = (window as Window & { __bootT0?: number }).__bootT0 ?? performance.now();
    window.setTimeout(() => { timed = true; maybe(); }, Math.max(0, (reduced ? HOLD_REDUCED : HOLD_MS) - (performance.now() - t0)));
  } else {
    window.addEventListener('boot:go', startHold, { once: true });
  }
  // …but never later than the cap, and immediately on Esc.
  window.setTimeout(end, Math.max(0, CAP_MS - performance.now()));
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { window.removeEventListener('keydown', esc); end(); } };
  window.addEventListener('keydown', esc);
  onBootDone(() => window.removeEventListener('keydown', esc));
}

const AUTOMATED = () => typeof navigator !== 'undefined' && navigator.webdriver && !(window as Window & { __introReplay?: boolean }).__introReplay;

/**
 * Play the intro again without a page load (sign-in pages → landing). Call it BEFORE the route changes:
 * it covers the screen at once, marks the boot as not done (so the hero waits and enters at the
 * handoff), then hands off the usual way once its timeline has played and the landing header exists.
 * Returns false when it can't run (no template, an intro already on screen, automated browser).
 */
export function replayBoot(): boolean {
  const html = document.documentElement;
  if (!template || document.getElementById('boot') || AUTOMATED()) return false;
  const reduced = html.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  html.classList.remove('boot-skip');
  html.classList.toggle('boot-reduced', reduced);
  const el = template.cloneNode(true) as HTMLElement;
  document.body.insertBefore(el, document.body.firstChild);
  done = false;
  html.dataset.boot = 'replay';
  el.setAttribute('aria-busy', 'true');
  void el.offsetWidth; // commit the initial state so the timeline starts from the top
  el.classList.add('boot-go');
  const t0 = performance.now();
  const hold = reduced ? HOLD_REDUCED : HOLD_MS;
  let finished = false;
  const end = () => { if (finished) return; finished = true; window.removeEventListener('keydown', esc); handoff(el); };
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') end(); };
  window.addEventListener('keydown', esc);
  const tick = () => {
    if (finished) return;
    const ready = !!document.querySelector('[data-boot-target]');
    const t = performance.now() - t0;
    if ((t >= hold && ready) || t >= CAP_MS) end();
    else window.setTimeout(tick, 50);
  };
  window.setTimeout(tick, 50);
  return true;
}

