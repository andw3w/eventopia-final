import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { staggerContainer, staggerItem } from '@/animations/variants';

type Tag = 'div' | 'section' | 'ul' | 'ol' | 'li' | 'article';

/**
 * Coordinated entrance for a group (dashboard tiles, card groups).
 * Animates once on mount, never on unrelated re-renders.
 */
export function Stagger({ as = 'div', children, className, stagger, delay, ...rest }: { as?: Tag; children: ReactNode; className?: string; stagger?: number; delay?: number } & Record<string, unknown>) {
  const M = motion[as] as typeof motion.div;
  return (
    <M variants={staggerContainer(stagger, delay)} initial="hidden" animate="visible" className={className} {...rest}>
      {children}
    </M>
  );
}

/** Child of <Stagger>. Outside a Stagger it renders statically (no hidden state). */
export function StaggerItem({ as = 'div', children, className, ...rest }: { as?: Tag; children: ReactNode; className?: string } & Record<string, unknown>) {
  const M = motion[as] as typeof motion.div;
  return <M variants={staggerItem} className={className} {...rest}>{children}</M>;
}
