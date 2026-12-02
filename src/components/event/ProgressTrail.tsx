import { motion } from 'framer-motion';
import { cn, clamp } from '@/lib/utils';

/** Elegant progress indicator with milestone ticks. */
export function ProgressTrail({ value, max = 1, label, detail, tone = 'brand', milestones = [0.25, 0.5, 0.75], size = 'md', className, showValue = true }: { value: number; max?: number; label?: string; detail?: string; tone?: 'brand' | 'lime' | 'warning' | 'danger' | 'sage' | 'champagne'; milestones?: number[]; size?: 'sm' | 'md'; className?: string; showValue?: boolean }) {
  const p = clamp(max ? value / max : 0, 0, 1);
  const auto = tone === 'brand' && p > 1 ? 'danger' : tone;
  const fill = { brand: 'bg-brand', lime: 'bg-lime', warning: 'bg-warning', danger: 'bg-danger', sage: 'bg-sage', champagne: 'bg-champagne' }[auto];
  return (
    <div className={cn('w-full', className)}>
      {(label || showValue) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[0.8rem]">
          {label && <span className="truncate font-medium text-ink/85">{label}</span>}
          {showValue && <span className="shrink-0 font-semibold tabular text-ink">{detail ?? `${Math.round(p * 100)}%`}</span>}
        </div>
      )}
      <div className={cn('relative w-full overflow-hidden rounded-full bg-surface2', size === 'sm' ? 'h-1.5' : 'h-2.5')} role="progressbar" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        {/* Transform-only fill: a full-width bar slid left by the remaining fraction (keeps rounded ends, no layout work). */}
        <motion.div className={cn('absolute inset-0 rounded-full', fill)} initial={{ x: '-100%' }} animate={{ x: `${(p - 1) * 100}%` }} transition={{ duration: 0.6, ease: [0, 0, 0.2, 1] }} />
        {size === 'md' && milestones.map((m) => <span key={m} className="absolute top-0 h-full w-px bg-bg/70" style={{ left: `${m * 100}%` }} aria-hidden />)}
      </div>
    </div>
  );
}

/** Circular progress for compact contexts */
export function ProgressRing({ value, size = 56, stroke = 6, label, className }: { value: number; size?: number; stroke?: number; label?: string; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = clamp(value, 0, 1);
  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Progress'}: ${Math.round(p * 100)}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-surface2))" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-brand))" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }} transition={{ duration: 0.65, ease: [0, 0, 0.2, 1] }} />
      </svg>
      <span className="absolute text-[0.72rem] font-bold tabular">{Math.round(p * 100)}%</span>
    </div>
  );
}
