import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellRing, Copy, Inbox, MailPlus, Plus, RotateCcw, Search, Send, Trash2, UserX, Salad } from 'lucide-react';
import { TIER_SHORT, type Invitation, type Registration, type TicketTier, type User } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { dietarySummary, hasAllergy } from '@/lib/dietary';
import { Modal } from '@/components/ui/Modal';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { useMyEvents, defaultEventId } from '@/lib/organizer';
import { eventStats } from '@/lib/selectors';
import { cn, relTime, fmtDate } from '@/lib/utils';
import { EventSelect } from './EventSelect';
import { useShowMore } from '@/hooks/useShowMore';
import { ShowMore } from '@/components/ui/ShowMore';
import { errorMessage } from '@/api';
import { loadWorkspace, settled } from '@/store/sync';

type St = 'invited' | 'opened' | 'accepted' | 'declined' | 'expired';
type Filter = 'all' | 'awaiting' | 'accepted' | 'declined' | 'expired';
const LABEL: Record<St, string> = { invited: 'Sent', opened: 'Opened', accepted: 'Confirmed', declined: 'Declined', expired: 'Expired' };
const TONE: Record<St, string> = {
  invited: 'bg-champagne/15 text-gold-ink dark:text-champagne', opened: 'bg-champagne/25 text-gold-ink dark:text-champagne', accepted: 'bg-success/15 text-success',
  declined: 'bg-ink/10 text-muted', expired: 'bg-warning/15 text-warning',
};

function statusOf(inv: Invitation, r: Registration): St {
  if (r.rsvp === 'declined') return 'declined';
  if (r.rsvp === 'accepted' || (r.rsvp === undefined && r.status === 'approved')) return 'accepted';
  if (new Date(inv.expiresAt).getTime() < Date.now()) return 'expired';
  return inv.openedAt ? 'opened' : 'invited';
}

async function refreshAfterSend() {
  try {
    await settled();
    await loadWorkspace();
    return true;
  } catch (error) {
    toast.error('Couldn’t confirm delivery status', errorMessage(error));
    return false;
  }
}

function latestMail(registrationId: string) {
  return useData.getState().outbox.filter((message) => message.registrationId === registrationId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

function reportDelivery(registrationIds: string[], label: string, previousMessageIds: Array<string | undefined> = []) {
  const outbox = useData.getState().outbox;
  const messages = registrationIds.map((id) => outbox
    .filter((message) => message.registrationId === id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0])
    .map((message, index) => message?.id === previousMessageIds[index] ? undefined : message);
  const sent = messages.filter((message) => message?.deliveryStatus === 'sent').length;
  const failed = messages.filter((message) => message?.deliveryStatus === 'failed');
  if (sent === registrationIds.length) {
    toast.success(label, `${sent} email${sent === 1 ? '' : 's'} sent.`);
  } else if (failed.length) {
    const missingSmtp = failed.some((message) => message?.deliveryError === 'smtp_not_configured');
    toast.error('Email not delivered', missingSmtp ? 'Configure SMTP on the backend, then resend.' : `${failed.length} email${failed.length === 1 ? '' : 's'} failed. Check backend SMTP settings and resend.`);
  } else if (messages.every((message) => !message)) {
    toast.error('Invitation was not saved', 'Refresh the invitation list and try again.');
  } else {
    toast.info('Invitation saved', 'Email delivery is still pending. Check the invitation status before retrying.');
  }
}

/**
 * Invitations & RSVP — every private link for an event, its state (sent → opened → confirmed/declined),
 * reminders, fresh links, revocation and direct invites by name + email. Each email carries a
 * single-guest RSVP link; delivery is handled by the server.
 */
export default function Invitations() {
  const me = useCurrentUser()!;
  const mine = useMyEvents();
  const [sp, setSp] = useSearchParams();
  const live = mine.filter((e) => e.status !== 'cancelled');
  const eventId = sp.get('event') && live.some((e) => e.id === sp.get('event')) ? sp.get('event')! : defaultEventId(live);
  const event = live.find((e) => e.id === eventId);
  const s = useData();
  const issue = useData((x) => x.issueInvitation);
  const revoke = useData((x) => x.revokeInvitation);
  const statusParam = sp.get('status');
  const [filter, setFilter] = useState<Filter>(statusParam === 'invited' ? 'awaiting' : statusParam === 'accepted' ? 'accepted' : 'all');
  const [q, setQ] = useState('');
  const [inviteOpen, setInviteOpen] = useState(sp.get('invite') === '1');

  useEffect(() => { if (sp.get('invite') === '1') { const n = new URLSearchParams(sp); n.delete('invite'); setSp(n, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    if (!event) return [];
    return s.invitations.filter((i) => i.eventId === event.id && !i.revokedAt).map((inv) => {
      const r = s.registrations.find((x) => x.id === inv.registrationId);
      const g = s.users.find((u) => u.id === inv.guestId);
      const mail = s.outbox.filter((message) => message.registrationId === inv.registrationId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return r && g ? { inv, r, g, st: statusOf(inv, r), mail } : null;
    }).filter(Boolean as unknown as <T>(x: T | null) => x is T).sort((a, b) => b.inv.issuedAt.localeCompare(a.inv.issuedAt));
  }, [s.invitations, s.registrations, s.users, s.outbox, event]);

  const count = (f: Filter) => rows.filter((x) => match(f, x.st)).length;
  const shown = rows.filter((x) => match(filter, x.st)).filter((x) => !q || `${x.g.name} ${x.g.email} ${x.r.reference}`.toLowerCase().includes(q.toLowerCase()));
  // Perf (round 9, approved): render 50 guests at a time; a new event / filter / search starts at the top again.
  const page = useShowMore(shown, `${eventId}|${filter}|${q}`);
  const awaiting = rows.filter((x) => x.st === 'invited' || x.st === 'opened' || x.st === 'expired');
  const stats = event ? eventStats(s, event) : null;

  const send = async (r: Registration, g: User, kind: 'invitation' | 'reminder' | 'link_resent') => {
    const previousMessageId = latestMail(r.id)?.id;
    const res = issue(r.id, me.id, kind);
    if (!res.ok) return toast.error('Couldn’t send', res.reason);
    if (!(await refreshAfterSend())) return;
    reportDelivery([r.id], kind === 'reminder' ? `Reminder for ${g.name}` : kind === 'link_resent' ? `Fresh link for ${g.name}` : `Invitation for ${g.name}`, [previousMessageId]);
  };
  const doRevoke = async (inv: Invitation, g: User) => {
    const ok = await confirm({ title: `Revoke ${g.name}’s invitation?`, message: 'Their link stops working immediately, their place is released and any table seat is cleared. You can re-invite them later.', confirmLabel: 'Revoke', tone: 'danger' });
    if (!ok) return;
    revoke(inv.id, me.id);
    toast.success('Invitation revoked');
  };
  const remindAll = async () => {
    const ok = await confirm({ title: `Remind ${awaiting.length} guests?`, message: 'Each receives a fresh RSVP link; older links stop working.', confirmLabel: 'Send reminders' });
    if (!ok) return;
    const previousMessageIds = awaiting.map((x) => latestMail(x.r.id)?.id);
    const sent = awaiting.filter((x) => issue(x.r.id, me.id, 'reminder').ok);
    if (!sent.length) return;
    if (!(await refreshAfterSend())) return;
    reportDelivery(sent.map((x) => x.r.id), `${sent.length} reminder${sent.length === 1 ? '' : 's'}`, sent.map((x) => previousMessageIds[awaiting.indexOf(x)]));
  };

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader eyebrow="Guests" title="Invitations & RSVP" description="Every guest gets a private link to confirm or decline — no account needed. Confirmed guests receive their pass and table number."
        actions={<Button variant="lime" icon={<MailPlus className="h-4 w-4" />} onClick={() => setInviteOpen(true)} disabled={!event}>Invite guests</Button>} />

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <EventSelect events={live} value={eventId ?? ''} onChange={(v) => setSp({ event: v })} />
        {event && <span className={cn('inline-flex h-9 items-center rounded-full px-3 text-xs font-bold', event.access === 'invite' ? 'bg-champagne/15 text-gold-ink dark:text-champagne' : 'bg-sage/20 text-forest dark:text-sage')}>{event.access === 'invite' ? 'Invite only — not public to apply' : 'Applications open — approvals send invitations'}</span>}
        <label className="relative lg:ml-auto lg:w-72">
          <span className="sr-only">Search guests</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search guests" className="input h-11 w-full pl-10" />
        </label>
      </div>

      {event && stats && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { k: 'Invitations', v: rows.length },
            { k: 'Confirmed', v: stats.confirmed, sub: `of ${event.maxParticipants} places` },
            { k: 'Awaiting reply', v: awaiting.length },
            { k: 'Declined', v: count('declined') },
          ].map((t) => (
            <div key={t.k} className="rounded-2xl border border-ink/10 bg-surface/80 p-4">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{t.k}</p>
              <p className="mt-1 font-display text-3xl text-ink">{t.v}{t.sub && <span className="ml-1 font-sans text-xs font-semibold text-muted">{t.sub}</span>}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by RSVP status">
        {([['all', 'All'], ['awaiting', 'Awaiting'], ['accepted', 'Confirmed'], ['declined', 'Declined'], ['expired', 'Expired']] as [Filter, string][]).map(([f, l]) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
            className={cn('h-9 rounded-full border px-3.5 text-sm font-semibold transition', filter === f ? 'border-champagne bg-champagne/15 text-ink' : 'border-ink/[0.12] text-muted hover:border-ink/25 hover:text-ink')}>
            {l} <span className="ml-1 text-xs opacity-70">{count(f)}</span>
          </button>
        ))}
        {awaiting.length > 0 && <Button size="sm" variant="secondary" className="ml-auto" icon={<BellRing className="h-4 w-4" />} onClick={remindAll}>Remind all awaiting</Button>}
      </div>

      <div className="overflow-hidden rounded-[22px] border border-ink/10 bg-surface/80">
        {!event ? <EmptyState icon={Inbox} title="No events yet" message="Create an event first, then invite guests to it." action={<Link to="/organizer/events/new" className="text-sm font-bold text-ink underline decoration-champagne/60 underline-offset-4">Create an event</Link>} />
          : shown.length === 0 ? <EmptyState icon={Send} title={rows.length ? 'No guests match' : 'No invitations yet'} message={rows.length ? 'Try another filter or search.' : event.access === 'invite' ? 'Invite guests by name and email — each receives a private RSVP link.' : 'Invitations are sent when you approve applications, or invite people directly.'}
            action={!rows.length ? <Button size="sm" variant="lime" icon={<Plus className="h-4 w-4" />} onClick={() => setInviteOpen(true)}>Invite guests</Button> : undefined} />
          : (<>
            <ul className="divide-y divide-ink/10">
              {page.visible.map(({ inv, r, g, st, mail }) => {
                const table = r.tableId ? s.tables.find((t) => t.id === r.tableId) : undefined;
                const emailStatus = mail?.deliveryStatus === 'sent' ? `email sent ${relTime(mail.createdAt)}`
                  : mail?.deliveryStatus === 'failed' ? mail.deliveryError === 'smtp_not_configured' ? 'email not delivered · SMTP not configured' : 'email delivery failed'
                  : mail?.deliveryStatus === 'queued' ? 'email queued' : `sent ${relTime(inv.issuedAt)}`;
                return (
                  <li key={inv.id} className="cv-row flex flex-wrap items-center gap-3 px-4 py-3.5 sm:flex-nowrap">
                    <Avatar name={g.name} size={38} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2"><span className="truncate font-bold text-ink">{g.name}</span>
                        {r.tier && r.tier !== 'general' && <span className="rounded-full bg-champagne/15 px-2 py-0.5 text-[0.65rem] font-bold uppercase text-gold-ink dark:text-champagne">{TIER_SHORT[r.tier]}</span>}
                        <span className="text-[0.7rem] font-semibold text-muted">{inv.direct ? 'Direct invite' : inv.migrated ? 'Registered' : 'Approved application'}</span></p>
                      <p className="truncate text-[0.82rem] text-muted">{g.email} · {st === 'accepted' && inv.respondedAt ? `confirmed ${relTime(inv.respondedAt)}` : st === 'declined' && inv.respondedAt ? `declined ${relTime(inv.respondedAt)}` : st === 'opened' && inv.openedAt ? `opened ${relTime(inv.openedAt)}` : `${emailStatus}${inv.sendCount > 1 ? ` · ${inv.sendCount}×` : ''}`}{st === 'invited' || st === 'opened' ? ` · expires ${fmtDate(inv.expiresAt, 'MMM d')}` : ''}{table ? ` · ${table.name}` : ''}</p>
                      {st === 'accepted' && r.dietary && (
                        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.78rem] text-ink/80" data-testid="guest-dietary">
                          <Salad className="h-3.5 w-3.5 shrink-0 text-gold dark:text-champagne" aria-label="Food preferences" />
                          <span className={cn('truncate', hasAllergy(r.dietary) && 'font-semibold')}>{dietarySummary(r.dietary)}</span>
                        </p>
                      )}
                    </div>
                    <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-bold', TONE[st])}>{LABEL[st]}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {(st === 'invited' || st === 'opened' || st === 'expired') && <IconBtn label={`Send ${g.name} a reminder`} onClick={() => send(r, g, 'reminder')}><BellRing className="h-4 w-4" /></IconBtn>}
                      {st === 'accepted' && <IconBtn label={`Send ${g.name} a fresh link`} onClick={() => send(r, g, 'link_resent')}><Copy className="h-4 w-4" /></IconBtn>}
                      {st === 'declined' && <IconBtn label={`Re-invite ${g.name}`} onClick={() => send(r, g, 'invitation')}><RotateCcw className="h-4 w-4" /></IconBtn>}
                      {st !== 'declined' && <IconBtn label={`Revoke ${g.name}’s invitation`} danger onClick={() => doRevoke(inv, g)}><UserX className="h-4 w-4" /></IconBtn>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <ShowMore shown={page.visible.length} total={page.total} step={page.step} onMore={page.more} label="guests" />
          </>)}
      </div>

      {event && <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} eventId={event.id} eventTitle={event.title} />}
    </div>
  );
}

function match(f: Filter, st: St) {
  return f === 'all' ? true : f === 'awaiting' ? st === 'invited' || st === 'opened' : f === 'accepted' ? st === 'accepted' : f === 'declined' ? st === 'declined' : st === 'expired';
}

function IconBtn({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return <button type="button" onClick={onClick} aria-label={label} title={label} className={cn('flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-ink/5', danger ? 'hover:text-danger' : 'hover:text-ink')}>{children}</button>;
}

type Row = { name: string; email: string; tier: TicketTier };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function InviteModal({ open, onClose, eventId, eventTitle }: { open: boolean; onClose: () => void; eventId: string; eventTitle: string }) {
  const me = useCurrentUser()!;
  const inviteGuests = useData((s) => s.inviteGuests);
  const [rows, setRows] = useState<Row[]>([{ name: '', email: '', tier: 'general' }]);
  const [paste, setPaste] = useState('');
  const [mode, setMode] = useState<'form' | 'paste'>('form');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: number; skipped: { email: string; reason: string }[] } | null>(null);

  useEffect(() => { if (open) { setRows([{ name: '', email: '', tier: 'general' }]); setPaste(''); setTried(false); setResult(null); setMode('form'); } }, [open]);

  const parsed: Row[] = mode === 'form' ? rows.filter((r) => r.email.trim() || r.name.trim()) : paste.split(/\n|;/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(.*?)[\s,]*<?([^\s<>,]+@[^\s<>,]+)>?$/);
    return m ? { name: m[1].replace(/^"|"$/g, '').trim(), email: m[2], tier: 'general' as TicketTier } : { name: l, email: '', tier: 'general' as TicketTier };
  });
  const invalid = parsed.filter((r) => !EMAIL.test(r.email.trim()));

  const submit = async () => {
    setTried(true);
    if (!parsed.length || invalid.length) return;
    setSending(true);
    const res = inviteGuests(eventId, parsed, me.id);
    setResult(res);
    const refreshed = await refreshAfterSend();
    setSending(false);
    if (res.sent && refreshed) reportDelivery(res.created.map((guest) => guest.registrationId), `${res.sent} invitation${res.sent === 1 ? '' : 's'}`);
    if (!res.skipped.length) onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Invite guests" description={`Each guest receives a private RSVP link for ${eventTitle}. No account needed.`} size="lg"
      footer={<><Button variant="secondary" onClick={onClose} disabled={sending}>Cancel</Button><Button variant="lime" icon={<Send className="h-4 w-4" />} onClick={submit} disabled={sending}>{sending ? 'Sending…' : `Send ${parsed.length > 1 ? `${parsed.length} invitations` : 'invitation'}`}</Button></>}>
      <div className="mb-4 inline-flex rounded-full border border-ink/[0.12] p-1" role="tablist" aria-label="Entry mode">
        {(['form', 'paste'] as const).map((m) => <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => setMode(m)} className={cn('h-8 rounded-full px-4 text-sm font-semibold transition', mode === m ? 'bg-champagne text-forest' : 'text-muted hover:text-ink')}>{m === 'form' ? 'One by one' : 'Paste a list'}</button>)}
      </div>
      {mode === 'form' ? (
        <div className="space-y-3">
          {rows.map((r, i) => {
            const bad = tried && (r.email.trim() || r.name.trim()) && !EMAIL.test(r.email.trim());
            return (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1.3fr_auto_auto] sm:items-end">
                <Field label="Name" htmlFor={`inv-n-${i}`}><Input id={`inv-n-${i}`} value={r.name} placeholder="Alex Rivera" onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></Field>
                <Field label="Email" htmlFor={`inv-e-${i}`} required error={bad ? 'Enter a valid email' : undefined}><Input id={`inv-e-${i}`} type="email" invalid={!!bad} value={r.email} placeholder="alex@example.com" onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, email: e.target.value } : y)))} /></Field>
                <Field label="Ticket" htmlFor={`inv-t-${i}`}>
                  <select id={`inv-t-${i}`} className="input h-11" value={r.tier} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, tier: e.target.value as TicketTier } : y)))}>
                    {(Object.keys(TIER_SHORT) as TicketTier[]).map((t) => <option key={t} value={t}>{TIER_SHORT[t]}</option>)}
                  </select>
                </Field>
                <button type="button" disabled={rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="mb-1 flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-danger disabled:opacity-30" aria-label={`Remove guest ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            );
          })}
          <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setRows((x) => [...x, { name: '', email: '', tier: 'general' }])}>Add another</Button>
        </div>
      ) : (
        <Field label="Guests — one per line" htmlFor="inv-paste" hint={'Format: Name <email@example.com> or just the email address.'} error={tried && invalid.length ? `${invalid.length} line${invalid.length > 1 ? 's have' : ' has'} no valid email: ${invalid.slice(0, 2).map((r) => r.name || '(empty)').join(', ')}` : undefined}>
          <Textarea id="inv-paste" rows={7} value={paste} invalid={tried && invalid.length > 0} onChange={(e) => setPaste(e.target.value)} placeholder={'Alex Rivera <alex@example.com>\nsam.lee@example.com'} />
        </Field>
      )}
      {tried && !parsed.length && <p className="mt-3 text-sm font-semibold text-danger" role="alert">Add at least one guest.</p>}
      {result && result.skipped.length > 0 && (
        <div className="mt-4 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm" role="status">
          <p className="font-bold text-ink">{result.sent ? `${result.sent} invitations created. ` : ''}{result.skipped.length} couldn’t be invited:</p>
          <ul className="mt-1.5 space-y-0.5 text-muted">{result.skipped.map((x) => <li key={x.email}><strong className="text-ink">{x.email}</strong> — {x.reason}</li>)}</ul>
        </div>
      )}
    </Modal>
  );
}
