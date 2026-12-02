import { test, expect, STORAGE, seedEvent, rsvpTokens, uniq, allowConsoleErrors, type Api } from './support/fixtures';

/** RSVP extras: guests' food preferences, and the admin-managed company logo on guest pages. */

async function invite(api: Api, eventId: string, name = 'Maya Reyes') {
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}.${uniq()}@example.com`;
  await api.action('inviteGuests', eventId, [{ name, email }], api.userId);
  const token = (await rsvpTokens(api, [email]))[email];
  return { email, token, name };
}
const regOf = async (api: Api, eventId: string, email: string) => {
  const ws = await api.workspace();
  const uid = ws.users.find((u) => u.email === email)?.id;
  return ws.registrations.find((r) => r.eventId === eventId && r.userId === uid)!;
};

test('new RSVP links last 24 hours', async ({ orgApi }) => {
  const { event } = await seedEvent(orgApi, { access: 'invite' });
  const { email } = await invite(orgApi, event.id, 'Nina Santos');
  const ws = await orgApi.workspace();
  const guestId = ws.users.find((u) => u.email === email)?.id;
  const registration = ws.registrations.find((r) => r.eventId === event.id && r.userId === guestId)!;
  const invitation = ws.invitations.find((i) => i.registrationId === registration.id)!;
  const invitationEmail = ws.outbox.find((message) => message.registrationId === registration.id && message.kind === 'invitation');

  expect(Date.parse(invitation.expiresAt) - Date.parse(invitation.issuedAt)).toBe(24 * 60 * 60 * 1000);
  expect(invitationEmail).toMatchObject({ to: email, deliveryStatus: 'sent' });
});

test('a staff email can also be invited as a guest', async ({ orgApi }) => {
  const { event } = await seedEvent(orgApi, { access: 'invite' });
  const ws = await orgApi.workspace();
  const organizer = ws.users.find((user) => user.id === orgApi.userId)!;

  await orgApi.action('inviteGuests', event.id, [{ name: organizer.name, email: organizer.email }], orgApi.userId);

  const updated = await orgApi.workspace();
  const guest = updated.users.find((user) => user.role === 'participant' && user.email.toLowerCase() === organizer.email.toLowerCase());
  expect(guest).toBeTruthy();
  expect(updated.registrations.some((registration) => registration.eventId === event.id && registration.userId === guest!.id)).toBe(true);
});

test.describe('food preferences', () => {
  test('a guest gives food preferences when accepting, then edits them @phone', async ({ page, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const { email, token } = await invite(orgApi, event.id);

    await page.goto(`/rsvp/${token}`);
    const form = page.getByTestId('dietary-form');
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Vegetarian' }).click();
    await form.getByRole('button', { name: 'Halal' }).click();
    await form.getByRole('button', { name: 'Peanuts' }).click();
    await form.getByLabel('Other allergies or intolerances').fill('kiwi');
    await form.getByLabel('Anything else for the kitchen?').fill('no spicy food');
    await expect(form.getByRole('button', { name: 'Vegetarian' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Joyfully accept' }).click();
    await expect(page.getByText('You’re on the guest list.')).toBeVisible();

    const summary = page.getByTestId('dietary-summary');
    await expect(summary).toContainText('Vegetarian, Halal');
    await expect(summary).toContainText('Allergies: Peanuts, kiwi');
    await expect.poll(async () => (await regOf(orgApi, event.id, email)).dietary).toMatchObject({ none: false, prefs: ['vegetarian', 'halal'], allergies: ['peanuts'], otherAllergies: 'kiwi', notes: 'no spicy food' });

    // Change of mind: vegan, no peanuts.
    await summary.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByTestId('dietary-form');
    await edit.getByRole('button', { name: 'Vegetarian' }).click();
    await edit.getByRole('button', { name: 'Halal' }).click();
    await edit.getByRole('button', { name: 'Vegan' }).click();
    await edit.getByRole('button', { name: 'Peanuts' }).click();
    await page.getByRole('button', { name: 'Save food preferences' }).click();
    await expect(page.getByTestId('dietary-summary')).toContainText('Vegan · Allergies: kiwi');
    await expect.poll(async () => (await regOf(orgApi, event.id, email)).dietary).toMatchObject({ prefs: ['vegan'], allergies: [] });

    // Their event page shows it, with a link back to edit.
    await page.goto(`/guest/${token}`);
    await expect(page.getByText('Vegan · Allergies: kiwi')).toBeVisible();
    await page.getByRole('link', { name: 'Update' }).click();
    await expect(page).toHaveURL(new RegExp(`/rsvp/${token}#food$`));
    await expect(page.getByRole('button', { name: 'Save food preferences' })).toBeVisible();
  });

  test('“No restrictions” and dietary choices exclude each other; accepting with nothing is fine', async ({ page, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const { email, token } = await invite(orgApi, event.id, 'Leo Tan');
    await page.goto(`/rsvp/${token}`);
    const form = page.getByTestId('dietary-form');
    await form.getByRole('button', { name: 'Vegan' }).click();
    await form.getByRole('button', { name: 'No restrictions' }).click();
    await expect(form.getByRole('button', { name: 'Vegan' })).toHaveAttribute('aria-pressed', 'false');
    await form.getByRole('button', { name: 'No restrictions' }).click(); // back to nothing selected
    await page.getByRole('button', { name: 'Joyfully accept' }).click();
    await expect(page.getByTestId('dietary-summary')).toContainText('None given yet');
    await expect.poll(async () => (await regOf(orgApi, event.id, email)).dietary).toBeUndefined();
  });

  test('the organizer sees food preferences per guest, as a catering summary and in the CSV', async ({ browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const a = await invite(orgApi, event.id, 'Ana Cruz');
    const b = await invite(orgApi, event.id, 'Ben Lim');
    await orgApi.action('respondInvitation', a.token, 'accepted', { none: false, prefs: ['vegetarian'], allergies: ['shellfish'], otherAllergies: '', notes: '' });
    await orgApi.action('respondInvitation', b.token, 'accepted', { none: true, prefs: [], allergies: [], otherAllergies: '', notes: 'smaller portion' });

    const ctx = await browser.newContext({ storageState: STORAGE.organizer });
    const page = await ctx.newPage();
    await page.goto(`/organizer/events/${event.id}`);
    const card = page.getByTestId('catering-card');
    await expect(card).toContainText('2 of 2 confirmed guests answered');
    await expect(card.getByRole('list', { name: 'Dietary preferences' })).toContainText('Vegetarian1');
    await expect(card.getByRole('list', { name: 'Allergies' })).toContainText('Shellfish1');
    await expect(card).toContainText('Ana Cruz · Shellfish');
    await expect(card).toContainText('“smaller portion”');

    await page.getByRole('tab', { name: /Participants/ }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export|CSV|Download/ }).first().click()]);
    const csv = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
    expect(csv).toContain('foodPreferences');
    expect(csv).toContain('Vegetarian · Allergies: Shellfish');

    await page.goto(`/organizer/invitations?event=${event.id}`);
    await expect(page.getByTestId('guest-dietary').filter({ hasText: 'Shellfish' })).toBeVisible();
    await ctx.close();
  });

  test('the server drops unknown values and over-long text', async ({ orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const g = await invite(orgApi, event.id, 'Ivy Go');
    await orgApi.action('respondInvitation', g.token, 'accepted', { none: true, prefs: ['vegan', 'carnivore', 'vegan'], allergies: ['gluten?', 'eggs'], otherAllergies: 'x'.repeat(500), notes: '' });
    const d = (await regOf(orgApi, event.id, g.email)).dietary;
    expect(d).toMatchObject({ none: false, prefs: ['vegan'], allergies: ['eggs'] });
    expect(d.otherAllergies.length).toBe(120);
  });
});

/* A tiny two-colour SVG "logo" and a dark version. */
const svg = (fill: string, text: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80"><rect width="240" height="80" rx="16" fill="${fill}"/><text x="120" y="52" font-family="Arial" font-size="34" font-weight="700" text-anchor="middle" fill="#fff">${text}</text></svg>`);

test.describe('company logo', () => {
  // The logo is one platform-wide setting: run these in order, on one project.
  test.describe.configure({ mode: 'serial' });
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'platform-wide setting — desktop project only'); });

  test('an admin uploads, customises and publishes the logo; guests see it', async ({ browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const g = await invite(orgApi, event.id, 'Rosa Diaz');

    const ctx = await browser.newContext({ storageState: STORAGE.admin });
    const page = await ctx.newPage();
    await page.goto('/admin/branding');
    await expect(page.locator('h1')).toContainText('RSVP branding');

    // A wrong file type is refused with a message.
    await page.getByTestId('logo-main-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(page.getByRole('alert').filter({ hasText: 'PNG, JPG, WebP or SVG' })).toBeVisible();

    await page.getByTestId('logo-main-input').setInputFiles({ name: 'northwind.svg', mimeType: 'image/svg+xml', buffer: svg('#7D6447', 'NORTHWIND') });
    await page.getByTestId('logo-dark-input').setInputFiles({ name: 'northwind-dark.svg', mimeType: 'image/svg+xml', buffer: svg('#CFB68F', 'NORTHWIND') });
    const preview = page.getByTestId('branding-preview');
    await expect(preview.getByTestId('company-logo-header')).toBeVisible();

    // Company name is required once there is a logo.
    await page.getByRole('button', { name: 'Publish logo' }).click();
    await expect(page.getByText('Add the company name').first()).toBeVisible();
    await page.getByLabel('Company name').fill('Northwind Hospitality');
    await page.getByRole('radiogroup', { name: 'Size' }).getByRole('radio', { name: 'Large' }).click();
    await page.getByRole('radiogroup', { name: 'Placement' }).getByRole('radio', { name: 'Both' }).click();
    await expect(preview.getByTestId('company-logo-invitation')).toBeVisible();
    await page.getByRole('button', { name: 'Publish logo' }).click();
    await expect(page.getByText('Logo published')).toBeVisible();
    await ctx.close();

    // The guest's RSVP page (fresh, signed-out browser) shows it in the top bar and on the card.
    const guest = await browser.newContext();
    const gp = await guest.newPage();
    await gp.goto(`/rsvp/${g.token}`);
    const header = gp.getByTestId('company-logo-header');
    await expect(header.getByRole('img', { name: 'Northwind Hospitality logo' }).first()).toBeVisible();
    await expect(gp.getByTestId('company-logo-invitation')).toBeVisible();
    await expect(gp.getByRole('link', { name: 'Eventopia home' })).toContainText('via');
    expect((await header.locator('img:visible').first().boundingBox())!.height).toBe(40);
    await guest.close();
  });

  test('the admin removes the logo and guest pages return to Eventopia branding', async ({ browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const g = await invite(orgApi, event.id, 'Tom Uy');
    const ctx = await browser.newContext({ storageState: STORAGE.admin });
    const page = await ctx.newPage();
    await page.goto('/admin/branding');
    await page.getByRole('button', { name: 'Remove from guest pages' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove logo' }).click();
    await expect(page.getByText('Company logo removed')).toBeVisible();
    await ctx.close();

    const guest = await browser.newContext();
    const gp = await guest.newPage();
    await gp.goto(`/rsvp/${g.token}`);
    await expect(gp.locator('h1')).toBeVisible();
    await expect(gp.getByTestId('company-logo-header')).toHaveCount(0);
    await expect(gp.getByRole('link', { name: 'Eventopia home' })).toContainText('Eventopia');
    await guest.close();
  });

  test('the server only accepts image logos, and only from admins', async ({ adminApi, orgApi }) => {
    allowConsoleErrors(/403/);
    await adminApi.action('updatePlatform', { rsvpBranding: { logo: 'javascript:alert(1)', logoDark: null, companyName: 'Evil', size: 'xl', placement: 'everywhere', plate: false, cobrand: true } }, adminApi.userId);
    const b = (await adminApi.workspace()).platform[0].rsvpBranding;
    expect(b).toMatchObject({ logo: null, size: 'md', placement: 'header' });
    const r = await orgApi.ctx.post('/api/actions/updatePlatform', { data: { args: [{ rsvpBranding: { logo: null } }, orgApi.userId] } });
    expect(r.status()).toBe(403);
  });
});
