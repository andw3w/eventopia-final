import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

/**
 * End-to-end browser tests (see e2e/README.md).
 *
 * `npm run test:e2e` builds the site exactly as it ships (production build), serves it, and starts the E2E test backend
 * (e2e/fixtures/mock-backend/server.mjs) on its own ports with a fresh, throwaway database — so tests never touch real
 * data and every run starts clean.
 *
 *   site  → http://localhost:4174   (vite preview of e2e/.output/site, /api proxied to the test backend)
 *   api   → http://localhost:8788   (e2e/fixtures/mock-backend/server.mjs, data in e2e/.output/db.json)
 *
 * Set E2E_REUSE_BUILD=1 to skip the ~40 s rebuild when only the tests changed.
 */
const SITE_PORT = 4174;
const API_PORT = 8788;
const OUT = 'e2e/.output';
const CI = !!process.env.CI;
const reuseBuild = !!process.env.E2E_REUSE_BUILD && existsSync(`${OUT}/site/index.html`);

export default defineConfig({
  testDir: 'e2e',
  outputDir: `${OUT}/results`,
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // Each worker is one browser. CI machines (4 CPUs) run 2 at once; locally Playwright uses half your cores.
  // On a small machine (2 GB RAM) run E2E_WORKERS=1.
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : CI ? 2 : '50%',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['github'], ['list'], ['html', { open: 'never', outputFolder: `${OUT}/report` }]] : [['list'], ['html', { open: 'never', outputFolder: `${OUT}/report` }]],
  use: {
    baseURL: `http://localhost:${SITE_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    locale: 'en-PH',
    timezoneId: 'Asia/Manila',
  },
  projects: [
    // Signs in the seeded organizer and admin once and saves their sessions for the specs that start signed in.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'desktop', dependencies: ['setup'], use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // Phone run: the specs tagged @phone (pages load, sign-in/up, the guest journey) on a 390-wide touch screen.
    { name: 'phone', dependencies: ['setup'], grep: /@phone/, use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: [
    {
      name: 'api',
      command: `node -e "require('fs').rmSync('${OUT}/db.json',{force:true})" && node e2e/fixtures/mock-backend/server.mjs`,
      url: `http://127.0.0.1:${API_PORT}/auth/me`,
      env: { MOCK_API_PORT: String(API_PORT), MOCK_DB_FILE: `${OUT}/db.json` },
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
    },
    {
      name: 'site',
      command: `${reuseBuild ? '' : `npx vite build --outDir ${OUT}/site --emptyOutDir --logLevel warn && `}npx vite preview --outDir ${OUT}/site --port ${SITE_PORT} --strictPort`,
      url: `http://127.0.0.1:${SITE_PORT}/`,
      env: { VITE_API_URL: '/api', MOCK_API_PORT: String(API_PORT) },
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
