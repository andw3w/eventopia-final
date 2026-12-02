import type { CampusEvent } from '@/types';
import { catMeta, catShort } from '@/lib/category';
import { cn, fmtDate } from '@/lib/utils';
import { eventPhoto, photoSet, photoSrc } from '@/lib/eventImages';

/**
 * Poster-led visual for an event. Uses the uploaded poster when available,
 * otherwise renders a generated editorial poster from the category palette.
 */
export function EventPoster({ event, className, size = 'md', showTitle = true, priority, generated, sizes }: { /** Override the responsive `sizes` hint when the poster is drawn narrower than its size preset implies. */ sizes?: string; event: Pick<CampusEvent, 'title' | 'category' | 'date' | 'poster' | 'id'>; className?: string; size?: 'sm' | 'md' | 'lg'; showTitle?: boolean; /** eager-load (above the fold) */ priority?: boolean; /** force the graphic poster (no photo) */ generated?: boolean }) {
  const meta = catMeta(event.category);
  const Icon = meta.icon;
  if (event.poster) {
    return (
      <div className={cn('relative overflow-hidden bg-surface2', className)}>
        <img src={event.poster} alt={`Poster for ${event.title}`} className="h-full w-full object-cover" loading={priority ? 'eager' : 'lazy'} decoding="async" />
      </div>
    );
  }
  if (!generated) {
    // Nocturne photo poster: photograph + forest-black vignette + champagne date numeral.
    const k = eventPhoto(event);
    return (
      <div className={cn('relative isolate overflow-hidden bg-[#111312] text-ivory', className)}>
        <img src={photoSrc(k, size !== 'lg')} srcSet={photoSet(k)} sizes={sizes ?? (size === 'lg' ? '(min-width: 1024px) 1200px, 100vw' : size === 'md' ? '(min-width: 640px) 420px, 100vw' : '200px')} {...(priority ? { fetchpriority: 'high' } : {})}
          alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-700 ease-[var(--ease-standard)]" loading={priority ? 'eager' : 'lazy'} decoding="async" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(12_13_12/0.35)_0%,rgb(12_13_12/0)_35%,rgb(12_13_12/0.15)_55%,rgb(12_13_12/0.88)_100%)]" />
        <span className="sr-only">{`${event.category} photo for ${event.title}`}</span>
        <div className={cn('relative flex h-full flex-col justify-between', size === 'sm' ? 'p-2.5' : 'p-4 sm:p-5')}>
          <div className={cn('inline-flex w-fit items-center gap-1.5 rounded-full bg-[#0C0D0C]/55 px-2.5 py-1 font-bold uppercase tracking-[0.18em] backdrop-blur-sm', size === 'sm' ? 'text-[0.55rem]' : 'text-[0.62rem]')}>
            <Icon className="h-3 w-3 text-champagne" aria-hidden /> {catShort(event.category)}
          </div>
          {size !== 'sm' && (
            <div>
              <p className={cn('font-display font-semibold leading-[0.85] text-champagne [text-shadow:0_2px_24px_rgb(0_0_0/0.5)]', size === 'lg' ? 'text-6xl sm:text-7xl' : 'text-5xl')}>{fmtDate(event.date, 'dd')}</p>
              <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.22em] text-ivory/85">{fmtDate(event.date, 'MMMM yyyy')}</p>
              {showTitle && <p className={cn('mt-2 line-clamp-2 font-display font-semibold leading-tight text-ivory', size === 'lg' ? 'text-2xl' : 'text-base')}>{event.title}</p>}
            </div>
          )}
        </div>
      </div>
    );
  }
  const seed = event.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const rot = (seed % 70) - 35;
  return (
    <div className={cn('relative overflow-hidden', className)} style={{ background: meta.bg, color: meta.fg }} role="img" aria-label={`${event.category} poster for ${event.title}`}>
      {/* wayfinding grid */}
      <div className="absolute inset-0 opacity-[0.13]" style={{ backgroundImage: `linear-gradient(${meta.fg} 1px, transparent 1px), linear-gradient(90deg, ${meta.fg} 1px, transparent 1px)`, backgroundSize: '22px 22px' }} />
      {/* orbits */}
      <svg className="absolute -right-10 -top-6 h-[85%] w-auto opacity-90" viewBox="0 0 200 200" aria-hidden>
        <g transform={`translate(100 100) rotate(${rot})`}>
          <ellipse rx="92" ry="38" fill="none" stroke={meta.accent} strokeWidth="2" />
          <ellipse rx="92" ry="38" transform="rotate(70)" fill="none" stroke={meta.fg} strokeOpacity="0.35" strokeWidth="1.5" />
          <circle r="16" fill={meta.accent} />
          <circle cx="92" cy="0" r="5" fill={meta.fg} />
        </g>
      </svg>
      <div className={cn('relative flex h-full flex-col justify-between', size === 'sm' ? 'p-3' : 'p-5')}>
        <div className="flex items-center gap-1.5 text-[0.62rem] font-bold uppercase tracking-[0.2em] opacity-85">
          <Icon className="h-3.5 w-3.5" /> {catShort(event.category)}
        </div>
        <div>
          <p className={cn('font-display font-semibold leading-[0.85]', size === 'lg' ? 'text-7xl' : size === 'md' ? 'text-5xl' : 'text-3xl')} style={{ color: meta.accent }}>{fmtDate(event.date, 'dd')}</p>
          <p className="mt-1 text-[0.65rem] font-bold uppercase tracking-[0.22em] opacity-80">{fmtDate(event.date, 'MMMM yyyy')}</p>
          {showTitle && size !== 'sm' && <p className={cn('mt-2 line-clamp-2 font-display font-semibold leading-tight', size === 'lg' ? 'text-2xl' : 'text-base')}>{event.title}</p>}
        </div>
      </div>
    </div>
  );
}

export function DateBlock({ date, className, tone = 'default' }: { date: string; className?: string; tone?: 'default' | 'inverse' }) {
  return (
    <div className={cn('flex w-14 shrink-0 flex-col items-center justify-center rounded-xl border py-1.5 leading-none', tone === 'inverse' ? 'border-ivory/20 bg-ivory/10 text-ivory' : 'border-line bg-surface', className)}>
      <span className={cn('text-[0.62rem] font-bold uppercase tracking-[0.16em]', tone === 'inverse' ? 'text-lime' : 'text-gold-ink')}>{fmtDate(date, 'MMM')}</span>
      <span className="font-display text-2xl font-semibold">{fmtDate(date, 'd')}</span>
      <span className="text-[0.6rem] font-medium uppercase opacity-60">{fmtDate(date, 'EEE')}</span>
    </div>
  );
}
