import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Lock } from 'lucide-react';
import type { AdminLevel, User } from '@/types';
import { ADMIN_LEVEL_LABEL } from '@/types';
import { cn } from '@/lib/utils';

/** What each admin access level may do. Enforced in the UI only — a real backend must re-check. */
export type AdminAbility = 'moderate' | 'manageOrganizers' | 'settings' | 'access' | 'communicate';
const MATRIX: Record<AdminLevel, AdminAbility[]> = {
  owner: ['moderate', 'manageOrganizers', 'settings', 'access', 'communicate'],
  moderator: ['moderate', 'manageOrganizers', 'communicate'],
  analyst: [],
};
export const ABILITY_LABEL: Record<AdminAbility, string> = {
  moderate: 'Handle reports, tickets and unpublish events',
  manageOrganizers: 'Review, suspend and reactivate organizers',
  communicate: 'Send announcements and edit email templates',
  settings: 'Change platform settings and landing content',
  access: 'Change admin access levels',
};
export const levelOf = (u?: User | null): AdminLevel => (u?.role === 'admin' ? u.adminLevel ?? 'owner' : 'analyst');
export const can = (u: User | null | undefined, a: AdminAbility) => MATRIX[levelOf(u)].includes(a);
export const abilitiesOf = (l: AdminLevel) => MATRIX[l];

export function ReadOnlyNote({ me, need }: { me: User; need: AdminAbility }) {
  if (can(me, need)) return null;
  return (
    <p role="note" className="mb-5 flex items-center gap-2 rounded-2xl border border-ink/10 bg-surface/80 px-4 py-3 text-sm text-muted">
      <Lock className="h-4 w-4 text-gold dark:text-champagne" aria-hidden />You’re signed in as <strong className="text-ink">{ADMIN_LEVEL_LABEL[levelOf(me)]}</strong> — this page is read-only for you.
    </p>
  );
}

export function Panel({ children, className, as: As = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' } & Record<string, unknown>) {
  return <As className={cn('rounded-[22px] border border-ink/10 bg-surface/80 p-5 backdrop-blur sm:p-6', className)} {...rest}>{children}</As>;
}
export function PanelTitle({ id, children, sub, to, cta }: { id?: string; children: ReactNode; sub?: ReactNode; to?: string; cta?: string }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0"><h2 id={id} className="text-[1.05rem] font-extrabold text-ink">{children}</h2>{sub && <p className="text-[0.82rem] text-muted">{sub}</p>}</div>
      {to && <Link to={to} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-muted transition hover:bg-champagne/10 hover:text-ink">{cta}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link>}
    </div>
  );
}
export function Pill({ tone = 'muted', children }: { tone?: 'muted' | 'champagne' | 'sage' | 'success' | 'warning' | 'danger'; children: ReactNode }) {
  const t = { muted: 'bg-ink/10 text-muted', champagne: 'bg-champagne/15 text-gold-ink dark:text-champagne', sage: 'bg-sage/20 text-forest dark:text-sage', success: 'bg-success/15 text-success', warning: 'bg-warning/15 text-warning', danger: 'bg-danger/[0.12] text-danger' }[tone];
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold', t)}>{children}</span>;
}
export function Chips<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={i.value} type="button" aria-pressed={value === i.value} onClick={() => onChange(i.value)}
          className={cn('h-9 rounded-full border px-3.5 text-sm font-semibold transition', value === i.value ? 'border-champagne bg-champagne/15 text-ink' : 'border-ink/[0.12] text-muted hover:border-ink/25 hover:text-ink')}>
          {i.label}{i.count !== undefined && <span className="ml-1 text-xs opacity-70">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}
export function KpiTile({ label, value, sub, to, tone = 'champagne' }: { label: string; value: ReactNode; sub?: ReactNode; to?: string; tone?: 'champagne' | 'sage' | 'danger' }) {
  const body = (
    <>
      <span className={cn('mb-3 block h-1 w-8 rounded-full', tone === 'danger' ? 'bg-danger' : tone === 'sage' ? 'bg-sage' : 'bg-champagne')} aria-hidden />
      <span className="block font-display text-[2.1rem] leading-none text-ink tabular-nums">{value}</span>
      <span className="mt-1.5 block text-[0.82rem] font-semibold text-muted">{label}</span>
      {sub && <span className="block text-[0.72rem] text-muted/80">{sub}</span>}
    </>
  );
  const cls = 'block h-full rounded-[20px] border border-ink/10 bg-surface/80 p-4 backdrop-blur transition sm:p-5';
  return to ? <Link to={to} className={cn(cls, 'hover:-translate-y-0.5 hover:border-champagne/40')}>{body}</Link> : <div className={cls}>{body}</div>;
}
