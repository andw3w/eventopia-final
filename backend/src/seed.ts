/**
 * Creates the first staff accounts (one organizer, one admin owner) and the platform settings row.
 *
 * Idempotent: existing accounts keep their passwords; only missing rows are created.
 *
 *   npm run seed
 */
import 'dotenv/config';
import { config } from './config';
import { hashSecret } from './crypto';
import { defaultPlatform } from './generated/engine.mjs';
import { createStore } from './store';
import type { Row, Upsert } from './store/types';

const now = () => new Date().toISOString();

const seed = [
  {
    id: 'u-organizer',
    name: (process.env.SEED_ORGANIZER_NAME ?? 'Olivia Santos').trim(),
    email: (process.env.SEED_ORGANIZER_EMAIL ?? 'organizer@eventopia.test').trim().toLowerCase(),
    password: process.env.SEED_ORGANIZER_PASSWORD ?? 'Organizer#2026',
    role: 'organizer' as const,
    jobTitle: 'Event Organizer',
    review: 'approved',
  },
  {
    id: 'u-admin',
    name: (process.env.SEED_ADMIN_NAME ?? 'Adrian Cruz').trim(),
    email: (process.env.SEED_ADMIN_EMAIL ?? 'admin@eventopia.test').trim().toLowerCase(),
    password: process.env.SEED_ADMIN_PASSWORD ?? 'Admin#2026',
    role: 'admin' as const,
    jobTitle: 'Platform Administrator',
    adminLevel: 'owner' as const,
  },
];

const store = createStore();
await store.init();
const existingRecords = await store.loadRecords();
const existingUsers = new Map(
  existingRecords
    .filter((record) => record.collection === 'users')
    .map((record) => [String(record.data.email ?? '').toLowerCase(), record.data as Row]),
);

const upserts: Upsert[] = [];

for (const account of seed) {
  const found = existingUsers.get(account.email);
  if (found) {
    console.log(`[seed] ${account.role.padEnd(9)} ${account.email} already exists`);
  } else {
    const user: Row = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: account.role,
      department: 'Eventopia',
      jobTitle: account.jobTitle,
      status: 'active',
      joinedAt: now(),
      lastActiveAt: now(),
      ...(account.review ? { review: account.review } : {}),
      ...(account.adminLevel ? { adminLevel: account.adminLevel } : {}),
    };
    upserts.push({ collection: 'users', id: user.id, data: user });
    console.log(`[seed] created ${account.role.padEnd(9)} ${account.email}`);
  }

  const userId = found?.id ?? account.id;
  if (!(await store.getCredential(String(userId)))) {
    const role = found?.role === 'admin' || found?.role === 'organizer' ? found.role : account.role;
    await store.putCredential(String(userId), {
      ...hashSecret(account.password),
      name: String(found?.name ?? account.name),
      role,
    });
    console.log(`[seed]   password set`);
  }
}

const hasPlatform = existingRecords.some((record) => record.collection === 'platform' && record.id === 'platform');
if (!hasPlatform) {
  const platform = { ...defaultPlatform(), updatedAt: now() };
  upserts.push({ collection: 'platform', id: 'platform', data: platform });
  console.log('[seed] created platform settings');
}

if (upserts.length) await store.commit(upserts, []);

console.log('\n[seed] done. Sign in with:');
for (const account of seed) console.log(`  ${account.role.padEnd(9)}  ${account.email}  /  ${account.password}`);
console.log(`  database: ${store.driver}${store.driver === 'file' ? ` (${config.dataFile})` : ''}\n`);
