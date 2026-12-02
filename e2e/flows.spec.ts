import { test, expect, STORAGE, uniq, seedEvent, rsvpTokens, apiAs } from './support/fixtures';

/**
 * The main journeys, end to end, the way people actually use the site:
 *   organizer creates an event → a visitor applies → organizer approves → guest RSVPs → guest page → check-in,
 *   inviting guests directly, and the admin reviewing a new organizer.
 * Each test makes its own event, so they can run in any order (and in parallel).
 */

test.describe('organizer', () => {
  test.use({ storageState: STORAGE.organizer });

  test('phone workspace uses a top navigation drawer instead of a bottom bar @phone', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 768, 'This navigation check targets phone layouts.');
    await page.goto('/organizer');
    await expect(page.locator('nav[aria-label="Primary"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const navigation = page.getByRole('dialog', { name: 'Mobile navigation' });
    await expect(navigation).toBeVisible();
    const box = await navigation.boundingBox();
    expect(box?.height).toBeGreaterThan((page.viewportSize()?.height ?? 0) * 0.9);
    await navigation.getByRole('link', { name: 'Schedule & speakers' }).click();
    await expect(page).toHaveURL(/\/organizer\/schedule$/);
    await expect(navigation).toBeHidden();
  });

  test('the AI Concierge renders bold Markdown without exposing its markers', async ({ page }) => {
    await page.route('**/api/assistant/chat', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ reply: 'Use the **Events** page to create an event.' }),
    }));
    await page.goto('/organizer');
    await page.getByTestId('concierge-btn').click();
    const concierge = page.getByRole('dialog', { name: 'AI Event Concierge' });
    await expect(concierge).toContainText('What would you like to work on: events, approvals, attendance, schedules, venues, or budgets?');
    for (const topic of ['Events', 'Approvals', 'Attendance', 'Schedules', 'Venues', 'Budgets']) {
      await expect(concierge.getByRole('button', { name: topic, exact: true })).toBeVisible();
    }
    await concierge.getByRole('textbox', { name: 'Message the concierge' }).fill('Where do I create an event?');
    await concierge.getByRole('button', { name: 'Send' }).click();
    await expect(concierge.getByText('Use the Events page to create an event.')).toBeVisible();
    await expect(concierge.locator('strong')).toHaveText('Events');
    await expect(concierge).not.toContainText('**');
  });

  test('the wizard warns as soon as capacity goes past what the venue holds @phone', async ({ page }) => {
    const venueName = `Garden Room ${uniq()}`;
    await page.goto('/organizer/events/new');
    await expect(page.locator('h1').first()).toContainText('Create your next event');
    await page.getByLabel('Title').first().fill(`Capacity Check ${uniq()}`);
    await page.getByRole('button', { name: 'Design', exact: true }).click();
    await page.getByPlaceholder('What will guests experience?', { exact: false }).fill('Checking the capacity reminder against a small venue.');
    await page.getByTestId('wizard-next').click();
    await page.getByRole('button', { name: 'Add a venue' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#vf-name').fill(venueName);
    await dialog.locator('#vf-b').fill('Garden Wing');
    await dialog.locator('#vf-c').fill('120');
    await dialog.getByRole('button', { name: 'Add venue' }).click();
    await expect(dialog).toBeHidden();
    await page.getByTestId('wizard-next').click();

    const capacity = page.getByTestId('wizard-capacity');
    const field = page.locator('.field').filter({ has: capacity });
    // Over the venue: flagged straight away, without pressing Next, with a one-click fix.
    await capacity.fill('249');
    await expect(field.getByRole('alert')).toHaveText('Over by 129 · venue holds 120');
    await expect(capacity).toHaveAttribute('aria-invalid', 'true');
    await field.getByRole('button', { name: 'Use 120' }).click();
    await expect(capacity).toHaveValue('120');
    await expect(field.getByRole('alert')).toHaveCount(0);
    // Exactly full: a short amber note that doesn't block.
    await expect(field.getByRole('status')).toHaveText('Venue full · 120 seats');
    // Below: just the quiet hint — no reminder when there are seats to spare.
    await capacity.fill('110');
    await expect(field.getByRole('status')).toHaveCount(0);
    await expect(field).toContainText('Venue holds 120');
    // Back on the venue step, a venue that's too small says so.
    await capacity.fill('249');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('button', { name: new RegExp(venueName) })).toContainText('Too small for 249');
  });

  test('a schedule slot picks a venue and flags a capacity the venue can’t hold @phone', async ({ page, orgApi }) => {
    const { event, venue } = await seedEvent(orgApi);
    await page.goto(`/organizer/schedule?event=${event.id}`);
    await page.getByTestId('add-slot').click();
    const dialog = page.getByRole('dialog', { name: 'Add slot' });
    const venuePick = dialog.getByTestId('slot-venue');
    await expect(venuePick).toHaveValue(venue.id);
    await expect(dialog.locator('label').filter({ hasText: /^Venue/ })).toHaveCount(1);
    await expect(dialog.locator('label').filter({ hasText: /^Room/ })).toHaveCount(0);
    // A brand-new agenda shows the default track rather than "+ New track…".
    await expect(dialog.getByRole('combobox').first()).toHaveValue('Main Stage');

    const capacity = dialog.getByTestId('slot-capacity');
    const field = dialog.locator('.field').filter({ has: page.getByTestId('slot-capacity') });
    await expect(field).toContainText('Venue holds 300');
    await capacity.fill('1203');
    await expect(field.getByRole('alert')).toHaveText('Over by 903 · venue holds 300');
    await field.getByRole('button', { name: 'Use 300' }).click();
    await expect(capacity).toHaveValue('300');
    await expect(field.getByRole('status')).toHaveText('Venue full · 300 seats');
    await capacity.fill('150');
    await expect(field.getByRole('alert')).toHaveCount(0);
    await expect(field.getByRole('status')).toHaveCount(0);
  });

  test('creates and publishes an event with the wizard, adding a venue on the way @phone', async ({ page, orgApi }) => {
    const title = `Northwind Launch ${uniq()}`;
    const venueName = `Harbour Ballroom ${uniq()}`;
    await page.goto('/organizer/events/new');

    // Step 1 — basics
    await page.getByLabel('Title').first().fill(title);
    await page.getByRole('button', { name: 'Design', exact: true }).click();
    await page.getByPlaceholder('What will guests experience?', { exact: false }).fill('Launch night for the new Northwind line, with demos and partners.');
    await page.getByTestId('wizard-next').click();

    // Step 2 — add a venue without leaving the wizard
    await page.getByRole('button', { name: 'Add a venue' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#vf-name').fill(venueName);
    await dialog.locator('#vf-b').fill('Harbour Hotel');
    await dialog.locator('#vf-c').fill('300');
    await dialog.getByRole('button', { name: 'Add venue' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(venueName).first()).toBeVisible();
    await page.getByTestId('wizard-next').click();

    // Step 3 — capacity and prices (peso, "Free" for zero)
    const capacity = page.getByLabel('Capacity', { exact: false }).first();
    await capacity.fill('120');
    const price = page.getByLabel('Price (₱)').first();
    await price.fill('0');
    await page.getByTestId('wizard-publish').click();

    await expect(page).toHaveURL(/\/organizer\/events\/[^/]+$/);
    await expect(page.locator('h1').first()).toContainText(title);

    // Saved on the server, with the new venue.
    // (Each change is sent to the server as it happens, so give the last ones a moment to land.)
    await expect.poll(async () => {
      const w = await orgApi.workspace();
      const e = w.events.find((x) => x.title === title);
      return e && { status: e.status, maxParticipants: e.maxParticipants, venue: w.venues.find((v) => v.id === e.venueId)?.name };
    }).toEqual({ status: 'published', maxParticipants: 120, venue: venueName });
    const ws = await orgApi.workspace();
    const ev = ws.events.find((e) => e.title === title)!;

    // Visible to the public.
    await page.goto(`/events/${ev.slug}`);
    await expect(page.locator('h1').first()).toContainText(title);
  });

  test('visitor applies → organizer approves → guest RSVPs → guest page → checked in at the door', async ({ page, browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { prices: { general: 0, vip: 2500 } });
    const name = 'Amelia Cruz';
    const email = `amelia.${uniq()}@example.com`;

    // 1. A visitor (no account) applies from the public event page.
    const visitor = await browser.newContext();
    const v = await visitor.newPage();
    await v.goto(`/events/${event.slug}`);
    await v.getByRole('link', { name: /Apply/ }).first().click();
    await expect(v).toHaveURL(new RegExp(`/events/${event.slug}/apply$`));
    await v.getByPlaceholder('e.g. Amelia Cruz').fill(name);
    await v.getByPlaceholder('you@example.com').fill(email);
    await v.getByPlaceholder('e.g. Cruz & Co.').fill('Cruz & Co.');
    await v.getByRole('button', { name: 'Continue' }).click();
    await expect(v.getByTestId('ap-tier-vip')).toContainText('₱2,500');
    await v.getByTestId('ap-tier-vip').click();
    await v.getByRole('button', { name: 'Continue' }).click();
    await v.locator('form input[type=checkbox]').check();
    await v.getByTestId('apply-submit').click();
    const reference = (await v.getByTestId('apply-reference').textContent())!.trim();
    expect(reference).toMatch(/^[A-Z]+-[A-Z0-9]+$/);

    // 2. They can look up their status with the reference.
    await v.goto('/status');
    await v.locator('#st-ref').fill(reference);
    await v.locator('#st-email').fill(email);
    await v.getByRole('button', { name: 'Check status' }).click();
    await expect(v.getByTestId('status-result')).toContainText(event.title);

    // 3. The organizer approves it.
    await page.goto(`/organizer/applications?event=${event.id}`);
    const row = page.locator('li, tr').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: 'Approve', exact: true }) });
    await row.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText(/approved|invit/i).first()).toBeVisible();

    // The issued ticket is valid, but it cannot admit a guest until they accept the RSVP.
    const invitedWs = await orgApi.workspace();
    const invitedGuestId = invitedWs.users.find((u) => u.email === email)?.id;
    const invitedReg = invitedWs.registrations.find((r) => r.eventId === event.id && r.userId === invitedGuestId)!;
    await page.goto(`/organizer/tickets?event=${event.id}`);
    await expect(page.getByText('No confirmed passes yet')).toBeVisible();
    await page.goto(`/organizer/scanner?event=${event.id}`);
    await page.getByRole('tab', { name: 'Enter code' }).click();
    const invitedCode = page.getByLabel('Pass code');
    await invitedCode.fill(invitedReg.ticketCode);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByTestId('scan-result')).toContainText('RSVP not confirmed');
    await expect(page.getByTestId('scan-result')).toContainText('accept the RSVP from their invitation email');

    // 4. The guest opens the RSVP link from their email and accepts.
    const token = (await rsvpTokens(orgApi, [email]))[email];
    await v.goto(`/rsvp/${token}`);
    await expect(v.locator('h1').first()).toContainText(event.title);
    await v.getByRole('button', { name: 'Joyfully accept' }).click();
    await expect(v.getByText('You’re on the guest list.')).toBeVisible();

    // 5. Their event page shows the pass.
    await v.getByRole('button', { name: 'Open my event page' }).click();
    await expect(v).toHaveURL(new RegExp(`/guest/${token}$`));
    await expect(v.locator('h1').first()).toContainText(event.title);
    await expect(v.getByText('Show my pass')).toBeVisible();
    await visitor.close();

    // 6. Door check-in by pass code: admitted once, flagged the second time.
    const ws = await orgApi.workspace();
    const guestId = ws.users.find((u) => u.email === email)?.id;
    const reg = ws.registrations.find((r) => r.eventId === event.id && r.userId === guestId)!;
    expect(reg, 'registration for the guest').toBeTruthy();
    expect(reg).toMatchObject({ status: 'approved', rsvp: 'accepted', tier: 'vip' });
    expect(reg.ticketCode).toBeTruthy();
    await page.goto(`/organizer/tickets?event=${event.id}`);
    await expect(page.getByText(reg.ticketCode)).toBeVisible();
    await page.goto(`/organizer/scanner?event=${event.id}`);
    await page.getByRole('tab', { name: 'Enter code' }).click();
    const code = page.getByLabel('Pass code');
    await code.fill(reg.ticketCode);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByTestId('scan-result')).toContainText('Verified · Admitted');
    await code.fill(reg.ticketCode);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByTestId('scan-result')).toContainText('Already checked in');

    const after = (await orgApi.workspace()).registrations.find((r) => r.id === reg.id)!;
    expect(after.checkedInAt).toBeTruthy();
  });

  test('a guest acceptance appears in the open scanner arrivals and their pass scans', async ({ page, browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const name = 'Quick RSVP Guest';
    const email = `quick.rsvp.${uniq()}@example.com`;
    await orgApi.action('inviteGuests', event.id, [{ name, email }], orgApi.userId);
    const token = (await rsvpTokens(orgApi, [email]))[email];
    const ws = await orgApi.workspace();
    const guestId = ws.users.find((u) => u.email === email)?.id;
    const reg = ws.registrations.find((r) => r.eventId === event.id && r.userId === guestId)!;

    await page.goto(`/organizer/scanner?event=${event.id}`);
    const arrivals = page.getByTestId('arriving-guests');
    await expect(arrivals).toContainText('0 waiting');

    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    await guestPage.goto(`/rsvp/${token}`);
    await guestPage.getByRole('button', { name: 'Joyfully accept' }).click();
    await expect(guestPage.getByText('You’re on the guest list.')).toBeVisible();
    await expect.poll(async () => (await orgApi.workspace()).registrations.find((r) => r.id === reg.id)?.rsvp).toBe('accepted');

    await expect(arrivals).toContainText(name, { timeout: 10_000 });
    await expect(arrivals).toContainText('1 waiting');
    await page.getByRole('tab', { name: 'Enter code' }).click();
    await page.getByLabel('Pass code').fill(reg.ticketCode);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByTestId('scan-result')).toContainText('Verified · Admitted');
    await guestContext.close();
  });

  test('invites a guest directly; the guest declines, then accepts after all', async ({ page, browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const email = `sam.lee.${uniq()}@example.com`;

    await page.goto(`/organizer/invitations?event=${event.id}`);
    await page.getByRole('button', { name: 'Invite guests' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('#inv-n-0').fill('Sam Lee');
    await dialog.locator('#inv-e-0').fill(email);
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('1 email sent.')).toBeVisible();
    await expect(page.getByText('Sam Lee').first()).toBeVisible();
    await expect(page.getByText(/email sent/).first()).toBeVisible();

    const token = (await rsvpTokens(orgApi, [email]))[email];
    const guest = await browser.newContext();
    const g = await guest.newPage();
    await g.goto(`/rsvp/${token}`);
    await g.getByRole('button', { name: 'Regretfully decline' }).click();
    await g.getByRole('dialog').getByRole('button', { name: /decline/i }).last().click();
    await expect(g.getByText('We’ll miss you.')).toBeVisible();
    await g.getByRole('button', { name: 'Accept after all' }).click();
    await expect(g.getByText('You’re on the guest list.')).toBeVisible();
    await guest.close();

    const ws = await orgApi.workspace();
    const guestId = ws.users.find((u) => u.email === email)?.id;
    const inv = ws.invitations.find((i) => i.eventId === event.id && i.guestId === guestId);
    expect(inv?.response).toBe('accepted');
  });

  test('guest messages are saved to the organizer inbox and trigger a live alert', async ({ page, browser, orgApi }) => {
    const { event } = await seedEvent(orgApi);
    await page.goto('/organizer');
    const bell = page.getByTestId('bell');
    const unreadBefore = Number((await bell.getAttribute('aria-label'))?.match(/(\d+) unread/)?.[1] ?? 0);

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    const message = `Question for the host ${uniq()}`;
    await guest.goto(`/events/${event.slug}`);
    await guest.getByRole('button', { name: 'Contact the host' }).click();
    const dialog = guest.getByRole('dialog', { name: 'Contact the host' });
    await dialog.getByLabel('Your name').fill('Jordan Guest');
    await dialog.getByLabel('Your email').fill('jordan.guest@example.com');
    await dialog.getByLabel('Message').fill(message);
    await dialog.getByRole('button', { name: 'Send message' }).click();
    await expect(dialog).toBeHidden();
    await expect(guest.getByText('Message sent to the host')).toBeVisible();

    const workspace = await orgApi.workspace();
    const saved = workspace.inboxMessages.find((entry) => entry.message === message);
    expect(saved).toMatchObject({
      eventId: event.id,
      organizerId: orgApi.userId,
      senderName: 'Jordan Guest',
      senderEmail: 'jordan.guest@example.com',
    });
    expect(workspace.notifications).toContainEqual(expect.objectContaining({
      userId: orgApi.userId,
      type: 'message',
      link: `/organizer/inbox?message=${saved!.id}`,
    }));

    await expect.poll(async () => {
      const label = await bell.getAttribute('aria-label');
      return Number(label?.match(/(\d+) unread/)?.[1] ?? 0);
    }).toBeGreaterThan(unreadBefore);
    await page.goto(`/organizer/inbox?message=${saved!.id}`);
    await expect(page.getByTestId('inbox-message')).toHaveText(message);
    await expect(page.getByRole('link', { name: 'jordan.guest@example.com' })).toHaveAttribute('href', /^mailto:/);
    await expect.poll(async () => (await orgApi.workspace()).inboxMessages.find((entry) => entry.id === saved!.id)?.readAt).toBeTruthy();
    await guestContext.close();
  });

  test('organizer releases a certificate to selected participants by email', async ({ page, browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const firstEmail = `certificate.one.${uniq()}@example.com`;
    const secondEmail = `certificate.two.${uniq()}@example.com`;
    await orgApi.action('inviteGuests', event.id, [
      { name: 'Certificate One', email: firstEmail },
      { name: 'Certificate Two', email: secondEmail },
    ], orgApi.userId);
    const tokens = await rsvpTokens(orgApi, [firstEmail, secondEmail]);
    await orgApi.action('respondInvitation', tokens[firstEmail], 'accepted');
    await orgApi.action('respondInvitation', tokens[secondEmail], 'accepted');
    let workspace = await orgApi.workspace();
    for (const email of [firstEmail, secondEmail]) {
      const guestId = workspace.users.find((user) => user.email === email)?.id;
      const registration = workspace.registrations.find((row) => row.eventId === event.id && row.userId === guestId)!;
      await orgApi.action('checkIn', registration.id, 'list', orgApi.userId);
    }
    await orgApi.action('saveCertificateTemplate', {
      eventId: event.id, title: 'Certificate of Attendance', subtitle: 'Presented to', body: 'For attending',
      signatory1: 'Olivia Santos', signatory1Title: 'Organizer', signatory2: '', signatory2Title: '',
      style: 'classic', requireEvaluation: false,
    }, orgApi.userId);

    await page.goto(`/organizer/certificates?event=${event.id}`);
    await page.getByRole('tab', { name: /Recipients/ }).click();
    await page.getByRole('row').filter({ hasText: 'Certificate One' }).getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Release & email' }).click();
    await expect(page.getByText('Released to 1 participant(s)')).toBeVisible();

    workspace = await orgApi.workspace();
    const firstRegistration = workspace.registrations.find((row) => row.eventId === event.id && row.userId === workspace.users.find((u) => u.email === firstEmail)?.id)!;
    const secondRegistration = workspace.registrations.find((row) => row.eventId === event.id && row.userId === workspace.users.find((u) => u.email === secondEmail)?.id)!;
    const mail = workspace.outbox.find((message) => message.kind === 'certificate' && message.registrationId === firstRegistration.id);
    expect(mail).toMatchObject({ to: firstEmail, deliveryStatus: 'sent' });
    expect(mail?.link).toMatch(/^\/guest\//);
    expect(workspace.outbox.some((message) => message.kind === 'certificate' && message.registrationId === secondRegistration.id)).toBe(false);
    expect(workspace.certificateTemplates.find((template) => template.eventId === event.id)?.releasedRegistrationIds).toContain(firstRegistration.id);

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await guest.goto(mail!.link);
    await guest.getByRole('tab', { name: 'Feedback & certificate' }).click();
    await expect(guest.getByRole('button', { name: 'Download certificate' })).toBeVisible();
    await guestContext.close();
  });

  test('checked-in guests can submit built-in feedback and notify the organizer by email', async ({ browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const email = `feedback.${uniq()}@example.com`;
    await orgApi.action('inviteGuests', event.id, [{ name: 'Feedback Guest', email }], orgApi.userId);
    const token = (await rsvpTokens(orgApi, [email]))[email];
    await orgApi.action('respondInvitation', token, 'accepted');
    let workspace = await orgApi.workspace();
    const guestId = workspace.users.find((user) => user.email === email)?.id;
    const registration = workspace.registrations.find((row) => row.eventId === event.id && row.userId === guestId)!;
    await orgApi.action('checkIn', registration.id, 'list', orgApi.userId);

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await guest.goto(`/guest/${token}`);
    await guest.getByRole('tab', { name: 'Feedback & certificate' }).click();
    await expect(guest.getByRole('radiogroup', { name: 'How was your overall experience?' })).toBeVisible();
    await guest.getByRole('radio', { name: '5 stars' }).click();
    await guest.getByLabel('What did you enjoy, or what could we improve?').fill('The event was well organized.');
    await guest.getByRole('button', { name: 'Submit evaluation' }).click();
    await expect(guest.getByText('Thank you — your feedback was sent.')).toBeVisible();

    workspace = await orgApi.workspace();
    const response = workspace.evaluationResponses.find((item) => item.eventId === event.id && item.userId === guestId);
    expect(response?.answers).toMatchObject({ 'overall-rating': 5, 'guest-comment': 'The event was well organized.' });
    expect(workspace.notifications).toContainEqual(expect.objectContaining({
      userId: orgApi.userId, type: 'evaluation', link: `/organizer/evaluations?event=${event.id}`,
    }));
    expect(workspace.outbox).toContainEqual(expect.objectContaining({
      kind: 'evaluation_response', to: 'organizer@eventopia.test', registrationId: registration.id, deliveryStatus: 'sent',
    }));
    await guestContext.close();
  });

  test('revoked invitations disappear from every list but remain in history', async ({ page, orgApi }) => {
    const { event } = await seedEvent(orgApi, { access: 'invite' });
    const name = `Revoked Guest ${uniq()}`;
    const email = `revoked.${uniq()}@example.com`;

    await page.goto(`/organizer/invitations?event=${event.id}`);
    await page.getByRole('button', { name: 'Invite guests' }).first().click();
    const inviteDialog = page.getByRole('dialog');
    await inviteDialog.locator('#inv-n-0').fill(name);
    await inviteDialog.locator('#inv-e-0').fill(email);
    await inviteDialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(inviteDialog).toBeHidden();

    await expect.poll(async () => {
      const ws = await orgApi.workspace();
      const guest = ws.users.find((user) => user.email === email);
      return ws.invitations.some((inv) => inv.eventId === event.id && inv.guestId === guest?.id);
    }).toBeTruthy();

    await page.getByRole('button', { name: `Revoke ${name}’s invitation` }).click();
    const confirmDialog = page.getByRole('dialog');
    await confirmDialog.getByRole('button', { name: 'Revoke', exact: true }).click();
    await expect(page.getByText(email)).toHaveCount(0);
    await page.getByRole('button', { name: /Expired/ }).click();
    await expect(page.getByText(email)).toHaveCount(0);

    await expect.poll(async () => {
      const ws = await orgApi.workspace();
      const guest = ws.users.find((user) => user.email === email);
      return ws.invitations.find((inv) => inv.eventId === event.id && inv.guestId === guest?.id)?.revokedAt;
    }).toBeTruthy();
  });
});

test.describe('admin', () => {
  test.use({ storageState: STORAGE.admin });

  test('approves a newly registered organizer', async ({ page, request, baseURL }) => {
    const name = `Paula Reyes ${uniq()}`;
    const email = `paula.${uniq()}@example.com`;
    const reg = await request.post('/api/auth/register', { data: { name, email, password: 'Launch2026!', company: 'Reyes Events' } });
    expect(reg.ok()).toBeTruthy();

    await page.goto('/admin/organizers');
    const row = page.locator('tr, li').filter({ hasText: name });
    await expect(row.first()).toContainText('Awaiting review');
    await row.first().getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText(`${name} approved`)).toBeVisible();

    const admin = await apiAs(baseURL!, 'admin');
    expect((await admin.workspace()).users.find((u) => u.email === email)?.review).toBe('approved');
    await admin.ctx.dispose();
  });
});
