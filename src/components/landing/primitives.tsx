import { isTraveling } from './travel';
import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { editorial } from '@/animations/transitions';

/**
 * Landing-page primitives for "The Evening, Composed".
 * Everything here animates transform/opacity (or SVG pathLength) only, and collapses to a static,
 * fully composed state under reduced motion.
 */

/** Fade + rise on first view. */
export function Rise({ children, className, delay = 0, as = 'div', amount = 0.25 }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'li' | 'article' | 'section' | 'p'; amount?: number }) {
  const reduced = useReducedMotionPref();
  const M = motion[as];
  return (
    <M className={className}
      initial={reduced ? false : { opacity: 0, y: editorial.rise }}
      whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount }}
      transition={{ duration: editorial.dur.base + 0.2, ease: editorial.ease, delay }}>
      {children}
    </M>
  );
}

/**
 * Header state: scrolled past the top, and hidden while scrolling down (shown again on scroll up).
 * Perf: state only changes when one of the two flags flips, so the masthead does not re-render on
 * every scroll frame (it used to track a progress value nobody read — ~1 commit per frame).
 */
export function useScrollChrome(threshold = 24) {
  const [state, setState] = useState({ scrolled: false, hidden: false });
  useEffect(() => {
    let last = window.scrollY, raf = 0;
    const read = () => {
      raf = 0;
      const y = window.scrollY;
      const delta = y - last;
      setState((s) => {
        const hidden = y < 200 || isTraveling() ? false : Math.abs(delta) < 6 ? s.hidden : delta > 0;
        const scrolled = y > threshold;
        return scrolled === s.scrolled && hidden === s.hidden ? s : { scrolled, hidden };
      });
      last = y;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    addEventListener('scroll', on, { passive: true });
    return () => { removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, [threshold]);
  return state;
}

/**
 * Which landing section is under the masthead (the one crossing 35% of the viewport height).
 * Perf: section nodes are looked up once (not per frame) and the reads are rect-only — no hit testing
 * (the old tone probe ran document.elementsFromPoint on every scroll frame for a value nothing used).
 */
export function useSectionWatch(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join('|');
  useEffect(() => {
    let raf = 0;
    let els: (HTMLElement | null)[] = [];
    const lookup = () => { els = ids.map((id) => document.getElementById(id)); };
    lookup();
    const read = () => {
      raf = 0;
      if (els.some((el) => !el || !el.isConnected)) lookup();
      const line = innerHeight * 0.35;
      let cur: string | null = null;
      els.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.top <= line && r.bottom > line) cur = ids[i];
      });
      setActive(cur);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    addEventListener('scroll', on, { passive: true }); addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { active };
}
