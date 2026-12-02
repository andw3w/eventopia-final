import { useEffect, useRef } from 'react';
import { animate } from 'framer-motion';
import { useReducedMotionPref } from '@/animations/MotionProvider';

/** Splits "₱1.4M", "81%", "1,234" into prefix / number / suffix. Returns null for things like "1/1" or "—". */
function parse(v: string | number) {
  if (typeof v === 'number') return Number.isFinite(v) ? { pre: '', n: v, suf: '', dec: Number.isInteger(v) ? 0 : 1, commas: Math.abs(v) >= 1000 } : null;
  const m = /^([^\d-]*)(-?[\d,]*\.?\d+)([^\d]*)$/.exec(v.trim());
  if (!m) return null;
  const raw = m[2];
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  return { pre: m[1], n, suf: m[3], dec: raw.includes('.') ? raw.split('.')[1].length : 0, commas: raw.includes(',') };
}

const fmt = (x: number, dec: number, commas: boolean) =>
  commas ? x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : x.toFixed(dec);

/**
 * Animated numeric value. Updates the DOM directly (no React re-render per frame).
 * Screen readers get the real value immediately; the counting digits are aria-hidden.
 * First mount counts from 0; later changes count from the previous value.
 */
export function CountUp({ value, duration = 0.7, className }: { value: string | number; duration?: number; className?: string }) {
  const p = parse(value);
  const ref = useRef<HTMLSpanElement>(null);
  /** The number currently on screen — animations always continue from here (robust to StrictMode re-runs). */
  const shown = useRef(0);
  const reduced = useReducedMotionPref();

  useEffect(() => {
    if (!p || !ref.current) return;
    const el = ref.current;
    const from = shown.current;
    if (reduced || from === p.n) { shown.current = p.n; el.textContent = p.pre + fmt(p.n, p.dec, p.commas) + p.suf; return; }
    const ctl = animate(from, p.n, {
      duration,
      ease: [0, 0, 0.2, 1],
      onUpdate: (x) => { shown.current = x; el.textContent = p.pre + fmt(x, p.dec, p.commas) + p.suf; },
    });
    return () => ctl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.n, p?.pre, p?.suf, reduced]);

  if (!p) return <span className={className}>{value}</span>;
  const final = p.pre + fmt(p.n, p.dec, p.commas) + p.suf;
  return (
    <span className={className}>
      <span className="sr-only">{final}</span>
      {/* Reserve the final width so the counting digits never shift layout */}
      <span aria-hidden className="relative inline-block">
        <span className="invisible">{final}</span>
        <span ref={ref} className="absolute inset-0 whitespace-nowrap">{reduced ? final : p.pre + fmt(shown.current, p.dec, p.commas) + p.suf}</span>
      </span>
    </span>
  );
}
