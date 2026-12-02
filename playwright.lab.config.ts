import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

/**
 * Lab tests: performance (e2e/perf) and visual regression (e2e/visual). See docs/PERFORMANCE.md.
 *
 *   npm run test:perf            performance run → e2e/.output/perf/report.html, compared with e2e/perf/baseline.json
 *   npm run test:perf:baseline   the same, then saves the results as the new baseline
 *   npm run test:visual          screenshots compared with e2e/visual/__screenshots__
 *   npm run test:visual:update   re-record the screenshots (only after a design change was approved)
 *
 * The site is the real production build (pre-rendered pages, Brotli files, cache headers) talking to the E2E test
 * backend (e2e/fixtures/mock-backend/server.mjs) with a fresh database that seed.lab.ts fills with fixed demo data,
 * so every run sees the same pages.
 *   site → http://localhost:4175 (vite preview of e2e/.output/lab-site)   api → http://localhost:8789
 * LAB_REUSE_BUILD=1 skips the rebuild when only the tests changed.
 */
const SITE_PORT = 4175;
const API_PORT = 8789;
const OUT = 'e2e/.output';
const SITE = `${OUT}/lab-site`;
const reuseBuild = !!process.env.LAB_REUSE_BUILD && existsSync(`${SITE}/index.html`);
// Same commands as `npm run lab:build` (CI builds first, then runs with LAB_REUSE_BUILD=1).
const build = 'npm run -s lab:build';

// Same browser, viewport, fonts, locale and time zone on every machine, so screenshots compare like with like.
const common = { locale: 'en-PH', timezoneId: 'Asia/Manila', colorScheme: 'dark' as const };

export default defineConfig({
  testDir: 'e2e',
  outputDir: `${OUT}/lab-results`,
  // Timings are only comparable when nothing else competes for the CPU: one browser at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 180_000,
  expect: {
    timeout: 15_000,
    // Visual comparisons: anti-aliasing tolerance per pixel (threshold) and at most 0.1 % of pixels may differ.
    toHaveScreenshot: { threshold: 0.2, maxDiffPixelRatio: 0.001, animations: 'disabled', caret: 'hide', scale: 'css', stylePath: './e2e/visual/screenshot.css' },
  },
  snapshotPathTemplate: 'e2e/visual/__screenshots__/{projectName}/{arg}{ext}',
  globalSetup: './e2e/perf/setup.ts',
  globalTeardown: './e2e/perf/report.ts',
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never', outputFolder: `${OUT}/lab-report` }]]
    : [['list'], ['html', { open: 'never', outputFolder: `${OUT}/lab-report` }]],
  use: { baseURL: `http://localhost:${SITE_PORT}`, trace: 'off', screenshot: 'off', video: 'off', ...common },
  projects: [
    { name: 'lab-seed', testMatch: /seed\.lab\.ts/ },
    { name: 'perf', dependencies: ['lab-seed'], testMatch: /\.perf\.ts$/ },
    { name: 'visual-desktop', dependencies: ['lab-seed'], testMatch: /\.visual\.ts$/, use: { ...devices['Desktop Chrome'], ...common, viewport: { width: 1440, height: 900 } } },
    { name: 'visual-tablet', dependencies: ['lab-seed'], testMatch: /\.visual\.ts$/, use: { ...devices['Desktop Chrome'], ...common, viewport: { width: 834, height: 1112 }, hasTouch: true } },
    { name: 'visual-phone', dependencies: ['lab-seed'], testMatch: /\.visual\.ts$/, use: { ...devices['Pixel 7'], ...common, viewport: { width: 390, height: 844 } } },
  ],
  webServer: [
    {
      name: 'api',
      command: `node -e "require('fs').rmSync('${OUT}/lab-db.json',{force:true})" && node e2e/fixtures/mock-backend/server.mjs`,
      url: `http://127.0.0.1:${API_PORT}/auth/me`,
      env: { MOCK_API_PORT: String(API_PORT), MOCK_DB_FILE: `${OUT}/lab-db.json` },
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
    },
    {
      name: 'site',
      command: `${reuseBuild ? '' : `${build} && `}npx vite preview --outDir ${SITE} --port ${SITE_PORT} --strictPort`,
      url: `http://127.0.0.1:${SITE_PORT}/`,
      env: { VITE_API_URL: '/api', MOCK_API_PORT: String(API_PORT), PRERENDER_DIST: SITE, PRERENDER_SSR: `${OUT}/lab-ssr` },
      reuseExistingServer: false,
      // A cold production build + SSR + prerender can take several minutes on a small, busy machine.
      timeout: 600_000,
    },
  ],
});
