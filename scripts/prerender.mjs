/**
 * Post-build pre-render: writes static HTML for every public, indexable route, plus sitemap.xml and
 * robots.txt. Run after `vite build` and the SSR build of src/entry-server.tsx (see package.json).
 *   SITE_URL=https://your.domain npm run build
 * A route that fails to render is skipped with a warning (it still works as a normal client-rendered
 * page) — the build never fails because of pre-rendering.
 */
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { brotliCompressSync, constants as zc, gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.NODE_ENV ||= 'production'; // production React for SSR (quiet, faster)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Output folders can be redirected (the lab build for performance / visual tests: playwright.lab.config.ts).
const dist = resolve(root, process.env.PRERENDER_DIST || 'dist');
const ssrDir = resolve(root, process.env.PRERENDER_SSR || 'dist-ssr');
const SITE = (process.env.SITE_URL || 'https://eventopia.app').replace(/\/$/, '');
if (!process.env.SITE_URL) {
  console.warn('[prerender] SITE_URL is not set — canonical/OG URLs, sitemap.xml and robots.txt will use https://eventopia.app.');
}
// A relative API base only works when something serves /api on the same origin (Vite proxy in dev, a
// reverse proxy in production). The prerenderer runs in Node, so it needs an absolute origin to fetch
// published events; without one the static event pages are skipped.
const apiBase = (process.env.VITE_API_URL ?? '').trim();
if (/^\//.test(apiBase)) {
  if (!(process.env.VITE_PRERENDER_API_ORIGIN ?? '').trim()) {
    console.warn('[prerender] VITE_API_URL is relative and VITE_PRERENDER_API_ORIGIN is not set — published events will not get static pages.');
  }
  if (process.env.VERCEL) {
    console.warn('[prerender] VITE_API_URL is relative but this build runs on Vercel — add an /api rewrite to vercel.json or use the absolute API origin.');
  }
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// JSON inside <script>: neutralise "</script" and HTML comment openers.
const jsonScript = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

let template = await readFile(join(dist, 'index.html'), 'utf8');

// ---------------------------------------------------------------- route preloading
// Each page's code chunk normally starts downloading only after the entry bundle has downloaded AND run
// (a waterfall). A tiny inline script in <head> maps the URL to that page's chunk (+ its static imports)
// and adds <link rel=modulepreload> at once, so it downloads in parallel with the entry.
const manifest = JSON.parse(await readFile(join(dist, '.vite', 'manifest.json'), 'utf8'));
const entryKey = Object.keys(manifest).find((k) => manifest[k].isEntry);
const inEntry = new Set();
(function walk(k) { if (!manifest[k] || inEntry.has(k)) return; inEntry.add(k); (manifest[k].imports || []).forEach(walk); })(entryKey);
function filesFor(keys) {
  const out = new Set(); const seen = new Set();
  const walk = (k) => { if (!manifest[k] || seen.has(k) || inEntry.has(k)) return; seen.add(k); out.add('/' + manifest[k].file); (manifest[k].imports || []).forEach(walk); };
  keys.forEach(walk);
  return [...out];
}
const SHELL = 'src/layouts/AppShell.tsx';
const ROUTE_CHUNKS = [
  ['^/$', ['src/pages/Landing.tsx']],
  // Sign-in does not need the workspace shell on first paint: `preloadShell()` warms it 400 ms after mount,
  // once the form is interactive. Preloading it here would put ~250 KB on the critical path of the login page.
  ['^/(login|signup)/?$', ['src/pages/auth/Login.tsx']],
  ['^/forgot-password/?$', ['src/pages/auth/ForgotPassword.tsx']],
  ['^/events/?$', ['src/pages/public/Events.tsx']],
  ['^/events/[^/]+/?$', ['src/pages/public/EventDetail.tsx']],
  ['^/events/[^/]+/apply/?$', ['src/pages/public/Apply.tsx']],
  ['^/status/?$', ['src/pages/public/Status.tsx']],
  ['^/privacy/?$', ['src/pages/public/Privacy.tsx']],
  ['^/rsvp/', ['src/pages/guest/Rsvp.tsx']],
  ['^/guest/access/?$', ['src/pages/guest/GuestAccess.tsx']],
  ['^/guest/(?!access)', ['src/pages/guest/GuestHub.tsx']],
  ['^/organizer/?$', [SHELL, 'src/pages/organizer/Dashboard.tsx']],
  ['^/admin/?$', [SHELL, 'src/pages/admin/AdminHome.tsx']],
  ['^/(organizer|admin)/.', [SHELL]],
].map(([re, keys]) => {
  // A module that is both lazy-loaded and statically imported can be keyed by its chunk ("_EventDetail-x.js").
  keys = keys.map((k) => manifest[k] ? k : Object.keys(manifest).find((m) => manifest[m].file.startsWith(`assets/${k.split('/').pop().replace(/\.tsx?$/, '')}-`)) ?? k);
  const missing = keys.filter((k) => !manifest[k]);
  if (missing.length) console.warn(`[prerender] route preload: no chunk for ${missing.join(', ')}`);
  return [re, filesFor(keys)];
}).filter(([, f]) => f.length);
const routePreload = `<script>/* route preload (scripts/prerender.mjs) */(function(){var m=${JSON.stringify(ROUTE_CHUNKS)},p=location.pathname,h=document.head;for(var i=0;i<m.length;i++)if(new RegExp(m[i][0]).test(p))for(var j=0;j<m[i][1].length;j++){var l=document.createElement('link');l.rel='modulepreload';l.crossOrigin='';l.href=m[i][1][j];h.appendChild(l)}})();</script>`;
template = template.replace('</head>', `    ${routePreload}\n  </head>`);
await writeFile(join(dist, 'index.html'), template);

// Pristine SPA shell for every route that is NOT pre-rendered (/status, /login, /organizer/…). Without it the
// host's fallback would serve the pre-rendered landing — with the landing's canonical and robots tags.
const shell = template.replace(/<meta name="description"[^>]*>/, '$&\n    <meta name="robots" content="noindex" />');
await writeFile(join(dist, 'app.html'), shell);
// Netlify / Cloudflare Pages: static files win; everything else gets the shell.
await writeFile(join(dist, '_redirects'), '/*  /app.html  200\n');
const { render, routes, prepare } = await import(pathToFileURL(join(ssrDir, 'entry-server.js')).href);
// With VITE_API_URL set at build time, published events are fetched so each gets a static page.
try { const n = await prepare(); if (n) console.log(`[prerender] loaded ${n} public event(s) from the API`); }
catch (err) { console.warn(`[prerender] public data unavailable: ${err?.message ?? err}`); }

function head(r) {
  const url = SITE + (r.path === '/' ? '/' : r.path);
  return [
    `<title>${esc(r.title)}</title>`,
    `<meta name="description" content="${esc(r.description)}" />`,
    `<meta name="robots" content="index, follow" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(r.title)}" />`,
    `<meta property="og:description" content="${esc(r.description)}" />`,
    `<meta property="og:type" content="${r.type}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:site_name" content="Eventopia" />`,
    `<meta name="twitter:card" content="summary" />`,
    r.jsonLd ? `<script type="application/ld+json" id="event-jsonld">${jsonScript(r.jsonLd)}</script>` : '',
  ].filter(Boolean).join('\n    ');
}

const italicFont = (await readdir(join(dist, 'assets'))).find((f) => /^fraunces-latin-full-italic-[\w-]+\.woff2$/.test(f));
const done = [];
for (const r of routes(SITE)) {
  let html;
  try { html = render(r.path); } catch (err) { console.warn(`[prerender] skipped ${r.path}: ${err?.message ?? err}`); continue; }
  const page = template
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<meta name="description"[^>]*>/, '')
    .replace(/<meta name="robots"[^>]*>/, '')
    .replace('</head>', `    ${head(r)}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root" data-prerendered="">${html}</div>`)
    // Pages whose first screen sets an italic display accent (the landing headline) also preload the
    // Fraunces italic face, so the headline doesn't reflow when it arrives late (measured CLS 0.07 → 0).
    .replace('</head>', italicFont && html.includes('l-accent') ? `    <link rel="preload" as="font" type="font/woff2" href="/assets/${italicFont}" crossorigin="">\n  </head>` : '</head>');
  const file = r.path === '/' ? join(dist, 'index.html') : join(dist, r.path, 'index.html');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, page);
  done.push(r);
}

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${done.map((r) => `  <url><loc>${esc(SITE + r.path)}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ''}<priority>${r.priority.toFixed(1)}</priority></url>`).join('\n')}
</urlset>
`;
await writeFile(join(dist, 'sitemap.xml'), sitemap);

// Private areas are disallowed; auth pages stay crawlable so their noindex is seen.
const robots = `User-agent: *
Disallow: /admin/
Disallow: /organizer/
Disallow: /participant/
Disallow: /guest/
Disallow: /rsvp/
Disallow: /status

Sitemap: ${SITE}/sitemap.xml
`;
await writeFile(join(dist, 'robots.txt'), robots);
await rm(ssrDir, { recursive: true, force: true });
console.log(`[prerender] ${done.length} pages, sitemap.xml (${done.length} URLs), robots.txt → ${SITE}`);

// ---------------------------------------------------------------- delivery
// Static hosts (Netlify / Cloudflare Pages): long-lived caching for hashed assets; HTML always revalidates.
// Vercel ignores this file — vercel.json carries the same rules.
await writeFile(join(dist, '_headers'), `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/images/*
  Cache-Control: public, max-age=604800
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(self), microphone=(), geolocation=()
`);
// The manifest was only needed for the route-preload map above; don't publish it.
await rm(join(dist, '.vite'), { recursive: true, force: true });
// Pre-compress text assets (Brotli q11 + gzip -9). `vite preview` serves them (vite.config.ts →
// productionDelivery); most hosts pick up .br/.gz automatically or compress on the fly anyway.
async function* walkFiles(dir) { for (const d of await readdir(dir, { withFileTypes: true })) { const p = join(dir, d.name); if (d.isDirectory()) yield* walkFiles(p); else yield p; } }
// OneDrive, antivirus and indexers can briefly lock a file the build just wrote (EBUSY/EPERM on Windows).
async function withRetry(operation, attempts = 6) {
  for (let attempt = 1; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt >= attempts || !['EBUSY', 'EPERM', 'EACCES'].includes(error?.code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
    }
  }
}
let raw = 0, br = 0, n = 0;
for await (const f of walkFiles(dist)) {
  if (!/\.(js|css|html|svg|json|xml|txt)$/.test(f)) continue;
  const buf = await withRetry(() => readFile(f));
  if (buf.length < 1024) continue;
  const b = brotliCompressSync(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: 11, [zc.BROTLI_PARAM_SIZE_HINT]: buf.length } });
  await withRetry(() => writeFile(f + '.br', b));
  await withRetry(() => writeFile(f + '.gz', gzipSync(buf, { level: 9 })));
  raw += buf.length; br += b.length; n++;
}
console.log(`[prerender] compressed ${n} files: ${(raw / 1024).toFixed(0)} KB → ${(br / 1024).toFixed(0)} KB (brotli)`);

