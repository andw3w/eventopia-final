import { test, expect, STORAGE, seedEvent, uniq } from './support/fixtures';

/**
 * Wider coverage beyond the main journeys: search, filters, theme, phone navigation and layout,
 * plus regression checks for bugs that were fixed before (so they can't quietly come back).
 */

test.describe('public site', () => {
  test('uses the business-event wording', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#hero-title')).toHaveText(/Every business event,\s*intelligently managed\./);
    await expect(page.locator('#finale-title')).toHaveText(/Your next business event\s*starts here\./);
    await expect(page.locator('body')).not.toContainText(/beautifully hosted|Your next evening|Champagne Pass/i);
    await page.goto('/login');
    await expect(page.getByText('Business events,', { exact: false }).first()).toContainText('Business events, orchestrated.');
    await expect(page.locator('body')).not.toContainText('Hospitality, orchestrated');
  });

  test('the organizers section features a real event and its controls work', async ({ page, orgApi }) => {
    await seedEvent(orgApi);
    await page.goto('/');
    const section = page.locator('#organizers');
    await expect(section).toBeVisible();

    // A real, published event from the catalogue — not the empty placeholder artwork.
    const poster = section.locator('a[aria-label^="View "]').first();
    await expect(poster).toBeVisible();
    const title = (await poster.getAttribute('aria-label'))!.replace(/^View /, '');
    const href = (await poster.getAttribute('href'))!;
    expect(href).toMatch(/^\/events\/[^/]+$/);
    await expect(poster).toContainText(title);
    await expect(poster).toContainText('View event');

    // The seating chip, product facts and both calls to action are all live.
    await expect(section).toContainText('8 / 8 seated');
    await expect(section).toContainText('steps to publish');
    await expect(section.getByRole('link', { name: 'Create an organizer account' })).toHaveAttribute('href', '/signup');
    await expect(section.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', '/login');

    // And the poster opens that event.
    await page.goto(href);
    await expect(page.locator('h1').first()).toContainText(title);
  });

  test('category hover and keyboard focus show their matching original artwork', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the category image preview is shown on desktop');
    await page.goto('/');
    const categories = [
      ['Conferences & Conventions', 'category-conference.svg'],
      ['Trade Shows & Exhibitions', 'category-trade-show.svg'],
      ['Workshops & Training', 'category-workshop.svg'],
      ['Product Launches', 'category-product-launch.svg'],
      ['Team-Building & Appreciation Events', 'category-team-appreciation.svg'],
      ['Board, Shareholder & Networking Events', 'category-board-networking.svg'],
    ];
    const preview = page.locator('#categories img');
    await preview.first().scrollIntoViewIfNeeded();

    for (const [name, image] of categories) {
      const link = page.getByRole('link', { name: new RegExp(name) });
      await link.hover();
      await expect(page.locator(`#categories img[src="/images/${image}"]`).last()).toBeVisible();
    }

    await page.getByRole('link', { name: /Workshops & Training/ }).focus();
    await expect(page.locator('#categories img[src="/images/category-workshop.svg"]').last()).toBeVisible();
  });

  test('the events list finds an event by searching @phone', async ({ page, orgApi }) => {
    const { event } = await seedEvent(orgApi, { title: `Searchable Gala ${uniq()}` });
    await page.goto('/events');
    // Desktop has a sidebar search, phones a search field above the list — use whichever is on screen.
    const search = page.locator('input[type=search]').filter({ visible: true }).first();
    const card = page.getByRole('main').getByText(event.title).filter({ visible: true });
    await search.fill(event.title);
    await expect(card.first()).toBeVisible();
    await expect(page.getByRole('main').getByText(/^E2E Summit /).filter({ visible: true })).toHaveCount(0);
    await search.fill(`no such event ${uniq()}`);
    await expect(card).toHaveCount(0);
  });

  test('seats left on the public pages follow real applications', async ({ page, browser, orgApi }) => {
    const { event } = await seedEvent(orgApi, { capacity: 10 });

    // The catalogue starts with the full capacity available.
    await page.goto('/events');
    const search = page.locator('input[type=search]').filter({ visible: true }).first();
    await search.fill(event.title);
    const card = page.getByRole('main').getByRole('link', { name: event.title, exact: true });
    await expect(card).toBeVisible();
    await expect(card.locator('xpath=ancestor::article[1]')).toContainText('10 slots left');

    // A visitor applies through the public form (nobody is signed in here).
    const visitor = await browser.newContext();
    const v = await visitor.newPage();
    await v.goto(`/events/${event.slug}/apply`);
    await v.getByPlaceholder('e.g. Amelia Cruz').fill('Seat Counter');
    await v.getByPlaceholder('you@example.com').fill(`seats.${uniq()}@example.com`);
    await v.getByPlaceholder('e.g. Cruz & Co.').fill('Counting Co.');
    await v.getByRole('button', { name: 'Continue' }).click();
    await v.getByRole('button', { name: 'Continue' }).click();
    await v.locator('form input[type=checkbox]').check();
    await v.getByTestId('apply-submit').click();
    await expect(v.getByTestId('apply-reference')).toBeVisible();
    await visitor.close();

    // A fresh visitor sees one fewer seat, on both the list and the event page.
    const viewer = await browser.newContext();
    const w = await viewer.newPage();
    await w.goto('/events');
    await w.locator('input[type=search]').filter({ visible: true }).first().fill(event.title);
    const vcard = w.getByRole('main').getByRole('link', { name: event.title, exact: true });
    await expect(vcard.locator('xpath=ancestor::article[1]')).toContainText('9 slots left');
    await w.goto(`/events/${event.slug}`);
    await expect(w.getByRole('main')).toContainText('9 seats left');
    await viewer.close();
  });

  test('prices are shown in pesos and a zero price reads “Free” @phone', async ({ page, orgApi }) => {
    const { event } = await seedEvent(orgApi, { prices: { general: 0, vip: 1500 } });
    await page.goto(`/events/${event.slug}`);
    await expect(page.locator('main')).toContainText('₱1,500');
    await expect(page.locator('main')).toContainText('Free');
    await expect(page.locator('main')).not.toContainText(/\$\s?\d/);
  });

  test('public pages fit the phone screen without sideways scrolling @phone', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'phone layout check');
    for (const path of ['/', '/events', '/login', '/signup', '/status', '/guest/access', '/privacy']) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('workspace', () => {
  test.use({ storageState: STORAGE.organizer });

  test('adding a team member explains what is missing or wrong @phone', async ({ page, orgApi }) => {
    await seedEvent(orgApi);
    await page.goto('/organizer/tasks');
    await page.getByRole('button', { name: /^Team \(\d+\)$/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Event team' });
    const form = dialog.getByTestId('team-add-form');
    const name = form.getByLabel('Full name');
    const role = form.getByLabel('Role');
    const email = form.getByLabel('Email');
    const add = form.getByRole('button', { name: 'Add to team' });

    // Empty form: the button still works and every field says what it needs; focus goes to the first one.
    await add.click();
    await expect(form.getByRole('alert')).toHaveCount(3);
    await expect(form).toContainText('Enter the member’s full name.');
    await expect(form).toContainText('Add their role');
    await expect(form).toContainText('Enter an email address.');
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(form).toContainText('Fix the 3 highlighted fields');

    // Wrong values get specific messages, and they update as you type.
    await name.fill('asd123');
    await expect(form).toContainText('Use letters only');
    await email.fill('dad1awda.com');
    await expect(form).toContainText('An email needs an “@”');
    await email.fill('dad1@awda');
    await expect(form).toContainText('should look like name@company.com');

    // Fixed: the messages go away and the member is added.
    const who = `Amelia Test ${uniq().replace(/[^a-z]/gi, '').slice(0, 6) || 'Ok'}`;
    const address = `amelia.${Date.now()}@example.com`;
    await name.fill(who);
    await role.fill('Logistics lead');
    await email.fill(address);
    await expect(form.getByRole('alert')).toHaveCount(0);
    await add.click();
    await expect(dialog.getByRole('list')).toContainText(who);
    await expect(name).toHaveValue('');
    await expect(form.getByRole('alert')).toHaveCount(0);

    // The same email again (any capitalisation) is caught.
    await email.fill(address.toUpperCase());
    await email.blur();
    await expect(form).toContainText(`${who} is already on the team with this email.`);
  });

  test('the search palette (Ctrl+K) jumps to an event', async ({ page, orgApi }) => {
    const { event } = await seedEvent(orgApi, { title: `Palette Forum ${uniq()}` });
    await page.goto('/organizer');
    await expect(page.locator('h1').first()).toBeVisible();
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await palette.getByLabel('Search').fill(event.title);
    await expect(palette.getByRole('option').first()).toContainText(event.title);
    await page.keyboard.press('Enter');
    await expect(page.locator('h1').first()).toContainText(event.title);
    await expect(page).toHaveURL(new RegExp(`/organizer/events/${event.id}$`));
    await expect(palette).toBeHidden();
  });

  test('regression: closing the search palette leaves the page clickable', async ({ page }) => {
    await page.goto('/organizer/events');
    await expect(page.locator('h1').first()).toBeVisible();
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await page.keyboard.press('Escape');
    // Fully removed — not just faded out (an invisible palette used to block every click).
    await expect(palette).toHaveCount(0);
    await page.getByRole('link', { name: /Create event|New event/ }).first().click({ timeout: 5000 });
    await expect(page).toHaveURL(/\/organizer\/events\/new$/);
  });

  test('the theme switch flips light/dark and stays put across pages', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the switch lives in the desktop top bar');
    await page.goto('/organizer');
    const html = page.locator('html');
    const wasDark = (await html.getAttribute('class'))?.includes('dark') ?? false;
    await page.locator('header button:has(svg.lucide-sun), header button:has(svg.lucide-moon)').first().click();
    await expect(html).toHaveClass(wasDark ? /^(?!.*\bdark\b)/ : /\bdark\b/);
    await page.getByRole('link', { name: 'Events', exact: true }).first().click();
    await expect(page).toHaveURL(/\/organizer\/events$/);
    await expect(html).toHaveClass(wasDark ? /^(?!.*\bdark\b)/ : /\bdark\b/);
  });

  test('the events list filters by status', async ({ page, orgApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop layout');
    const { event: draft } = await seedEvent(orgApi, { title: `Draft Retreat ${uniq()}`, status: 'draft' });
    await page.goto('/organizer/events');
    const status = page.getByRole('group', { name: 'Status' });
    await status.getByRole('button', { name: /Draft/ }).click();
    await expect(page.getByText(draft.title).first()).toBeVisible();
    await status.getByRole('button', { name: 'Upcoming', exact: true }).click();
    await expect(page.getByText(draft.title)).toHaveCount(0);
  });

  test('view details for another organizer’s event stays in the card footer', async ({ page, browser, orgApi }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop layout');
    const { event } = await seedEvent(orgApi, { title: `Organizer Event ${uniq()}` });
    await page.goto('/admin/events');
    const adminContext = await browser.newContext({ baseURL: new URL(page.url()).origin, storageState: STORAGE.admin });
    try {
      const adminPage = await adminContext.newPage();
      await adminPage.goto('/admin/events');

      const card = adminPage.locator('article').filter({ hasText: event.title }).first();
      const detailsLink = card.getByRole('link', { name: 'View details' });
      await expect(detailsLink).toBeVisible();
      await expect(card.getByRole('button', { name: `Actions for ${event.title}` })).toHaveCount(0);
      await detailsLink.click();
      await expect(adminPage).toHaveURL(new RegExp(`/admin/events/${event.id}$`));
    } finally {
      await adminContext.close();
    }
  });

  test('regression: typing in the venue form keeps focus in the field', async ({ page }) => {
    await page.goto('/organizer/bookings');
    await page.getByRole('button', { name: 'Add venue' }).first().click();
    const dialog = page.getByRole('dialog');
    const name = dialog.locator('#vf-name');
    await name.click();
    await page.keyboard.type('Grand Hall', { delay: 30 });
    await expect(name).toHaveValue('Grand Hall');
    await expect(name).toBeFocused();
    const cap = dialog.locator('#vf-c');
    await cap.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('250', { delay: 30 });
    await expect(cap).toHaveValue('250');
    await expect(cap).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('regression: a zero ticket price shows “Free” inside the field', async ({ page }) => {
    await page.goto('/organizer/events/new');
    await page.getByLabel('Title').first().fill(`Free Price Check ${uniq()}`);
    await page.getByRole('button', { name: 'Design', exact: true }).click();
    await page.getByPlaceholder('What will guests experience?', { exact: false }).fill('Checking how a zero price is displayed in the wizard.');
    await page.getByTestId('wizard-next').click();
    await page.getByRole('button', { name: 'Add a venue' }).first().click();
    await page.locator('#vf-name').fill(`Test Hall ${uniq()}`);
    await page.locator('#vf-b').fill('Main');
    await page.getByRole('dialog').getByRole('button', { name: 'Add venue' }).click();
    await page.getByTestId('wizard-next').click();
    const price = page.getByLabel('Price (₱)').first();
    await price.fill('');
    await expect(price).toHaveAttribute('placeholder', 'Free');
  });

  test('phone: the navigation drawer opens every workspace destination @phone', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'phone navigation');
    await page.goto('/organizer');
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const sheet = page.getByRole('dialog', { name: 'Mobile navigation' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('link', { name: 'Budget & expenses' }).click();
    await expect(page).toHaveURL(/\/organizer\/budget$/);
    await expect(sheet).toBeHidden();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
