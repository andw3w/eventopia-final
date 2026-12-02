/**
 * Opaque keyset cursor for the activity log: base64url(JSON [createdAt, id]).
 * Pages stay stable while new entries arrive because the cursor is a position in the ordered log, not an offset.
 */
export type Cursor = [createdAt: string, id: string];

export function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify([createdAt, id]), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): Cursor | null {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (Array.isArray(value) && typeof value[0] === 'string' && typeof value[1] === 'string') return [value[0], value[1]];
  } catch {
    /* fall through */
  }
  return null;
}
