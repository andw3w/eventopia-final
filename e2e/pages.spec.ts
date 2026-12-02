import { NAV } from '../src/layouts/nav';
import { test, expect, STORAGE, CRASH_TEXT, seedEvent, apiAs, type Seeded } from './support/fixtures';

/**
 * Every page loads: it renders a heading, never shows the crash screen, logs no errors, and signed-in pages don't
 * bounce to /login. Workspace pages come straight from the sidebar definition (src/layouts/nav.ts), so a new page
 * added to the navigation is covered automatically.
 */

const navPaths = (role: 'organizer' | 'admin') => NAV[role].flatMap((g) => g.items.map((i) => i.to));

async function expectPage(page: import('@playwright/test').Page, path: string, opts: { expectUrl?: RegExp } = {}) {
  await page.goto(path);
  await expect(page).toHaveURL(opts.expectUrl ?? new RegExp(`${path.replace(/[?]/g, '\\?')}$`));
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.getByText(CRASH_TEXT)).toHaveCount(0);
  // Money is always in pesos on this site.
  expect(await page.locator('main, body').first().innerText()).not.toMatch(/\$\d/);
}

let seeded: Seeded;
test.beforeAll(async ({ baseURL }) => {
  const api = await apiAs(baseURL!, 'organizer');
  seeded = await seedEvent(api, { title: `Pages Check ${Date.now().toString(36)}` });
  await api.ctx.dispose();
});

test.describe('public pages @phone', () => {
  for (const path of ['/', '/events', '/status', '/privacy', '/login', '/signup', '/forgot-password', '/guest/access']) {
    test(`loads ${path}`, async ({ page }) => { await expectPage(page, path); });
  }
  test('loads an event page and its application form', async ({ page }) => {
    await expectPage(page, `/events/${seeded.event.slug}`);
    await expect(page.locator('h1').first()).toContainText(seeded.event.title);
    await expectPage(page, `/events/${seeded.event.slug}/apply`);
  });
  test('unknown address shows the not-found page', async ({ page }) => {
    await page.goto('/this-page-does-not-exist');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText(CRASH_TEXT)).toHaveCount(0);
  });
  test('an invalid RSVP link explains itself', async ({ page }) => {
    await page.goto('/rsvp/not-a-real-token-0000000000000');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText(CRASH_TEXT)).toHaveCount(0);
  });
});

test.describe('organizer workspace', () => {
  test.use({ storageState: STORAGE.organizer });
  for (const path of navPaths('organizer')) {
    test(`loads ${path}`, async ({ page }) => { await expectPage(page, path); });
  }
  test('loads the event editor and event detail', async ({ page }) => {
    await expectPage(page, '/organizer/events/new');
    await expectPage(page, `/organizer/events/${seeded.event.id}`);
    await expectPage(page, `/organizer/events/${seeded.event.id}/edit`);
  });
});

test.describe('organizer workspace on a phone @phone', () => {
  test.use({ storageState: STORAGE.organizer });
  for (const path of navPaths('organizer').filter((p) => ['/organizer', '/organizer/events', '/organizer/seating', '/organizer/scanner'].includes(p))) {
    test(`loads ${path} (phone)`, async ({ page }) => { await expectPage(page, path); });
  }
});

test.describe('admin workspace', () => {
  test.use({ storageState: STORAGE.admin });
  for (const path of navPaths('admin')) {
    test(`loads ${path}`, async ({ page }) => { await expectPage(page, path); });
  }
  for (const path of ['/admin/users', '/admin/schedule', '/admin/attendees', '/admin/budget', '/admin/calendar', '/admin/mobile', '/admin/events/new']) {
    test(`loads ${path}`, async ({ page }) => { await expectPage(page, path); });
  }
});

test.describe('old addresses redirect', () => {
  test.use({ storageState: STORAGE.organizer });
  for (const [from, to] of [['/organizer/venues', '/organizer/bookings'], ['/organizer/registrations', '/organizer/attendees'], ['/participant/events', '/events']] as const) {
    test(`${from} → ${to}`, async ({ page }) => { await expectPage(page, from, { expectUrl: new RegExp(`${to}$`) }); });
  }
});
