import { TierBadge } from '@/components/studio/TierBadge';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownUp, Check, CheckCircle2, Download, Mail, Plus, ScanLine, Undo2, UserPlus, Users, X, Building2, Briefcase } from 'lucide-react';
import type { Registration, Role, TicketTier } from '@/types';
import { TICKET_TIERS, TIER_LABEL } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, EmptyState, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Input, SearchInput, Select } from '@/components/ui/Field';
import { Drawer, Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/ui/Badge';
import { MagneticButton } from '@/components/motion/MotionPrimitives';
import { useScopeEvents, matchScore } from '@/lib/studio';
import { cn, downloadText, fmtDate, money, relTime, toCSV, fmtDateTime } from '@/lib/utils';
import { toast } from '@/store/toast';
import { sortByDate, isUpcoming } from '@/lib/selectors';
import { SwitchPill } from '@/components/motion/SwitchPill';

type Filter = 'all' | 'checked' | 'confirmed' | 'pending' | 'vip';
const FILTERS: { v: Filter; label: string }[] = [
  { v: 'all', label: 'All' }, { v: 'checked', label: 'Checked In' }, { v: 'confirmed', label: 'Confirmed' }, { v: 'pending', label: 'Pending' }, { v: 'vip', label: 'VIP' },
];
type Sort = 'recent' | 'name' | 'tier' | 'status' | 'checkin';

export { TierBadge };

export default function Attendees({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const { registrations, users, bulkDecide, bulkCheckIn, undoCheckIn } = useData();
  const events = useScopeEvents(role);
  const [sp, setSp] = useSearchParams();
  const eventId = sp.get('event') && events.some((e) => e.id === sp.get('event')) ? sp.get('event')! : 'all';
  const filter = (sp.get('f') as Filter) || 'all';
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [sort, setSort] = useState<Sort>('recent');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(40);
  const [profile, setProfile] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const setParam = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v && v !== 'all') n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  useEffect(() => { setSel(new Set()); setLimit(40); }, [eventId, filter, q]);

  const scoped = useMemo(() => {
    const ids = new Set(eventId === 'all' ? events.map((e) => e.id) : [eventId]);
    return registrations.filter((r) => ids.has(r.eventId) && r.status !== 'cancelled');
  }, [registrations, events, eventId]);
  const counts = useMemo(() => ({
    all: scoped.length, checked: scoped.filter((r) => r.checkedInAt).length, confirmed: scoped.filter((r) => r.status === 'approved').length,
    pending: scoped.filter((r) => r.status === 'pending').length, vip: scoped.filter((r) => r.tier === 'vip').length,
  }), [scoped]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    let list = scoped.filter((r) => filter === 'all' || (filter === 'checked' ? !!r.checkedInAt : filter === 'confirmed' ? r.status === 'approved' : filter === 'pending' ? r.status === 'pending' : r.tier === 'vip'));
    if (term) list = list.filter((r) => { const u = users.find((x) => x.id === r.userId); return `${u?.name} ${u?.email} ${u?.department} ${u?.jobTitle} ${r.ticketCode}`.toLowerCase().includes(term); });
    const name = (r: Registration) => users.find((x) => x.id === r.userId)?.name ?? '';
    const tierRank = { vip: 0, speaker: 1, general: 2 } as const;
    const statusRank = { pending: 0, approved: 1, rejected: 2, cancelled: 3 } as const;
    return [...list].sort((a, b) =>
      sort === 'name' ? name(a).localeCompare(name(b))
        : sort === 'tier' ? tierRank[a.tier ?? 'general'] - tierRank[b.tier ?? 'general']
          : sort === 'status' ? statusRank[a.status] - statusRank[b.status]
            : sort === 'checkin' ? (b.checkedInAt ?? '').localeCompare(a.checkedInAt ?? '')
              : b.registeredAt.localeCompare(a.registeredAt));
  }, [scoped, filter, q, sort, users]);

  const shown = rows.slice(0, limit);
  const selRegs = rows.filter((r) => sel.has(r.id));
  const allShownSelected = shown.length > 0 && shown.every((r) => sel.has(r.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportRows = (list: Registration[]) => {
    downloadText(`attendees-${eventId}.csv`, toCSV(list.map((r) => {
      const u = users.find((x) => x.id === r.userId);
      const e = events.find((x) => x.id === r.eventId);
      return { name: u?.name, email: u?.email, company: u?.department, title: u?.jobTitle, event: e?.title, tier: TIER_LABEL[r.tier ?? 'general'], status: r.status, ticket: r.ticketCode, amount: r.amount ?? 0, checked_in: r.checkedInAt ?? '' };
    })));
    toast.success('CSV exported', `${list.length} attendee${list.length === 1 ? '' : 's'}`);
  };

  const approve = () => { const n = bulkDecide(selRegs.filter((r) => r.status === 'pending').map((r) => r.id), 'approved', me.id); toast.success(`${n} approved`, n ? 'Passes issued and attendees notified.' : 'Nothing pending in the selection.'); setSel(new Set()); };
  const reject = () => { const n = bulkDecide(selRegs.filter((r) => r.status === 'pending').map((r) => r.id), 'rejected', me.id); toast.info(`${n} declined`); setSel(new Set()); };
  const checkIn = () => { const n = bulkCheckIn(selRegs.map((r) => r.id), me.id); toast.success(`${n} checked in`, n < selRegs.length ? 'Pending or already-arrived guests were skipped.' : undefined); setSel(new Set()); };

  return (
    <div>
      <PageHeader eyebrow="Core Ops" title="Attendees & Check-in" description="Every guest across your events — search, filter, act in bulk, and open a full profile."
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => exportRows(rows)}>Export</Button>
          <MagneticButton icon={<UserPlus className="h-4 w-4" />} onClick={() => setAdding(true)}>Add attendee</MagneticButton>
        </>} />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Search guests or tickets…" className="lg:max-w-sm" />
        <Select value={eventId} onChange={(e) => setParam('event', e.target.value)} aria-label="Event" className="lg:max-w-xs">
          <option value="all">All events</option>
          {[...events].filter((e) => e.status !== 'draft').sort((a, b) => Number(isUpcoming(b)) - Number(isUpcoming(a)) || sortByDate(a, b)).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </Select>
        <label className="flex items-center gap-2 lg:ml-auto">
          <ArrowDownUp className="h-4 w-4 text-muted" />
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort" className="w-auto">
            <option value="recent">Newest first</option><option value="name">Name A–Z</option><option value="tier">Tier (VIP first)</option><option value="status">Status (pending first)</option><option value="checkin">Latest arrivals</option>
          </Select>
        </label>
      </div>

      <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto" role="tablist" aria-label="Filter attendees">
        {FILTERS.map((f) => (
          <button key={f.v} role="tab" aria-selected={filter === f.v} onClick={() => setParam('f', f.v)} className={cn('relative flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold', filter === f.v ? 'text-ivory dark:text-forest' : 'border border-sage/40 text-muted hover:text-ink')}>
            {filter === f.v && <SwitchPill layoutId="att-filter" className="absolute inset-0 rounded-full bg-forest dark:bg-champagne" />}
            <span className="relative">{f.label}</span>
            <span className={cn('relative rounded-full px-1.5 font-mono text-[0.68rem]', filter === f.v ? 'bg-champagne text-forest' : 'bg-surface2 text-muted')}>{counts[f.v]}</span>
          </button>
        ))}
      </div>

      {/* Bulk toolbar */}
      <AnimatePresence>
        {sel.size > 0 && (
          <motion.div initial={{ opacity: 0, y: -8, height: 0 }} animate={{ opacity: 1, y: 0, height: 'auto' }} exit={{ opacity: 0, y: -8, height: 0 }} transition={{ duration: 0.22 }} className="sticky top-[calc(var(--safe-top)+68px)] z-20 overflow-hidden" data-testid="bulk-toolbar">
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-forest p-2.5 pl-4 text-ivory shadow-lift dark:bg-panel">
              <span className="mr-auto text-sm font-semibold"><span className="font-mono">{sel.size}</span> selected</span>
              <button onClick={approve} className="press flex h-9 items-center gap-1.5 rounded-lg bg-champagne px-3 text-xs font-semibold text-forest"><Check className="h-4 w-4" />Approve</button>
              <button onClick={checkIn} className="press flex h-9 items-center gap-1.5 rounded-lg bg-ivory/10 px-3 text-xs font-semibold hover:bg-ivory/20"><ScanLine className="h-4 w-4" />Check in</button>
              <button onClick={reject} className="press flex h-9 items-center gap-1.5 rounded-lg bg-ivory/10 px-3 text-xs font-semibold hover:bg-ivory/20"><X className="h-4 w-4" />Decline</button>
              <button onClick={() => exportRows(selRegs)} className="press flex h-9 items-center gap-1.5 rounded-lg bg-ivory/10 px-3 text-xs font-semibold hover:bg-ivory/20"><Download className="h-4 w-4" />CSV</button>
              <button onClick={() => setSel(new Set())} className="press flex h-9 w-9 items-center justify-center rounded-lg text-ivory/70 hover:bg-ivory/10" aria-label="Clear selection"><X className="h-4 w-4" /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!rows.length ? <div className="bento"><EmptyState icon={Users} title="No attendees match" message="Adjust the filters or add an attendee manually." /></div> : (
        <>
          {/* Desktop table */}
          <div className="bento hidden overflow-hidden md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-sage/30 bg-surface2/50 text-left text-[0.7rem] uppercase tracking-wider text-muted">
                <tr>
                  <th className="w-12 px-4 py-3"><Checkbox label="Select all shown" checked={allShownSelected} indeterminate={!allShownSelected && shown.some((r) => sel.has(r.id))} onChange={(v) => setSel(v ? new Set(shown.map((r) => r.id)) : new Set())} /></th>
                  <th className="px-2 py-3 font-semibold">Attendee</th>
                  {eventId === 'all' && <th className="hidden px-3 py-3 font-semibold xl:table-cell">Event</th>}
                  <th className="px-3 py-3 font-semibold">Tier</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="hidden px-3 py-3 font-semibold lg:table-cell">Ticket</th>
                  <th className="px-3 py-3 font-semibold">Check-in</th>
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {shown.map((r, i) => {
                    const u = users.find((x) => x.id === r.userId);
                    const e = events.find((x) => x.id === r.eventId);
                    return (
                      <motion.tr key={r.id} layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: Math.min(i, 12) * 0.02, duration: 0.25 }}
                        className={cn('border-b border-sage/20 transition-colors last:border-0 hover:bg-champagne/[0.06]', sel.has(r.id) && 'bg-champagne/10')}>
                        <td className="px-4 py-2.5"><Checkbox label={`Select ${u?.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} /></td>
                        <td className="px-2 py-2.5">
                          <button onClick={() => setProfile(r.userId)} className="flex min-w-0 items-center gap-3 text-left">
                            <Avatar name={u?.name ?? '?'} src={u?.avatar} size={34} />
                            <span className="min-w-0"><span className="block truncate font-semibold hover:underline">{u?.name}</span><span className="block truncate text-xs text-muted">{u?.jobTitle ?? '—'} · {u?.department}</span></span>
                          </button>
                        </td>
                        {eventId === 'all' && <td className="hidden max-w-[14rem] px-3 py-2.5 xl:table-cell"><span className="block truncate text-xs">{e?.title}</span><span className="font-mono text-[0.68rem] text-muted">{e && fmtDate(e.date, 'MMM d')}</span></td>}
                        <td className="px-3 py-2.5"><TierBadge tier={r.tier} /></td>
                        <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                        <td className="hidden px-3 py-2.5 font-mono text-xs text-muted lg:table-cell">{r.ticketCode}</td>
                        <td className="px-3 py-2.5">
                          {r.checkedInAt ? (
                            <span className="flex items-center gap-2"><span className="flex items-center gap-1 text-xs font-semibold text-success"><CheckCircle2 className="h-4 w-4" />{relTime(r.checkedInAt)}</span>
                              <button onClick={() => { undoCheckIn(r.id, me.id); toast.info('Checked out', u?.name); }} className="press rounded-md p-1.5 text-muted hover:bg-surface2 hover:text-ink" aria-label={`Check out ${u?.name}`} title="Check out"><Undo2 className="h-3.5 w-3.5" /></button></span>
                          ) : r.status === 'approved' ? (
                            <button onClick={() => { bulkCheckIn([r.id], me.id); toast.success('Checked in', u?.name); }} className="press flex h-8 items-center gap-1 rounded-lg border border-sage/50 px-2.5 text-xs font-semibold hover:border-champagne hover:bg-champagne/10"><ScanLine className="h-3.5 w-3.5" />Check in</button>
                          ) : r.status === 'pending' ? (
                            <span className="flex gap-1">
                              <button onClick={() => { bulkDecide([r.id], 'approved', me.id); toast.success('Approved', `${u?.name} · pass issued`); }} className="press flex h-8 items-center gap-1 rounded-lg bg-forest px-2.5 text-xs font-semibold text-ivory dark:bg-champagne dark:text-forest" aria-label={`Approve ${u?.name}`}><Check className="h-3.5 w-3.5" />Approve</button>
                              <button onClick={() => { bulkDecide([r.id], 'rejected', me.id); toast.info('Declined', u?.name); }} className="press flex h-8 w-8 items-center justify-center rounded-lg border border-sage/50 text-muted hover:text-danger" aria-label={`Decline ${u?.name}`}><X className="h-3.5 w-3.5" /></button>
                            </span>
                          ) : <span className="text-xs text-muted">—</span>}
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-2.5 md:hidden">
            {shown.map((r) => {
              const u = users.find((x) => x.id === r.userId);
              const e = events.find((x) => x.id === r.eventId);
              return (
                <li key={r.id} className={cn('bento flex items-center gap-3 p-3', sel.has(r.id) && 'border-champagne bg-champagne/10')}>
                  <Checkbox label={`Select ${u?.name}`} checked={sel.has(r.id)} onChange={() => toggle(r.id)} />
                  <button onClick={() => setProfile(r.userId)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                    <Avatar name={u?.name ?? '?'} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{u?.name}</span>
                      <span className="block truncate text-xs text-muted">{eventId === 'all' ? e?.title : `${u?.jobTitle ?? ''} · ${u?.department}`}</span>
                      <span className="mt-1 flex flex-wrap gap-1.5"><TierBadge tier={r.tier} /><StatusBadge status={r.status} />{r.checkedInAt && <span className="text-[0.68rem] font-semibold text-success">In · {relTime(r.checkedInAt)}</span>}</span>
                    </span>
                  </button>
                  {r.status === 'approved' && !r.checkedInAt && <button onClick={() => { bulkCheckIn([r.id], me.id); toast.success('Checked in', u?.name); }} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sage/50" aria-label={`Check in ${u?.name}`}><ScanLine className="h-4 w-4" /></button>}
                  {r.status === 'pending' && <button onClick={() => { bulkDecide([r.id], 'approved', me.id); toast.success('Approved', u?.name); }} className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-forest text-ivory dark:bg-champagne dark:text-forest" aria-label={`Approve ${u?.name}`}><Check className="h-4 w-4" /></button>}
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex items-center justify-between text-sm text-muted">
            <span>Showing <span className="font-mono text-ink">{shown.length}</span> of <span className="font-mono text-ink">{rows.length}</span></span>
            {rows.length > limit && <Button variant="secondary" size="sm" onClick={() => setLimit((l) => l + 40)}>Load more</Button>}
          </div>
        </>
      )}

      <ProfileDrawer userId={profile} onClose={() => setProfile(null)} role={role} />
      {adding && <AddAttendeeModal events={events.filter((e) => e.status === 'published' && isUpcoming(e))} defaultEvent={eventId} onClose={() => setAdding(false)} />}
    </div>
  );
}

function ProfileDrawer({ userId, onClose, role }: { userId: string | null; onClose: () => void; role: Role }) {
  const me = useCurrentUser()!;
  const { users, registrations, events, bulkDecide, bulkCheckIn, undoCheckIn } = useData();
  const scope = useScopeEvents(role);
  const u = users.find((x) => x.id === userId);
  const regs = registrations.filter((r) => r.userId === userId).sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
  const attended = regs.filter((r) => r.checkedInAt).length;
  const spend = regs.filter((r) => r.status === 'approved').reduce((a, r) => a + (r.amount ?? 0), 0);
  return (
    <Drawer open={!!u} onClose={onClose} title="Attendee profile" footer={u && <a href={`mailto:${u.email}`} className="press flex h-11 items-center justify-center gap-2 rounded-xl border border-sage/50 text-sm font-semibold"><Mail className="h-4 w-4" />Email {u.name.split(' ')[0]}</a>}>
      {u && (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <Avatar name={u.name} src={u.avatar} size={64} className="ring-4 ring-champagne/40" />
            <div className="min-w-0">
              <h3 className="font-display text-xl font-semibold leading-tight">{u.name}</h3>
              <p className="flex items-center gap-1.5 text-sm text-muted"><Briefcase className="h-3.5 w-3.5" />{u.jobTitle ?? 'Attendee'}</p>
              <p className="flex items-center gap-1.5 text-sm text-muted"><Building2 className="h-3.5 w-3.5" />{u.department}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface2/60 p-3"><p className="font-mono text-lg font-semibold">{regs.length}</p><p className="text-[0.68rem] text-muted">Registrations</p></div>
            <div className="rounded-xl bg-surface2/60 p-3"><p className="font-mono text-lg font-semibold">{attended}</p><p className="text-[0.68rem] text-muted">Attended</p></div>
            <div className="rounded-xl bg-surface2/60 p-3"><p className="font-mono text-lg font-semibold">{money(spend)}</p><p className="text-[0.68rem] text-muted">Spend</p></div>
          </div>
          {!!u.interests?.length && <div><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Interests</p><div className="flex flex-wrap gap-1.5">{u.interests.map((i) => <span key={i} className="rounded-full border border-champagne/60 bg-champagne/10 px-2.5 py-1 text-xs font-medium">{i}</span>)}</div></div>}
          <div className="text-xs text-muted"><p>{u.email}{u.phone ? ` · ${u.phone}` : ''}</p><p>Member since {fmtDate(u.joinedAt.slice(0, 10), 'MMMM yyyy')}{u.studentId ? ` · #${u.studentId}` : ''}</p></div>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Event history</p>
            <ul className="space-y-2">
              {regs.map((r) => {
                const e = events.find((x) => x.id === r.eventId);
                const canAct = scope.some((x) => x.id === r.eventId);
                const m = e ? matchScore(u, e) : null;
                return (
                  <li key={r.id} className="rounded-xl border border-sage/35 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="truncate text-sm font-semibold">{e?.title}</p><p className="font-mono text-[0.68rem] text-muted">{e && fmtDate(e.date, 'MMM d, yyyy')} · {r.ticketCode}</p></div>
                      <TierBadge tier={r.tier} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <StatusBadge status={r.status} />
                      {r.checkedInAt && <span className="text-[0.7rem] text-success">Checked in {fmtDateTime(r.checkedInAt)}</span>}
                      {m && <span className="rounded-full bg-champagne/20 px-2 py-0.5 text-[0.65rem] font-semibold text-gold-ink dark:text-champagne">{m.score}% match</span>}
                      {canAct && r.status === 'pending' && <Button size="sm" className="ml-auto" onClick={() => { bulkDecide([r.id], 'approved', me.id); toast.success('Approved'); }}>Approve</Button>}
                      {canAct && r.status === 'approved' && !r.checkedInAt && <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { bulkCheckIn([r.id], me.id); toast.success('Checked in'); }}>Check in</Button>}
                      {canAct && r.checkedInAt && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { undoCheckIn(r.id, me.id); toast.info('Checked out'); }}>Check out</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function AddAttendeeModal({ events, defaultEvent, onClose }: { events: { id: string; title: string }[]; defaultEvent: string; onClose: () => void }) {
  const me = useCurrentUser()!;
  const manualRegister = useData((s) => s.manualRegister);
  const [f, setF] = useState({ eventId: events.some((e) => e.id === defaultEvent) ? defaultEvent : events[0]?.id ?? '', name: '', email: '', department: '', tier: 'general' as TicketTier });
  const [err, setErr] = useState<string | null>(null);
  const submit = () => {
    if (!f.eventId || f.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(f.email)) { setErr('Event, name and a valid email are required.'); return; }
    const r = manualRegister(f.eventId, { name: f.name.trim(), email: f.email.trim().toLowerCase(), department: f.department.trim() || 'Guest', tier: f.tier }, me.id);
    if (!r.ok) { setErr(r.reason ?? 'Could not register.'); return; }
    toast.success('Attendee added', `${f.name} · ${TIER_LABEL[f.tier]} · ${r.registration?.ticketCode}`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Add attendee" description="Registers a guest and issues their pass immediately." footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={<Plus className="h-4 w-4" />} onClick={submit}>Add & issue pass</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Event" required className="sm:col-span-2"><Select value={f.eventId} onChange={(e) => setF({ ...f, eventId: e.target.value })}>{events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></Field>
        <Field label="Full name" required><Input placeholder="e.g. Amelia Cruz" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email" required><Input placeholder="name@example.com" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Company"><Input placeholder="e.g. Cruz & Co." value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /></Field>
        <Field label="Tier"><Select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value as TicketTier })}>{TICKET_TIERS.map((tt) => <option key={tt} value={tt}>{TIER_LABEL[tt]}</option>)}</Select></Field>
      </div>
      {err && <p className="mt-3 text-sm text-danger" role="alert">{err}</p>}
    </Modal>
  );
}
