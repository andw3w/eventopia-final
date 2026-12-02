import { test as setup, expect } from '@playwright/test';
import { ACCOUNTS, STORAGE, type Role } from './support/fixtures';

/** Sign the seeded organizer and admin in once; specs that start signed in reuse these sessions. */
for (const role of Object.keys(ACCOUNTS) as Role[]) {
  setup(`sign in ${role}`, async ({ request }) => {
    const a = ACCOUNTS[role];
    const r = await request.post('/api/auth/login', { data: { email: a.email, password: a.password, remember: true } });
    expect(r.ok(), `login ${role}`).toBeTruthy();
    await request.storageState({ path: STORAGE[role] });
  });
}
