import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, AnimatePresence } from 'framer-motion';
import { Check, ClipboardCheck, Compass, MailCheck, Search, Ticket, Award, Send, type LucideIcon } from 'lucide-react';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { QR } from '@/components/ui/QR';
import { PLACEHOLDER_IMAGE } from '@/lib/eventImages';
import { cn, fmtDate, fmtTime } from '@/lib/utils';
import type { LandingData } from '../useLandingData';
import { getLenis, glideEase } from '../smooth';
import { Chapter, Heading, ease } from './kit';
import { Lines } from './scene';
import { Marquee } from './Marquee';

type Step = { icon: LucideIcon; key: string; title: string; body: string };
const STEPS: Step[] = [
  { icon: Compass, key: 'discover', title: 'Discover', body: 'Browse by date or format. Every event shows its venue, programme and how to get in.' },
  { icon: ClipboardCheck, key: 'apply', title: 'Apply — or be invited', body: 'Open events take a one-minute application. Private ones arrive by invitation only.' },
  { icon: MailCheck, key: 'invite', title: 'Your invitation', body: 'Once approved, your invitation brings a private RSVP link. No account, no password.' },
  { icon: Send, key: 'rsvp', title: 'RSVP in one tap', body: 'Confirm or decline from the link. Confirming creates your registration straight away.' },
  { icon: Ticket, key: 'pass', title: 'Pass, table & certificate', body: 'Your QR pass, schedule and table number live behind the same link. Afterwards: feedback and a certificate.' },
];

function usePinnable() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const m = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
    const on = () => setOk(m.matches);
    on(); m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return ok;
}

/**
 * Nº 03 — the guest journey. Desktop: the section pins and a phone steps through Discover → Apply →
 * Invitation → RSVP → Pass as you scroll, with the step list tracking alongside (click a step to glide
 * there). Touch devices and reduced motion get a swipeable row of cards — no pinning, no scroll-jacking.
 */
export function Journey({ data }: { data: LandingData }) {
  const reduced = useReducedMotionPref();
  const pin = usePinnable() && !reduced;
  const sample = sampleFrom(data);

  return (
    <section id="how" aria-labelledby="how-title" data-scene="2" className="relative isolate">
      <div className="mx-2 overflow-clip rounded-[32px] bg-[#ECE6E2] text-ink ring-1 ring-[#C3A48A]/25 sm:mx-4 sm:rounded-[44px] dark:bg-[#171A1B] dark:text-[#ECEAE6] dark:ring-0 dark:ring-1 dark:ring-[#CFB68F]/[0.12]">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
          <div className="absolute -left-[10%] top-0 h-[60vmax] w-[60vmax] rounded-full bg-[radial-gradient(closest-side,rgb(var(--c-champagne)/0.12),transparent)]" />
          <div className="absolute -right-[15%] bottom-0 h-[60vmax] w-[60vmax] rounded-full bg-[radial-gradient(closest-side,rgb(var(--c-sage)/0.1),transparent)]" />
        </div>
        <div className="l-wrap relative pt-[clamp(5rem,3.5rem+5vw,8rem)]">
          <div className="max-w-2xl dark:[&_.l-display]:!text-[#ECEAE6]">
            <Chapter n="03" className="!text-[#785F43] dark:!text-[#E2C9A5]">How it works</Chapter>
            <Heading id="how-title" text="From first glance | to the *front* door." className="l-h2 mt-5" />
            <Lines delay={0.15} className="l-lead mt-6 max-w-lg !text-ink/70 dark:!text-[#ECEAE6]/70">Guests never create an account. One private link carries them from application to the evening itself.</Lines>
          </div>
        </div>
        {pin ? <Pinned sample={sample} /> : <Swipe sample={sample} />}
      </div>
    </section>
  );
}

/** A Discover card inside the phone: a real event when one is published, otherwise neutral copy. */
type DiscoverCard = { id: string; title: string; date: string; photo: string };
/** Content for the phone screens — real showcased events, or generic labels when nothing is published. */
type Sample = { title: string; date: string; doors: string; dateLong: string; time: string; venue: string; cards: DiscoverCard[] };

const SAMPLE_CARDS: DiscoverCard[] = [
  { id: 'a', title: 'Your event', date: 'Event date', photo: PLACEHOLDER_IMAGE },
  { id: 'b', title: 'Your next event', date: 'Event date', photo: PLACEHOLDER_IMAGE },
];
const SAMPLE: Sample = { title: 'Your event', date: 'TBA', doors: 'TBA', dateLong: 'Event date', time: 'Start time', venue: 'Venue', cards: SAMPLE_CARDS };

/** Follow the random showcase line-up; the phone's Discover cards show the first two events. */
function sampleFrom(data: LandingData): Sample {
  const [lead] = data.showcase;
  if (!lead) return SAMPLE;
  const cards = data.showcase.slice(0, 2).map((e) => ({
    id: e.id, title: e.title, date: fmtDate(e.date, 'MMM d'), photo: e.poster || PLACEHOLDER_IMAGE,
  }));
  if (cards.length < 2) cards.push(...SAMPLE_CARDS.slice(cards.length));
  return {
    title: lead.title,
    date: fmtDate(lead.date, 'MMM d'),
    doors: lead.startTime,
    dateLong: fmtDate(lead.date, 'MMM d'),
    time: fmtTime(lead.startTime),
    venue: data.venueName(lead.venueId) ?? 'Venue',
    cards,
  };
}

function Pinned({ sample }: { sample: Sample }) {
  const track = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });
  const [i, setI] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) => setI(Math.min(STEPS.length - 1, Math.max(0, Math.floor(p * STEPS.length * 0.999)))));
  const rail = useTransform(smooth, [0, 1], [0, 1]);
  const phoneRot = useTransform(smooth, [0, 0.5, 1], [-1.5, 0, 1.2]);
  const go = (k: number) => {
    const el = track.current; if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - innerHeight;
    const to = top + span * ((k + 0.5) / STEPS.length);
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(to, { duration: 1.1, easing: glideEase });
    else window.scrollTo({ top: to, behavior: 'smooth' });
  };
  return (
    <div ref={track} className="relative" style={{ height: `${STEPS.length * 75 + 25}vh` }}>
      <div className="sticky top-0 flex h-[100svh] items-center">
        <div className="l-wrap grid grid-cols-12 items-center gap-10">
          <ol className="relative col-span-6 xl:col-span-5" aria-label="Guest journey steps">
            <span aria-hidden className="absolute bottom-6 left-[23px] top-6 w-px bg-ink/10 dark:bg-white/10" />
            <motion.span aria-hidden className="absolute bottom-6 left-[23px] top-6 w-px origin-top bg-gradient-to-b from-[#B49574] to-[#C3A48A] dark:from-[#E2C9A5] dark:to-[#CFB68F]" style={{ scaleY: rail }} />
            {STEPS.map((s, k) => {
              const on = k === i, past = k < i;
              return (
                <li key={s.key} className="relative">
                  <button type="button" onClick={() => go(k)} aria-current={on ? 'step' : undefined}
                    className="group flex w-full items-start gap-5 rounded-2xl py-3.5 pr-4 text-left">
                    <span className={cn('relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,color] duration-500',
                      on ? 'border-[#E2C9A5] bg-[#E2C9A5] text-[#181C1D]' : past ? 'border-[#B49574]/60 bg-[#F5EFED] text-[#7D6447] dark:border-[#CFB68F]/60 dark:bg-[#181C1D] dark:text-[#E2C9A5]' : 'border-ink/15 bg-[#ECE6E2] text-ink/45 group-hover:border-ink/35 group-hover:text-ink/80 dark:border-white/15 dark:bg-[#171A1B] dark:text-white/45 dark:group-hover:border-white/35 dark:group-hover:text-white/80')}>
                      {past ? <Check className="h-5 w-5" strokeWidth={2.2} aria-hidden /> : <s.icon className="h-5 w-5" strokeWidth={1.8} aria-hidden />}
                    </span>
                    <span className="min-w-0 pt-2.5">
                      <span className={cn('block text-[1.06rem] font-semibold tracking-[-0.01em] transition-colors duration-500', on ? 'text-ink dark:text-[#ECEAE6]' : 'text-ink/55 group-hover:text-ink/80 dark:text-[#ECEAE6]/50 dark:group-hover:text-[#ECEAE6]/80')}>{s.title}</span>
                      <motion.span className="block overflow-hidden" initial={false} animate={{ height: on ? 'auto' : 0, opacity: on ? 1 : 0 }} transition={{ duration: 0.55, ease }}>
                        <span className="block max-w-sm pt-2 text-[0.95rem] leading-relaxed text-ink/70 dark:text-[#ECEAE6]/65">{s.body}</span>
                      </motion.span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="col-span-6 flex justify-center xl:col-span-6 xl:col-start-7">
            <motion.div style={{ rotate: phoneRot }} className="relative">
              <div aria-hidden className="absolute left-1/2 top-1/2 -z-10 h-[120%] w-[160%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(var(--c-champagne)/0.18),transparent)]" />
              <Phone><Screens i={i} sample={sample} /></Phone>
              <p className="mt-6 text-center text-[0.78rem] font-semibold uppercase tracking-[0.2em] text-ink/55 tabular-nums dark:text-[#ECEAE6]/45">Step {i + 1} of {STEPS.length}</p>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Touch / reduced motion / narrower screens: the five step cards drift left in an endless row
 * (Marquee — compositor-run, seamless, steady reading pace). Hover or focus glides it to a stop, a
 * horizontal drag moves it by hand (vertical swipes still scroll the page). No pause button here (user request, 8i).
 * The row fades in once as a whole; the cards themselves never animate, so nothing flickers.
 */
function Swipe({ sample }: { sample: Sample }) {
  return (
    <motion.div className="pb-16 pt-12 sm:pb-20" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, amount: 0.05 }} transition={{ duration: 0.8, ease }}>
      <Marquee label="Guest journey steps" speed={26} gapClassName="gap-4 pr-4" trackClassName="py-1" control={false}>
        {() => STEPS.map((s, k) => (
          <div key={s.key} className="w-[min(78vw,320px)] shrink-0">
            <div className="h-full rounded-[28px] border border-ink/[0.08] bg-[#F5EFED] p-5 dark:border-white/[0.08] dark:bg-white/[0.04]">
              <div className="mx-auto w-[min(220px,100%)]"><Phone small><Screens i={k} sample={sample} still /></Phone></div>
              <p className="mt-5 flex items-center gap-3 text-[0.75rem] font-semibold uppercase tracking-[0.2em] text-[#7D6447] dark:text-[#E2C9A5]"><span className="tabular-nums">0{k + 1}</span>{s.title}</p>
              <p className="mt-2.5 text-[0.95rem] leading-relaxed text-ink/70 dark:text-[#ECEAE6]/70">{s.body}</p>
            </div>
          </div>
        ))}
      </Marquee>
    </motion.div>
  );
}

function Phone({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <div className={cn('l-phone relative', small ? 'w-full' : 'w-[min(300px,26vw)]')} aria-hidden>
      <div className="l-screen relative aspect-[9/19]">
        <div className="absolute left-1/2 top-2.5 z-20 h-[18px] w-[76px] -translate-x-1/2 rounded-full bg-black" />
        <div className="flex items-center justify-between px-6 pt-3 text-[0.6rem] font-semibold text-white/80"><span>7:30</span><span className="flex gap-1"><i className="block h-1.5 w-3 rounded-sm bg-white/70" /><i className="block h-1.5 w-1.5 rounded-full bg-white/70" /></span></div>
        {children}
      </div>
    </div>
  );
}

function Screens({ i, sample, still }: { i: number; sample: Sample; still?: boolean }) {
  const reduced = useReducedMotionPref();
  const screens = [<Discover key="d" sample={sample} />, <Apply key="a" e={sample} />, <Invite key="i" e={sample} />, <Rsvp key="r" e={sample} />, <PassScreen key="p" e={sample} />];
  if (still) return <div className="absolute inset-0 top-8 px-3.5 pb-4">{screens[i]}</div>;
  return (
    <div className="absolute inset-0 top-8 overflow-hidden px-3.5 pb-4">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={i} className="absolute inset-x-3.5 bottom-4 top-0"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 36, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -28, scale: 0.98 }} transition={{ duration: 0.6, ease }}>
          {screens[i]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ---- the five screens (tiny, legible, neutral placeholder content) ---- */

const Bar = ({ title }: { title: string }) => (
  <div className="flex items-center justify-between pb-3 pt-2"><span className="font-display text-[0.95rem]">{title}</span><span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[0.55rem] font-bold">A</span></div>
);

function Discover({ sample }: { sample: Sample }) {
  return (
    <div className="flex h-full flex-col">
      <Bar title="Discover" />
      <div className="flex items-center gap-2 rounded-full bg-white/[0.07] px-3 py-2 text-[0.62rem] text-white/50"><Search className="h-3 w-3" />Search events</div>
      <div className="mt-2.5 flex gap-1.5 overflow-hidden">{['All', 'Conference', 'Workshop', 'Launch'].map((c, k) => <span key={c} className={cn('shrink-0 rounded-full px-2.5 py-1 text-[0.55rem] font-semibold', k === 0 ? 'bg-[#E2C9A5] text-[#181C1D]' : 'bg-white/[0.07] text-white/70')}>{c}</span>)}</div>
      <div className="mt-3 space-y-2.5">
        {sample.cards.map((e, k) => (
          <div key={e.id} className={cn('overflow-hidden rounded-2xl bg-white/[0.06]', k === 0 && 'ring-1 ring-[#E2C9A5]/50')}>
            <img src={e.photo} alt="" className="aspect-[16/8] w-full object-cover" loading="lazy" decoding="async" />
            <div className="p-2.5"><p className="truncate text-[0.52rem] font-bold uppercase tracking-[0.14em] text-[#E2C9A5]">{e.date}</p><p className="mt-0.5 truncate text-[0.72rem] font-semibold">{e.title}</p></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Apply({ e }: { e: Sample }) {
  return (
    <div className="flex h-full flex-col">
      <Bar title="Apply" />
      <p className="text-[0.6rem] text-white/55">Applying for</p>
      <p className="text-[0.78rem] font-semibold leading-snug">{e.title}</p>
      <div className="mt-3 space-y-2">
        {[['Full name', 'Your name'], ['Email', 'you@example.com']].map(([k, v]) => (
          <div key={k}><p className="text-[0.52rem] font-semibold uppercase tracking-[0.12em] text-white/45">{k}</p><p className="mt-1 rounded-xl bg-white/[0.07] px-2.5 py-2 text-[0.64rem]">{v}</p></div>
        ))}
        <div><p className="text-[0.52rem] font-semibold uppercase tracking-[0.12em] text-white/45">Why you’d like to come</p><p className="mt-1 h-14 rounded-xl bg-white/[0.07] px-2.5 py-2 text-[0.6rem] leading-relaxed text-white/80">A line or two about why you’d like to come.<span className="ml-0.5 inline-block h-2.5 w-px translate-y-0.5 animate-pulse bg-white/80" /></p></div>
      </div>
      <span className="mt-auto rounded-full bg-[#E2C9A5] py-2.5 text-center text-[0.68rem] font-bold text-[#181C1D]">Send application</span>
      <p className="mt-2 text-center text-[0.52rem] text-white/45">Takes about a minute · no account</p>
    </div>
  );
}

function Invite({ e }: { e: Sample }) {
  return (
    <div className="flex h-full flex-col">
      <Bar title="Inbox" />
      <div className="rounded-2xl bg-[#F2EDEB] p-3.5 text-[#1D2223]">
        <p className="text-[0.5rem] font-bold uppercase tracking-[0.2em] text-[#9B816B]">You’re approved</p>
        <p className="mt-2 font-display text-[0.95rem] leading-tight">{e.title}</p>
        <p className="mt-1.5 text-[0.58rem] text-[#4A4E4F]">{e.dateLong} · {e.time}</p>
        <p className="mt-2.5 text-[0.6rem] leading-relaxed text-[#4A4E4F]">Dear guest, the hosts would love to have you. Please let them know if you can make it.</p>
        <span className="mt-3 block rounded-full bg-[#1F2526] py-2 text-center text-[0.62rem] font-bold text-[#F2EDEB]">Open your invitation</span>
        <p className="mt-2 text-center text-[0.48rem] text-[#4A4E4F]/70">Private link · expires in 7 days</p>
      </div>
      <div className="mt-3 space-y-2 opacity-50">{[0, 1].map((k) => <div key={k} className="h-9 rounded-xl bg-white/[0.06]" />)}</div>
    </div>
  );
}

function Rsvp({ e }: { e: Sample }) {
  return (
    <div className="flex h-full flex-col">
      <Bar title="RSVP" />
      <p className="text-[0.78rem] font-semibold leading-snug">{e.title}</p>
      <p className="mt-3 font-display text-[1.05rem]">Will you attend?</p>
      <div className="mt-3 space-y-2">
        <span className="flex items-center justify-between rounded-2xl bg-[#E2C9A5] px-3 py-2.5 text-[0.68rem] font-bold text-[#181C1D]">Joyfully accept <Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
        <span className="block rounded-2xl border border-white/15 px-3 py-2.5 text-[0.68rem] font-semibold text-white/60">Regretfully decline</span>
      </div>
      <div className="mt-auto rounded-2xl bg-[#9AAB7A]/[0.14] p-3 text-[0.62rem] text-[#A9B98A]">
        <p className="flex items-center gap-1.5 font-bold"><Check className="h-3 w-3" strokeWidth={3} /> You’re confirmed</p>
        <p className="mt-1 text-[#E0D2C7]/80">Your pass is ready behind this link.</p>
      </div>
    </div>
  );
}

function PassScreen({ e }: { e: Sample }) {
  return (
    <div className="flex h-full flex-col">
      <Bar title="Your pass" />
      <div className="overflow-hidden rounded-2xl bg-[linear-gradient(170deg,#2A3031,#181C1D)] ring-1 ring-white/10">
        <img src={PLACEHOLDER_IMAGE} alt="" className="aspect-[16/7] w-full object-cover" loading="lazy" decoding="async" />
        <div className="p-3">
          <p className="truncate text-[0.72rem] font-semibold">{e.title}</p>
          <p className="truncate text-[0.55rem] text-white/55">{e.venue}</p>
          <div className="mt-2.5 grid grid-cols-3 border-y border-dashed border-white/15 py-2 text-[0.5rem] uppercase tracking-[0.14em] text-white/50">
            <span>Date<b className="mt-0.5 block text-[0.66rem] normal-case tracking-normal text-white">{e.date}</b></span>
            <span>Doors<b className="mt-0.5 block text-[0.66rem] normal-case tracking-normal text-white">{e.doors}</b></span>
            <span>Table<b className="mt-0.5 block font-display text-[0.85rem] normal-case tracking-normal text-[#E2C9A5]">—</b></span>
          </div>
          <div className="mt-3 flex justify-center"><span className="rounded-lg bg-[#F2EDEB] p-1.5"><QR value="https://eventopia.app/pass" size={72} fg="#181C1D" bg="#F2EDEB" /></span></div>
        </div>
      </div>
      <p className="mt-auto flex items-center justify-center gap-1.5 text-[0.56rem] text-white/50"><Award className="h-3 w-3" /> Certificate unlocks after the event</p>
    </div>
  );
}
