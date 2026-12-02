import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Award, CalendarDays, CalendarPlus, CheckCircle2, Clock, Download, MapPin, MessageSquareHeart, Mic2, QrCode, Salad, Sparkles, Users, Utensils } from 'lucide-react';
import { useData } from '@/store/data';
import { useSeo } from '@/hooks/useSeo';
import { toast } from '@/store/toast';
import { PassCard } from '@/components/studio/PassCard';
import { Tabs } from '@/components/ui/Misc';
import { EvalFormView } from '@/pages/organizer/Evaluations';
import { isEligibleForCertificate } from '@/lib/selectors';
import { certDataFor, isCertificateReleased } from '@/lib/certs';
import { defaultGuestFeedbackForm } from '@/lib/evaluations';
import { downloadCertificate, downloadTicketPDF } from '@/lib/pdf';
import { ticketPayload } from '@/components/ui/QR';
import { eventIcs, statusOf } from '@/lib/publicEvents';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn, fmtDate, fmtTime, timeRange } from '@/lib/utils';
import { GuestLoading, GuestShell, useBranding } from './GuestShell';
import { CompanyLogo, showsIn } from '@/components/guest/CompanyLogo';
import { dietarySummary } from '@/lib/dietary';
import { settled, useGuestData } from '@/store/sync';
import { InviteProblem } from './Rsvp';

type Tab = 'overview' | 'schedule' | 'pass' | 'after';
const ease = [0.22, 1, 0.36, 1] as const;

/**
 * /guest/:token — the guest's private event page, reached from the confirmation email (same token as
 * the RSVP link). Event info, status, schedule, QR pass with table number, and — after the event —
 * feedback and certificate. Only confirmed RSVPs get here; anyone else is sent back to /rsvp/:token.
 */
export default function GuestHub() {
  const { token = '' } = useParams();
  const ready = useGuestData(token);
  const state = useData();
  const view = useMemo(() => state.lookupInvitation(token), [token, state]);
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const reduced = useReducedMotionPref();
  const branding = useBranding();
  useSeo({ title: view.ok ? `${view.event.title} — your event page` : 'Your event page', index: false });

  if (!ready) return <GuestLoading />;
  if (!view.ok) return <GuestShell event={view.event}><InviteProblem error={view.error} eventTitle={view.event?.title} /></GuestShell>;
  const { event: e, guest: g, registration: r, invitation: inv, table } = view;
  if (r.rsvp !== 'accepted' && !(r.rsvp === undefined && r.status === 'approved')) return <Navigate to={`/rsvp/${token}`} replace />;

  const venue = state.venues.find((v) => v.id === e.venueId);
  const sessions = state.sessions.filter((x) => x.eventId === e.id).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const status = statusOf(r, inv);
  const past = new Date(`${e.date}T${e.endTime}:00`).getTime() < Date.now();
  const form = state.evaluationForms.find((f) => f.eventId === e.id && f.published)
    ?? (!state.evaluationForms.some((f) => f.eventId === e.id) ? defaultGuestFeedbackForm(e.id, e.title) : undefined);
  const answered = !!form && state.evaluationResponses.some((x) => x.formId === form.id && x.userId === g.id);
  const cert = isEligibleForCertificate(state, r);
  const certificateReleased = isCertificateReleased(state, r);
  const tableMates = table ? state.registrations.filter((x) => x.tableId === table.id && x.id !== r.id && x.status === 'approved').length : 0;
  const daysTo = Math.ceil((new Date(`${e.date}T${e.startTime}:00`).getTime() - Date.now()) / 86400_000);

  const ics = () => {
    const blob = new Blob([eventIcs(e, venue, location.origin)], { type: 'text/calendar' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${e.slug}.ics`; a.click(); URL.revokeObjectURL(a.href);
    toast.success('Calendar file downloaded');
  };
  const passPdf = async () => {
    setBusy(true);
    await downloadTicketPDF({ participant: g.name, eventTitle: e.title, date: fmtDate(e.date, 'EEE, MMM d, yyyy'), time: timeRange(e.startTime, e.endTime), venue: venue?.name ?? '', code: r.ticketCode, payload: ticketPayload(r.id, r.ticketCode), status: table ? `Confirmed · ${table.name}` : 'Confirmed' } as Parameters<typeof downloadTicketPDF>[0]);
    setBusy(false);
  };
  const certPdf = async () => { const d = certDataFor(state, r); if (!d) return; setBusy(true); await downloadCertificate(d); setBusy(false); toast.success('Certificate downloaded'); };

  const tabs: { value: Tab; label: string }[] = [
    { value: 'overview', label: 'Overview' }, { value: 'schedule', label: 'Schedule' }, { value: 'pass', label: 'My pass' },
    ...(past || r.checkedInAt ? [{ value: 'after' as Tab, label: 'Feedback & certificate' }] : []),
  ];

  return (
    <GuestShell event={e} wide>
      <motion.header initial={reduced ? false : { opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }} className="text-center">
        {showsIn(branding, 'invitation') && <div className="mb-6 flex justify-center"><CompanyLogo branding={branding} where="invitation" /></div>}
        <span className={cn('inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.16em]', status === 'checked_in' ? 'bg-success/15 text-success' : 'bg-champagne/[0.12] text-gold-ink dark:text-champagne')}>
          <CheckCircle2 className="h-4 w-4" aria-hidden /> {status === 'checked_in' ? 'Checked in — welcome' : past ? 'Thank you for coming' : 'Confirmed guest'}
        </span>
        <h1 className="mx-auto mt-5 max-w-3xl font-display text-[clamp(2.1rem,5.6vw,3.8rem)] leading-[1.03] tracking-[-0.015em] text-ink">{e.title}</h1>
        <p className="mt-3 text-muted">Welcome, <strong className="text-ink">{g.name}</strong>{!past && daysTo >= 0 && <> · {daysTo === 0 ? 'it’s today!' : daysTo === 1 ? 'see you tomorrow' : `${daysTo} days to go`}</>}</p>
      </motion.header>

      <div className="mt-8 flex justify-center overflow-x-auto pb-1">
        <Tabs value={tab} onChange={setTab} items={tabs} label="Event page sections" layoutId="guest-tabs" />
      </div>

      <motion.section key={tab} initial={reduced ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="mt-8" aria-live="polite">
        {tab === 'overview' && (
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="glass rounded-[26px] p-6 sm:p-8">
              <h2 className="font-display text-2xl text-ink">The evening</h2>
              <p className="mt-3 whitespace-pre-line leading-relaxed text-muted">{e.description}</p>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                <Fact icon={CalendarDays} label="Date" value={fmtDate(e.date, 'EEEE, d MMMM yyyy')} />
                <Fact icon={Clock} label="Time" value={timeRange(e.startTime, e.endTime)} />
                <Fact icon={MapPin} label="Venue" value={venue ? `${venue.name} · ${venue.location}` : 'To be announced'} />
                <Fact icon={Utensils} label="Your table" value={table ? `${table.name}${tableMates ? ` · with ${tableMates} others` : ''}` : 'Seating is shared closer to the day'} />
                <Fact icon={Salad} label="Food preferences" value={dietarySummary(r.dietary) || 'None given'} className="sm:col-span-2"
                  action={!past && <Link to={`/rsvp/${token}#food`} className="ml-2 text-sm font-semibold text-gold-ink underline decoration-champagne/50 underline-offset-4 hover:text-ink dark:text-champagne">{r.dietary ? 'Update' : 'Add'}</Link>} />
              </dl>
              {e.requirements?.length > 0 && (
                <div className="mt-6 rounded-2xl border border-ink/10 bg-bg/30 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">Good to know</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink/85">{e.requirements.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              )}
            </div>
            <div className="space-y-5">
              <button type="button" onClick={() => setTab('pass')} className="glass glow-edge group flex w-full items-center gap-4 rounded-[26px] p-5 text-left transition hover:-translate-y-0.5">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-champagne text-forest"><QrCode className="h-7 w-7" aria-hidden /></span>
                <span><span className="block font-bold text-ink">Show my pass</span><span className="text-sm text-muted">QR code for check-in{table ? ` · ${table.name}` : ''}</span></span>
              </button>
              <div className="glass rounded-[26px] p-5">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted">Your RSVP</p>
                <ol className="mt-3 space-y-3 text-sm">
                  {[
                    [inv.direct ? 'Invited by the organizer' : 'Application approved', r.decidedAt ?? inv.issuedAt],
                    ['Invitation opened', inv.openedAt], ['You confirmed', inv.respondedAt], ['Checked in', r.checkedInAt],
                  ].map(([label, at]) => (
                    <li key={label} className="flex items-center gap-3">
                      <span className={cn('flex h-6 w-6 items-center justify-center rounded-full', at ? 'bg-success/15 text-success' : 'bg-ink/10 text-muted')}>{at ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}</span>
                      <span className={at ? 'font-semibold text-ink' : 'text-muted'}>{label}</span>
                      {at && <span className="ml-auto text-xs text-muted">{fmtDate(String(at).slice(0, 10), 'MMM d')}</span>}
                    </li>
                  ))}
                </ol>
              </div>
              <div className="grid gap-3 xs:grid-cols-2">
                <button type="button" onClick={ics} className="pill-ghost !h-12 justify-center"><CalendarPlus className="h-4 w-4" aria-hidden />Add to calendar</button>
                <Link to={`/rsvp/${token}`} className="pill-ghost !h-12 justify-center">Change my RSVP</Link>
              </div>
            </div>
          </div>
        )}

        {tab === 'schedule' && (
          <div className="glass rounded-[26px] p-6 sm:p-8">
            <h2 className="font-display text-2xl text-ink">Programme</h2>
            {sessions.length === 0 ? <p className="mt-3 text-muted">The detailed programme will appear here closer to the day.</p> : (
              <ol className="relative mt-6 space-y-1 border-l border-champagne/30 pl-6">
                {sessions.map((s) => (
                  <li key={s.id} className="relative pb-5">
                    <span className={cn('absolute -left-[31px] top-1.5 h-3 w-3 rounded-full ring-4 ring-bg', s.kind === 'break' || s.kind === 'dining' ? 'bg-sage' : 'bg-champagne')} aria-hidden />
                    <p className="font-mono text-xs font-semibold text-gold-ink dark:text-champagne">{e.days && e.days > 1 ? `${fmtDate(s.date, 'EEE')} · ` : ''}{fmtTime(s.startTime)} – {fmtTime(s.endTime)} · {s.track}</p>
                    <p className="mt-1 font-bold text-ink">{s.title}</p>
                    {s.speaker && s.kind !== 'break' && <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted"><Mic2 className="h-3.5 w-3.5" aria-hidden />{s.speaker}{s.speakerRole ? `, ${s.speakerRole}` : ''}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {tab === 'pass' && (
          <div className="mx-auto max-w-md">
            <PassCard reg={r} event={e} user={g} venue={venue} table={table?.name} qrSize={150} className="mx-auto" />
            <p className="mt-4 text-center text-sm text-muted">Show this QR code at the door. Brightness up helps the scanner.</p>
            <div className="mt-5 grid gap-3 xs:grid-cols-2">
              <button type="button" onClick={passPdf} disabled={busy} className="pill-champagne !h-12 !text-[0.95rem]"><Download className="h-4 w-4" aria-hidden />Save as PDF</button>
              <button type="button" onClick={ics} className="pill-outline !h-12 !text-[0.95rem]"><CalendarPlus className="h-4 w-4" aria-hidden />Calendar</button>
            </div>
          </div>
        )}

        {tab === 'after' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="glass rounded-[26px] p-6 sm:p-8">
              <h2 className="flex items-center gap-2 font-display text-2xl text-ink"><MessageSquareHeart className="h-6 w-6 text-gold dark:text-champagne" aria-hidden />Your feedback</h2>
              {!form ? <p className="mt-3 text-muted">The organizer hasn’t opened a feedback form for this event.</p>
                : answered ? <p className="mt-3 flex items-center gap-2 font-semibold text-success"><CheckCircle2 className="h-5 w-5" aria-hidden />Thank you — your feedback was sent.</p>
                  : !r.checkedInAt ? <p className="mt-3 text-muted">Feedback opens for guests who checked in at the event.</p>
                    : <div className="mt-4"><p className="mb-4 text-sm text-muted">{form.intro}</p><EvalFormView form={form} submitting={submittingFeedback} onSubmit={async (answers) => {
                      setSubmittingFeedback(true);
                      try {
                        state.submitEvaluation(form.id, g.id, answers);
                        await settled();
                        toast.success('Thank you for your feedback', 'The organizer has been notified.');
                      } catch (error) {
                        toast.error('Feedback could not be submitted', error instanceof Error ? error.message : 'Please try again.');
                      } finally {
                        setSubmittingFeedback(false);
                      }
                    }} /></div>}
            </div>
            <div className="glass rounded-[26px] p-6 sm:p-8">
              <h2 className="flex items-center gap-2 font-display text-2xl text-ink"><Award className="h-6 w-6 text-gold dark:text-champagne" aria-hidden />Certificate of attendance</h2>
              {cert.eligible && certificateReleased ? (
                <>
                  <p className="mt-3 text-muted">Your certificate is ready. It carries a verification code the organizer can confirm.</p>
                  <button type="button" onClick={certPdf} disabled={busy} className="pill-champagne mt-6 !h-12 !text-[0.95rem]"><Download className="h-4 w-4" aria-hidden />Download certificate</button>
                </>
              ) : cert.eligible ? (
                <p className="mt-3 text-muted">You’re eligible. The organizer will notify you when your certificate is released.</p>
              ) : (
                <ul className="mt-4 space-y-2 text-sm">
                  <Req ok={cert.attended} label="Checked in at the event" />
                  {cert.requireEval && <Req ok={cert.evaluated} label="Feedback submitted" />}
                </ul>
              )}
            </div>
          </div>
        )}
      </motion.section>

      <p className="mt-10 flex items-center justify-center gap-2 text-center text-xs text-muted"><Users className="h-3.5 w-3.5" aria-hidden />Hosted by {e.organizerName} · <Sparkles className="h-3.5 w-3.5" aria-hidden /> Reference <span className="font-mono">{r.reference}</span></p>
    </GuestShell>
  );
}

function Fact({ icon: Icon, label, value, action, className }: { icon: typeof Clock; label: string; value: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex gap-3', className)}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/25 dark:text-champagne"><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
      <div><dt className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted">{label}</dt><dd className="mt-0.5 font-semibold text-ink">{value}{action}</dd></div>
    </div>
  );
}
function Req({ ok, label }: { ok: boolean; label: string }) {
  return <li className="flex items-center gap-2"><CheckCircle2 className={cn('h-4 w-4', ok ? 'text-success' : 'text-muted/50')} aria-hidden /><span className={ok ? 'text-ink' : 'text-muted'}>{label}</span></li>;
}
