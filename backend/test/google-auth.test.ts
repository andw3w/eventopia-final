import assert from 'node:assert/strict';
import express from 'express';
import { test } from 'node:test';
import type {
  ActivityPage,
  ActivityQuery,
  Credential,
  GoogleSignupCodeRow,
  IdempotencyLookup,
  IdempotencyRow,
  Persistence,
  ResetCodeRow,
  SessionRow,
  StaffCredential,
  Upsert,
  DeleteOp,
} from '../src/store/types';
import type { MailMessage } from '../src/mailer';

process.env.DB_DRIVER = 'file';

const [{ createAuthRouter }, { putRow, state }] = await Promise.all([
  import('../src/auth'),
  import('../src/domain'),
]);

class MemoryAuthStore implements Persistence {
  readonly driver = 'file' as const;
  readonly googleCodes = new Map<string, GoogleSignupCodeRow>();
  readonly credentials = new Map<string, Credential>();
  readonly sessions = new Map<string, SessionRow>();

  async init(): Promise<void> {}
  async loadRecords(): Promise<Upsert[]> { return []; }
  async commit(_upserts: Upsert[], _deletes: DeleteOp[], _idempotency?: IdempotencyRow): Promise<void> {}
  async getIdempotency(_userId: string, _key: string): Promise<IdempotencyLookup | null> { return null; }
  async getCredential(userId: string): Promise<Credential | null> { return this.credentials.get(userId) ?? null; }
  async putCredential(userId: string, credential: StaffCredential): Promise<void> { this.credentials.set(userId, credential); }
  async createSession(session: SessionRow): Promise<void> { this.sessions.set(session.id, session); }
  async getSession(id: string): Promise<SessionRow | null> { return this.sessions.get(id) ?? null; }
  async deleteSession(id: string): Promise<void> { this.sessions.delete(id); }
  async purgeSessions(): Promise<void> {}
  async putResetCode(_code: ResetCodeRow): Promise<void> {}
  async getResetCode(_email: string): Promise<ResetCodeRow | null> { return null; }
  async deleteResetCode(_email: string): Promise<void> {}
  async putGoogleSignupCode(code: GoogleSignupCodeRow): Promise<void> { this.googleCodes.set(code.email, code); }
  async getGoogleSignupCode(email: string): Promise<GoogleSignupCodeRow | null> { return this.googleCodes.get(email) ?? null; }
  async deleteGoogleSignupCode(email: string): Promise<void> { this.googleCodes.delete(email); }
  async activityPage(_query: ActivityQuery): Promise<ActivityPage> { return { items: [], nextCursor: null, total: 0 }; }
}

test('Google signup preserves an invited guest record while creating and signing into an organizer account', async () => {
  const store = new MemoryAuthStore();
  const email = `google.${process.pid}.${Date.now()}@example.test`;
  const credential = 'valid-test-google-id-token';
  const invitedGuest = {
    id: `guest-${process.pid}-${Date.now()}`,
    name: 'Invited Guest',
    email,
    role: 'participant',
    department: 'Guest',
    status: 'active',
  };
  putRow('users', invitedGuest);
  const delivered: MailMessage[] = [];
  const app = express();
  app.use(express.json(), createAuthRouter(store, {
    clientId: 'test-client-id',
    verifyCredential: async (value) => value === credential ? { email, name: 'Google Organizer' } : null,
    sendVerificationEmail: async (message) => { delivered.push(message); },
  }));
  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const configResponse = await fetch(`${base}/auth/google/config`);
    assert.deepEqual(await configResponse.json(), { clientId: 'test-client-id' });

    const invalid = await fetch(`${base}/auth/google/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'invalid' }),
    });
    assert.equal(invalid.status, 401);
    assert.equal(delivered.length, 0);

    const started = await fetch(`${base}/auth/google/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    assert.equal(started.status, 200);
    assert.deepEqual(await started.json(), { requiresVerification: true, email, name: 'Google Organizer' });
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].to, email);
    const code = delivered[0].body.match(/\b\d{6}\b/)?.[0];
    assert.ok(code);
    const stored = await store.getGoogleSignupCode(email);
    assert.ok(stored);
    assert.notEqual(stored.hash, code);
    assert.equal(state().users.some((user) => user.email === email && user.role !== 'participant'), false);

    const wrongCode = code === '000000' ? '000001' : '000000';
    const rejected = await fetch(`${base}/auth/google/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential, code: wrongCode, company: 'Northwind Events' }),
    });
    assert.equal(rejected.status, 400);
    assert.equal((await store.getGoogleSignupCode(email))?.attempts, 1);

    const verified = await fetch(`${base}/auth/google/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential, code, company: 'Northwind Events', jobTitle: 'Producer' }),
    });
    assert.equal(verified.status, 200);
    const body = await verified.json() as { user: Record<string, unknown> };
    assert.match(verified.headers.get('set-cookie') ?? '', /^eventopia_session=/);
    assert.deepEqual(
      { email: body.user.email, role: body.user.role, department: body.user.department, jobTitle: body.user.jobTitle, review: body.user.review },
      { email, role: 'organizer', department: 'Northwind Events', jobTitle: 'Producer', review: 'pending' },
    );
    assert.equal(await store.getGoogleSignupCode(email), null);
    assert.equal(store.sessions.size, 1);
    assert.ok(store.credentials.has(String(body.user.id)));
    assert.ok(state().users.some((user) => user.id === invitedGuest.id && user.role === 'participant'));

    putRow('users', invitedGuest);
    const signedIn = await fetch(`${base}/auth/google/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    assert.equal(signedIn.status, 200);
    const signedInBody = await signedIn.json() as { requiresVerification: boolean; user: Record<string, unknown> };
    assert.deepEqual(
      { requiresVerification: signedInBody.requiresVerification, id: signedInBody.user.id, email: signedInBody.user.email },
      { requiresVerification: false, id: body.user.id, email },
    );
    assert.equal(store.sessions.size, 2);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

test('an invited participant can create and sign into a password organizer account with the same email', async () => {
  const store = new MemoryAuthStore();
  const email = `invited.${process.pid}.${Date.now()}@example.test`;
  const invitedGuest = {
    id: `guest-${process.pid}-${Date.now()}`,
    name: 'Invited Guest',
    email,
    role: 'participant',
    department: 'Guest',
    status: 'active',
  };
  putRow('users', invitedGuest);
  const app = express();
  app.use(express.json(), createAuthRouter(store));
  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const password = 'Organizer123!';
    const registration = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Invited Organizer', email, password }),
    });
    assert.equal(registration.status, 200);
    const registered = await registration.json() as { user: Record<string, unknown> };
    assert.equal(registered.user.role, 'organizer');
    assert.equal(registered.user.email, email);
    assert.ok(state().users.some((user) => user.id === invitedGuest.id && user.role === 'participant'));

    putRow('users', invitedGuest);
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const signedIn = await login.json() as { user: Record<string, unknown> };
    assert.equal(signedIn.user.id, registered.user.id);
    assert.equal(signedIn.user.role, 'organizer');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
