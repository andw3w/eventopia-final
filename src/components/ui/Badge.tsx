import type { ReactNode } from 'react';
import { Check, ChevronRight, Circle, Clock3, Eye, Hourglass, Mail, Minus, Radio, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'lime' | 'champagne';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface2 text-ink/75 border-line',
  success: 'bg-success/[0.13] text-success border-success/25',
  warning: 'bg-warning/[0.13] text-warning border-warning/25',
  danger: 'bg-danger/[0.13] text-danger border-danger/25',
  info: 'bg-info/[0.13] text-info border-info/25',
  brand: 'bg-brand/10 text-gold-ink border-gold/25',
  lime: 'bg-lime/40 text-forest border-lime/70 dark:bg-lime/15 dark:text-lime dark:border-lime/30',
  champagne: 'bg-champagne/20 text-gold-ink border-champagne/50 dark:text-champagne',
};

export function Badge({ tone = 'neutral', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[0.72rem] font-semibold leading-5', tones[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

/*
 * Status vocabulary. Each status carries a tone AND a glyph so meaning never depends on colour alone
 * (WCAG 1.4.1): success ✓, pending ◷, danger ✕, neutral –, live ●, info ›.
 * Guest-flow statuses (Elevation II): submitted → under_review → approved/waitlisted/rejected →
 * invited → accepted/declined/expired/revoked → checked_in.
 */
const MAP: Record<string, [Tone, string]> = {
  pending: ['warning', 'Pending'],
  submitted: ['warning', 'Submitted'],
  under_review: ['info', 'In review'],
  approved: ['success', 'Approved'],
  waitlisted: ['neutral', 'Waitlisted'],
  rejected: ['danger', 'Rejected'],
  withdrawn: ['neutral', 'Withdrawn'],
  invited: ['champagne', 'Invited'],
  accepted: ['success', 'Attending'],
  declined: ['neutral', 'Not attending'],
  expired: ['neutral', 'Expired'],
  revoked: ['danger', 'Revoked'],
  checked_in: ['success', 'Checked in'],
  sent: ['info', 'Sent'],
  queued: ['neutral', 'Queued'],
  cancelled: ['neutral', 'Cancelled'],
  draft: ['neutral', 'Draft'],
  published: ['brand', 'Published'],
  upcoming: ['info', 'Upcoming'],
  today: ['lime', 'Today'],
  live: ['lime', 'Live now'],
  completed: ['champagne', 'Completed'],
  todo: ['neutral', 'To Do'],
  in_progress: ['info', 'In Progress'],
  low: ['neutral', 'Low'],
  medium: ['warning', 'Medium'],
  high: ['danger', 'High'],
  active: ['success', 'Active'],
  suspended: ['danger', 'Suspended'],
  available: ['success', 'Available'],
  maintenance: ['warning', 'Maintenance'],
  attended: ['success', 'Attended'],
  absent: ['danger', 'Absent'],
};

const GLYPH: Partial<Record<Tone, LucideIcon>> = { success: Check, warning: Clock3, danger: X, info: ChevronRight, neutral: Minus, champagne: Mail, brand: Circle };
const GLYPH_BY_STATUS: Record<string, LucideIcon> = { completed: Check, today: Circle, live: Radio, invited: Mail, waitlisted: Hourglass, expired: Clock3, under_review: Eye };

/** Status pill: tone + glyph + text. Use for every lifecycle state in tables, cards and detail pages. */
export function StatusPill({ status, label, className, size = 'md' }: { status: string; label?: string; className?: string; size?: 'sm' | 'md' }) {
  const [tone, text] = MAP[status] ?? ['neutral', status.replace(/_/g, ' ')];
  const Icon = GLYPH_BY_STATUS[status] ?? GLYPH[tone] ?? Circle;
  return (
    <Badge tone={tone} className={cn(size === 'sm' && 'px-2 text-[0.68rem]', className)}>
      <Icon className={cn('shrink-0', size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5', status === 'live' && 'animate-pulse')} strokeWidth={2.5} aria-hidden />
      {label ?? text}
    </Badge>
  );
}

/** @deprecated alias kept for existing call sites — renders the accessible StatusPill. */
export const StatusBadge = StatusPill;
