import { useEffect } from 'react';
import Lenis from 'lenis';
import { useReducedMotionPref } from '@/animations/MotionProvider';

/**
 * Inertia scrolling for the landing page (Lenis). Desktop mouse/trackpad only: touch devices keep
 * native momentum, and reduced motion keeps plain native scrolling. Lenis drives the real document
 * scroll position, so position: sticky, framer-motion's useScroll and anchors keep working.
 */
let lenis: Lenis | null = null;
export const getLenis = () => lenis;

/** The landing's one easing for long glides — a soft start and a long, quiet landing. */
export const glideEase = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function useSmoothScroll() {
  const reduced = useReducedMotionPref();
  useEffect(() => {
    if (reduced || !matchMedia('(pointer: fine)').matches) return;
    const l = new Lenis({ lerp: 0.085, wheelMultiplier: 0.95, smoothWheel: true, syncTouch: false, anchors: false });
    lenis = l;
    let raf = requestAnimationFrame(function loop(t) { l.raf(t); raf = requestAnimationFrame(loop); });
    return () => { cancelAnimationFrame(raf); l.destroy(); if (lenis === l) lenis = null; };
  }, [reduced]);
}
