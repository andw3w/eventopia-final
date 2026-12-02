import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

/** Footer for a progressively rendered list: "Showing 50 of 509" + "Show 50 more". Renders nothing when complete. */
export function ShowMore({ shown, total, step, onMore, label = 'items', className }: { shown: number; total: number; step: number; onMore: () => void; label?: string; className?: string }) {
  if (shown >= total) return null;
  const next = Math.min(step, total - shown);
  return (
    <div className={cn('flex flex-col items-center gap-2 border-t border-ink/10 px-4 py-4 sm:flex-row sm:justify-between', className)}>
      <p className="text-sm text-muted" aria-live="polite">Showing <span className="font-bold text-ink tabular-nums">{shown}</span> of <span className="tabular-nums">{total}</span> {label}</p>
      <Button size="sm" variant="secondary" icon={<ChevronDown className="h-4 w-4" />} onClick={onMore}>Show {next} more</Button>
    </div>
  );
}
