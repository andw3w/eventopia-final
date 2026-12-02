import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, Info, Search, ShieldCheck } from 'lucide-react';
import { TIER_LABEL } from '@/types';
import { useData } from '@/store/data';
import { loadStatus } from '@/store/sync';
import { useSeo } from '@/hooks/useSeo';
import { PublicLayout } from '@/components/public/PublicLayout';
import { Field, Input } from '@/components/ui/Field';
import { Button, ButtonLink } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Badge';
import { Stepper, type Step } from '@/components/ui/Flow';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { lookupApplication, lookupCooldown, normalizeReference, recordLookup, type PublicStatus, type StatusView } from '@/lib/publicEvents';
import { fmtDate, fmtDateTime, timeRange } from '@/lib/utils';

const NEUTRAL = 'If the details match an application, you’ll see its status here. Check the reference in your confirmation email and use the same email address you applied with.';

const HEADLINE: Record<PublicStatus, string> = {
  under_review: 'Your application is with the organizer',
  approved: 'You’ve been approved',
  invited: 'Your invitation is waiting',
  accepted: 'You’re on the guest list',
  declined: 'You’ve let the organizer know you can’t attend',
  expired: 'Your invitation has expired',
  revoked: 'This invitation is no longer valid',
  rejected: 'Thank you for applying',
  withdrawn: 'You withdrew this application',
  checked_in: 'Welcome — you’re checked in',
};

function body(v: StatusView): string {
  switch (v.status) {
    case 'under_review': return 'Every application is reviewed by a person. You’ll get an email as soon as there’s a decision.';
    case 'approved': return 'Your private RSVP invitation is on its way to your inbox. Use the link in it to confirm your place.';
    case 'invited': return `Your RSVP invitation was sent${v.invitation ? ` on ${fmtDate(v.invitation.issuedAt.slice(0, 10), 'MMM d')}` : ''}. Open the link in that email to accept or decline${v.invitation ? ` before ${fmtDateTime(v.invitation.expiresAt)}` : ''}.`;
    case 'accepted': return 'Your place is confirmed. Your pass and arrival details are behind the private link in your invitation email.';
    case 'declined': return 'Thanks for letting the organizer know. If your plans change, reply to your invitation email.';
    case 'expired': return 'The RSVP window closed before a reply was received. Contact the organizer if you’d still like to attend.';
    case 'revoked': return 'The organizer has withdrawn this invitation. Contact them if you think this is a mistake.';
    case 'rejected': return 'The organizer wasn’t able to offer you a place at this event — demand often outstrips the room. We’d love to see you at another evening this season.';
    case 'withdrawn': return 'This application is no longer active. You’re welcome to apply again while applications are open.';
    case 'checked_in': return 'Enjoy the evening.';
  }
}

function steps(s: PublicStatus): Step[] {
  const order = ['Received', 'Under review', 'Approved', 'Invitation sent', 'RSVP'];
  const reached: Record<PublicStatus, number> = { under_review: 1, approved: 3, invited: 4, accepted: 5, checked_in: 5, declined: 5, expired: 4, revoked: 4, rejected: 2, withdrawn: 1 };
  const n = reached[s];
  return order.map((label, i) => {
    if (s === 'rejected' && i === 2) return { id: label, label: 'Not offered a place', state: 'blocked' };
    if (s === 'withdrawn' && i === 1) return { id: label, label: 'Withdrawn', state: 'blocked' };
    if ((s === 'expired' || s === 'revoked') && i === 4) return { id: label, label: s === 'expired' ? 'RSVP expired' : 'Invitation withdrawn', state: 'blocked' };
    if (s === 'declined' && i === 4) return { id: label, label: 'Not attending', state: 'done' };
    if (i === 4 && (s === 'accepted' || s === 'checked_in')) return { id: label, label: s === 'checked_in' ? 'Checked in' : 'Attending', state: 'done' };
    const state: Step['state'] = i < n ? 'done' : i === n && !['rejected', 'withdrawn'].includes(s) ? 'current' : (s === 'rejected' || s === 'withdrawn') ? 'blocked' : 'upcoming';
    return { id: label, label, state };
  });
}

export default function PublicStatus() {
  useSeo({ title: 'Check your application', index: false });
  const [sp] = useSearchParams();
  const [ref, setRef] = useState(sp.get('ref') ?? '');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<{ ref?: string; email?: string }>({});
  const [query, setQuery] = useState<{ ref: string; email: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  const registrations = useData((s) => s.registrations);
  const users = useData((s) => s.users);
  const invitations = useData((s) => s.invitations);
  const events = useData((s) => s.events);
  const venues = useData((s) => s.venues);
  const cancelRegistration = useData((s) => s.cancelRegistration);
  // Live view: recomputed from the store so a decision made elsewhere shows up without another lookup.
  const view = query ? lookupApplication({ registrations, users, invitations }, query.ref, query.email) : null;
  const event = view ? events.find((e) => e.id === view.eventId) : undefined;
  const venue = event ? venues.find((v) => v.id === event.venueId) : undefined;

  useEffect(() => { if (sp.get('ref')) emailRef.current?.focus(); }, [sp]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!/^EVT-[A-Z0-9]{6}$/.test(normalizeReference(ref))) errs.ref = 'References look like EVT-7K2Q9M.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = 'Enter the email address you applied with.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const wait = lookupCooldown();
    if (wait > 0) { setQuery(null); setNotice(`Too many lookups in a short time. Please try again in ${wait} second${wait === 1 ? '' : 's'}.`); return; }
    recordLookup();
    setBusy(true);
    const q = { ref: normalizeReference(ref), email: email.trim() };
    await Promise.all([loadStatus(q.ref, q.email), new Promise((r) => setTimeout(r, 450))]); // equal delay for hits and misses
    setBusy(false);
    const s = useData.getState();
    const found = lookupApplication({ registrations: s.registrations, users: s.users, invitations: s.invitations }, q.ref, q.email);
    setQuery(found ? q : null);
    setNotice(found ? null : NEUTRAL);
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  const withdraw = async () => {
    if (!view || !event) return;
    const reg = registrations.find((r) => r.id === view.registrationId);
    if (!reg) return;
    if (!(await confirm({ title: 'Withdraw your application?', message: `The organizer of “${event.title}” will be told you no longer wish to attend.`, confirmLabel: 'Withdraw', tone: 'danger' }))) return;
    cancelRegistration(reg.id, reg.userId);
    toast.info('Application withdrawn');
  };

  return (
    <PublicLayout>
      <div className="mx-auto max-w-[760px] px-4 pt-10 sm:px-6 sm:pt-14">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-ink dark:text-champagne">Guests</p>
        <h1 className="mt-2 font-display text-[clamp(2rem,4.4vw,3rem)] font-semibold leading-tight">Check your application</h1>
        <p className="mt-2 text-muted">Enter the reference from your confirmation email and the email address you applied with.</p>

        <form onSubmit={submit} noValidate className="mt-8 grid gap-4 rounded-[1.25rem] border border-line bg-surface p-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-start sm:p-6">
          <Field label="Reference" htmlFor="st-ref" error={errors.ref}><Input id="st-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="EVT-7K2Q9M" autoCapitalize="characters" spellCheck={false} className="font-mono uppercase" /></Field>
          <Field label="Email" htmlFor="st-email" error={errors.email}><Input placeholder="you@example.com" ref={emailRef} id="st-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" spellCheck={false} /></Field>
          <Button type="submit" loading={busy} loadingText="Checking…" className="sm:mt-[1.6rem]" icon={<Search className="h-4 w-4" aria-hidden />}>Check status</Button>
        </form>

        <div ref={resultRef} tabIndex={-1} aria-live="polite" className="mt-8 outline-none">
          {notice && (
            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface2/70 p-4 text-sm">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
              <p>{notice}</p>
            </div>
          )}

          {view && event && (
            <section aria-labelledby="st-h" className="rounded-[1.25rem] border border-line bg-surface p-5 sm:p-7" data-testid="status-result">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={view.status} />
                <span className="font-mono text-xs text-muted">{view.reference}</span>
              </div>
              <h2 id="st-h" className="mt-3 font-display text-2xl font-semibold">{HEADLINE[view.status]}{view.status === 'under_review' || view.status === 'approved' ? `, ${view.firstName}` : ''}</h2>
              <p className="mt-2 max-w-prose text-muted">{body(view)}</p>

              <div className="mt-5 flex items-start gap-3 rounded-xl bg-surface2/70 p-4">
                <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-forest dark:text-champagne" aria-hidden />
                <div className="min-w-0 text-sm">
                  <Link to={`/events/${event.slug}`} className="font-semibold hover:underline">{event.title}</Link>
                  <p className="text-muted">{fmtDate(event.date, 'EEEE, MMMM d')} · {timeRange(event.startTime, event.endTime)}{venue ? ` · ${venue.name}` : ''}</p>
                  {view.tier && <p className="text-muted">{TIER_LABEL[view.tier]}</p>}
                  {event.status === 'cancelled' && <p className="mt-1 font-semibold text-danger">This event has been cancelled.</p>}
                </div>
              </div>

              <Stepper steps={steps(view.status)} orientation="vertical" className="mt-7" label="Application timeline" />
              <p className="mt-2 text-xs text-muted">Submitted {fmtDateTime(view.submittedAt)}{view.decidedAt && view.status !== 'under_review' ? ` · updated ${fmtDateTime(view.decidedAt)}` : ''}</p>

              <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5">
                {view.status === 'rejected' || view.status === 'withdrawn' ? <ButtonLink to="/events">Browse other events</ButtonLink> : <ButtonLink to={`/events/${event.slug}`} variant="secondary">View event</ButtonLink>}
                {(view.status === 'under_review' || view.status === 'approved') && event.status === 'published' && <Button variant="ghost" onClick={withdraw}>Withdraw application</Button>}
              </div>
            </section>
          )}
        </div>

        <p className="mt-8 flex items-start gap-2 text-xs text-muted"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />For your privacy we show the same message whether or not details match, and limit lookups to five a minute.</p>
      </div>
    </PublicLayout>
  );
}
