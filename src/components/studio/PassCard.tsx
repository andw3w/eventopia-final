import { forwardRef } from 'react';
import { Crown, Mic2, Ticket } from 'lucide-react';
import type { CampusEvent, Registration, User, Venue } from '@/types';
import { TIER_LABEL } from '@/types';
import { QR, ticketPayload } from '@/components/ui/QR';
import { LogoMark } from '@/components/brand/Logo';
import { cn, fmtDate, timeRange } from '@/lib/utils';

/**
 * Digital pass — Forest for General/Speaker, Champagne foil for the VIP Access Pass.
 * Pure presentation; used in the wallet, scanner viewfinder and the mobile companion.
 */
export const PassCard = forwardRef<HTMLDivElement, { reg: Registration; event?: CampusEvent; user?: User; venue?: Venue; compact?: boolean; className?: string; qrSize?: number; table?: string }>(function PassCard({ reg, event, user, venue, compact, className, qrSize, table }, ref) {
  const tier = reg.tier ?? 'general';
  const vip = tier === 'vip';
  const fg = vip ? 'text-forest' : 'text-ivory';
  const sub = vip ? 'text-forest/70' : 'text-ivory/65';
  const TierIcon = vip ? Crown : tier === 'speaker' ? Mic2 : Ticket;
  return (
    <div ref={ref} className={cn('relative isolate overflow-hidden rounded-[1.4rem] shadow-[0_20px_50px_-24px_rgb(var(--c-shadow)/0.75)]', vip ? 'bg-champagne' : 'bg-forest', className)} data-tier={tier}>
      {/* foil + botanical texture */}
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden style={{
        background: vip
          ? 'linear-gradient(125deg, rgba(255,255,255,0.45) 0%, transparent 28%, rgba(255,255,255,0.18) 46%, transparent 62%, rgb(var(--c-gold) / 0.18) 100%)'
          : 'radial-gradient(120% 70% at 100% 0%, rgb(var(--c-champagne) / 0.28), transparent 55%), radial-gradient(80% 60% at 0% 100%, rgb(var(--c-sage) / 0.22), transparent 60%)',
      }} />
      <svg className={cn('pointer-events-none absolute -right-10 -top-10 -z-10 h-48 w-48', vip ? 'text-forest/10' : 'text-champagne/15')} viewBox="0 0 100 100" aria-hidden>
        <g fill="none" stroke="currentColor" strokeWidth="0.8">{[14, 24, 34, 44].map((r) => <circle key={r} cx="50" cy="50" r={r} />)}</g>
      </svg>
      <div className={cn('flex items-center justify-between px-5 pt-4', fg)}>
        <span className="flex items-center gap-2"><LogoMark size={22} /><span className="font-display text-sm font-semibold">Eventopia</span></span>
        <span className={cn('flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.62rem] font-bold uppercase tracking-[0.14em]', vip ? 'bg-forest text-champagne' : 'bg-champagne text-forest')}><TierIcon className="h-3 w-3" />{TIER_LABEL[tier]}</span>
      </div>
      <div className={cn('px-5 pt-3', fg)}>
        <p className={cn('font-display font-semibold leading-tight', compact ? 'line-clamp-2 text-lg' : 'text-xl')}>{event?.title ?? 'Event'}</p>
        {event && <p className={cn('mt-1 text-xs', sub)}>{fmtDate(event.date, 'EEE, MMM d')} · {timeRange(event.startTime, event.endTime)}{venue ? ` · ${venue.name.replace('The ', '')}` : ''}</p>}
      </div>
      {/* perforation */}
      <div className="relative my-4 flex items-center" aria-hidden>
        <span className="absolute -left-3 h-6 w-6 rounded-full" style={{ background: 'var(--pass-notch, rgb(var(--c-bg)))' }} />
        <span className={cn('mx-5 h-px flex-1 border-t border-dashed', vip ? 'border-forest/30' : 'border-ivory/25')} />
        <span className="absolute -right-3 h-6 w-6 rounded-full" style={{ background: 'var(--pass-notch, rgb(var(--c-bg)))' }} />
      </div>
      <div className={cn('flex items-end gap-4 px-5 pb-5', fg)}>
        <div className="rounded-xl bg-ivory p-2 shadow-[0_0_0_1px_rgb(var(--c-champagne)/0.6)]"><QR value={ticketPayload(reg.id, reg.ticketCode)} size={qrSize ?? (compact ? 76 : 96)} fg="#151717" bg="#F2EDEB" label={`QR code for ticket ${reg.ticketCode}`} /></div>
        <div className="min-w-0 flex-1">
          <p className={cn('text-[0.62rem] font-semibold uppercase tracking-[0.16em]', sub)}>Guest</p>
          <p className="truncate font-semibold">{user?.name ?? 'Guest'}</p>
          <p className={cn('truncate text-xs', sub)}>{user?.department}</p>
          <p className={cn('mt-2 text-[0.62rem] font-semibold uppercase tracking-[0.16em]', sub)}>Pass</p>
          <div className="flex items-end gap-5">
            <div><p className="font-mono text-sm font-semibold tracking-wider">{reg.ticketCode}</p></div>
            {table && <div><p className={cn('text-[0.62rem] font-semibold uppercase tracking-[0.16em]', sub)}>Table</p><p className="text-sm font-bold">{table}</p></div>}
          </div>
        </div>
      </div>
      {reg.checkedInAt && <span className={cn('absolute right-4 top-14 rotate-[-8deg] rounded-md border-2 px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-widest', vip ? 'border-forest/60 text-forest/80' : 'border-champagne/70 text-champagne')}>Admitted</span>}
    </div>
  );
});
