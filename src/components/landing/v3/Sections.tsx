import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowRight, ArrowUpRight, Check, FileCheck2, LayoutGrid, MailCheck, MapPin, QrCode, ScanLine, Sparkles, UserRound, Users, Wallet, type LucideIcon,
} from 'lucide-react';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { useData } from '@/store/data';
import { eventStats } from '@/lib/selectors';
import { catMeta, catShort } from '@/lib/category';
import { categoryImage, eventPhoto, photoSet, photoSrc, PLACEHOLDER_IMAGE } from '@/lib/eventImages';
import { QR } from '@/components/ui/QR';
import { CountUp } from '@/components/animated/CountUp';
import { cn, fmtDate, fmtTime } from '@/lib/utils';
import type { CampusEvent, EventCategory } from '@/types';
import type { LandingData } from '../useLandingData';
import { Chapter, Heading, Photo, REST, Rise, dur, ease, lift } from './kit';
import { Lines, ensureGsap, gsap, useGSAP } from './scene';
import { Marquee } from './Marquee';

/* ================================================================ Featured */

export function Featured({ data }: { data: LandingData }) {
  const regs = useData((s) => s.registrations);
  const venues = useData((s) => s.venues);
  const list = useMemo(() => {
    const f = data.upcoming.filter((e) => e.featured);
    return [...f, ...data.upcoming.filter((e) => !e.featured)].slice(0, 5);
  }, [data.upcoming]);
  if (!list.length) return null;
  const [lead, ...rest] = list;
  const venue = (e: CampusEvent) => venues.find((v) => v.id === e.venueId)?.name;
  return (
    <section id="featured" aria-labelledby="featured-title" data-scene="0" className="l-section !pt-16 sm:!pt-20">
      <div className="l-wrap">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
          <div className="max-w-2xl">
            <Chapter n="01">On the calendar</Chapter>
            <Heading id="featured-title" text="Evenings worth | *dressing* up for." className="l-h2 mt-5" />
          </div>
          <Rise delay={0.2}><Link to="/events" className="pill-outline group !h-11 !px-5 !text-[0.9rem]">All {data.upcoming.length} events <ArrowRight className="h-4 w-4 transition-transform duration-500 group-hover:translate-x-1" aria-hidden /></Link></Rise>
        </div>

        <div className="mt-12 grid gap-5 lg:mt-14 lg:grid-cols-12 lg:gap-6">
          <LeadCard e={lead} going={eventStats({ registrations: regs }, lead)} venue={venue(lead)} />
          <ol className="flex flex-col lg:col-span-5">
            {rest.map((e, i) => <ListRow key={e.id} e={e} i={i} going={eventStats({ registrations: regs }, e)} venue={venue(e)} />)}
          </ol>
        </div>
      </div>
    </section>
  );
}

function LeadCard({ e, going, venue }: { e: CampusEvent; going: ReturnType<typeof eventStats>; venue?: string }) {
  const photo = eventPhoto(e);
  return (
    <Rise className="lg:col-span-7" y={34}>
      <Link to={`/events/${e.slug}`} className="group relative block overflow-hidden rounded-[28px] text-ivory">
        {e.poster
          ? <div className="aspect-[4/5] sm:aspect-[16/11] lg:aspect-[7/6]"><img src={e.poster} alt="" className="h-full w-full object-cover" loading="lazy" /></div>
          : <Photo src={photoSrc(photo)} srcSet={photoSet(photo)} sizes="(min-width:1024px) 68vw, 100vw" parallax={6} rounded="rounded-none"
              className="aspect-[4/5] sm:aspect-[16/11] lg:aspect-[7/6]" imgClassName="transition-transform duration-[1.6s] [transition-timing-function:cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04]" />}
        <span aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgb(10_11_10/0.4)_0%,transparent_26%,transparent_38%,rgb(10_11_10/0.78)_66%,rgb(10_11_10/0.95)_100%)]" />
        <div className="absolute left-5 right-5 top-5 flex items-start justify-between gap-3 sm:left-7 sm:right-7 sm:top-7">
          <span className="rounded-full bg-[#0C0D0C]/55 px-3 py-1.5 text-[0.72rem] font-semibold text-ivory backdrop-blur-md">{fmtDate(e.date, 'EEE, MMM d')} · {fmtTime(e.startTime)}</span>
          <AccessTag e={e} going={going} />
        </div>
        <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.2em] text-[#E2C9A5]">{catShort(e.category)} · Featured</p>
          <h3 className="l-display mt-3 max-w-xl text-[clamp(1.9rem,1.3rem+1.9vw,3rem)] leading-[1.04] tracking-[-0.02em] !text-ivory">{e.title}</h3>
          {e.tagline && <p className="mt-3 max-w-md text-[0.98rem] leading-relaxed text-ivory/75">{e.tagline}</p>}
          <div className="mt-6 flex items-center justify-between gap-4">
            <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.84rem] text-ivory/75">
              {venue && <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" aria-hidden />{venue}</span>}
              <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" aria-hidden />{going.approved} going</span>
            </p>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-ivory/30 bg-ivory/10 backdrop-blur transition-[background-color,border-color,color,transform] duration-500 group-hover:rotate-45 group-hover:border-champagne group-hover:bg-champagne group-hover:text-forest" aria-hidden>
              <ArrowUpRight className="h-5 w-5" />
            </span>
          </div>
        </div>
      </Link>
    </Rise>
  );
}

function AccessTag({ e, going }: { e: CampusEvent; going: ReturnType<typeof eventStats> }) {
  const left = going.slotsLeft;
  return (
    <span className={cn('rounded-full px-3 py-1.5 text-[0.66rem] font-bold uppercase tracking-[0.14em] backdrop-blur-md', e.access === 'invite' ? 'bg-[#0C0D0C]/60 text-[#E2C9A5] ring-1 ring-[#E2C9A5]/30' : 'bg-[#0C0D0C]/55 text-ivory')}>
      {e.access === 'invite' ? 'By invitation' : left > 0 ? `${left} places left` : 'Waitlist'}
    </span>
  );
}

function ListRow({ e, i, going, venue }: { e: CampusEvent; i: number; going: ReturnType<typeof eventStats>; venue?: string }) {
  const photo = eventPhoto(e);
  return (
    <Rise as="li" i={i} delay={0.15} className="border-b border-ink/[0.09] first:border-t lg:flex-1">
      <Link to={`/events/${e.slug}`} className="group relative flex h-full items-center gap-4 py-5 sm:gap-5 lg:py-0">
        <span aria-hidden className="absolute inset-y-1 -left-3 -right-3 -z-10 origin-left scale-x-[0.96] rounded-2xl bg-ink/[0.035] opacity-0 transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(.22,1,.36,1)] group-hover:scale-x-100 group-hover:opacity-100" />
        <span className="relative h-[84px] w-[84px] shrink-0 overflow-hidden rounded-2xl sm:h-24 sm:w-24">
          {e.poster ? <img src={e.poster} alt="" className="h-full w-full object-cover" loading="lazy" />
            : <img src={photoSrc(photo, true)} srcSet={photoSet(photo)} sizes="(min-width: 640px) 96px, 84px" alt="" className="h-full w-full object-cover transition-transform duration-[1.2s] [transition-timing-function:cubic-bezier(.22,1,.36,1)] group-hover:scale-110" loading="lazy" decoding="async" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">
            {fmtDate(e.date, 'MMM d')}<span className="h-0.5 w-0.5 rounded-full bg-current opacity-60" />{catShort(e.category)}
            {e.access === 'invite' && <><span className="h-0.5 w-0.5 rounded-full bg-current opacity-60" />By invitation</>}
          </span>
          <span className="l-display mt-1.5 block text-[1.3rem] leading-[1.15] tracking-[-0.012em] sm:text-[1.42rem]">{e.title}</span>
          <span className="mt-1.5 flex flex-wrap gap-x-4 text-[0.84rem] text-muted">
            <span>{fmtTime(e.startTime)}</span>
            {venue && <span className="hidden truncate sm:inline">{venue}</span>}
            <span>{going.approved} going</span>
          </span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 -translate-x-1 text-ink/30 transition-[transform,color] duration-500 group-hover:translate-x-0 group-hover:text-ink" aria-hidden />
      </Link>
    </Rise>
  );
}

/* ============================================================== Categories */

/**
 * An index rather than another photo wall: the six event formats as calm rows. On desktop a single framed
 * picture beside the list cross-fades to whichever format you hover or focus.
 */
export function Categories({ data }: { data: LandingData }) {
  const [cur, setCur] = useState<EventCategory>('Conferences & Conventions');
  const reduced = useReducedMotionPref();
  return (
    <section id="categories" aria-labelledby="cat-title" data-scene="1" className="l-section !pt-[clamp(2.5rem,1.5rem+3vw,4.5rem)]">
      <div className="l-wrap">
        <div className="grid gap-x-16 gap-y-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-28">
              <Chapter n="02">Explore by format</Chapter>
              <Heading id="cat-title" text="Something for | *every* kind of gathering." className="l-h2 mt-5" />
              <Lines delay={0.15} className="l-lead mt-6 max-w-md">Six formats — from industry conferences and trade shows to boardroom gatherings. Choose one to see what’s coming up.</Lines>
              <Rise delay={0.3} className="mt-10 hidden lg:block">
                <div className="relative aspect-[4/3.4] overflow-hidden rounded-[26px] bg-surface2">
                  <AnimatePresence initial={false}>
                    <motion.img key={cur} src={categoryImage(cur)} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" decoding="async"
                      initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                      transition={{ opacity: { duration: 0.6, ease: 'easeOut' }, scale: { duration: 1.4, ease } }} />
                  </AnimatePresence>
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#0C0D0C]/75 via-transparent to-transparent" />
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.p key={cur} className="absolute bottom-5 left-6 right-6 text-ivory" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.45, ease }}>
                      <span className="l-display block text-[1.6rem] !text-ivory">{cur}</span>
                      <span className="text-[0.88rem] text-ivory/75">{catMeta(cur).line}</span>
                    </motion.p>
                  </AnimatePresence>
                </div>
              </Rise>
            </div>
          </div>
          <ul className="lg:col-span-7 lg:pt-2">
            {data.formats.map((f, i) => {
              const Icon = catMeta(f.category).icon;
              return (
                <Rise as="li" key={f.category} i={i} className="border-b border-ink/[0.09] first:border-t">
                  <Link to={`/events?format=${encodeURIComponent(f.category)}`} onMouseEnter={() => setCur(f.category)} onFocus={() => setCur(f.category)}
                    className="group relative flex items-center gap-5 py-5 sm:gap-6 sm:py-6">
                    <span aria-hidden className="absolute inset-y-1.5 -left-4 -right-4 -z-10 rounded-2xl bg-ink/[0.035] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-ink/[0.1] text-gold-ink transition-[background-color,border-color,color,transform] duration-500 group-hover:-rotate-6 group-hover:border-champagne group-hover:bg-champagne group-hover:text-forest dark:text-champagne dark:group-hover:text-forest">
                      <Icon className="h-5 w-5" strokeWidth={1.7} aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="l-display block text-[1.55rem] leading-tight tracking-[-0.015em] transition-transform duration-500 [transition-timing-function:cubic-bezier(.22,1,.36,1)] group-hover:translate-x-1 sm:text-[1.9rem]">{f.category}</span>
                      <span className="mt-0.5 block text-[0.9rem] text-muted">{catMeta(f.category).line}</span>
                    </span>
                    <span className="hidden text-right text-[0.84rem] font-semibold text-muted xs:block">{f.upcoming ? `${f.upcoming} upcoming` : 'Coming soon'}</span>
                    <ArrowUpRight className="h-5 w-5 shrink-0 text-ink/30 transition-[transform,color] duration-500 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
                  </Link>
                </Rise>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ============================================================ Organizers */

/** For organizers: the pitch (a showcased event poster + real stats) followed by the studio's tools as a bento. */
export function Organizers({ data }: { data: LandingData }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const chipY = useTransform(scrollYProgress, [0, 1], [50, -50]);
  // A third random event, so the hero, phone and this picture don't all repeat the same card.
  const feature = data.showcase[2] ?? data.showcase[1] ?? data.showcase[0];
  const stats = [
    // Product facts rather than live counts (round 10: no figures on the landing page).
    { v: 3, k: 'steps to publish' },
    { v: 1, k: 'private link per guest' },
    { v: 0, k: 'guest accounts needed' },
  ];
  return (
    <section id="organizers" aria-labelledby="org-title" data-scene="2" className="l-section">
      <div className="l-wrap">
        <div className="grid items-center gap-x-16 gap-y-14 lg:grid-cols-12">
          <div className="lg:col-span-6 lg:order-2">
            <Chapter n="04">For organizers</Chapter>
            <Heading id="org-title" text="Host like you’ve done it | a *hundred* times." className="l-h2 mt-5" />
            <Lines delay={0.15} className="l-lead mt-6 max-w-lg">Publish, review, invite, seat, check in and follow up — all from one calm studio. Guests never need an account, and you decide who gets in.</Lines>
            <dl className="mt-10 grid grid-cols-3 gap-4 border-y border-ink/[0.09] py-6">
              {stats.map((s, i) => (
                <Rise key={s.k} i={i} delay={0.25}>
                  <dt className="sr-only">{s.k}</dt>
                  <dd className="l-display text-[clamp(1.9rem,1.4rem+1.6vw,2.8rem)] leading-none tracking-[-0.02em]"><CountUp value={typeof s.v === 'number' ? s.v.toLocaleString('en-US') : s.v} duration={1.4} /></dd>
                  <dd aria-hidden className="mt-2 text-[0.8rem] font-medium text-muted">{s.k}</dd>
                </Rise>
              ))}
            </dl>
            <Rise delay={0.35} className="mt-10 flex flex-col gap-3 xs:flex-row">
              <Link to="/signup" className="pill-champagne">Create an organizer account</Link>
              <Link to="/login" className="pill-outline">Sign in</Link>
            </Rise>
          </div>
          <div ref={ref} className="relative lg:col-span-6 lg:order-1">
            {feature ? (
              // A real, random event from the catalogue (see useShowcase): its own poster when the organizer
              // uploaded one, otherwise the category artwork — with the title, date and venue over it.
              <Link to={`/events/${feature.slug}`} aria-label={`View ${feature.title}`}
                className="group relative block overflow-hidden rounded-[30px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                <Photo src={feature.poster || categoryImage(feature.category)} alt={`${feature.category} artwork for ${feature.title}`} parallax={7}
                  className="aspect-[4/5] sm:aspect-[5/4] lg:aspect-[4/4.6]" rounded="rounded-[30px]" />
                <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(12_13_12/0.8)_0%,rgb(12_13_12/0.18)_38%,rgb(12_13_12/0)_58%,rgb(12_13_12/0.5)_100%)]" />
                <div className="pointer-events-none absolute left-5 right-5 top-5 text-ivory sm:left-7 sm:top-7">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0C0D0C]/55 px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.18em] backdrop-blur-sm">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: catMeta(feature.category).dot }} aria-hidden />
                    {catShort(feature.category)}
                  </span>
                  <p className="mt-4 max-w-[86%] font-display text-[1.55rem] font-semibold leading-[1.08] tracking-[-0.01em] sm:text-[1.9rem]">{feature.title}</p>
                  <p className="mt-2 text-[0.8rem] font-medium text-ivory/80">{fmtDate(feature.date, 'EEEE, MMMM d')}{data.venueName(feature.venueId) ? ` · ${data.venueName(feature.venueId)}` : ''}</p>
                  <span className="mt-4 inline-flex items-center gap-1 text-[0.78rem] font-semibold text-champagne">View event <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden /></span>
                </div>
              </Link>
            ) : (
              <Photo src={PLACEHOLDER_IMAGE} alt="" parallax={7} className="aspect-[4/5] sm:aspect-[5/4] lg:aspect-[4/4.6]" rounded="rounded-[30px]" />
            )}
            <motion.div style={reduced ? undefined : { y: chipY }} className="glass absolute -right-1 bottom-[12%] w-[min(270px,70%)] rounded-[20px] p-4 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)] sm:-right-6">
              <p className="flex items-center justify-between text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-muted">Table 4 <span className="rounded-full bg-success/15 px-2 py-0.5 text-[0.65rem] tracking-normal text-success">8 / 8 seated</span></p>
              <div className="mt-3 flex -space-x-2">
                {Array.from({ length: 8 }, (_, i) => i).map((i) => (
                  <motion.span key={i} className="flex h-8 w-8 items-center justify-center rounded-full bg-[rgb(var(--c-surface2))] text-[0.7rem] font-bold text-ink ring-2 ring-[rgb(var(--c-surface))]"
                    initial={reduced ? false : { opacity: 0, transform: 'translateX(-8px)' }} whileInView={{ opacity: 1, transform: 'translateX(0px)', transitionEnd: REST }} viewport={{ once: true }} transition={{ duration: 0.5, ease, delay: 0.4 + i * 0.06 }}><UserRound className="h-3.5 w-3.5 text-muted" aria-hidden /></motion.span>
                ))}
              </div>
            </motion.div>
          </div>
        </div>

        <div className="mt-24 grid gap-4 sm:mt-28 md:grid-cols-6 lg:gap-5">
          <Tool i={0} className="md:col-span-6 lg:col-span-4" icon={LayoutGrid} title="Seating plans that sort themselves" body="Arrange tables visually, drag guests into place and auto-seat the rest. The table number appears on each guest’s pass.">
            <SeatingViz />
          </Tool>
          <Tool i={1} className="md:col-span-3 lg:col-span-2" icon={QrCode} title="Passes & check-in" body="Every confirmed guest gets a QR pass. Scan or search at the door; duplicates are caught.">
            <div className="mt-6 flex flex-1 items-end gap-4">
              <span className="relative overflow-hidden rounded-2xl bg-[#F2EDEB] p-2.5 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.4)]">
                <QR value="https://eventopia.app/pass" size={84} fg="#181C1D" bg="#F2EDEB" />
                {/* Scan line: a compositor-only CSS loop (transform on a full-size carrier, so the travel is still 12% → 86% of the code) — no per-frame JS or layout. */}
                {!reduced && <span aria-hidden className="qr-scan pointer-events-none absolute inset-0"><span className="absolute inset-x-1 top-0 h-[2px] rounded bg-[#CFB68F] shadow-[0_0_10px_#CFB68F]" /></span>}
              </span>
              <span className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1.5 text-[0.78rem] font-bold text-success"><ScanLine className="h-3.5 w-3.5" aria-hidden /> Checked in</span>
            </div>
          </Tool>
          <Tool i={2} className="md:col-span-3 lg:col-span-2" icon={MailCheck} title="Applications & RSVP links" body="Review applicants, then send private, expiring RSVP links. Guests answer without an account." />
          <Tool i={3} className="md:col-span-3 lg:col-span-2" icon={Wallet} title="Budget & providers" body="Plan by category, log expenses and keep venues and suppliers in one place." />
          <Tool i={4} className="md:col-span-3 lg:col-span-2" icon={FileCheck2} title="Feedback & certificates" body="Custom feedback forms, then certificates for everyone who attended." />
          <Tool i={5} className="md:col-span-6" icon={Sparkles} title="Gentle reminders, computed from your own data" body="Low RSVP rate? Budget creeping? Guests still unseated the day before? The studio points it out so nothing slips — calculated from your own event data.">
            <div className="mt-6 flex flex-wrap gap-2">
              {['Guests still unseated', 'RSVP rate is low — send a reminder', 'A budget line is over plan'].map((t, i) => (
                <motion.span key={t} className="rounded-full border border-champagne/30 bg-champagne/[0.08] px-3.5 py-1.5 text-[0.82rem] font-medium text-ink"
                  initial={reduced ? false : { opacity: 0, transform: lift(8) }} whileInView={{ opacity: 1, transform: lift(0), transitionEnd: REST }} viewport={{ once: true }} transition={{ duration: 0.6, ease, delay: 0.3 + i * 0.12 }}>{t}</motion.span>
              ))}
            </div>
          </Tool>
        </div>
      </div>
    </section>
  );
}

function Tool({ icon: Icon, title, body, className, children, i }: { icon: LucideIcon; title: string; body: string; className?: string; children?: React.ReactNode; i: number }) {
  return (
    <Rise i={i} className={className}>
      <div className="l-card group relative flex h-full flex-col overflow-hidden rounded-[26px] p-6 transition-[border-color,transform] duration-500 [transition-timing-function:cubic-bezier(.22,1,.36,1)] hover:-translate-y-1 hover:border-champagne/35 sm:p-7">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/25 transition-transform duration-500 group-hover:-rotate-6 dark:text-champagne"><Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden /></span>
        <h3 className="mt-5 text-[1.12rem] font-bold tracking-[-0.01em] text-ink">{title}</h3>
        <p className="l-body mt-2 max-w-xl">{body}</p>
        {children}
      </div>
    </Rise>
  );
}

/** Three tables whose rings draw in and whose seats settle one by one; the last empty seat fills (auto-seat). */
function SeatingViz() {
  const reduced = useReducedMotionPref();
  return (
    <div className="relative mt-7 grid flex-1 grid-cols-3 items-center gap-3 rounded-2xl border border-dashed border-ink/[0.12] px-3 py-6 sm:px-6" aria-hidden>
      {[6, 8, 6].map((n, t) => (
        <div key={t} className="relative mx-auto aspect-square w-full max-w-[128px]">
          <svg viewBox="0 0 100 100" className="absolute inset-[18%] h-[64%] w-[64%] overflow-visible">
            <motion.circle cx="50" cy="50" r="46" fill="rgb(var(--c-forest))" stroke="rgb(var(--c-champagne) / 0.6)" strokeWidth="2"
              initial={reduced ? false : ({ pathLength: 0, opacity: 0 } as never)} whileInView={{ pathLength: 1, opacity: 1 } as never} viewport={{ once: true }} transition={{ duration: 1.1, ease, delay: 0.2 + t * 0.15 }} />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[0.78rem] font-bold text-ivory">T{t + 1}</span>
          {Array.from({ length: n }, (_, k) => {
            const a = (k / n) * Math.PI * 2 - Math.PI / 2;
            const late = t === 1 && k === 5; // the seat auto-seat fills
            const filled = late || (k + t) % 4 !== 0;
            return (
              <motion.span key={k} className={cn('absolute h-3.5 w-3.5 rounded-full ring-2 ring-[rgb(var(--c-surface))]', filled ? 'bg-champagne' : 'bg-ink/15')}
                style={{ left: `calc(50% + ${Math.cos(a) * 44}% - 7px)`, top: `calc(50% + ${Math.sin(a) * 44}% - 7px)` }}
                initial={reduced ? false : { opacity: 0, transform: 'scale(0.4)' }} whileInView={{ opacity: 1, transform: 'scale(1)', transitionEnd: REST }} viewport={{ once: true }}
                transition={{ duration: 0.6, ease, delay: late ? 2.1 : 0.7 + t * 0.15 + k * 0.05 }} />
            );
          })}
        </div>
      ))}
      <motion.span className="absolute -top-3 right-4 inline-flex items-center gap-1.5 rounded-full bg-champagne px-3 py-1 text-[0.72rem] font-bold text-forest shadow-[0_6px_18px_-6px_rgb(var(--c-champagne)/0.8)]"
        initial={reduced ? false : { opacity: 0, transform: lift(6) }} whileInView={{ opacity: 1, transform: lift(0), transitionEnd: REST }} viewport={{ once: true }} transition={{ duration: 0.6, ease, delay: 1.8 }}>
        <Check className="h-3 w-3" strokeWidth={3} /> Auto-seated
      </motion.span>
    </div>
  );
}

/* ================================================================== Finale */

export function Finale() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotionPref();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });
  const glow = useTransform(scrollYProgress, [0, 1], [0.6, 1.05]);
  const glowO = useTransform(scrollYProgress, [0, 1], [0.2, 1]);
  const bloom = useRef<HTMLSpanElement>(null);
  useGSAP(() => {
    ensureGsap();
    const el = bloom.current; if (!el) return;
    if (reduced) { gsap.set(el, { opacity: 0.5 }); return; }
    gsap.timeline({ scrollTrigger: { trigger: el, start: 'top 85%', once: true } })
      .fromTo(el, { opacity: 0, scale: 0.55 }, { opacity: 1, scale: 1.08, duration: 1.1, ease: 'power3.out', delay: 0.45 })
      .to(el, { opacity: 0.5, scale: 1, duration: 1.6, ease: 'sine.inOut' });
  }, { dependencies: [reduced] });
  return (
    <section ref={ref} aria-labelledby="finale-title" data-scene="3" className="relative isolate overflow-hidden pb-[clamp(5rem,4rem+5vw,8rem)] pt-[clamp(6rem,4.5rem+7vw,11rem)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <motion.div className="absolute left-1/2 top-1/2 h-[80vmin] w-[80vmin] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(var(--c-champagne)/0.2),transparent)]"
          style={reduced ? undefined : { scale: glow, opacity: glowO }} />
      </div>
      <div className="l-wrap text-center">
        <Chapter n="05" center>Your table is waiting</Chapter>
        <Heading id="finale-title" text="Your next business event | starts *here*." className="l-h1 mx-auto mt-7 max-w-4xl" />
        <Lines delay={0.2} className="l-lead mx-auto mt-7 max-w-xl">Find something wonderful to attend this month — or open the studio and host it yourself.</Lines>
        <Rise delay={0.4} className="relative mt-10 flex flex-col justify-center gap-3 xs:flex-row">
          {/* CTA bloom: a soft champagne light swells behind the actions once, then settles. */}
          <span ref={bloom} aria-hidden className="l-bloom pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[220%] w-[min(560px,96%)] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0" />
          <Link to="/events" className="pill-champagne group">Explore events <ArrowRight className="h-[18px] w-[18px] transition-transform duration-500 group-hover:translate-x-1" aria-hidden /></Link>
          <Link to="/signup" className="pill-outline">Host an event</Link>
        </Rise>
      </div>
    </section>
  );
}

/**
 * Thin upcoming-events ticker between hero and content. Drifts left endlessly at a steady reading pace
 * (Marquee: compositor-run, seamless); hover or focus glides it to a stop, drag moves it, and the pause
 * button stops it.
 */
/** Shown in the ticker until real events are published: what Eventopia does, in a few words. */
const TICKER_COPY = ['Publish an event in three steps', 'Review every application', 'Private RSVP links — no guest accounts', 'QR passes on every phone', 'Seating plans & door check-in', 'Feedback & certificates', 'Prices in Philippine pesos (₱)'];

export function Ticker({ data }: { data: LandingData }) {
  const list = data.upcoming.slice(0, 10);
  return (
    <motion.section aria-label={list.length ? 'Upcoming events' : 'What Eventopia does'} className="l-ticker relative border-y border-ink/[0.08] py-4"
      initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ duration: dur.slow }}>
      <Marquee label={list.length ? 'Upcoming events' : 'What Eventopia does'} speed={38} trackClassName="l-ticker-track" className="pr-11 sm:pr-12"
        controlClassName="absolute right-2 top-1/2 -translate-y-1/2 sm:right-3">
        {(dup) => (
          <ul className="flex items-center gap-8 pr-8">
            {!list.length && TICKER_COPY.map((t) => (
              <li key={t} className="flex items-center gap-8">
                <span className="whitespace-nowrap text-[0.9rem] font-medium text-ink/75">{t}</span>
                <span className="text-[0.6rem] text-champagne/70" aria-hidden>✦</span>
              </li>
            ))}
            {list.map((e) => (
              <li key={e.id} className="flex items-center gap-8">
                <Link to={`/events/${e.slug}`} tabIndex={dup ? -1 : undefined} draggable={false} className="whitespace-nowrap text-[0.9rem] font-medium text-ink/75 transition-colors duration-300 hover:text-ink">
                  <span className="l-display mr-2 italic text-gold-ink dark:text-champagne">{fmtDate(e.date, 'MMM d')}</span>{e.title}
                </Link>
                <span className="text-[0.6rem] text-champagne/70" aria-hidden>✦</span>
              </li>
            ))}
          </ul>
        )}
      </Marquee>
    </motion.section>
  );
}
