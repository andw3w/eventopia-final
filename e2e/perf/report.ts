import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { BASELINE_FILE, CWV, type Baseline } from './budgets';

/**
 * Global teardown of the lab run: turns e2e/.output/perf/raw/*.json into
 *   e2e/.output/perf/results.json   everything, machine-readable
 *   e2e/.output/perf/report.md      summary (also printed to the console / GitHub job summary)
 *   e2e/.output/perf/report.html    the same as a page, plus per-page details (slowest requests, scripts, shifts…)
 * PERF_UPDATE_BASELINE=1 saves the comparable numbers as e2e/perf/baseline.json.
 * PERF_SAVE=<label> also keeps a copy in e2e/perf/history/<label>.json (before / after comparisons).
 */
const OUT = 'e2e/.output/perf';
const RAW = `${OUT}/raw`;

type Any = Record<string, any>;
const fmt = (v: unknown, unit = '') => (v === undefined || v === null || Number.isNaN(v) ? '–' : `${typeof v === 'number' ? Math.round(v * 1000) / 1000 : v}${unit}`);
const esc = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export default async function report() {
  if (!existsSync(RAW)) return;
  const files = readdirSync(RAW).filter((f) => f.endsWith('.json'));
  if (!files.length) return;
  const raw: Any[] = files.map((f) => JSON.parse(readFileSync(`${RAW}/${f}`, 'utf8')));
  const base: Baseline | null = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) : null;
  const loads = raw.filter((r) => r.kind === 'load').sort((a, b) => a.key.localeCompare(b.key));
  const inp = raw.filter((r) => r.kind === 'inp');
  const scroll = raw.filter((r) => r.kind === 'scroll');
  const other = Object.fromEntries(raw.filter((r) => !['load', 'inp', 'scroll'].includes(r.kind)).map((r) => [r.kind + (r.key ? `:${r.key}` : ''), r]));

  // Comparable numbers (the baseline format).
  const results: Baseline['results'] = {};
  const M = ['ttfb', 'fcp', 'lcp', 'cls', 'tbt', 'scriptMs', 'transferKB', 'requests'];
  for (const l of loads) for (const phase of ['cold', 'warm']) results[`${l.key}/${phase}`] = Object.fromEntries(M.map((k) => [k, l[phase][k]]));
  for (const i of inp) for (const r of i.results) results[`${i.profile}/inp-${r.name}`] = { inp: r.inp };
  for (const s of scroll) { results[`${s.profile}/scroll`] = { p95Frame: s.scroll.p95Frame, tbt: s.scroll.tbt, fps: s.scroll.fps }; results[`${s.profile}/idle-bottom`] = { cpuPct: s.idleBottom.cpuPct }; results[`${s.profile}/idle-top`] = { cpuPct: s.idleTop.cpuPct }; }
  const machine = `${os.cpus()[0]?.model ?? 'cpu'} ×${os.cpus().length}, ${Math.round(os.totalmem() / 2 ** 30)} GB, ${os.platform()}`;

  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/results.json`, JSON.stringify({ recordedAt: new Date().toISOString(), machine, results, raw }, null, 1));
  if (process.env.PERF_UPDATE_BASELINE) {
    writeFileSync(BASELINE_FILE, JSON.stringify({ recordedAt: new Date().toISOString(), machine, results }, null, 1) + '\n');
    console.log(`[perf] baseline saved → ${BASELINE_FILE}`);
  }
  if (process.env.PERF_SAVE) {
    mkdirSync('e2e/perf/history', { recursive: true });
    writeFileSync(`e2e/perf/history/${process.env.PERF_SAVE}.json`, JSON.stringify({ recordedAt: new Date().toISOString(), machine, results, raw }, null, 1));
  }

  // ------------------------------------------------------------------ markdown summary
  const b = (key: string, m: string) => base?.results[key]?.[m];
  const cell = (key: string, m: string, unit = '', budget?: number) => {
    const now = results[key]?.[m]; const was = b(key, m);
    const over = budget !== undefined && now > budget ? ' ⚠️' : '';
    return was === undefined || was === now ? `${fmt(now, unit)}${over}` : `${fmt(now, unit)}${over} <sub>(was ${fmt(was, unit)})</sub>`;
  };
  const md: string[] = [];
  md.push(`# Lab performance report`, '', `${new Date().toISOString()} · ${machine} · ${loads[0]?.runs ?? '?'} cold runs per page (median)`, '');
  md.push(base ? `Compared with the baseline recorded ${base.recordedAt} (${base.machine}).` : 'No baseline yet: run `npm run test:perf:baseline` to record one.', '');
  md.push('Lab data: simulated devices and networks on one machine. Field data from real visitors is collected separately (docs/PERFORMANCE.md).', '');
  for (const profile of ['desktop', 'mobile']) {
    const rows = loads.filter((l) => l.profile === profile);
    if (!rows.length) continue;
    md.push(`## ${profile === 'desktop' ? 'Desktop (10 Mbps, 40 ms)' : 'Mobile (Slow 4G, 4× CPU)'}`, '');
    md.push('| Page | TTFB | FCP | LCP | CLS | TBT | JS exec | Requests | Transfer | Warm transfer | Warm cached |', '|---|---|---|---|---|---|---|---|---|---|---|');
    for (const l of rows) {
      const k = `${l.key}/cold`; const w = `${l.key}/warm`;
      md.push(`| ${l.page} | ${cell(k, 'ttfb', ' ms')} | ${cell(k, 'fcp', ' ms')} | ${cell(k, 'lcp', ' ms', CWV.lcp)} | ${cell(k, 'cls', '', CWV.cls)} | ${cell(k, 'tbt', ' ms')} | ${cell(k, 'scriptMs', ' ms')} | ${cell(k, 'requests')} | ${cell(k, 'transferKB', ' KB')} | ${cell(w, 'transferKB', ' KB')} | ${l.warm.cachedRequests + l.warm.revalidated}/${l.warm.requests} |`);
    }
    md.push('');
  }
  if (inp.length) {
    md.push('## Interactions (slowest interaction ≈ INP)', '', '| Flow | Desktop | Mobile |', '|---|---|---|');
    const names = [...new Set(inp.flatMap((i) => i.results.map((r: Any) => r.name)))];
    for (const n of names) md.push(`| ${n} | ${cell(`desktop/inp-${n}`, 'inp', ' ms', CWV.inp)} | ${cell(`mobile/inp-${n}`, 'inp', ' ms', CWV.inp)} |`);
    md.push('');
  }
  if (scroll.length) {
    md.push('## Scrolling the landing page and idle cost', '', '| Profile | FPS | p95 frame | Jank frames | TBT while scrolling | Idle CPU (hero) | Idle CPU (footer) |', '|---|---|---|---|---|---|---|');
    for (const s of scroll) md.push(`| ${s.profile} | ${cell(`${s.profile}/scroll`, 'fps')} | ${cell(`${s.profile}/scroll`, 'p95Frame', ' ms')} | ${s.scroll.jankPct} % | ${cell(`${s.profile}/scroll`, 'tbt', ' ms')} | ${cell(`${s.profile}/idle-top`, 'cpuPct', ' %')} | ${cell(`${s.profile}/idle-bottom`, 'cpuPct', ' %')} |`);
    md.push('', 'Headless Chrome without a GPU paints in software, so absolute FPS is far below a real device; compare runs with each other, not with 60.', '');
  }
  const intro = other.intro?.results; const mem = other.memory; const cov = other.coverage?.files as Any[] | undefined; const g3 = other['slow:mobile-3g/landing']?.cold;
  if (intro) md.push('## Landing page with the brand intro', '', `Desktop: intro gone at ${intro.desktop.introDone} ms, LCP ${intro.desktop.lcp} ms · Mobile: intro gone at ${intro.mobile.introDone} ms, LCP ${intro.mobile.lcp} ms`, '');
  if (g3) md.push('## Landing page on Regular 3G (informational)', '', `FCP ${g3.fcp} ms · LCP ${g3.lcp} ms · ${g3.requests} requests · ${g3.transferKB} KB`, '');
  if (mem) md.push('## Memory', '', `Heap after GC per cycle (MB): ${mem.heaps.join(' → ')} · growth per cycle ${mem.growthPerCycleMB} MB`, '');
  if (cov) { md.push('## Unused code on the landing page (cold load)', '', '| File | Size | Unused |', '|---|---|---|'); for (const f of cov.slice(0, 10)) md.push(`| ${f.file} | ${f.kb} KB | ${f.unusedPct} % |`); md.push(''); }
  const problems = loads.flatMap((l) => [...l.cache.map((c: Any) => `${l.key}: ${c.path} — ${c.problem}`), ...l.cold.consoleErrors.map((e: string) => `${l.key}: ${e}`), ...l.cold.failed.map((e: string) => `${l.key}: failed ${e}`), ...l.regressions.map((r: Any) => `${r.key}: ${r.metric} ${r.now} > limit ${r.limit} (baseline ${r.base})`)]);
  md.push('## Problems', '', ...(problems.length ? [...new Set(problems)].map((p) => `- ${p}`) : ['None.']), '');
  writeFileSync(`${OUT}/report.md`, md.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n'), { flag: 'a' });

  // ------------------------------------------------------------------ html report (summary + details)
  const mdToHtml = (lines: string[]) => {
    const out: string[] = []; let table: string[][] = [];
    const flush = () => { if (!table.length) return; out.push('<table>' + table.map((r, i) => `<tr>${r.map((c) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join('')}</tr>`).join('') + '</table>'); table = []; };
    for (const l of lines) {
      if (l.startsWith('|')) { if (/^\|[-| ]+\|$/.test(l)) continue; table.push(l.slice(1, -1).split('|').map((c) => c.trim().replace(/<sub>/g, '<small>').replace(/<\/sub>/g, '</small>'))); continue; }
      flush();
      if (l.startsWith('# ')) out.push(`<h1>${esc(l.slice(2))}</h1>`); else if (l.startsWith('## ')) out.push(`<h2>${esc(l.slice(3))}</h2>`);
      else if (l.startsWith('- ')) out.push(`<li>${esc(l.slice(2))}</li>`); else if (l) out.push(`<p>${esc(l)}</p>`);
    }
    flush(); return out.join('\n');
  };
  const details = loads.map((l) => `<details><summary>${esc(l.key)} — LCP ${l.cold.lcp} ms (${esc(l.cold.lcpEl)}), ${l.cold.requests} requests, ${l.cold.transferKB} KB</summary>
    <p>Cold LCP per run: ${l.coldLcpRuns.join(', ')} ms · DOM nodes ${l.cold.domNodes} · JS heap ${l.cold.heapMB} MB · layout ${l.cold.layoutMs} ms · style ${l.cold.styleMs} ms</p>
    <p>By type: ${Object.entries(l.cold.byType).map(([t, v]: [string, any]) => `${esc(t)} ${v.n} (${v.kb} KB)`).join(' · ')}</p>
    <p>Render-blocking: ${l.cold.renderBlocking.map(esc).join(', ') || 'none'} · Fonts: ${l.cold.fonts.map((f: Any) => `${esc(f.family)} ${f.style} ${f.weight}`).join(', ')}</p>
    <p>Slowest requests: ${l.cold.slowest.map((s: Any) => `${esc(s.path)} ${s.ms} ms / ${s.kb} KB`).join(' · ')}</p>
    <p>Busiest scripts (long animation frames): ${l.cold.topScripts.map((s: Any) => `${esc(s.src)} ${s.ms} ms`).join(' · ') || 'none'}</p>
    <p>Layout shifts: ${l.cold.shifts.map((s: Any) => `${s.v} @${s.t} ms ${esc(s.src.join(' '))}`).join(' · ') || 'none'}</p>
    <p>Warm visit: ${l.warmReqs.map((r: Any) => `${esc(r.path)} [${r.cached}${r.kb ? ' ' + r.kb + ' KB' : ''}]`).join(' · ')}</p></details>`).join('\n');
  const html = `<!doctype html><meta charset="utf-8"><title>Lab performance report</title><style>
    body{font:14px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:1200px;padding:0 1rem;color:#1d1d1f}
    table{border-collapse:collapse;margin:.5rem 0 1.5rem;width:100%}th,td{border:1px solid #ddd;padding:.35rem .5rem;text-align:left;font-variant-numeric:tabular-nums}
    th{background:#f4f1ec}small{color:#777}details{border:1px solid #eee;border-radius:8px;padding:.5rem .8rem;margin:.4rem 0}summary{cursor:pointer;font-weight:600}h2{margin-top:2rem}</style>
    ${mdToHtml(md)}<h2>Per-page details</h2>${details}`;
  writeFileSync(`${OUT}/report.html`, html);
  console.log(`\n${md.join('\n')}\n[perf] report → ${OUT}/report.html`);
}
