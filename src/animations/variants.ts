import type { Variants } from 'framer-motion';
import { duration, t } from './transitions';

/**
 * Reusable variants. Container/item pairs use the labels "hidden" / "visible".
 * Only explicit <Stagger> containers set these labels, so variants never propagate by accident.
 */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: t.enter(0.28) },
  exit: { opacity: 0, y: -4, transition: t.exit() },
};

/** Staggered group (dashboard tiles, card groups). Short delays so nothing waits. */
export const staggerContainer = (stagger = 0.06, delay = 0.04): Variants => ({
  hidden: { opacity: 1 },
  visible: { opacity: 1, transition: { staggerChildren: stagger, delayChildren: delay } },
});

/** Child of a stagger container */
export const staggerItem: Variants = fadeUp;

/** Page transition — fast, small offset, exit quicker than entrance */
export const page: Variants = {
  initial: { opacity: 0, y: 6 },
  enter: { opacity: 1, y: 0, transition: t.enter(duration.medium) },
  exit: { opacity: 0, y: -4, transition: t.exit(0.12) },
};

export const overlay: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: t.enter(duration.standard) },
  exit: { opacity: 0, transition: t.exit(duration.fast) },
};

export const modal: Variants = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  enter: { opacity: 1, y: 0, scale: 1, transition: t.enter(0.26) },
  exit: { opacity: 0, y: 6, scale: 0.985, transition: t.exit(0.15) },
};

/** Bottom sheet on phones */
export const sheet: Variants = {
  initial: { y: '100%' },
  enter: { y: 0, transition: t.enter(0.3) },
  exit: { y: '100%', transition: t.exit(0.2) },
};

export const drawer = (side: 'left' | 'right'): Variants => ({
  initial: { x: side === 'right' ? '100%' : '-100%' },
  enter: { x: 0, transition: t.enter(0.3) },
  exit: { x: side === 'right' ? '100%' : '-100%', transition: t.exit(0.2) },
});

export const dropdown: Variants = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  enter: { opacity: 1, y: 0, scale: 1, transition: t.enter(duration.standard) },
  exit: { opacity: 0, y: -3, scale: 0.985, transition: t.exit(0.12) },
};

export const tooltip: Variants = {
  initial: { opacity: 0, scale: 0.97 },
  enter: { opacity: 1, scale: 1, transition: t.enter(duration.fast) },
  exit: { opacity: 0, transition: t.exit(0.1) },
};

/** List/grid items that enter, leave and re-flow (use with layout + AnimatePresence) */
export const listItem: Variants = {
  initial: { opacity: 0, y: 8 },
  enter: (i: number = 0) => ({ opacity: 1, y: 0, transition: { ...t.enter(0.22), delay: Math.min(i, 8) * 0.03 } }),
  exit: { opacity: 0, scale: 0.98, transition: t.exit(0.14) },
};

/** Tab panel cross-fade */
export const panel: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: t.enter(duration.standard) },
  exit: { opacity: 0, transition: t.exit(0.1) },
};

/** Inline messages (validation, hints) */
export const message: Variants = {
  initial: { opacity: 0, y: -4, height: 0 },
  enter: { opacity: 1, y: 0, height: 'auto', transition: t.enter(duration.standard) },
  exit: { opacity: 0, height: 0, transition: t.exit(0.12) },
};

/** Pointer interaction presets for motion elements */
export const press = { scale: 0.98, transition: { duration: duration.instant } };
