import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * An endless, leftward marquee built for reading.
 *
 * Smoothness: the movement is a Web Animations API transform animation (translate3d, linear), which the
 * browser runs on the compositor thread — React renders, GSAP, images decoding or a busy main thread
 * can't make it stutter. Speed is a constant number of pixels per second (not a duration), so it reads
 * the same on every screen size, and the loop is seamless: the content is repeated as many times as
 * needed to fill the strip, and the track moves by exactly one copy's width per cycle.
 *
 * Reading: hover (mouse) or keyboard focus glides it to a stop and resumes gently; touch or mouse drag
 * moves it by hand; the Pause button (WCAG 2.2.2) stops it until pressed again. It also idles while
 * off-screen. Duplicate copies are `inert` + aria-hidden, so screen readers and Tab see the content once.
 */
export function Marquee({ children, speed, label, className, trackClassName, controlClassName, gapClassName, fade = true, control = true }: {
  /** Rendered once per copy; `dup` is true for the visual repeats. */
  children: (dup: boolean) => ReactNode;
  /** Pixels per second. */
  speed: number;
  /** Accessible name of the region and its pause button. */
  label: string;
  className?: string;
  trackClassName?: string;
  controlClassName?: string;
  /** Spacing after each copy (must match the spacing between items for a seamless join). */
  gapClassName?: string;
  /** Soft fade at both edges (mask), so items enter and leave gently. */
  fade?: boolean;
  /** Show the Pause/Play button (default true). */
  control?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState(2);
  const [width, setWidth] = useState(0);
  const [paused, setPaused] = useState(false);
  const anim = useRef<Animation | null>(null);
  const rate = useRef({ now: 1, target: 1, raf: 0 });
  const hold = useRef({ hover: false, focus: false, drag: false, user: false, away: false });

  // Measure one copy and the strip; repeat the copy enough times to always cover the strip + one copy.
  useLayoutEffect(() => {
    const h = host.current, f = first.current; if (!h || !f) return;
    const measure = () => {
      const w = f.getBoundingClientRect().width;
      if (!w) return;
      setWidth((old) => (Math.abs(old - w) > 0.5 ? w : old));
      setCopies(Math.max(2, Math.ceil(h.clientWidth / w) + 1));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(h); ro.observe(f);
    return () => ro.disconnect();
  }, []);

  // Make the repeats inert (no focus, no find-in-page, no screen reader).
  useEffect(() => {
    const t = track.current; if (!t) return;
    [...t.children].forEach((c, k) => { if (k > 0) c.setAttribute('inert', ''); else c.removeAttribute('inert'); });
  }, [copies]);

  // The animation itself — rebuilt only when the copy width changes (keeping its progress).
  useEffect(() => {
    const t = track.current; if (!t || !width || typeof t.animate !== 'function') return;
    const duration = (width / speed) * 1000;
    const prev = anim.current;
    const progress = prev && prev.currentTime != null ? (Number(prev.currentTime) % (Number(prev.effect?.getTiming().duration) || duration)) / (Number(prev.effect?.getTiming().duration) || duration) : 0;
    prev?.cancel();
    const a = t.animate([{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${-width}px,0,0)` }], { duration, iterations: Infinity, easing: 'linear' });
    a.currentTime = progress * duration;
    a.playbackRate = rate.current.now;
    if (hold.current.away) a.pause();
    anim.current = a;
    t.classList.add('is-live');
    return () => { a.cancel(); if (anim.current === a) anim.current = null; t.classList.remove('is-live'); };
  }, [width, speed]);

  // Glide the playback rate towards its target (ease-out), so stops and starts never jolt the text.
  const steer = () => {
    const h = hold.current;
    const target = h.user || h.hover || h.focus || h.drag ? 0 : 1;
    const r = rate.current;
    r.target = target;
    if (r.raf) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(64, now - last); last = now;
      const k = 1 - Math.exp(-dt / (r.target ? 260 : 180));
      r.now += (r.target - r.now) * k;
      if (Math.abs(r.target - r.now) < 0.004) r.now = r.target;
      const a = anim.current;
      if (a) { if (typeof a.updatePlaybackRate === 'function') a.updatePlaybackRate(r.now); else a.playbackRate = r.now; }
      r.raf = r.now === r.target ? 0 : requestAnimationFrame(step);
    };
    r.raf = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(rate.current.raf), []);

  // Idle while off-screen.
  useEffect(() => {
    const h = host.current; if (!h || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      hold.current.away = !e.isIntersecting;
      const a = anim.current; if (!a) return;
      if (e.isIntersecting) a.play(); else a.pause();
    }, { rootMargin: '120px 0px' });
    io.observe(h);
    return () => io.disconnect();
  }, []);

  // Hover / focus / drag.
  useEffect(() => {
    const h = host.current; if (!h) return;
    let drag: { x: number; y: number; t: number; id: number; moved: boolean; axis: '' | 'x' | 'y' } | null = null;
    const enter = (e: PointerEvent) => { if (e.pointerType === 'mouse') { hold.current.hover = true; steer(); } };
    const leave = (e: PointerEvent) => { if (e.pointerType === 'mouse') { hold.current.hover = false; steer(); } };
    const focusIn = () => { hold.current.focus = true; steer(); };
    const focusOut = (e: FocusEvent) => { if (!(e.relatedTarget != null && !(e.relatedTarget instanceof Node)) && !h.contains(e.relatedTarget as Node | null)) { hold.current.focus = false; steer(); } };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest('[data-marquee-control]')) return;
      const a = anim.current; if (!a) return;
      drag = { x: e.clientX, y: e.clientY, t: Number(a.currentTime) || 0, id: e.pointerId, moved: false, axis: '' };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.axis) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; }
      if (drag.axis === 'y') { drag = null; return; } // vertical: let the page scroll
      if (!drag.moved) { drag.moved = true; hold.current.drag = true; rate.current.now = 0; rate.current.target = 0; const a0 = anim.current; if (a0) a0.playbackRate = 0; h.setPointerCapture?.(e.pointerId); }
      const a = anim.current; if (!a) return;
      const dur = (width / speed) * 1000;
      a.currentTime = ((drag.t - (dx / speed) * 1000) % dur + dur) % dur;
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved; drag = null;
      if (moved) {
        // Swallow the click that follows a drag (links in the strip).
        const stop = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
        h.addEventListener('click', stop, { capture: true, once: true });
        window.setTimeout(() => h.removeEventListener('click', stop, { capture: true }), 0);
        // Leave the reader a moment on what they dragged into view, then drift on.
        window.setTimeout(() => { hold.current.drag = false; steer(); }, 1400);
      }
    };
    h.addEventListener('pointerenter', enter); h.addEventListener('pointerleave', leave);
    h.addEventListener('focusin', focusIn); h.addEventListener('focusout', focusOut);
    h.addEventListener('pointerdown', down); window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => {
      h.removeEventListener('pointerenter', enter); h.removeEventListener('pointerleave', leave);
      h.removeEventListener('focusin', focusIn); h.removeEventListener('focusout', focusOut);
      h.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, speed]);

  const toggle = () => { const p = !paused; setPaused(p); hold.current.user = p; steer(); };

  return (
    <div className={cn('relative', className)}>
      <div ref={host} role="region" aria-label={label} data-marquee=""
        className={cn('l-marquee relative select-none overflow-hidden [touch-action:pan-y]', fade && 'l-marquee-fade')}>
        <div ref={track} className={cn('l-marquee-track flex w-max', trackClassName)}>
          {Array.from({ length: copies }, (_, k) => (
            <div key={k} ref={k === 0 ? first : undefined} className={cn('flex shrink-0', gapClassName)} aria-hidden={k > 0 || undefined}>
              {children(k > 0)}
            </div>
          ))}
        </div>
      </div>
      {control && <button type="button" data-marquee-control="" onClick={toggle} aria-pressed={paused}
        aria-label={paused ? `Play ${label.toLowerCase()}` : `Pause ${label.toLowerCase()}`}
        className={cn('l-marquee-btn z-20 flex h-8 w-8 items-center justify-center rounded-full text-ink/60 transition-colors duration-300 hover:text-ink', controlClassName)}>
        {paused ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
      </button>}
    </div>
  );
}
