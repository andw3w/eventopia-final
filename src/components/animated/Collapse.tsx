import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ease } from '@/animations/transitions';

/**
 * Accordion body: height + opacity, clipped. Content is unmounted when closed,
 * so collapsed controls leave the tab order.
 */
export function Collapse({ open, children, id, className }: { open: boolean; children: ReactNode; id?: string; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          id={id}
          key="c"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1, transition: { height: { duration: 0.24, ease: ease.standard as unknown as [number, number, number, number] }, opacity: { duration: 0.18, delay: 0.04 } } }}
          exit={{ height: 0, opacity: 0, transition: { height: { duration: 0.18, ease: ease.exit as unknown as [number, number, number, number] }, opacity: { duration: 0.1 } } }}
          style={{ overflow: 'hidden' }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
