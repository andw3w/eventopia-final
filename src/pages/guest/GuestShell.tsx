import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { photoSrc, eventPhoto } from '@/lib/eventImages';
import type { CampusEvent } from '@/types';
import { cn } from '@/lib/utils';
import { useData } from '@/store/data';
import { platformOf } from '@/lib/platform';
import { brandingOf } from '@/lib/branding';
import { CompanyLogo, showsIn } from '@/components/guest/CompanyLogo';

/**
 * Chrome for the guest's private pages (/rsvp/:token, /guest/:token). No account, no navigation into
 * the rest of the product — just the brand and the event's photograph as a dimmed backdrop. Token pages set `referrer: no-referrer` so the private link never leaks to other sites.
 */
export function GuestShell({ event, children, wide }: { event?: CampusEvent; children: ReactNode; wide?: boolean }) {
  useNoReferrer();
  const branding = useBranding();
  const companyInHeader = showsIn(branding, 'header');
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip text-ink">
      {event && !event.poster && (
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
          <img src={photoSrc(eventPhoto(event))} alt="" className="h-full w-full scale-110 object-cover opacity-[0.22] blur-[2px] dark:opacity-[0.28]" />
          <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_50%_0%,transparent,rgb(var(--c-bg))_75%)]" />
          <div className="absolute inset-0 bg-gradient-to-b from-bg/40 via-bg/70 to-bg" />
        </div>
      )}
      <header className="px-3 pt-3 sm:px-5" style={{ paddingTop: 'calc(var(--safe-top) + 0.75rem)' }}>
        <div className="glass mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-3 rounded-[20px] px-4 sm:px-6">
          {companyInHeader ? (
            <>
              <CompanyLogo branding={branding} where="header" />
              {branding.cobrand && (
                <Link to="/" aria-label="Eventopia home" className="flex shrink-0 items-center gap-1.5 rounded-lg text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-muted transition hover:text-ink">
                  <span className="normal-case tracking-normal">via</span><LogoMark size={16} /><span className="hidden xs:inline">Eventopia</span>
                </Link>
              )}
            </>
          ) : <Link to="/" aria-label="Eventopia home" className="rounded-lg"><Logo size={26} /></Link>}
        </div>
      </header>
      <main id="main" className={cn('mx-auto w-full flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-12', wide ? 'max-w-[1120px]' : 'max-w-[760px]')}>{children}</main>
      <p className="px-4 pb-[max(1.25rem,var(--safe-bottom))] text-center text-xs text-muted">
        This page is private to you — anyone with this link can see it. Please don’t share it.
      </p>
    </div>
  );
}

export function useNoReferrer() {
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'referrer'; m.content = 'no-referrer';
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
}

export function Ornament({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('flex items-center justify-center gap-3 text-gold-ink dark:text-champagne', className)}>
      <span className="h-px w-12 bg-gradient-to-r from-transparent to-champagne/60" />
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor"><path d="M12 0c.6 6.2 2.4 9.6 12 12-9.6 2.4-11.4 5.8-12 12-.6-6.2-2.4-9.6-12-12C9.6 9.6 11.4 6.2 12 0Z" /></svg>
      <span className="h-px w-12 bg-gradient-to-l from-transparent to-champagne/60" />
    </div>
  );
}

/** Shown while a guest link's details are fetched from the server. */
export function GuestLoading() {
  return <GuestShell><div className="flex min-h-[40vh] items-center justify-center" role="status" aria-label="Opening your invitation"><LogoMark size={48} animated /></div></GuestShell>;
}

/** The admin's RSVP branding (company logo), or the Eventopia defaults. */
export function useBranding() {
  const p = useData((s) => s.platform);
  return brandingOf(platformOf(p));
}
