import { useEffect, useRef, useState } from 'react';
import { platformOf } from '@/lib/platform';
import { Link } from 'react-router-dom';
import { motion, useMotionTemplate, useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from 'framer-motion';
import { ArrowRight, Check, MapPin } from 'lucide-react';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { useData } from '@/store/data';
import { QR } from '@/components/ui/QR';
import { PLACEHOLDER_IMAGE } from '@/lib/eventImages';
import type { CampusEvent } from '@/types';
import type { LandingData } from '../useLandingData';
import { Heading, REST, dur, ease, lift as rise3d, useBootReady } from './kit';
import { ScrollTrigger, ensureGsap, gsap, useGSAP } from './scene';
import { Atmosphere, Leaves } from './Atmosphere';

/**
 * The hero's showcase Event pass (design after the reference card, uploads/image-19.png). It shows a
 * real published event when there is one (a random pick from the landing data) and falls back to a
 * neutral placeholder — generic field values and the placeholder artwork — when nothing is published.
 */
type PassContent = {
  title: string; venue: string; date: string; dateLong: string; doors: string;
  team: string; guest: string; code: string; photo: string; qr: string;
};
const SHOWCASE: PassContent = {
  title: 'Your event, here',
  venue: 'Venue · City',
  // Digit placeholders keep the departures-board roll on Date / Doors.
  date: '00/00', dateLong: 'date to be announced',
  doors: '00:00',
  team: 'General',
  guest: 'Guest name',
  code: 'EV-0000-0000',
  photo: PLACEHOLDER_IMAGE,
  qr: 'https://eventopia.app/pass',
};

const CURRENT_HERO_SUBTITLE = 'Discover and host memorable events from intimate dinners to community celebrations.';
const LEGACY_HERO_SUBTITLE = 'Discover and host memorable events — from intimate dinners to community celebrations.';

/** The pass follows the showcased event; the guest details stay neutral (it is a demo pass). */
function passContent(event?: CampusEvent, venue?: string): PassContent {
  if (!event) return SHOWCASE;
  return {
    title: event.title,
    venue: venue || 'Venue to be announced',
    date: event.date.slice(5).replace('-', '/'),
    dateLong: event.date,
    doors: event.startTime,
    team: 'General',
    guest: 'Guest name',
    code: 'EV-0000-0000',
    photo: event.poster || PLACEHOLDER_IMAGE,
    qr: event.slug ? `https://eventopia.app/events/${event.slug}` : SHOWCASE.qr,
  };
}

/**
 * Hero (theme v2). Headline, actions and the guest's Event pass — photo, Date / Doors / Table, guest,
 * code and QR — with neutral placeholder content. Lighting is the hero's own: soft sunlight
 * and window shadows in light mode, a spotlight beam with drifting dust in dark mode. Scrolling away
 * tips the pass gently back into the page.
 *
 * Micro-animations — "the living pass" (Round 8p). The hero quietly acts out what the product does:
 *  · the eyebrow count rolls up and its dot pings like a live beacon;
 *  · "intelligently" catches a slow light sweep every few seconds (after its one-time reveal sheen);
 *  · Explore events is magnetic (leans toward the cursor) and its arrow loops through; Host an event
 *    traces its outline with a champagne light on hover; the small links' icons nudge on hover;
 *  · the pass floats (its shadow breathes with it), turns toward the cursor in 3D with a foil sheen
 *    that follows the pointer and a photo that shifts behind the glass for depth;
 *  · Date / Doors / Table roll in like a departures board and the ticket code decodes itself;
 *  · every ~10 s the pass is "scanned": brackets lock onto the QR, a laser sweeps it, a check pops and
 *    the code line flips to "Checked in · 6:52 PM", then resets.
 * All of it pauses off screen, uses transforms / opacity only, ignores touch for pointer effects, and is
 * switched off entirely under reduced motion (the composed final state is shown).
 */
export function Hero({ data }: { data: LandingData }) {
  const ready = useBootReady();
  const reduced = useReducedMotionPref();
  const copy = useData((s) => platformOf(s.platform));
  const heroSubtitle = copy.heroSubtitle === LEGACY_HERO_SUBTITLE ? CURRENT_HERO_SUBTITLE : copy.heroSubtitle;
  const show = ready || reduced;
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const tilt = useTransform(scrollYProgress, [0, 1], [0, 14]);
  const lift = useTransform(scrollYProgress, [0, 1], [0, -90]);
  const fade = useTransform(scrollYProgress, [0.5, 1], [1, 0.25]);
  const textY = useTransform(scrollYProgress, [0, 1], [0, -50]);
  const wide = useWide();
  const count = useCountUp(data.upcoming.length, show && !reduced);
  const pointer = usePassPointer(reduced);
  const showcase = data.showcase[0];

  // "Alive" layer (GSAP): once the entrance has played, a glint crosses the pass every few seconds and
  // the hero light drifts very slowly. Both pause while the hero is off screen; none under reduced motion.
  useGSAP(() => {
    ensureGsap();
    const root = ref.current;
    if (!root || !show || reduced) return;
    const q = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T & Element>(sel) as unknown as HTMLElement | null;
    const glint = q('.hero-glint');
    const drift = gsap.utils.toArray<HTMLElement>('.hero-drift', root);
    // One choreographed loop: glint crosses the pass → the pass gets scanned and checked in → rest.
    const tl = gsap.timeline({ repeat: -1, repeatDelay: 3.5, delay: 2.15 });
    if (glint) tl.fromTo(glint, { xPercent: -120, opacity: 0 }, { xPercent: 120, opacity: 1, duration: 1.5, ease: 'power2.inOut' }).set(glint, { opacity: 0 });
    const qr = q('.hero-pass-qr'), frame = q('.hero-scan-frame'), laser = q('.hero-scan-laser'), ok = q('.hero-scan-ok'), code = q('.hero-status-code'), okLine = q('.hero-status-ok');
    if (qr && frame && laser && ok) {
      tl.addLabel('scan', '+=1.1')
        .fromTo(frame, { opacity: 0, scale: 1.22 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power3.out' }, 'scan')
        .fromTo(laser, { y: 0, opacity: 0 }, { opacity: 1, duration: 0.12 }, 'scan+=0.28')
        .to(laser, { y: () => qr.clientHeight - 14, duration: 0.8, ease: 'power1.inOut' }, 'scan+=0.28')
        .to(laser, { opacity: 0, duration: 0.15 }, '>-0.06')
        .fromTo(ok, { scale: 0, rotation: -35 }, { scale: 1, rotation: 0, duration: 0.55, ease: 'back.out(2.4)' }, '>-0.04')
        .to(frame, { opacity: 0, scale: 1.08, duration: 0.45, ease: 'power2.out' }, '<+0.15');
      // The status line starts parked below (CSS); hand that offset to GSAP as yPercent so y stays 0.
      if (okLine) gsap.set(okLine, { y: 0, yPercent: 115 });
      if (code && okLine) tl.to(code, { yPercent: -115, duration: 0.5, ease: 'power3.inOut' }, '<-0.1').fromTo(okLine, { yPercent: 115 }, { yPercent: 0, duration: 0.5, ease: 'power3.inOut' }, '<');
      tl.to(ok, { scale: 0, duration: 0.35, ease: 'power2.in' }, '+=2.4');
      if (code && okLine) tl.to(okLine, { yPercent: 115, duration: 0.5, ease: 'power3.inOut' }, '<').to(code, { yPercent: 0, duration: 0.5, ease: 'power3.inOut' }, '<');
    }
    // The pass floats; its shadow tightens and fades a touch at the top of each breath.
    const float = q('.hero-float'), shadow = q('.hero-pass-shadow');
    const fl = [float && gsap.to(float, { y: -9, duration: 3.6, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 1.35 }),
      shadow && gsap.to(shadow, { scaleX: 0.86, opacity: 0.62, duration: 3.6, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 1.35 })].filter(Boolean) as gsap.core.Tween[];
    const dr = drift.map((el, k) => gsap.to(el, { x: k ? -22 : 26, y: k ? 12 : -14, rotation: k ? -0.8 : 0.6, duration: 16 + k * 3, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    const all = [tl, ...fl, ...dr];
    ScrollTrigger.create({ trigger: root, start: 'top bottom', end: 'bottom top', onToggle: (self) => all.forEach((t) => (self.isActive ? t.resume() : t.pause())) });
  }, { scope: ref, dependencies: [show, reduced] });

  const rise = (d: number) => ({
    initial: reduced ? false as const : { opacity: 0, transform: rise3d(22), filter: 'blur(6px)' },
    animate: show ? { opacity: 1, transform: rise3d(0), filter: 'blur(0px)', transitionEnd: { filter: 'none', ...REST } } : undefined,
    transition: { duration: dur.base + 0.15, ease, delay: d },
  });

  return (
    <section ref={ref} id="hero" aria-labelledby="hero-title" className="relative isolate overflow-hidden pt-[calc(var(--safe-top)+76px)]"
      onPointerMove={pointer.onMove} onPointerLeave={pointer.onLeave}>
      <HeroLight show={show} reduced={reduced} />

      <div className="l-wrap grid min-h-[calc(100svh-76px)] items-center gap-x-10 gap-y-14 pb-16 pt-10 lg:grid-cols-12 lg:pb-24 lg:pt-6">
        <motion.div className="relative z-10 lg:col-span-6 xl:col-span-6" style={reduced || !wide ? undefined : { y: textY }}>
          <motion.p {...rise(0.05)} className="l-eyebrow">
            <span className="hero-beacon relative h-2 w-2 rounded-full bg-[#D9BB8E] dark:h-1.5 dark:w-1.5 dark:bg-[#9A9A94]" aria-hidden />
            {data.upcoming.length
              ? <><span className="tabular-nums" data-testid="hero-count">{count}</span> {copy?.heroEyebrow || 'events this season'}</>
              : 'Events, invitations & check-in'}
          </motion.p>
          <Heading as="h1" id="hero-title" play={show} delay={0.09} text="Every business event, | *intelligently* managed." className="l-h1 mt-6" />
          <motion.p {...rise(0.3)} className="l-lead mt-7 max-w-[33rem]">
            {heroSubtitle || CURRENT_HERO_SUBTITLE} Apply in a minute, answer your invitation from one private link, and keep your pass on your phone.
          </motion.p>
          <motion.div {...rise(0.36)} className="mt-9 flex flex-col gap-3 xs:flex-row">
            <Magnetic reduced={reduced}>
              <Link to="/events" className="pill-champagne group w-full xs:w-auto">Explore events
                <span aria-hidden className="relative -mr-1 flex h-[18px] w-[22px] items-center justify-center overflow-hidden">
                  <ArrowRight className="h-[18px] w-[18px] transition-transform duration-500 [transition-timing-function:cubic-bezier(.22,1,.36,1)] group-hover:translate-x-[160%]" />
                  <ArrowRight className="absolute h-[18px] w-[18px] -translate-x-[160%] transition-transform duration-500 [transition-timing-function:cubic-bezier(.22,1,.36,1)] group-hover:translate-x-0" />
                </span>
              </Link>
            </Magnetic>
            <Magnetic reduced={reduced} strength={0.12}>
              <Link to="/signup" className="pill-outline hero-host w-full xs:w-auto">Host an event</Link>
            </Magnetic>
          </motion.div>
          {/* Light mode: icons and dividers. Dark mode: plain text. (Both as in the references.) */}
          <motion.div {...rise(0.42)} className="hero-links mt-8 flex flex-wrap items-center gap-y-2 text-[0.9rem]">
            <span className="hero-link-item text-muted dark:text-[#7E7F7A]">Already invited?</span>
            <Link to="/guest/access" className="hero-link-item l-link text-[#3A393B] dark:text-[#D7D9D1]">Open your invitation</Link>
            <Link to="/status" className="hero-link-item l-link text-[#3A393B] dark:text-[#D7D9D1]">Check an application</Link>
          </motion.div>
        </motion.div>

        <motion.div className="relative lg:col-span-6" style={reduced || !wide ? undefined : { y: lift, opacity: fade }}>
          <EventPass show={show} reduced={reduced} tilt={tilt} pointer={pointer} event={showcase} venue={showcase ? data.venueName(showcase.venueId) : undefined} />
        </motion.div>
      </div>
    </section>
  );
}


function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = matchMedia('(min-width: 1024px)');
    const on = () => setWide(m.matches);
    on(); m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Counts up to `target` once (ease-out), when `play` turns on. Server and first render show the final number. */
function useCountUp(target: number, play: boolean) {
  const [n, setN] = useState(target);
  useEffect(() => {
    if (!play || target <= 0) { setN(target); return; }
    let raf = 0, t0 = 0;
    const step = (t: number) => {
      if (!t0) t0 = t;
      const p = Math.min(1, (t - t0) / 1100);
      setN(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    setN(0);
    const id = window.setTimeout(() => { raf = requestAnimationFrame(step); }, 350);
    return () => { window.clearTimeout(id); cancelAnimationFrame(raf); };
  }, [play, target]);
  return n;
}

/**
 * Pointer → pass. The pass turns toward the cursor anywhere in the hero (gently from afar, up to 9° over
 * the card) on springs, and a foil highlight follows the pointer across it. Mouse only — touch and pen
 * scrolling never tilt it — and nothing at all under reduced motion.
 */
function usePassPointer(reduced: boolean) {
  const passRef = useRef<HTMLDivElement>(null);
  const spring = { stiffness: 140, damping: 18, mass: 0.6 };
  const rx = useSpring(0, spring), ry = useSpring(0, spring);
  const mx = useMotionValue(50), my = useMotionValue(28);
  const glare = useSpring(0, { stiffness: 110, damping: 22 });
  const onMove = (e: React.PointerEvent) => {
    if (reduced || e.pointerType !== 'mouse' || !passRef.current) return;
    const r = passRef.current.getBoundingClientRect();
    if (!r.width) return;
    const nx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), ny = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const far = Math.max(1, Math.abs(nx), Math.abs(ny));
    const k = 9 / Math.sqrt(far); // continuous at the card edge, softer the further away you are
    const c = (v: number) => Math.max(-1, Math.min(1, v));
    ry.set(c(nx) * k); rx.set(-c(ny) * k);
    mx.set(Math.max(-20, Math.min(120, ((e.clientX - r.left) / r.width) * 100)));
    my.set(Math.max(-20, Math.min(120, ((e.clientY - r.top) / r.height) * 100)));
    glare.set(far <= 1 ? 1 : 0.3);
  };
  const onLeave = () => { rx.set(0); ry.set(0); glare.set(0); };
  return { passRef, rx, ry, mx, my, glare, onMove, onLeave };
}
type PassPointer = ReturnType<typeof usePassPointer>;

/** Leans toward the cursor a few pixels (capped) and springs back — a "magnetic" call to action. */
function Magnetic({ children, reduced, strength = 0.2 }: { children: React.ReactNode; reduced: boolean; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 220, damping: 15, mass: 0.5 }), y = useSpring(0, { stiffness: 220, damping: 15, mass: 0.5 });
  return (
    <motion.div ref={ref} className="flex" style={reduced ? undefined : { x, y }}
      onPointerMove={(e) => {
        if (reduced || e.pointerType !== 'mouse' || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set(Math.max(-9, Math.min(9, (e.clientX - r.left - r.width / 2) * strength)));
        y.set(Math.max(-6, Math.min(6, (e.clientY - r.top - r.height / 2) * strength * 1.4)));
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}>
      {children}
    </motion.div>
  );
}

/**
 * Departures-board roll: digits (or code characters) spin and settle left → right once `play` turns on.
 * Server and first render show the real value, and the pass is still invisible while the roll starts.
 */
function useRoll(value: string, play: boolean, delay: number, mode: 'digits' | 'code' = 'digits') {
  const [out, setOut] = useState(value);
  useEffect(() => {
    if (!play) { setOut(value); return; }
    const pool = mode === 'digits' ? '0123456789' : 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const live = [...value].map((ch) => (mode === 'digits' ? /\d/.test(ch) : /[A-Z0-9]/.test(ch)));
    if (!live.some(Boolean)) return;
    const rnd = () => pool[Math.floor(Math.random() * pool.length)];
    const frame = (settled: number) => [...value].map((ch, i) => (i < settled || !live[i] ? ch : rnd())).join('');
    setOut(frame(0));
    const total = 520 + value.length * (mode === 'code' ? 45 : 70);
    let t0 = 0, raf = 0, last = 0;
    const step = (t: number) => {
      if (!t0) t0 = t;
      const p = Math.min(1, (t - t0) / total);
      if (t - last > 55 || p === 1) { last = t; setOut(p === 1 ? value : frame(Math.floor(p * value.length))); }
      if (p < 1) raf = requestAnimationFrame(step);
    };
    const id = window.setTimeout(() => { raf = requestAnimationFrame(step); }, delay * 1000);
    return () => { window.clearTimeout(id); cancelAnimationFrame(raf); };
  }, [value, play, delay, mode]);
  return out;
}

/**
 * Hero lighting. Light: sunlight + window-pane shadows + swaying palm-frond shadows + a thin gold arc.
 * Dark: a spotlight beam (and companion) that slowly sways like a follow-spot. Over both, the
 * <Atmosphere /> canvas: motes that catch the light, bokeh / sun flares, and a glow that follows the cursor.
 */
function HeroLight({ show, reduced }: { show: boolean; reduced: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" data-testid="hero-light">
      {/* ---- light mode ---- */}
      <div className="hero-drift absolute inset-0 dark:hidden">
        <motion.div className="hero-sun absolute -right-[10%] -top-[30%] h-[90vmax] w-[90vmax]" initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 2.2, ease }} />
        <motion.div className="hero-panes absolute inset-[-20%]" initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 2.6, ease, delay: 0.1 }} />
        <motion.div className="absolute inset-0" initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 3, ease, delay: 0.3 }}><Leaves /></motion.div>
        <svg className="absolute bottom-[-62vw] right-[-59vw] h-[85vw] w-[85vw] text-[#C3A48A]" viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="49.8" stroke="currentColor" strokeWidth="0.1" opacity="0.9" /></svg>
      </div>
      {/* ---- dark mode ---- */}
      <div className="hero-drift absolute inset-0 hidden dark:block">
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_32%_72%,#1B1B1D,transparent_70%)]" />
        <motion.div className="hero-beam absolute" initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 2.4, ease, delay: 0.05 }} />
        <motion.div className="hero-beam hero-beam-2 absolute" initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 2.8, ease, delay: 0.15 }} />
        <div className="hero-quiet absolute inset-0" />
      </div>
      <motion.div className="absolute inset-0" initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 2.4, ease, delay: 0.2 }}>
        <Atmosphere calm={reduced} />
      </motion.div>
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-[rgb(var(--c-bg))]" />
    </div>
  );
}

/** The guest's Event pass (both themes follow the reference cards). */
function EventPass({ show, reduced, tilt, pointer, event, venue }: {
  show: boolean; reduced: boolean; tilt: MotionValue<number>; pointer: PassPointer; event?: CampusEvent; venue?: string;
}) {
  const p = passContent(event, venue);
  const play = show && !reduced;
  const date = useRoll(p.date, play, 0.8);
  const doors = useRoll(p.doors, play, 0.92);
  const code = useRoll(p.code, play, 1.15, 'code');
  const { passRef, rx, ry, mx, my, glare } = pointer;
  const sheen = useMotionTemplate`radial-gradient(380px circle at ${mx}% ${my}%, var(--sheen-hi), transparent 46%), linear-gradient(115deg, transparent 28%, var(--foil-a) 42%, var(--foil-b) 50%, var(--foil-c) 58%, transparent 72%)`;
  const foilPos = useMotionTemplate`0 0, ${mx}% 0`;
  const photoX = useTransform(ry, (v) => v * -0.9), photoY = useTransform(rx, (v) => v * 0.9);
  return (
    <div className="hero-pass-stage relative mx-auto flex w-full max-w-[600px] items-center justify-center py-6 sm:py-10 lg:py-0" style={{ perspective: 1600 }}>
      <motion.div aria-hidden className="absolute bottom-[2%] left-1/2 h-10 w-[56%] -translate-x-1/2"
        initial={reduced ? false : { opacity: 0 }} animate={show ? { opacity: 1 } : undefined} transition={{ duration: 1.6, ease, delay: 0.25 }}>
        <span className="hero-pass-shadow block h-full w-full rounded-[50%] bg-black/20 blur-2xl dark:bg-black/70" />
      </motion.div>
      <motion.div style={reduced ? undefined : { rotateX: tilt }}>
       <div className="hero-float">
        <motion.div ref={passRef} data-testid="hero-pass-tilt" style={reduced ? undefined : { rotateX: rx, rotateY: ry, transformPerspective: 1100 }}>
        <motion.div
          initial={reduced ? false : { opacity: 0, transform: rise3d(46, 'rotateX(16deg) rotateZ(-3deg)') }}
          animate={show ? { opacity: 1, transform: rise3d(0, 'rotateX(0deg) rotateZ(0deg)'), transitionEnd: REST } : undefined}
          transition={{ duration: dur.cine, ease, delay: 0.25 }}
          className="hero-pass relative w-[min(336px,82vw)]" role="img" aria-label={event ? `Event pass for ${event.title}: venue, date, doors, guest name and QR code` : 'Example event pass: event title, venue, date, doors, tier, guest name and QR code'}
          data-testid="hero-pass">
          <div className="hero-pass-body relative overflow-hidden">
            <span aria-hidden className="hero-glint pointer-events-none absolute inset-y-0 left-0 z-10 w-full opacity-0" />
            {!reduced && <motion.span aria-hidden className="hero-sheen pointer-events-none absolute inset-0 z-10" style={{ backgroundImage: sheen, backgroundPosition: foilPos, opacity: glare }} />}
            <div className="hero-pass-photo relative overflow-hidden">
              <motion.img src={p.photo} alt="" className="h-full w-full object-cover" loading="eager" decoding="async" {...{ fetchpriority: 'high' }}
                style={reduced ? undefined : { x: photoX, y: photoY, scale: 1.06 }} />
              <span className="hero-pass-shade absolute inset-0" />
              <span className="hero-pass-chip absolute left-3.5 top-3.5 rounded-full px-3 py-1 text-[0.62rem] font-semibold uppercase tracking-[0.12em]">Event pass</span>
              <div className="absolute inset-x-0 bottom-0 px-5 pb-8">
                <p className="line-clamp-2 break-words font-display text-[1.44rem] font-semibold leading-[1.14] text-white [font-variation-settings:'SOFT'_60]">{p.title}</p>
                <p className="hero-pass-venue mt-2 flex items-center gap-1.5 text-[0.8rem]"><MapPin className="hero-pass-pin h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{p.venue}</span></p>
              </div>
            </div>
            <div className="px-5 pb-5 pt-1">
              <div className="hero-pass-grid grid grid-cols-[1fr_1fr_1.15fr] gap-x-2">
                <Field k="Date" v={date} />
                <Field k="Doors" v={doors} />
                <Field k="Tier" v={p.team} />
              </div>
              <div className="hero-pass-rule my-4" />
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="hero-pass-k">Guest</p>
                  <p className="hero-pass-name truncate">{p.guest}</p>
                  {p.code && (
                    <div className="hero-pass-code relative mt-0.5 h-[1.45em] overflow-hidden leading-[1.45]">
                      <p className="hero-status-code truncate">{code}</p>
                      <p className="hero-status-ok absolute inset-0 flex items-center gap-1 truncate">
                        <Check className="h-3 w-3 shrink-0" strokeWidth={3} aria-hidden />Checked in
                      </p>
                    </div>
                  )}
                </div>
                <span className="hero-pass-qr relative shrink-0 rounded-xl bg-white p-1.5">
                  <QR value={p.qr} size={68} fg="#151717" bg="#FFFFFF" />
                  <span aria-hidden className="hero-scan-frame pointer-events-none absolute -inset-[5px] opacity-0">
                    <i className="hero-corner left-0 top-0 rounded-tl-[9px] border-l-2 border-t-2" />
                    <i className="hero-corner right-0 top-0 rounded-tr-[9px] border-r-2 border-t-2" />
                    <i className="hero-corner bottom-0 left-0 rounded-bl-[9px] border-b-2 border-l-2" />
                    <i className="hero-corner bottom-0 right-0 rounded-br-[9px] border-b-2 border-r-2" />
                  </span>
                  <span aria-hidden className="hero-scan-laser pointer-events-none absolute inset-x-1 top-1.5 h-[2px] rounded-full opacity-0" />
                  <span aria-hidden className="hero-scan-ok absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full" style={{ transform: 'scale(0)' }}>
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                </span>
              </div>
            </div>
          </div>
        </motion.div>
        </motion.div>
       </div>
      </motion.div>
    </div>
  );
}

function Field({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="hero-pass-field">
      <p className="hero-pass-k">{k}</p>
      <p className={accent ? 'hero-pass-v hero-pass-accent' : 'hero-pass-v'}>{v}</p>
    </div>
  );
}
