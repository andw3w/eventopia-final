import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Moon, Sun } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { useCurrentUser, homeFor } from '@/store/session';
import { useUI } from '@/store/ui';
import { useIsDark } from '@/components/ui/Charts';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn } from '@/lib/utils';
import { useScrollChrome, useSectionWatch } from './primitives';
import { travelTo } from './travel';
import { SwitchPill } from '@/components/motion/SwitchPill';
import { REST, ease, lift, useBootReady } from './v3/kit';

export const LANDING_NAV = [
  { id: 'featured', label: 'Events', n: '01' },
  { id: 'categories', label: 'Categories', n: '02' },
  { id: 'how', label: 'How it works', n: '03' },
  { id: 'organizers', label: 'For organizers', n: '04' },
] as const;

/**
 * The header: a full-width bar aligned to the page grid. Transparent over the hero, it settles into
 * frosted glass with a hairline once you scroll, slims from 76 → 64 px, steps aside while you read
 * downwards and returns on the way up. Nav sits in a quiet segmented track; the active section is
 * marked by a sliding pill. The logo (the intro's landing spot) glides back to the top.
 */
export function Masthead() {
  const user = useCurrentUser();
  const reduced = useReducedMotionPref();
  const ready = useBootReady();
  const { scrolled, hidden } = useScrollChrome();
  const loc = useLocation();
  const { active } = useSectionWatch(LANDING_NAV.map((n) => n.id));
  // The highlight jumps to a pressed link immediately (instead of crawling through every section the
  // glide passes) and hands back to scroll-tracking once we arrive (or after a cancelled glide).
  const [pick, setPick] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => { if (pick && active === pick) setPick(null); }, [active, pick]);
  useEffect(() => { if (!pick) return; const id = window.setTimeout(() => setPick(null), 2400); return () => window.clearTimeout(id); }, [pick]);
  const shown = pick ?? active;
  const [open, setOpen] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const tucked = hidden && !open && !focusIn;
  const enter = (d: number) => ({
    initial: reduced ? false as const : { opacity: 0, transform: lift(-10) },
    animate: ready || reduced ? { opacity: 1, transform: lift(0), transitionEnd: REST } : undefined,
    transition: { duration: 0.8, ease, delay: d },
  });

  return (
    <>
      <header
        data-masthead
        onFocus={() => setFocusIn(true)} onBlur={(e) => { if (!(e.relatedTarget != null && !(e.relatedTarget instanceof Node)) && !e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false); }}
        className={cn('fixed inset-x-0 top-0 z-50 transition-transform duration-700 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
          tucked && !reduced ? '-translate-y-full' : 'translate-y-0')}
        style={{ paddingTop: 'var(--safe-top)' }}
      >
        {/* glass layer fades in on scroll (kept separate so the bar itself never changes colour abruptly) */}
        <div aria-hidden className={cn('absolute inset-0 -z-10 border-b backdrop-blur-xl backdrop-saturate-150 transition-[opacity,border-color] duration-500',
          'bg-[rgb(var(--c-bg)/0.72)]', scrolled ? 'border-ink/[0.08] opacity-100' : 'border-transparent opacity-0')} />
        <div className={cn('l-wrap flex items-center justify-between gap-6 transition-[height] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]', scrolled ? 'h-16' : 'h-[76px]')}>
          {/* Enters with the rest of the header (the intro no longer flies its mark up here). */}
          <motion.div {...enter(0.6)} className="flex min-w-0 items-center lg:w-[260px]">
            <Link to="/" aria-label="Eventopia — back to top" data-boot-target style={{ viewTransitionName: 'site-logo' }} className="group -m-1.5 shrink-0 rounded-xl p-1.5"
              onClick={(e) => { if (loc.pathname === '/') { e.preventDefault(); travelTo('top'); } }}>
              <span className="block transition-transform duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-px"><Logo size={26} /></span>
            </Link>
          </motion.div>

          <motion.nav {...enter(0.7)} aria-label="Landing sections" className="hidden lg:block">
            <ul className="land-navpill relative z-0 flex items-center rounded-full p-1" onPointerLeave={() => setHover(null)}>
              {LANDING_NAV.map((n) => (
                <li key={n.id} onPointerEnter={() => setHover(n.id)}>
                  <a href={`#${n.id}`} data-press aria-current={shown === n.id ? 'location' : undefined}
                    onClick={(e) => { if (!e.metaKey && !e.ctrlKey) setPick(n.id); }}
                    className={cn('relative block whitespace-nowrap rounded-full px-4 py-[7px] text-[0.9rem] font-medium tracking-[-0.005em] transition-colors duration-300 lg:px-[18px]',
                      shown === n.id ? 'text-ink' : 'text-ink/[0.86] hover:text-ink dark:text-[#9A9A9A] dark:hover:text-ink')}>
                    {n.label}
                    <AnimatePresence>
                      {hover === n.id && shown !== n.id && !reduced && (
                        <motion.span layoutId="land-nav-hover" aria-hidden className="absolute inset-0 -z-20 rounded-full bg-ink/[0.05]"
                          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }} />
                      )}
                    </AnimatePresence>
                    {shown === n.id && (
                      <SwitchPill layoutId="land-nav" className="absolute inset-0 -z-10 rounded-full bg-[rgb(var(--c-surface))] shadow-[0_1px_2px_rgb(0_0_0/0.12),0_0_0_1px_rgb(var(--c-champagne)/0.35)] dark:bg-champagne/[0.14]" />
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </motion.nav>

          <motion.div {...enter(0.85)} className="flex items-center justify-end gap-1.5 lg:w-[260px]">
            {/* Signed in on a phone the bar is tight (logo · Workspace · menu); the theme switch stays in the menu. */}
            <ThemeToggle className={user ? 'hidden sm:flex' : undefined} />
            {user ? (
              <Link to={homeFor(user.role)} className="pill-champagne group !h-10 !px-4 !text-[0.875rem]">Workspace <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-px group-hover:translate-x-px" aria-hidden /></Link>
            ) : (
              <>
                <Link to="/login" className="l-link mx-2 hidden whitespace-nowrap text-[0.875rem] font-semibold sm:inline">Sign in</Link>
                <Link to="/events" className="pill-champagne group hidden !h-10 !px-[18px] !text-[0.875rem] xs:inline-flex">Browse events</Link>
              </>
            )}
            <button ref={menuBtn} onClick={() => setOpen(true)} aria-expanded={open} aria-controls="landing-menu" aria-label="Open menu"
              className="ml-0.5 flex h-10 w-10 items-center justify-center rounded-full border border-ink/[0.12] transition-colors hover:border-champagne/60 lg:hidden">
              <span className="flex w-4 flex-col items-end gap-[5px]" aria-hidden><span className="h-[1.5px] w-4 rounded bg-current" /><span className="h-[1.5px] w-2.5 rounded bg-current" /></span>
            </button>
          </motion.div>
        </div>
      </header>

      <MobileMenu open={open} onClose={() => { setOpen(false); menuBtn.current?.focus(); }} signedIn={!!user} home={user ? homeFor(user.role) : undefined} active={shown} />
    </>
  );
}

/** Sun ⇄ moon: the icons trade places on a short arc (no spring), the button keeps a quiet ring. */
function ThemeToggle({ className }: { className?: string }) {
  const dark = useIsDark();
  const setUI = useUI((s) => s.set);
  const reduced = useReducedMotionPref();
  return (
    <button onClick={() => setUI({ theme: dark ? 'light' : 'dark' })} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn('relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full text-ink/70 transition-colors duration-300 hover:bg-ink/[0.06] hover:text-ink', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={dark ? 'sun' : 'moon'} className="inline-flex"
          initial={reduced ? { opacity: 0 } : { y: 18, rotate: -40, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { y: -18, rotate: 40, opacity: 0 }} transition={{ duration: 0.45, ease }}>
          {dark ? <Sun className="h-[18px] w-[18px]" strokeWidth={1.8} /> : <Moon className="h-[18px] w-[18px]" strokeWidth={1.8} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

function MobileMenu({ open, onClose, signedIn, home, active }: { open: boolean; onClose: () => void; signedIn: boolean; home?: string; active: string | null }) {
  const panel = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  /** Close first, then glide once the body scroll-lock is released. */
  const go = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    onClose();
    requestAnimationFrame(() => requestAnimationFrame(() => travelTo(id)));
  };
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('a,button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab' && panel.current) { // simple focus trap
        const f = [...panel.current.querySelectorAll<HTMLElement>('a,button')];
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    };
    addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div id="landing-menu" ref={panel} role="dialog" aria-modal="true" aria-label="Menu"
          className="fixed inset-0 z-[60] flex flex-col bg-[rgb(var(--c-bg))] px-5 pb-[max(1.25rem,var(--safe-bottom))] text-ink lg:hidden"
          style={{ paddingTop: 'var(--safe-top)' }}
          initial={reduced ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 0 100% 0 round 0 0 28px 28px)' }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0 0% 0 round 0 0 0px 0px)' }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 0 100% 0 round 0 0 28px 28px)' }}
          transition={{ duration: 0.6, ease }}>
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-[radial-gradient(80%_60%_at_50%_100%,rgb(var(--c-champagne)/0.14),transparent)]" />
          <div className="flex h-[76px] items-center justify-between">
            <Logo size={26} />
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <button onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/[0.12]" aria-label="Close menu">
                <span className="relative h-4 w-4" aria-hidden><span className="absolute left-0 top-1/2 h-[1.5px] w-4 rotate-45 rounded bg-current" /><span className="absolute left-0 top-1/2 h-[1.5px] w-4 -rotate-45 rounded bg-current" /></span>
              </button>
            </div>
          </div>
          <nav aria-label="Landing sections" className="relative mt-8 flex-1">
            <ul>
              {LANDING_NAV.map((n, i) => (
                <motion.li key={n.id} initial={reduced ? false : { opacity: 0, transform: lift(22) }} animate={{ opacity: 1, transform: lift(0), transitionEnd: REST }}
                  transition={{ delay: 0.15 + i * 0.07, duration: 0.7, ease }}>
                  <a href={`#${n.id}`} onClick={(e) => go(e, n.id)} aria-current={active === n.id ? 'location' : undefined}
                    className="group flex items-center gap-4 border-b border-ink/[0.08] py-[18px]">
                    <span className="w-6 text-[0.75rem] font-semibold tabular-nums text-gold-ink dark:text-champagne">{n.n}</span>
                    <span className="l-display flex-1 text-[2.1rem] leading-none tracking-[-0.02em]">{n.label}</span>
                    <ArrowRight className="h-5 w-5 text-ink/40 transition-transform duration-300 group-active:translate-x-1" aria-hidden />
                  </a>
                </motion.li>
              ))}
            </ul>
            <motion.div className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-[0.92rem] font-semibold text-ink/70" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.6 }}>
              <Link to="/guest/access">Open my invitation</Link>
              <Link to="/status">Check an application</Link>
            </motion.div>
          </nav>
          <motion.div className="relative grid gap-2.5" initial={reduced ? false : { opacity: 0, transform: lift(14) }} animate={{ opacity: 1, transform: lift(0), transitionEnd: REST }} transition={{ delay: 0.45, duration: 0.7, ease }}>
            {signedIn && home ? <Link to={home} className="pill-champagne w-full">Open workspace</Link> : (
              <>
                <Link to="/events" className="pill-champagne w-full">Browse events</Link>
                <Link to="/login" className="pill-outline w-full">Organizer sign in</Link>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
