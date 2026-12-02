import { Crown } from 'lucide-react';
import type { TicketTier } from '@/types';
import { TIER_SHORT } from '@/types';
import { cn } from '@/lib/utils';

export function TierBadge({ tier, className }: { tier?: TicketTier; className?: string }) {
  const t2 = tier ?? 'general';
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[0.68rem] font-semibold',
      t2 === 'vip' ? 'bg-champagne text-forest' : t2 === 'speaker' ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'bg-sage/20 text-ink', className)}>
      {t2 === 'vip' && <Crown className="h-3 w-3" />}{TIER_SHORT[t2]}
    </span>
  );
}
