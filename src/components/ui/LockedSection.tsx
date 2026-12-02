import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Protected event information (exact address, access instructions, livestream links, guest-only
 * programme notes…).
 *
 * Security: when `locked`, `children` are NOT rendered at all — protected content never reaches the
 * DOM, so it can't be read from page source or devtools. Callers must also avoid passing protected
 * strings in props of the locked placeholder. Unlock only after RSVP authorization is verified.
 */
export function LockedSection({ locked, title, reason = 'Shared privately with confirmed guests once your RSVP is accepted.', action, children, className, as: As = 'section' }:
  { locked: boolean; title: ReactNode; reason?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; as?: 'section' | 'div' }) {
  if (!locked) return <>{children}</>;
  return (
    <As className={cn('relative overflow-hidden rounded-card border border-dashed border-champagne/60 bg-surface2/60 p-5 sm:p-6', className)} aria-label={typeof title === 'string' ? `${title} (locked)` : undefined}>
      {/* decorative "redacted" lines suggest content without leaking any */}
      <div aria-hidden className="pointer-events-none absolute inset-x-5 top-5 space-y-2 opacity-60 sm:inset-x-6 sm:top-6">
        <div className="h-2.5 w-2/3 rounded-full bg-line" /><div className="h-2.5 w-1/2 rounded-full bg-line" /><div className="h-2.5 w-3/5 rounded-full bg-line" />
      </div>
      <div className="relative flex flex-col items-start gap-3 pt-14 sm:flex-row sm:items-center sm:pt-12">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-forest text-champagne dark:bg-champagne dark:text-forest"><Lock className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          <p className="mt-0.5 text-sm text-muted">{reason}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </As>
  );
}
