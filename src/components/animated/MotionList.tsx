import { forwardRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { listItem } from '@/animations/variants';
import { t } from '@/animations/transitions';

type Tag = 'div' | 'li' | 'article' | 'tr';

/**
 * An item in a list/grid that can be added, removed, filtered or reordered.
 * Wrap siblings in <AnimatePresence initial={false}> (or mode="popLayout" for grids) and use stable keys.
 * `index` adds a short capped stagger on first appearance.
 */
interface MotionItemProps { as?: Tag; children: ReactNode; className?: string; index?: number; layout?: boolean; [k: string]: unknown }

export const MotionItem = forwardRef<HTMLElement, MotionItemProps>(function MotionItem(props, ref) {
  const { as = 'div', children, className, index = 0, layout = true, ...rest } = props as MotionItemProps;
  const M = motion[as] as typeof motion.div;
  return (
    <M
      ref={ref as never}
      layout={layout ? 'position' : undefined}
      variants={listItem}
      custom={index}
      initial="initial"
      animate="enter"
      exit="exit"
      transition={{ layout: t.layout }}
      className={className}
      {...rest}
    >
      {children}
    </M>
  );
});
