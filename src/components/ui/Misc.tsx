import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Link, useLocation } from 'react-router-dom';
import { activeNavTo, groupOf } from '@/layouts/nav';
import { ChevronRight } from 'lucide-react';
import { useSeo, nodeText, type SeoOptions } from '@/hooks/useSeo';
import { cn, initials, hashHue } from '@/lib/utils';
import { fadeUp } from '@/animations/variants';
import type { LucideIcon } from 'lucide-react';
import { SwitchPill } from '@/components/motion/SwitchPill';

export function Card({ className, children, as: As = 'section', ...rest }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' } & Record<string, unknown>) {
  return <As className={cn('card', className)} {...rest}>{children}</As>;
}

export function CardHeader({ title, subtitle, action, className, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string; icon?: LucideIcon }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-5 sm:px-6', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-gold-ink dark:bg-lime/10"><Icon className="h-4 w-4" /></span>}
        <div className="min-w-0">
          <h2 className="truncate text-[0.95rem] font-semibold text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[0.8rem] text-muted">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export interface Crumb { label: ReactNode; to?: string }

/** Breadcrumb trail: the last crumb is the current page (aria-current, not a link). */
export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  if (!items.length) return null;
  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[0.8125rem] text-muted">
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className={cn('flex min-w-0 items-center gap-1', last && 'max-w-full')}>
              {c.to && !last
                ? <Link to={c.to} className="rounded-md font-medium underline-offset-2 hover:text-ink hover:underline">{c.label}</Link>
                : <span aria-current={last ? 'page' : undefined} className={cn('truncate', last && 'font-medium text-ink')}>{c.label}</span>}
              {!last && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Page title block. Also owns the document <title>: the h1 text becomes "<title> · Eventopia" (override
 * with `docTitle`, or pass `seo` for public pages). Defaults to noindex — signed-in views are private.
 */
export function PageHeader({ eyebrow, title, description, actions, className, breadcrumbs, docTitle, seo }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string; breadcrumbs?: Crumb[]; docTitle?: string; seo?: SeoOptions | false }) {
  const text = docTitle ?? nodeText(title).replace(/\s+/g, ' ').trim();
  useSeo(seo === false ? null : seo ?? (text ? { title: text } : null));
  // Inside a workspace the eyebrow names the sidebar section the page lives in, so the page title,
  // breadcrumb and navigation always agree. Elsewhere the page's own eyebrow is used.
  const { pathname } = useLocation();
  const role = pathname.startsWith('/admin') ? 'admin' : pathname.startsWith('/organizer') ? 'organizer' : null;
  const navTo = role ? activeNavTo(role, pathname) : undefined;
  const section = role && navTo ? groupOf(role, navTo) : undefined;
  if (eyebrow && section) eyebrow = section;
  return (
    <header className={cn('mb-6 flex flex-col gap-4 sm:mb-8 lg:flex-row lg:items-end lg:justify-between', className)}>
      <div className="min-w-0 max-w-3xl">
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} className="mb-3" />}
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="font-display text-[1.85rem] font-semibold leading-[1.08] text-ink sm:text-[2.35rem]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Theme v2: warm neutral initials chips (champagne, stone, taupe, dusty blue, sand) — no green. */
const AVATAR_TONES: [string, string][] = [
  ['#E8D4B9', '#5C4730'],
  ['#E2DEDD', '#474649'],
  ['#DCCBBB', '#5E4A3A'],
  ['#D5DAE0', '#3F4C5C'],
  ['#E6DCCF', '#6B5536'],
];

export function Avatar({ name, src, size = 36, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const hue = hashHue(name);
  if (src) return <img src={src} alt="" className={cn('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />;
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: AVATAR_TONES[hue % AVATAR_TONES.length][0], color: AVATAR_TONES[hue % AVATAR_TONES.length][1] }}
    >
      {initials(name)}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, message, action, className }: { icon: LucideIcon; title: string; message?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible" className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 -m-3 rounded-full border border-dashed border-champagne/70" aria-hidden />
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface2 text-gold-ink"><Icon className="h-6 w-6" /></span>
      </div>
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} aria-hidden />;
}

/* Route-level loading placeholders live in components/skeletons/RouteSkeleton.tsx (one per page layout). */

/** ids that tie a tab to its panel: spread `tabPanelProps(idBase, value)` on the panel element. */
export const tabPanelProps = (idBase: string, value: string) => ({ role: 'tabpanel' as const, id: `${idBase}-panel-${value}`, 'aria-labelledby': `${idBase}-tab-${value}`, tabIndex: 0 });

export function Tabs<T extends string>({ value, onChange, items, className, size = 'md', layoutId, idBase, label }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[]; className?: string; size?: 'sm' | 'md'; layoutId?: string; /** Enables aria-controls; pair with tabPanelProps(). */ idBase?: string; /** Accessible name for the tab list. */ label?: string }) {
  const lid = layoutId ?? 'tabs-' + items.map((i) => i.value).join('');
  const listRef = useRef<HTMLDivElement>(null);
  // Roving focus: arrow keys / Home / End move between tabs and select them (WAI-ARIA tabs pattern).
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = items.findIndex((x) => x.value === value);
    const next = e.key === 'ArrowRight' ? (i + 1) % items.length : e.key === 'ArrowLeft' ? (i - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(items[next].value);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <div ref={listRef} role="tablist" aria-label={label} className={cn('no-scrollbar scroll-x inline-flex max-w-full gap-1 rounded-xl border border-line bg-surface2/70 p-1', className)}>
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value} type="button" role="tab" aria-selected={active} id={idBase ? `${idBase}-tab-${it.value}` : undefined} aria-controls={idBase ? `${idBase}-panel-${it.value}` : undefined} tabIndex={active ? 0 : -1} onClick={() => onChange(it.value)} onKeyDown={onKey}
            className={cn('relative shrink-0 whitespace-nowrap rounded-lg font-semibold transition-colors duration-[var(--motion-fast)] focus-visible:outline-offset-0', size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-3.5 text-[0.8125rem]', active ? 'text-ink' : 'text-muted hover:text-ink')}
          >
            {active && <SwitchPill layoutId={lid} className="absolute inset-0 rounded-lg bg-surface shadow-soft" />}
            <span className="relative flex items-center gap-1.5">
              {it.label}
              {it.count !== undefined && <span aria-label={`(${it.count})`} className={cn('rounded-full px-1.5 text-[0.65rem] tabular transition-colors duration-[var(--motion-standard)]', active ? 'bg-brand text-brand-ink' : 'bg-line/70 text-ink/70')}>{it.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function KeyValue({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('divide-y divide-line/70', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="flex items-start justify-between gap-4 py-2.5 text-sm">
          <dt className="shrink-0 text-muted">{k}</dt>
          <dd className="min-w-0 text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FilterChips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  const lid = 'chips' + useId();
  return (
    <div role="group" aria-label={label} className="chip-switch no-scrollbar scroll-x -mx-1 flex gap-2 px-1 py-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className="chip tap-target relative shrink-0 justify-center">
          {value === o.value && <SwitchPill layoutId={lid} className="absolute -inset-px rounded-full bg-brand" />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
