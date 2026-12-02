import { useState } from 'react';
import { AlertTriangle, Salad } from 'lucide-react';
import type { Registration, User } from '@/types';
import { Card } from '@/components/ui/Misc';
import { allergyList, cateringSummary } from '@/lib/dietary';
import { cn } from '@/lib/utils';

/**
 * Food preferences of an event's confirmed guests, for catering: how many replied, counts per preference and
 * allergen, and every guest whose allergy or note the kitchen must see by name.
 */
export function CateringCard({ regs, users, className }: { regs: Registration[]; users: User[]; className?: string }) {
  const c = cateringSummary(regs);
  const [all, setAll] = useState(false);
  const special = all ? c.special : c.special.slice(0, 5);
  const nameOf = (r: Registration) => users.find((u) => u.id === r.userId)?.name ?? 'Guest';
  return (
    <Card className={cn('p-5', className)} aria-labelledby="catering-h" data-testid="catering-card">
      <div className="mb-3 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/25 dark:text-champagne"><Salad className="h-[18px] w-[18px]" aria-hidden /></span>
        <div className="min-w-0">
          <p id="catering-h" className="eyebrow">Food preferences</p>
          <p className="text-sm text-muted">{c.total ? `${c.replied} of ${c.total} confirmed guest${c.total === 1 ? '' : 's'} answered` : 'Shown once guests confirm their RSVP'}</p>
        </div>
      </div>
      {c.replied > 0 && (
        <>
          <ul className="flex flex-wrap gap-1.5" aria-label="Dietary preferences">
            {c.none > 0 && <Count label="No restrictions" n={c.none} />}
            {c.prefCounts.map((p) => <Count key={p.value} label={p.label} n={p.count} />)}
          </ul>
          {c.allergyCounts.length > 0 && (
            <>
              <p className="mb-1.5 mt-4 flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted"><AlertTriangle className="h-3.5 w-3.5 text-warning" aria-hidden />Allergies</p>
              <ul className="flex flex-wrap gap-1.5" aria-label="Allergies">{c.allergyCounts.map((a) => <Count key={a.value} label={a.label} n={a.count} warn />)}</ul>
            </>
          )}
          {c.special.length > 0 && (
            <>
              <p className="mb-1 mt-4 text-[0.68rem] font-bold uppercase tracking-[0.14em] text-muted">For the kitchen</p>
              <ul className="divide-y divide-line/70 text-sm">
                {special.map((r) => {
                  const al = allergyList(r.dietary);
                  return (
                    <li key={r.id} className="py-2">
                      <span className="font-semibold text-ink">{nameOf(r)}</span>
                      {al.length > 0 && <span className="text-warning"> · {al.join(', ')}</span>}
                      {r.dietary?.notes && <span className="block text-muted">“{r.dietary.notes}”</span>}
                    </li>
                  );
                })}
              </ul>
              {c.special.length > 5 && <button type="button" onClick={() => setAll((x) => !x)} className="mt-1 text-sm font-semibold text-gold-ink hover:underline dark:text-champagne">{all ? 'Show fewer' : `Show all ${c.special.length}`}</button>}
            </>
          )}
        </>
      )}
    </Card>
  );
}

function Count({ label, n, warn }: { label: string; n: number; warn?: boolean }) {
  return (
    <li className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', warn ? 'bg-warning/[0.12] text-ink' : 'bg-ink/[0.06] text-ink')}>
      {label}<span className={cn('rounded-full px-1.5 text-[0.68rem] font-bold tabular-nums', warn ? 'bg-warning/20' : 'bg-champagne/25')}>{n}</span>
    </li>
  );
}
