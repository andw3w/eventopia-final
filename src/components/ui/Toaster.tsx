import { useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import { AlertCircle, AlertTriangle, Check, Info, X } from 'lucide-react';
import { useToasts, type Toast } from '@/store/toast';
import { cn } from '@/lib/utils';
import { t as tr } from '@/animations/transitions';

const ICONS = { success: Check, error: AlertCircle, info: Info, warning: AlertTriangle };
const TINT = { success: 'bg-success/[0.14] text-success', error: 'bg-danger/[0.14] text-danger', info: 'bg-info/[0.14] text-info', warning: 'bg-warning/[0.16] text-warning' };
const LINE = { success: 'bg-success', error: 'bg-danger', info: 'bg-info', warning: 'bg-warning' };

/** How far (px) or how fast (px/s) a swipe has to go before it dismisses instead of springing back. */
const SWIPE_DISTANCE = 72;
const SWIPE_VELOCITY = 450;

/**
 * Notifications: one calm card each — tinted icon, title, optional one-line message, and a thin line that
 * counts down until it closes. Swipe it left or right to dismiss (mouse, pen or touch); hovering, focusing or
 * dragging pauses the countdown; Esc closes a focused one. Phones: top edge. Desktop: top-right, under the header.
 */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+var(--safe-top))] z-[90] flex flex-col items-center gap-2 px-3 md:inset-x-auto md:right-5 md:top-[5.25rem] md:items-end md:px-0">
      <AnimatePresence initial={false}>
        {[...toasts].reverse().map((t) => <ToastCard key={t.id} t={t} />)}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({ t }: { t: Toast }) {
  const { dismiss, pause, resume } = useToasts();
  const [held, setHeld] = useState(false);
  const x = useMotionValue(0);
  const fade = useTransform(x, [-180, 0, 180], [0, 1, 0]);
  const Icon = ICONS[t.tone];
  const hold = () => { setHeld(true); pause(t.id); };
  const release = () => { setHeld(false); resume(t.id); };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const flung = Math.abs(info.offset.x) > SWIPE_DISTANCE || Math.abs(info.velocity.x) > SWIPE_VELOCITY;
    if (!flung) { animate(x, 0, { type: 'spring', stiffness: 500, damping: 34 }); release(); return; }
    const dir = Math.sign(info.offset.x || info.velocity.x) || 1;
    animate(x, dir * 440, { duration: 0.2, ease: [0.32, 0, 0.67, 0] }).then(() => dismiss(t.id));
  };

  return (
    <motion.div layout="position" className="pointer-events-auto w-full max-w-[22rem]"
      initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, transition: tr.enter(0.24) }}
      exit={{ opacity: 0, scale: 0.97, transition: tr.exit(0.16) }} transition={{ layout: tr.layout }}>
      <motion.div
        drag="x" dragMomentum={false} dragElastic={0.9} onDragStart={hold} onDragEnd={onDragEnd} style={{ x, opacity: fade }}
        role={t.tone === 'error' ? 'alert' : 'status'} tabIndex={-1}
        onPointerEnter={hold} onPointerLeave={() => { if (x.get() === 0) release(); }} onFocus={hold} onBlur={release}
        onKeyDown={(e) => { if (e.key === 'Escape') dismiss(t.id); }}
        className="relative flex cursor-grab touch-pan-y select-none items-center gap-3 overflow-hidden rounded-2xl border border-line/70 bg-surface/95 py-3 pl-3 pr-2 shadow-[0_14px_36px_-14px_rgb(0_0_0/0.38)] backdrop-blur-md active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/50"
        data-testid="toast"
      >
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', TINT[t.tone])} aria-hidden><Icon className="h-4 w-4" strokeWidth={2.4} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.875rem] font-semibold leading-snug text-ink">{t.title}</p>
          {t.message && <p className="mt-0.5 line-clamp-2 text-[0.8rem] leading-snug text-muted">{t.message}</p>}
        </div>
        {t.action && (
          <button type="button" onClick={() => { t.action!.onClick(); dismiss(t.id); }} onPointerDownCapture={(e) => e.stopPropagation()}
            className="h-8 shrink-0 rounded-full bg-ink/[0.06] px-3 text-[0.8rem] font-semibold text-ink transition-colors hover:bg-ink/[0.11]">{t.action.label}</button>
        )}
        <button type="button" onClick={() => dismiss(t.id)} onPointerDownCapture={(e) => e.stopPropagation()} aria-label="Dismiss notification"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted/70 transition-colors hover:bg-ink/[0.06] hover:text-ink"><X className="h-3.5 w-3.5" /></button>
        {/* countdown — pauses while the toast is hovered, focused or dragged */}
        {t.duration && <span aria-hidden className={cn('toast-life absolute bottom-0 left-0 h-[2px] w-full origin-left opacity-50', LINE[t.tone])}
          style={{ animationDuration: `${t.duration}ms`, animationPlayState: held ? 'paused' : 'running' }} />}
      </motion.div>
    </motion.div>
  );
}
