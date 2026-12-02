import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Inbox, Mail, Search, Send, X } from 'lucide-react';
import { TIER_SHORT } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState, Avatar, Tabs } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { useMyEvents } from '@/lib/organizer';
import { eventStats } from '@/lib/selectors';
import { cn, fmtDate, relTime } from '@/lib/utils';
import { EventSelect } from './EventSelect';
import { useShowMore } from '@/hooks/useShowMore';
import { ShowMore } from '@/components/ui/ShowMore';

type View = 'pending' | 'approved' | 'rejected';

/**
 * Applications — review public applications per event. Approving IS inviting: the guest receives a
 * private RSVP link. Rejections send a courteous decline. Bulk actions confirm first.
 */
export default function Applications() {
  const me = useCurrentUser()!;
  const mine = useMyEvents();
  const [sp, setSp] = useSearchParams();
  const regs = useData((s) => s.registrations);
  const users = useData((s) => s.users);
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const decide = useData((s) => s.decideRegistration);
  const bulkDecide = useData((s) => s.bulkDecide);
  const appEvents = mine.filter((e) => e.access !== 'invite' && e.status !== 'cancelled');
  const eventId = sp.get('event') ?? 'all';
  const [view, setView] = useState<View>('pending');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);

  const scope = new Set((eventId === 'all' ? appEvents : appEvents.filter((e) => e.id === eventId)).map((e) => e.id));
  const all = regs.filter((r) => scope.has(r.eventId) && r.source !== 'manual');
  const counts = { pending: all.filter((r) => r.status === 'pending').length, approved: all.filter((r) => r.status === 'approved' || r.rsvp === 'declined').length, rejected: all.filter((r) => r.status === 'rejected').length };
  const list = useMemo(() => all
    .filter((r) => (view === 'pending' ? r.status === 'pending' : view === 'approved' ? r.status === 'approved' || r.rsvp === 'declined' : r.status === 'rejected'))
    .filter((r) => { if (!q) return true; const u = userById.get(r.userId); const n = q.toLowerCase(); return !!u && (u.name.toLowerCase().includes(n) || u.email.toLowerCase().includes(n) || r.reference.toLowerCase().includes(n) || (u.department ?? '').toLowerCase().includes(n)); })
    .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt)), [all, view, q, userById]);
  // Perf (round 9, approved): render 50 rows at a time; a new tab / event / search starts at the top again.
  const page = useShowMore(list, `${eventId}|${view}|${q}`);

  const act = async (ids: string[], status: 'approved' | 'rejected') => {
    if (!ids.length) return;
    if (status === 'rejected' || ids.length > 1) {
      const ok = await confirm({ title: status === 'approved' ? `Approve ${ids.length} applications?` : `Decline ${ids.length > 1 ? `${ids.length} applications` : 'this application'}?`,
        message: status === 'approved' ? 'Each guest receives a private RSVP link by email.' : 'The applicant receives a courteous email. This can’t be undone from here.',
        confirmLabel: status === 'approved' ? 'Approve & invite' : 'Decline', tone: status === 'rejected' ? 'danger' : 'default' });
      if (!ok) return;
    }
    const n = ids.length === 1 ? (decide(ids[0], status, me.id), 1) : bulkDecide(ids, status, me.id);
    setSel(new Set());
    toast.success(status === 'approved' ? `${n} approved — invitation${n > 1 ? 's' : ''} sent` : `${n} declined`, status === 'approved' ? 'Guests can RSVP from their private link.' : undefined);
  };

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allSel = list.length > 0 && view === 'pending' && list.every((r) => sel.has(r.id));

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader eyebrow="Guests" title="Applications" description="Review who applied. Approving sends a private RSVP invitation; the guest confirms or declines without an account." />
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <EventSelect events={appEvents} value={eventId} allowAll onChange={(v) => { setSp(v === 'all' ? {} : { event: v }); setSel(new Set()); }} />
        <label className="relative flex-1">
          <span className="sr-only">Search applicants</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, company or reference" className="input h-11 w-full pl-10" />
        </label>
      </div>
      <Tabs value={view} onChange={(v) => { setView(v); setSel(new Set()); }} label="Application status" layoutId="apps-tabs"
        items={[{ value: 'pending', label: 'To review', count: counts.pending }, { value: 'approved', label: 'Approved', count: counts.approved }, { value: 'rejected', label: 'Declined', count: counts.rejected }]} />

      <AnimatePresence>
        {sel.size > 0 && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="sticky top-2 z-20 mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-champagne/40 bg-surface/95 p-3 shadow-lg backdrop-blur">
            <span className="text-sm font-bold text-ink">{sel.size} selected</span>
            <Button size="sm" variant="lime" icon={<Send className="h-4 w-4" />} onClick={() => act([...sel], 'approved')}>Approve & invite</Button>
            <Button size="sm" variant="secondary" icon={<X className="h-4 w-4" />} onClick={() => act([...sel], 'rejected')}>Decline</Button>
            <button type="button" className="ml-auto text-sm font-semibold text-muted hover:text-ink" onClick={() => setSel(new Set())}>Clear</button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-4 overflow-hidden rounded-[22px] border border-ink/10 bg-surface/80">
        {list.length === 0 ? (
          <EmptyState icon={Inbox} title={view === 'pending' ? 'Inbox zero' : 'Nothing here'} message={view === 'pending' ? 'No applications are waiting. New ones appear here as visitors apply on your public event pages.' : 'No applications in this state.'}
            action={appEvents[0] ? <Link to={`/events/${appEvents[0].slug}`} className="text-sm font-bold text-ink underline decoration-champagne/60 underline-offset-4">View a public event page</Link> : undefined} />
        ) : (
          <>
            {view === 'pending' && (
              <div className="flex items-center gap-3 border-b border-ink/10 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.14em] text-muted">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--c-champagne))]" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(list.map((r) => r.id)))} aria-label="Select all applications" />
                <span>Applicant</span>
              </div>
            )}
            <ul className="divide-y divide-ink/10">
              {page.visible.map((r) => {
                const u = userById.get(r.userId);
                const e = mine.find((x) => x.id === r.eventId);
                const isOpen = open === r.id;
                return (
                  <li key={r.id} className={cn('cv-row transition-colors', sel.has(r.id) && 'bg-champagne/[0.06]')}>
                    <div className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap">
                      {view === 'pending' && <input type="checkbox" className="h-4 w-4 shrink-0 accent-[rgb(var(--c-champagne))]" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${u?.name}`} />}
                      <Avatar name={u?.name ?? '?'} size={38} />
                      <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} className="min-w-0 flex-1 text-left" aria-expanded={isOpen}>
                        <span className="flex items-center gap-2"><span className="truncate font-bold text-ink">{u?.name}</span>{r.tier && r.tier !== 'general' && <span className="rounded-full bg-champagne/15 px-2 py-0.5 text-[0.65rem] font-bold uppercase text-gold-ink dark:text-champagne">{TIER_SHORT[r.tier]}</span>}</span>
                        <span className="block truncate text-[0.82rem] text-muted">{u?.jobTitle ? `${u.jobTitle}, ` : ''}{u?.department} · {eventId === 'all' ? `${e?.title} · ` : ''}applied {relTime(r.registeredAt)}</span>
                      </button>
                      <span className="hidden font-mono text-xs text-muted md:inline">{r.reference}</span>
                      {view === 'pending' ? (
                        <div className="flex shrink-0 gap-2">
                          <Button size="sm" variant="secondary" onClick={() => act([r.id], 'rejected')} aria-label={`Decline ${u?.name}`}><X className="h-4 w-4" /></Button>
                          <Button size="sm" variant="lime" icon={<Check className="h-4 w-4" />} onClick={() => act([r.id], 'approved')}>Approve</Button>
                        </div>
                      ) : (
                        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-bold', r.rsvp === 'declined' ? 'bg-ink/10 text-muted' : r.status === 'rejected' ? 'bg-danger/[0.12] text-danger' : r.rsvp === 'invited' ? 'bg-champagne/15 text-gold-ink dark:text-champagne' : 'bg-success/15 text-success')}>
                          {r.rsvp === 'declined' ? 'Guest declined' : r.status === 'rejected' ? 'Declined' : r.rsvp === 'invited' ? 'Invited · awaiting RSVP' : 'Confirmed'}
                        </span>
                      )}
                      <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} className="hidden h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-ink/5 sm:flex" aria-label={isOpen ? 'Hide details' : 'Show details'}><ChevronDown className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')} /></button>
                    </div>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <dl className="grid gap-4 border-t border-ink/10 bg-bg/30 px-4 py-4 text-sm sm:grid-cols-2 lg:grid-cols-4 sm:pl-[72px]">
                            <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Email</dt><dd className="mt-0.5 flex items-center gap-1.5 text-ink"><Mail className="h-3.5 w-3.5" aria-hidden />{u?.email}</dd></div>
                            <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Event</dt><dd className="mt-0.5 text-ink">{e?.title} · {e && fmtDate(e.date, 'MMM d')}</dd></div>
                            <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Needs</dt><dd className="mt-0.5 text-ink">{r.needs || '—'}</dd></div>
                            <div><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Capacity</dt><dd className="mt-0.5 text-ink">{e ? `${eventStats({ registrations: regs }, e).slotsLeft} places left` : '—'}</dd></div>
                            {r.note && <div className="sm:col-span-2 lg:col-span-4"><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Note</dt><dd className="mt-0.5 text-ink">“{r.note}”</dd></div>}
                            {r.answers && Object.entries(r.answers).map(([qq, a]) => <div key={qq} className="sm:col-span-2"><dt className="text-xs font-bold uppercase tracking-[0.12em] text-muted">{qq}</dt><dd className="mt-0.5 text-ink">{a || '—'}</dd></div>)}
                          </dl>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ul>
            <ShowMore shown={page.visible.length} total={page.total} step={page.step} onMore={page.more} label="applications" />
          </>
        )}
      </div>
      {mine.some((e) => e.access === 'invite') && <p className="mt-4 text-sm text-muted">Invite-only events don’t take applications — manage them under <Link to="/organizer/invitations" className="font-semibold text-ink underline decoration-champagne/60 underline-offset-4">Invitations & RSVP</Link>.</p>}
    </div>
  );
}
