import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Clock, MapPin, Users } from 'lucide-react';
import type { CampusEvent } from '@/types';
import { useData } from '@/store/data';
import { eventPhase, eventStats } from '@/lib/selectors';
import { cn, fmtDate, timeRange } from '@/lib/utils';
import { catMeta } from '@/lib/category';
import { EventPoster, DateBlock } from './EventPoster';
import { StatusBadge } from '@/components/ui/Badge';
import { ProgressTrail } from './ProgressTrail';

export function EventCard({ event, to, layout = 'grid', actions, badge }: { event: CampusEvent; to: string; layout?: 'grid' | 'list'; actions?: ReactNode; badge?: ReactNode }) {
  const venue = useData((s) => s.venues.find((v) => v.id === event.venueId));
  const regs = useData((s) => s.registrations);
  const st = eventStats({ registrations: regs }, event);
  const phase = eventPhase(event);
  const ended = phase === 'completed' || phase === 'cancelled';
  const meta = catMeta(event.category);

  if (layout === 'list') {
    return (
      <article className="card-flat hover-lift group relative flex items-stretch gap-3 overflow-hidden p-3 sm:gap-4 sm:p-4">
        <EventPoster event={event} size="sm" showTitle={false} className="hidden h-24 w-20 shrink-0 rounded-xl xs:block sm:h-28 sm:w-24" />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted"><span className="h-2 w-2 rounded-full" style={{ background: meta.dot }} />{meta.short}</span>
            <StatusBadge status={phase} />
            {event.access === 'invite' && <span className="rounded-full bg-champagne/15 px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-gold-ink dark:text-champagne">By invitation</span>}
            {badge}
          </div>
          <h3 className="mt-1 line-clamp-2 font-display text-[1.05rem] font-semibold leading-snug text-ink">
            <Link to={to} className="stretched-link after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[length:var(--focus-ring-width)] focus-visible:after:ring-gold dark:focus-visible:after:ring-lime">{event.title}</Link>
          </h3>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-muted">
            <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{fmtDate(event.date, 'EEE, MMM d')} · {timeRange(event.startTime, event.endTime)}</span>
            <span className="inline-flex min-w-0 items-center gap-1"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{venue?.name}</span></span>
          </div>
          <div className="mt-auto flex items-end justify-between gap-3 pt-2">
            <ProgressTrail value={st.taken} max={event.maxParticipants} size="sm" showValue={false} className="max-w-[12rem]" label={`${st.taken} of ${event.maxParticipants} registered`} />
            <span className="shrink-0 text-xs font-medium text-muted tabular">{phase === 'completed' ? `${st.attended} attended` : phase === 'cancelled' ? 'Cancelled' : `${st.slotsLeft} slots left`}</span>
          </div>
        </div>
        {actions && <div className="relative z-10 flex shrink-0 flex-col items-end justify-start gap-2 sm:justify-center">{actions}</div>}
      </article>
    );
  }

  return (
    <article className="card-flat hover-lift group relative flex flex-col overflow-hidden">
      <div className="relative overflow-hidden">
        <EventPoster event={event} className="aspect-[4/3] w-full transition-transform duration-500 ease-[var(--ease-standard)] can-hover:group-hover:scale-[1.03]" />
        <div className="absolute left-3 top-3 flex gap-1.5">{phase !== 'upcoming' && <StatusBadge status={phase} className="bg-surface/90 backdrop-blur" />}{event.access === 'invite' && <span className="rounded-full bg-forest/85 px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-wide text-champagne backdrop-blur">By invitation</span>}{badge}</div>
      </div>
      {/* ticket perforation */}
      <div className="relative h-0 border-t border-dashed border-line" aria-hidden>
        <span className="absolute -left-2.5 -top-2.5 h-5 w-5 rounded-full border border-line bg-bg" />
        <span className="absolute -right-2.5 -top-2.5 h-5 w-5 rounded-full border border-line bg-bg" />
      </div>
      <div className="flex flex-1 gap-3 p-4">
        <DateBlock date={event.date} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-display text-[1.05rem] font-semibold leading-snug text-ink">
            <Link to={to} className="stretched-link after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[length:var(--focus-ring-width)] focus-visible:after:ring-gold dark:focus-visible:after:ring-lime">{event.title}</Link>
          </h3>
          <p className="mt-1 flex items-center gap-1 text-[0.8rem] text-muted"><Clock className="h-3.5 w-3.5" />{timeRange(event.startTime, event.endTime)}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[0.8rem] text-muted"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{venue?.name}</span></p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line/70 px-4 py-3">
        <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold tabular', ended ? 'text-muted' : st.slotsLeft === 0 ? 'text-danger' : st.fill > 0.8 ? 'text-warning' : 'text-muted')}>
          {/* Slots only matter while people can still join; finished events show turnout instead. */}
          <Users className="h-3.5 w-3.5" />{phase === 'completed' ? `Ended · ${st.attended} attended` : phase === 'cancelled' ? 'Cancelled' : st.slotsLeft === 0 ? 'Fully booked' : `${st.slotsLeft} slots left`}
        </span>
        {actions && <div className="relative z-10 flex gap-1.5">{actions}</div>}
      </div>
    </article>
  );
}
