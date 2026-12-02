import { Check, Crown, Mic2, Ticket } from 'lucide-react';
import type { CampusEvent, TicketTier } from '@/types';
import { TICKET_TIERS, TIER_LABEL } from '@/types';
import { useData } from '@/store/data';
import { cn, money } from '@/lib/utils';
import { SwitchPill } from '@/components/motion/SwitchPill';

const COPY: Record<TicketTier, { icon: typeof Ticket; perks: string }> = {
  general: { icon: Ticket, perks: 'Full programme access · Forest pass' },
  vip: { icon: Crown, perks: 'Reserved seating · Champagne reception · Lounge' },
  speaker: { icon: Mic2, perks: 'For invited speakers · Green room · Approval required' },
};

export function tierAvailability(e: CampusEvent, registrations: { eventId: string; tier?: TicketTier; status: string }[]) {
  const local = registrations.filter((r) => r.eventId === e.id && r.tier === 'vip' && (r.status === 'pending' || r.status === 'approved')).length;
  // Public pages get aggregate counts (no guest rows) on the event itself; prefer them when present.
  const vipTaken = e.availability?.vipTaken ?? local;
  return { vipLeft: e.vipSeats ? Math.max(0, e.vipSeats - vipTaken) : 0 };
}

export function TierPicker({ event, value, onChange, idPrefix = 'tier' }: { event: CampusEvent; value: TicketTier; onChange: (t: TicketTier) => void; idPrefix?: string }) {
  const registrations = useData((s) => s.registrations);
  const { vipLeft } = tierAvailability(event, registrations);
  const tiers = TICKET_TIERS.filter((t) => t !== 'vip' || (event.vipSeats ?? 0) > 0);
  return (
    <div className="space-y-2" role="radiogroup" aria-label="Pass tier">
      {tiers.map((t) => {
        const on = value === t; const C = COPY[t]; const soldOut = t === 'vip' && vipLeft === 0;
        const price = t === 'speaker' ? 'Complimentary' : (event.prices?.[t] ?? 0) === 0 ? 'Free' : money(event.prices?.[t] ?? 0);
        return (
          <button key={t} type="button" role="radio" aria-checked={on} disabled={soldOut} onClick={() => onChange(t)} data-testid={`${idPrefix}-${t}`}
            className={cn('relative flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors', on ? (t === 'vip' ? 'border-champagne bg-champagne/15' : 'border-forest/60 bg-forest/[0.04] dark:border-champagne/70') : 'border-sage/40 hover:border-sage', soldOut && 'cursor-not-allowed opacity-50')}>
            {on && <SwitchPill layoutId={`${idPrefix}-ring`} className={cn('absolute inset-0 rounded-2xl ring-2', t === 'vip' ? 'ring-champagne' : 'ring-forest/70 dark:ring-champagne')} sheen={false} />}
            <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', t === 'vip' ? 'bg-champagne text-forest' : t === 'speaker' ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'bg-sage/25 text-ink')}><C.icon className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold">{TIER_LABEL[t]}</span><span className="font-mono text-sm font-semibold">{price}</span></span>
              <span className="mt-0.5 block text-xs text-muted">{C.perks}</span>
              {t === 'vip' && <span className={cn('mt-1 block text-[0.7rem] font-semibold', soldOut ? 'text-danger' : vipLeft <= 5 ? 'text-warning' : 'text-gold-ink dark:text-champagne')}>{soldOut ? 'Sold out' : `${vipLeft} of ${event.vipSeats} left`}</span>}
            </span>
            <span className={cn('mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', on ? 'border-transparent bg-forest text-ivory dark:bg-champagne dark:text-forest' : 'border-sage')}>{on && <Check className="h-3 w-3" />}</span>
          </button>
        );
      })}
    </div>
  );
}
