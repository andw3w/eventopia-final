import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import type { Plugin } from 'vite';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

/**
 * Preload the two fonts on the critical path (the Fraunces display face used by every page title and the
 * Plus Jakarta Sans body face) so text paints in its final face without a late swap. Build-only: hashed file names
 * are only known once the bundle exists.
 */
function preloadCriticalFonts(): Plugin {
  const wanted = [/fraunces-latin-full-normal-[\w-]+\.woff2$/, /plus-jakarta-sans-latin-wght-normal-[\w-]+\.woff2$/];
  return {
    name: 'preload-critical-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {});
        return wanted.flatMap((re) => {
          const f = files.find((n) => re.test(n));
          return f ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${f}`, crossorigin: '' }, injectTo: 'head' as const }] : [];
        });
      },
    },
  };
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
};

/**
 * `vite preview` only — production-like delivery (static hosts do the same; see dist/_headers):
 *  • pre-compressed files written by scripts/prerender.mjs (.br / .gz) are sent when the browser accepts them;
 *  • hashed /assets/* are cached for a year (immutable); images for a week; HTML always revalidates.
 */
function productionDelivery(): Plugin {
  return {
    name: 'production-delivery',
    configurePreviewServer(server) {
      const dist = server.config.build.outDir;
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
        const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable'
          : path.startsWith('/images/') || path === '/favicon.svg' ? 'public, max-age=604800'
          : 'no-cache';
        res.setHeader('Cache-Control', cache);
        const file = join(dist, path.endsWith('/') ? path + 'index.html' : path);
        const type = TYPES[extname(file)];
        if (!type || req.method !== 'GET') return next();
        const accept = String(req.headers['accept-encoding'] ?? '');
        for (const [enc, ext] of [['br', '.br'], ['gzip', '.gz']] as const) {
          if (!accept.includes(enc) || !existsSync(file + ext)) continue;
          // Validators, as static hosts send them: a returning visitor revalidates the HTML with a 304, no body.
          const st = statSync(file + ext);
          const etag = `W/"${enc}-${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
          res.setHeader('ETag', etag);
          res.setHeader('Last-Modified', st.mtime.toUTCString());
          res.setHeader('Vary', 'Accept-Encoding');
          if (String(req.headers['if-none-match'] ?? '').split(',').some((v) => v.trim() === etag)) { res.statusCode = 304; res.end(); return; }
          res.setHeader('Content-Type', type);
          res.setHeader('Content-Encoding', enc);
          res.setHeader('Content-Length', st.size);
          createReadStream(file + ext).pipe(res);
          return;
        }
        next();
      });
    },
  };
}

/**
 * When the API lives on another origin (VITE_API_URL=https://api.example.com), open that connection while the
 * HTML is still parsing: <link rel="preconnect"> saves the DNS + TCP + TLS round trips from the first API call.
 * Same-origin APIs (VITE_API_URL=/api — the recommended set-up, no CORS preflights) need nothing.
 */
function apiPreconnect(): Plugin {
  return {
    name: 'api-preconnect',
    transformIndexHtml() {
      const url = (process.env.VITE_API_URL ?? '').trim();
      if (!/^https?:\/\//.test(url)) return [];
      return [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(url).origin, crossorigin: 'use-credentials' }, injectTo: 'head-prepend' }];
    },
  };
}

/**
 * `vite preview` only: serve pre-rendered pages (dist/<path>/index.html) for clean URLs without a trailing
 * slash, the way static hosts do, instead of falling back to the SPA shell.
 */
function servePrerendered(): Plugin {
  return {
    name: 'serve-prerendered',
    configurePreviewServer(server) {
      const dist = server.config.build.outDir;
      server.middlewares.use((req, _res, next) => {
        const path = (req.url ?? '/').split('?')[0];
        // API calls (proxied to the backend) and non-GET requests are never pages.
        if (path === '/' || path.includes('.') || path.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        const query = req.url!.slice(path.length);
        if (existsSync(join(dist, path, 'index.html'))) req.url = `${path.replace(/\/$/, '')}/index.html${query}`;
        else if (existsSync(join(dist, 'app.html'))) req.url = `/app.html${query}`; // SPA shell, as in dist/_redirects
        next();
      });
    },
  };
}

/**
 * Development only: with `VITE_API_URL=/api`, /api/* is forwarded to the API on port 8787 (the bundled backend, or
 * the E2E test fixture when a test runner sets MOCK_API_PORT), on the same origin so the HttpOnly session cookie
 * just works. Inert otherwise — the app only calls /api when VITE_API_URL says so.
 */
const mockApiProxy = { '/api': { target: `http://127.0.0.1:${process.env.MOCK_API_PORT || 8787}`, changeOrigin: true } };

export default defineConfig({
  plugins: [react(), preloadCriticalFonts(), apiPreconnect(), servePrerendered(), productionDelivery()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The dev server ignores the browser tests' build / reports / database (e2e/.output).
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, proxy: mockApiProxy, watch: { ignored: ['**/e2e/.output/**', '**/dist/**', '**/dist-ssr/**'] } },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true, proxy: mockApiProxy },
  build: {
    chunkSizeWarningLimit: 1600,
    // Route-preload map (scripts/prerender.mjs reads .vite/manifest.json).
    manifest: true,
    // Never inline fonts as base64 into the render-blocking stylesheet (it held ~32 KB of tiny subsets);
    // unicode-range means most of them are never downloaded at all.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    rollupOptions: {
      output: {
        // Function form so only chart-specific modules land in `charts`. The object form also
        // pulls shared helpers (clsx, CJS interop) into it, which made the entry chunk import all of recharts.
        manualChunks(id) {
          // Tiny helpers shared by app code and vendor chunks get their own chunk, so the entry never
          // has to import a heavy lazy chunk (recharts / jspdf) just to reach a helper.
          if (id.includes('preload-helper') || id.includes('commonjsHelpers') || /node_modules\/(clsx|tailwind-merge|react-is)\//.test(id)) return 'shared';
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'react';
          if (/node_modules\/(jspdf|fflate|fast-png|iobuffer|pako)\//.test(id)) return 'pdf';
          if (/node_modules\/html5-qrcode\//.test(id)) return 'scanner';
          if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion';
          // One cached icon chunk instead of ~20 tiny per-icon requests on the landing page.
          if (/node_modules\/lucide-react\//.test(id)) return 'icons';
          return undefined;
        },
      },
    },
  },
});
