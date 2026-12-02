import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { dropdown } from '@/animations/variants';
import type { LucideIcon } from 'lucide-react';

export interface MenuItem { label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; disabled?: boolean }

/** Accessible dropdown menu (click / tap / keyboard). */
export function Menu({ trigger, items, align = 'right', label, className, children }: { trigger: (p: { open: boolean; toggle: () => void; ref: React.RefObject<HTMLButtonElement> }) => ReactNode; items?: MenuItem[]; align?: 'left' | 'right'; label: string; className?: string; children?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!boxRef.current?.contains(e.target as Node) && !btnRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && boxRef.current) {
        e.preventDefault();
        const nodes = Array.from(boxRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
        const i = nodes.indexOf(document.activeElement as HTMLElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % nodes.length : (i - 1 + nodes.length) % nodes.length;
        nodes[next]?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    setTimeout(() => boxRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(), 20);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o), ref: btnRef })}
      <AnimatePresence>
        {open && (
          <motion.div
            ref={boxRef} role="menu" aria-label={label}
            variants={dropdown} initial="initial" animate="enter" exit="exit"
            className={cn('glass-elevated absolute z-50 mt-2 min-w-[12rem] overflow-hidden rounded-2xl border p-1.5 shadow-lift', align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left', className)}
          >
            {children ? children(close) : items?.map((it) => (
              <button
                key={it.label} role="menuitem" disabled={it.disabled}
                onClick={() => { close(); btnRef.current?.focus(); it.onSelect(); }}
                className={cn('press flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium disabled:opacity-40', it.danger ? 'text-danger hover:bg-danger/10 focus:bg-danger/10' : 'text-ink hover:bg-surface2 focus:bg-surface2', 'focus:outline-none')}
              >
                {it.icon && <it.icon className="h-4 w-4 opacity-80" />}
                {it.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
