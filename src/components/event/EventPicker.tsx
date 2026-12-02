import type { CampusEvent } from '@/types';
import { Select } from '@/components/ui/Field';
import { fmtDate } from '@/lib/utils';
import { eventPhase } from '@/lib/selectors';

export function EventPicker({ events, value, onChange, allowAll, label = 'Event', className }: { events: CampusEvent[]; value: string; onChange: (id: string) => void; allowAll?: boolean; label?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor="event-picker" className="sr-only">{label}</label>
      <Select id="event-picker" value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 font-medium sm:min-w-[18rem]">
        {allowAll && <option value="all">All my events</option>}
        {events.map((e) => {
          const p = eventPhase(e);
          return <option key={e.id} value={e.id}>{e.title} — {fmtDate(e.date, 'MMM d')}{p === 'today' || p === 'live' ? ' (today)' : p === 'draft' ? ' (draft)' : p === 'completed' ? ' (done)' : ''}</option>;
        })}
      </Select>
    </div>
  );
}
