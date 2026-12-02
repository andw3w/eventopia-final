import { test as base, expect, request as pwRequest, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Shared helpers for every spec.
 *  • `page` fails the test on any uncaught page error or console error (opt out per message with `allowConsole`).
 *  • `orgApi` / `adminApi` talk to the test backend as the seeded organizer / admin, to set up data quickly.
 *  • `seed` creates a venue + event (and guests) with unique names, so parallel tests never collide.
 */

export const ACCOUNTS = {
  organizer: { id: 'u-organizer', email: 'organizer@eventopia.test', password: 'Organizer#2026', name: 'Olivia Santos', home: '/organizer' },
  admin: { id: 'u-admin', email: 'admin@eventopia.test', password: 'Admin#2026', name: 'Adrian Cruz', home: '/admin' },
} as const;
export type Role = keyof typeof ACCOUNTS;

export const STORAGE = { organizer: 'e2e/.output/auth/organizer.json', admin: 'e2e/.output/auth/admin.json' } as const;

/** A short unique suffix for names created by a test. */
export const uniq = () => `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
/** YYYY-MM-DD, `days` from today. */
export const isoDay = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };

/** A signed-in API client for the test backend. */
export class Api {
  constructor(readonly ctx: APIRequestContext, readonly userId: string) {}
  async action(name: string, ...args: unknown[]) {
    const r = await this.ctx.post(`/api/actions/${name}`, { data: { args } });
    expect(r.ok(), `action ${name} → ${r.status()} ${await r.text()}`).toBeTruthy();
  }
  async workspace(): Promise<Workspace> {
    const r = await this.ctx.get('/api/workspace');
    expect(r.ok(), `GET /workspace → ${r.status()}`).toBeTruthy();
    return r.json();
  }
}
// The workspace payload, loosely typed (the app's own types live in src/types).
type Rec = Record<string, any> & { id: string };
export interface Workspace { users: Rec[]; events: Rec[]; venues: Rec[]; registrations: Rec[]; invitations: Rec[]; outbox: Rec[]; tables: Rec[]; [k: string]: Rec[] }

export async function apiAs(baseURL: string, role: Role) {
  const ctx = await pwRequest.newContext({ baseURL });
  const a = ACCOUNTS[role];
  const r = await ctx.post('/api/auth/login', { data: { email: a.email, password: a.password, remember: true } });
  expect(r.ok(), `login ${role} → ${r.status()}`).toBeTruthy();
  return new Api(ctx, a.id);
}

export interface SeedOptions { title?: string; access?: 'application' | 'invite'; prices?: { general?: number; vip?: number }; status?: 'published' | 'draft'; capacity?: number; category?: string }
export interface Seeded { event: Rec; venue: Rec }

/** Create a venue and an event owned by the organizer. Returns the records as the server stored them. */
export async function seedEvent(api: Api, o: SeedOptions = {}): Promise<Seeded> {
  const id = uniq();
  const venueName = `Hall ${id}`;
  await api.action('saveVenue', { name: venueName, building: 'Test Centre', location: 'Level 2', type: 'Function Hall', capacity: 300, facilities: ['Projector'], description: '', hourlyRate: 0, status: 'available', hue: 30 }, api.userId);
  let ws = await api.workspace();
  const venue = ws.venues.find((v) => v.name === venueName)!;
  const title = o.title ?? `E2E Summit ${id}`;
  await api.action('createEvent', {
    title, description: 'An event created by the automated browser tests to check the site end to end.', category: o.category ?? 'Conferences & Conventions',
    poster: null, date: isoDay(21), startTime: '09:00', endTime: '17:00', venueId: venue.id, organizerId: api.userId, organizerName: ACCOUNTS.organizer.name,
    organizerContact: ACCOUNTS.organizer.email, maxParticipants: o.capacity ?? 120, registrationDeadline: isoDay(14), requirements: [], status: o.status ?? 'published',
    access: o.access ?? 'application', budget: 100000, budgetPlan: { Venue: 30000, Catering: 28000, 'Production/AV': 20000, Speakers: 14000, Marketing: 8000 },
    tags: ['Design'], prices: { general: o.prices?.general ?? 0, vip: o.prices?.vip ?? 2500, speaker: 0 }, vipSeats: 10,
  }, api.userId);
  ws = await api.workspace();
  const event = ws.events.find((e) => e.title === title)!;
  expect(event, 'seeded event').toBeTruthy();
  return { event, venue };
}

/** Public application (as a visitor would send it). Returns the guest's email. */
/** Invite guests and accept for them. Returns the guests' RSVP / guest-page tokens by email. */
export async function rsvpTokens(api: Api, emails: string[]) {
  const ws = await api.workspace();
  const out: Record<string, string> = {};
  for (const email of emails) {
    const m = ws.outbox.filter((x) => x.to === email && /\/(rsvp|guest)\//.test(x.link ?? '')).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    expect(m, `invitation email to ${email}`).toBeTruthy();
    out[email] = m.link.split('/').pop();
  }
  return out;
}

/** Sign in through the real form. */
export async function signIn(page: Page, role: Role) {
  const a = ACCOUNTS[role];
  await page.goto('/login');
  await page.getByPlaceholder('you@company.com').fill(a.email);
  await page.getByPlaceholder('Enter your password').fill(a.password);
  await page.locator('form button[type=submit]:visible').click();
  await expect(page).toHaveURL(new RegExp(`${a.home}(/|$)`));
}

/** The error boundary's message — no page may ever show it. */
export const CRASH_TEXT = /Something unexpected happened|Something went wrong/i;

type Fixtures = { orgApi: Api; adminApi: Api };

export const test = base.extend<Fixtures>({
  page: async ({ page }, use, info) => {
    const errors: string[] = [];
    const allowed: RegExp[] = [/Download the React DevTools/];
    (info as any)._allowConsole = (re: RegExp) => allowed.push(re);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await use(page);
    const real = errors.filter((e) => !allowed.some((re) => re.test(e)));
    expect(real, 'the page logged errors').toEqual([]);
  },
  orgApi: async ({ baseURL }, use) => { const api = await apiAs(baseURL!, 'organizer'); await use(api); await api.ctx.dispose(); },
  adminApi: async ({ baseURL }, use) => { const api = await apiAs(baseURL!, 'admin'); await use(api); await api.ctx.dispose(); },
});

/** Let a test accept specific console errors (e.g. the 401 a wrong password produces). */
export function allowConsoleErrors(re: RegExp) { (test.info() as any)._allowConsole?.(re); }

export { expect };
