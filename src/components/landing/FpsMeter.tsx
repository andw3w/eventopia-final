import { useEffect, useRef } from 'react';

/**
 * Debug aid: add `?fps` to the URL to show the display's real, measured frame rate
 * (e.g. 144 fps on a 144 Hz monitor). Updates the DOM directly — no React re-renders.
 */
export function FpsMeter() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0, frames = 0, last = performance.now(), worst = 0, prev = last;
    const tick = (t: number) => {
      frames++; worst = Math.max(worst, t - prev); prev = t;
      if (t - last >= 500) {
        const fps = Math.round((frames * 1000) / (t - last));
        if (el.current) el.current.textContent = `${fps} fps · worst frame ${worst.toFixed(1)} ms`;
        frames = 0; last = t; worst = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={el} aria-hidden className="tabular fixed bottom-3 left-3 z-[100] rounded-full border border-line bg-surface/95 px-3 py-1.5 text-xs font-semibold text-ink shadow-soft">
      measuring…
    </div>
  );
}
