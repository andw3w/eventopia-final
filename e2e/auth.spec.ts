import { readFileSync } from 'node:fs';
import { test, expect, ACCOUNTS, STORAGE, signIn, uniq, allowConsoleErrors, apiAs } from './support/fixtures';

/** Sign in, sign out, sign up, access rules and password reset — all through the real forms. */

test.describe('sign in @phone', () => {
  test('organizer signs in, stays signed in after a reload', async ({ page }) => {
    await signIn(page, 'organizer');
    await expect(page.locator('h1').first()).toContainText(ACCOUNTS.organizer.name.split(' ')[0]);
    await page.reload();
    await expect(page).toHaveURL(/\/organizer$/);
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('admin signs in to the admin workspace', async ({ page }) => {
    await signIn(page, 'admin');
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('a wrong password is refused with a clear message', async ({ page }) => {
    allowConsoleErrors(/401|Failed to load resource/);
    await page.goto('/login');
    await page.getByPlaceholder('you@company.com').fill(ACCOUNTS.organizer.email);
    await page.getByPlaceholder('Enter your password').fill('not-the-password');
    await page.locator('form button[type=submit]:visible').click();
    await expect(page.getByText(/don’t match/)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('empty fields show validation messages', async ({ page }) => {
    await page.goto('/login');
    await page.locator('form button[type=submit]:visible').click();
    await expect(page.locator('[aria-invalid=true]').first()).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('access rules', () => {
  test('signed-out visitors are sent to sign in, then back to the page they wanted', async ({ page }) => {
    await page.goto('/organizer/events');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByPlaceholder('you@company.com').fill(ACCOUNTS.organizer.email);
    await page.getByPlaceholder('Enter your password').fill(ACCOUNTS.organizer.password);
    await page.locator('form button[type=submit]:visible').click();
    await expect(page).toHaveURL(/\/organizer\/events$/);
  });

  test('admin pages are refused to an organizer', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: STORAGE.organizer });
    const page = await ctx.newPage();
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: /This area is for/ })).toBeVisible();
    await ctx.close();
  });

  test('the server refuses admin-only actions from an organizer', async ({ orgApi }) => {
    const r = await orgApi.ctx.post('/api/actions/deleteUser', { data: { args: ['u-admin', 'u-organizer'] } });
    expect(r.status()).toBe(403);
  });
});

test.describe('sign out', () => {
  test('signing out ends the session', async ({ page }) => {
    await signIn(page, 'organizer');
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login$|\/$/);
    await page.goto('/organizer');
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('sign up @phone', () => {
  const fillSignup = async (page: import('@playwright/test').Page, v: { name: string; email: string; password: string; confirm?: string }) => {
    await page.goto('/signup');
    await page.getByPlaceholder('Your full name').fill(v.name);
    await page.getByPlaceholder('you@company.com').fill(v.email);
    await page.getByPlaceholder('Your company or organisation').fill('Northwind Events');
    await page.getByPlaceholder('e.g. Events manager').fill('Producer');
    await page.getByPlaceholder('8+ characters, with a number').fill(v.password);
    await page.getByPlaceholder('Re-enter your password').fill(v.confirm ?? v.password);
    await page.locator('form input[type=checkbox]').check();
  };

  test('a new organizer signs up, lands in their workspace and can sign in again', async ({ page, baseURL }) => {
    const email = `new.organizer.${uniq()}@example.com`;
    await fillSignup(page, { name: 'Nina Villanueva', email, password: 'Launch2026!' });
    await page.getByRole('button', { name: 'Create organizer account' }).click();
    await expect(page).toHaveURL(/\/organizer$/);
    await expect(page.locator('h1').first()).toContainText('Nina');

    // The admin sees the new account awaiting review.
    const admin = await apiAs(baseURL!, 'admin');
    const ws = await admin.workspace();
    expect(ws.users.find((u) => u.email === email)).toMatchObject({ role: 'organizer', review: 'pending' });
    await admin.ctx.dispose();

    // Sign out and back in with the new password.
    await page.context().clearCookies();
    await page.goto('/login');
    await page.getByPlaceholder('you@company.com').fill(email);
    await page.getByPlaceholder('Enter your password').fill('Launch2026!');
    await page.locator('form button[type=submit]:visible').click();
    await expect(page).toHaveURL(/\/organizer$/);
  });

  test('mismatched passwords and an unchecked agreement are caught', async ({ page }) => {
    await fillSignup(page, { name: 'Paolo Reyes', email: `paolo.${uniq()}@example.com`, password: 'Launch2026!', confirm: 'Different2026!' });
    await page.locator('form input[type=checkbox]').uncheck();
    await page.getByRole('button', { name: 'Create organizer account' }).click();
    await expect(page.locator('#confirmPassword')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert').filter({ hasText: /agree|accept|terms|privacy/i })).toBeVisible();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test('an email that already has an account is refused', async ({ page }) => {
    allowConsoleErrors(/409|Failed to load resource/);
    await fillSignup(page, { name: 'Olivia Copy', email: ACCOUNTS.organizer.email, password: 'Launch2026!' });
    await page.getByRole('button', { name: 'Create organizer account' }).click();
    await expect(page.getByText(/already exists/)).toBeVisible();
  });

  test('switching between Sign in and Sign up keeps the form in place', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'layout check is for the two-column desktop layout');
    await page.goto('/login');
    // The divider between the panels and the form column must not move (they used to jump on switching).
    const pos = () => page.evaluate(() => ({
      divider: Math.round(document.querySelector('[data-testid=auth-forest]')?.getBoundingClientRect().right ?? -1),
      column: Math.round(document.querySelector('[data-testid=auth-column]')?.getBoundingClientRect().left ?? -1),
    }));
    await expect(page.getByTestId('auth-column')).toBeVisible();
    await expect(page.getByTestId('auth-forest')).toBeVisible();
    const before = await pos();
    await page.getByRole('tab', { name: /Sign up|Create/i }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByPlaceholder('Re-enter your password')).toBeVisible();
    await expect.poll(pos).toEqual(before);
  });
});

test.describe('password reset', () => {
  test('a forgotten password can be reset with the emailed code', async ({ page }) => {
    // A fresh account so other tests keep the seeded passwords.
    const email = `reset.${uniq()}@example.com`;
    const reg = await page.request.post('/api/auth/register', { data: { name: 'Rhea Santos', email, password: 'OldPass2026!', company: 'Reset Co' } });
    expect(reg.ok()).toBeTruthy();
    await page.context().clearCookies();

    await page.goto('/forgot-password');
    await page.locator('#fp-email').fill(email);
    await page.getByRole('button', { name: 'Send reset code' }).click();
    await expect(page.locator('#fp-code')).toBeVisible();
    // The mock backend "emails" the code by saving it; read it from the test database.
    const readCode = () => { try { return JSON.parse(readFileSync('e2e/.output/db.json', 'utf8')).resetCodes?.[email]?.code as string | undefined; } catch { return undefined; } };
    await expect.poll(readCode, { message: 'reset code saved by the server' }).toMatch(/^\d{6}$/);
    const code = readCode()!;
    await page.locator('#fp-code').fill(code);
    await page.locator('#fp-pw').fill('NewPass2026!');
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByText(/updated|changed|sign in/i).first()).toBeVisible();

    await page.goto('/login');
    await page.getByPlaceholder('you@company.com').fill(email);
    await page.getByPlaceholder('Enter your password').fill('NewPass2026!');
    await page.locator('form button[type=submit]:visible').click();
    await expect(page).toHaveURL(/\/organizer$/);
  });
});
