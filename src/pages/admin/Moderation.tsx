import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, EyeOff, Flag, LifeBuoy, MessageSquare, RotateCcw, Send, XCircle } from 'lucide-react';
import type { ContentReport, SupportTicket } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState, Tabs } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Field';
import { cn, relTime } from '@/lib/utils';
import { Chips, Pill, ReadOnlyNote, can } from './kit';

const REASON: Record<ContentReport['reason'], string> = { misleading: 'Misleading', inappropriate: 'Inappropriate', spam: 'Spam', safety: 'Safety concern', other: 'Other' };

/** Support & moderation: public event reports (with unpublish) and support tickets (reply / close). */
export default function Moderation() {
  const me = useCurrentUser()!;
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') === 'support' ? 'support' : 'reports';
  const s = useData();
  const openR = s.reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length;
  const openT = s.tickets.filter((t) => t.status !== 'closed').length;
  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader eyebrow="Platform" title="Support & moderation" description="Reports come from the “Report this event” link on public pages. Tickets come from organizers and guests who contact support." />
      <ReadOnlyNote me={me} need="moderate" />
      <Tabs value={tab} onChange={(v) => setSp(v === 'support' ? { tab: 'support' } : {})} label="Moderation sections" layoutId="mod-tabs"
        items={[{ value: 'reports', label: 'Event reports', count: openR }, { value: 'support', label: 'Support tickets', count: openT }]} />
      <div className="mt-5">{tab === 'reports' ? <Reports /> : <Support />}</div>
    </div>
  );
}

function Reports() {
  const me = useCurrentUser()!;
  const s = useData();
  const { handleReport, adminSetEventStatus } = useData();
  const [f, setF] = useState<'open' | 'resolved' | 'all'>('open');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const editable = can(me, 'moderate');
  const list = s.reports.filter((r) => f === 'all' || (f === 'open' ? r.status === 'open' || r.status === 'reviewing' : r.status === 'resolved' || r.status === 'dismissed'));

  const resolve = async (r: ContentReport, status: ContentReport['status'], unpublish = false) => {
    const e = s.events.find((x) => x.id === r.eventId);
    const note = notes[r.id]?.trim();
    if (unpublish) {
      if (!(await confirm({ title: `Unpublish “${e?.title}”?`, message: 'The event disappears from public listings and the organizer is notified with your note.', confirmLabel: 'Unpublish & resolve', tone: 'danger' }))) return;
      if (e) adminSetEventStatus(e.id, 'draft', note || `Unpublished after a ${REASON[r.reason].toLowerCase()} report.`, me.id);
    }
    if (status === 'dismissed' && !(await confirm({ title: 'Dismiss this report?', message: 'It will be closed without action.', confirmLabel: 'Dismiss' }))) return;
    handleReport(r.id, status, note || undefined, me.id);
    toast.success(status === 'reviewing' ? 'Marked as reviewing' : status === 'resolved' ? 'Report resolved' : status === 'open' ? 'Report reopened' : 'Report dismissed');
  };

  return (
    <>
      <Chips label="Filter reports" value={f} onChange={setF} items={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Closed' }, { value: 'all', label: 'All' }]} />
      <ul className="mt-4 space-y-3">
        {list.length === 0 && <li><EmptyState icon={Flag} title="No reports" message={f === 'open' ? 'Nothing to moderate right now.' : 'No reports in this view.'} className="rounded-[22px] border border-ink/10 bg-surface/80" /></li>}
        {list.map((r) => {
          const e = s.events.find((x) => x.id === r.eventId);
          const closed = r.status === 'resolved' || r.status === 'dismissed';
          return (
            <li key={r.id} className="rounded-[22px] border border-ink/10 bg-surface/80 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2"><Pill tone={r.reason === 'safety' ? 'danger' : 'warning'}>{REASON[r.reason]}</Pill><Pill tone={r.status === 'open' ? 'champagne' : r.status === 'reviewing' ? 'sage' : r.status === 'resolved' ? 'success' : 'muted'}>{r.status}</Pill><span className="text-xs text-muted">{relTime(r.createdAt)}{r.reporterEmail ? ` · from ${r.reporterEmail}` : ' · anonymous'}</span></p>
                  <h3 className="mt-2 font-bold text-ink">{e ? <Link to={`/events/${e.slug}`} className="hover:text-champagne">{e.title}</Link> : 'Deleted event'} <span className="font-normal text-muted">· by {e?.organizerName}</span></h3>
                  <p className="mt-1 text-sm text-ink/85">“{r.details}”</p>
                  {r.resolution && <p className="mt-2 text-sm text-muted"><strong className="text-ink">Resolution:</strong> {r.resolution}{r.handledAt ? ` · ${relTime(r.handledAt)}` : ''}</p>}
                </div>
                {e && <Pill tone={e.status === 'published' ? 'success' : 'muted'}>{e.status === 'published' ? 'Live' : 'Unpublished'}</Pill>}
              </div>
              {editable && (
                <div className="mt-4 border-t border-ink/10 pt-4">
                  {!closed && <><label htmlFor={`note-${r.id}`} className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Resolution note</label>
                    <Textarea id={`note-${r.id}`} rows={2} className="mt-1" value={notes[r.id] ?? ''} onChange={(ev) => setNotes((n) => ({ ...n, [r.id]: ev.target.value }))} placeholder="What did you decide, and why?" /></>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {closed ? <Button size="sm" variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => resolve(r, 'open')}>Reopen</Button> : <>
                      {r.status === 'open' && <Button size="sm" variant="secondary" onClick={() => resolve(r, 'reviewing')}>Start review</Button>}
                      {e?.status === 'published' && <Button size="sm" variant="danger" icon={<EyeOff className="h-4 w-4" />} onClick={() => resolve(r, 'resolved', true)}>Unpublish event</Button>}
                      <Button size="sm" variant="lime" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => resolve(r, 'resolved')}>Resolve</Button>
                      <Button size="sm" variant="ghost" icon={<XCircle className="h-4 w-4" />} onClick={() => resolve(r, 'dismissed')}>Dismiss</Button>
                    </>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Support() {
  const me = useCurrentUser()!;
  const s = useData();
  const { replyTicket, setTicketStatus } = useData();
  const [f, setF] = useState<'active' | 'closed'>('active');
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const editable = can(me, 'moderate');
  const list = s.tickets.filter((t) => (f === 'active' ? t.status !== 'closed' : t.status === 'closed')).sort((a, b) => (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0) || b.createdAt.localeCompare(a.createdAt));
  const send = (t: SupportTicket) => {
    if (draft.trim().length < 2) return toast.error('Write a reply first');
    replyTicket(t.id, draft, me.id); setDraft('');
    toast.success('Reply recorded', `In a real deployment this would be emailed to ${t.email}.`);
  };
  const close = async (t: SupportTicket) => {
    if (t.status === 'closed') { setTicketStatus(t.id, 'open', me.id); return toast.success('Ticket reopened'); }
    if (!(await confirm({ title: 'Close this ticket?', message: 'You can reopen it later.', confirmLabel: 'Close ticket' }))) return;
    setTicketStatus(t.id, 'closed', me.id); toast.success('Ticket closed');
  };
  return (
    <>
      <Chips label="Filter tickets" value={f} onChange={(v) => { setF(v); setOpenId(null); }} items={[{ value: 'active', label: 'Active', count: s.tickets.filter((t) => t.status !== 'closed').length }, { value: 'closed', label: 'Closed', count: s.tickets.filter((t) => t.status === 'closed').length }]} />
      <ul className="mt-4 space-y-3">
        {list.length === 0 && <li><EmptyState icon={LifeBuoy} title="No tickets" message="All caught up." className="rounded-[22px] border border-ink/10 bg-surface/80" /></li>}
        {list.map((t) => {
          const isOpen = openId === t.id;
          return (
            <li key={t.id} className={cn('rounded-[22px] border bg-surface/80 transition-colors', isOpen ? 'border-champagne/40' : 'border-ink/10')}>
              <button type="button" onClick={() => { setOpenId(isOpen ? null : t.id); setDraft(''); }} aria-expanded={isOpen} className="flex w-full flex-wrap items-center gap-3 p-5 text-left">
                <MessageSquare className="h-5 w-5 shrink-0 text-gold dark:text-champagne" aria-hidden />
                <span className="min-w-0 flex-1"><span className="block font-bold text-ink">{t.subject}</span><span className="text-xs text-muted">{t.name} · {t.role === 'organizer' ? 'Organizer' : 'Guest'} · {relTime(t.createdAt)} · {t.replies.length} repl{t.replies.length === 1 ? 'y' : 'ies'}</span></span>
                {t.priority === 'high' && <Pill tone="danger">High</Pill>}
                <Pill tone={t.status === 'open' ? 'champagne' : t.status === 'pending' ? 'sage' : 'muted'}>{t.status === 'pending' ? 'Awaiting customer' : t.status}</Pill>
              </button>
              {isOpen && (
                <div className="border-t border-ink/10 p-5">
                  <ol className="space-y-3">
                    <li className="rounded-2xl bg-bg/40 p-4 text-sm"><p className="mb-1 text-xs font-bold text-muted">{t.name} &lt;{t.email}&gt;</p><p className="whitespace-pre-line text-ink">{t.body}</p></li>
                    {t.replies.map((r, i) => <li key={i} className="ml-6 rounded-2xl border border-champagne/25 bg-champagne/[0.06] p-4 text-sm"><p className="mb-1 text-xs font-bold text-muted">{s.users.find((u) => u.id === r.by)?.name ?? 'Support'} · {relTime(r.at)}</p><p className="whitespace-pre-line text-ink">{r.body}</p></li>)}
                  </ol>
                  {editable && (
                    <div className="mt-4">
                      {t.status !== 'closed' && <><label htmlFor={`rep-${t.id}`} className="sr-only">Reply</label><Textarea id={`rep-${t.id}`} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Reply to ${t.name.split(' ')[0]}…`} /></>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {t.status !== 'closed' && <Button size="sm" variant="lime" icon={<Send className="h-4 w-4" />} onClick={() => send(t)}>Send reply</Button>}
                        <Button size="sm" variant="secondary" onClick={() => close(t)}>{t.status === 'closed' ? 'Reopen' : 'Close ticket'}</Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
