import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn } from '@/lib/utils';
import { preloadLandingWhenIdle } from '@/routes/landing';

/** Last events-list URL (with filters) for this tab — kept in memory, never in browser storage. */
let lastBrowse = '/events';

/** Call on the events list: remembers its URL (with filters / search) for the floating back button. */
export function useRememberBrowse() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    lastBrowse = pathname + search;
  }, [pathname, search]);
}

function browseUrl() {
  return lastBrowse.startsWith('/events') ? lastBrowse : '/events';
}

/** Where "back" leads from each public event page: always the logical parent, never browser history. */
export function backTarget(pathname: string): { to: string; label: string; aria: string } | null {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/events') return { to: '/', label: 'Home', aria: 'Back to the home page' };
  const apply = p.match(/^\/events\/([^/]+)\/apply$/);
  if (apply) return { to: `/events/${apply[1]}`, label: 'Event', aria: 'Back to the event' };
  if (/^\/events\/[^/]+$/.test(p)) return { to: '/events', label: 'All events', aria: 'Back to all events' };
  return null;
}

/** Collapsed while reading downwards; expands on the way up, after a short pause, or on focus. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let last = window.scrollY, raf = 0, idle = 0;
    const on = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY, d = y - last;
        if (Math.abs(d) > 6) { setCollapsed(d > 0 && y > 120); last = y; }
        window.clearTimeout(idle);
        idle = window.setTimeout(() => setCollapsed(false), 900);
      });
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); window.clearTimeout(idle); };
  }, []);
  return collapsed;
}

/**
 * Floating back button on the public event pages (/events → Home, /events/:slug → All events,
 * /events/:slug/apply → Event). A frosted pill fixed in the upper-right of the page column, just under the sticky top
 * bar (Round 8l; it used to sit lower-left; Round 8o aligned it to the header container) — it never moves; it only shrinks to a 44px circle (3px padding
 * + 36px disc + 1px border) while you scroll down and opens again when you scroll up or pause. Hidden in print.
 */
export function FloatingBack() {
  const reduced = useReducedMotionPref();
  const { pathname } = useLocation();
  const target = backTarget(pathname);
  // Read after mount: the page is prerendered, and server HTML must match the first client render.
  const [browse, setBrowse] = useState('/events');
  useEffect(() => setBrowse(browseUrl()), []);
  const collapsedByScroll = useCollapsed();
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLAnchorElement>(null);
  const home = target?.to === '/';
  // "Home" replays the brand intro on the way to the landing page; fetch its code in the background meanwhile.
  useEffect(() => {
    if (!home) return;
    return preloadLandingWhenIdle();
  }, [home]);
  if (!target) return null;
  const to = target.to === '/events' ? browse : target.to;
  const collapsed = collapsedByScroll && !focused;
  return (
    <motion.div
      // Fixed under the 4rem sticky header (it stays put while you scroll, like the header) and laid out on the
      // header's own 1280px container — so on wide screens its right edge lines up with the Organize pill instead
      // of drifting out to the window edge (Round 8o). A comfortable gap separates it from the header.
      className="pointer-events-none fixed inset-x-0 z-30 top-[calc(4rem+0.75rem)] sm:top-[calc(4rem+1.25rem)] lg:top-[calc(4rem+1.5rem)] print:hidden"
      initial={reduced ? false : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}>
      <div data-testid="event-back-rail" className="mx-auto flex max-w-[1280px] justify-end pl-4 pr-[calc(1rem+env(safe-area-inset-right,0px))] sm:px-6 lg:px-8">
      <Link ref={ref} to={to} state={home ? { intro: true } : undefined} data-testid="event-back" aria-label={target.aria} data-collapsed={collapsed || undefined} data-no-press
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        className={cn('fb-pill group pointer-events-auto flex h-11 items-center rounded-full border p-[3px] text-sm font-semibold text-ink backdrop-blur-xl backdrop-saturate-150',
          'transition-[padding,border-color,background-color,box-shadow] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B49574] focus-visible:ring-offset-2 focus-visible:ring-offset-bg dark:focus-visible:ring-champagne',
          collapsed ? 'pr-[3px]' : 'pr-4')}>
        <span aria-hidden className="fb-icon relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full">
          <ArrowLeft className="h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-x-[150%]" />
          <ArrowLeft className="absolute h-4 w-4 translate-x-[150%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0" />
        </span>
        <span aria-hidden className={cn('overflow-hidden whitespace-nowrap transition-[max-width,opacity,margin] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
          collapsed ? 'ml-0 max-w-0 opacity-0' : 'ml-2.5 max-w-[9rem] opacity-100')}>{target.label}</span>
      </Link>
      </div>
    </motion.div>
  );
}
