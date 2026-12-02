import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Building2, CalendarPlus, Check, ChevronLeft, ChevronRight, MapPin, Pencil, Plus, Trash2, Users, X, Wrench, Ban } from 'lucide-react';
import type { Reservation, Role, Venue } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, Tabs, EmptyState, KeyValue, FilterChips } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea, SearchInput } from '@/components/ui/Field';
import { Modal, Drawer } from '@/components/ui/Modal';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { addDaysYMD, cn, fmtDate, overlaps, money, timeRange, timeToMin, todayYMD } from '@/lib/utils';
import { useMyEvents } from '@/hooks/useMyEvents';
import { TabPanel } from '@/components/animated/TabPanel';
import { VenueForm } from '@/components/venue/VenueForm';

const conflictsOf = (r: Pick<Reservation, 'id' | 'venueId' | 'date' | 'startTime' | 'endTime' | 'eventId'>, all: Reservation[]) =>
  all.filter((o) => o.id !== r.id && o.venueId === r.venueId && o.date === r.date && (o.status === 'approved' || o.status === 'pending') && (!r.eventId || o.eventId !== r.eventId) && overlaps(o.startTime, o.endTime, r.startTime, r.endTime));

/** Theme v2: venue banners in champagne, taupe, slate and warm grey — no green. */
const VENUE_TONES: [string, string][] = [
  ['#9B816B', '#4A3F36'],
  ['#5E6667', '#1D2223'],
  ['#B49574', '#5C4A38'],
  ['#7E7A76', '#2E2D2C'],
  ['#6E7F95', '#2A3038'],
  ['#A8A098', '#4B4744'],
];
const venueTone = (hue: number) => VENUE_TONES[Math.round(Math.abs(hue) / 5) % VENUE_TONES.length];


function VenueArt({ v, className }: { v: Venue; className?: string }) {
  return (
    <div className={cn('relative overflow-hidden', className)} style={{ background: `linear-gradient(135deg, ${venueTone(v.hue)[0]}, ${venueTone(v.hue)[1]})` }} aria-hidden>
      <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'linear-gradient(#F2EDEB 1px, transparent 1px), linear-gradient(90deg, #F2EDEB 1px, transparent 1px)', backgroundSize: '18px 18px' }} />
      <svg viewBox="0 0 200 100" className="absolute bottom-0 left-0 h-3/4 w-full opacity-60" preserveAspectRatio="none"><path d="M0 100 L0 60 L30 60 L30 40 L60 40 L60 55 L95 55 L95 25 L130 25 L130 50 L160 50 L160 35 L200 35 L200 100 Z" fill="#F2EDEB" fillOpacity="0.18" /></svg>
      <Building2 className="absolute right-3 top-3 h-5 w-5 text-ivory/70" />
    </div>
  );
}

export default function Venues({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const { venues, reservations, users, setReservationStatus, deleteVenue } = useData();
  const isAdmin = role === 'admin';
  const [tab, setTab] = useState<'venues' | 'reservations' | 'availability'>('venues');
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [editing, setEditing] = useState<Venue | 'new' | null>(null);
  const [sp, setSp] = useSearchParams();
  const [viewing, setViewing] = useState<Venue | null>(null);
  // `?venue=<id>` (search results, links) opens that venue's details — once the venues have loaded.
  const venueParam = sp.get('venue');
  useEffect(() => {
    const v = venueParam && venues.find((x) => x.id === venueParam);
    if (!v) return;
    setTab('venues'); setViewing(v);
    const n = new URLSearchParams(sp); n.delete('venue'); setSp(n, { replace: true });
  }, [venueParam, venues, sp, setSp]);
  const [requesting, setRequesting] = useState<{ venueId?: string; date?: string; attendees?: number; title?: string } | null>(() => (role === 'organizer' && sp.get('reserve') ? { venueId: sp.get('reserve')!, date: sp.get('date') ?? undefined, attendees: Number(sp.get('pax')) || undefined, title: sp.get('title') ?? undefined } : null));
  const [resFilter, setResFilter] = useState<'all' | Reservation['status'] | 'conflict'>('all');
  const [availVenue, setAvailVenue] = useState(venues[0]?.id ?? '');

  const list = useMemo(() => venues.filter((v) => (type === 'all' || v.type === type) && (!q || `${v.name} ${v.building} ${v.facilities.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [venues, q, type]);
  const resRows = useMemo(() => {
    const base = isAdmin ? reservations : reservations.filter((r) => r.requestedBy === me.id);
    return base.filter((r) => resFilter === 'all' ? true : resFilter === 'conflict' ? conflictsOf(r, reservations).length > 0 && r.status !== 'rejected' && r.status !== 'cancelled' : r.status === resFilter).sort((a, b) => b.date.localeCompare(a.date));
  }, [reservations, isAdmin, me.id, resFilter]);
  const pendingCount = (isAdmin ? reservations : reservations.filter((r) => r.requestedBy === me.id)).filter((r) => r.status === 'pending').length;

  const decide = (r: Reservation, s: Reservation['status']) => { setReservationStatus(r.id, s, me.id); toast.success(`Reservation ${s}`, r.title); };
  const removeVenue = async (v: Venue) => {
    if (!(await confirm({ title: `Delete ${v.name}?`, message: 'Its reservations will be removed. Events that use it keep their reference but show no venue.', confirmLabel: 'Delete venue', tone: 'danger' }))) return;
    deleteVenue(v.id, me.id); setViewing(null); toast.success('Venue deleted');
  };

  const resColumns: Column<Reservation>[] = [
    { key: 't', header: 'Reservation', sort: (r) => r.title, cell: (r) => { const c = conflictsOf(r, reservations); return <div className="min-w-0"><p className="line-clamp-1 font-semibold">{r.title}</p><p className="text-xs text-muted">{users.find((u) => u.id === r.requestedBy)?.name} · {r.attendees} pax</p>{c.length > 0 && r.status !== 'rejected' && r.status !== 'cancelled' && <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-warning"><AlertTriangle className="h-3 w-3" />Conflicts with {c.map((x) => x.title).join(', ')}</p>}</div>; } },
    { key: 'v', header: 'Venue', sort: (r) => venues.find((v) => v.id === r.venueId)?.name ?? '', cell: (r) => <span className="text-muted">{venues.find((v) => v.id === r.venueId)?.name}</span> },
    { key: 'd', header: 'When', sort: (r) => r.date + r.startTime, cell: (r) => <span className="whitespace-nowrap text-muted">{fmtDate(r.date, 'MMM d')} · {timeRange(r.startTime, r.endTime)}</span> },
    { key: 's', header: 'Status', sort: (r) => r.status, cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'x', header: <span className="sr-only">Actions</span>, className: 'text-right', cell: (r) => (
      <div className="flex justify-end gap-1.5">
        {isAdmin && r.status === 'pending' && <><Button size="sm" variant="soft" icon={<Check className="h-3.5 w-3.5" />} onClick={() => decide(r, 'approved')}>Approve</Button><Button size="icon-sm" variant="ghost" onClick={() => decide(r, 'rejected')} aria-label="Reject"><X className="h-4 w-4 text-danger" /></Button></>}
        {!isAdmin && r.status === 'pending' && <Button size="sm" variant="ghost" icon={<Ban className="h-3.5 w-3.5" />} onClick={() => decide(r, 'cancelled')}>Cancel</Button>}
      </div>
    ) },
  ];

  return (
    <div>
      <PageHeader eyebrow={isAdmin ? 'Facilities' : 'Venue reservations'} title={isAdmin ? 'Venue management' : 'Venues & reservations'}
        description={isAdmin ? 'Maintain venue records, review reservation requests and resolve conflicts.' : 'Find the right room, check availability and request reservations for your events.'}
        actions={<>
          <Button variant={isAdmin ? 'secondary' : 'primary'} icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setRequesting({})}>Request reservation</Button>
          <Button variant={isAdmin ? 'primary' : 'secondary'} icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>Add venue</Button>
        </>} />

      <Tabs value={tab} onChange={setTab} items={[{ value: 'venues', label: 'Venues', count: venues.length }, { value: 'reservations', label: isAdmin ? 'Reservations' : 'My reservations', count: pendingCount || undefined }, { value: 'availability', label: 'Availability' }]} layoutId="venue-tab" className="mb-5" />

      <TabPanel tabKey={tab}>
      {tab === 'venues' && (
        <>
          <div className="mb-4 flex flex-col gap-3 md:flex-row">
            <SearchInput value={q} onChange={setQ} placeholder="Search venues or facilities…" className="md:w-80" />
            <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Venue type" className="md:w-56"><option value="all">All types</option>{[...new Set(venues.map((v) => v.type))].map((t) => <option key={t}>{t}</option>)}</Select>
          </div>
          {!venues.length ? <div className="card"><EmptyState icon={Building2} title="No venues yet" message="Add the rooms and halls you host in. They become selectable when you create an event." action={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>Add venue</Button>} /></div>
          : !list.length ? <div className="card"><EmptyState icon={Building2} title="No venues match" /></div> : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((v) => {
                const upcoming = reservations.filter((r) => r.venueId === v.id && r.date >= todayYMD() && r.status === 'approved').length;
                return (
                  <article key={v.id} className="card-flat hover-lift group relative flex flex-col overflow-hidden">
                    <VenueArt v={v} className="h-28" />
                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge>{v.type}</Badge>
                        {v.partner && <Badge tone="champagne">Partner</Badge>}
                        {v.status === 'maintenance' && <StatusBadge status="maintenance" />}
                      </div>
                      <h3 className="mt-2 font-display text-lg font-semibold leading-snug"><button onClick={() => setViewing(v)} className="stretched-link text-left after:absolute after:inset-0 focus-visible:outline-none">{v.name}</button></h3>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5" />{v.building} · {v.location}</p>
                      <div className="mt-3 flex flex-wrap gap-1">{v.facilities.slice(0, 3).map((f) => <span key={f} className="rounded-md bg-surface2 px-2 py-0.5 text-[0.7rem] text-ink/75">{f}</span>)}{v.facilities.length > 3 && <span className="px-1 text-[0.7rem] text-muted">+{v.facilities.length - 3}</span>}</div>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-sm">
                        <span className="inline-flex items-center gap-1 font-semibold tabular"><Users className="h-4 w-4 text-muted" />{v.capacity.toLocaleString()}</span>
                        <span className="text-xs text-muted">{money(v.hourlyRate)}/hr · {upcoming} upcoming</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'reservations' && (
        <div className="card p-4 sm:p-5">
          <div className="mb-4"><FilterChips label="Reservation status" value={resFilter} onChange={setResFilter} options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'conflict', label: 'Conflicts' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'cancelled', label: 'Cancelled' }]} /></div>
          <DataTable rows={resRows} columns={resColumns} rowKey={(r) => r.id} rowVersion={(r) => r.status} caption="Reservations"
            empty={<EmptyState icon={CalendarPlus} title="No reservations" message="Requests you make will appear here." action={<Button onClick={() => setRequesting({})}>Request a venue</Button>} />}
            mobileCard={(r) => {
              const c = conflictsOf(r, reservations);
              return (
                <div className={cn('card-flat p-3', c.length > 0 && r.status === 'pending' && 'border-warning/40')}>
                  <div className="flex items-start justify-between gap-2"><p className="font-semibold leading-snug">{r.title}</p><StatusBadge status={r.status} /></div>
                  <p className="mt-1 text-xs text-muted">{venues.find((v) => v.id === r.venueId)?.name} · {fmtDate(r.date, 'EEE, MMM d')} · {timeRange(r.startTime, r.endTime)}</p>
                  {c.length > 0 && r.status !== 'rejected' && r.status !== 'cancelled' && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-warning"><AlertTriangle className="h-3 w-3" />Conflicts with {c[0].title}</p>}
                  <div className="mt-2 flex justify-end">{resColumns[4].cell(r)}</div>
                </div>
              );
            }} />
        </div>
      )}

      {tab === 'availability' && <Availability venueId={availVenue} onVenue={setAvailVenue} onRequest={(id) => setRequesting({ venueId: id })} />}
      </TabPanel>

      <Drawer open={!!viewing} onClose={() => setViewing(null)} title="Venue details"
        footer={viewing && <div className="flex gap-2">
          <Button className="flex-1" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => { setRequesting({ venueId: viewing.id }); setViewing(null); }} disabled={viewing.status === 'maintenance'}>Request</Button>
          {isAdmin && <><Button variant="secondary" size="icon" onClick={() => { setEditing(viewing); setViewing(null); }} aria-label="Edit venue"><Pencil className="h-4 w-4" /></Button><Button variant="secondary" size="icon" onClick={() => removeVenue(viewing)} aria-label="Delete venue"><Trash2 className="h-4 w-4 text-danger" /></Button></>}
        </div>}>
        {viewing && (
          <div className="space-y-5">
            <VenueArt v={viewing} className="h-36 rounded-2xl" />
            <div><h3 className="font-display text-2xl font-semibold">{viewing.name}</h3><p className="mt-1 text-sm text-muted">{viewing.description}</p></div>
            <KeyValue items={[['Type', viewing.type], ['Capacity', viewing.capacity.toLocaleString()], ['Building', viewing.building], ['Location', viewing.location], ['Rate', `${money(viewing.hourlyRate)} / hour`], ['Status', <StatusBadge key="s" status={viewing.status} />]]} />
            <div><p className="eyebrow mb-2">Facilities & equipment</p><div className="flex flex-wrap gap-1.5">{viewing.facilities.map((f) => <Badge key={f}>{f}</Badge>)}</div></div>
            <div>
              <p className="eyebrow mb-2">Next 14 days</p>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 14 }, (_, i) => addDaysYMD(todayYMD(), i)).map((d) => {
                  const n = reservations.filter((r) => r.venueId === viewing.id && r.date === d && (r.status === 'approved' || r.status === 'pending')).length;
                  return <div key={d} className={cn('rounded-lg border p-1 text-center', n ? 'border-sage bg-sage/25' : 'border-line')} title={`${fmtDate(d)}: ${n} booking(s)`}><p className="text-[0.6rem] uppercase text-muted">{fmtDate(d, 'EEEEE')}</p><p className="text-xs font-semibold">{fmtDate(d, 'd')}</p></div>;
                })}
              </div>
            </div>
            <div>
              <p className="eyebrow mb-2">Upcoming bookings</p>
              <ul className="space-y-2">
                {reservations.filter((r) => r.venueId === viewing.id && r.date >= todayYMD() && r.status !== 'rejected' && r.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-line p-2.5 text-sm"><span className="min-w-0"><span className="block truncate font-medium">{r.title}</span><span className="text-xs text-muted">{fmtDate(r.date, 'MMM d')} · {timeRange(r.startTime, r.endTime)}</span></span><StatusBadge status={r.status} /></li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Drawer>

      <VenueForm open={editing !== null} venue={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      <ReservationForm open={requesting !== null} initialVenue={requesting?.venueId} prefill={requesting ?? undefined} onClose={() => { setRequesting(null); if (sp.get('reserve')) { const n = new URLSearchParams(sp); n.delete('reserve'); setSp(n, { replace: true }); } }} />
    </div>
  );
}

function Availability({ venueId, onVenue, onRequest }: { venueId: string; onVenue: (id: string) => void; onRequest: (id: string) => void }) {
  const { venues, reservations } = useData();
  const [start, setStart] = useState(todayYMD());
  const days = Array.from({ length: 7 }, (_, i) => addDaysYMD(start, i));
  const H0 = 6, H1 = 22;
  const venue = venues.find((v) => v.id === venueId);
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line/70 p-4 md:flex-row md:items-center">
        <Select value={venueId} onChange={(e) => onVenue(e.target.value)} aria-label="Venue" className="md:w-72">{venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
        <div className="flex items-center gap-1 md:ml-auto">
          <Button variant="ghost" size="icon-sm" onClick={() => setStart(addDaysYMD(start, -7))} aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-[10rem] text-center text-sm font-semibold">{fmtDate(days[0], 'MMM d')} – {fmtDate(days[6], 'MMM d')}</span>
          <Button variant="ghost" size="icon-sm" onClick={() => setStart(addDaysYMD(start, 7))} aria-label="Next week"><ChevronRight className="h-4 w-4" /></Button>
          <Button size="sm" className="ml-2" onClick={() => onRequest(venueId)} disabled={venue?.status === 'maintenance'}>Request</Button>
        </div>
      </div>
      {venue?.status === 'maintenance' && <p className="flex items-center gap-2 bg-warning/10 px-4 py-2 text-sm text-warning"><Wrench className="h-4 w-4" />Under maintenance — not available for new reservations.</p>}
      <div className="divide-y divide-line/60">
        {days.map((d) => {
          const items = reservations.filter((r) => r.venueId === venueId && r.date === d && r.status !== 'rejected' && r.status !== 'cancelled');
          return (
            <div key={d} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-stretch gap-2 px-3 py-2 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <div className={cn('py-1 text-xs', d === todayYMD() && 'font-bold text-gold-ink')}><p className="uppercase tracking-wider">{fmtDate(d, 'EEE')}</p><p className="font-display text-lg font-semibold">{fmtDate(d, 'MMM d')}</p></div>
              <div className="relative h-14 rounded-lg bg-surface2/60" aria-label={`${items.length} bookings`}>
                {[9, 12, 15, 18].map((h) => <span key={h} className="absolute inset-y-0 border-l border-dashed border-line" style={{ left: `${((h - H0) / (H1 - H0)) * 100}%` }}><span className="absolute -top-0.5 left-1 text-[0.58rem] text-muted">{h % 12 || 12}{h < 12 ? 'a' : 'p'}</span></span>)}
                {items.map((r) => {
                  const l = ((timeToMin(r.startTime) / 60 - H0) / (H1 - H0)) * 100;
                  const w = ((timeToMin(r.endTime) - timeToMin(r.startTime)) / 60 / (H1 - H0)) * 100;
                  const conflict = conflictsOf(r, reservations).length > 0;
                  return (
                    <div key={r.id} title={`${r.title} · ${timeRange(r.startTime, r.endTime)} (${r.status})`}
                      className={cn('absolute top-3 flex h-9 items-center overflow-hidden rounded-md px-1.5 text-[0.65rem] font-semibold', r.status === 'approved' ? 'bg-brand text-brand-ink' : 'border border-dashed border-warning bg-warning/15 text-warning', conflict && 'ring-2 ring-danger/60')}
                      style={{ left: `${Math.max(0, l)}%`, width: `${Math.max(4, w)}%` }}>
                      <span className="truncate">{r.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-4 border-t border-line/70 px-4 py-3 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded bg-brand" />Approved</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded border border-dashed border-warning bg-warning/15" />Pending</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded ring-2 ring-danger/60" />Conflict</span>
      </div>
    </div>
  );
}

function ReservationForm({ open, initialVenue, prefill, onClose }: { open: boolean; initialVenue?: string; prefill?: { date?: string; attendees?: number; title?: string }; onClose: () => void }) {
  const me = useCurrentUser()!;
  const { venues, reservations, requestReservation } = useData();
  const myEvents = useMyEvents();
  const blank = { venueId: initialVenue ?? '', eventId: '', title: prefill?.title ?? '', date: prefill?.date ?? '', startTime: '09:00', endTime: '12:00', attendees: prefill?.attendees ?? 50, notes: '' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<Record<string, string>>({});
  const [openedFor, setOpenedFor] = useState<string | undefined | null>(null);
  if (open && openedFor !== (initialVenue ?? '')) { setOpenedFor(initialVenue ?? ''); setF({ ...blank, venueId: initialVenue ?? '' }); setErr({}); }
  const venue = venues.find((v) => v.id === f.venueId);
  const conflicts = f.venueId && f.date && f.endTime > f.startTime ? conflictsOf({ id: 'new', venueId: f.venueId, date: f.date, startTime: f.startTime, endTime: f.endTime, eventId: f.eventId || undefined }, reservations) : [];
  const close = () => { setOpenedFor(null); onClose(); };
  const submit = () => {
    const e: Record<string, string> = {};
    if (!f.venueId) e.venueId = 'Choose a venue.';
    if (f.title.trim().length < 3) e.title = 'Add a title.';
    if (!f.date) e.date = 'Choose a date.'; else if (f.date < todayYMD()) e.date = 'Date must be today or later.';
    if (f.endTime <= f.startTime) e.endTime = 'End must be after start.';
    if (!(f.attendees > 0)) e.attendees = 'Enter expected attendees.';
    setErr(e);
    if (Object.keys(e).length) return;
    const { conflicts: c } = requestReservation({ venueId: f.venueId, eventId: f.eventId || undefined, requestedBy: me.id, title: f.title.trim(), date: f.date, startTime: f.startTime, endTime: f.endTime, attendees: f.attendees, notes: f.notes }, me.id);
    if (c.length) toast.warning('Request submitted with conflicts', `Overlaps ${c.length} booking(s). An administrator will review it.`);
    else toast.success('Reservation requested', `${venue?.name} · ${fmtDate(f.date)}`);
    close();
  };
  return (
    <Modal open={open} onClose={close} title="Request a reservation" description="Requests are reviewed by the platform administrator." size="lg"
      footer={<><Button variant="secondary" onClick={close}>Cancel</Button><Button onClick={submit} icon={<CalendarPlus className="h-4 w-4" />}>Submit request</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Venue" htmlFor="rf-v" error={err.venueId} required className="sm:col-span-2">
          <Select id="rf-v" value={f.venueId} onChange={(e) => setF({ ...f, venueId: e.target.value })} invalid={!!err.venueId}><option value="">Select…</option>{venues.map((v) => <option key={v.id} value={v.id} disabled={v.status === 'maintenance'}>{v.name} · cap. {v.capacity}{v.status === 'maintenance' ? ' (maintenance)' : ''}</option>)}</Select>
        </Field>
        <Field label="Link to event (optional)" htmlFor="rf-e" className="sm:col-span-2">
          <Select id="rf-e" value={f.eventId} onChange={(e) => { const ev = myEvents.find((x) => x.id === e.target.value); setF(ev ? { ...f, eventId: ev.id, title: ev.title, date: ev.date, startTime: ev.startTime, endTime: ev.endTime, attendees: ev.maxParticipants } : { ...f, eventId: '' }); }}>
            <option value="">— None —</option>{myEvents.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </Select>
        </Field>
        <Field label="Purpose / title" htmlFor="rf-t" error={err.title} required className="sm:col-span-2"><Input placeholder="e.g. Speaker rehearsal" id="rf-t" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} invalid={!!err.title} /></Field>
        <Field label="Date" htmlFor="rf-d" error={err.date} required><Input id="rf-d" type="date" min={todayYMD()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} invalid={!!err.date} /></Field>
        <Field label="Expected attendees" htmlFor="rf-a" error={err.attendees ?? (venue && f.attendees > venue.capacity ? `Exceeds capacity (${venue.capacity}).` : undefined)}><Input placeholder="e.g. 40" id="rf-a" type="number" inputMode="numeric" value={f.attendees} onChange={(e) => setF({ ...f, attendees: Number(e.target.value) })} /></Field>
        <Field label="Start" htmlFor="rf-s"><Input id="rf-s" type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
        <Field label="End" htmlFor="rf-en" error={err.endTime}><Input id="rf-en" type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} invalid={!!err.endTime} /></Field>
        <Field label="Notes" htmlFor="rf-n" className="sm:col-span-2"><Textarea id="rf-n" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={2} placeholder="Setup needs, equipment, etc." /></Field>
      </div>
      <div aria-live="polite" className="mt-4">
        {conflicts.length > 0 ? (
          <div className="flex gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="font-semibold">Conflicts with {conflicts.length} existing booking(s)</p>{conflicts.map((c) => <p key={c.id} className="text-xs">{c.title} · {timeRange(c.startTime, c.endTime)} ({c.status})</p>)}</div></div>
        ) : f.venueId && f.date ? <p className="flex items-center gap-2 rounded-xl bg-success/10 p-3 text-sm font-medium text-success"><Check className="h-4 w-4" />No conflicts found for this slot.</p> : null}
      </div>
    </Modal>
  );
}
