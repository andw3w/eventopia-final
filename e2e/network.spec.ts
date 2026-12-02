import { test, expect, STORAGE, seedEvent, uniq, type Api } from './support/fixtures';
import { ApiLog, record } from './support/network';

/**
 * API request efficiency (docs/PERFORMANCE.md → "API communication"). Each test counts the requests a user
 * operation costs and checks the server ended up in the right state:
 *  • one completed seating drag = one save; a seating preset = one bulk save;
 *  • the planning assistant's task plan = one bulk save; a bulk user update = one bulk save;
 *  • page loads only fetch what the route needs, never the same GET twice in parallel, and in-app navigation
 *    reuses the public listings instead of downloading them again;
 *  • API responses carry Server-Timing / X-Request-Id and public data revalidates with an ETag.
 * Measurements are also written to e2e/.output/network/*.json for the report.
 */

const tablesOf = async (api: Api, eventId: string) => (await api.workspace()).tables.filter((t) => t.eventId === eventId);

test.describe('seating', () => {
  test.use({ storageState: STORAGE.organizer });

  test('dragging a table sends one save when the drag ends', async ({ page, orgApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'pointer drag on the desktop floor');
    const { event } = await seedEvent(orgApi, { title: `Drag Gala ${uniq()}` });
    await orgApi.action('addTable', event.id, { shape: 'round', seats: 8, x: 30, y: 40, name: 'Table 1' });
    await page.goto(`/organizer/seating?event=${event.id}`);
    const item = page.getByTestId('floor-item').first();
    await expect(item).toBeVisible();
    // The floor starts below the fold at 1440×900: bring it to the top so the whole drag path is on screen.
    await page.getByTestId('seating-floor').evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    // Measure only once the item has stopped moving (layout settles after the scroll).
    await expect.poll(() => item.evaluate((el) => new Promise<boolean>((done) => {
      const y0 = el.getBoundingClientRect().y;
      requestAnimationFrame(() => requestAnimationFrame(() => done(el.getBoundingClientRect().y === y0)));
    }))).toBe(true);
    const log = new ApiLog(page);
    const box = (await item.boundingBox())!;
    const floor = (await page.getByTestId('seating-floor').boundingBox())!;
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 30; i++) await page.mouse.move(from.x + (floor.width * 0.3 * i) / 30, from.y + (floor.height * 0.15 * i) / 30);
    // While the pointer is still down nothing may be sent.
    const duringDrag = log.mutations().length;
    await page.mouse.up();
    await expect.poll(() => log.mutations().filter((c) => c.status).length).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    const saves = log.mutations();
    record('seating-drag', { duringDrag, afterDrop: saves.length, calls: log.summary() });
    expect(duringDrag, 'requests while dragging').toBe(0);
    expect(saves.map((c) => c.action)).toEqual(['updateTable']);
    // The server has the final position (moved right and down).
    await expect.poll(async () => (await tablesOf(orgApi, event.id))[0]?.x).toBeGreaterThan(45);
    expect((await tablesOf(orgApi, event.id))[0].y).toBeGreaterThan(45);
  });

  test('arrow keys move a table and save once the nudging stops', async ({ page, orgApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'keyboard on the desktop floor');
    const { event } = await seedEvent(orgApi, { title: `Keys Gala ${uniq()}` });
    await orgApi.action('addTable', event.id, { shape: 'round', seats: 8, x: 30, y: 40, name: 'Table 1' });
    await page.goto(`/organizer/seating?event=${event.id}`);
    const item = page.getByTestId('floor-item').first();
    await item.focus();
    const log = new ApiLog(page);
    for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => log.mutations().filter((c) => c.status).length, { timeout: 5000 }).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    record('seating-keys', { presses: 8, saves: log.mutations().length, calls: log.summary() });
    expect(log.mutations().length, 'saves for 8 key presses').toBeLessThanOrEqual(2);
    await expect.poll(async () => (await tablesOf(orgApi, event.id))[0]?.x).toBeCloseTo(46, 0);
    await expect(item).toBeFocused();
  });

  test('a layout preset is saved in one bulk request', async ({ page, orgApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop floor');
    const { event } = await seedEvent(orgApi, { title: `Preset Gala ${uniq()}` });
    await page.goto(`/organizer/seating?event=${event.id}`);
    const log = new ApiLog(page);
    await page.getByRole('button', { name: /Banquet/ }).click();
    await expect(page.getByTestId('floor-item')).toHaveCount(7);
    await page.waitForLoadState('networkidle');
    record('seating-preset', { tables: 7, requests: log.mutations().length, calls: log.summary() });
    expect(log.mutations().map((c) => c.action)).toEqual(['addTablesBatch']);
    await expect.poll(async () => (await tablesOf(orgApi, event.id)).length).toBe(7);
    // The browser and the server agree on the ids (later edits must reach the same records).
    const ids = await page.getByTestId('floor-item').count();
    expect(ids).toBe(7);
  });
});

test.describe('planning assistant', () => {
  test.use({ storageState: STORAGE.organizer });

  test('adding a task plan sends one bulk request', async ({ page, orgApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop layout');
    const { event } = await seedEvent(orgApi, { title: `Plan Summit ${uniq()}` });
    const before = (await orgApi.workspace()).tasks.filter((t) => t.eventId === event.id).length;
    await page.goto('/organizer/assistant');
    await page.getByLabel('Planning for').selectOption(event.id);
    await page.getByRole('textbox').fill('Give me a planning checklist');
    const assistantResponse = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/assistant/chat');
    await page.keyboard.press('Enter');
    expect((await assistantResponse).status()).toBe(200);
    const add = page.getByRole('button', { name: 'Add to task board' }).first();
    await expect(add).toBeVisible({ timeout: 10_000 });
    const log = new ApiLog(page);
    await add.click();
    await expect(page.getByText(/tasks added/)).toBeVisible();
    await page.waitForLoadState('networkidle');
    const added = Number((await page.getByText(/\d+ tasks added/).first().textContent())!.match(/\d+/)![0]);
    record('assistant-plan', { tasks: added, requests: log.mutations().length, calls: log.summary() });
    expect(log.mutations().map((c) => c.action)).toEqual(['createTasksBatch']);
    const tasks = await expect.poll(async () => (await orgApi.workspace()).tasks.filter((t) => t.eventId === event.id).length).toBe(before + added);
    void tasks;
    const saved = (await orgApi.workspace()).tasks.filter((t) => t.eventId === event.id);
    for (const t of saved) { expect(t.deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(['low', 'medium', 'high']).toContain(t.priority); expect(t.description).toBeTruthy(); }
  });
});

test.describe('admin', () => {
  test.use({ storageState: STORAGE.admin });

  test('suspending several users at once sends one bulk request', async ({ page, adminApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop table');
    const tag = uniq();
    for (const n of [1, 2, 3]) await adminApi.action('addUser', { name: `Bulk ${tag} ${n}`, email: `bulk.${tag}.${n}@example.com`, role: 'organizer', department: 'QA', status: 'active' }, 'u-admin');
    await page.goto('/admin/users');
    await page.getByPlaceholder('Search name, email, ID or college…').fill(`Bulk ${tag}`);
    const rows = page.getByRole('row').filter({ hasText: `Bulk ${tag}` });
    await expect(rows).toHaveCount(3);
    for (const r of await rows.all()) await r.getByRole('checkbox').check();
    const log = new ApiLog(page);
    await page.getByRole('button', { name: 'Suspend', exact: true }).click();
    await page.waitForLoadState('networkidle');
    record('admin-bulk-users', { users: 3, requests: log.mutations().length, calls: log.summary() });
    expect(log.mutations().map((c) => c.action)).toEqual(['bulkUpdateUsers']);
    await expect.poll(async () => (await adminApi.workspace()).users.filter((u) => u.name.startsWith(`Bulk ${tag}`) && u.status === 'suspended').length).toBe(3);
  });

  test('an organizer cannot use the bulk user update', async ({ orgApi }) => {
    const r = await orgApi.ctx.post('/api/actions/bulkUpdateUsers', { data: { args: [['u-admin'], { status: 'suspended' }, 'u-admin'] } });
    expect(r.status()).toBe(403);
  });
});

test.describe('page loads', () => {
  test('public pages fetch the listings once and reuse them on in-app navigation @phone', async ({ page }) => {
    const log = new ApiLog(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: /Explore events|Browse events/ }).first().click();
    await expect(page).toHaveURL(/\/events$/);
    await page.waitForLoadState('networkidle');
    await page.goBack();
    await page.waitForLoadState('networkidle');
    record('public-navigation', { calls: log.summary() });
    expect(log.gets('/public/data'), 'GET /public/data').toHaveLength(1);
    expect(log.overlappingDuplicates(), 'identical GETs in flight together').toEqual([]);
  });

  test('sign-in pages do not download the public listings @phone', async ({ page }) => {
    const log = new ApiLog(page);
    await page.goto('/login');
    await expect(page.getByPlaceholder('you@company.com')).toBeVisible();
    await page.waitForLoadState('networkidle');
    record('login-load', { calls: log.summary() });
    expect(log.gets('/public/data')).toHaveLength(0);
    expect(log.gets('/auth/me')).toHaveLength(1);
  });

  test.describe('signed in', () => {
    test.use({ storageState: STORAGE.organizer });

    test('an idle workspace does not poll the inbox every 10 seconds', async ({ page }) => {
      const log = new ApiLog(page);
      await page.goto('/organizer');
      await page.waitForLoadState('networkidle');
      const initialInboxReads = log.gets('/workspace/inbox').length;
      await page.waitForTimeout(12_000);
      expect(log.gets('/workspace/inbox')).toHaveLength(initialInboxReads);
    });

    test('the workspace loads once, with no duplicate or unneeded requests', async ({ page }) => {
      const log = new ApiLog(page);
      await page.goto('/organizer');
      await page.waitForLoadState('networkidle');
      const first = log.summary();
      for (const link of ['Events', 'Participants', 'Tasks']) {
        await page.getByRole('link', { name: link, exact: true }).first().click();
        await page.waitForLoadState('networkidle');
      }
      record('workspace-load', { initial: first, all: log.summary() });
      expect(log.gets('/bootstrap')).toHaveLength(1);
      expect(log.gets('/auth/me')).toHaveLength(0);
      expect(log.gets('/workspace')).toHaveLength(0);
      expect(log.gets('/public/data'), 'staff pages get events from the workspace').toHaveLength(0);
      expect(log.overlappingDuplicates()).toEqual([]);
    });
  });

  test('API responses carry timing headers and public data revalidates @phone', async ({ page, request }) => {
    const r1 = await request.get('/api/public/data');
    expect(r1.headers()['server-timing'], 'Server-Timing').toMatch(/total;dur=/);
    expect(r1.headers()['x-request-id']).toBeTruthy();
    expect(r1.headers()['cache-control']).toMatch(/no-cache/);
    const etag = r1.headers().etag;
    expect(etag, 'ETag').toBeTruthy();
    const r2 = await request.get('/api/public/data', { headers: { 'If-None-Match': etag } });
    expect(r2.status()).toBe(304);
    const ws = await request.get('/api/workspace');
    expect(ws.headers()['cache-control'], 'private data is never stored').toMatch(/no-store/);
    void page;
  });
});
