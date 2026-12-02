import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { Role } from '@/types';
import { EVENT_CATEGORIES } from '@/types';
import { catShort } from '@/lib/category';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader } from '@/components/ui/Misc';
import { ButtonLink } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import { PulseCalendar } from '@/components/event/PulseCalendar';

export default function CalendarPage({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const events = useData((s) => s.events);
  const venues = useData((s) => s.venues);
  const [cat, setCat] = useState('all');
  const [venue, setVenue] = useState('all');
  const [mine, setMine] = useState(false);
  const list = useMemo(() => events.filter((e) =>
    (e.status !== 'draft' || e.organizerId === me.id) && e.status !== 'cancelled' &&
    (cat === 'all' || e.category === cat) && (venue === 'all' || e.venueId === venue) && (!mine || e.organizerId === me.id)), [events, cat, venue, mine, me.id]);
  return (
    <div>
      <PageHeader eyebrow="Pulse Calendar" title="Event calendar" description="Darker days mean busier days. Switch between month, week, day and agenda views."
        actions={<ButtonLink to={`/${role}/events/new`} icon={<Plus className="h-4 w-4" />}>Create event</ButtonLink>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category" className="min-w-[11rem]"><option value="all">All categories</option>{EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{catShort(c)}</option>)}</Select>
        <Select value={venue} onChange={(e) => setVenue(e.target.value)} aria-label="Filter by venue" className="min-w-[12rem]"><option value="all">All venues</option>{venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
        <button aria-pressed={mine} onClick={() => setMine(!mine)} className="chip tap-target">Only my events</button>
      </div>
      <PulseCalendar events={list} linkFor={(e) => `/${role}/events/${e.id}`} />
    </div>
  );
}
