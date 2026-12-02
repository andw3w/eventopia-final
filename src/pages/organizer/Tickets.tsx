import { useMemo, useState } from 'react';
import { Ticket, Download, ScanLine, Eye } from 'lucide-react';
import type { Registration } from '@/types';
import { useData } from '@/store/data';
import { useMyEvents, useEventParam } from '@/hooks/useMyEvents';
import { PageHeader, EmptyState, Card, Avatar } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { SearchInput } from '@/components/ui/Field';
import { StatusBadge, Badge } from '@/components/ui/Badge';
import { QR, ticketPayload } from '@/components/ui/QR';
import { EventPicker } from '@/components/event/EventPicker';
import { TicketModal } from '@/components/event/TicketModal';
import { downloadTicketPDF } from '@/lib/pdf';
import { fmtDate, sleep, timeRange } from '@/lib/utils';
import { toast } from '@/store/toast';
import { useShowMore } from '@/hooks/useShowMore';
import { ShowMore } from '@/components/ui/ShowMore';
import { isConfirmed } from '@/store/workflow';

export default function Tickets() {
  const mine = useMyEvents();
  // Perf (round 9): narrow subscriptions (a bare useData() re-rendered this page on every store write).
  const registrations = useData((s) => s.registrations);
  const users = useData((s) => s.users);
  const venues = useData((s) => s.venues);
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const [eventId, setEventId] = useEventParam(mine[0]?.id, false, mine);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Registration | null>(null);
  const [busy, setBusy] = useState(false);
  const event = mine.find((e) => e.id === eventId);
  const venue = venues.find((v) => v.id === event?.venueId);
  const tickets = useMemo(() => registrations.filter((r) => r.eventId === eventId && isConfirmed(r)).filter((r) => { const u = userById.get(r.userId); const t = q.toLowerCase(); return !t || u?.name.toLowerCase().includes(t) || r.ticketCode.toLowerCase().includes(t); }), [registrations, eventId, userById, q]);
  // Perf (round 9, approved): each pass renders a QR code — draw 50 at a time.
  const page = useShowMore(tickets, `${eventId}|${q}`);

  const dlAll = async () => {
    if (!event) return;
    setBusy(true);
    for (const r of tickets.slice(0, 10)) {
      const u = users.find((x) => x.id === r.userId)!;
      await downloadTicketPDF({ participant: u.name, studentId: u.studentId, eventTitle: event.title, date: fmtDate(event.date, 'EEE, MMM d, yyyy'), time: timeRange(event.startTime, event.endTime), venue: venue?.name ?? '', code: r.ticketCode, payload: ticketPayload(r.id, r.ticketCode), status: r.status });
      await sleep(250);
    }
    setBusy(false);
    toast.success('Tickets downloaded', tickets.length > 10 ? 'First 10 tickets saved, to avoid flooding your downloads.' : `${tickets.length} ticket PDF(s) saved.`);
  };

  if (!mine.length || !event) return <div><PageHeader title="Digital passes" /><Card><EmptyState icon={Ticket} title="No events yet" action={<ButtonLink to="/organizer/events/new">Create event</ButtonLink>} /></Card></div>;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Participants" title="Digital passes" description="Confirmed guests receive a unique QR ticket after accepting their RSVP."
        actions={<><ButtonLink to={`/organizer/scanner?event=${event.id}`} variant="secondary" icon={<ScanLine className="h-4 w-4" />}>Scanner</ButtonLink><Button icon={<Download className="h-4 w-4" />} loading={busy} disabled={!tickets.length} onClick={dlAll}>Download PDFs</Button></>} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <EventPicker events={mine} value={eventId} onChange={setEventId} />
        <SearchInput value={q} onChange={setQ} placeholder="Search participant or code" className="sm:max-w-xs" />
        <p className="text-sm text-muted sm:ml-auto sm:self-center">{tickets.length} issued · {tickets.filter((t) => t.checkedInAt).length} used</p>
      </div>
      {tickets.length ? (
        <div>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {page.visible.map((r) => { const u = userById.get(r.userId); return (
            <article key={r.id} className="card-flat relative flex gap-4 overflow-hidden p-4">
              <div className="rounded-xl bg-white p-2 text-forest"><QR value={ticketPayload(r.id, r.ticketCode)} size={84} fg="#1F2526" bg="#ffffff" label={`QR ticket for ${u?.name}`} /></div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-2"><Avatar name={u?.name ?? '?'} src={u?.avatar} size={24} /><p className="truncate text-sm font-semibold">{u?.name}</p></div>
                <p className="mt-1 font-mono text-xs tracking-wider text-muted">{r.ticketCode}</p>
                <div className="mt-2 flex flex-wrap gap-1">{r.checkedInAt ? <Badge tone="success" dot>Checked in</Badge> : <StatusBadge status="approved" />}{r.manual && <Badge tone="champagne">Walk-in</Badge>}</div>
                <Button variant="ghost" size="sm" className="mt-auto self-start" icon={<Eye className="h-4 w-4" />} onClick={() => setOpen(r)}>View</Button>
              </div>
            </article>); })}
        </div>
        <ShowMore shown={page.visible.length} total={page.total} step={page.step} onMore={page.more} label="passes" className="mt-3 rounded-[18px] border" />
        </div>
      ) : <Card><EmptyState icon={Ticket} title="No confirmed passes yet" message="A guest’s QR pass appears here after they accept their RSVP." action={<ButtonLink to={`/organizer/invitations?event=${event.id}`}>Manage invitations</ButtonLink>} /></Card>}
      <TicketModal reg={open} onClose={() => setOpen(null)} />
    </div>
  );
}
