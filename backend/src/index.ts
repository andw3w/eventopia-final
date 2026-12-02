/**
 * Boot the Eventopia API.
 *
 *  1. load configuration (.env) and open the database;
 *  2. hydrate the in-memory domain from persisted records;
 *  3. serve the contract in docs/BACKEND.md.
 */
import 'dotenv/config';
import { createApp } from './app';
import { config } from './config';
import { hydrateSnapshot } from './domain';
import { createStore } from './store';

// Email templates are rendered through the app's `absLink()`, which uses `location.origin` when one exists.
// On the server we supply the public site origin so RSVP links in the outbox are absolute.
(globalThis as any).location = { origin: config.publicSiteUrl };

const store = createStore();
await store.init();

if (!config.smtpUrl) {
  console.warn('[eventopia] SMTP is not configured; invitation and RSVP emails will be saved but not delivered.');
}

const records = await store.loadRecords();
hydrateSnapshot(records);

const staff = records.filter((record) => record.collection === 'users' && record.data.role !== 'participant');
if (!staff.length) {
  console.warn('\n[eventopia] No staff accounts yet. Run `npm run seed` once to create the organizer/admin accounts.\n');
}

const app = createApp(store);
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log('');
  console.log('  Eventopia API');
  console.log(`  → http://localhost:${config.port}`);
  console.log(`  → database: ${store.driver}${store.driver === 'file' ? ` (${config.dataFile})` : ''}`);
  console.log(`  → site origin: ${config.appOrigins.join(', ')}`);
  if (store.driver === 'file') {
    console.log('  → using the local file driver; set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for production');
  }
  console.log('');
});

void store.purgeSessions().catch(() => undefined);
const purge = setInterval(() => void store.purgeSessions().catch(() => undefined), 60 * 60 * 1000);
purge.unref();

const shutdown = (signal: string) => {
  console.log(`\n[eventopia] ${signal} — closing the API.`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
