import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { ArrowUpRight, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CountUp } from '@/components/animated/CountUp';
import { staggerItem } from '@/animations/variants';

const MotionLink = motion.create(Link);

function Sparkline({ data, className }: { data: number[]; className?: string }) {
  if (data.length < 2) return null;
  const w = 100, h = 30;
  const max = Math.max(...data, 1), min = Math.min(...data, 0);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - ((v - min) / (max - min || 1)) * (h - 4) - 2]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-8 w-full', className)} aria-hidden>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill="currentColor" opacity="0.12" />
      <motion.path d={line} fill="none" stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 } as never} animate={{ pathLength: 1 } as never} transition={{ duration: 0.6, ease: [0, 0, 0.2, 1], delay: 0.15 }} />
    </svg>
  );
}

/** Compact analytics card: primary figure, context, restrained sparkline. */
export function InsightTile({ label, value, icon: Icon, context, trend, spark, to, accent, className }: { label: string; value: ReactNode; icon: LucideIcon; context?: ReactNode; trend?: number; spark?: number[]; to?: string; accent?: boolean; className?: string }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className={cn('min-w-0 text-[0.75rem] font-semibold uppercase tracking-wider [overflow-wrap:anywhere]', accent ? 'text-ivory/70' : 'text-muted')}>{label}</p>
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', accent ? 'bg-lime text-forest' : 'bg-surface2 text-gold-ink')}><Icon className="h-4 w-4" /></span>
      </div>
      <p className={cn('mt-2 break-words font-display text-[clamp(1.4rem,5.6vw,2rem)] font-semibold leading-none tabular', accent ? 'text-ivory' : 'text-ink')}>{typeof value === 'string' || typeof value === 'number' ? <CountUp value={value} /> : value}</p>
      <div className="mt-2 flex min-h-[1.25rem] items-center gap-2 text-[0.78rem]">
        {trend !== undefined && (
          <span className={cn('inline-flex items-center gap-0.5 font-semibold', trend >= 0 ? (accent ? 'text-lime' : 'text-success') : 'text-danger')}>
            {trend >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{Math.abs(trend)}%
          </span>
        )}
        {context && <span className={cn('truncate', accent ? 'text-ivory/70' : 'text-muted')}>{context}</span>}
      </div>
      {spark && <Sparkline data={spark} className={cn('mt-2', accent ? 'text-lime' : 'text-sage')} />}
      {to && <ArrowUpRight className={cn('absolute bottom-3 right-3 h-4 w-4 translate-x-[-3px] translate-y-[3px] opacity-0 transition-[opacity,transform] duration-[var(--motion-standard)] ease-[var(--ease-standard)] group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-60 group-focus-visible:opacity-60', accent ? 'text-ivory' : 'text-ink')} aria-hidden />}
    </>
  );
  // Only tiles that navigate get hover/press affordances — static tiles must not look clickable.
  const cls = cn('group relative block min-w-0 rounded-2xl border p-4 sm:p-5', to && 'hover-lift', accent ? 'border-forest bg-forest text-ivory dark:border-lime/20 dark:bg-panel' : 'border-line/80 bg-surface shadow-soft', className);
  // `variants` makes the tile join a parent <Stagger>; outside one it simply renders.
  return to
    ? <MotionLink variants={staggerItem} to={to} className={cls} aria-label={`${label}: open details`}>{body}</MotionLink>
    : <motion.div variants={staggerItem} className={cls}>{body}</motion.div>;
}
