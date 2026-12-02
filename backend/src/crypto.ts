/**
 * Server-side crypto helpers: password hashing (scrypt), session tokens, request fingerprints.
 *
 * - Passwords are hashed with a random 16-byte salt and scrypt (64-byte output). Verification is
 *   constant-time.
 * - Session cookies and RSVP link tokens are 256-bit random values; the database stores only their
 *   SHA-256 hash, so a database leak does not hand out live sessions.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export interface SecretHash {
  salt: string;
  hash: string;
}

export const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** A short, ordinary-looking record id (matches the app's own `uid()` shape: `prefix-xxxxxxxxxx`). */
export const newId = (prefix: string) => `${prefix}-${randomBytes(5).toString('hex')}`;

/** 6-digit password reset code. */
export const newResetCode = () => String(randomBytes(4).readUInt32BE(0) % 1_000_000).padStart(6, '0');

export function hashSecret(secret: string, salt = randomBytes(16).toString('hex')): SecretHash {
  return { salt, hash: scryptSync(secret, salt, 64).toString('hex') };
}

export function verifySecret(secret: string, stored: SecretHash | null | undefined): boolean {
  if (!stored?.salt || !stored?.hash) return false;
  const candidate = Buffer.from(scryptSync(secret, stored.salt, 64).toString('hex'), 'utf8');
  const expected = Buffer.from(stored.hash, 'utf8');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
