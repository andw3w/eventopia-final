import { test, expect, seedEvent, uniq, isoDay } from './support/fixtures';

/**
 * Server contracts behind the request optimisations (docs/BACKEND.md → "Bulk actions", "Idempotency",
 * "Activity log", "Caching & delivery"). These run against the mock backend; a production backend must pass the same.
 */
test.describe('api contracts', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'API-level, once is enough'); });

  test('a repeated action with the same Idempotency-Key is applied once', async ({ orgApi }) => {
    const { event } = await seedEvent(orgApi);
    const key = `test-${uniq()}-${uniq()}`;
    const body = { data: { args: [{ eventId: event.id, title: `Idem ${key}`, priority: 'low', deadline: isoDay(5), status: 'todo', assigneeId: '' }, orgApi.userId], result: null }, headers: { 'Idempotency-Key': key } };
    const a = await orgApi.ctx.post('/api/actions/saveTask', body);
    const b = await orgApi.ctx.post('/api/actions/saveTask', body);
    expect(a.status()).toBe(200);
    expect(b.status()).toBe(200);
    expect(b.headers()['idempotent-replayed']).toBe('true');
    const tasks = (await orgApi.workspace()).tasks.filter((t) => t.title === `Idem ${key}`);
    expect(tasks).toHaveLength(1);
    // Same key, different request: refused rather than silently answered with the first result.
    const c = await orgApi.ctx.post('/api/actions/saveTask', { ...body, data: { ...body.data, args: [{ ...body.data.args[0] as object, title: 'Other' }, orgApi.userId] } });
    expect(c.status()).toBe(422);
  });

  test('bulk actions are all-or-nothing', async ({ orgApi }) => {
    const { event } = await seedEvent(orgApi);
    const before = (await orgApi.workspace()).tables.filter((t) => t.eventId === event.id).length;
    const bad = await orgApi.ctx.post('/api/actions/addTablesBatch', { data: { args: [event.id, [{ shape: 'round', x: 30, y: 30 }, { shape: 'nope', x: 40, y: 40 }]] } });
    expect(bad.status()).toBe(400);
    expect((await orgApi.workspace()).tables.filter((t) => t.eventId === event.id)).toHaveLength(before);

    const badTasks = await orgApi.ctx.post('/api/actions/createTasksBatch', { data: { args: [event.id, [{ title: 'ok', priority: 'low', deadline: isoDay(3), status: 'todo', assigneeId: '' }, { title: '', priority: 'low', deadline: isoDay(3) }], orgApi.userId] } });
    expect(badTasks.status()).toBe(400);
    expect((await orgApi.workspace()).tasks.filter((t) => t.eventId === event.id && t.title === 'ok')).toHaveLength(0);

    // A valid batch keeps the ids the browser generated (later edits from the browser must reach the same records).
    const browserId = () => `t-${(Math.random().toString(36).slice(2) + '0000000000').slice(0, 10)}`;
    const ids = [browserId(), browserId()];
    const ok = await orgApi.ctx.post('/api/actions/addTablesBatch', { data: { args: [event.id, [{ shape: 'round', x: 30, y: 30 }, { shape: 'long', x: 60, y: 40 }]], result: ids } });
    expect(ok.status()).toBe(200);
    const tables = (await orgApi.workspace()).tables.filter((t) => t.eventId === event.id);
    expect(tables.map((t) => t.id)).toEqual(expect.arrayContaining(ids));
  });

  test('bulk user changes: admins only, never their own account, actor taken from the session', async ({ adminApi, orgApi }) => {
    const tag = uniq();
    await adminApi.action('addUser', { name: `Actor ${tag}`, email: `actor.${tag}@example.com`, role: 'organizer', department: 'QA', status: 'active' }, adminApi.userId);
    const target = (await adminApi.workspace()).users.find((u) => u.name === `Actor ${tag}`)!;
    expect((await orgApi.ctx.post('/api/actions/bulkUpdateUsers', { data: { args: [[target.id], { status: 'suspended' }, adminApi.userId] } })).status()).toBe(403);
    // A spoofed actor id: the server uses the signed-in admin, so "skip yourself" still protects the admin's account.
    const r = await adminApi.ctx.post('/api/actions/bulkUpdateUsers', { data: { args: [[target.id, adminApi.userId], { status: 'suspended' }, 'u-someone-else'] } });
    expect(r.status()).toBe(200);
    const users = (await adminApi.workspace()).users;
    expect(users.find((u) => u.id === target.id)?.status).toBe('suspended');
    expect(users.find((u) => u.id === adminApi.userId)?.status).toBe('active');
    // Only the status can change in bulk.
    expect((await adminApi.ctx.post('/api/actions/bulkUpdateUsers', { data: { args: [[target.id], { role: 'admin' }, adminApi.userId] } })).status()).toBe(400);
    await adminApi.action('bulkUpdateUsers', [target.id], { status: 'active' }, adminApi.userId);
  });

  test('an organizer can only edit their own profile fields', async ({ orgApi, adminApi }) => {
    const tag = uniq();
    await adminApi.action('addUser', { name: `Other ${tag}`, email: `other.${tag}@example.com`, role: 'organizer', department: 'QA', status: 'active' }, adminApi.userId);
    const other = (await adminApi.workspace()).users.find((u) => u.name === `Other ${tag}`)!;
    expect((await orgApi.ctx.post('/api/actions/updateUser', { data: { args: [other.id, { status: 'suspended' }] } })).status()).toBe(403);
    expect((await orgApi.ctx.post('/api/actions/updateUser', { data: { args: [orgApi.userId, { role: 'admin' }] } })).status()).toBe(403);
    expect((await orgApi.ctx.post('/api/actions/updateUser', { data: { args: [orgApi.userId, { bio: 'Hello' }] } })).status()).toBe(200);
  });

  test('the activity log pages with a stable cursor', async ({ adminApi }) => {
    const first = await (await adminApi.ctx.get('/api/workspace/activity?limit=5')).json();
    expect(first.items.length).toBeLessThanOrEqual(5);
    expect(typeof first.total).toBe('number');
    if (first.nextCursor) {
      const second = await (await adminApi.ctx.get(`/api/workspace/activity?limit=5&cursor=${first.nextCursor}`)).json();
      const ids = new Set(first.items.map((a: { id: string }) => a.id));
      expect(second.items.some((a: { id: string }) => ids.has(a.id)), 'no overlap between pages').toBe(false);
      expect(second.items[0].createdAt <= first.items[first.items.length - 1].createdAt).toBe(true);
    }
    const typed = await (await adminApi.ctx.get('/api/workspace/activity?type=user&limit=100')).json();
    expect(typed.items.every((a: { type: string }) => a.type === 'user')).toBe(true);
  });

  test('responses are compressed, timed and carry a request id; private data is never stored', async ({ orgApi }) => {
    const ws = await orgApi.ctx.get('/api/workspace', { headers: { 'Accept-Encoding': 'gzip, br', 'X-Request-Id': 'trace-12345678' } });
    expect(ws.headers()['cache-control']).toBe('no-store');
    expect(ws.headers()['content-encoding']).toBe('br');
    expect(ws.headers()['x-request-id']).toBe('trace-12345678');
    expect(ws.headers()['server-timing']).toMatch(/app;dur=[\d.]+, ser;dur=[\d.]+, enc;dur=[\d.]+, total;dur=[\d.]+/);
    const me = await orgApi.ctx.get('/api/auth/me');
    expect(me.headers()['cache-control']).toBe('no-store');
    // Request ids that aren't sane are replaced (never echoed into logs as-is).
    const odd = await orgApi.ctx.get('/api/auth/me', { headers: { 'X-Request-Id': 'bad id <script>' } });
    expect(odd.headers()['x-request-id']).toMatch(/^[a-f0-9]{16}$/);
  });
});
