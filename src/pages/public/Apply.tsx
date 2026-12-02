import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Copy, Lock, Search } from 'lucide-react';
import { z } from 'zod';
import { TIER_LABEL, type CampusEvent, type TicketTier } from '@/types';
import { useData } from '@/store/data';
import { useSeo } from '@/hooks/useSeo';
import { Breadcrumbs, PublicLayout } from '@/components/public/PublicLayout';
import { EventNotFound } from './EventDetail';
import { Stepper, type Step } from '@/components/ui/Flow';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Button, ButtonLink } from '@/components/ui/Button';
import { TierPicker, tierAvailability } from '@/components/event/TierPicker';
import { EventPoster } from '@/components/event/EventPoster';
import { findPublicEvent, tierPrice } from '@/lib/publicEvents';
import { registrationOpen } from '@/lib/selectors';
import { fmtDate, money, timeRange } from '@/lib/utils';

/* Public application form — three steps, with the draft kept in memory while the tab is open (never in browser storage; consent is never pre-ticked). */
interface Draft { name: string; email: string; company: string; jobTitle: string; phone: string; tier: TicketTier; needs: string; note: string; answers: Record<string, string> }
const EMPTY: Draft = { name: '', email: '', company: '', jobTitle: '', phone: '', tier: 'general', needs: '', note: '', answers: {} };
const drafts = new Map<string, unknown>();

const step1 = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(80, 'Keep your name under 80 characters.'),
  email: z.string().trim().email('Enter an email address like name@example.com.'),
  company: z.string().trim().min(2, 'Enter your organisation (or “Independent”).').max(100),
  jobTitle: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(30).regex(/^[+()\d\s-]*$/, 'Use digits, spaces and + ( ) - only.').optional(),
});

const LABELS: Record<string, string> = { name: 'Full name', email: 'Email', company: 'Organisation', jobTitle: 'Job title', phone: 'Phone', tier: 'Pass', consent: 'Privacy consent' };

export default function PublicApply() {
  const { slug } = useParams();
  const events = useData((s) => s.events);
  const event = findPublicEvent(events, slug);
  if (event && slug !== event.slug) return <Navigate to={`/events/${event.slug}/apply`} replace />;
  if (!event) return <EventNotFound />;
  if (event.access === 'invite') return <Navigate to={`/events/${event.slug}`} replace />;
  return <ApplyForm event={event} />;
}

function ApplyForm({ event }: { event: CampusEvent }) {
  const [sp] = useSearchParams();
  const regs = useData((s) => s.registrations);
  const venue = useData((s) => s.venues.find((v) => v.id === event.venueId));
  const apply = useData((s) => s.apply);
  useSeo({ title: `Apply · ${event.title}`, index: false });

  const [d, setD] = useState<Draft>(() => {
    let saved: Partial<Draft> = {};
    saved = (drafts.get(event.slug) as typeof saved | undefined) ?? saved;
    const t = sp.get('tier') as TicketTier | null;
    return { ...EMPTY, ...saved, ...(t && TIER_LABEL[t] ? { tier: t } : {}) };
  });
  const [step, setStep] = useState(0);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string } | null>(null);
  const [failure, setFailure] = useState<{ code: string; reason: string } | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Autosave (debounced) — everything except consent.
  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => { drafts.set(event.slug, d); }, 300);
    return () => window.clearTimeout(t);
  }, [d, done, event.slug]);

  const ro = registrationOpen(event, { registrations: regs });
  const questions = event.questions ?? [];
  const up = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setErrors((e) => { const n = { ...e }; Object.keys(patch).forEach((k) => delete n[k]); return n; }); };

  const validate = (s: number): Record<string, string> => {
    const e: Record<string, string> = {};
    if (s === 0) {
      const r = step1.safeParse({ ...d, jobTitle: d.jobTitle || undefined, phone: d.phone || undefined });
      if (!r.success) for (const iss of r.error.issues) e[String(iss.path[0])] ??= iss.message;
    }
    if (s === 1) {
      if (d.tier === 'vip' && tierAvailability(event, regs).vipLeft === 0) e.tier = 'VIP Access passes are sold out — choose another pass.';
      questions.forEach((q, i) => { if ((d.answers[q] ?? '').length > 500) e[`q${i}`] = 'Keep answers under 500 characters.'; });
      if (d.needs.length > 300) e.needs = 'Keep this under 300 characters.';
    }
    if (s === 2 && !consent) e.consent = 'Please agree to the privacy notice so the organizer can review your application.';
    return e;
  };

  const showErrors = (e: Record<string, string>) => { setErrors(e); requestAnimationFrame(() => summaryRef.current?.focus()); };
  const goto = (s: number) => { setStep(s); setErrors({}); requestAnimationFrame(() => { headingRef.current?.focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); }); };
  const next = () => { const e = validate(step); if (Object.keys(e).length) return showErrors(e); goto(step + 1); };

  const submit = async () => {
    for (const s of [0, 1, 2]) { const e = validate(s); if (Object.keys(e).length) { if (s !== step) setStep(s); return showErrors(e); } }
    setBusy(true); setFailure(null);
    await new Promise((r) => setTimeout(r, 600));
    const answers = Object.fromEntries(Object.entries(d.answers).filter(([q, a]) => questions.includes(q) && a.trim()));
    const res = apply(event.id, { name: d.name.trim(), email: d.email.trim(), company: d.company.trim(), jobTitle: d.jobTitle.trim() || undefined, phone: d.phone.trim() || undefined, tier: d.tier, needs: d.needs.trim() || undefined, note: d.note.trim() || undefined, answers, consent });
    setBusy(false);
    if (res.ok) {
      drafts.delete(event.slug);
      setDone({ reference: res.reference });
      requestAnimationFrame(() => { headingRef.current?.focus(); window.scrollTo({ top: 0 }); });
    } else {
      // Duplicate: never echo the existing reference here — anyone could type someone else's email.
      setFailure({ code: res.code, reason: res.code === 'duplicate' ? 'An application with this email already exists for this event.' : res.reason });
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const steps: Step[] = ['About you', 'Pass & questions', 'Review & consent'].map((label, i) => ({ id: String(i), label, state: done || i < step ? 'done' : i === step ? 'current' : 'upcoming' }));
  const errorList = Object.entries(errors);
  const fieldId = (k: string) => `ap-${k}`;
  const summaryFacts = useMemo(() => [
    ['Name', d.name], ['Email', d.email], ['Organisation', d.company], ...(d.jobTitle ? [['Job title', d.jobTitle]] : []), ...(d.phone ? [['Phone', d.phone]] : []),
    ['Pass', `${TIER_LABEL[d.tier]} · ${tierPrice(event, d.tier, money)}`], ...(d.needs ? [['Access & dietary needs', d.needs]] : []),
    ...questions.filter((q) => d.answers[q]?.trim()).map((q) => [q, d.answers[q]]), ...(d.note ? [['Note to the organizer', d.note]] : []),
  ], [d, event, questions]);

  const closed = !ro.open && !done;

  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1100px] px-4 pt-6 sm:px-6 lg:px-8">
        <Breadcrumbs items={[{ label: 'Events', to: '/events' }, { label: event.title, to: `/events/${event.slug}` }, { label: 'Apply' }]} />

        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0">
            {done ? (
              <section className="rounded-[1.25rem] border border-line bg-surface p-6 sm:p-8" aria-labelledby="ap-h">
                <CheckCircle2 className="h-10 w-10 text-success" aria-hidden />
                <h1 id="ap-h" ref={headingRef} tabIndex={-1} className="mt-4 font-display text-3xl font-semibold outline-none">Application received</h1>
                <p className="mt-2 max-w-prose text-muted">Thank you, {d.name.split(' ')[0]}. The organizer reviews every application; if you’re approved, a private RSVP invitation will arrive at <span className="font-semibold text-ink">{d.email}</span>.</p>
                <div className="mt-6 rounded-xl border border-dashed border-champagne/70 bg-champagne/[0.08] p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Your reference</p>
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    <p className="font-mono text-2xl font-semibold tracking-wider" data-testid="apply-reference">{done.reference}</p>
                    <Button variant="ghost" size="sm" icon={<Copy className="h-4 w-4" aria-hidden />} onClick={() => navigator.clipboard?.writeText(done.reference).catch(() => undefined)}>Copy</Button>
                  </div>
                  <p className="mt-1 text-sm text-muted">Keep it with your email address — together they let you check your status.</p>
                </div>
                <div className="mt-6 flex flex-wrap gap-2">
                  <ButtonLink to={`/status?ref=${encodeURIComponent(done.reference)}`} icon={<Search className="h-4 w-4" aria-hidden />}>Track status</ButtonLink>
                  <ButtonLink to="/events" variant="secondary">Browse more events</ButtonLink>
                </div>
              </section>
            ) : closed ? (
              <section className="rounded-[1.25rem] border border-line bg-surface p-6 sm:p-8" aria-labelledby="ap-h">
                <h1 id="ap-h" className="font-display text-3xl font-semibold">{event.status === 'cancelled' ? 'This event was cancelled' : 'Applications are closed'}</h1>
                <p className="mt-2 text-muted">{event.status === 'cancelled' ? 'It is no longer taking applications.' : ro.reason === 'Fully booked' ? 'Every seat has been spoken for.' : 'The application deadline has passed.'}</p>
                <div className="mt-6 flex flex-wrap gap-2"><ButtonLink to="/events">Browse other events</ButtonLink><ButtonLink to="/status" variant="secondary">Check an application</ButtonLink></div>
              </section>
            ) : (
              <>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Apply to attend · step {step + 1} of 3</p>
                <h1 ref={headingRef} tabIndex={-1} className="mt-1 font-display text-[clamp(1.8rem,3.6vw,2.5rem)] font-semibold leading-tight outline-none">{['About you', 'Pass & questions', 'Review & consent'][step]}</h1>
                <Stepper steps={steps} className="mt-6" label="Application progress" />

                {(errorList.length > 0 || failure) && (
                  <div ref={summaryRef} tabIndex={-1} role="alert" aria-labelledby="ap-err-h" className="mt-6 rounded-xl border border-danger/40 bg-danger/[0.06] p-4 outline-none focus-visible:ring-2 focus-visible:ring-danger/50">
                    <p id="ap-err-h" className="font-semibold text-danger">{failure ? 'We couldn’t submit your application' : `Please fix ${errorList.length === 1 ? 'this' : `these ${errorList.length}`} before continuing`}</p>
                    {failure ? (
                      <div className="mt-1 text-sm text-ink/85">
                        <p>{failure.reason}</p>
                        {failure.code === 'duplicate' && <p className="mt-1">Use the reference from your confirmation email to <Link to="/status" className="font-semibold underline">check its status</Link>.</p>}
                      </div>
                    ) : (
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                        {errorList.map(([k, m]) => <li key={k}><a href={`#${fieldId(k)}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(fieldId(k))?.focus(); }} className="font-medium text-danger underline">{LABELS[k] ?? (k.startsWith('q') ? `Question ${Number(k.slice(1)) + 1}` : k)}: {m}</a></li>)}
                      </ul>
                    )}
                  </div>
                )}

                <form className="mt-8 space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); if (step < 2) next(); else void submit(); }}>
                  {step === 0 && (
                    <>
                      <div className="grid gap-5 sm:grid-cols-2">
                        <Field label="Full name" htmlFor={fieldId('name')} error={errors.name} required className="sm:col-span-2"><Input placeholder="e.g. Amelia Cruz" id={fieldId('name')} value={d.name} onChange={(e) => up({ name: e.target.value })} autoComplete="name" /></Field>
                        <Field label="Email" htmlFor={fieldId('email')} error={errors.email} required hint="Your decision and RSVP invitation are sent here." className="sm:col-span-2"><Input placeholder="you@example.com" id={fieldId('email')} type="email" inputMode="email" value={d.email} onChange={(e) => up({ email: e.target.value })} autoComplete="email" spellCheck={false} /></Field>
                        <Field label="Organisation" htmlFor={fieldId('company')} error={errors.company} required><Input placeholder="e.g. Cruz & Co." id={fieldId('company')} value={d.company} onChange={(e) => up({ company: e.target.value })} autoComplete="organization" /></Field>
                        <Field label="Job title" htmlFor={fieldId('jobTitle')} error={errors.jobTitle} hint="Optional"><Input placeholder="e.g. Creative director" id={fieldId('jobTitle')} value={d.jobTitle} onChange={(e) => up({ jobTitle: e.target.value })} autoComplete="organization-title" /></Field>
                        <Field label="Phone" htmlFor={fieldId('phone')} error={errors.phone} hint="Optional — only used by the organizer on the day." className="sm:col-span-2"><Input placeholder="e.g. +1 415 555 0134" id={fieldId('phone')} type="tel" value={d.phone} onChange={(e) => up({ phone: e.target.value })} autoComplete="tel" /></Field>
                      </div>
                    </>
                  )}

                  {step === 1 && (
                    <>
                      <fieldset>
                        <legend className="text-sm font-semibold">Pass</legend>
                        <p className="mb-3 text-sm text-muted">Payment, where applicable, is arranged after approval.</p>
                        <div id={fieldId('tier')} tabIndex={-1} className="outline-none"><TierPicker event={event} value={d.tier} onChange={(t) => up({ tier: t })} idPrefix="ap-tier" /></div>
                        {errors.tier && <p role="alert" className="mt-2 text-sm font-medium text-danger">{errors.tier}</p>}
                      </fieldset>
                      {questions.map((q, i) => (
                        <Field key={q} label={q} htmlFor={fieldId(`q${i}`)} error={errors[`q${i}`]} hint="Optional"><Textarea placeholder="Your answer" id={fieldId(`q${i}`)} value={d.answers[q] ?? ''} onChange={(e) => up({ answers: { ...d.answers, [q]: e.target.value } })} rows={3} maxLength={600} /></Field>
                      ))}
                      <Field label="Access or dietary needs" htmlFor={fieldId('needs')} error={errors.needs} hint="Optional — shared only with the organizer."><Textarea placeholder="e.g. Vegetarian, step-free access" id={fieldId('needs')} value={d.needs} onChange={(e) => up({ needs: e.target.value })} rows={2} maxLength={400} /></Field>
                      <Field label="Anything else for the organizer?" htmlFor={fieldId('note')} hint="Optional"><Textarea placeholder="A message for the organizer (optional)" id={fieldId('note')} value={d.note} onChange={(e) => up({ note: e.target.value })} rows={3} maxLength={600} /></Field>
                    </>
                  )}

                  {step === 2 && (
                    <>
                      <section aria-labelledby="rev-h" className="rounded-xl border border-line bg-surface">
                        <div className="flex items-center justify-between border-b border-line px-4 py-3"><h2 id="rev-h" className="font-semibold">Your application</h2><button type="button" onClick={() => goto(0)} className="text-sm font-semibold text-forest hover:underline dark:text-champagne">Edit</button></div>
                        <dl className="divide-y divide-line/70">
                          {summaryFacts.map(([k, v]) => <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4"><dt className="text-sm text-muted">{k}</dt><dd className="min-w-0 whitespace-pre-line break-words text-sm font-medium">{v}</dd></div>)}
                        </dl>
                      </section>
                      <div>
                        <label htmlFor={fieldId('consent')} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-4">
                          <input id={fieldId('consent')} type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors((x) => { const n = { ...x }; delete n.consent; return n; }); }}
                            aria-invalid={!!errors.consent} aria-describedby={errors.consent ? `${fieldId('consent')}-err` : undefined} className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--c-forest))]" />
                          <span className="text-sm leading-relaxed">I agree that <span className="font-semibold">{event.organizerName}</span> may use these details to review my application and contact me about this event, as described in the <Link to="/privacy" target="_blank" className="font-semibold underline">privacy notice</Link>.</span>
                        </label>
                        {errors.consent && <p id={`${fieldId('consent')}-err`} role="alert" className="mt-2 text-sm font-medium text-danger">{errors.consent}</p>}
                      </div>
                      <p className="flex items-start gap-2 text-xs text-muted"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />Only the organizer sees your details. Nothing is shown publicly, and no account is created.</p>
                    </>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
                    {step > 0 ? <Button variant="ghost" onClick={() => goto(step - 1)} icon={<ArrowLeft className="h-4 w-4" aria-hidden />}>Back</Button> : <Link to={`/events/${event.slug}`} className="text-sm font-semibold text-muted hover:text-ink">Cancel</Link>}
                    {step < 2
                      ? <Button type="submit">Continue <ArrowRight className="h-4 w-4" aria-hidden /></Button>
                      : <Button type="submit" loading={busy} loadingText="Submitting…" data-testid="apply-submit">Submit application</Button>}
                  </div>
                  <p className="text-xs text-muted" aria-live="polite">Your answers are saved in this tab as you type.</p>
                </form>
              </>
            )}
          </div>

          <aside className="order-first lg:order-none" aria-label="Event summary">
            <div className="overflow-hidden rounded-[1.25rem] border border-line bg-surface lg:sticky lg:top-[9.5rem]">
              <EventPoster event={event} size="sm" showTitle={false} className="hidden aspect-[16/9] w-full lg:block" />
              <div className="p-4">
                <p className="font-semibold">{event.title}</p>
                <p className="mt-0.5 text-sm text-muted">{fmtDate(event.date, 'EEE, MMM d')} · {timeRange(event.startTime, event.endTime)}{venue ? ` · ${venue.name}` : ''}</p>
                {!done && ro.open && <p className="mt-2 text-xs text-muted">Apply by {fmtDate(event.registrationDeadline, 'MMMM d')}</p>}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </PublicLayout>
  );
}
