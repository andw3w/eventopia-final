import { useMemo, useState } from 'react';
import { platformOf } from '@/lib/platform';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, ArrowRight, Building2, CalendarDays, Check, Plus, Crown, ImagePlus, MapPin, Rocket, Save, Sparkles, Ticket, Trash2, Users, Wallet } from 'lucide-react';
import type { CampusEvent, ExpenseCategory, Interest } from '@/types';
import { EVENT_CATEGORIES, EXPENSE_CATEGORIES, INTERESTS } from '@/types';
import { useData } from '@/store/data';
import { Field, Input, NumberInput, Textarea } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { MagneticButton } from '@/components/motion/MotionPrimitives';
import { EventPoster } from './EventPoster';
import { VenueForm } from '@/components/venue/VenueForm';
import { capacityNote } from '@/lib/capacity';
import { catShort } from '@/lib/category';
import { addDaysYMD, cn, compressImage, fmtDate, money, overlaps, timeRange, todayYMD } from '@/lib/utils';
import { toast } from '@/store/toast';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { SwitchPill } from '@/components/motion/SwitchPill';

type Draft = {
  title: string; tagline: string; description: string; category: CampusEvent['category']; tags: Interest[]; poster: string | null;
  date: string; days: number; startTime: string; endTime: string; venueId: string; registrationDeadline: string;
  maxParticipants: number; vipSeats: number; priceGeneral: number; priceVip: number; plan: Record<ExpenseCategory, number>; requirements: string[];
  access: 'application' | 'invite';
};
type Errors = Partial<Record<keyof Draft | 'plan', string>>;

const STEPS = [
  { id: 'basics', label: 'Basics', icon: Sparkles },
  { id: 'schedule', label: 'Schedule & Venue', icon: CalendarDays },
  { id: 'tickets', label: 'Tickets & Budget', icon: Ticket },
] as const;

const SPLIT: Record<ExpenseCategory, number> = { Venue: 0.3, Catering: 0.28, 'Production/AV': 0.2, Speakers: 0.14, Marketing: 0.08 };

function validate(step: number, d: Draft, venueCap?: number): Errors {
  const e: Errors = {};
  if (step === 0) {
    if (d.title.trim().length < 5) e.title = 'Give the event a title of at least 5 characters.';
    if (d.title.trim().length > 120) e.title = 'Keep the title under 120 characters.';
    if (d.description.trim().length < 20) e.description = 'Describe the event in at least 20 characters.';
    if (!d.tags.length) e.tags = 'Pick at least one interest so recommendations can match guests.';
  }
  if (step === 1) {
    if (!d.date) e.date = 'Choose a date.';
    if (!d.startTime) e.startTime = 'Required.';
    if (!d.endTime) e.endTime = 'Required.';
    if (d.startTime && d.endTime && d.endTime <= d.startTime) e.endTime = 'End time must be after the start time.';
    if (!d.venueId) e.venueId = 'Select a venue.';
    if (!d.registrationDeadline) e.registrationDeadline = 'Choose a deadline.';
    else if (d.date && d.registrationDeadline > d.date) e.registrationDeadline = 'Deadline must be on or before the event date.';
    if (d.days < 1 || d.days > 5) e.days = '1–5 days.';
  }
  if (step === 2) {
    if (!Number.isFinite(d.maxParticipants) || d.maxParticipants < 1) e.maxParticipants = 'At least 1 guest.';
    else if (d.maxParticipants > 10000) e.maxParticipants = 'That seems too large.';
    else if (venueCap && d.maxParticipants > venueCap) e.maxParticipants = capacityNote(d.maxParticipants, venueCap)!.text;
    if (d.vipSeats < 0 || d.vipSeats > d.maxParticipants) e.vipSeats = 'VIP seats must fit within capacity.';
    if (d.priceGeneral < 0) e.priceGeneral = 'Price cannot be negative.';
    if (d.priceVip < 0) e.priceVip = 'Price cannot be negative.';
    if (Object.values(d.plan).some((v) => !Number.isFinite(v) || v < 0)) e.plan = 'Budget lines cannot be negative.';
  }
  return e;
}

export function EventWizard({ initial, organizer, onSubmit, submitting, onCancel }: { initial?: CampusEvent; organizer: { id: string; name: string; email: string }; onSubmit: (v: Omit<CampusEvent, 'id' | 'createdAt' | 'updatedAt' | 'slug'>) => void; submitting?: boolean; onCancel: () => void }) {
  const venues = useData((s) => s.venues);
  const hiddenCats = useData((s) => platformOf(s.platform).disabledCategories);
  const reservations = useData((s) => s.reservations);
  const reduced = useReducedMotionPref();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [tried, setTried] = useState<Record<number, boolean>>({});
  const [d, setD] = useState<Draft>(() => {
    const date = initial?.date ?? addDaysYMD(todayYMD(), 21);
    const plan = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, initial?.budgetPlan?.[c] ?? (initial ? 0 : Math.round((1400000 * SPLIT[c]) / 1000) * 1000)])) as Record<ExpenseCategory, number>;
    return {
      title: initial?.title ?? '', tagline: initial?.tagline ?? '', description: initial?.description ?? '', category: initial?.category ?? 'Conferences & Conventions', tags: initial?.tags ?? [], poster: initial?.poster ?? null,
      date, days: initial?.days ?? 1, startTime: initial?.startTime ?? '09:00', endTime: initial?.endTime ?? '17:00', venueId: initial?.venueId ?? '', registrationDeadline: initial?.registrationDeadline ?? addDaysYMD(date, -2),
      maxParticipants: initial?.maxParticipants ?? 120, vipSeats: initial?.vipSeats ?? 20, priceGeneral: initial?.prices?.general ?? 10500, priceVip: initial?.prices?.vip ?? 26000, plan, requirements: initial?.requirements ?? [],
      access: initial?.access ?? 'application',
    };
  });
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const venue = venues.find((v) => v.id === d.venueId);
  const rooms = venues.filter((v) => v.status !== 'maintenance' || v.id === d.venueId);
  const [addingRoom, setAddingRoom] = useState(false);
  const errors = validate(step, d, venue?.capacity);
  const showErr = (k: keyof Errors) => (tried[step] ? errors[k] : undefined);
  // Capacity vs. the venue: going over shows straight away (not only after "Next"); exactly full is a quiet heads-up.
  const capNote = capacityNote(d.maxParticipants, venue?.capacity);
  const overBy = capNote?.overBy ?? 0;
  const capErr = capNote?.tone === 'error' ? capNote.text : showErr('maxParticipants');
  const capWarn = !capErr && capNote?.tone === 'warning' ? capNote.text : undefined;
  const total = Object.values(d.plan).reduce((a, b) => a + (Number(b) || 0), 0);
  const revenue = Math.max(0, d.maxParticipants - d.vipSeats) * d.priceGeneral + d.vipSeats * d.priceVip;

  const conflictsFor = (venueId: string) => d.date && d.startTime && d.endTime
    ? reservations.filter((r) => r.venueId === venueId && r.date === d.date && (r.status === 'approved' || r.status === 'pending') && r.eventId !== initial?.id && overlaps(r.startTime, r.endTime, d.startTime, d.endTime))
    : [];
  const conflicts = venue ? conflictsFor(venue.id) : [];

  const go = (to: number) => {
    if (to > step) {
      for (let i = step; i < to; i++) {
        const e = validate(i, d, venue?.capacity);
        if (Object.keys(e).length) { setTried((t) => ({ ...t, [i]: true })); setDir(i > step ? 1 : -1); setStep(i); toast.error('A few details are missing', Object.values(e)[0]); return; }
      }
    }
    setDir(to > step ? 1 : -1); setStep(to);
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const finish = (status: CampusEvent['status']) => {
    for (let i = 0; i < 3; i++) {
      const e = validate(i, d, venue?.capacity);
      if (Object.keys(e).length && status !== 'draft') { setTried((t) => ({ ...t, [i]: true })); setDir(-1); setStep(i); toast.error('Please review this step', Object.values(e)[0]); return; }
      if (status === 'draft' && i === 0 && e.title) { setTried((t) => ({ ...t, 0: true })); setStep(0); toast.error('Add a title first', 'Drafts need a title.'); return; }
    }
    onSubmit({
      title: d.title.trim(), tagline: d.tagline.trim() || undefined, description: d.description.trim(), category: d.category, tags: d.tags, poster: d.poster,
      date: d.date, days: d.days, startTime: d.startTime, endTime: d.endTime, venueId: d.venueId, registrationDeadline: d.registrationDeadline,
      maxParticipants: d.maxParticipants, vipSeats: d.vipSeats, prices: { general: d.priceGeneral, vip: d.priceVip, speaker: 0 },
      budgetPlan: d.plan, budget: total, requirements: d.requirements, access: d.access,
      organizerId: initial?.organizerId ?? organizer.id, organizerName: initial?.organizerName ?? organizer.name, organizerContact: initial?.organizerContact ?? organizer.email,
      status, featured: initial?.featured,
    });
  };

  const onPoster = async (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Unsupported file', 'Please upload a JPG, PNG or WebP image.');
    if (f.size > 8 * 1024 * 1024) return toast.error('File too large', 'Images must be under 8 MB.');
    set('poster', await compressImage(f, 900));
  };

  const slide = { wizIn: (k: number) => ({ opacity: 0, x: reduced ? 0 : 28 * k }), wizShow: { opacity: 1, x: 0 }, wizOut: (k: number) => ({ opacity: 0, x: reduced ? 0 : -28 * k }) };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="min-w-0">
        {/* Stepper */}
        <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Steps">
          {STEPS.map((s, i) => {
            const done = i < step; const active = i === step;
            return (
              <li key={s.id}>
                <button type="button" onClick={() => go(i)} aria-current={active ? 'step' : undefined} className={cn('group relative flex w-full items-center gap-2.5 overflow-hidden rounded-2xl border px-3 py-3 text-left transition-colors sm:px-4', active ? 'border-champagne bg-surface shadow-[0_0_0_3px_rgb(var(--c-champagne)/0.18)]' : 'border-sage/40 bg-surface/60 hover:border-sage')}>
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors', done ? 'bg-forest text-ivory dark:bg-champagne dark:text-forest' : active ? 'bg-champagne text-forest' : 'bg-surface2 text-muted')}>
                    {done ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0"><span className="block font-mono text-[0.62rem] text-muted">STEP {i + 1}</span><span className="hidden truncate text-sm font-semibold sm:block">{s.label}</span></span>
                  <motion.span className="absolute inset-x-3 bottom-0 h-0.5 origin-left rounded-full bg-champagne" initial={false} animate={{ scaleX: active ? 1 : 0.0001, opacity: active ? 1 : 0 }} transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }} aria-hidden />
                </button>
              </li>
            );
          })}
        </ol>
        <p className="-mt-3 mb-5 text-sm font-semibold sm:hidden">{STEPS[step].label}</p>

        <div className="bento relative overflow-hidden p-5 sm:p-7">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={step} custom={dir} variants={slide} initial="wizIn" animate="wizShow" exit="wizOut" transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }} className="space-y-5">
              {step === 0 && (
                <>
                  <Field label="Event title" required error={showErr('title')}><Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Conservatory Design Summit" invalid={!!showErr('title')} autoFocus /></Field>
                  <Field label="Tagline" hint="One elegant line for the card and pass."><Input value={d.tagline} maxLength={90} onChange={(e) => set('tagline', e.target.value)} placeholder="Where craft meets the future" /></Field>
                  <Field label="Format">
                    <div className="flex flex-wrap gap-2">{EVENT_CATEGORIES.filter((c) => !hiddenCats.includes(c) || d.category === c).map((c) => <button key={c} type="button" onClick={() => set('category', c)} aria-pressed={d.category === c} className={cn('h-10 rounded-full border px-4 text-sm font-medium transition-colors', d.category === c ? 'border-forest bg-forest text-ivory dark:border-champagne dark:bg-champagne dark:text-forest' : 'border-sage/50 hover:border-champagne')}>{c}</button>)}</div>
                  </Field>
                  <Field label="Interests" required error={showErr('tags')} hint="Powers AI recommendations and match scores.">
                    <div className="flex flex-wrap gap-2">{INTERESTS.map((x) => { const on = d.tags.includes(x); return <button key={x} type="button" onClick={() => set('tags', on ? d.tags.filter((y) => y !== x) : [...d.tags, x])} aria-pressed={on} className={cn('flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors', on ? 'border-champagne bg-champagne/20 text-ink' : 'border-sage/50 text-muted hover:border-champagne hover:text-ink')}>{on && <Check className="h-3.5 w-3.5" />}{x}</button>; })}</div>
                  </Field>
                  <Field label="Description" required error={showErr('description')}><Textarea rows={5} value={d.description} onChange={(e) => set('description', e.target.value)} placeholder="What will guests experience? Who is it for?" invalid={!!showErr('description')} /></Field>
                  <Field label="Cover image" hint="Optional — a botanical generated cover is used otherwise.">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-sage/70 px-4 text-sm font-medium hover:border-champagne"><ImagePlus className="h-4 w-4" />Upload<input type="file" accept="image/*" className="sr-only" onChange={(e) => onPoster(e.target.files?.[0])} /></label>
                      {d.poster && <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={() => set('poster', null)}>Remove</Button>}
                    </div>
                  </Field>
                </>
              )}
              {step === 1 && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Date" required error={showErr('date')}><Input type="date" value={d.date} min={initial ? undefined : todayYMD()} onChange={(e) => { const v = e.target.value; setD((x) => ({ ...x, date: v, registrationDeadline: x.registrationDeadline > v || !x.registrationDeadline ? addDaysYMD(v, -1) : x.registrationDeadline })); }} invalid={!!showErr('date')} /></Field>
                    <Field label="Duration" error={showErr('days')}>
                      <div className="flex h-11 items-center rounded-xl border border-line bg-surface p-1">{[1, 2, 3].map((n) => <button key={n} type="button" onClick={() => set('days', n)} className={cn('relative h-full flex-1 rounded-lg text-sm font-semibold', d.days === n ? 'text-ivory dark:text-forest' : 'text-muted')}>{d.days === n && <SwitchPill layoutId="wiz-days" className="absolute inset-0 rounded-lg bg-forest dark:bg-champagne" />}<span className="relative">{n} day{n > 1 ? 's' : ''}</span></button>)}</div>
                    </Field>
                    <Field label="Doors" required error={showErr('startTime')}><Input type="time" value={d.startTime} onChange={(e) => set('startTime', e.target.value)} /></Field>
                    <Field label="Close" required error={showErr('endTime')}><Input type="time" value={d.endTime} onChange={(e) => set('endTime', e.target.value)} invalid={!!showErr('endTime')} /></Field>
                  </div>
                  <Field label="Venue" required error={showErr('venueId')} hint={rooms.length ? 'Not listed? Add it — it’s saved to Venues for next time.' : undefined}>
                    {rooms.length ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {rooms.map((v) => { const on = v.id === d.venueId; const c = conflictsFor(v.id).length; return (
                          <button key={v.id} type="button" onClick={() => set('venueId', v.id)} aria-pressed={on} className={cn('relative rounded-2xl border p-3.5 text-left transition-colors', on ? 'border-champagne bg-champagne/10 shadow-[0_0_0_3px_rgb(var(--c-champagne)/0.15)]' : 'border-sage/40 hover:border-sage')}>
                            <span className="flex items-start justify-between gap-2"><span className="font-semibold">{v.name}</span>{on && <Check className="h-4 w-4 shrink-0 text-gold dark:text-champagne" />}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted"><span className="flex items-center gap-1"><Users className="h-3.5 w-3.5" /><span className="font-mono">{v.capacity}</span></span><span>{v.type}</span>{v.building && <span className="truncate">{v.building}</span>}</span>
                            {c > 0 && <span className="mt-2 flex items-center gap-1 text-xs font-medium text-warning"><AlertTriangle className="h-3.5 w-3.5" />{c} booking{c > 1 ? 's' : ''} overlap</span>}
                            {d.maxParticipants > v.capacity && <span className="mt-2 flex items-center gap-1 text-xs font-medium text-warning"><Users className="h-3.5 w-3.5" />Too small for {d.maxParticipants}</span>}
                          </button>); })}
                        <button type="button" onClick={() => setAddingRoom(true)} className="flex min-h-[4.5rem] items-center justify-center gap-2 rounded-2xl border border-dashed border-sage/70 p-3.5 text-sm font-semibold text-muted transition-colors hover:border-champagne hover:text-ink">
                          <Plus className="h-4 w-4" />Add a venue
                        </button>
                      </div>
                    ) : (
                      <div className={cn('flex flex-col items-start gap-3 rounded-2xl border border-dashed p-5 sm:flex-row sm:items-center', showErr('venueId') ? 'border-danger/60' : 'border-sage/70')}>
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-champagne/15 text-gold-ink dark:text-champagne"><Building2 className="h-5 w-5" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-ink">No venues yet</p>
                          <p className="text-[0.82rem] text-muted">Add the venue you’re hosting in: name, building and how many it holds. It’s saved to Venues for your next event.</p>
                        </div>
                        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAddingRoom(true)}>Add a venue</Button>
                      </div>
                    )}
                  </Field>
                  <VenueForm open={addingRoom} venue={null} prefill={{ capacity: d.maxParticipants }} onClose={() => setAddingRoom(false)} onSaved={(id) => { set('venueId', id); setAddingRoom(false); }} />
                  {conflicts.length > 0 && (
                    <div className="flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3.5 text-sm" role="alert">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                      <div><p className="font-semibold">Venue already booked at this time</p><ul className="mt-1 text-muted">{conflicts.map((r) => <li key={r.id}>{r.title} · {timeRange(r.startTime, r.endTime)} ({r.status})</li>)}</ul><p className="mt-1 text-xs text-muted">You can continue — the reservation will be flagged for the admin.</p></div>
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Registration closes" required error={showErr('registrationDeadline')}><Input type="date" value={d.registrationDeadline} max={d.date || undefined} onChange={(e) => set('registrationDeadline', e.target.value)} invalid={!!showErr('registrationDeadline')} /></Field>
                    <p className="flex items-start gap-2 rounded-xl border border-sage/40 bg-surface2/60 p-3 text-[0.8rem] text-muted sm:mt-6"><span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-forest dark:bg-champagne" aria-hidden />{d.access === 'invite' ? 'Invite only: guests can’t apply. Invite them by name and email; each gets a private RSVP link.' : 'Every application is reviewed by you. Approved guests receive a private RSVP invitation.'}</p>
                  </div>
                </>
              )}
              {step === 2 && (
                <>
                  <fieldset>
                    <legend className="text-sm font-semibold text-ink">Who can attend?</legend>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Access mode">
                      {([['application', 'Application required', 'Your event is public. Visitors apply; you approve, and approved guests get an RSVP link.'], ['invite', 'Invite only', 'Shown publicly as “By invitation” with no Apply button. You invite guests by name and email.']] as const).map(([v, t, h]) => (
                        <button key={v} type="button" role="radio" aria-checked={d.access === v} onClick={() => set('access', v)}
                          className={cn('rounded-2xl border p-4 text-left transition-colors', d.access === v ? 'border-champagne bg-champagne/10 ring-2 ring-champagne/30' : 'border-sage/40 hover:border-champagne/60')}>
                          <span className="flex items-center gap-2 font-bold text-ink"><span className={cn('flex h-4 w-4 items-center justify-center rounded-full border-2', d.access === v ? 'border-champagne' : 'border-muted/50')}>{d.access === v && <span className="h-2 w-2 rounded-full bg-champagne" />}</span>{t}</span>
                          <span className="mt-1 block text-[0.82rem] text-muted">{h}</span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Capacity" required error={capErr} warning={capWarn} hint={capNote?.tone === 'hint' ? capNote.text : undefined}>
                      <div className="relative">
                        <NumberInput placeholder="e.g. 120" max={10000} value={d.maxParticipants} onValue={(n) => set('maxParticipants', n)} className={cn('font-mono', overBy > 0 && 'pr-[5.5rem]')} invalid={!!capErr} data-warn={capWarn ? 'true' : undefined} data-testid="wizard-capacity" />
                        {overBy > 0 && venue && (
                          <button type="button" onClick={() => set('maxParticipants', venue.capacity)} className="absolute right-1.5 top-1/2 z-[1] -translate-y-1/2 rounded-lg bg-danger/10 px-2.5 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/20">Use {venue.capacity}</button>
                        )}
                      </div>
                    </Field>
                    <Field label="VIP seats" error={showErr('vipSeats')}><NumberInput placeholder="None" max={10000} value={d.vipSeats} onValue={(n) => set('vipSeats', n)} className="font-mono" invalid={!!showErr('vipSeats')} /></Field>
                    <Field label="Speaker passes" hint="Complimentary · approval required"><Input placeholder="Complimentary" value="Complimentary" disabled /></Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-sage/40 p-4"><p className="flex items-center gap-2 text-sm font-semibold"><Ticket className="h-4 w-4 text-muted" />General</p><Field label="Price (₱)" className="mt-2" error={showErr('priceGeneral')}><NumberInput placeholder="0" free value={d.priceGeneral} onValue={(n) => set('priceGeneral', n)} className="font-mono" /></Field></div>
                    <div className="rounded-2xl border border-champagne/70 bg-champagne/10 p-4"><p className="flex items-center gap-2 text-sm font-semibold"><Crown className="h-4 w-4 text-gold dark:text-champagne" />VIP Access Pass</p><Field label="Price (₱)" className="mt-2" error={showErr('priceVip')}><NumberInput placeholder="0" free value={d.priceVip} onValue={(n) => set('priceVip', n)} className="font-mono" /></Field></div>
                  </div>
                  <div>
                    <div className="mb-2 flex items-end justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4 text-muted" />Planned budget</p><p className="font-mono text-sm font-semibold" data-testid="wizard-total">{money(total)}</p></div>
                    <div className="space-y-2">
                      {EXPENSE_CATEGORIES.map((c) => (
                        <div key={c} className="grid grid-cols-[7.5rem_minmax(0,1fr)_6.5rem] items-center gap-3">
                          <label htmlFor={`plan-${c}`} className="text-sm text-muted">{c}</label>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface2"><motion.div className="h-full rounded-full bg-champagne" animate={{ width: `${total ? (d.plan[c] / total) * 100 : 0}%` }} transition={{ duration: 0.4 }} /></div>
                          <NumberInput placeholder="0" id={`plan-${c}`} value={d.plan[c]} onValue={(n) => set('plan', { ...d.plan, [c]: n })} className="h-9 text-right font-mono text-sm" />
                        </div>
                      ))}
                    </div>
                    {showErr('plan') && <p className="mt-2 text-xs text-danger">{showErr('plan')}</p>}
                    <p className="mt-3 rounded-xl bg-surface2/70 px-3.5 py-2.5 text-xs text-muted">Projected ticket revenue at sell-out: <span className="font-mono font-semibold text-ink">{money(revenue)}</span>{total > 0 && <> · {revenue >= total ? <span className="font-semibold text-success">covers the plan</span> : <span className="font-semibold text-warning">{money(total - revenue)} short of the plan</span>}</>}</p>
                  </div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="sticky bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom,0px)+0.5rem)] md:bottom-4 z-10 mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-sage/30 bg-bg/85 p-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          {step > 0 ? <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={() => go(step - 1)}>Back</Button> : <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Save className="h-4 w-4" />} onClick={() => finish('draft')} disabled={submitting}>Save draft</Button>
            {step < 2
              ? <MagneticButton onClick={() => go(step + 1)} data-testid="wizard-next">Continue<ArrowRight className="relative h-4 w-4" /></MagneticButton>
              : <MagneticButton variant="champagne" icon={<Rocket className="h-4 w-4" />} loading={submitting} onClick={() => finish('published')} data-testid="wizard-publish">{initial?.status === 'published' ? 'Save changes' : 'Publish event'}</MagneticButton>}
          </div>
        </div>
      </div>

      {/* Live 3D preview */}
      <aside className="order-first lg:order-none">
        <div className="lg:sticky lg:top-24">
          <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne"><span className="h-1.5 w-1.5 rounded-full bg-champagne" />Live preview</p>
          <PreviewCard d={d} venueName={venue?.name} step={step} total={total} />
        </div>
      </aside>
    </div>
  );
}

/** Ticket price as guests see it: ₱0 reads "Free". */
const priceText = (n: number) => (n > 0 ? money(n) : 'Free');

function PreviewCard({ d, venueName, step, total }: { d: Draft; venueName?: string; step: number; total: number }) {
  const reduced = useReducedMotionPref();
  const [rot, setRot] = useState({ x: 0, y: 0 });
  const angle = useMemo(() => (reduced ? 0 : [-6, 0, 6][step]), [step, reduced]);
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect();
    setRot({ x: -((e.clientY - r.top) / r.height - 0.5) * 10, y: ((e.clientX - r.left) / r.width - 0.5) * 12 });
  };
  const ev = { id: 'preview', title: d.title || 'Your event title', category: d.category, date: d.date || todayYMD(), poster: d.poster };
  return (
    <div style={{ perspective: 1100 }} onPointerMove={onMove} onPointerLeave={() => setRot({ x: 0, y: 0 })} className="hidden sm:block lg:block" data-testid="wizard-preview">
      <motion.div animate={{ rotateY: angle + rot.y, rotateX: rot.x, y: reduced ? 0 : [0, -6, 0] }} transition={{ rotateY: { type: 'spring', stiffness: 120, damping: 16 }, rotateX: { type: 'spring', stiffness: 120, damping: 16 }, y: { duration: 6, repeat: Infinity, ease: 'easeInOut' } }} style={{ transformStyle: 'preserve-3d' }}
        className="relative overflow-hidden rounded-3xl border border-champagne/40 bg-surface shadow-[0_30px_60px_-30px_rgb(var(--c-shadow)/0.6)]">
        <EventPoster event={ev} size="md" className="aspect-[16/10]" showTitle={false} />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,rgba(255,255,255,0.22)_45%,transparent_60%)]" aria-hidden />
        <div className="p-5">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-gold-ink dark:text-champagne">{catShort(d.category)}{d.days > 1 ? ` · ${d.days} days` : ''}</p>
          <p className="mt-1 font-display text-2xl font-semibold leading-tight">{d.title || <span className="text-muted/60">Your event title</span>}</p>
          {d.tagline && <p className="mt-1 text-sm italic text-muted">{d.tagline}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5">{d.tags.map((x) => <span key={x} className="rounded-full bg-sage/20 px-2.5 py-0.5 text-[0.68rem] font-medium">{x}</span>)}</div>
          <AnimatePresence initial={false}>
            {step >= 1 && (
              <motion.div key="when" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="mt-4 space-y-1.5 border-t border-sage/30 pt-3 text-sm">
                  <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-muted" />{d.date ? fmtDate(d.date, 'EEE, MMM d') : 'Pick a date'}{d.startTime && d.endTime ? ` · ${timeRange(d.startTime, d.endTime)}` : ''}</p>
                  <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-muted" />{venueName ?? 'Choose a venue'}</p>
                </div>
              </motion.div>
            )}
            {step >= 2 && (
              <motion.div key="tickets" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className={cn('rounded-xl bg-forest px-3 py-2 text-ivory', d.vipSeats <= 0 && 'col-span-2')}><p className="text-[0.6rem] uppercase tracking-wider text-ivory/70">General</p><p className="font-mono font-semibold">{priceText(d.priceGeneral)}</p></div>
                  {d.vipSeats > 0 && <div className="rounded-xl bg-champagne px-3 py-2 text-forest"><p className="text-[0.6rem] uppercase tracking-wider text-forest/70">VIP · {d.vipSeats}</p><p className="font-mono font-semibold">{priceText(d.priceVip)}</p></div>}
                </div>
                <p className="mt-3 flex justify-between text-xs text-muted"><span><span className="font-mono">{d.maxParticipants}</span> guests</span><span>Budget <span className="font-mono">{money(total, { compact: true })}</span></span></p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
