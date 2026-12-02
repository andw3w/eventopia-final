import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, Check, Clock, Crown, Hourglass, KeyRound, MapPin, Pencil, ShieldAlert, Ticket, Utensils, X } from 'lucide-react';
import { TIER_LABEL } from '@/types';
import { useData } from '@/store/data';
import type { InviteError, InviteLookup } from '@/store/workflow';
import { useSeo } from '@/hooks/useSeo';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { EventPoster } from '@/components/event/EventPoster';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { fmtDate, timeRange, cn, sleep } from '@/lib/utils';
import { GuestLoading, GuestShell, Ornament, useBranding } from './GuestShell';
import { CompanyLogo, showsIn } from '@/components/guest/CompanyLogo';
import { DietaryForm } from '@/components/guest/DietaryForm';
import { dietarySummary, draftOf, isBlank, type DietaryDraft } from '@/lib/dietary';
import { loadGuest, settled, useGuestData } from '@/store/sync';

const ease = [0.22, 1, 0.36, 1] as const;

/**
 * /rsvp/:token — the guest opens their private invitation. No account: the 256-bit token in the link
 * is the authorization (only its hash is stored). Confirm → a registration with pass, schedule and
 * table; decline → the place is released. Designed states for invalid, expired, revoked, cancelled.
 */
export default function Rsvp() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const ready = useGuestData(token);
  const lookupInvitation = useData((s) => s.lookupInvitation);
  const respondInvitation = useData((s) => s.respondInvitation);
  const updateDietary = useData((s) => s.updateDietary);
  const branding = useBranding();
  const { hash } = useLocation();
  // re-run the lookup whenever the stored data changes (e.g. organizer revokes in another tab)
  const invitations = useData((s) => s.invitations);
  const registrations = useData((s) => s.registrations);
  const venues = useData((s) => s.venues);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view: InviteLookup = useMemo(() => lookupInvitation(token), [token, invitations, registrations, lookupInvitation]);
  useEffect(() => { if (ready) lookupInvitation(token, true); }, [token, ready, lookupInvitation]); // records "opened" once
  const [busy, setBusy] = useState<'accepted' | 'declined' | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const reduced = useReducedMotionPref();
  // Food preferences: a draft while replying, and an editor for confirmed guests (#food opens it directly).
  const saved = view.ok ? view.registration.dietary : undefined;
  const [food, setFood] = useState<DietaryDraft>(() => draftOf(saved));
  const [editingFood, setEditingFood] = useState(hash === '#food');
  const [savingFood, setSavingFood] = useState(false);
  useEffect(() => { if (!editingFood) setFood(draftOf(saved)); }, [saved, editingFood]);
  useEffect(() => { if (ready && hash === '#food') document.getElementById('food')?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }); }, [ready, hash, reduced]);
  useSeo({ title: view.ok ? `Your invitation — ${view.event.title}` : 'Your invitation', index: false });

  if (!ready) return <GuestLoading />;
  if (!view.ok) return <GuestShell event={view.event}><InviteProblem error={view.error} eventTitle={view.event?.title} /></GuestShell>;

  const { event: e, guest: g, registration: r, invitation: inv } = view;
  const venue = venues.find((v) => v.id === e.venueId);
  const state = r.rsvp === 'accepted' ? 'accepted' : r.rsvp === 'declined' ? 'declined' : 'pending';
  const first = g.name.split(' ')[0];

  const answer = async (response: 'accepted' | 'declined') => {
    if (response === 'declined') {
      const ok = await confirm({ title: 'Decline this invitation?', message: `${e.organizerName} will be told you can’t attend and your place will be offered to someone else.`, confirmLabel: 'Decline invitation', tone: 'danger' });
      if (!ok) return;
    }
    setBusy(response);
    await sleep(reduced ? 0 : 650);
    const res = respondInvitation(token, response, response === 'accepted' && !isBlank(food) ? food : undefined);
    if (!res.ok) { setBusy(null); toast.error('We couldn’t record your reply', res.error === 'expired' ? 'This invitation has expired.' : 'Please refresh and try again.'); return; }
    await settled();
    const refreshed = await loadGuest(token);
    const persisted = useData.getState().lookupInvitation(token);
    setBusy(null);
    if (!refreshed || !persisted.ok || persisted.registration.rsvp !== response) {
      toast.error('We couldn’t verify your reply', 'Please check your connection and try again. Your RSVP is confirmed only after it is saved.');
      return;
    }
    if (response === 'accepted') { setCelebrate(true); setEditingFood(false); toast.success('You’re confirmed', 'Your pass and event details are ready.'); }
    else toast.info('Thanks for letting us know', 'Your reply was sent to the organizer.');
  };

  const saveFood = async () => {
    setSavingFood(true);
    await sleep(reduced ? 0 : 350);
    const res = updateDietary(token, isBlank(food) ? null : food);
    setSavingFood(false);
    if (!res.ok) { toast.error('We couldn’t save your food preferences', res.error === 'past' ? 'The event has already started.' : 'Please refresh and try again.'); return; }
    setEditingFood(false);
    toast.success('Food preferences saved', `${e.organizerName} will see the update.`);
  };

  return (
    <GuestShell event={e}>
      <motion.article initial={reduced ? false : { opacity: 0, y: 30, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.9, ease }}
        className="glass glow-edge relative overflow-hidden rounded-[30px]" aria-labelledby="inv-title">
        <EventPoster event={e} size="lg" showTitle={false} priority className="h-52 sm:h-64" />
        <div className="relative px-6 pb-8 pt-7 text-center sm:px-12 sm:pb-10">
          {showsIn(branding, 'invitation') && <div className="mb-6 flex justify-center"><CompanyLogo branding={branding} where="invitation" /></div>}
          <p className="text-[0.72rem] font-bold uppercase tracking-[0.26em] text-gold-ink dark:text-champagne">{inv.direct ? 'A personal invitation' : 'Your application was accepted'}</p>
          <p className="mt-4 text-[1.05rem] text-muted">Dear {first},</p>
          <p className="mt-1 text-muted">{e.organizerName} requests the pleasure of your company at</p>
          <h1 id="inv-title" className="mx-auto mt-4 max-w-xl font-display text-[clamp(2rem,5.4vw,3.2rem)] leading-[1.04] tracking-[-0.015em] text-ink">{e.title}</h1>
          {e.tagline && <p className="mt-2 font-display text-lg italic text-gold-ink dark:text-champagne">{e.tagline}</p>}
          <Ornament className="my-7" />
          <dl className="mx-auto grid max-w-lg gap-3 text-left sm:grid-cols-2">
            <Info icon={CalendarDays} label="Date" value={fmtDate(e.date, 'EEEE, d MMMM yyyy')} />
            <Info icon={Clock} label="Time" value={timeRange(e.startTime, e.endTime)} />
            <Info icon={MapPin} label="Venue" value={venue ? `${venue.name}${venue.building ? ` · ${venue.building}` : ''}` : 'To be announced'} />
            <Info icon={r.tier === 'vip' ? Crown : Ticket} label="Your pass" value={TIER_LABEL[r.tier ?? 'general']} />
          </dl>

          <AnimatePresence mode="wait" initial={false}>
            {state === 'pending' && (
              <motion.div key="ask" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="mt-9">
                <DietaryForm value={food} onChange={setFood} idPrefix="rsvp-diet" host={e.organizerName} className="mx-auto mb-8 max-w-lg" />
                <p className="text-sm text-muted">Kindly reply by <strong className="text-ink">{fmtDate(inv.expiresAt.slice(0, 10), 'EEEE d MMMM')}</strong> <Countdown to={inv.expiresAt} /></p>
                <div className="mt-5 flex flex-col justify-center gap-3 xs:flex-row">
                  <button type="button" className="pill-champagne" onClick={() => answer('accepted')} disabled={!!busy} aria-busy={busy === 'accepted'}>
                    {busy === 'accepted' ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-forest/40 border-t-forest" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />}
                    {busy === 'accepted' ? 'Confirming…' : 'Joyfully accept'}
                  </button>
                  <button type="button" className="pill-outline" onClick={() => answer('declined')} disabled={!!busy}>
                    <X className="h-5 w-5" aria-hidden /> Regretfully decline
                  </button>
                </div>
              </motion.div>
            )}
            {state === 'accepted' && (
              <motion.div key="yes" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, ease }} className="relative mt-9" role="status">
                {celebrate && !reduced && <Sparkles />}
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success ring-1 ring-success/40"><Check className="h-8 w-8" aria-hidden /></span>
                <p className="mt-4 font-display text-2xl text-ink">You’re on the guest list.</p>
                <p className="mt-1 text-muted">Your QR pass, schedule{r.tableId ? ' and table' : ''} are ready on your event page.</p>
                <div className="mt-6 flex flex-col justify-center gap-3 xs:flex-row">
                  <button type="button" className="pill-champagne" onClick={() => navigate(`/guest/${token}`)}>Open my event page</button>
                  <button type="button" className="pill-outline" onClick={() => answer('declined')}>I can no longer attend</button>
                </div>
                <section id="food" className="mx-auto mt-8 max-w-lg scroll-mt-28 text-left" aria-labelledby="food-h">
                  {editingFood ? (
                    <>
                      <DietaryForm value={food} onChange={setFood} idPrefix="rsvp-diet-edit" host={e.organizerName} />
                      <div className="mt-4 flex flex-col justify-end gap-3 xs:flex-row">
                        <button type="button" className="pill-outline !h-11" onClick={() => { setEditingFood(false); setFood(draftOf(saved)); }} disabled={savingFood}>Cancel</button>
                        <button type="button" className="pill-champagne !h-11" onClick={saveFood} disabled={savingFood} aria-busy={savingFood}>{savingFood ? 'Saving…' : 'Save food preferences'}</button>
                      </div>
                      <h2 id="food-h" className="sr-only">Food preferences</h2>
                    </>
                  ) : (
                    <div className="flex items-start gap-3 rounded-2xl border border-ink/10 bg-bg/40 p-4" data-testid="dietary-summary">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/25 dark:text-champagne"><Utensils className="h-[18px] w-[18px]" aria-hidden /></span>
                      <div className="min-w-0 flex-1">
                        <h2 id="food-h" className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted">Food preferences</h2>
                        <p className="mt-0.5 font-semibold text-ink">{dietarySummary(saved) || 'None given yet'}</p>
                      </div>
                      <button type="button" onClick={() => setEditingFood(true)} className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-ink/[0.12] px-3 text-sm font-semibold text-ink transition hover:border-champagne">
                        <Pencil className="h-3.5 w-3.5" aria-hidden />{saved ? 'Edit' : 'Add'}
                      </button>
                    </div>
                  )}
                </section>
              </motion.div>
            )}
            {state === 'declined' && (
              <motion.div key="no" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-9" role="status">
                <p className="font-display text-2xl text-ink">We’ll miss you.</p>
                <p className="mx-auto mt-1 max-w-md text-muted">You declined on {fmtDate((inv.respondedAt ?? inv.issuedAt).slice(0, 10), 'd MMM')}. {new Date(inv.expiresAt).getTime() > Date.now() ? 'Changed your mind? You can still accept while the invitation is open.' : 'The RSVP window has now closed.'}</p>
                {new Date(inv.expiresAt).getTime() > Date.now() && (
                  <button type="button" className="pill-outline mt-6" onClick={() => answer('accepted')} disabled={!!busy}>{busy ? 'Confirming…' : 'Accept after all'}</button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.article>
      <p className="mt-6 text-center text-sm text-muted">
        Reference <span className="font-mono font-semibold text-ink">{r.reference}</span> · Questions? Contact {e.organizerName} at <a className="font-semibold text-ink underline decoration-champagne/50 underline-offset-4" href={`mailto:${e.organizerContact}`}>{e.organizerContact}</a>
      </p>
      <p className="mt-2 text-center text-sm"><Link to={`/events/${e.slug}`} className="font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">View the public event page</Link></p>
    </GuestShell>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-ink/10 bg-bg/40 px-4 py-3">
      <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-gold dark:text-champagne" aria-hidden />
      <div className="min-w-0"><dt className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted">{label}</dt><dd className="mt-0.5 font-semibold text-ink">{value}</dd></div>
    </div>
  );
}

function Countdown({ to }: { to: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const ms = new Date(to).getTime() - Date.now();
  if (ms <= 0) return null;
  const d = Math.floor(ms / 86400_000), h = Math.floor((ms % 86400_000) / 3600_000);
  return <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-champagne/[0.12] px-2 py-0.5 text-xs font-bold text-gold-ink dark:text-champagne"><Hourglass className="h-3 w-3" aria-hidden />{d ? `${d}d ${h}h left` : `${h}h left`}</span>;
}

/** Champagne sparkles burst once on acceptance (skipped under reduced motion). */
function Sparkles() {
  const bits = Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * Math.PI * 2, d: 70 + (i % 5) * 26, s: 4 + (i % 3) * 3 }));
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-8">
      {bits.map((b, i) => (
        <motion.span key={i} className={cn('absolute rounded-full', i % 3 ? 'bg-champagne' : 'bg-sage')} style={{ width: b.s, height: b.s }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }} animate={{ x: Math.cos(b.a) * b.d, y: Math.sin(b.a) * b.d, opacity: 0, scale: 1 }}
          transition={{ duration: 1.1, ease: 'easeOut', delay: (i % 4) * 0.03 }} />
      ))}
    </div>
  );
}

const PROBLEM: Record<InviteError, { title: string; body: string; icon: typeof KeyRound }> = {
  invalid: { title: 'This link isn’t valid', body: 'It may be incomplete, or a newer link was sent to you (each new link replaces the previous one). You can request a fresh link with your email and reference.', icon: KeyRound },
  revoked: { title: 'This invitation was withdrawn', body: 'The organizer has withdrawn this invitation. If you think this is a mistake, please contact them directly.', icon: ShieldAlert },
  expired: { title: 'This invitation has expired', body: 'The RSVP window closed before a reply was received. Contact the organizer if you would still like to attend — they can send a new invitation.', icon: Hourglass },
  cancelled: { title: 'This event was cancelled', body: 'We’re sorry — the organizer has cancelled this event. No further action is needed.', icon: ShieldAlert },
  past: { title: 'This event has already started', body: 'RSVPs close when doors open. If you have a confirmed place, your event page is still available through the link in your confirmation email.', icon: Clock },
};

export function InviteProblem({ error, eventTitle }: { error: InviteError; eventTitle?: string }) {
  const p = PROBLEM[error];
  return (
    <div className="glass mx-auto max-w-lg rounded-[28px] px-6 py-12 text-center sm:px-10" role="alert">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/30 dark:text-champagne"><p.icon className="h-6 w-6" aria-hidden /></span>
      <h1 className="mt-5 font-display text-3xl text-ink">{p.title}</h1>
      {eventTitle && <p className="mt-1 text-sm font-semibold text-muted">{eventTitle}</p>}
      <p className="mt-3 text-muted">{p.body}</p>
      <div className="mt-7 flex flex-col justify-center gap-3 xs:flex-row">
        <Link to="/guest/access" className="pill-champagne !h-12 !text-[0.95rem]">Get a fresh link</Link>
        <Link to="/events" className="pill-outline !h-12 !text-[0.95rem]">Browse events</Link>
      </div>
    </div>
  );
}

