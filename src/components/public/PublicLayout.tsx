import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { homeFor, isStaff, useCurrentUser } from '@/store/session';
import { cn } from '@/lib/utils';
import { FloatingBack } from './FloatingBack';

/**
 * Chrome for the public site (/events, /events/:slug, /status, /privacy). No sign-in required anywhere
 * here; the only account entry is the organizer sign-in. Renders without browser APIs so it can be
 * pre-rendered for crawlers.
 */
const NAV = [
  { to: '/events', label: 'Events' },
  { to: '/status', label: 'Check status', short: 'Status' },
];

export function PublicHeader() {
  const user = useCurrentUser();
  const staff = user && isStaff(user);
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-bg/90 backdrop-blur supports-[backdrop-filter]:bg-bg/75">
      {/* Phones: compact controls so "Organize" always fits; under 420px the logo shows its star only. */}
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-1.5 px-4 sm:gap-3 sm:px-6 lg:px-8">
        {/* The logo returns to the landing page through the brand intro (state.intro → routes/TransitionRouter). */}
        <Link to="/" state={{ intro: true }} data-testid="public-logo" className="mr-auto inline-flex items-center gap-2 rounded-lg" aria-label="Eventopia home" style={{ viewTransitionName: 'site-logo' }}>
          <Logo size={28} className="max-sm:[&_.font-display]:text-[0.95rem] max-sm:[&_.font-display]:tracking-[0.2em] max-xs:[&>span:last-child]:hidden" />
        </Link>
        <nav aria-label="Public" className="flex items-center gap-0.5 sm:gap-1">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} aria-label={n.short ? n.label : undefined}
              className={({ isActive }) => cn('inline-flex h-9 items-center whitespace-nowrap rounded-full px-2.5 text-[0.8rem] font-semibold transition-colors sm:h-10 sm:px-3 sm:text-[0.875rem]', isActive ? 'bg-forest/[0.07] text-ink dark:bg-champagne/10' : 'text-muted hover:text-ink')}>
              {n.short ? <><span className="sm:hidden">{n.short}</span><span className="hidden sm:inline">{n.label}</span></> : n.label}
            </NavLink>
          ))}
        </nav>
        {staff ? (
          <Link to={homeFor(user.role)} aria-label="Open workspace" className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-full bg-forest px-3.5 text-[0.8rem] font-semibold text-ivory sm:h-10 sm:px-4 sm:text-[0.84rem] dark:bg-champagne dark:text-forest"><span className="sm:hidden">Workspace</span><span className="hidden sm:inline">Open workspace</span> <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link>
        ) : (
          <Link to="/login" data-testid="public-organize" aria-label="Organize — organizer sign in" title="Organizer sign in"
            className="pill-champagne shrink-0 !h-9 !px-3.5 !text-[0.8rem] sm:!h-10 sm:!px-[18px] sm:!text-[0.84rem]">Organize</Link>
        )}
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-surface2/40">
      <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <Link to="/" className="inline-flex items-center gap-2" aria-label="Eventopia home"><Logo size={26} /></Link>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted">Apply to events without an account; the organizer reviews every application and sends approved guests a private RSVP invitation.</p>
        </div>
        <nav aria-label="Guests">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Guests</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/events" className="text-ink/80 hover:text-ink hover:underline">Browse events</Link></li>
            <li><Link to="/status" className="text-ink/80 hover:text-ink hover:underline">Check an application</Link></li>
            <li><Link to="/privacy" className="text-ink/80 hover:text-ink hover:underline">Privacy notice</Link></li>
          </ul>
        </nav>
        <nav aria-label="Organizers">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Organizers</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/login" className="text-ink/80 hover:text-ink hover:underline">Organizer sign in</Link></li>
            <li><Link to="/signup" className="text-ink/80 hover:text-ink hover:underline">Host with Eventopia</Link></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export function PublicLayout({ children, mainClassName }: { children: ReactNode; mainClassName?: string }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      <a href="#main" className="sr-only z-[100] rounded-lg bg-forest px-4 py-2 text-ivory focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <PublicHeader />
      <main id="main" tabIndex={-1} className={cn('flex-1 outline-none', mainClassName)}>{children}</main>
      <PublicFooter />
      {/* Floating back button — renders itself only on /events, /events/:slug and /events/:slug/apply. */}
      <FloatingBack />
    </div>
  );
}

/** Breadcrumb trail (schema-friendly ordered list). */
export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="pr-36 text-sm sm:pr-40" /* pr: lane for the floating back pill (upper right) */>
      <ol className="flex flex-wrap items-center gap-1.5 text-muted">
        {items.map((it, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <span aria-hidden>/</span>}
            {it.to ? <Link to={it.to} className="font-medium hover:text-ink hover:underline">{it.label}</Link> : <span aria-current="page" className="truncate font-semibold text-ink">{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
