import { useEffect, useRef, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useGSAP } from '@gsap/react';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn } from '@/lib/utils';
import { getLenis } from '../smooth';

/**
 * The landing's GSAP layer (GSAP + ScrollTrigger + SplitText). Only the landing page imports this file,
 * so GSAP ships in the landing chunk and never loads elsewhere. framer-motion keeps the component-level
 * entrances; GSAP handles what's scroll-driven or timeline-shaped: the section light, masked line
 * reveals, the ticker's velocity, the hero glint/drift and the finale bloom.
 * Plugins are registered and the DOM is touched only inside effects (the page is pre-rendered).
 */
let registered = false;
export function ensureGsap() {
  if (registered || typeof window === 'undefined') return;
  gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);
  registered = true;
}

export { gsap, ScrollTrigger, SplitText, useGSAP };

const reducedNow = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Keeps ScrollTrigger in step with Lenis' inertia scrolling (desktop) and refreshes after fonts settle. */
export function useScrollSync() {
  useEffect(() => {
    ensureGsap();
    const l = getLenis();
    const update = () => ScrollTrigger.update();
    l?.on('scroll', update);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    let alive = true, t = 0;
    fonts?.ready.then(() => { if (alive) ScrollTrigger.refresh(); });
    // Trigger positions go stale when the page grows after load (images, the pinned journey) — re-measure,
    // debounced, whenever the document height changes.
    let lastH = document.documentElement.scrollHeight;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      const h = document.documentElement.scrollHeight;
      if (Math.abs(h - lastH) < 2) return;
      lastH = h; window.clearTimeout(t); t = window.setTimeout(() => ScrollTrigger.refresh(), 200);
    }) : null;
    const root = document.querySelector('.landing');
    if (root) ro?.observe(root);
    return () => { alive = false; window.clearTimeout(t); ro?.disconnect(); l?.off('scroll', update); };
  }, []);
}

/**
 * Scroll-linked light behind the whole page. Each section "owns" a light state; crossing into it
 * crossfades the fixed light layers (opacity only — compositor work, no repaints):
 *   Light mode: morning sun → golden hour → dusk → evening glow.   Dark mode: the spotlight moves.
 * The hero keeps its own lighting, so the layer is dark there. Sections opt in with data-scene="0..3".
 */
export function LightScene() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  useGSAP(() => {
    ensureGsap();
    const root = ref.current; if (!root) return;
    const layers = gsap.utils.toArray<HTMLElement>('.l-scene-layer', root);
    let current = -2;
    const show = (k: number) => {
      if (k === current) return; current = k;
      layers.forEach((el, i) => gsap.to(el, { opacity: i === k ? 1 : 0, duration: reduced ? 0.01 : 1.6, ease: 'sine.inOut', overwrite: true }));
    };
    // Not gsap.utils.toArray: selector text is scoped to `ref` inside useGSAP, and the sections live outside it.
    const sections = Array.from(document.querySelectorAll<HTMLElement>('[data-scene]'));
    sections.forEach((el) => {
      const k = Number(el.dataset.scene);
      ScrollTrigger.create({ trigger: el, start: 'top 60%', end: 'bottom 60%', onToggle: (self) => { if (self.isActive) show(k); } });
    });
    const hero = document.getElementById('hero');
    if (hero) ScrollTrigger.create({ trigger: hero, start: 'top top', end: 'bottom 60%', onToggle: (self) => { if (self.isActive) show(-1); } });
    show(-1);
    ScrollTrigger.refresh();
  }, { scope: ref, dependencies: [reduced] });
  return (
    <div ref={ref} aria-hidden className="l-scene pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {[0, 1, 2, 3].map((i) => <div key={i} className={`l-scene-layer l-scene-${i}`} />)}
      <div className="l-grain" />
    </div>
  );
}

/**
 * Paragraph revealed line by line — each line rises out of its own mask, once, when it scrolls into
 * view. Lines are measured by SplitText (re-split on resize / font load, keeping progress), and the
 * original text stays available to screen readers. Reduced motion: shown as-is.
 */
/** GSAP's expo.out (1 − 2^(−10t)) as a CSS easing — sampled linear() where supported, else its usual cubic fit. */
const EXPO_OUT = typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)')
  ? 'linear(0, 0.2508, 0.4388, 0.5796, 0.685, 0.764, 0.8232, 0.8676, 0.9008, 0.9257, 0.9443, 0.9583, 0.9688, 0.9766, 0.9825, 0.9869, 0.9902, 0.9926, 0.9945, 0.9959, 0.9969, 0.9977, 0.9983, 0.9987, 1)'
  : 'cubic-bezier(0.16, 1, 0.3, 1)';

export function Lines({ children, className, delay = 0, as: Tag = 'p' }: { children: ReactNode; className?: string; delay?: number; as?: 'p' | 'div' }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduced = useReducedMotionPref();
  useGSAP(() => {
    ensureGsap();
    const el = ref.current; if (!el) return;
    if (reduced || reducedNow()) { gsap.set(el, { opacity: 1 }); return; }
    // Perf: the line reveal runs as Web Animations (compositor) instead of a GSAP tween ticked on the main
    // thread — same motion: 110% → 0, 1 s, expo.out, 85 ms stagger, triggered at "top 88%".
    let played = false, anims: Animation[] = [], st: ScrollTrigger | null = null;
    const stop = () => { anims.forEach((a) => a.cancel()); anims = []; st?.kill(); st = null; };
    const split = SplitText.create(el, {
      type: 'lines', mask: 'lines', autoSplit: true, linesClass: 'l-line',
      onSplit(self) {
        gsap.set(el, { opacity: 1 });
        stop();
        const lines = self.lines as HTMLElement[];
        if (played || typeof el.animate !== 'function') return; // re-split after the reveal (resize / fonts): just show
        lines.forEach((l) => { l.style.transform = 'translateY(110%)'; });
        st = ScrollTrigger.create({
          trigger: el, start: 'top 88%', once: true,
          onEnter: () => {
            played = true;
            anims = lines.map((l, i) => {
              const a = l.animate([{ transform: 'translateY(110%)' }, { transform: 'translateY(0%)' }],
                { duration: 1000, delay: (delay + i * 0.085) * 1000, easing: EXPO_OUT, fill: 'backwards' });
              l.style.transform = '';
              return a;
            });
          },
        });
      },
    });
    return () => { stop(); split.revert(); };
  }, { scope: ref, dependencies: [reduced] });
  // Hidden only until the split is ready (the server HTML matches; no flash of unsplit text).
  return <Tag ref={ref as never} className={cn(className)} style={reduced ? undefined : { opacity: 0 }}>{children}</Tag>;
}
