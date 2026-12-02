import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarX2, Eye, EyeOff, Flag, Globe, Search } from 'lucide-react';
import type { CampusEvent } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Field, Textarea } from '@/components/ui/Field';
import { eventStats, isUpcoming } from '@/lib/selectors';
import { eventPhoto, photoXs } from '@/lib/eventImages';
import { fmtDate } from '@/lib/utils';
import { Chips, Pill, ReadOnlyNote, can } from './kit';

type F = 'all' | 'live' | 'reported' | 'draft' | 'past' | 'cancelled';
type Act = { e: CampusEvent; to: CampusEvent['status'] };

/** Event oversight: every event on the platform, its reports and fill, with admin unpublish / restore / cancel (reason required). */
export default function Oversight() {
  const me = useCurrentUser()!;
  const s = useData();
  const setStatus = useData((x) => x.adminSetEventStatus);
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const [act, setAct] = useState<Act | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const editable = can(me, 'moderate');
  const reps = (id: string) => s.reports.filter((r) => r.eventId === id && (r.status === 'open' || r.status === 'reviewing')).length;
  const is = (e: CampusEvent, x: F) => x === 'all' || (x === 'live' ? e.status === 'published' && isUpcoming(e) : x === 'reported' ? reps(e.id) > 0 : x === 'draft' ? e.status === 'draft' : x === 'cancelled' ? e.status === 'cancelled' : e.status === 'published' && !isUpcoming(e));
  const rows = useMemo(() => s.events.filter((e) => is(e, f) && (!q || `${e.title} ${e.organizerName} ${e.category}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => reps(b.id) - reps(a.id) || b.date.localeCompare(a.date)), [s.events, s.reports, f, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    setTried(true);
    if (!act || reason.trim().length < 6) return;
    setStatus(act.e.id, act.to, reason.trim(), me.id);
    toast.success(act.to === 'published' ? 'Event restored' : act.to === 'draft' ? 'Event unpublished' : 'Event cancelled', 'The organizer has been notified.');
    setAct(null);
  };
  const open = (e: CampusEvent, to: CampusEvent['status']) => { setAct({ e, to }); setReason(''); setTried(false); };

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader eyebrow="Platform" title="Event oversight" description="Monitor every event. Unpublish listings that break policy — organizers are notified with your reason, and it’s recorded in the audit log." />
      <ReadOnlyNote me={me} need="moderate" />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Chips label="Filter events" value={f} onChange={setF} items={(['all', 'live', 'reported', 'draft', 'past', 'cancelled'] as F[]).map((x) => ({ value: x, label: { all: 'All', live: 'Live', reported: 'Reported', draft: 'Drafts', past: 'Past', cancelled: 'Cancelled' }[x], count: s.events.filter((e) => is(e, x)).length }))} />
        <label className="relative lg:w-72"><span className="sr-only">Search events</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events or organizers" className="input h-11 w-full pl-10" /></label>
      </div>
      <div className="overflow-hidden rounded-[22px] border border-ink/10 bg-surface/80">
        {rows.length === 0 ? <EmptyState icon={Globe} title="No events match" message="Try another filter." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead><tr className="text-left text-[0.7rem] uppercase tracking-[0.14em] text-muted"><th className="px-4 py-3 font-bold">Event</th><th className="px-3 py-3 font-bold">Organizer</th><th className="px-3 py-3 font-bold">Access</th><th className="px-3 py-3 font-bold">Fill</th><th className="px-3 py-3 font-bold">Reports</th><th className="px-3 py-3 font-bold">Status</th><th className="px-4 py-3 text-right font-bold">Actions</th></tr></thead>
              <tbody>
                {rows.map((e) => {
                  const st = eventStats(s, e); const r = reps(e.id);
                  return (
                    <tr key={e.id} className="border-t border-ink/10">
                      <td className="px-4 py-3"><div className="flex items-center gap-3"><img src={photoXs(eventPhoto(e))} alt="" className="h-10 w-14 rounded-lg object-cover" loading="lazy" /><span><span className="block font-bold text-ink">{e.title}</span><span className="text-xs text-muted">{fmtDate(e.date, 'EEE d MMM yyyy')} · {e.category}</span></span></div></td>
                      <td className="px-3 py-3 text-ink">{e.organizerName}</td>
                      <td className="px-3 py-3"><Pill tone={e.access === 'invite' ? 'champagne' : 'sage'}>{e.access === 'invite' ? 'Invite only' : 'Applications'}</Pill></td>
                      <td className="px-3 py-3 text-ink">{st.confirmed}<span className="text-muted">/{e.maxParticipants}</span></td>
                      <td className="px-3 py-3">{r ? <Link to="/admin/moderation"><Pill tone="danger"><Flag className="mr-1 h-3 w-3" aria-hidden />{r} open</Pill></Link> : <span className="text-muted">—</span>}</td>
                      <td className="px-3 py-3"><Pill tone={e.status === 'published' ? 'success' : e.status === 'cancelled' ? 'danger' : 'muted'}>{e.status === 'published' ? 'Published' : e.status === 'draft' ? 'Unpublished' : 'Cancelled'}</Pill></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {e.status === 'published' && <Link to={`/events/${e.slug}`} className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink" aria-label={`View public page for ${e.title}`} title="Public page"><Eye className="h-4 w-4" /></Link>}
                          {editable && e.status === 'published' && <Button size="sm" variant="ghost" icon={<EyeOff className="h-4 w-4" />} onClick={() => open(e, 'draft')}>Unpublish</Button>}
                          {editable && e.status !== 'published' && <Button size="sm" variant="ghost" icon={<Globe className="h-4 w-4" />} onClick={() => open(e, 'published')}>Restore</Button>}
                          {editable && e.status !== 'cancelled' && isUpcoming(e) && <Button size="sm" variant="ghost" onClick={() => open(e, 'cancelled')} aria-label={`Cancel ${e.title}`}><CalendarX2 className="h-4 w-4" /></Button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!act} onClose={() => setAct(null)} size="sm"
        title={act ? `${act.to === 'published' ? 'Restore' : act.to === 'draft' ? 'Unpublish' : 'Cancel'} “${act.e.title}”?` : ''}
        description={act?.to === 'cancelled' ? 'Cancelling is visible to guests and can’t be undone by the organizer.' : act?.to === 'draft' ? 'The public page and Apply button disappear until restored.' : 'The event becomes public again.'}
        footer={<><Button variant="secondary" onClick={() => setAct(null)}>Back</Button><Button variant={act?.to === 'published' ? 'lime' : 'danger'} onClick={submit}>{act?.to === 'published' ? 'Restore' : act?.to === 'draft' ? 'Unpublish' : 'Cancel event'}</Button></>}>
        <Field label="Reason (sent to the organizer)" htmlFor="ov-reason" required error={tried && reason.trim().length < 6 ? 'Give a short reason (at least 6 characters).' : undefined}>
          <Textarea id="ov-reason" rows={3} value={reason} invalid={tried && reason.trim().length < 6} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Listing contains misleading pricing" />
        </Field>
      </Modal>
    </div>
  );
}
