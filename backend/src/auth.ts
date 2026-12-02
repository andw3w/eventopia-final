/**
 * Staff authentication (organizers and admins). Guests never sign in — they use private RSVP links.
 *
 * Sessions are random 256-bit tokens in an HttpOnly cookie; the database stores only their SHA-256 hash.
 * "Remember me" issues a persistent cookie (SESSION_DAYS, default 30); otherwise it ends with the browser.
 */
import { Router, type Request, type Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { config } from './config';
import { hashSecret, newId, newResetCode, randomToken, sha256Hex, verifySecret } from './crypto';
import * as domain from './domain';
import { fail, send, wrap } from './http';
import { sendMail, type MailMessage } from './mailer';
import { serialize } from './mutex';
import { rateLimit } from './rate-limit';
import type { GoogleSignupCodeRow, Persistence, Row, StaffCredential } from './store/types';

const EMAIL = /^\S+@\S+\.\S+$/;
const MIN_PASSWORD = 8;
const GOOGLE_CODE_TTL_MS = 15 * 60_000;
const GOOGLE_CODE_MAX_ATTEMPTS = 5;

export interface GoogleIdentity {
  email: string;
  name: string;
}

export interface GoogleAuthDependencies {
  clientId?: string;
  verifyCredential?: (credential: string) => Promise<GoogleIdentity | null>;
  sendVerificationEmail?: (message: MailMessage) => Promise<void>;
}

const googleOAuthClient = new OAuth2Client();

async function verifyGoogleCredential(credential: string, clientId: string): Promise<GoogleIdentity | null> {
  if (!credential || credential.length > 8192 || !clientId) return null;
  try {
    const ticket = await googleOAuthClient.verifyIdToken({ idToken: credential, audience: clientId });
    const payload = ticket.getPayload();
    const email = String(payload?.email ?? '').trim().toLowerCase();
    if (!payload?.sub || payload.email_verified !== true || !EMAIL.test(email)) return null;
    return { email, name: String(payload.name ?? '').trim() || email.split('@')[0] };
  } catch {
    return null;
  }
}

function staffCredential(user: Row, password: string): StaffCredential {
  const role = user.role;
  if (role !== 'admin' && role !== 'organizer') throw new Error('Only staff accounts can have credentials.');
  return { ...hashSecret(password), name: String(user.name ?? ''), role };
}

/* ------------------------------------------------------------------ cookies */

export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

const sameSiteLabel = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function sessionCookie(value: string, maxAgeSeconds: number | null): string {
  const parts = [
    `${config.cookieName}=${value}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSiteLabel(config.cookieSameSite)}`,
  ];
  if (config.cookieSecure) parts.push('Secure');
  if (maxAgeSeconds !== null) parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join('; ');
}

const clearCookie = () =>
  [`${config.cookieName}=`, 'Path=/', 'HttpOnly', `SameSite=${sameSiteLabel(config.cookieSameSite)}`, config.cookieSecure ? 'Secure' : '', 'Max-Age=0']
    .filter(Boolean)
    .join('; ');

/* ------------------------------------------------------------------ current user */

/**
 * Sessions seen in the last minute, so a signed-in request doesn't round-trip to the database just to
 * resolve its cookie. Only the token hash → user id is cached; the user row still comes from the
 * in-memory domain on every request, so suspensions and role changes apply immediately. The entry
 * never outlives the session itself and sign-out removes it, so a deleted session stops working at once.
 */
const SESSION_CACHE_MS = 60_000;
const sessionCache = new Map<string, { userId: string; until: number }>();

function forgetSession(id: string): void {
  sessionCache.delete(id);
}

export async function currentUser(req: Request, store: Persistence): Promise<domain.StaffUser | null> {
  const token = readCookie(req, config.cookieName);
  if (!token) return null;
  const id = sha256Hex(token);
  const now = Date.now();

  let cached = sessionCache.get(id);
  if (cached && cached.until <= now) {
    sessionCache.delete(id);
    cached = undefined;
  }
  let userId = cached?.userId;

  if (!userId) {
    const session = await store.getSession(id);
    if (!session) return null;
    userId = session.user_id;
    // Never cache past the session's own expiry; an expired row is left uncached so the store can purge it.
    const expiry = session.expires_at ? Date.parse(session.expires_at) : Number.POSITIVE_INFINITY;
    if (expiry > now) {
      if (sessionCache.size >= 5000) sessionCache.clear();
      sessionCache.set(id, { userId, until: Math.min(now + SESSION_CACHE_MS, expiry) });
    }
  }

  const user = domain.state().users.find((candidate: Row) => candidate.id === userId) as domain.StaffUser | undefined;
  if (!user) return null;
  if (user.status === 'suspended' || user.role === 'participant') return null;
  return user;
}

async function openSession(store: Persistence, res: Response, user: Row, remember: boolean): Promise<void> {
  const token = randomToken(32);
  const now = new Date();
  const expiresAt = remember ? new Date(now.getTime() + config.sessionDays * 86_400_000) : null;
  await store.createSession({
    id: sha256Hex(token),
    user_id: user.id,
    expires_at: expiresAt ? expiresAt.toISOString() : null,
    created_at: now.toISOString(),
    last_seen_at: now.toISOString(),
  });
  res.setHeader('Set-Cookie', sessionCookie(token, remember ? config.sessionDays * 86_400 : null));
}

const publicUser = (user: Row | null) => (user ? { ...user } : null);

/* ------------------------------------------------------------------ routes */

export function createAuthRouter(store: Persistence, dependencies: GoogleAuthDependencies = {}): Router {
  const router = Router();
  const googleClientId = dependencies.clientId ?? config.googleClientId;
  const verifyGoogle = dependencies.verifyCredential
    ?? ((credential: string) => verifyGoogleCredential(credential, googleClientId));
  const deliverGoogleCode = dependencies.sendVerificationEmail ?? sendMail;

  router.get('/auth/me', (_req, res) => {
    send(res, 200, { user: publicUser((res.locals.user as Row | null) ?? null) });
  });

  router.get('/auth/google/config', (_req, res) => {
    send(res, 200, { clientId: googleClientId || null });
  });

  router.post('/auth/google/start', wrap(async (req, res) => {
    if (!googleClientId) return fail(res, 503, 'Google sign-in is not configured on the backend yet.');
    const limit = rateLimit(`google-start:${req.ip}`, 10, 15 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many Google sign-in attempts. Please wait a few minutes and try again.');
    }

    const credential = typeof req.body?.credential === 'string' ? req.body.credential : '';
    const identity = await verifyGoogle(credential);
    if (!identity) return fail(res, 401, 'Google could not verify this account. Please try again.');

    const user = domain.state().users.find(
      (candidate: Row) => String(candidate.email ?? '').toLowerCase() === identity.email && candidate.role !== 'participant',
    ) as Row | undefined;
    if (user) {
      if (user.status === 'suspended') return fail(res, 403, 'This account is suspended. Contact the platform administrator.');
      return serialize(async () => {
        const current = domain.state().users.find(
          (candidate: Row) => String(candidate.email ?? '').toLowerCase() === identity.email && candidate.role !== 'participant',
        ) as Row | undefined;
        if (!current || current.status === 'suspended') {
          return fail(res, 403, 'This account can’t sign in with Google.');
        }
        const touched = domain.touchUser(current.id) ?? current;
        await store.commit([{ collection: 'users', id: current.id, data: touched }], []);
        await openSession(store, res, touched, false);
        return send(res, 200, { requiresVerification: false, user: publicUser(touched) });
      });
    }

    const emailLimit = rateLimit(`google-signup-email:${identity.email}`, 3, 15 * 60_000);
    if (!emailLimit.ok) {
      res.setHeader('Retry-After', String(emailLimit.retryAfter));
      return fail(res, 429, 'A verification code was recently sent to this account. Please wait before requesting another.');
    }

    const code = newResetCode();
    const secret = hashSecret(code);
    const challenge: GoogleSignupCodeRow = {
      email: identity.email,
      ...secret,
      expires_at: new Date(Date.now() + GOOGLE_CODE_TTL_MS).toISOString(),
      attempts: 0,
    };
    await store.putGoogleSignupCode(challenge);
    try {
      await deliverGoogleCode({
        to: identity.email,
        toName: identity.name,
        subject: 'Your Eventopia sign-up verification code',
        body: `Hi ${identity.name.split(' ')[0]},\n\nUse this 6-digit code to finish creating your Eventopia organizer account: ${code}\n\nIt expires in 15 minutes. If you didn’t request this, you can ignore this email.\n\n- Eventopia`,
      });
    } catch (error) {
      await store.deleteGoogleSignupCode(identity.email);
      console.error('[auth] Google signup verification email could not be delivered:', (error as Error).message);
      return fail(res, 502, 'We could not send the verification code. Please try again later.');
    }

    return send(res, 200, {
      requiresVerification: true,
      email: identity.email,
      name: identity.name,
    });
  }));

  router.post('/auth/google/verify', wrap(async (req, res) => {
    if (!googleClientId) return fail(res, 503, 'Google sign-in is not configured on the backend yet.');
    const limit = rateLimit(`google-verify:${req.ip}`, 15, 15 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many verification attempts. Please wait a few minutes and try again.');
    }

    const credential = typeof req.body?.credential === 'string' ? req.body.credential : '';
    const identity = await verifyGoogle(credential);
    if (!identity) return fail(res, 401, 'Google could not verify this account. Please start again.');

    const code = String(req.body?.code ?? '').trim();
    const company = String(req.body?.company ?? '').trim();
    const jobTitle = String(req.body?.jobTitle ?? '').trim();
    if (!/^\d{6}$/.test(code) || company.length < 2 || company.length > 120 || jobTitle.length > 100) {
      return fail(res, 422, 'Enter the 6-digit code and a valid company name.');
    }

    return serialize(async () => {
      const challenge = await store.getGoogleSignupCode(identity.email);
      if (!challenge || Date.parse(challenge.expires_at) <= Date.now() || challenge.attempts >= GOOGLE_CODE_MAX_ATTEMPTS) {
        if (challenge) await store.deleteGoogleSignupCode(identity.email);
        return fail(res, 400, 'That verification code is invalid or has expired. Start Google sign-up again.');
      }
      if (!verifySecret(code, challenge)) {
        const attempts = challenge.attempts + 1;
        if (attempts >= GOOGLE_CODE_MAX_ATTEMPTS) await store.deleteGoogleSignupCode(identity.email);
        else await store.putGoogleSignupCode({ ...challenge, attempts });
        return fail(res, 400, 'That verification code is invalid or has expired.');
      }

      if (domain.state().users.some(
        (candidate: Row) => String(candidate.email ?? '').toLowerCase() === identity.email && candidate.role !== 'participant',
      )) {
        await store.deleteGoogleSignupCode(identity.email);
        return fail(res, 409, 'An account with this email already exists. Sign in with Google instead.');
      }

      const now = new Date().toISOString();
      const user: Row = {
        id: newId('u'),
        name: identity.name,
        email: identity.email,
        role: 'organizer',
        department: company,
        jobTitle: jobTitle || undefined,
        status: 'active',
        review: 'pending',
        joinedAt: now,
        lastActiveAt: now,
      };
      await store.commit([{ collection: 'users', id: user.id, data: user }], []);
      await store.putCredential(user.id, staffCredential(user, randomToken()));
      await store.deleteGoogleSignupCode(identity.email);
      domain.putRow('users', user);
      await openSession(store, res, user, false);
      return send(res, 200, { user: publicUser(user) });
    });
  }));

  router.post('/auth/login', wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const remember = Boolean(req.body?.remember);

    const limit = rateLimit(`login:${req.ip}:${email}`, 10, 10 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many sign-in attempts. Please wait a few minutes and try again.');
    }

    const user = domain.state().users.find(
      (candidate: Row) => String(candidate.email ?? '').toLowerCase() === email && candidate.role !== 'participant',
    ) as Row | undefined;
    const credential = user ? await store.getCredential(user.id) : null;

    if (!user || !verifySecret(password, credential)) {
      return fail(res, 401, 'That email and password don’t match.');
    }
    if (user.status === 'suspended') {
      return fail(res, 403, 'This account is suspended. Contact the platform administrator.');
    }
    if (user.role === 'participant') {
      return fail(res, 403, 'Guests don’t sign in — use the link in your invitation email.');
    }

    // Serialise with actions: an admin deleting/suspending the account cannot interleave with this write.
    return serialize(async () => {
      const current = domain.state().users.find((candidate: Row) => candidate.id === user.id) as Row | undefined;
      if (!current || current.status === 'suspended' || current.role === 'participant') {
        return fail(res, 401, 'That email and password don’t match.');
      }
      const touched = domain.touchUser(user.id) ?? current;
      await store.commit([{ collection: 'users', id: user.id, data: touched }], []);
      await openSession(store, res, current, remember);
      return send(res, 200, { user: publicUser(current) });
    });
  }));

  router.post('/auth/register', wrap(async (req, res) => {
    const limit = rateLimit(`register:${req.ip}`, 10, 60 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many sign-ups from this address. Please try again later.');
    }

    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    if (!name || !EMAIL.test(email) || password.length < MIN_PASSWORD) {
      return fail(res, 422, 'Please check your name, email and password (8+ characters).');
    }

    // Guest records may share an email with an organizer, but two staff accounts cannot.
    // Keep that check and the insert serialised so concurrent staff sign-ups cannot race.
    return serialize(async () => {
      if (domain.state().users.some(
        (candidate: Row) => String(candidate.email ?? '').toLowerCase() === email && candidate.role !== 'participant',
      )) {
        return fail(res, 409, 'An account with this email already exists.');
      }

      const now = new Date().toISOString();
      const user: Row = {
        id: newId('u'),
        name,
        email,
        role: 'organizer',
        department: String(req.body?.company ?? '').trim() || name,
        jobTitle: String(req.body?.jobTitle ?? '').trim() || undefined,
        status: 'active',
        review: 'pending',
        joinedAt: now,
        lastActiveAt: now,
      };

      await store.commit([{ collection: 'users', id: user.id, data: user }], []);
      await store.putCredential(user.id, staffCredential(user, password));
      domain.putRow('users', user);
      await openSession(store, res, user, false);
      return send(res, 200, { user: publicUser(user) });
    });
  }));

  router.post('/auth/logout', wrap(async (req, res) => {
    const token = readCookie(req, config.cookieName);
    if (token) {
      const id = sha256Hex(token);
      forgetSession(id); // the cached entry must not outlive the row
      await store.deleteSession(id);
    }
    res.setHeader('Set-Cookie', clearCookie());
    return send(res, 200, {});
  }));

  router.post('/auth/password/forgot', wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const limit = rateLimit(`forgot:${req.ip}`, 5, 15 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many reset requests. Please wait a few minutes and try again.');
    }

    const user = domain.state().users.find(
      (candidate: Row) => String(candidate.email ?? '').toLowerCase() === email && candidate.role !== 'participant',
    ) as Row | undefined;

    // Always 2xx: never reveal whether an account exists.
    if (user) {
      const code = newResetCode();
      const secret = hashSecret(code);
      const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
      await store.putResetCode({ email, salt: secret.salt, hash: secret.hash, expires_at: expiresAt });
      // Fire-and-forget: a slow SMTP server must not hold the response open (the code is already stored, and the
      // endpoint answers the same way whether or not the address exists).
      void sendMail({
        to: email,
        toName: String(user.name ?? ''),
        subject: 'Reset your Eventopia password',
        body: `Hi ${String(user.name ?? '').split(' ')[0]},\n\nUse this code to reset your Eventopia password: ${code}\n\nIt expires in 15 minutes. If you didn't ask for this, you can ignore this email.\n\n- Eventopia`,
      }).catch((error) => {
        console.error('[auth] reset email could not be delivered:', (error as Error).message);
      });
    }

    return send(res, 200, {});
  }));

  router.post('/auth/password/reset', wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const code = String(req.body?.code ?? '').trim();
    const password = String(req.body?.password ?? '');
    const limit = rateLimit(`reset:${req.ip}`, 20, 15 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many attempts. Please wait a few minutes and try again.');
    }

    const user = domain.state().users.find(
      (candidate: Row) => String(candidate.email ?? '').toLowerCase() === email && candidate.role !== 'participant',
    );
    const stored = await store.getResetCode(email);
    if (!user || (user.role !== 'admin' && user.role !== 'organizer') || !stored || Date.parse(stored.expires_at) < Date.now() || !verifySecret(code, stored)) {
      return fail(res, 400, 'That code is invalid or has expired.');
    }
    if (password.length < MIN_PASSWORD) return fail(res, 422, 'Use at least 8 characters.');

    await store.putCredential(user.id, staffCredential(user, password));
    await store.deleteResetCode(email);
    return send(res, 200, {});
  }));

  router.post('/auth/password/change', wrap(async (req, res) => {
    const user = res.locals.user as Row | null;
    if (!user) return fail(res, 401, 'Please sign in to continue.');
    const current = String(req.body?.current ?? '');
    const next = String(req.body?.next ?? '');
    const credential = await store.getCredential(user.id);
    if (!verifySecret(current, credential)) return fail(res, 400, 'Your current password isn’t right.');
    if (next.length < MIN_PASSWORD) return fail(res, 422, 'Use at least 8 characters.');
    await store.putCredential(user.id, staffCredential(user, next));
    return send(res, 200, {});
  }));

  return router;
}
