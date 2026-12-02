import { useEffect, useMemo, useState } from 'react';
import type { Activity } from '@/types';
import { dataApi, isApiConfigured } from '@/api';
import { Link, useSearchParams } from 'react-router-dom';
import { Ban, CheckCircle2, Flag, Mail, RotateCcw, Search, UserCog } from 'lucide-react';
import type { User } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Drawer, Modal } from '@/components/ui/Modal';
import { Field, Textarea } from '@/components/ui/Field';
import { eventStats } from '@/lib/selectors';
import { fmtDate, relTime } from '@/lib/utils';
import { Chips, Pill, ReadOnlyNote, can } from './kit';

type F = 'all' | 'pending' | 'approved' | 'flagged' | 'suspended';

/** Organizer management: review new organizers, flag, suspend (with a recorded reason) and reactivate. */
export default function Organizers() {
  const me = useCurrentUser()!;
  const s = useData();
  const { reviewOrganizer, setUserStatus } = useData();
  const [sp, setSp] = useSearchParams();
  const [f, setF] = useState<F>((sp.get('filter') as F) || 'all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(sp.get('focus'));
  const [suspending, setSuspending] = useState<User | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const editable = can(me, 'manageOrganizers');
  useEffect(() => { if (sp.get('focus') || sp.get('filter')) setSp({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const orgs = s.users.filter((u) => u.role === 'organizer');
  const stateOf = (u: User): Exclude<F, 'all'> => (u.status === 'suspended' ? 'suspended' : u.review === 'pending' ? 'pending' : u.review === 'flagged' ? 'flagged' : 'approved');
  const rows = useMemo(() => orgs.filter((u) => (f === 'all' || stateOf(u) === f) && (!q || `${u.name} ${u.email} ${u.department}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => Number(stateOf(b) === 'pending') - Number(stateOf(a) === 'pending') || a.name.localeCompare(b.name)), [orgs, f, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = (x: F) => (x === 'all' ? orgs.length : orgs.filter((u) => stateOf(u) === x).length);
  const sel = orgs.find((u) => u.id === open);
  const evsOf = (u: User) => s.events.filter((e) => e.organizerId === u.id);
  const reportsOf = (u: User) => s.reports.filter((r) => evsOf(u).some((e) => e.id === r.eventId)).length;

  const review = async (u: User, r: 'approved' | 'flagged') => {
    if (r === 'flagged' && !(await confirm({ title: `Flag ${u.name}?`, message: 'Flagged organizers stay active but are highlighted for monitoring.', confirmLabel: 'Flag for monitoring' }))) return;
    reviewOrganizer(u.id, r, me.id);
    toast.success(r === 'approved' ? `${u.name} approved` : `${u.name} flagged`, r === 'approved' ? 'They’ve been notified and can publish events.' : undefined);
  };
  const doSuspend = () => {
    setTried(true);
    if (!suspending || reason.trim().length < 6) return;
    setUserStatus(suspending.id, 'suspended', reason.trim(), me.id);
    toast.success(`${suspending.name} suspended`, 'They can no longer sign in. Their events stay visible until you unpublish them.');
    setSuspending(null); setReason(''); setTried(false);
  };
  const reactivate = async (u: User) => {
    if (!(await confirm({ title: `Reactivate ${u.name}?`, message: 'They’ll be able to sign in and manage their events again.', confirmLabel: 'Reactivate' }))) return;
    setUserStatus(u.id, 'active', undefined, me.id); toast.success(`${u.name} reactivated`);
  };

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader eyebrow="Platform" title="Organizers" description="Organizers are the only people who can sign up. Review new accounts, monitor activity, and suspend accounts that break policy." />
      <ReadOnlyNote me={me} need="manageOrganizers" />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Chips label="Filter organizers" value={f} onChange={setF} items={(['all', 'pending', 'approved', 'flagged', 'suspended'] as F[]).map((x) => ({ value: x, label: { all: 'All', pending: 'Awaiting review', approved: 'Approved', flagged: 'Flagged', suspended: 'Suspended' }[x], count: count(x) }))} />
        <label className="relative lg:w-72"><span className="sr-only">Search organizers</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, company" className="input h-11 w-full pl-10" /></label>
      </div>

      <div className="overflow-hidden rounded-[22px] border border-ink/10 bg-surface/80">
        {rows.length === 0 ? <EmptyState icon={UserCog} title="No organizers here" message="Try another filter." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="text-left text-[0.7rem] uppercase tracking-[0.14em] text-muted"><th className="px-4 py-3 font-bold">Organizer</th><th className="px-3 py-3 font-bold">Status</th><th className="px-3 py-3 font-bold">Events</th><th className="px-3 py-3 font-bold">Reports</th><th className="px-3 py-3 font-bold">Last active</th><th className="px-4 py-3 text-right font-bold">Actions</th></tr></thead>
              <tbody>
                {rows.map((u) => {
                  const st = stateOf(u); const evs = evsOf(u); const reps = reportsOf(u);
                  return (
                    <tr key={u.id} className="border-t border-ink/10 transition-colors hover:bg-ink/[0.02]">
                      <td className="px-4 py-3"><button type="button" onClick={() => setOpen(u.id)} className="flex items-center gap-3 text-left"><Avatar name={u.name} src={u.avatar} size={36} /><span><span className="block font-bold text-ink hover:text-champagne">{u.name}</span><span className="text-xs text-muted">{u.email}</span></span></button></td>
                      <td className="px-3 py-3"><Pill tone={st === 'pending' ? 'champagne' : st === 'flagged' ? 'warning' : st === 'suspended' ? 'danger' : 'success'}>{{ pending: 'Awaiting review', approved: 'Approved', flagged: 'Flagged', suspended: 'Suspended' }[st]}</Pill></td>
                      <td className="px-3 py-3 font-semibold text-ink">{evs.length} <span className="text-xs font-normal text-muted">({evs.filter((e) => e.status === 'published').length} live)</span></td>
                      <td className="px-3 py-3">{reps ? <Pill tone="danger">{reps}</Pill> : <span className="text-muted">—</span>}</td>
                      <td className="px-3 py-3 text-muted">{relTime(u.lastActiveAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          {editable && st === 'pending' && <Button size="sm" variant="lime" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => review(u, 'approved')}>Approve</Button>}
                          {editable && st === 'suspended' && <Button size="sm" variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => reactivate(u)}>Reactivate</Button>}
                          {editable && st !== 'suspended' && <Button size="sm" variant="ghost" onClick={() => { setSuspending(u); setReason(''); setTried(false); }} aria-label={`Suspend ${u.name}`}><Ban className="h-4 w-4" /></Button>}
                          <Button size="sm" variant="ghost" onClick={() => setOpen(u.id)}>View</Button>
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

      <Drawer open={!!sel} onClose={() => setOpen(null)} title={sel?.name ?? ''} description={sel ? `${sel.jobTitle ? `${sel.jobTitle} · ` : ''}${sel.department}` : ''} width="min(30rem,94vw)"
        footer={sel && editable ? (
          <div className="flex flex-wrap gap-2">
            {stateOf(sel) !== 'approved' && stateOf(sel) !== 'suspended' && <Button size="sm" variant="lime" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => review(sel, 'approved')}>Approve</Button>}
            {stateOf(sel) === 'approved' && <Button size="sm" variant="secondary" icon={<Flag className="h-4 w-4" />} onClick={() => review(sel, 'flagged')}>Flag</Button>}
            {stateOf(sel) === 'suspended' ? <Button size="sm" variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => reactivate(sel)}>Reactivate</Button>
              : <Button size="sm" variant="danger" icon={<Ban className="h-4 w-4" />} onClick={() => { setSuspending(sel); setReason(''); setTried(false); }}>Suspend</Button>}
          </div>
        ) : undefined}>
        {sel && (
          <div className="space-y-5 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Email</dt><dd className="mt-0.5 flex items-center gap-1.5 break-all text-ink"><Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />{sel.email}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Joined</dt><dd className="mt-0.5 text-ink">{fmtDate(sel.joinedAt, 'MMM d, yyyy')}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Last active</dt><dd className="mt-0.5 text-ink">{relTime(sel.lastActiveAt)}</dd></div>
              <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Reports</dt><dd className="mt-0.5 text-ink">{reportsOf(sel)}</dd></div>
            </dl>
            {sel.status === 'suspended' && sel.suspendedReason && <p className="rounded-xl border border-danger/30 bg-danger/[0.07] p-3 text-ink"><strong>Suspended:</strong> {sel.suspendedReason}</p>}
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted">Events</h3>
              {evsOf(sel).length === 0 ? <p className="text-muted">No events yet.</p> : (
                <ul className="space-y-2">{evsOf(sel).map((e) => { const st = eventStats(s, e); return (
                  <li key={e.id} className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 bg-bg/30 p-3">
                    <span className="min-w-0"><span className="block truncate font-semibold text-ink">{e.title}</span><span className="text-xs text-muted">{fmtDate(e.date, 'MMM d')} · {st.confirmed}/{e.maxParticipants} confirmed</span></span>
                    <Pill tone={e.status === 'published' ? 'success' : e.status === 'cancelled' ? 'danger' : 'muted'}>{e.status}</Pill>
                  </li>); })}</ul>
              )}
              <Link to="/admin/oversight" className="mt-3 inline-block text-sm font-bold text-ink underline decoration-champagne/60 underline-offset-4">Open event oversight</Link>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-muted">Recent actions</h3>
              <RecentActions actorId={sel.id} local={s.activities} />
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={!!suspending} onClose={() => setSuspending(null)} title={`Suspend ${suspending?.name ?? ''}?`} description="They won’t be able to sign in. The reason is recorded in the audit log." size="sm"
        footer={<><Button variant="secondary" onClick={() => setSuspending(null)}>Cancel</Button><Button variant="danger" onClick={doSuspend}>Suspend account</Button></>}>
        <Field label="Reason" htmlFor="sus-reason" required error={tried && reason.trim().length < 6 ? 'Give a short reason (at least 6 characters).' : undefined}>
          <Textarea id="sus-reason" rows={3} value={reason} invalid={tried && reason.trim().length < 6} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Repeated misleading event listings" />
        </Field>
      </Modal>
    </div>
  );
}

/**
 * An organizer's last six actions. With a server this asks the paged log for just them (the workspace only carries
 * the most recent entries platform-wide, so a quiet organizer's history may not be in memory).
 */
function RecentActions({ actorId, local }: { actorId: string; local: Activity[] }) {
  const mineLocal = local.filter((a) => a.actorId === actorId);
  const [remote, setRemote] = useState<Activity[] | null>(null);
  const newest = mineLocal[0]?.id;
  useEffect(() => {
    if (!isApiConfigured) return;
    const ctrl = new AbortController();
    dataApi.activity({ actor: actorId, limit: 6 }, ctrl.signal).then((p) => setRemote(p.items), () => { if (!ctrl.signal.aborted) setRemote(null); });
    return () => ctrl.abort();
  }, [actorId, newest]);
  const list = (remote ?? mineLocal).slice(0, 6);
  return (
    <ul className="space-y-1.5">{list.map((a) => <li key={a.id} className="text-ink/85">{a.message} <span className="text-xs text-muted">· {relTime(a.createdAt)}</span></li>)}
      {!list.length && <li className="text-muted">No recorded activity.</li>}</ul>
  );
}
