import { useEffect, type ReactNode } from 'react';
import { preloadLandingWhenIdle } from '@/routes/landing';
import { Link } from 'react-router-dom';
import { motion, type MotionStyle } from 'framer-motion';
import { ArrowLeft, Crown, Mic2, Ticket } from 'lucide-react';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/utils';
import type { TicketTier } from '@/types';
import { TIER_LABEL } from '@/types';
import { useReducedMotionPref } from '@/animations/MotionProvider';

/** Neutral placeholder copy for the decorative passes (no sample events). */
const PLACEHOLDERS = [
  { title: 'Your next event', meta: 'Date · Venue', code: 'EVT-0001' },
  { title: 'Guest pass', meta: 'Date · Venue', code: 'EVT-0002' },
  { title: 'Speaker pass', meta: 'Date · Venue', code: 'EVT-0003' },
];

/** Decorative mini pass (no QR payload — purely ornamental). */
function MiniPass({ e, tier, className, depth, delay, rotate, cycle }: { e: typeof PLACEHOLDERS[number]; tier: TicketTier; className: string; depth: number; delay: number; rotate: number; cycle: number }) {
  const reduced = useReducedMotionPref();
  const vip = tier === 'vip';
  const I = vip ? Crown : tier === 'speaker' ? Mic2 : Ticket;
  return (
    // Ambient float (no pointer tracking): each pass drifts on its own slow 9–13s cycle.
    // Perf: the infinite drift and bob are CSS keyframes on individual transform properties (compositor
    // thread, zero JS per frame) — same paths, durations, easing and delays as the old framer loops.
    // Reduced motion keeps the simple framer fade-in.
    <motion.div style={reduced ? { rotate } : ({ '--mp-r': `${rotate}deg`, '--mp-dx1': `${depth * 0.35}px`, '--mp-dx2': `${-depth * 0.25}px`, '--mp-cycle': `${cycle}s`, '--mp-delay': `${delay}s` } as unknown as MotionStyle)}
      className={cn('absolute', !reduced && 'mini-pass-drift', className)} aria-hidden>
      <motion.div initial={reduced ? { opacity: 0, y: 30 } : false} animate={reduced ? { opacity: 1, y: 0 } : undefined} transition={reduced ? { duration: 0.4, delay } : undefined}
        className={cn(!reduced && 'mini-pass-bob', 'w-60 overflow-hidden rounded-[1.25rem] p-4 shadow-[0_30px_60px_-24px_rgba(40,32,26,0.45)] dark:shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1', vip ? 'bg-champagne text-forest ring-white/30' : 'bg-[#1D2223] text-ivory ring-champagne/25')}>
        <div className="flex items-center justify-between"><LogoMark size={18} /><span className={cn('flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.55rem] font-bold uppercase tracking-[0.14em]', vip ? 'bg-forest text-champagne' : 'bg-champagne text-forest')}><I className="h-2.5 w-2.5" />{TIER_LABEL[tier]}</span></div>
        <p className="mt-3 line-clamp-2 font-display text-[1.05rem] font-semibold leading-tight">{e.title}</p>
        <p className={cn('mt-1 text-[0.65rem]', vip ? 'text-forest/70' : 'text-ivory/60')}>{e.meta}</p>
        <div className={cn('my-3 border-t border-dashed', vip ? 'border-forest/25' : 'border-ivory/20')} />
        <div className="flex items-end justify-between">
          <div className="grid grid-cols-5 gap-[3px] rounded-md bg-ivory p-1.5">{Array.from({ length: 25 }, (_, i) => <span key={i} className={cn('h-1.5 w-1.5 rounded-[1px]', (i * 7 + e.code.charCodeAt(7)) % 3 ? 'bg-forest' : 'bg-transparent')} />)}</div>
          <span className="font-mono text-[0.62rem] tracking-wider opacity-80">{e.code}</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function ForestPanel() {
  const events = PLACEHOLDERS;
  const tiers: TicketTier[] = ['vip', 'general', 'speaker'];
  const layout = [
    { cls: 'left-[8%] top-[16%]', depth: 14, rot: -8, cycle: 9 },
    { cls: 'right-[6%] top-[30%]', depth: 26, rot: 7, cycle: 13 },
    { cls: 'left-[22%] top-[50%]', depth: 20, rot: -2, cycle: 11 },
  ];
  return (
    // Pinned to the viewport (sticky, 100dvh) instead of stretching with the page, so switching Sign in ⇄ Sign up
    // (a taller/shorter form) never resizes this panel or shifts the floating passes.
    <aside className="relative hidden overflow-hidden border-r border-line bg-[#ECE7E4] p-10 text-ink lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:self-start dark:border-[#1F2324] dark:bg-[#0F100D]" data-testid="auth-forest">
      {/* Theme v2: the same light as the landing hero — sun and window panes (light), a soft spotlight beam (dark). */}
      <div className="pointer-events-none absolute inset-0 dark:hidden" aria-hidden>
        <div className="hero-sun absolute -right-[20%] -top-[25%] h-[90%] w-[90%]" />
        <div className="hero-panes absolute inset-0 opacity-80" />
        <svg className="absolute -bottom-[30%] -right-[40%] h-[110%] w-[110%] text-[#C3A48A]" viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="49.8" stroke="currentColor" strokeWidth="0.12" opacity="0.9" /></svg>
      </div>
      <div className="pointer-events-none absolute inset-0 hidden dark:block" aria-hidden>
        <div className="absolute inset-0" style={{ background: 'radial-gradient(70% 60% at 85% 0%, #1B1B1D, transparent 70%)' }} />
        <div className="absolute -right-[10%] -top-[30%] h-[170%] w-[45%] rotate-[30deg] blur-[26px]" style={{ background: 'linear-gradient(90deg, transparent, rgb(255 255 255 / .05) 30%, rgb(255 255 255 / .11) 50%, rgb(255 255 255 / .05) 70%, transparent)' }} />
      </div>
      <Link to="/" className="relative z-10" style={{ viewTransitionName: 'site-logo' }}><Logo /></Link>
      <div className="relative flex-1">
        {events.map((e, i) => <MiniPass key={e.code} e={e} tier={tiers[i]} className={layout[i].cls} depth={layout[i].depth} rotate={layout[i].rot} cycle={layout[i].cycle} delay={0.15 + i * 0.12} />)}
      </div>
      <div className="relative z-10 max-w-md">
        <p className="text-[0.68rem] font-bold uppercase tracking-[0.22em] text-gold-ink dark:text-champagne">{BRAND.name}</p>
        <p className="mt-3 font-display text-[2.4rem] font-semibold leading-[1.06]">Business events, <span className="italic text-gold dark:text-champagne">orchestrated.</span></p>
        <p className="mt-3 text-sm text-ink/75">Schedules, guest lists, passes and budgets for every conference, launch and board meeting — in one quiet studio.</p>
      </div>
      <p className="relative z-10 mt-8 text-xs text-muted">{BRAND.name} · {BRAND.tagline}</p>
    </aside>
  );
}

/**
 * Minimal "Back" pill. Always goes to a fixed destination — the landing page by default (sign-in),
 * or the sign-in page from "Forgot password" — never wherever the browser history happens to point.
 */
export function BackButton({ to = '/', label = 'Back' }: { to?: string; label?: string }) {
  return (
    <Link to={to} data-testid="auth-back" aria-label={to === '/' ? 'Back to the home page' : undefined}
      className="group inline-flex h-10 items-center gap-2.5 rounded-full border border-ink/10 bg-surface/60 py-1 pl-1 pr-4 text-sm font-semibold text-muted backdrop-blur-md transition-[color,border-color,background-color,box-shadow] duration-300 hover:border-champagne/45 hover:bg-surface hover:text-ink hover:shadow-[0_10px_30px_-14px_rgb(var(--c-champagne)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60">
      <span aria-hidden className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-ink/[0.06] text-ink transition-colors duration-300 group-hover:bg-champagne group-hover:text-forest">
        <ArrowLeft className="h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-x-[150%]" />
        <ArrowLeft className="absolute h-4 w-4 translate-x-[150%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0" />
      </span>
      {label}
    </Link>
  );
}

/** Entrance: one quick fade-up (≈0.4s) — the header first, then the form a beat later. */
const fadeUp = (delay: number, reduced: boolean) => ({
  initial: reduced ? { opacity: 0 } : { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: reduced ? 0.2 : 0.4, delay: reduced ? 0 : delay, ease: [0.22, 1, 0.36, 1] as const },
});

export function AuthLayout({ title, subtitle, children, footer, top, back }: { title: ReactNode; subtitle: ReactNode; children: ReactNode; footer?: ReactNode; top?: ReactNode; back?: { to?: string; label?: string } }) {
  const reduced = useReducedMotionPref();
  // Back to the landing page (Back pill / logo) replays the intro; fetch its code in the background meanwhile.
  useEffect(() => preloadLandingWhenIdle(), []);
  return (
    // Desktop: the page itself never scrolls (the grid is exactly one viewport tall). Only the form column scrolls,
    // inside its own frame with a permanently reserved gutter — so switching Sign in ⇄ Sign up (a taller form)
    // never adds a page scrollbar, never narrows the grid, and the divider and form stay perfectly still.
    <div className="grid min-h-dvh bg-bg lg:h-dvh lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:overflow-hidden">
      <ForestPanel />
      <main data-auth-scroll className="auth-scroll flex min-h-dvh flex-col lg:h-dvh lg:min-h-0 lg:overflow-y-auto px-5 pb-[calc(1.5rem+var(--safe-bottom))] pt-[calc(1.25rem+var(--safe-top))] sm:px-10">
        <motion.div {...fadeUp(0, reduced)} className="flex items-center justify-between gap-3">
          <BackButton {...back} />
          <Link to="/" className="auth-logo-m lg:hidden" aria-label="Eventopia home"><Logo /></Link>
        </motion.div>
        {/* Top-anchored (not vertically centred): when the form changes height only the form grows/shrinks
            downward — the tabs and heading above it never move. */}
        <div className="mx-auto flex w-full max-w-[27rem] flex-1 flex-col pb-8 pt-[clamp(2rem,calc(15vh-5rem),7rem)]" data-testid="auth-column">
          <motion.div {...fadeUp(0.06, reduced)}>{top}</motion.div>
          <motion.div {...fadeUp(0.1, reduced)}>
            <h1 className="font-display text-[2.1rem] font-semibold leading-tight">{title}</h1>
            <p className="mt-2 text-[0.95rem] text-muted">{subtitle}</p>
            <div className="mt-7">{children}</div>
          </motion.div>
        </div>
        {footer && <div className="mx-auto w-full max-w-[27rem] text-center text-sm text-muted">{footer}</div>}
      </main>
    </div>
  );
}
