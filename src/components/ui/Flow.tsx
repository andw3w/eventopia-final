import type { ReactNode } from 'react';
import { Check, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ==========================================================
   Stepper — progress through an ordered process (event wizard, application → approval → invitation →
   RSVP → pass). State is carried by text and shape as well as colour (WCAG 1.4.1): done steps show a
   check, the current step is ringed and announced with aria-current="step".
   ========================================================== */
export type StepState = 'done' | 'current' | 'upcoming' | 'blocked';
export interface Step { id: string; label: ReactNode; hint?: ReactNode; state: StepState }

const SR: Record<StepState, string> = { done: 'Completed', current: 'Current step', upcoming: 'Not started', blocked: 'Unavailable' };

export function Stepper({ steps, orientation = 'horizontal', className, label = 'Progress' }: { steps: Step[]; orientation?: 'horizontal' | 'vertical'; className?: string; label?: string }) {
  const vertical = orientation === 'vertical';
  return (
    <nav aria-label={label} className={className}>
      <ol className={cn(vertical ? 'flex flex-col' : 'flex items-start')}>
        {steps.map((s, i) => {
          const last = i === steps.length - 1;
          return (
            <li key={s.id} aria-current={s.state === 'current' ? 'step' : undefined}
              className={cn('relative min-w-0', vertical ? 'flex gap-3 pb-6 last:pb-0' : 'flex flex-1 flex-col items-center text-center')}>
              {/* connector */}
              {!last && (
                <span aria-hidden className={cn('absolute bg-line', vertical ? 'left-[0.9375rem] top-8 h-[calc(100%-2rem)] w-px' : 'left-[calc(50%+1.25rem)] top-[0.9375rem] h-px w-[calc(100%-2.5rem)]',
                  s.state === 'done' && 'bg-forest dark:bg-champagne')} />
              )}
              <span className={cn('relative z-[1] flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular transition-colors duration-[var(--motion-standard)]',
                s.state === 'done' && 'border-forest bg-forest text-ivory dark:border-champagne dark:bg-champagne dark:text-forest',
                s.state === 'current' && 'border-forest bg-surface text-forest ring-4 ring-champagne/35 dark:border-champagne dark:text-champagne',
                s.state === 'upcoming' && 'border-line bg-surface text-muted',
                s.state === 'blocked' && 'border-dashed border-line bg-surface2 text-muted')}>
                {s.state === 'done' ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
              </span>
              <span className={cn('min-w-0', vertical ? 'pt-1' : 'mt-2 px-1')}>
                <span className={cn('block text-[0.8125rem] font-semibold leading-tight', s.state === 'upcoming' || s.state === 'blocked' ? 'text-muted' : 'text-ink')}>{s.label}</span>
                {s.hint && <span className={cn('mt-0.5 block text-xs text-muted', !vertical && 'hidden sm:block')}>{s.hint}</span>}
                <span className="sr-only"> — {SR[s.state]}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ==========================================================
   Timeline — a dated history (application audit trail, invitation lifecycle, guest updates).
   Newest-first or oldest-first is the caller's choice; items render as an ordered list with <time>.
   ========================================================== */
export interface TimelineItem { id: string; title: ReactNode; at?: string | Date; atLabel?: ReactNode; body?: ReactNode; icon?: LucideIcon; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'brand' }

const DOT: Record<NonNullable<TimelineItem['tone']>, string> = {
  neutral: 'bg-surface2 text-muted border-line',
  success: 'bg-success/10 text-success border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-danger/10 text-danger border-danger/30',
  brand: 'bg-forest text-ivory border-forest dark:bg-champagne dark:text-forest dark:border-champagne',
};

export function Timeline({ items, className, label }: { items: TimelineItem[]; className?: string; label?: string }) {
  return (
    <ol className={cn('relative', className)} aria-label={label}>
      {items.map((it, i) => {
        const Icon = it.icon;
        const iso = it.at ? new Date(it.at).toISOString() : undefined;
        return (
          <li key={it.id} className="relative flex gap-3 pb-5 last:pb-0">
            {i < items.length - 1 && <span aria-hidden className="absolute left-[0.8125rem] top-7 h-[calc(100%-1.75rem)] w-px bg-line" />}
            <span className={cn('relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-full border', DOT[it.tone ?? 'neutral'])}>
              {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden /> : <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <p className="text-sm font-semibold text-ink">{it.title}</p>
                {(it.atLabel || iso) && <time dateTime={iso} className="shrink-0 text-xs text-muted tabular">{it.atLabel ?? new Date(it.at!).toLocaleString()}</time>}
              </div>
              {it.body && <div className="mt-0.5 text-sm text-muted">{it.body}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
