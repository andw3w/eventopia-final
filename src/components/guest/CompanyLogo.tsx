import type { RsvpBranding } from '@/types';
import { LOGO_HEIGHT, LOGO_MAX_WIDTH } from '@/lib/branding';
import { cn } from '@/lib/utils';

/**
 * The admin-uploaded company logo, as shown on guest pages. With a dark-theme version it swaps automatically
 * with the site theme; `theme` forces one version (used by the admin preview, which shows both themes).
 */
export function CompanyLogo({ branding: b, where, theme, className }: {
  branding: RsvpBranding; where: 'header' | 'invitation'; theme?: 'light' | 'dark'; className?: string;
}) {
  if (!b.logo) return null;
  const h = LOGO_HEIGHT[where][b.size];
  const style = { height: h, maxWidth: LOGO_MAX_WIDTH[where][b.size] };
  const alt = b.companyName ? `${b.companyName} logo` : 'Company logo';
  const img = (src: string, cls?: string) => <img src={src} alt={alt} style={style} className={cn('block w-auto object-contain', cls)} decoding="async" draggable={false} />;
  const dark = b.logoDark ?? b.logo;
  const body = theme ? img(theme === 'dark' ? dark : b.logo)
    : b.logoDark ? <>{img(b.logo, 'dark:hidden')}{img(b.logoDark, 'hidden dark:block')}</> : img(b.logo);
  return (
    <span data-testid={`company-logo-${where}`}
      className={cn('inline-flex shrink-0 items-center justify-center', b.plate && 'rounded-xl bg-white px-3 py-1.5 shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-black/[0.06]', b.plate && where === 'invitation' && 'rounded-2xl px-4 py-2.5', className)}>
      {body}
    </span>
  );
}

/** Whether the logo shows in a given spot. */
export const showsIn = (b: RsvpBranding, where: 'header' | 'invitation') => !!b.logo && (b.placement === 'both' || b.placement === where);
