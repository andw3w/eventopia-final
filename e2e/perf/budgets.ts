import { existsSync, readFileSync } from 'node:fs';

/**
 * Performance budgets and regression rules.
 *
 *  • Core Web Vitals use Google's "good" thresholds. In the lab they are checked on every page, cold cache, on both
 *    profiles (the mobile profile is a mid-range phone on Slow 4G, deliberately pessimistic).
 *  • Everything else is compared with the recorded baseline (e2e/perf/baseline.json). A metric only fails when it is
 *    worse than baseline × (1 + rel) + abs, so normal run-to-run noise never fails a build, while a real regression
 *    (a new 100 KB dependency, a render-blocking request, a layout shift) does. Byte and request counts are
 *    deterministic, so their tolerances are tight; timings are noisy, so theirs are wide.
 */
export const CWV = { lcp: 2500, cls: 0.1, inp: 200 } as const;

export interface Tol { rel: number; abs: number }
export const TOLERANCE: Record<string, Tol> = {
  lcp: { rel: 0.25, abs: 300 },
  fcp: { rel: 0.25, abs: 300 },
  ttfb: { rel: 0.5, abs: 150 },
  tbt: { rel: 0.5, abs: 150 },
  cls: { rel: 0, abs: 0.02 },
  scriptMs: { rel: 0.4, abs: 150 },
  transferKB: { rel: 0.05, abs: 15 },
  requests: { rel: 0, abs: 3 },
  inp: { rel: 0.5, abs: 60 },
  p95Frame: { rel: 0.6, abs: 25 },
  cpuPct: { rel: 0.5, abs: 10 },
};

export const BASELINE_FILE = 'e2e/perf/baseline.json';
export type Baseline = { recordedAt: string; machine: string; results: Record<string, Record<string, number>> };

let cached: Baseline | null | undefined;
export function baseline(): Baseline | null {
  if (cached !== undefined) return cached;
  cached = existsSync(BASELINE_FILE) ? (JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) as Baseline) : null;
  return cached;
}

export interface Regression { key: string; metric: string; base: number; now: number; limit: number }
/** Metrics of `now` that are worse than the baseline beyond tolerance (bigger is worse for every metric used). */
export function regressions(key: string, now: Record<string, number>): Regression[] {
  const base = baseline()?.results[key];
  if (!base) return [];
  const out: Regression[] = [];
  for (const [metric, tol] of Object.entries(TOLERANCE)) {
    if (!(metric in now) || !(metric in base)) continue;
    const limit = base[metric] * (1 + tol.rel) + tol.abs;
    if (now[metric] > limit) out.push({ key, metric, base: base[metric], now: now[metric], limit: Math.round(limit * 1000) / 1000 });
  }
  return out;
}
