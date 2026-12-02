/**
 * Custom responsive SVG charts (no chart library): they draw in on mount (pathLength 0 → 1) and
 * morph smoothly when their data changes (e.g. switching Live / 24H / 7D / 30D).
 * Series are resampled to a fixed point count so path morphs always interpolate cleanly.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn, money as fmtMoney } from '@/lib/utils';
import { useReducedMotionPref } from '@/animations/MotionProvider';

const DRAW = { duration: 1.1, ease: [0.2, 0, 0, 1] as [number, number, number, number] };
const MORPH = { duration: 0.65, ease: [0.2, 0, 0, 1] as [number, number, number, number] };

export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Linear resample to n points (keeps morph paths structurally identical). */
function resample(data: number[], n: number) {
  if (!data.length) return Array(n).fill(0);
  if (data.length === 1) return Array(n).fill(data[0]);
  return Array.from({ length: n }, (_, i) => {
    const t = (i / (n - 1)) * (data.length - 1);
    const a = Math.floor(t);
    const b = Math.min(data.length - 1, a + 1);
    return data[a] + (data[b] - data[a]) * (t - a);
  });
}

/** Smooth (monotone-ish) cubic path through points. */
function smoothPath(pts: [number, number][]) {
  if (!pts.length) return '';
  let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(2)},${y0.toFixed(2)} ${cx.toFixed(2)},${y1.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`;
  }
  return d;
}

const niceMax = (v: number) => {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};
const short = (v: number, isMoney?: boolean) => (isMoney ? fmtMoney(v, { compact: true }) : v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : `${Math.round(v)}`);

// ---------------------------------------------------------------- Sparkline
export function Sparkline({ data, className, stroke = 'rgb(var(--c-champagne))', fill = true, height = 36 }: { data: number[]; className?: string; stroke?: string; fill?: boolean; height?: number }) {
  const id = useId().replace(/:/g, '');
  const reduced = useReducedMotionPref();
  const N = 24;
  const vals = resample(data, N);
  const max = Math.max(1, ...vals);
  const min = Math.min(0, ...vals);
  const pts = vals.map((v, i) => [(i / (N - 1)) * 100, 30 - ((v - min) / (max - min || 1)) * 26 - 2] as [number, number]);
  const line = smoothPath(pts);
  const area = `${line} L100,30 L0,30 Z`;
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={cn('w-full overflow-visible', className)} style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={`sg${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && <motion.path d={area} fill={`url(#sg${id})`} initial={reduced ? false : { opacity: 0, d: area }} animate={{ opacity: 1, d: area }} transition={MORPH} />}
      <motion.path d={line} fill="none" stroke={stroke} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinecap="round"
        initial={reduced ? false : ({ pathLength: 0, d: line } as never)} animate={{ pathLength: 1, d: line } as never} transition={{ pathLength: DRAW, d: MORPH }} />
    </svg>
  );
}

// ---------------------------------------------------------------- Area / line chart with hover
export interface Series { name: string; data: number[]; color: string; fill?: boolean; dashed?: boolean }

/** Screen-reader summary of a line/area chart: range covered, latest value and peak for each series. */
function describeSeries(series: Series[], labels: string[], money?: boolean) {
  const f = (v: number) => (money ? fmtMoney(v) : Math.round(v).toLocaleString());
  const span = labels.length ? `from ${labels[0]} to ${labels[labels.length - 1]}` : '';
  return series.map((s) => {
    if (!s.data.length) return `${s.name}: no data`;
    const peak = Math.max(...s.data); const at = labels[s.data.indexOf(peak)];
    return `${s.name} ${span}: ${f(s.data[0])} rising to ${f(s.data[s.data.length - 1])}${peak > s.data[s.data.length - 1] ? `, peak ${f(peak)}${at ? ` at ${at}` : ''}` : ''}`.replace(' rising to', s.data[s.data.length - 1] < s.data[0] ? ' falling to' : ' rising to');
  }).join('; ');
}

export function AreaChart({ series, labels, height = 260, money, className, emptyLabel = 'No data yet', label }: { series: Series[]; labels: string[]; height?: number; money?: boolean; className?: string; emptyLabel?: string; /** Accessible summary; defaults to range, latest and peak per series. */ label?: string }) {
  const [wrap, { w }] = useElementSize<HTMLDivElement>();
  const id = useId().replace(/:/g, '');
  const reduced = useReducedMotionPref();
  const [hover, setHover] = useState<number | null>(null);
  const N = 40;
  const padL = 40, padR = 10, padT = 12, padB = 26;
  const W = Math.max(w, 200);
  const H = height;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const rawMax = Math.max(0, ...series.flatMap((s) => s.data));
  const max = niceMax(rawMax * 1.08);
  const yOf = (v: number) => padT + innerH - (v / max) * innerH;
  const xOf = (i: number, n: number) => padL + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const paths = useMemo(() => series.map((s) => {
    const vals = resample(s.data, N);
    const pts = vals.map((v, i) => [xOf(i, N), yOf(v)] as [number, number]);
    const line = smoothPath(pts);
    return { line, area: `${line} L${xOf(N - 1, N).toFixed(2)},${(padT + innerH).toFixed(2)} L${padL},${(padT + innerH).toFixed(2)} Z` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [series, W, H, max]);
  const n = labels.length;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 64))));
  const empty = rawMax === 0;

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(px * (n - 1)))));
  };

  return (
    <div ref={wrap} className={cn('relative w-full select-none', className)} style={{ height }}>
      {w > 0 && (
        <svg width={W} height={H} className="block overflow-visible" role="img" aria-label={label ?? describeSeries(series, labels, money)}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={i} id={`ag${id}${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.26" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((tv, i) => (
            <g key={i}>
              <motion.g initial={false} animate={{ y: yOf(tv) }} transition={MORPH}><line x1={padL} x2={W - padR} y1={0} y2={0} stroke="rgb(var(--c-sage) / 0.35)" strokeDasharray={i === 0 ? undefined : '3 5'} /></motion.g>
              <text x={padL - 8} y={yOf(tv) + 3.5} textAnchor="end" className="fill-muted font-mono text-[10px]">{short(tv, money)}</text>
            </g>
          ))}
          {labels.map((l, i) => ((i % step === 0 && n - 1 - i >= step * 0.6) || i === n - 1) && (
            <text key={`${l}-${i}`} x={xOf(i, n)} y={H - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} className="fill-muted text-[10px]">{l}</text>
          ))}
          {paths.map((p, i) => (
            <g key={series[i].name}>
              {series[i].fill !== false && <motion.path d={p.area} fill={`url(#ag${id}${i})`} initial={reduced ? false : { opacity: 0, d: p.area }} animate={{ opacity: 1, d: p.area }} transition={{ opacity: { duration: 0.6, delay: 0.3 }, d: MORPH }} />}
              <motion.path d={p.line} fill="none" stroke={series[i].color} strokeWidth={2.2} strokeLinecap="round" strokeDasharray={series[i].dashed ? '5 6' : undefined}
                initial={reduced ? false : ({ pathLength: 0, d: p.line } as never)} animate={{ pathLength: 1, d: p.line } as never} transition={{ pathLength: { ...DRAW, delay: i * 0.12 }, d: MORPH }} />
            </g>
          ))}
          {hover !== null && !empty && (
            <g pointerEvents="none">
              <line x1={xOf(hover, n)} x2={xOf(hover, n)} y1={padT} y2={padT + innerH} stroke="rgb(var(--c-champagne))" strokeWidth="1" strokeDasharray="2 3" />
              {series.map((s) => <circle key={s.name} cx={xOf(hover, n)} cy={yOf(s.data[hover] ?? 0)} r="4.5" fill="rgb(var(--c-surface))" stroke={s.color} strokeWidth="2" />)}
            </g>
          )}
          <rect x={padL} y={padT} width={innerW} height={innerH} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
        </svg>
      )}
      {empty && <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">{emptyLabel}</p>}
      <AnimatePresence>
        {hover !== null && !empty && w > 0 && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
            className="pointer-events-none absolute top-1 z-10 rounded-xl border border-line bg-surface/95 px-3 py-2 text-xs shadow-lift backdrop-blur"
            style={{ left: Math.min(Math.max(xOf(hover, n) - 70, 0), W - 150) }}>
            <p className="mb-1 font-semibold text-ink">{labels[hover]}</p>
            {series.map((s) => (
              <p key={s.name} className="flex items-center gap-2 text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}
                <span className="ml-auto pl-3 font-mono font-semibold text-ink tabular-nums">{money ? fmtMoney(s.data[hover] ?? 0) : Math.round(s.data[hover] ?? 0).toLocaleString()}</span>
              </p>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------- Bars (grouped, animated height)
export function BarChart({ data, height = 220, money, className, colors = ['rgb(var(--c-chart-1))', 'rgb(var(--c-chart-2))'], names = ['Value', 'Compare'], label }:
  { data: { label: string; a: number; b?: number }[]; height?: number; money?: boolean; className?: string; colors?: string[]; names?: string[]; /** Accessible summary; defaults to a value list. */ label?: string }) {
  const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.a, d.b ?? 0])) * 1.05);
  const reduced = useReducedMotionPref();
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className={cn('relative flex w-full items-end gap-[3%] pl-9', className)} style={{ height }} role="img" aria-label={label ?? `${names[0]}: ${data.map((d) => `${d.label} ${money ? fmtMoney(d.a) : d.a.toLocaleString()}`).join(', ')}`}>
      {[0, 0.5, 1].map((f) => (
        <div key={f} className="pointer-events-none absolute inset-x-0 flex items-center" style={{ bottom: `calc(22px + ${f} * (100% - 34px))` }}>
          <span className="w-8 pr-1.5 text-right font-mono text-[10px] text-muted">{short(f * max, money)}</span>
          <span className="h-px flex-1 border-t border-dashed border-sage/35" />
        </div>
      ))}
      {data.map((d, i) => (
        <div key={d.label} className="relative flex h-full min-w-0 flex-1 flex-col justify-end pb-[22px]" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
          <div className="flex h-[calc(100%-12px)] items-end justify-center gap-[2px]">
            {[d.a, d.b].map((v, k) => v === undefined ? null : (
              <motion.span key={k} className="block w-full max-w-[22px] origin-bottom rounded-t-[5px]" style={{ background: colors[k], height: `${(v / max) * 100}%` }}
                initial={reduced ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ ...DRAW, delay: 0.05 * i + k * 0.05 }} />
            ))}
          </div>
          <span className="absolute inset-x-0 bottom-0 truncate text-center text-[10px] text-muted">{d.label}</span>
          {hover === i && (
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] shadow-lift">
              <p className="font-semibold">{d.label}</p>
              <p className="text-muted">{names[0]}: <span className="font-mono text-ink">{money ? fmtMoney(d.a) : d.a.toLocaleString()}</span></p>
              {d.b !== undefined && <p className="text-muted">{names[1]}: <span className="font-mono text-ink">{money ? fmtMoney(d.b) : d.b.toLocaleString()}</span></p>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Donut
export function DonutChart({ data, size = 168, thickness = 18, center, className }: { data: { label: string; value: number; color: string }[]; size?: number; thickness?: number; center?: ReactNode; className?: string }) {
  const reduced = useReducedMotionPref();
  const total = data.reduce((a, b) => a + b.value, 0) || 1;
  const r = (size - thickness) / 2;
  const gap = data.filter((d) => d.value > 0).length > 1 ? 0.012 : 0;
  let acc = 0;
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={data.map((d) => `${d.label} ${Math.round((d.value / total) * 100)}%`).join(', ')}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--c-sage) / 0.16)" strokeWidth={thickness} />
        {data.map((d, i) => {
          const frac = d.value / total;
          const start = acc;
          acc += frac;
          if (frac <= 0) return null;
          return (
            <motion.circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={thickness} strokeLinecap="butt"
              pathLength={1} strokeDasharray="1 1"
              initial={reduced ? false : { strokeDashoffset: 1 }}
              animate={{ strokeDasharray: `${Math.max(0.0001, frac - gap)} ${1 - Math.max(0.0001, frac - gap)}`, strokeDashoffset: -start }}
              transition={{ duration: 0.9, delay: 0.1 + i * 0.1, ease: [0.2, 0, 0, 1] }} />
          );
        })}
      </svg>
      {center && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Progress ring
export function Ring({ value, size = 64, stroke = 6, color = 'rgb(var(--c-champagne))', track = 'rgb(var(--c-sage) / 0.22)', children, className }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode; className?: string }) {
  const reduced = useReducedMotionPref();
  const r = (size - stroke) / 2;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={cn('relative shrink-0', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          initial={reduced ? false : ({ pathLength: 0 } as never)} animate={{ pathLength: v } as never} transition={DRAW} />
      </svg>
      {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Semi-circle gauge (venue occupancy)
export function Gauge({ value, size = 180, label, sub, className }: { value: number; size?: number; label?: ReactNode; sub?: ReactNode; className?: string }) {
  const reduced = useReducedMotionPref();
  const v = Math.max(0, Math.min(1, value));
  const stroke = 14;
  const r = (size - stroke) / 2;
  const h = size / 2 + stroke / 2;
  const d = `M ${stroke / 2} ${size / 2} A ${r} ${r} 0 0 1 ${size - stroke / 2} ${size / 2}`;
  const color = v >= 0.9 ? 'rgb(var(--c-danger))' : v >= 0.75 ? 'rgb(var(--c-champagne))' : 'rgb(var(--c-chart-1))';
  return (
    <div className={cn('relative', className)} style={{ width: size, height: h + 8 }}>
      <svg width={size} height={h} viewBox={`0 0 ${size} ${h}`} aria-hidden>
        <path d={d} fill="none" stroke="rgb(var(--c-sage) / 0.22)" strokeWidth={stroke} strokeLinecap="round" />
        <motion.path d={d} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" initial={reduced ? false : ({ pathLength: 0 } as never)} animate={{ pathLength: v } as never} transition={DRAW} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        {label}
        {sub && <div className="text-xs text-muted">{sub}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Funnel
export function Funnel({ steps, className }: { steps: { label: string; value: number; hint?: string }[]; className?: string }) {
  const reduced = useReducedMotionPref();
  const max = Math.max(1, steps[0]?.value ?? 1);
  const shades = ['rgb(var(--c-chart-1))', 'rgb(var(--c-chart-4))', 'rgb(var(--c-chart-3))', 'rgb(var(--c-chart-2))'];
  return (
    <ol className={cn('space-y-2.5', className)}>
      {steps.map((s, i) => {
        const w = Math.max(0.06, s.value / max);
        const prev = steps[i - 1]?.value;
        return (
          <li key={s.label}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="font-medium text-ink">{s.label}</span>
              <span className="flex items-baseline gap-2">
                {prev ? <span className="text-muted">{Math.round((s.value / prev) * 100)}% conv.</span> : null}
                <span className="font-mono font-semibold tabular-nums">{s.value.toLocaleString()}</span>
              </span>
            </div>
            <div className="h-7 overflow-hidden rounded-lg bg-sage/10">
              <motion.div className="h-full origin-left rounded-lg" style={{ width: `${w * 100}%`, background: shades[i % shades.length] }}
                initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ ...DRAW, delay: i * 0.12 }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- Animated bar meter
export function Meter({ value, tone = 'forest', className, height = 8, label }: { value: number; tone?: 'forest' | 'champagne' | 'sage' | 'danger' | 'auto'; className?: string; height?: number; label?: string }) {
  const reduced = useReducedMotionPref();
  const v = Math.max(0, Math.min(1, value));
  const t = tone === 'auto' ? (value > 1 ? 'danger' : value >= 0.85 ? 'champagne' : 'forest') : tone;
  const bg = { forest: 'bg-forest dark:bg-sage', champagne: 'bg-champagne', sage: 'bg-sage', danger: 'bg-danger' }[t];
  return (
    <div className={cn('w-full overflow-hidden rounded-full bg-sage/15', className)} style={{ height }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
      <motion.div className={cn('h-full origin-left rounded-full', bg)} initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: v }} transition={DRAW} style={{ width: '100%' }} />
    </div>
  );
}
