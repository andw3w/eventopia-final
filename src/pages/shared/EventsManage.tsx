import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarX2, Eye, EyeOff, LayoutGrid, List, MoreHorizontal, Pencil, Plus, Trash2, Download } from 'lucide-react';
import type { CampusEvent, Role } from '@/types';
import { EVENT_CATEGORIES } from '@/types';
import { catShort } from '@/lib/category';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, EmptyState, Tabs, FilterChips } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { SearchInput, Select } from '@/components/ui/Field';
import { EventCard } from '@/components/event/EventCard';
import { Menu } from '@/components/ui/Menu';
import { Pagination } from '@/components/ui/DataTable';
import { Badge } from '@/components/ui/Badge';
import { usePaged } from '@/hooks/usePaged';
import { useDevice } from '@/hooks/useMedia';
import { eventPhase, eventStats } from '@/lib/selectors';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { downloadText, toCSV, fmtDate } from '@/lib/utils';
import { AnimatePresence } from 'framer-motion';
import { MotionItem } from '@/components/animated/MotionList';

type StatusFilter = 'all' | 'upcoming' | 'completed' | 'draft' | 'cancelled';

export default function EventsManage({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const { events, registrations, venues, togglePublish, deleteEvent } = useData();
  const { isMobile } = useDevice();
  const navigate = useNavigate();
  const [scope, setScope] = useState<'mine' | 'all'>(role === 'organizer' ? 'mine' : 'all');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sort, setSort] = useState('date-asc');
  const [layout, setLayout] = useState<'grid' | 'list'>(isMobile ? 'list' : 'grid');
  const base = `/${role}`;

  const rows = useMemo(() => {
    let list = events.filter((e) => (scope === 'mine' ? e.organizerId === me.id : e.status !== 'draft' || e.organizerId === me.id || role === 'admin'));
    if (q) list = list.filter((e) => `${e.title} ${e.description} ${e.organizerName}`.toLowerCase().includes(q.toLowerCase()));
    if (cat !== 'all') list = list.filter((e) => e.category === cat);
    if (status !== 'all') list = list.filter((e) => {
      const p = eventPhase(e);
      return status === 'upcoming' ? ['upcoming', 'today', 'live'].includes(p) : p === status;
    });
    const s = [...list];
    if (sort === 'date-asc') s.sort((a, b) => a.date.localeCompare(b.date));
    if (sort === 'date-desc') s.sort((a, b) => b.date.localeCompare(a.date));
    if (sort === 'title') s.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'regs') s.sort((a, b) => eventStats({ registrations }, b).total - eventStats({ registrations }, a).total);
    if (status === 'all' && sort === 'date-asc') {
      // upcoming first, then past (most recent first)
      const up = s.filter((e) => ['upcoming', 'today', 'live', 'draft'].includes(eventPhase(e)));
      const past = s.filter((e) => !up.includes(e)).reverse();
      return [...up, ...past];
    }
    return s;
  }, [events, registrations, scope, q, cat, status, sort, me.id, role]);
  const { slice, page, pages, setPage, total } = usePaged(rows, 12);

  const remove = async (e: CampusEvent) => {
    if (!(await confirm({ title: `Delete “${e.title}”?`, message: 'Registrations, expenses, tasks and evaluations for this event will also be removed. Registered participants will be notified.', confirmLabel: 'Delete event', tone: 'danger' }))) return;
    deleteEvent(e.id, me.id);
    toast.success('Event deleted');
  };

  const actions = (e: CampusEvent) => {
    const own = e.organizerId === me.id;
    if (!own) {
      return <ButtonLink to={`${base}/events/${e.id}`} variant="ghost" size="sm" icon={<Eye className="h-4 w-4" />}>View details</ButtonLink>;
    }
    return (
      <Menu label={`Actions for ${e.title}`} trigger={({ toggle, ref }) => <Button ref={ref} variant="ghost" size="icon-sm" onClick={toggle} aria-label={`Actions for ${e.title}`}><MoreHorizontal className="h-4 w-4" /></Button>}
        items={[
          { label: 'Manage event', icon: Eye, onSelect: () => navigate(`${base}/events/${e.id}`) },
          { label: 'Edit', icon: Pencil, onSelect: () => navigate(`${base}/events/${e.id}/edit`) },
          { label: e.status === 'published' ? 'Unpublish' : 'Publish', icon: e.status === 'published' ? EyeOff : Eye, onSelect: () => { togglePublish(e.id, me.id); toast.success(e.status === 'published' ? 'Event unpublished' : 'Event published', e.title); }, disabled: e.status === 'cancelled' },
          { label: 'Delete', icon: Trash2, danger: true, onSelect: () => remove(e) },
        ]} />
    );
  };

  return (
    <div>
      <PageHeader
        eyebrow={role === 'admin' ? 'Event management' : 'Organizer workspace'}
        title={role === 'admin' ? 'All events' : 'My events'}
        description={role === 'admin' ? 'Every event across the platform. You can edit, publish or delete the ones you created.' : 'Plan, publish and manage your events. Switch to “All events” to see what else is happening.'}
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => downloadText('eventopia-events.csv', toCSV(rows.map((e) => { const s = eventStats({ registrations }, e); return { title: e.title, category: e.category, date: e.date, time: `${e.startTime}-${e.endTime}`, venue: venues.find((v) => v.id === e.venueId)?.name, organizer: e.organizerName, status: eventPhase(e), registrations: s.total, approved: s.approved, attended: s.attended, capacity: e.maxParticipants }; })))}>Export</Button>
          <ButtonLink to={`${base}/events/new`} icon={<Plus className="h-4 w-4" />}>Create event</ButtonLink>
        </>}
      />

      <div className="mb-5 space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Tabs value={scope} onChange={setScope} items={role === 'organizer' ? [{ value: 'mine', label: 'My events', count: events.filter((e) => e.organizerId === me.id).length }, { value: 'all', label: 'All events' }] : [{ value: 'all', label: 'All events', count: events.length }, { value: 'mine', label: 'Created by me', count: events.filter((e) => e.organizerId === me.id).length }]} layoutId="ev-scope" />
          <SearchInput value={q} onChange={setQ} placeholder="Search events…" className="md:ml-auto md:w-72" />
        </div>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <FilterChips label="Status" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'upcoming', label: 'Upcoming' }, { value: 'completed', label: 'Completed' }, { value: 'draft', label: 'Drafts' }, { value: 'cancelled', label: 'Cancelled' }]} />
          <div className="flex min-w-0 gap-2 xl:ml-auto">
            <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category" className="min-w-0 sm:w-[11.5rem]"><option value="all">All categories</option>{EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{catShort(c)}</option>)}</Select>
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort" className="min-w-0 sm:min-w-[9rem]"><option value="date-asc">Upcoming first</option><option value="date-desc">Newest date</option><option value="title">Title A–Z</option><option value="regs">Most registrations</option></Select>
            <div className="hidden rounded-xl border border-line bg-surface p-1 sm:flex" role="group" aria-label="Layout">
              <button onClick={() => setLayout('grid')} aria-pressed={layout === 'grid'} className={`flex h-9 w-9 items-center justify-center rounded-lg ${layout === 'grid' ? 'bg-brand text-brand-ink' : 'text-muted'}`} aria-label="Grid view"><LayoutGrid className="h-4 w-4" /></button>
              <button onClick={() => setLayout('list')} aria-pressed={layout === 'list'} className={`flex h-9 w-9 items-center justify-center rounded-lg ${layout === 'list' ? 'bg-brand text-brand-ink' : 'text-muted'}`} aria-label="List view"><List className="h-4 w-4" /></button>
            </div>
          </div>
        </div>
      </div>

      {!rows.length ? (
        <div className="card"><EmptyState icon={CalendarX2} title="No events found" message={scope === 'mine' ? 'You haven’t created an event matching these filters yet.' : 'Try clearing your filters.'} action={<ButtonLink to={`${base}/events/new`} icon={<Plus className="h-4 w-4" />}>Create an event</ButtonLink>} /></div>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted" aria-live="polite">{total} event{total === 1 ? '' : 's'}</p>
          <div key={layout + page + String(isMobile)} className={(layout === 'grid' && !isMobile ? 'relative grid gap-4 sm:grid-cols-2 xl:grid-cols-3 3xl:grid-cols-4' : 'relative grid gap-3 xl:grid-cols-2')}>
            <AnimatePresence mode="popLayout" initial={true}>
            {slice.map((e, i) => (
              <MotionItem key={e.id} index={i} className="grid"><EventCard event={e} to={`${base}/events/${e.id}`} layout={layout === 'grid' && !isMobile ? 'grid' : 'list'} actions={actions(e)}
                badge={e.organizerId === me.id && scope === 'all' ? <Badge tone="lime">Yours</Badge> : e.status === 'draft' ? <Badge>Draft</Badge> : undefined} /></MotionItem>
            ))}
            </AnimatePresence>
          </div>
          {pages > 1 && <Pagination page={page} pages={pages} total={total} pageSize={12} onChange={setPage} />}
          <p className="mt-6 text-center text-xs text-muted">Last refreshed {fmtDate(new Date().toISOString(), 'MMM d, h:mm a')}</p>
        </>
      )}
    </div>
  );
}
