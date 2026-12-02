import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Minus, Plus, Gauge as GaugeIcon } from 'lucide-react';
import { fmtTime, timeToMin, todayYMD, cn } from '@/lib/utils';
import { AreaChart } from '@/components/charts/StudioCharts';
import { UserCheck, Users, UserX, ScanLine, Download, Clock } from 'lucide-react';
import { useData } from '@/store/data';
import { useMyEvents, useEventParam } from '@/hooks/useMyEvents';
import { PageHeader, Card, CardHeader, EmptyState, Tabs } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EventPicker } from '@/components/event/EventPicker';
import { InsightTile } from '@/components/event/InsightTile';
import { ProgressRing } from '@/components/event/ProgressTrail';
import { RegistrationTable } from '@/components/event/RegistrationTable';
import { eventStats } from '@/lib/selectors';
import { downloadText, pct, toCSV } from '@/lib/utils';
import { toast } from '@/store/toast';
import { Stagger } from '@/components/animated/Stagger';

export default function Attendance() {
  const mine = useMyEvents().filter((e) => e.status !== 'draft');
  const { registrations, users, sessions, venues, adjustSessionCount } = useData();
  const [eventId, setEventId] = useEventParam(mine[0]?.id, false, mine);
  const [view, setView] = useState<'present' | 'absent' | 'all'>('all');
  const event = mine.find((e) => e.id === eventId);
  const approved = useMemo(() => registrations.filter((r) => r.eventId === eventId && r.status === 'approved'), [registrations, eventId]);
  const present = approved.filter((r) => r.checkedInAt);
  const rows = view === 'present' ? present : view === 'absent' ? approved.filter((r) => !r.checkedInAt) : approved;
  const curve = useMemo(() => {
    const times = present.map((r) => new Date(r.checkedInAt!)).sort((a, b) => +a - +b);
    if (!times.length) return [];
    const buckets = new Map<string, number>();
    times.forEach((t) => { const k = `${String(t.getHours()).padStart(2, '0')}:${t.getMinutes() < 30 ? '00' : '30'}`; buckets.set(k, (buckets.get(k) ?? 0) + 1); });
    let acc = 0;
    return [...buckets.entries()].sort().map(([time, n]) => ({ time, 'Checked in': (acc += n) }));
  }, [present]);
  const perEvent = useMemo(() => mine.filter((e) => e.status === 'published' && e.date >= todayYMD()).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)).slice(0, 6).map((e) => { const st = eventStats({ registrations }, e); return { e, approved: st.approved, attended: st.attended }; }), [mine, registrations]);
  const evSessions = useMemo(() => sessions.filter((x) => x.eventId === eventId).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)), [sessions, eventId]);
  const nowMs = Date.now();
  const last15 = present.filter((r) => nowMs - +new Date(r.checkedInAt!) <= 15 * 60000).length;
  const methods = ['camera', 'list', 'code', 'manual'].map((m) => ({ m, n: present.filter((r) => (r.checkInMethod ?? 'manual') === m).length }));

  if (!event) return <div><PageHeader title="Attendance" /><Card><EmptyState icon={UserCheck} title="No published events" action={<ButtonLink to="/organizer/events">My events</ButtonLink>} /></Card></div>;
  const s = eventStats({ registrations }, event);

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Participants" title="Attendance" description="Live check-in tracking. Mark attendance manually here or use the QR scanner."
        actions={<><Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => { downloadText(`attendance-${event.id}.csv`, toCSV(approved.map((r) => { const u = users.find((x) => x.id === r.userId); return { name: u?.name, email: u?.email, company: u?.department, ticket: r.ticketCode, present: r.checkedInAt ? 'yes' : 'no', checkedInAt: r.checkedInAt ?? '', method: r.checkInMethod ?? '' }; }))); toast.success('Attendance exported'); }}>Export</Button><ButtonLink to={`/organizer/scanner?event=${event.id}`} icon={<ScanLine className="h-4 w-4" />}>Open scanner</ButtonLink></>} />
      <EventPicker events={mine} value={eventId} onChange={setEventId} />
      <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <InsightTile accent label="Present" value={present.length} icon={UserCheck} context={`of ${approved.length} approved`} />
        <InsightTile label="Not yet / absent" value={approved.length - present.length} icon={UserX} />
        <InsightTile label="Registered" value={s.total} icon={Users} context={`${s.pending} pending`} />
        <InsightTile label="Last check-in" value={present.length ? new Date(Math.max(...present.map((r) => +new Date(r.checkedInAt!)))).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '—'} icon={Clock} />
      </Stagger>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center justify-center gap-3 p-6">
          <ProgressRing value={s.attendanceRate} size={132} stroke={12} label="attendance" />
          <p className="text-sm text-muted">{pct(s.attendanceRate * 100)} of approved participants</p>
          <ul className="grid w-full grid-cols-2 gap-2 text-xs">{methods.map((x) => <li key={x.m} className="flex justify-between rounded-lg bg-surface2 px-3 py-2 capitalize"><span className="text-muted">{x.m}</span><span className="font-semibold tabular">{x.n}</span></li>)}</ul>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Arrival curve" subtitle="Cumulative check-ins by half hour" />
          {curve.length ? (
            <div className="px-4 pb-4 pt-2">
              <AreaChart height={256} labels={curve.map((p) => p.time)} series={[{ name: 'Checked in', data: curve.map((p) => p['Checked in']), color: 'rgb(var(--c-forest))', fill: true }]} />
            </div>
          ) : <EmptyState icon={Clock} title="No check-ins yet" message="Arrivals will plot here as tickets are scanned." />}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={Users} title="Headcount by event" subtitle="Checked in vs approved · today & upcoming" />
          <ul className="space-y-3 px-5 pb-5" data-testid="headcount-events">
            {perEvent.map(({ e, approved: a, attended: n }) => (
              <li key={e.id}>
                <button onClick={() => setEventId(e.id)} className={cn('block w-full rounded-xl px-2 py-1.5 text-left hover:bg-surface2/70', e.id === eventId && 'bg-champagne/10')}>
                  <span className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium">{e.title}</span><span className="shrink-0 font-mono text-xs"><span className="font-semibold">{n}</span><span className="text-muted">/{a}</span></span></span>
                  <span className="mt-1.5 block h-2.5 overflow-hidden rounded-full bg-sage/20"><motion.span className="block h-full rounded-full bg-forest dark:bg-champagne" initial={{ width: 0 }} animate={{ width: `${a ? (n / a) * 100 : 0}%` }} transition={{ duration: 0.7, ease: [0.2, 0, 0, 1] }} /></span>
                </button>
              </li>
            ))}
            {!perEvent.length && <li className="text-sm text-muted">No upcoming events.</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader icon={GaugeIcon} title="Session headcount" subtitle={`${evSessions.length} sessions · arrival rate ${last15} in the last 15 min`} />
          <ul className="max-h-[22rem] space-y-3 overflow-y-auto px-5 pb-5" data-testid="headcount-sessions">
            {evSessions.map((x) => { const live = x.date === todayYMD() && timeToMin(x.startTime) <= new Date().getHours() * 60 + new Date().getMinutes() && new Date().getHours() * 60 + new Date().getMinutes() < timeToMin(x.endTime); const f = x.capacity ? x.attended / x.capacity : 0; return (
              <li key={x.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-2 text-sm"><span className="truncate font-medium">{live && <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-champagne align-middle" />}{x.title}</span><span className="shrink-0 font-mono text-xs"><span className="font-semibold">{x.attended}</span><span className="text-muted">/{x.capacity}</span></span></p>
                  <p className="text-[0.7rem] text-muted">{fmtTime(x.startTime)} · {venues.find((v) => v.id === x.venueId)?.name} · {x.track}</p>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-sage/20"><motion.span className={cn('block h-full rounded-full', f >= 0.95 ? 'bg-danger' : f >= 0.85 ? 'bg-champagne' : 'bg-sage')} animate={{ width: `${Math.min(100, f * 100)}%` }} transition={{ duration: 0.5 }} /></span>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button onClick={() => adjustSessionCount(x.id, -1)} disabled={x.attended <= 0} className="flex h-9 w-9 items-center justify-center rounded-lg border border-sage/50 hover:border-champagne disabled:opacity-40" aria-label={`Check one out of ${x.title}`}><Minus className="h-4 w-4" /></button>
                  <button onClick={() => adjustSessionCount(x.id, 1)} disabled={x.attended >= x.capacity} className="flex h-9 w-9 items-center justify-center rounded-lg border border-sage/50 hover:border-champagne disabled:opacity-40" aria-label={`Check one into ${x.title}`}><Plus className="h-4 w-4" /></button>
                </div>
              </li>); })}
            {!evSessions.length && <li className="text-sm text-muted">This event has a single session — use the guest list below.</li>}
          </ul>
        </Card>
      </div>
      <Tabs value={view} onChange={setView} layoutId="att-view" items={[{ value: 'all', label: 'All approved', count: approved.length }, { value: 'present', label: 'Present', count: present.length }, { value: 'absent', label: 'Not checked in', count: approved.length - present.length }]} />
      <RegistrationTable regs={rows} canManage />
    </div>
  );
}
