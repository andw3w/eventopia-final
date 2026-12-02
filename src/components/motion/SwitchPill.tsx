import { useLayoutEffect, useState, type ReactNode } from 'react';
import { motion, type Transition } from 'framer-motion';
import { useReducedMotionPref } from '@/animations/MotionProvider';

/**
 * The shared "switch" highlight for segmented controls, tabs, filters and nav.
 *
 * It glides between options as one shared-layout element (`layoutId`) on a lively spring with a
 * whisper of overshoot, and — only when it actually *arrives* from another option, never on first
 * paint — a champagne light sweeps across it and a soft halo breathes out from its edge.
 *
 * Positioning comes from `className` (e.g. "absolute inset-0 rounded-full bg-champagne").
 */

/** A lively spring (damping ratio ≈ 0.8) — reads as "switched", settles in ~0.45 s. */
export const pillSpring: Transition = { type: 'spring', stiffness: 400, damping: 30, mass: 0.85 };

// How many instances of each layoutId are mounted. When a new one renders while the old is still
// mounted, it's a switch (play the arrival flourish); when it's the only one, it's a first paint.
const live = new Map<string, number>();

export function SwitchPill({ layoutId, className, transition = pillSpring, sheen = true, halo = true, layout, children }: {
  layoutId: string; className?: string; transition?: Transition; sheen?: boolean; halo?: boolean;
  layout?: boolean | 'position' | 'size'; children?: ReactNode;
}) {
  const reduced = useReducedMotionPref();
  const [arrived] = useState(() => (live.get(layoutId) ?? 0) > 0);
  useLayoutEffect(() => {
    live.set(layoutId, (live.get(layoutId) ?? 0) + 1);
    return () => { live.set(layoutId, Math.max(0, (live.get(layoutId) ?? 1) - 1)); };
  }, [layoutId]);
  const flourish = arrived && !reduced;

  return (
    <motion.span layoutId={layoutId} layout={layout} aria-hidden className={className} transition={transition}>
      {flourish && halo && (
        <motion.span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-champagne/70"
          initial={{ opacity: 0, scale: 1 }} animate={{ opacity: [0, 0.85, 0], scale: [1, 1.06, 1.16] }}
          transition={{ duration: 0.7, delay: 0.2, ease: 'easeOut' }} />
      )}
      {flourish && sheen && (
        <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <motion.span className="absolute inset-y-0 left-0 w-3/5 -skew-x-12 bg-gradient-to-r from-transparent via-[rgb(255_248_230/0.38)] to-transparent"
            initial={{ x: '-130%' }} animate={{ x: '260%' }} transition={{ duration: 0.8, delay: 0.16, ease: [0.4, 0, 0.2, 1] }} />
        </span>
      )}
      {children}
    </motion.span>
  );
}
