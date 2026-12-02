import type { Browser, BrowserContext, BrowserContextOptions, CDPSession, Page } from '@playwright/test';
import { devices } from '@playwright/test';

/**
 * Lab performance measurement with Playwright + the Chrome DevTools Protocol (no extra dependencies).
 * Everything here is *laboratory* data: one machine, simulated network and CPU. Real-visitor numbers come from the
 * field monitor (src/lib/vitals.ts); see docs/PERFORMANCE.md for how the two differ.
 */

// ------------------------------------------------------------------------------------------- device profiles
export interface Profile {
  name: 'desktop' | 'mobile';
  context: BrowserContextOptions;
  /** CPU slowdown (Chrome DevTools "4× slowdown" = a mid-range phone). */
  cpu: number;
  /** Network: round-trip latency (ms) and throughput (bytes/s). Values match Lighthouse's DevTools throttling. */
  net: { latency: number; down: number; up: number };
}

export const PROFILES: Record<Profile['name'], Profile> = {
  // Lighthouse desktop: 10 Mbps, 40 ms, no CPU slowdown.
  desktop: { name: 'desktop', cpu: 1, net: { latency: 40, down: (10240 * 1024) / 8, up: (10240 * 1024) / 8 },
    context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  // Lighthouse mobile ("Slow 4G" + mid-range phone): 1.6 Mbps (×0.9), 150 ms RTT (×3.75 at request level), 4× CPU.
  mobile: { name: 'mobile', cpu: 4, net: { latency: 562.5, down: (1474.56 * 1024) / 8, up: (675 * 1024) / 8 },
    context: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
};
/** Extra informational network for the landing page: Regular 3G (does not have a budget). */
export const NET_3G = { latency: 300 * 3.75, down: (750 * 1024) / 8 * 0.9, up: (250 * 1024) / 8 * 0.9 };

// ------------------------------------------------------------------------------------------- in-page observers
/** Installed before any page script runs: Core Web Vitals, long tasks, long animation frames, frame times. */
export const OBSERVERS = `(() => {
  if (window.__perf) return;
  const P = window.__perf = { lcp: 0, lcpEl: '', lcpSize: 0, cls: 0, shifts: [], longTasks: [], loaf: [], events: [], frames: [] };
  const describe = (n) => { if (!n || !n.tagName) return ''; let s = n.tagName.toLowerCase(); if (n.id) s += '#' + n.id;
    const c = typeof n.className === 'string' ? n.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2).join('.') : ''; return c ? s + '.' + c : s; };
  const watch = (type, fn, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch (e) {} };
  watch('largest-contentful-paint', (e) => { P.lcp = e.startTime; P.lcpSize = e.size; P.lcpEl = describe(e.element) || e.url || ''; });
  let s = 0, s0 = 0, s1 = 0;
  watch('layout-shift', (e) => { if (e.hadRecentInput) return;
    if (s && e.startTime - s1 < 1000 && e.startTime - s0 < 5000) s += e.value; else { s = e.value; s0 = e.startTime; }
    s1 = e.startTime; P.cls = Math.max(P.cls, s);
    P.shifts.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), src: (e.sources || []).map((x) => describe(x.node)).filter(Boolean).slice(0, 3) }); });
  watch('longtask', (e) => P.longTasks.push({ t: e.startTime, d: e.duration }));
  watch('long-animation-frame', (e) => P.loaf.push({ t: e.startTime, d: e.duration, block: e.blockingDuration || 0,
    scripts: (e.scripts || []).map((x) => ({ d: Math.round(x.duration), src: (x.sourceURL || '').split('/').pop() + (x.sourceFunctionName ? ' ' + x.sourceFunctionName : ''), inv: x.invoker || '' })) }));
  watch('event', (e) => { if (e.interactionId) P.events.push({ id: e.interactionId, name: e.name, d: e.duration, delay: e.processingStart - e.startTime, proc: e.processingEnd - e.processingStart, t: e.startTime }); }, { durationThreshold: 16 });
  // When the brand intro (#boot) leaves the page.
  document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('boot'); if (!b) { P.bootGone = 0; return; }
    const mo = new MutationObserver(() => { if (!document.getElementById('boot')) { P.bootGone = Math.round(performance.now()); mo.disconnect(); } });
    mo.observe(b.parentNode, { childList: true }); });
  P.recordFrames = (on) => { P.frames = []; P.framing = on; if (!on) return; const tick = (t) => { if (!P.framing) return; P.frames.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
})();`;

// ------------------------------------------------------------------------------------------- types
export interface Req {
  url: string; path: string; type: string; status: number; mime: string; bytes: number; size: number;
  cached: 'memory' | 'disk' | 'revalidated' | 'network'; failed?: string; ms: number;
  cacheControl: string; encoding: string; etag: boolean; lastModified: boolean; priority?: string; blocking?: string;
}
export interface LoadResult {
  url: string; ttfb: number; fcp: number; lcp: number; lcpEl: string; cls: number; tbt: number; longTasks: number;
  domContentLoaded: number; load: number; scriptMs: number; layoutMs: number; styleMs: number; taskMs: number; heapMB: number; domNodes: number;
  requests: number; transferKB: number; byType: Record<string, { n: number; kb: number }>; cachedRequests: number; revalidated: number;
  renderBlocking: string[]; fonts: { family: string; style: string; weight: string }[]; images: { n: number; lazy: number; offscreenEager: string[] };
  shifts: { t: number; v: number; src: string[] }[]; slowest: { path: string; ms: number; kb: number }[]; topScripts: { src: string; ms: number }[];
  consoleErrors: string[]; failed: string[]; reqs: Req[];
}

const round = (n: number, d = 0) => { const f = 10 ** d; return Math.round(n * f) / f; };

// ------------------------------------------------------------------------------------------- session helpers
export async function newLabPage(browser: Browser, profile: Profile, extra: BrowserContextOptions = {}) {
  const context = await browser.newContext({ ...profile.context, locale: 'en-PH', timezoneId: 'Asia/Manila', serviceWorkers: 'block', ...extra });
  await context.addInitScript(OBSERVERS);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
  await throttle(cdp, profile);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { context, page, cdp, errors };
}

export async function throttle(cdp: CDPSession, profile: Profile, net = profile.net) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: net.latency, downloadThroughput: net.down, uploadThroughput: net.up });
}

/** Records every request of the next navigation(s) through the DevTools protocol. */
function recordNetwork(cdp: CDPSession, origin: string) {
  const map = new Map<string, Req & { start: number }>();
  const on = <T>(ev: string, fn: (p: T) => void) => { cdp.on(ev as never, fn as never); return () => cdp.off(ev as never, fn as never); };
  const offs = [
    on<any>('Network.requestWillBeSent', (p) => {
      if (p.request.url.startsWith('data:')) return;
      const u = new URL(p.request.url);
      map.set(p.requestId, { url: p.request.url, path: u.origin === origin ? u.pathname + u.search : p.request.url, type: p.type ?? 'Other', status: 0, mime: '', bytes: 0, size: 0,
        cached: 'network', ms: 0, cacheControl: '', encoding: '', etag: false, lastModified: false, priority: p.request.initialPriority, start: p.timestamp });
    }),
    on<any>('Network.requestServedFromCache', (p) => { const r = map.get(p.requestId); if (r) r.cached = 'memory'; }),
    on<any>('Network.responseReceived', (p) => {
      const r = map.get(p.requestId); if (!r) return;
      const h: Record<string, string> = {}; for (const [k, v] of Object.entries(p.response.headers ?? {})) h[k.toLowerCase()] = String(v);
      r.status = p.response.status; r.mime = p.response.mimeType; r.type = p.type ?? r.type;
      if (p.response.fromDiskCache) r.cached = 'disk'; else if (p.response.status === 304) r.cached = 'revalidated';
      r.cacheControl = h['cache-control'] ?? ''; r.encoding = h['content-encoding'] ?? ''; r.etag = !!h.etag; r.lastModified = !!h['last-modified'];
      r.size = Number(h['content-length'] ?? 0);
    }),
    on<any>('Network.loadingFinished', (p) => { const r = map.get(p.requestId); if (!r) return; r.bytes = p.encodedDataLength; r.ms = round((p.timestamp - r.start) * 1000); }),
    on<any>('Network.loadingFailed', (p) => { const r = map.get(p.requestId); if (!r) return; r.failed = p.canceled ? 'canceled' : p.errorText; }),
  ];
  let inflight = 0; let last = Date.now();
  const offs2 = [
    on<any>('Network.requestWillBeSent', () => { inflight++; last = Date.now(); }),
    on<any>('Network.loadingFinished', () => { inflight = Math.max(0, inflight - 1); last = Date.now(); }),
    on<any>('Network.loadingFailed', () => { inflight = Math.max(0, inflight - 1); last = Date.now(); }),
  ];
  return {
    /** Resolves once no request has been in flight for `quietMs` (or after `maxMs`). */
    async quiet(quietMs = 1000, maxMs = 30_000) {
      const t0 = Date.now();
      while (Date.now() - t0 < maxMs) { if (inflight === 0 && Date.now() - last >= quietMs) return; await new Promise((r) => setTimeout(r, 100)); }
    },
    stop(): Req[] { [...offs, ...offs2].forEach((f) => f()); return [...map.values()].map(({ start: _s, ...r }) => r); },
  };
}

async function cdpMetrics(cdp: CDPSession) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m: { name: string; value: number }) => [m.name, m.value])) as Record<string, number>;
}

// ------------------------------------------------------------------------------------------- page load
/**
 * Loads `url` (absolute) and measures it. The page is considered loaded when the network has been quiet for a second
 * (lazy chunks, fonts and API calls included); a further second lets late layout shifts / long tasks land.
 */
export async function measureLoad(page: Page, cdp: CDPSession, url: string, errors: string[]): Promise<LoadResult> {
  const net = recordNetwork(cdp, new URL(url).origin);
  const before = await cdpMetrics(cdp);
  const errStart = errors.length;
  await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
  await net.quiet(1000, 30_000);
  await page.waitForTimeout(1000);
  const after = await cdpMetrics(cdp);
  const reqs = net.stop();
  const d = (k: string) => { const v = (after[k] ?? 0) - (before[k] ?? 0); return v >= 0 ? v : (after[k] ?? 0); };

  const inPage = await page.evaluate(() => {
    const P = (window as any).__perf;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    const res = (performance.getEntriesByType('resource') as (PerformanceResourceTiming & { renderBlockingStatus?: string })[]);
    const blocking = res.filter((r) => r.renderBlockingStatus === 'blocking').map((r) => new URL(r.name).pathname);
    const fonts = [...(document as any).fonts].filter((f: FontFace) => f.status === 'loaded').map((f: FontFace) => ({ family: f.family.replace(/"/g, ''), style: f.style, weight: f.weight }));
    const imgs = [...document.images];
    const vh = innerHeight;
    const offscreenEager = imgs.filter((i) => i.loading !== 'lazy' && i.getBoundingClientRect().top > vh * 1.5 && i.offsetParent !== null).map((i) => (i.currentSrc || i.src).slice(0, 80));
    const tbtFrom = fcp;
    const tbt = P.longTasks.filter((t: any) => t.t >= tbtFrom).reduce((a: number, t: any) => a + Math.max(0, t.d - 50), 0);
    const scripts: Record<string, number> = {};
    for (const f of P.loaf) for (const s of f.scripts) scripts[s.src || '(inline)'] = (scripts[s.src || '(inline)'] ?? 0) + s.d;
    return {
      ttfb: nav ? nav.responseStart - nav.startTime : 0, fcp, lcp: P.lcp, lcpEl: P.lcpEl, cls: P.cls, shifts: P.shifts, tbt, longTasks: P.longTasks.length,
      dcl: nav?.domContentLoadedEventEnd ?? 0, load: nav?.loadEventEnd ?? 0, blocking, fonts,
      images: { n: imgs.length, lazy: imgs.filter((i) => i.loading === 'lazy').length, offscreenEager },
      domNodes: document.getElementsByTagName('*').length,
      topScripts: Object.entries(scripts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([src, ms]) => ({ src, ms: Math.round(ms) })),
    };
  });

  const byType: LoadResult['byType'] = {};
  for (const r of reqs) { const t = r.type.toLowerCase(); byType[t] ??= { n: 0, kb: 0 }; byType[t].n++; byType[t].kb += r.bytes / 1024; }
  for (const t of Object.values(byType)) t.kb = round(t.kb, 1);
  const done = reqs.filter((r) => !r.failed);
  return {
    url, ttfb: round(inPage.ttfb), fcp: round(inPage.fcp), lcp: round(inPage.lcp), lcpEl: inPage.lcpEl, cls: round(inPage.cls, 4), tbt: round(inPage.tbt), longTasks: inPage.longTasks,
    domContentLoaded: round(inPage.dcl), load: round(inPage.load),
    scriptMs: round(d('ScriptDuration') * 1000), layoutMs: round(d('LayoutDuration') * 1000), styleMs: round(d('RecalcStyleDuration') * 1000), taskMs: round(d('TaskDuration') * 1000),
    heapMB: round((after.JSHeapUsedSize ?? 0) / 1048576, 1), domNodes: inPage.domNodes,
    requests: reqs.length, transferKB: round(done.reduce((a, r) => a + r.bytes, 0) / 1024, 1), byType,
    cachedRequests: done.filter((r) => r.cached === 'memory' || r.cached === 'disk').length, revalidated: done.filter((r) => r.cached === 'revalidated').length,
    renderBlocking: inPage.blocking, fonts: inPage.fonts, images: inPage.images, shifts: inPage.shifts,
    slowest: [...done].sort((a, b) => b.ms - a.ms).slice(0, 5).map((r) => ({ path: r.path, ms: r.ms, kb: round(r.bytes / 1024, 1) })),
    topScripts: inPage.topScripts,
    consoleErrors: errors.slice(errStart),
    failed: reqs.filter((r) => (r.failed && r.failed !== 'canceled') || r.status >= 400).map((r) => `${r.status || r.failed} ${r.path}`),
    reqs,
  };
}

// ------------------------------------------------------------------------------------------- caching audit
export interface CacheFinding { path: string; problem: string }
/** Checks the delivery headers of every same-origin response against the caching policy (docs/PERFORMANCE.md). */
export function auditCaching(reqs: Req[]): CacheFinding[] {
  const out: CacheFinding[] = [];
  for (const r of reqs) {
    // status 0: the response arrived on another target (a Web Worker's own script), so its headers aren't visible here.
    if (r.failed || !r.path.startsWith('/') || r.cached === 'memory' || r.status === 0) continue;
    const cc = r.cacheControl.toLowerCase();
    const text = /javascript|css|html|json|svg|xml|text/.test(r.mime);
    if (r.path.startsWith('/assets/')) {
      if (!/max-age=31536000/.test(cc) || !cc.includes('immutable')) out.push({ path: r.path, problem: `hashed asset without a 1-year immutable cache (${cc || 'no Cache-Control'})` });
    } else if (r.type === 'Document') {
      if (!/no-cache|max-age=0/.test(cc)) out.push({ path: r.path, problem: `HTML must revalidate (has ${cc || 'no Cache-Control'})` });
      if (!r.etag && !r.lastModified) out.push({ path: r.path, problem: 'HTML has no ETag / Last-Modified, so returning visitors re-download it in full' });
    } else if (r.path.startsWith('/api/')) {
      if (!cc) out.push({ path: r.path, problem: 'API response without Cache-Control' });
    }
    if (text && r.status === 200 && r.cached === 'network' && r.bytes > 1500 && !r.encoding) out.push({ path: r.path, problem: `${Math.round(r.bytes / 1024)} KB of text sent uncompressed` });
  }
  return out;
}

// ------------------------------------------------------------------------------------------- interactions
export interface InteractionResult { name: string; inp: number; worst: { name: string; d: number; delay: number; proc: number }[]; count: number }
/** Runs `steps` (real clicks / typing) and reports the slowest interaction: the lab stand-in for INP. */
export async function measureInteractions(page: Page, name: string, steps: (page: Page) => Promise<void>): Promise<InteractionResult> {
  await page.evaluate(() => { (window as any).__perf.events = []; });
  await steps(page);
  await page.waitForTimeout(600);
  const ev: { id: number; name: string; d: number; delay: number; proc: number }[] = await page.evaluate(() => (window as any).__perf.events);
  const byId = new Map<number, typeof ev[number]>();
  for (const e of ev) { const p = byId.get(e.id); if (!p || e.d > p.d) byId.set(e.id, e); }
  const list = [...byId.values()].sort((a, b) => b.d - a.d);
  return { name, inp: round(list[0]?.d ?? 0), count: byId.size, worst: list.slice(0, 3).map((e) => ({ name: e.name, d: round(e.d), delay: round(e.delay), proc: round(e.proc) })) };
}

// ------------------------------------------------------------------------------------------- scrolling
export interface ScrollResult { fps: number; p95Frame: number; jankPct: number; worstFrame: number; tbt: number; longFrames: number; topScripts: { src: string; ms: number }[]; scrolled: number }
/** A real scroll gesture down the page (wheel on desktop, touch on phones) while recording every frame. */
export async function measureScroll(page: Page, cdp: CDPSession, profile: Profile, distance = 5000): Promise<ScrollResult> {
  await page.evaluate(() => { const P = (window as any).__perf; P.longTasks = []; P.loaf = []; P.recordFrames(true); });
  const t0 = await page.evaluate(() => performance.now());
  const vp = profile.context.viewport!;
  await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), yDistance: -distance, speed: 1400,
    gestureSourceType: profile.name === 'mobile' ? 'touch' : 'mouse', repeatCount: 0 });
  await page.waitForTimeout(800);
  return page.evaluate((t0) => {
    const P = (window as any).__perf; P.recordFrames(false);
    const t1 = performance.now(); const fr: number[] = P.frames; const gaps = fr.slice(1).map((t, i) => t - fr[i]).sort((a, b) => a - b);
    const scripts: Record<string, number> = {};
    for (const f of P.loaf) for (const s of f.scripts) scripts[s.src || '(inline)'] = (scripts[s.src || '(inline)'] ?? 0) + s.d;
    return {
      fps: Math.round((gaps.length / ((t1 - t0) / 1000)) * 10) / 10,
      p95Frame: Math.round(gaps[Math.floor(gaps.length * 0.95)] ?? 0), worstFrame: Math.round(gaps[gaps.length - 1] ?? 0),
      jankPct: Math.round((gaps.filter((g) => g > 50).length / Math.max(1, gaps.length)) * 1000) / 10,
      tbt: Math.round(P.longTasks.reduce((a: number, t: any) => a + Math.max(0, t.d - 50), 0)), longFrames: P.loaf.length,
      topScripts: Object.entries(scripts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([src, ms]) => ({ src, ms: Math.round(ms) })),
      scrolled: Math.round(scrollY),
    };
  }, t0);
}

// ------------------------------------------------------------------------------------------- idle cost
/** Main-thread busy time while the visitor just looks at the page (background animations, timers, workers). */
export async function measureIdle(page: Page, cdp: CDPSession, ms = 4000) {
  const a = await cdpMetrics(cdp);
  await page.waitForTimeout(ms);
  const b = await cdpMetrics(cdp);
  const busy = ((b.TaskDuration ?? 0) - (a.TaskDuration ?? 0)) * 1000;
  return { cpuPct: round((busy / ms) * 100, 1), scriptMs: round(((b.ScriptDuration ?? 0) - (a.ScriptDuration ?? 0)) * 1000), heapMB: round((b.JSHeapUsedSize ?? 0) / 1048576, 1) };
}

export async function heapAfterGC(cdp: CDPSession) {
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const m = await cdpMetrics(cdp);
  return round((m.JSHeapUsedSize ?? 0) / 1048576, 2);
}

export const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export type Ctx = BrowserContext;
