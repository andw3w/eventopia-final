import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { DoorOpen } from 'lucide-react';
import type { SeatShape, SeatTable } from '@/types';
import { CHAIR, geometry, halfExtents, isFixture } from '@/lib/seating';
import { cn } from '@/lib/utils';

/** Width of an element in px, kept current with a ResizeObserver. */
export function useWidth(ref: RefObject<HTMLElement | null>) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export type ItemState = 'idle' | 'selected' | 'over' | 'overFull';

const TABLE = 'border-2 border-forest/25 bg-white text-forest shadow-[0_10px_24px_-14px_rgb(0_0_0/0.55)] dark:border-ivory/40 dark:bg-ivory/85';

/**
 * One item on the seating floor, drawn to scale: `unit` = px per floor unit (1% of the floor's width).
 * Chairs fill in champagne as guests are seated. The label stays upright whatever the rotation.
 */
export function FloorItem({ t, unit, taken, state = 'idle', labels = true }: { t: Pick<SeatTable, 'shape' | 'seats' | 'rotation' | 'name'>; unit: number; taken: number; state?: ItemState; labels?: boolean }) {
  const g = geometry(t);
  const rot = t.rotation ?? 0;
  const OW = g.ow * unit, OH = g.oh * unit, W = g.w * unit, H = g.h * unit;
  const fixture = isFixture(t.shape);
  const full = !fixture && t.seats > 0 && taken >= t.seats;
  const inside = labels && !['none', 'sofa'].includes(g.body) && Math.min(g.w, g.h) >= 3.8;
  const below = labels && !inside;
  const nameSize = Math.max(8.5, Math.min(12, unit * 0.95));
  const countSize = Math.max(10.5, Math.min(17, unit * 1.45));
  const tint = state === 'over' ? '!border-champagne !bg-champagne/40' : state === 'overFull' ? '!border-danger !bg-danger/20' : '';
  const bodyBox: CSSProperties = { width: W, height: H, left: (OW - W) / 2, top: (OH - H) / 2 };
  const count = !fixture && <span className="font-display leading-none" style={{ fontSize: countSize }}>{taken}<span className="opacity-60" style={{ fontSize: countSize * 0.72 }}>/{t.seats}</span></span>;

  return (
    <div className="relative" style={{ width: OW, height: OH }}>
      <div className={cn('absolute inset-0 transition-transform duration-200', (state === 'over' || state === 'overFull') && 'scale-[1.04]')}
        style={{ transform: rot ? `rotate(${rot}deg)` : undefined, outline: state === 'selected' ? '2px dashed rgb(var(--c-champagne))' : undefined, outlineOffset: Math.max(4, unit * 0.6), borderRadius: 12 }}>
        {g.chairs.map((c, k) => {
          const on = k < taken;
          return (
            <span key={k} className={cn('absolute rounded-[32%] border transition-colors duration-300', on ? 'border-[#B49574] bg-champagne' : 'border-ink/20 bg-surface2 dark:border-ivory/25 dark:bg-ivory/[0.12]')}
              style={{ width: CHAIR.w * unit * c.s, height: CHAIR.h * unit * c.s, left: OW / 2 + c.x * unit, top: OH / 2 + c.y * unit, transform: `translate(-50%,-50%) rotate(${c.a}deg)` }}>
              <span className={cn('absolute inset-x-[12%] top-[8%] h-[24%] rounded-full', on ? 'bg-forest/30' : 'bg-ink/25 dark:bg-ivory/30')} />
            </span>
          );
        })}
        <Body shape={t.shape} body={g.body} box={bodyBox} unit={unit} seats={t.seats} taken={taken} full={full} tint={tint} />
      </div>
      {inside && (
        <span className={cn('pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-center', labelTone(g.body))}>
          <span className="max-w-[92%] truncate px-1 font-extrabold uppercase tracking-wide" style={{ fontSize: nameSize }}>{t.name}</span>
          {count}
        </span>
      )}
      {below && (() => {
        const { hy } = halfExtents(t);
        return (
          <span className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-line/80 bg-surface/95 px-2 py-0.5 font-bold text-ink shadow-sm"
            style={{ top: OH / 2 + hy * unit + 4, fontSize: nameSize }}>
            {t.shape === 'entrance' && <DoorOpen className="h-3 w-3 text-muted" aria-hidden />}{t.name}{!fixture && <span className="font-semibold text-muted">· {taken}/{t.seats}</span>}
          </span>
        );
      })()}
    </div>
  );
}

const labelTone = (body: string) => (body === 'stage' || body === 'podium' ? 'text-[#E2C9A5]' : body === 'dancefloor' || body === 'buffet' ? 'text-muted' : body === 'bar' ? 'text-ink' : 'text-forest');

function Body({ shape, body, box, unit, seats, taken, full, tint }: { shape: SeatShape; body: string; box: CSSProperties; unit: number; seats: number; taken: number; full: boolean; tint: string }) {
  const base = 'absolute transition-[background-color,border-color] duration-200';
  const table = cn(base, TABLE, full && '!border-sage !bg-sage/80', tint);
  switch (body) {
    case 'circle': return <span className={cn(table, 'rounded-full')} style={box} />;
    case 'ellipse': return <span className={cn(table, 'rounded-[50%]')} style={box} />;
    case 'rect': return <span className={cn(table, 'rounded-[0.55rem]')} style={box} />;
    case 'sofa':
      return (
        <span className={cn(base, 'flex gap-[6%] rounded-[0.9rem] border-2 border-forest/25 bg-[#D9CFC4] px-[5%] pb-[10%] pt-[22%] shadow-[0_10px_24px_-14px_rgb(0_0_0/0.55)] dark:border-ivory/30 dark:bg-[#5F5B5C]', tint)} style={box}>
          {Array.from({ length: seats }, (_, k) => <span key={k} className={cn('flex-1 rounded-[30%] transition-colors duration-300', k < taken ? 'bg-champagne' : 'bg-white/70 dark:bg-ivory/20')} />)}
        </span>
      );
    case 'stage': return <span className={cn(base, 'rounded-lg border border-champagne/40 bg-[#1F2526] shadow-[0_14px_30px_-16px_rgb(0_0_0/0.7)] dark:bg-[#0B0C0B]')} style={box} />;
    case 'podium': return <span className={cn(base, 'rounded-md border border-champagne/40 bg-[#1F2526] dark:bg-[#0B0C0B]')} style={box} />;
    case 'dancefloor':
      return <span className={cn(base, 'rounded-md border-2 border-dashed border-champagne/50')} style={{ ...box, backgroundImage: 'conic-gradient(rgb(var(--c-ink) / 0.09) 25%, transparent 0 50%, rgb(var(--c-ink) / 0.09) 0 75%, transparent 0)', backgroundSize: `${unit * 2.5}px ${unit * 2.5}px` }} />;
    case 'bar': return <span className={cn(base, 'rounded-full border border-champagne/70 bg-champagne/35')} style={box} />;
    case 'buffet': return <span className={cn(base, 'rounded-md border-2 border-dashed border-ink/25 bg-surface2/80')} style={box} />;
    case 'entrance': return <span className={cn(base, 'rounded-sm border-x-2 border-b-[3px] border-ink/50 dark:border-ivory/60')} style={box} />;
    default: return shape === 'chair' || shape === 'row' ? null : <span className={cn(table, 'rounded-full')} style={box} />;
  }
}

/** Small line icon for each kind of item (palette, type picker). */
export function ShapeIcon({ shape, className }: { shape: SeatShape; className?: string }) {
  const dot = (cx: number, cy: number) => <rect key={`${cx}-${cy}`} x={cx - 1.6} y={cy - 1.6} width="3.2" height="3.2" rx="1" fill="currentColor" stroke="none" />;
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  const art: Record<SeatShape, JSX.Element> = {
    round: <><circle cx="12" cy="12" r="5.2" {...p} />{[0, 60, 120, 180, 240, 300].map((a) => dot(12 + Math.cos((a * Math.PI) / 180) * 9, 12 + Math.sin((a * Math.PI) / 180) * 9))}</>,
    square: <><rect x="7" y="7" width="10" height="10" rx="1.5" {...p} />{[dot(12, 3), dot(12, 21), dot(3, 12), dot(21, 12)]}</>,
    long: <><rect x="3" y="9" width="18" height="6" rx="1.5" {...p} />{[6.5, 12, 17.5].flatMap((x) => [dot(x, 4.5), dot(x, 19.5)])}</>,
    oval: <><ellipse cx="12" cy="12" rx="8.5" ry="4.6" {...p} />{[dot(6, 4.8), dot(12, 4), dot(18, 4.8), dot(6, 19.2), dot(12, 20), dot(18, 19.2)]}</>,
    head: <><rect x="3" y="11" width="18" height="6" rx="1.5" {...p} />{[6.5, 12, 17.5].map((x) => dot(x, 6.5))}</>,
    cocktail: <><circle cx="12" cy="12" r="3.4" {...p} />{[dot(12, 5), dot(18, 15.5), dot(6, 15.5)]}</>,
    chair: <><rect x="7" y="9" width="10" height="9" rx="2.5" {...p} /><path d="M8 6.5h8" {...p} strokeWidth={2.2} /></>,
    row: <>{[4.5, 9.5, 14.5, 19.5].map((x) => <rect key={x} x={x - 2} y="9.5" width="4" height="5" rx="1.2" {...p} />)}</>,
    sofa: <><rect x="3" y="7" width="18" height="11" rx="3" {...p} /><path d="M9 10.5v5M15 10.5v5" {...p} /></>,
    stage: <><rect x="2.5" y="6" width="19" height="8" rx="1.5" {...p} /><path d="M6 18h12" {...p} /></>,
    podium: <><path d="M8 8h8l-1.2 11H9.2z" {...p} /><path d="M6.5 8h11" {...p} /></>,
    dancefloor: <><rect x="4" y="4" width="16" height="16" rx="1.5" {...p} /><path d="M4 12h16M12 4v16" {...p} /><rect x="4" y="4" width="8" height="8" fill="currentColor" opacity=".25" stroke="none" /><rect x="12" y="12" width="8" height="8" fill="currentColor" opacity=".25" stroke="none" /></>,
    bar: <><rect x="2.5" y="9" width="19" height="6" rx="3" {...p} />{[7, 12, 17].map((x) => <circle key={x} cx={x} cy="19" r="1.4" fill="currentColor" stroke="none" />)}</>,
    buffet: <><rect x="3" y="8" width="18" height="8" rx="1.5" {...p} strokeDasharray="2.4 2" /><path d="M8 12h.01M12 12h.01M16 12h.01" {...p} strokeWidth={2.6} /></>,
    entrance: <><path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V20" {...p} /><path d="M3 20h18M14.5 12.5h.01" {...p} /></>,
  };
  return <svg viewBox="0 0 24 24" className={className} aria-hidden>{art[shape]}</svg>;
}
