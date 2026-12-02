import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';
import { useUI } from '@/store/ui';
import { useMediaQuery } from '@/hooks/useMedia';
import { t } from './transitions';

/** True when the OS asks for reduced motion OR the user turned it on in Settings. */
export function useReducedMotionPref() {
  const app = useUI((s) => s.reduceMotion);
  const os = useMediaQuery('(prefers-reduced-motion: reduce)');
  return app || os;
}

/**
 * App-wide motion configuration.
 * - reducedMotion "user" follows the OS; the in-app toggle forces "always".
 *   Motion then skips transform/layout animation and keeps simple opacity changes.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const app = useUI((s) => s.reduceMotion);
  return (
    <MotionConfig reducedMotion={app ? 'always' : 'user'} transition={t.standard()}>
      {children}
    </MotionConfig>
  );
}
