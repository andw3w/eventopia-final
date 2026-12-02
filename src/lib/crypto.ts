/**
 * Browser-native random helpers (WebCrypto — no dependencies): invitation tokens and application
 * reference codes. Password hashing and verification belong on the server (see docs/BACKEND.md).
 */

const enc = new TextEncoder();
const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Secure context required: WebCrypto is only available over HTTPS or on localhost.');
  return s;
};

export const toHex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** 256-bit, URL-safe random token (used for RSVP invitation links). */
export const randomToken = () => toBase64Url(randomBytes(32));

export async function sha256Hex(text: string) {
  return toHex(await subtle().digest('SHA-256', enc.encode(text)));
}

/* ---------------------------------------------------------------- references */
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

/** Human-friendly application reference, e.g. EVT-7K2Q9M. Random (not sequential), so it can't be guessed by counting. */
export function referenceCode() {
  const b = randomBytes(6);
  return 'EVT-' + [...b].map((x) => REF_ALPHABET[x % REF_ALPHABET.length]).join('');
}
