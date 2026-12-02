import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useConfirmStore } from '@/store/confirm';
import { Button } from './Button';
import { overlay, modal, sheet, drawer } from '@/animations/variants';
import { useMediaQuery } from '@/hooks/useMedia';

const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input:not([disabled]),select,[tabindex]:not([tabindex="-1"])';

function useFocusTrap(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the effect: callers often pass an inline function, and re-running
  // on every render would yank focus back to the first control (the close button) on each keystroke.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const auto = el.querySelector<HTMLElement>('[data-autofocus]');
      if (el.contains(document.activeElement)) return; // the user already moved focus inside
      // Prefer an explicit [data-autofocus], then the first form field, then any control.
      const field = el.querySelector<HTMLElement>('input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])');
      (auto ?? field ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el).focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab' && ref.current) {
        const nodes = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open]);
  return ref;
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** On phones, complex flows open as a near-full-screen sheet */
  fullOnMobile?: boolean;
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md', fullOnMobile = true }: ModalProps) {
  const ref = useFocusTrap(open, onClose);
  const width = { sm: 'md:max-w-md', md: 'md:max-w-xl', lg: 'md:max-w-3xl', xl: 'md:max-w-5xl' }[size];
  const desktop = useMediaQuery('(min-width: 768px)');
  const titleId = useId();
  const descId = useId();
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-overlay flex items-end justify-center md:items-center md:p-6">
          <motion.div className="glass-overlay absolute inset-0" variants={overlay} initial="initial" animate="enter" exit="exit" onClick={onClose} aria-hidden />
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined} tabIndex={-1}
            variants={desktop ? modal : sheet} initial="initial" animate="enter" exit="exit"
            className={cn(
              'relative flex w-full flex-col overflow-hidden border border-line bg-surface shadow-lift outline-none',
              'rounded-t-3xl md:rounded-3xl', width,
              fullOnMobile ? 'max-h-[94dvh] md:max-h-[88dvh]' : 'max-h-[85dvh]',
            )}
          >
            <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line md:hidden" aria-hidden />
            <div className="flex items-start justify-between gap-4 border-b border-line/70 px-5 pb-4 pt-3 md:px-6 md:pt-5">
              <div className="min-w-0">
                <h2 id={titleId} className="font-display text-xl font-semibold text-ink">{title}</h2>
                {description && <p id={descId} className="mt-1 text-sm text-muted">{description}</p>}
              </div>
              <button onClick={onClose} className="press -mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface2 hover:text-ink" aria-label="Close dialog">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 md:px-6">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 bg-surface2/40 px-5 py-3.5 pb-[calc(0.875rem+var(--safe-bottom))] md:px-6 md:pb-3.5">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export interface DrawerProps { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children: ReactNode; footer?: ReactNode; side?: 'right' | 'left' | 'bottom'; /** Panel width on the side variants. */ width?: string }

/** Side or bottom panel with a focus trap. Labelled by its heading; Esc and the scrim close it. */
export function Drawer({ open, onClose, title, description, children, footer, side = 'right', width = 'min(26rem,92vw)' }: DrawerProps) {
  const ref = useFocusTrap(open, onClose);
  const titleId = useId();
  const descId = useId();
  const bottom = side === 'bottom';
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-overlay">
          <motion.div className="glass-overlay absolute inset-0" variants={overlay} initial="initial" animate="enter" exit="exit" onClick={onClose} aria-hidden />
          <motion.aside
            ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descId : undefined} tabIndex={-1}
            variants={bottom ? sheet : drawer(side)} initial="initial" animate="enter" exit="exit"
            className={cn('absolute flex flex-col border-line bg-surface shadow-e3 outline-none',
              bottom ? 'inset-x-0 bottom-0 max-h-[88dvh] rounded-t-card border-t' : cn('top-0 h-full', side === 'right' ? 'right-0 border-l' : 'left-0 border-r'))}
            style={bottom ? undefined : { width, paddingTop: 'var(--safe-top)' }}
          >
            {bottom && <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-line" aria-hidden />}
            <div className={cn('flex items-start justify-between gap-3 border-b border-line/70 px-5', bottom ? 'pb-3.5 pt-2' : 'py-4')}>
              <div className="min-w-0">
                <h2 id={titleId} className="font-display text-lg font-semibold">{title}</h2>
                {description && <p id={descId} className="mt-0.5 text-sm text-muted">{description}</p>}
              </div>
              <button type="button" onClick={onClose} className="press -mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface2 hover:text-ink" aria-label="Close panel"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/70 px-5 py-3.5 pb-[calc(0.875rem+var(--safe-bottom))]">{footer}</div>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Responsive panel: a bottom sheet on phones, a right-hand drawer from 768px. */
export function Sheet(props: Omit<DrawerProps, 'side'>) {
  const desktop = useMediaQuery('(min-width: 768px)');
  return <Drawer {...props} side={desktop ? 'right' : 'bottom'} />;
}

export function ConfirmHost() {
  const { open, opts, close } = useConfirmStore();
  return (
    <Modal open={open} onClose={() => close(false)} title={opts?.title ?? ''} size="sm" fullOnMobile={false}
      footer={<>
        <Button variant="secondary" onClick={() => close(false)}>Cancel</Button>
        <Button variant={opts?.tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)} data-autofocus>{opts?.confirmLabel ?? 'Confirm'}</Button>
      </>}
    >
      <div className="flex gap-3">
        {opts?.tone === 'danger' && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger"><AlertTriangle className="h-5 w-5" /></span>}
        <p className="text-sm leading-relaxed text-muted">{opts?.message}</p>
      </div>
    </Modal>
  );
}
