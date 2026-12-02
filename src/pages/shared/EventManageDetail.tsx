import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, Clock, Eye, EyeOff, MapPin, Pencil, ScanLine, Trash2, Users, UserPlus, Wallet, ListTodo, MessageSquareHeart, Award, Mail, CheckCircle2, CalendarX2, Download, Megaphone } from 'lucide-react';
import type { Role, Registration } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { Tabs, Card, CardHeader, KeyValue, EmptyState, FilterChips } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { StatusBadge, Badge } from '@/components/ui/Badge';
import { EventPoster } from '@/components/event/EventPoster';
import { ProgressTrail } from '@/components/event/ProgressTrail';
import { RegistrationTable } from '@/components/event/RegistrationTable';
import { ManualRegisterModal } from '@/components/event/ManualRegisterModal';
import { TicketModal } from '@/components/event/TicketModal';
import { CateringCard } from '@/components/event/CateringCard';
import { dietarySummary } from '@/lib/dietary';
import { isConfirmed } from '@/store/workflow';
import { Modal } from '@/components/ui/Modal';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { budgetSummary, eventPhase, eventStats } from '@/lib/selectors';
import { catMeta } from '@/lib/category';
import { daysUntil, fmtDate, money, timeRange, downloadText, toCSV } from '@/lib/utils';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { TabPanel } from '@/components/animated/TabPanel';
import { useSeo } from '@/hooks/useSeo';

export default function EventManageDetail({ role }: { role: Role }) {
  const { id } = useParams();
  const me = useCurrentUser()!;
  const navigate = useNavigate();
  const data = useData();
  const { events, registrations, venues, tasks, expenses, evaluationForms, users, togglePublish, deleteEvent } = data;
  const event = events.find((e) => e.id === id);
  useSeo(event ? { title: `${event.title} · Manage` } : { title: 'Event not found' });
  const [tab, setTab] = useState<'overview' | 'participants'>('overview');
  const [regFilter, setRegFilter] = useState<'all' | Registration['status']>('all');
  const [manual, setManual] = useState(false);
  const [ticket, setTicket] = useState<Registration | null>(null);
  const [announce, setAnnounce] = useState(false);
  const base = `/${role}`;

  const regs = useMemo(() => registrations.filter((r) => r.eventId === id), [registrations, id]);
  if (!event) return <div className="card"><EmptyState icon={CalendarX2} title="Event not found" message="It may have been deleted." action={<ButtonLink to={`${base}/events`}>Back to events</ButtonLink>} /></div>;

  const own = event.organizerId === me.id;
  const venue = venues.find((v) => v.id === event.venueId);
  const st = eventStats({ registrations }, event);
  const bs = budgetSummary({ expenses }, event);
  const evTasks = tasks.filter((t) => t.eventId === event.id);
  const done = evTasks.filter((t) => t.status === 'completed').length;
  const phase = eventPhase(event);
  const form = evaluationForms.find((f) => f.eventId === event.id);
  const d = daysUntil(event.date);
  const meta = catMeta(event.category);
  const filtered = regFilter === 'all' ? regs : regs.filter((r) => r.status === regFilter);

  const remove = async () => {
    if (!(await confirm({ title: `Delete “${event.title}”?`, message: 'This also removes its registrations, expenses and tasks. Participants are notified.', confirmLabel: 'Delete event', tone: 'danger' }))) return;
    deleteEvent(event.id, me.id);
    toast.success('Event deleted');
    navigate(`${base}/events`);
  };

  return (
    <div>
      <Link to={`${base}/events`} className="mb-3 inline-flex min-h-[40px] items-center gap-1 text-sm font-medium text-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />All events</Link>

      {/* editorial header */}
      <section className="card-flat mb-6 grid overflow-hidden md:grid-cols-[16rem_minmax(0,1fr)] lg:grid-cols-[19rem_minmax(0,1fr)]">
        <EventPoster event={event} className="aspect-[16/10] md:aspect-auto md:min-h-[18rem]" />
        <div className="flex min-w-0 flex-col p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted"><meta.icon className="h-3.5 w-3.5" />{meta.short}</span>
            <StatusBadge status={phase} />
            {event.status === 'published' && <Badge tone="brand">Published</Badge>}
            {own ? <Badge tone="lime">You organize this</Badge> : <Badge>Organized by {event.organizerName}</Badge>}
          </div>
          <h1 className="mt-3 font-display text-[1.8rem] font-semibold leading-tight sm:text-[2.3rem]">{event.title}</h1>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{fmtDate(event.date, 'EEEE, MMMM d, yyyy')}</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />{timeRange(event.startTime, event.endTime)}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{venue?.name}</span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Registered', `${st.taken}/${event.maxParticipants}`], ['Pending', st.pending], ['Checked in', st.attended], [d > 0 ? 'Days to go' : 'Status', d > 0 ? d : d === 0 ? 'Today' : 'Done']].map(([k, v]) => (
              <div key={k as string} className="rounded-xl border border-line/70 bg-surface2/50 px-3 py-2"><p className="text-[0.68rem] font-semibold uppercase tracking-wider text-muted">{k}</p><p className="font-display text-xl font-semibold tabular">{v}</p></div>
            ))}
          </div>
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            {own ? (
              <>
                <ButtonLink to={`${base}/events/${event.id}/edit`} icon={<Pencil className="h-4 w-4" />}>Edit</ButtonLink>
                <Button variant="secondary" icon={event.status === 'published' ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} disabled={event.status === 'cancelled'} onClick={() => { togglePublish(event.id, me.id); toast.success(event.status === 'published' ? 'Unpublished' : 'Published'); }}>{event.status === 'published' ? 'Unpublish' : 'Publish'}</Button>
                {role === 'organizer' && <ButtonLink to={`/organizer/scanner?event=${event.id}`} variant="lime" icon={<ScanLine className="h-4 w-4" />}>Open scanner</ButtonLink>}
                <Button variant="ghost" icon={<Megaphone className="h-4 w-4" />} onClick={() => setAnnounce(true)}>Announce</Button>
                <Button variant="ghost" className="text-danger" icon={<Trash2 className="h-4 w-4" />} onClick={remove}>Delete</Button>
              </>
            ) : (
              <Button variant="secondary" icon={<Mail className="h-4 w-4" />} onClick={() => { data.notify(event.organizerId, 'announcement', `Message from ${me.name}`, `Regarding “${event.title}”.`); toast.success('Organizer notified', 'In-app message sent'); }}>Contact organizer</Button>
            )}
          </div>
        </div>
      </section>

      <Tabs value={tab} onChange={setTab} items={[{ value: 'overview', label: 'Overview' }, { value: 'participants', label: 'Participants', count: regs.length }]} layoutId="evd-tab" className="mb-5" />

      <TabPanel tabKey={tab}>
      {tab === 'overview' ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-5">
            <Card className="p-5 sm:p-6">
              <p className="eyebrow mb-2">About this event</p>
              <p className="whitespace-pre-line text-[0.95rem] leading-relaxed text-ink/85">{event.description}</p>
              {event.requirements.length > 0 && (<><p className="eyebrow mb-2 mt-6">Requirements</p><ul className="space-y-1.5">{event.requirements.map((r) => <li key={r} className="flex items-start gap-2 text-sm"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />{r}</li>)}</ul></>)}
            </Card>
            <Card>
              <CardHeader title="Event readiness" subtitle="Progress Trails across preparation areas" />
              <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
                <ProgressTrail label="Registration filled" value={st.taken} max={event.maxParticipants} detail={`${st.taken} / ${event.maxParticipants}`} />
                <ProgressTrail label="Tasks completed" value={done} max={Math.max(1, evTasks.length)} detail={evTasks.length ? `${done} / ${evTasks.length}` : 'No tasks'} tone="sage" />
                <ProgressTrail label="Budget used" value={bs.spent} max={Math.max(1, bs.budget)} detail={`${money(bs.spent)} of ${money(bs.budget)}`} tone={bs.utilization > 1 ? 'danger' : bs.utilization > 0.85 ? 'warning' : 'champagne'} />
                <ProgressTrail label="Attendance (of approved)" value={st.attended} max={Math.max(1, st.approved)} detail={`${st.attended} / ${st.approved}`} tone="lime" />
              </div>
              {own && role === 'organizer' && (
                <div className="grid grid-cols-2 gap-2 border-t border-line/70 p-4 sm:grid-cols-4">
                  {[[Wallet, 'Budget', `/organizer/budget?event=${event.id}`], [ListTodo, 'Tasks', `/organizer/tasks?event=${event.id}`], [MessageSquareHeart, form ? 'Evaluation' : 'Add evaluation', `/organizer/evaluations?event=${event.id}`], [Award, 'Certificates', `/organizer/certificates?event=${event.id}`]].map(([I, l, to]) => {
                    const Icon = I as typeof Wallet;
                    return <Link key={l as string} to={to as string} className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold hover:bg-surface2"><Icon className="h-4 w-4 text-gold" />{l as string}</Link>;
                  })}
                </div>
              )}
            </Card>
          </div>
          <aside className="space-y-5">
            <Card className="p-5">
              <p className="eyebrow mb-1">Details</p>
              <KeyValue items={[
                ['Organizer', event.organizerName], ['Contact', <a key="c" href={`mailto:${event.organizerContact}`} className="text-gold-ink hover:underline">{event.organizerContact}</a>],
                ['Capacity', event.maxParticipants], phase === 'completed' ? ['Attended', `${st.attended} of ${st.approved}`] : ['Slots left', st.slotsLeft], ['Registration deadline', fmtDate(event.registrationDeadline)],
                ['Applications', 'Reviewed by you'], ['Budget', money(event.budget)],
              ]} />
            </Card>
            <CateringCard regs={regs.filter(isConfirmed)} users={users} />
            <Card className="p-5">
              <p className="eyebrow mb-2">Venue</p>
              <p className="font-semibold">{venue?.name}</p>
              <p className="text-sm text-muted">{venue?.building} · {venue?.location}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">{venue?.facilities.map((f) => <Badge key={f}>{f}</Badge>)}</div>
            </Card>
          </aside>
        </div>
      ) : (
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
            <FilterChips label="Registration status" value={regFilter} onChange={setRegFilter} options={[{ value: 'all', label: `All (${regs.length})` }, { value: 'pending', label: `Pending (${st.pending})` }, { value: 'approved', label: `Approved (${st.approved})` }, { value: 'rejected', label: `Rejected (${st.rejected})` }, { value: 'cancelled', label: `Cancelled (${st.cancelled})` }]} />
            <div className="flex gap-2 md:ml-auto">
              <Button variant="secondary" size="sm" icon={<Download className="h-4 w-4" />} onClick={() => downloadText(`participants-${event.id}.csv`, toCSV(regs.map((r) => { const u = users.find((x) => x.id === r.userId); return { name: u?.name, email: u?.email, studentId: u?.studentId, status: r.status, ticket: r.ticketCode, checkedIn: r.checkedInAt ?? '', foodPreferences: dietarySummary(r.dietary, { notes: false }), kitchenNote: r.dietary?.notes ?? '' }; })))}>CSV</Button>
              {own && <Button size="sm" icon={<UserPlus className="h-4 w-4" />} onClick={() => setManual(true)} disabled={st.slotsLeft === 0}>Add attendee</Button>}
            </div>
          </div>
          <RegistrationTable regs={filtered} canManage={own} onTicket={setTicket} />
          {!own && <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><Users className="h-3.5 w-3.5" />Read-only — only the event organizer can approve or check in participants.</p>}
        </Card>
      )}
      </TabPanel>

      <ManualRegisterModal event={event} open={manual} onClose={() => setManual(false)} />
      <TicketModal reg={ticket} onClose={() => setTicket(null)} />
      <AnnounceModal open={announce} onClose={() => setAnnounce(false)} eventId={event.id} />
    </div>
  );
}

function AnnounceModal({ open, onClose, eventId }: { open: boolean; onClose: () => void; eventId: string }) {
  const { registrations, events, notify, log } = useData();
  const me = useCurrentUser()!;
  const event = events.find((e) => e.id === eventId);
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState('');
  const recipients = registrations.filter((r) => r.eventId === eventId && (r.status === 'approved' || r.status === 'pending'));
  const send = () => {
    if (!title.trim() || !msg.trim()) return toast.error('Add a title and message');
    recipients.forEach((r) => notify(r.userId, 'announcement', title.trim(), msg.trim(), '/guest/access'));
    log(me.id, 'event', `sent an announcement for ${event?.title}`);
    toast.success(`Announcement sent to ${recipients.length} participant(s)`, 'Delivered as in-app notifications.');
    setTitle(''); setMsg(''); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Send announcement" description={`${recipients.length} registered participants will receive an in-app notification.`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={send} icon={<Megaphone className="h-4 w-4" />}>Send</Button></>}>
      <div className="space-y-4">
        <Field label="Title" htmlFor="an-title"><Input id="an-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Doors open 30 minutes early" /></Field>
        <Field label="Message" htmlFor="an-msg"><Textarea placeholder="Write a message to all registered guests…" id="an-msg" value={msg} onChange={(e) => setMsg(e.target.value)} rows={4} /></Field>
      </div>
    </Modal>
  );
}
