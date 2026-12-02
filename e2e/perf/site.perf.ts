import { test, expect, type Browser } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { LAB_DETAIL, LAB_STORAGE } from '../lab/data';
import { CWV, regressions } from './budgets';
import {
  NET_3G, PROFILES, auditCaching, heapAfterGC, measureIdle, measureInteractions, measureLoad, measureScroll, median, newLabPage, throttle,
  type LoadResult, type Profile,
} from './metrics';

/**
 * Lab performance run (see docs/PERFORMANCE.md). For every page, on a desktop and a mid-range phone profile:
 *  • cold cache (a first-time visitor), PERF_RUNS times (median), then warm cache (the same visitor coming back);
 *  • Core Web Vitals budgets, console errors, failed requests, caching / compression headers;
 *  • comparison with the baseline (e2e/perf/baseline.json).
 * Plus: interaction latency (INP stand-in), scroll smoothness, idle CPU, memory over repeated navigation,
 * unused JS / CSS, and the landing page on Regular 3G (informational).
 * Each test writes its numbers to e2e/.output/perf/raw; report.ts turns them into report.html / report.md.
 */
const RUNS = Number(process.env.PERF_RUNS ?? 3);
const RAW = 'e2e/.output/perf/raw';
mkdirSync(RAW, { recursive: true });
const save = (name: string, data: unknown) => writeFileSync(`${RAW}/${name}.json`, JSON.stringify(data, null, 1));

const PAGES = [
  { id: 'landing', path: '/' },
  { id: 'events', path: '/events' },
  { id: 'event-detail', path: LAB_DETAIL },
  { id: 'login', path: '/login' },
  { id: 'guest-access', path: '/guest/access' },
  { id: 'privacy', path: '/privacy' },
  { id: 'organizer', path: '/organizer', auth: true },
] as const;

const NUMERIC = ['ttfb', 'fcp', 'lcp', 'cls', 'tbt', 'scriptMs', 'layoutMs', 'styleMs', 'taskMs', 'heapMB', 'domNodes', 'requests', 'transferKB', 'cachedRequests', 'revalidated', 'longTasks', 'load'] as const;
/** The run with the median LCP, with every numeric field replaced by the median over all runs. */
function summarize(runs: LoadResult[]) {
  const pick = [...runs].sort((a, b) => a.lcp - b.lcp)[runs.length >> 1];
  const out: Record<string, unknown> = { ...pick };
  for (const k of NUMERIC) out[k] = median(runs.map((r) => r[k] as number));
  delete out.reqs;
  return out as Omit<LoadResult, 'reqs'>;
}
const pickMetrics = (r: Record<string, any>) => Object.fromEntries(['ttfb', 'fcp', 'lcp', 'cls', 'tbt', 'scriptMs', 'transferKB', 'requests'].map((k) => [k, r[k]]));

async function loadRuns(browser: Browser, baseURL: string, profile: Profile, path: string, auth: boolean) {
  const cold: LoadResult[] = []; let warm: LoadResult | null = null; let cache: ReturnType<typeof auditCaching> = [];
  for (let i = 0; i < RUNS; i++) {
    const s = await newLabPage(browser, profile, auth ? { storageState: LAB_STORAGE } : {});
    cold.push(await measureLoad(s.page, s.cdp, baseURL + path, s.errors));
    if (i === 0) {
      // The returning visitor: same browser cache, a normal navigation (not a reload).
      await s.page.goto('about:blank');
      warm = await measureLoad(s.page, s.cdp, baseURL + path, s.errors);
      cache = auditCaching([...cold[0].reqs, ...warm.reqs]);
    }
    await s.context.close();
  }
  return { cold, warm: warm!, cache };
}

for (const profile of Object.values(PROFILES)) {
  test.describe(`${profile.name}`, () => {
    for (const p of PAGES) {
      test(`load · ${p.id}`, async ({ browser, baseURL }) => {
        const { cold, warm, cache } = await loadRuns(browser, baseURL!, profile, p.path, 'auth' in p);
        const c = summarize(cold); const w = summarize([warm]);
        const key = `${profile.name}/${p.id}`;
        const regs = [...regressions(`${key}/cold`, pickMetrics(c)), ...regressions(`${key}/warm`, pickMetrics(w))];
        save(`load-${profile.name}-${p.id}`, { kind: 'load', key, page: p.id, path: p.path, profile: profile.name, runs: RUNS, cold: c, warm: w,
          coldLcpRuns: cold.map((r) => r.lcp), cache, regressions: regs, warmReqs: warm.reqs.map((r) => ({ path: r.path, cached: r.cached, kb: Math.round(r.bytes / 102.4) / 10 })) });

        expect.soft([...c.consoleErrors, ...w.consoleErrors], 'console errors').toEqual([]);
        expect.soft([...c.failed, ...w.failed], 'failed requests').toEqual([]);
        expect.soft(cache, 'caching / compression problems').toEqual([]);
        expect.soft(c.lcp, `LCP ${c.lcp} ms (budget ${CWV.lcp})`).toBeLessThanOrEqual(CWV.lcp);
        expect.soft(c.cls, `CLS ${c.cls} (budget ${CWV.cls})`).toBeLessThanOrEqual(CWV.cls);
        expect.soft(w.cls, `warm CLS ${w.cls}`).toBeLessThanOrEqual(CWV.cls);
        expect.soft(regs, 'regressions against the baseline').toEqual([]);
      });
    }

    test('interactions (INP)', async ({ browser, baseURL }) => {
      const results = [];
      const flows: { id: string; path: string; auth?: boolean; steps: (pg: import('@playwright/test').Page) => Promise<void> }[] = [
        { id: 'landing', path: '/', steps: async (pg) => {
          const toggle = pg.locator('header button[aria-label^="Switch to"]:visible').first();
          await toggle.click(); await pg.waitForTimeout(400); await toggle.click(); await pg.waitForTimeout(400);
          if (profile.name === 'mobile') { await pg.getByRole('button', { name: 'Open menu' }).click(); await pg.waitForTimeout(500); await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); }
        } },
        { id: 'events', path: '/events', steps: async (pg) => {
          const search = pg.getByRole('searchbox').or(pg.locator('input[type=search]')).filter({ visible: true }).first();
          await search.click(); await search.pressSequentially('summit', { delay: 80 }); await pg.waitForTimeout(300); await search.fill('');
        } },
        { id: 'login', path: '/login', steps: async (pg) => {
          await pg.getByPlaceholder('you@company.com').pressSequentially('someone@example.com', { delay: 40 });
          await pg.getByPlaceholder('Enter your password').pressSequentially('not-a-password', { delay: 40 });
        } },
        { id: 'organizer', path: '/organizer', auth: true, steps: async (pg) => {
          const toggle = pg.locator('header button:has(svg.lucide-sun), header button:has(svg.lucide-moon)').filter({ visible: true }).first();
          if (await toggle.count()) { await toggle.click(); await pg.waitForTimeout(400); await toggle.click(); await pg.waitForTimeout(400); }
          await pg.keyboard.press('Control+k'); await pg.waitForTimeout(500); await pg.keyboard.type('vis', { delay: 60 }); await pg.waitForTimeout(300); await pg.keyboard.press('Escape');
        } },
      ];
      for (const f of flows) {
        const s = await newLabPage(browser, profile, f.auth ? { storageState: LAB_STORAGE } : {});
        await s.page.goto(baseURL + f.path, { waitUntil: 'load' });
        await s.page.waitForTimeout(2500);
        const r = await measureInteractions(s.page, f.id, f.steps);
        results.push({ ...r, errors: s.errors });
        await s.context.close();
        expect.soft(s.errors, `${f.id}: console errors`).toEqual([]);
        expect.soft(r.inp, `${f.id}: slowest interaction ${r.inp} ms (budget ${CWV.inp})`).toBeLessThanOrEqual(CWV.inp);
        expect.soft(regressions(`${profile.name}/inp-${f.id}`, { inp: r.inp }), `${f.id}: INP regression`).toEqual([]);
      }
      save(`inp-${profile.name}`, { kind: 'inp', profile: profile.name, results });
    });

    test('scrolling + idle CPU', async ({ browser, baseURL }) => {
      const s = await newLabPage(browser, profile);
      await s.page.goto(baseURL + '/', { waitUntil: 'load' });
      await s.page.waitForTimeout(3000);
      const idleTop = await measureIdle(s.page, s.cdp);
      const scroll = await measureScroll(s.page, s.cdp, profile, 20000);
      await s.page.waitForTimeout(1500);
      const idleBottom = await measureIdle(s.page, s.cdp);
      await s.context.close();
      save(`scroll-${profile.name}`, { kind: 'scroll', profile: profile.name, scroll, idleTop, idleBottom });
      expect.soft(s.errors, 'console errors').toEqual([]);
      expect.soft(scroll.scrolled, 'the gesture reached the footer').toBeGreaterThan(3000);
      expect.soft(regressions(`${profile.name}/scroll`, { p95Frame: scroll.p95Frame, tbt: scroll.tbt }), 'scroll regression').toEqual([]);
      expect.soft(regressions(`${profile.name}/idle-bottom`, { cpuPct: idleBottom.cpuPct }), 'idle CPU regression').toEqual([]);
    });
  });
}

test('desktop · memory over repeated navigation', async ({ browser, baseURL }) => {
  const s = await newLabPage(browser, PROFILES.desktop);
  await s.page.goto(baseURL + '/', { waitUntil: 'load' });
  await s.page.waitForTimeout(2000);
  const heaps: number[] = [await heapAfterGC(s.cdp)];
  for (let i = 0; i < 4; i++) {
    // In-app navigation (no reload): landing → events → event page → back to the landing.
    await s.page.evaluate(() => { history.pushState({}, '', '/events'); dispatchEvent(new PopStateEvent('popstate')); });
    await s.page.waitForURL('**/events'); await s.page.waitForTimeout(800);
    await s.page.locator('a[href^="/events/"]').first().click(); await s.page.waitForTimeout(800);
    await s.page.evaluate(() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); });
    await s.page.waitForTimeout(1500);
    heaps.push(await heapAfterGC(s.cdp));
  }
  await s.context.close();
  const growth = Math.round(((heaps[heaps.length - 1] - heaps[1]) / (heaps.length - 2)) * 100) / 100;
  save('memory-desktop', { kind: 'memory', heaps, growthPerCycleMB: growth });
  expect.soft(s.errors, 'console errors').toEqual([]);
  // A leak shows as steady growth on every cycle; one-off caches settle after the first cycle.
  expect.soft(growth, `heap grows ${growth} MB per navigation cycle`).toBeLessThan(1.5);
});

test('desktop · unused JavaScript and CSS on the landing page', async ({ browser, baseURL }) => {
  const s = await newLabPage(browser, PROFILES.desktop);
  await s.page.coverage.startJSCoverage({ resetOnNavigation: false });
  await s.page.coverage.startCSSCoverage({ resetOnNavigation: false });
  await s.page.goto(baseURL + '/', { waitUntil: 'load' });
  await s.page.waitForTimeout(2500);
  const js = await s.page.coverage.stopJSCoverage();
  const css = await s.page.coverage.stopCSSCoverage();
  await s.context.close();
  const files = [
    ...js.filter((e) => e.url.includes('/assets/')).map((e) => {
      const total = e.source?.length ?? 0;
      // V8 block coverage: the first range covers the whole script; nested ranges with count 0 are unused.
      const unused = e.functions.flatMap((f) => f.ranges).filter((r) => r.count === 0).reduce((a, r) => a + (r.endOffset - r.startOffset), 0);
      return { file: new URL(e.url).pathname, kind: 'js', kb: Math.round(total / 102.4) / 10, unusedPct: total ? Math.min(100, Math.round((unused / total) * 100)) : 0 };
    }),
    ...css.filter((e) => e.url.includes('/assets/')).map((e) => {
      const total = e.text?.length ?? 0; const used = e.ranges.reduce((a, r) => a + (r.end - r.start), 0);
      return { file: new URL(e.url).pathname, kind: 'css', kb: Math.round(total / 102.4) / 10, unusedPct: total ? Math.round(((total - used) / total) * 100) : 0 };
    }),
  ].sort((a, b) => b.kb - a.kb);
  save('coverage-desktop', { kind: 'coverage', files });
});

test('mobile · landing page on Regular 3G (informational)', async ({ browser, baseURL }) => {
  const s = await newLabPage(browser, PROFILES.mobile);
  await throttle(s.cdp, PROFILES.mobile, NET_3G);
  const r = await measureLoad(s.page, s.cdp, baseURL + '/', s.errors);
  await s.context.close();
  const { reqs: _r, ...rest } = r;
  save('load-3g-landing', { kind: 'slow', key: 'mobile-3g/landing', cold: rest });
});

test('landing page with the brand intro (as real visitors see it)', async ({ browser, baseURL }) => {
  const out: Record<string, unknown> = {};
  for (const profile of Object.values(PROFILES)) {
    const s = await newLabPage(browser, profile);
    const r = await measureLoad(s.page, s.cdp, baseURL + '/?intro', s.errors);
    await s.page.waitForFunction(() => (window as any).__perf.bootGone != null, null, { timeout: 30_000 });
    const introDone = await s.page.evaluate(() => (window as any).__perf.bootGone as number);
    await s.context.close();
    out[profile.name] = { lcp: r.lcp, fcp: r.fcp, tbt: r.tbt, cls: r.cls, introDone };
    expect.soft(s.errors, `${profile.name}: console errors`).toEqual([]);
  }
  save('intro', { kind: 'intro', results: out });
});
