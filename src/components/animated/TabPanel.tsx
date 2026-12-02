import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { panel } from '@/animations/variants';

/**
 * Cross-fades tab content when `tabKey` changes. Opacity only, so the page doesn't jump.
 * mode="popLayout" lets the new panel take its place immediately (no waiting for the exit).
 */
export function TabPanel({ tabKey, children, className, label }: { tabKey: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div key={tabKey} role="tabpanel" aria-label={label} variants={panel} initial="initial" animate="enter" exit="exit" className={className}>
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
