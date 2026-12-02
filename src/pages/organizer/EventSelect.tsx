import { ChevronDown } from 'lucide-react';
import type { CampusEvent } from '@/types';
import { fmtDate } from '@/lib/utils';
import { cn } from '@/lib/utils';

/** Native, accessible event picker used across per-event organizer tools. */
export function EventSelect({ events, value, onChange, allowAll, className, label = 'Event' }: { events: CampusEvent[]; value: string; onChange: (id: string) => void; allowAll?: boolean; className?: string; label?: string }) {
  return (
    <label className={cn('relative block min-w-[260px]', className)}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="input h-11 w-full appearance-none pr-10 font-semibold">
        {allowAll && <option value="all">All events</option>}
        {events.length === 0 && !allowAll && <option value="">No events</option>}
        {events.map((e) => <option key={e.id} value={e.id}>{e.title} — {fmtDate(e.date, 'MMM d')}{e.status === 'draft' ? ' (draft)' : ''}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
    </label>
  );
}
