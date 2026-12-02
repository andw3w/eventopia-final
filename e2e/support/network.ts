import type { Page, Request } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

/**
 * Records every API call a page makes (method, endpoint, timing, status, size), so tests can assert how many
 * requests a user operation costs, that no identical GETs run in parallel, and what the server answered.
 */
export interface ApiCall {
  method: string; path: string; action?: string; start: number; end?: number; ms?: number; status?: number;
  bytes?: number; fromCache?: boolean; serverTiming?: string; requestId?: string; body?: unknown;
}

export class ApiLog {
  readonly calls: ApiCall[] = [];
  private readonly byReq = new Map<Request, ApiCall>();
  private readonly t0 = Date.now();
  constructor(readonly page: Page) {
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!u.pathname.startsWith('/api/')) return;
      const path = u.pathname.slice(4) + u.search;
      let body: unknown; try { body = r.postDataJSON(); } catch { body = undefined; }
      const c: ApiCall = { method: r.method(), path, action: path.startsWith('/actions/') ? decodeURIComponent(path.slice(9).split('?')[0]) : undefined, start: Date.now() - this.t0, body };
      this.calls.push(c); this.byReq.set(r, c);
    });
    const done = async (r: Request, failed = false) => {
      const c = this.byReq.get(r); if (!c) return;
      c.end = Date.now() - this.t0; c.ms = c.end - c.start;
      if (failed) { c.status = 0; return; }
      const res = await r.response().catch(() => null);
      if (!res) return;
      c.status = res.status(); c.fromCache = res.fromServiceWorker() || undefined;
      const h = await res.allHeaders().catch(() => ({} as Record<string, string>));
      c.serverTiming = h['server-timing']; c.requestId = h['x-request-id'];
      const sizes = await r.sizes().catch(() => null);
      c.bytes = sizes ? sizes.responseBodySize + sizes.responseHeadersSize : undefined;
    };
    page.on('requestfinished', (r) => { void done(r); });
    page.on('requestfailed', (r) => { void done(r, true); });
  }
  /** Calls since `mark()` (or all). */
  since(mark = 0) { return this.calls.slice(mark); }
  mark() { return this.calls.length; }
  mutations(mark = 0) { return this.since(mark).filter((c) => c.method !== 'GET'); }
  gets(path: string | RegExp, mark = 0) { return this.since(mark).filter((c) => c.method === 'GET' && (typeof path === 'string' ? c.path === path : path.test(c.path))); }
  /** GETs to the same URL that were in flight at the same time (should have shared one request). */
  overlappingDuplicates(mark = 0) {
    const g = this.since(mark).filter((c) => c.method === 'GET');
    const dup: string[] = [];
    g.forEach((a, i) => g.slice(i + 1).forEach((b) => { if (a.path === b.path && b.start < (a.end ?? Infinity)) dup.push(a.path); }));
    return dup;
  }
  summary(mark = 0) { return this.since(mark).map((c) => `${c.method} ${c.action ?? c.path} → ${c.status ?? '…'}${c.ms !== undefined ? ` ${c.ms} ms` : ''}`); }
}

/** Saves a measurement for the report (e2e/.output/network/<name>.json). */
export function record(name: string, data: unknown) {
  mkdirSync('e2e/.output/network', { recursive: true });
  writeFileSync(`e2e/.output/network/${name}.json`, JSON.stringify(data, null, 1));
}
