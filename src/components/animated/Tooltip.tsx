import { cloneElement, isValidElement, useCallback, useEffect, useId, useRef, useState, type ReactElement, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { tooltip as tooltipVariants } from '@/animations/variants';

type Side = 'top' | 'right' | 'bottom' | 'left';
const OFFSET = 8;
const DELAY = 380;

/**
 * Lightweight tooltip, rendered in a portal so overflow containers (sidebar rail) don't clip it.
 * - Mouse: appears after a short delay to avoid accidental activation.
 * - Keyboard: appears on focus-visible.
 * - Touch: never shown (the trigger must carry its own accessible label).
 * - Escape, blur, pointer-leave and click all dismiss it.
 * Supplementary only: the trigger keeps its aria-label; the tooltip is linked via aria-describedby only when it differs.
 */
export function Tooltip({ label, side = 'top', children, disabled, offset = OFFSET }: { label: string; side?: Side; children: ReactElement; disabled?: boolean; /** gap from the anchor, px */ offset?: number }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<number>();
  const target = useRef<HTMLElement | null>(null);
  const id = useId();

  const place = useCallback(() => {
    const el = target.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = side === 'left' ? r.left - offset : side === 'right' ? r.right + offset : r.left + r.width / 2;
    const y = side === 'top' ? r.top - offset : side === 'bottom' ? r.bottom + offset : r.top + r.height / 2;
    setPos({ x, y });
  }, [side, offset]);

  const hide = useCallback(() => { window.clearTimeout(timer.current); setPos(null); }, []);
  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('scroll', hide, true); };
  }, [pos, hide]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (disabled || !isValidElement(children)) return children;
  const child = children as ReactElement<Record<string, unknown>>;
  const call = (name: string, e: SyntheticEvent) => (child.props[name] as ((e: SyntheticEvent) => void) | undefined)?.(e);
  const sameAsLabel = child.props['aria-label'] === label;

  const transform = { top: 'translate(-50%, -100%)', bottom: 'translate(-50%, 0)', left: 'translate(-100%, -50%)', right: 'translate(0, -50%)' }[side];

  return (
    <>
      {cloneElement(child, {
        'aria-describedby': pos && !sameAsLabel ? id : (child.props['aria-describedby'] as string | undefined),
        onPointerEnter: (e: React.PointerEvent<HTMLElement>) => {
          call('onPointerEnter', e);
          if (e.pointerType !== 'mouse') return;
          target.current = e.currentTarget;
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(place, DELAY);
        },
        onPointerLeave: (e: SyntheticEvent) => { call('onPointerLeave', e); hide(); },
        onPointerDown: (e: SyntheticEvent) => { call('onPointerDown', e); hide(); },
        onFocus: (e: React.FocusEvent<HTMLElement>) => {
          call('onFocus', e);
          target.current = e.currentTarget;
          if (e.currentTarget.matches(':focus-visible')) place();
        },
        onBlur: (e: SyntheticEvent) => { call('onBlur', e); hide(); },
      })}
      {createPortal(
        <AnimatePresence>
          {pos && (
            <motion.div
              key="tip" id={id} role="tooltip" className="tooltip"
              style={{ left: pos.x, top: pos.y, translate: '0 0', transform }}
              variants={tooltipVariants} initial="initial" animate="enter" exit="exit"
            >
              {label}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
