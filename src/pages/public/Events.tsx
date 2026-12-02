import { useEffect, useMemo, useState } from 'react';
import { catShort } from '@/lib/category';
import { platformOf } from '@/lib/platform';
import { Link, useSearchParams } from 'react-router-dom';
import { useRememberBrowse } from '@/components/public/FloatingBack';
import { ArrowRight, CalendarSearch, SlidersHorizontal, X } from 'lucide-react';
import { EVENT_CATEGORIES } from '@/types';
import { useData } from '@/store/data';
import { useSeo } from '@/hooks/useSeo';
import { PublicLayout } from '@/components/public/PublicLayout';
import { EventCard } from '@/components/event/EventCard';
import { EventPoster } from '@/components/event/EventPoster';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Misc';
import { Sheet } from '@/components/ui/Modal';
import { activeFilterCount, EMPTY_FILTERS, filterEvents, monthsWithEvents, readFilters, writeFilters, type EventFilters } from '@/lib/publicEvents';
import { eventStats, registrationOpen } from '@/lib/selectors';
import { cn, fmtDate, timeRange } from '@/lib/utils';

const PAGE = 9;
const PASS_LABEL: Record<Exclude<EventFilters['pass'], ''>, string> = { free: 'Free entry', paid: 'Paid passes', vip: 'VIP Access available' };

export default function PublicEvents() {
  const [sp, setSp] = useSearchParams();
  useRememberBrowse();
  const f = readFilters(sp);
  const events = useData((s) => s.events);
  const regs = useData((s) => s.registrations);
  const venues = useData((s) => s.venues);
  const [shown, setShown] = useState(PAGE);
  const [sheet, setSheet] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useSeo({ title: 'Events', description: 'Browse upcoming events and apply to attend — no account needed.', index: true, path: '/events' });

  const set = (patch: Partial<EventFilters>) => { setSp(writeFilters({ ...f, ...patch }), { replace: true }); setShown(PAGE); };
  const list = useMemo(() => filterEvents(events, regs, f), [events, regs, f.q, f.format, f.month, f.pass, f.open, f.when]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => monthsWithEvents(events, f.when), [events, f.when]);
  const count = activeFilterCount(f);
  // Featured spotlight only on the unfiltered upcoming view, so filtered results stay a plain, honest list.
  const featured = count === 0 ? list.find((e) => e.featured && e.status === 'published') ?? list.find((e) => e.status === 'published') : undefined;
  const rest = featured ? list.filter((e) => e.id !== featured.id) : list;
  const fv = featured ? venues.find((v) => v.id === featured.venueId) : undefined;
  const fst = featured ? eventStats({ registrations: regs }, featured) : undefined;

  const chips: { key: string; label: string; clear: Partial<EventFilters> }[] = [
    ...(f.q.trim() ? [{ key: 'q', label: `“${f.q.trim()}”`, clear: { q: '' } }] : []),
    ...(f.format ? [{ key: 'format', label: f.format, clear: { format: '' as const } }] : []),
    ...(f.month ? [{ key: 'month', label: fmtDate(`${f.month}-01`, 'MMMM yyyy'), clear: { month: '' } }] : []),
    ...(f.pass ? [{ key: 'pass', label: PASS_LABEL[f.pass], clear: { pass: '' as const } }] : []),
    ...(f.open ? [{ key: 'open', label: 'Open for applications', clear: { open: false } }] : []),
    ...(f.when === 'past' ? [{ key: 'when', label: 'Past events', clear: { when: 'upcoming' as const } }] : []),
  ];

  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1280px] px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <p className="pr-32 text-xs font-semibold uppercase tracking-[0.18em] text-gold-ink dark:text-champagne sm:pr-36">Upcoming events</p>
        <h1 className="mt-3 max-w-3xl font-display text-[clamp(2.2rem,5vw,3.6rem)] font-semibold leading-[1.05] tracking-tight">What’s on</h1>
        <p className="mt-3 max-w-2xl text-[1.02rem] leading-relaxed text-muted">Apply to attend in a minute — no account needed. The organizer reviews every application, and approved guests receive a private RSVP invitation by email.</p>

        <div className="mt-8 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
          {/* ≥1024: sticky sidebar */}
          <aside className="hidden lg:block" aria-label="Filter events">
            <div className="sticky top-24"><FilterPanel f={f} set={set} months={months} idPrefix="side" /></div>
          </aside>

          <div className="min-w-0">
            {/* <1024: search + filter trigger, then removable chips */}
            <div className="flex items-center gap-2 lg:hidden">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Search events</span>
                <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search events" className="input w-full" />
              </label>
              <Button variant="secondary" onClick={() => setSheet(true)} icon={<SlidersHorizontal className="h-4 w-4" aria-hidden />} aria-haspopup="dialog">
                Filters{count > 0 && <span className="ml-0.5 rounded-full bg-forest px-1.5 text-[0.7rem] text-ivory dark:bg-champagne dark:text-forest">{count}</span>}
              </Button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 lg:mt-0" aria-live="polite">
              <p className="mr-2 text-sm text-muted"><span className="font-semibold text-ink tabular">{list.length}</span> {list.length === 1 ? 'event' : 'events'}</p>
              {chips.map((c) => (
                <button key={c.key} type="button" onClick={() => set(c.clear)} className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink hover:border-ink/30" aria-label={`Remove filter: ${c.label}`}>
                  {c.label}<X className="h-3.5 w-3.5" aria-hidden />
                </button>
              ))}
              {count > 1 && <button type="button" onClick={() => set(EMPTY_FILTERS)} className="text-xs font-semibold text-forest underline-offset-2 hover:underline dark:text-champagne">Clear all</button>}
            </div>

            {featured && (
              <article className="group relative mt-6 grid overflow-hidden rounded-[1.25rem] border border-line bg-surface md:grid-cols-[1.1fr_1fr]">
                <EventPoster event={featured} size="lg" priority sizes="(min-width: 768px) 490px, 100vw" className="aspect-[16/10] w-full md:aspect-auto md:h-full md:min-h-[300px]" />
                <div className="flex flex-col p-6 sm:p-8">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Featured · {catShort(featured.category)}</p>
                  <h2 className="mt-2 font-display text-[1.9rem] font-semibold leading-tight">
                    <Link to={`/events/${featured.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-[1.25rem] focus-visible:after:ring-2 focus-visible:after:ring-gold">{featured.title}</Link>
                  </h2>
                  {featured.tagline && <p className="mt-2 text-muted">{featured.tagline}</p>}
                  <dl className="mt-5 space-y-1 text-sm">
                    <div className="flex gap-2"><dt className="sr-only">Date</dt><dd className="font-semibold">{fmtDate(featured.date, 'EEEE, MMMM d')}</dd></div>
                    <div className="flex gap-2"><dt className="sr-only">Time</dt><dd className="text-muted">{timeRange(featured.startTime, featured.endTime)}{fv ? ` · ${fv.name}` : ''}</dd></div>
                  </dl>
                  <p className="mt-auto pt-6 text-sm font-semibold text-forest dark:text-champagne">
                    {registrationOpen(featured, { registrations: regs }).open
                      ? `Applications open · ${fst?.slotsLeft ?? 0} ${fst?.slotsLeft === 1 ? 'seat' : 'seats'} left`
                      : 'View event'} <ArrowRight className="inline h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
                  </p>
                </div>
              </article>
            )}

            {list.length === 0 && events.length === 0 ? (
              <EmptyState icon={CalendarSearch} className="mt-8" title="No events published yet"
                message="New events will appear here as soon as organizers publish them." />
            ) : list.length === 0 ? (
              <EmptyState icon={CalendarSearch} className="mt-8" title="No evenings match"
                message={f.when === 'upcoming' ? 'Try another month or format, or look back at past events.' : 'Nothing in the archive matches these filters.'}
                action={<div className="flex flex-wrap justify-center gap-2"><Button variant="secondary" onClick={() => set(EMPTY_FILTERS)}>Clear filters</Button>{f.when === 'upcoming' && <Button variant="ghost" onClick={() => set({ ...EMPTY_FILTERS, when: 'past' })}>See past events</Button>}</div>} />
            ) : (
              <>
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Events">
                  {rest.slice(0, shown).map((e) => <li key={e.id} className="flex"><div className="w-full [&>article]:h-full"><EventCard event={e} to={`/events/${e.slug}`} /></div></li>)}
                </ul>
                {rest.length > shown && (
                  <div className="mt-8 flex flex-col items-center gap-2">
                    <Button variant="secondary" onClick={() => setShown((n) => n + PAGE)}>Show more events</Button>
                    <p className="text-xs text-muted tabular">Showing {Math.min(shown, rest.length) + (featured ? 1 : 0)} of {list.length}</p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {mounted && (
        <Sheet open={sheet} onClose={() => setSheet(false)} title="Filter events"
          footer={<div className="flex gap-2"><Button variant="ghost" onClick={() => set(EMPTY_FILTERS)} className="flex-1">Clear all</Button><Button onClick={() => setSheet(false)} className="flex-1">Show {list.length} {list.length === 1 ? 'event' : 'events'}</Button></div>}>
          <FilterPanel f={f} set={set} months={months} idPrefix="sheet" hideSearch />
        </Sheet>
      )}
    </PublicLayout>
  );
}

function FilterPanel({ f, set, months, idPrefix, hideSearch }: { f: EventFilters; set: (p: Partial<EventFilters>) => void; months: string[]; idPrefix: string; hideSearch?: boolean }) {
  const group = 'border-t border-line pt-5';
  const hidden = useData((s) => platformOf(s.platform).disabledCategories);
  const pill = (on: boolean) => cn('inline-flex min-h-[36px] items-center rounded-full border px-3 text-xs font-semibold transition-colors', on ? 'border-forest bg-forest text-ivory dark:border-champagne dark:bg-champagne dark:text-forest' : 'border-line bg-surface text-ink hover:border-ink/30');
  return (
    <div className="space-y-5">
      {!hideSearch && (
        <div>
          <label htmlFor={`${idPrefix}-q`} className="text-sm font-semibold">Search</label>
          <input id={`${idPrefix}-q`} type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Title, host or theme" className="input mt-2 w-full" />
        </div>
      )}
      <fieldset className={hideSearch ? undefined : group}>
        <legend className="text-sm font-semibold">When</legend>
        <div className="mt-2 flex gap-2">
          {(['upcoming', 'past'] as const).map((w) => <button key={w} type="button" aria-pressed={f.when === w} onClick={() => set({ when: w, month: '' })} className={pill(f.when === w)}>{w === 'upcoming' ? 'Upcoming' : 'Past'}</button>)}
        </div>
      </fieldset>
      <fieldset className={group}>
        <legend className="text-sm font-semibold">Format</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {EVENT_CATEGORIES.filter((c) => !hidden.includes(c) || f.format === c).map((c) => <button key={c} type="button" aria-pressed={f.format === c} onClick={() => set({ format: f.format === c ? '' : c })} className={pill(f.format === c)}>{c}</button>)}
        </div>
      </fieldset>
      <div className={group}>
        <label htmlFor={`${idPrefix}-month`} className="text-sm font-semibold">Month</label>
        <select id={`${idPrefix}-month`} value={f.month} onChange={(e) => set({ month: e.target.value })} className="input mt-2 w-full">
          <option value="">Any month</option>
          {months.map((m) => <option key={m} value={m}>{fmtDate(`${m}-01`, 'MMMM yyyy')}</option>)}
        </select>
      </div>
      <div className={group}>
        <label htmlFor={`${idPrefix}-pass`} className="text-sm font-semibold">Pass</label>
        <select id={`${idPrefix}-pass`} value={f.pass} onChange={(e) => set({ pass: e.target.value as EventFilters['pass'] })} className="input mt-2 w-full">
          <option value="">Any pass</option>
          <option value="free">Free entry</option>
          <option value="paid">Paid passes</option>
          <option value="vip">VIP Access available</option>
        </select>
      </div>
      {f.when === 'upcoming' && (
        <label className={cn(group, 'flex cursor-pointer items-start gap-3')}>
          <input type="checkbox" checked={f.open} onChange={(e) => set({ open: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--c-forest))]" />
          <span><span className="block text-sm font-semibold">Open for applications</span><span className="block text-xs text-muted">Hide events that are full or past their deadline</span></span>
        </label>
      )}
    </div>
  );
}
