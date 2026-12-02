import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { addDays, addMonths, addWeeks, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import type { CampusEvent } from '@/types';
import { useData } from '@/store/data';
import { CATEGORY_META, catMeta } from '@/lib/category';
import { cn, fmtDate, timeRange, timeToMin, toYMD, todayYMD, parseYMD } from '@/lib/utils';
import { Tabs, EmptyState } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { useDevice } from '@/hooks/useMedia';
import { eventPhase } from '@/lib/selectors';
import { StatusBadge } from '@/components/ui/Badge';

type View = 'month' | 'week' | 'day' | 'agenda';
const HOURS = Array.from({ length: 16 }, (_, i) => i + 6); // 6:00–21:00

/**
 * Pulse Calendar — shows event density and category at a glance.
 * Phones default to an agenda/list view with a swipeable week date selector.
 */
export function PulseCalendar({ events, linkFor }: { events: CampusEvent[]; linkFor: (e: CampusEvent) => string }) {
  const { isMobile } = useDevice();
  const [view, setView] = useState<View>(isMobile ? 'agenda' : 'month');
  const [cursor, setCursor] = useState(new Date());
  const [selected, setSelected] = useState(todayYMD());
  const venues = useData((s) => s.venues);
  useEffect(() => { if (isMobile && (view === 'month' || view === 'week')) setView('agenda'); }, [isMobile]); // eslint-disable-line

  const byDay = useMemo(() => {
    const m = new Map<string, CampusEvent[]>();
    events.forEach((e) => m.set(e.date, [...(m.get(e.date) ?? []), e].sort((a, b) => a.startTime.localeCompare(b.startTime))));
    return m;
  }, [events]);
  const maxDensity = Math.max(1, ...[...byDay.values()].map((l) => l.length));

  const step = (dir: 1 | -1) => {
    if (view === 'month' || view === 'agenda') setCursor((c) => addMonths(c, dir));
    else if (view === 'week') setCursor((c) => addWeeks(c, dir));
    else { const n = addDays(parseYMD(selected), dir); setSelected(toYMD(n)); setCursor(n); }
  };
  const title = view === 'day' ? fmtDate(selected, 'EEEE, MMMM d') : view === 'week' ? `${format(startOfWeek(cursor), 'MMM d')} – ${format(endOfWeek(cursor), 'MMM d, yyyy')}` : format(cursor, 'MMMM yyyy');
  const goToday = () => { setCursor(new Date()); setSelected(todayYMD()); };

  const viewItems = (isMobile ? [{ value: 'agenda', label: 'Agenda' }, { value: 'day', label: 'Day' }, { value: 'month', label: 'Month' }] : [{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }, { value: 'agenda', label: 'Agenda' }]) as { value: View; label: string }[];

  return (
    <div className="card-flat overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 p-3 sm:p-4">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon-sm" onClick={() => step(1)} aria-label="Next"><ChevronRight className="h-4 w-4" /></Button>
          <h2 className="ml-1 font-display text-lg font-semibold sm:text-xl" aria-live="polite">{title}</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={goToday}>Today</Button>
          <Tabs value={view} onChange={setView} items={viewItems} size="sm" layoutId="cal-view" />
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={view + format(cursor, 'yyyy-MM-dd')} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {view === 'month' && <MonthGrid cursor={cursor} byDay={byDay} maxDensity={maxDensity} selected={selected} onSelect={(d) => { setSelected(d); }} onOpenDay={(d) => { setSelected(d); setView('day'); }} compact={isMobile} />}
          {view === 'week' && <WeekGrid cursor={cursor} byDay={byDay} linkFor={linkFor} />}
          {view === 'day' && <DayView date={selected} list={byDay.get(selected) ?? []} linkFor={linkFor} venues={venues} onPick={(d) => { setSelected(d); setCursor(parseYMD(d)); }} />}
          {view === 'agenda' && <Agenda cursor={cursor} byDay={byDay} linkFor={linkFor} venues={venues} />}
        </motion.div>
      </AnimatePresence>

      {view === 'month' && (
        <div className="border-t border-line/70 p-4">
          <p className="eyebrow mb-3">{fmtDate(selected, 'EEEE, MMMM d')}</p>
          <EventList list={byDay.get(selected) ?? []} linkFor={linkFor} venues={venues} />
        </div>
      )}
      <Legend />
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line/70 px-4 py-3">
      {Object.entries(CATEGORY_META).map(([k, m]) => (
        <span key={k} title={k} className="inline-flex items-center gap-1.5 text-[0.72rem] text-muted"><span className="h-2 w-2 rounded-full" style={{ background: m.dot }} />{m.short}</span>
      ))}
    </div>
  );
}

function MonthGrid({ cursor, byDay, maxDensity, selected, onSelect, onOpenDay, compact }: { cursor: Date; byDay: Map<string, CampusEvent[]>; maxDensity: number; selected: string; onSelect: (d: string) => void; onOpenDay: (d: string) => void; compact: boolean }) {
  const start = startOfWeek(startOfMonth(cursor));
  const end = endOfWeek(endOfMonth(cursor));
  const days: Date[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  const today = todayYMD();
  return (
    <div className="p-2 sm:p-3">
      <div className="grid grid-cols-7 pb-1">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="py-1 text-center text-[0.68rem] font-bold uppercase tracking-wider text-muted">{compact ? d[0] : d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Month">
        {days.map((d) => {
          const ymd = toYMD(d);
          const list = byDay.get(ymd) ?? [];
          const density = list.length / maxDensity;
          const isSel = ymd === selected;
          return (
            <button
              key={ymd} role="gridcell" aria-selected={isSel} onClick={() => onSelect(ymd)} onDoubleClick={() => onOpenDay(ymd)}
              aria-label={`${format(d, 'MMMM d')}, ${list.length} event${list.length === 1 ? '' : 's'}`}
              className={cn('relative flex min-h-[3.25rem] flex-col items-stretch rounded-xl border p-1.5 text-left transition-all sm:min-h-[6.25rem]',
                isSel ? 'border-gold ring-2 ring-gold/20' : 'border-transparent hover:border-line', !isSameMonth(d, cursor) && 'opacity-40')}
              style={{ background: list.length ? `rgb(var(--c-sage) / ${0.08 + density * 0.28})` : undefined }}
            >
              <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular', ymd === today ? 'bg-brand text-brand-ink' : 'text-ink/80')}>{format(d, 'd')}</span>
              {compact ? (
                <span className="mt-auto flex justify-center gap-0.5">{list.slice(0, 3).map((e) => <span key={e.id} className="h-1.5 w-1.5 rounded-full" style={{ background: catMeta(e.category).dot }} />)}</span>
              ) : (
                <span className="mt-1 flex flex-col gap-0.5">
                  {list.slice(0, 2).map((e) => (
                    <span key={e.id} className="flex items-center gap-1 truncate rounded-md bg-surface/85 px-1.5 py-0.5 text-[0.68rem] font-medium text-ink shadow-sm">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: catMeta(e.category).dot }} />
                      <span className="truncate">{e.title}</span>
                    </span>
                  ))}
                  {list.length > 2 && <span className="px-1 text-[0.65rem] font-semibold text-muted">+{list.length - 2} more</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekGrid({ cursor, byDay, linkFor }: { cursor: Date; byDay: Map<string, CampusEvent[]>; linkFor: (e: CampusEvent) => string }) {
  const start = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const rowH = 44;
  const today = todayYMD();
  return (
    <div className="scroll-x">
      <div className="grid min-w-[760px] grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
        <div />
        {days.map((d) => (
          <div key={d.toISOString()} className={cn('border-b border-l border-line/70 py-2 text-center', toYMD(d) === today && 'bg-lime/15')}>
            <p className="text-[0.68rem] font-bold uppercase tracking-wider text-muted">{format(d, 'EEE')}</p>
            <p className="font-display text-lg font-semibold">{format(d, 'd')}</p>
          </div>
        ))}
        <div className="relative">
          {HOURS.map((h) => <div key={h} style={{ height: rowH }} className="pr-2 text-right text-[0.65rem] text-muted">{h % 12 || 12}{h < 12 ? 'a' : 'p'}</div>)}
        </div>
        {days.map((d) => {
          const list = byDay.get(toYMD(d)) ?? [];
          return (
            <div key={d.toISOString()} className="relative border-l border-line/70" style={{ height: rowH * HOURS.length }}>
              {HOURS.map((h) => <div key={h} style={{ top: (h - 6) * rowH }} className="absolute inset-x-0 border-t border-line/50" />)}
              {list.map((e, i) => {
                const top = ((timeToMin(e.startTime) - 360) / 60) * rowH;
                const height = Math.max(26, ((timeToMin(e.endTime) - timeToMin(e.startTime)) / 60) * rowH - 2);
                const meta = catMeta(e.category);
                return (
                  <Link key={e.id} to={linkFor(e)} className="absolute overflow-hidden rounded-lg border-l-[3px] bg-surface p-1.5 text-[0.7rem] shadow-soft hover:z-10 hover:shadow-lift"
                    style={{ top: Math.max(0, top), height, left: `${4 + i * 8}%`, right: '4%', borderColor: meta.dot }}>
                    <p className="line-clamp-2 font-semibold leading-tight text-ink">{e.title}</p>
                    <p className="text-muted">{timeRange(e.startTime, e.endTime)}</p>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekStrip({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const start = startOfWeek(parseYMD(date));
  return (
    <div className="no-scrollbar scroll-x flex gap-1.5 border-b border-line/70 p-3" role="listbox" aria-label="Pick a date">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((d) => {
        const ymd = toYMD(d);
        const sel = ymd === date;
        return (
          <button key={ymd} role="option" aria-selected={sel} onClick={() => onPick(ymd)} className={cn('flex min-h-[3.5rem] min-w-[3rem] flex-1 flex-col items-center justify-center rounded-xl border text-center transition-colors', sel ? 'border-gold bg-brand text-brand-ink' : 'border-line bg-surface hover:bg-surface2')}>
            <span className="text-[0.62rem] font-bold uppercase tracking-wider opacity-75">{format(d, 'EEE')}</span>
            <span className="font-display text-lg font-semibold">{format(d, 'd')}</span>
          </button>
        );
      })}
    </div>
  );
}

function DayView({ date, list, linkFor, venues, onPick }: { date: string; list: CampusEvent[]; linkFor: (e: CampusEvent) => string; venues: { id: string; name: string }[]; onPick: (d: string) => void }) {
  return (
    <div>
      <WeekStrip date={date} onPick={onPick} />
      <div className="p-4">
        {list.length === 0 ? <EmptyState icon={CalendarDays} title="A quiet day at the house" message="No events scheduled for this date." /> : (
          <ol className="relative space-y-3 border-l-2 border-dashed border-line pl-5">
            {list.map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -left-[1.72rem] top-3 h-3.5 w-3.5 rounded-full border-2 border-surface" style={{ background: catMeta(e.category).dot }} aria-hidden />
                <p className="text-xs font-bold tabular text-muted">{timeRange(e.startTime, e.endTime)}</p>
                <EventRow e={e} linkFor={linkFor} venues={venues} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function Agenda({ cursor, byDay, linkFor, venues }: { cursor: Date; byDay: Map<string, CampusEvent[]>; linkFor: (e: CampusEvent) => string; venues: { id: string; name: string }[] }) {
  const key = format(cursor, 'yyyy-MM');
  const days = [...byDay.keys()].filter((d) => d.startsWith(key)).sort();
  if (!days.length) return <EmptyState icon={CalendarDays} title="Nothing scheduled" message={`No events in ${format(cursor, 'MMMM yyyy')}. Try another month.`} />;
  const today = todayYMD();
  return (
    <div className="divide-y divide-line/70">
      {days.map((d) => (
        <div key={d} className="flex gap-3 p-3 sm:gap-5 sm:p-4">
          <div className={cn('flex w-12 shrink-0 flex-col items-center rounded-xl py-1.5 leading-none', d === today ? 'bg-brand text-brand-ink' : 'bg-surface2')}>
            <span className="text-[0.6rem] font-bold uppercase tracking-wider opacity-75">{fmtDate(d, 'EEE')}</span>
            <span className="font-display text-xl font-semibold">{fmtDate(d, 'd')}</span>
          </div>
          <div className="min-w-0 flex-1 space-y-2">{byDay.get(d)!.map((e) => <EventRow key={e.id} e={e} linkFor={linkFor} venues={venues} showTime />)}</div>
        </div>
      ))}
    </div>
  );
}

function EventList({ list, linkFor, venues }: { list: CampusEvent[]; linkFor: (e: CampusEvent) => string; venues: { id: string; name: string }[] }) {
  if (!list.length) return <p className="text-sm text-muted">No events on this day.</p>;
  return <div className="grid gap-2 sm:grid-cols-2">{list.map((e) => <EventRow key={e.id} e={e} linkFor={linkFor} venues={venues} showTime />)}</div>;
}

function EventRow({ e, linkFor, venues, showTime }: { e: CampusEvent; linkFor: (e: CampusEvent) => string; venues: { id: string; name: string }[]; showTime?: boolean }) {
  return (
    <Link to={linkFor(e)} className="group flex items-start gap-3 rounded-xl border border-line/80 bg-surface p-3 transition-colors hover:border-gold/40">
      <span className="mt-1 h-8 w-1 shrink-0 rounded-full" style={{ background: catMeta(e.category).dot }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-1 text-sm font-semibold text-ink group-hover:text-gold-ink">{e.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
          {showTime && <span className="tabular">{timeRange(e.startTime, e.endTime)}</span>}
          <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{venues.find((v) => v.id === e.venueId)?.name}</span>
        </span>
      </span>
      <StatusBadge status={eventPhase(e)} />
    </Link>
  );
}
