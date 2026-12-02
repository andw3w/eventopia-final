import { cn } from '@/lib/utils';

/**
 * TEMPORARY BRAND — the official EVENTOPIA logo will replace this.
 * Everything in the app renders the brand through <LogoMark>/<Logo> (and the intro in index.html,
 * `.boot-star` — same 32×32 paths), so swapping the logo means editing this file (plus LOGO_SVG for PDFs).
 */
export function LogoMark({ size = 36, className, animated }: { size?: number; className?: string; animated?: boolean }) {
  // Theme v2: the mark is drawn in the surrounding text colour (near-black on light, ivory on dark),
  // exactly like the reference designs.
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={cn('shrink-0', className)} aria-hidden>
      <g className={animated ? 'origin-center animate-[spin_12s_linear_infinite] motion-reduce:animate-none' : undefined}>
        <path d="M16 2c.8 8.3 3.2 12.8 14 14-10.8 1.2-13.2 5.7-14 14-.8-8.3-3.2-12.8-14-14C12.8 14.8 15.2 10.3 16 2Z" fill="currentColor" />
      </g>
      <path d="M26 3.5c.25 2.3.9 3.3 3.5 3.6-2.6.3-3.25 1.3-3.5 3.6-.25-2.3-.9-3.3-3.5-3.6 2.6-.3 3.25-1.3 3.5-3.6Z" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

export function Logo({ className, size = 30, sub = false, light }: { className?: string; size?: number; sub?: boolean; light?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', light ? 'text-ivory' : 'text-ink', className)}>
      <LogoMark size={size} />
      <span className="flex flex-col leading-none">
        <span className={cn('font-display text-[1.12rem] font-medium uppercase tracking-[0.24em]', light ? 'text-ivory' : 'text-ink')}>Eventopia</span>
        {sub && <span className={cn('mt-1 text-[0.6rem] font-semibold uppercase tracking-[0.2em]', light ? 'text-ivory/60' : 'text-muted')}>Event Studio</span>}
      </span>
    </span>
  );
}

/** SVG string for canvas/PDF rendering */
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="256" height="256"><path d="M16 2c.8 8.3 3.2 12.8 14 14-10.8 1.2-13.2 5.7-14 14-.8-8.3-3.2-12.8-14-14C12.8 14.8 15.2 10.3 16 2Z" fill="#151717"/><path d="M26 3.5c.25 2.3.9 3.3 3.5 3.6-2.6.3-3.25 1.3-3.5 3.6-.25-2.3-.9-3.3-3.5-3.6 2.6-.3 3.25-1.3 3.5-3.6Z" fill="#151717" opacity="0.7"/></svg>`;
