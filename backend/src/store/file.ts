/**
 * File driver — a single JSON document on disk, for development without Supabase.
 *
 * It implements the same persistence contract, writes atomically (temp file + rename, with a retry and an
 * in-place fallback for Windows file locks) and keeps the same keyset activity pagination. It is
 * single-process only; use the Supabase driver for real deployments.
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config';
import { decodeCursor, encodeCursor } from './cursor';
import type {
  ActivityPage,
  ActivityQuery,
  Credential,
  DeleteOp,
  IdempotencyLookup,
  IdempotencyRow,
  Persistence,
  GoogleSignupCodeRow,
  ResetCodeRow,
  SessionRow,
  Upsert,
} from './types';

interface FileDoc {
  version: 1;
  records: Record<string, Record<string, Record<string, any>>>;
  credentials: Record<string, Credential>;
  sessions: Record<string, SessionRow>;
  resetCodes: Record<string, ResetCodeRow>;
  googleSignupCodes: Record<string, GoogleSignupCodeRow>;
  idempotency: Record<string, IdempotencyRow>;
}

const emptyDoc = (): FileDoc => ({ version: 1, records: {}, credentials: {}, sessions: {}, resetCodes: {}, googleSignupCodes: {}, idempotency: {} });
const idemKey = (userId: string, key: string) => `${userId}\u0000${key}`;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createFileStore(): Persistence {
  let doc: FileDoc = emptyDoc();
  let writeTail: Promise<void> = Promise.resolve();

  const persist = () => {
    const snapshot = JSON.stringify(doc, null, 1);
    // Recover from an earlier failed write instead of poisoning every later one.
    writeTail = writeTail.catch(() => undefined).then(async () => {
      await mkdir(path.dirname(config.dataFile), { recursive: true });
      const tmp = `${config.dataFile}.${process.pid}.tmp`;
      await writeFile(tmp, snapshot, 'utf8');

      // A sync client (OneDrive, Dropbox) or antivirus can hold the target open for a moment on Windows,
      // which makes rename fail with EPERM/EBUSY. Retry, then fall back to an in-place write.
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          await rename(tmp, config.dataFile);
          return;
        } catch {
          if (attempt < 5) await wait(25 * (attempt + 1));
        }
      }
      await writeFile(config.dataFile, snapshot, 'utf8');
      await rm(tmp, { force: true });
    });
    return writeTail;
  };

  return {
    driver: 'file',

    async init() {
      let credentialMetadataChanged = false;
      try {
        const raw = await readFile(config.dataFile, 'utf8');
        const parsed = JSON.parse(raw) as Partial<FileDoc>;
        doc = {
          version: 1,
          records: parsed.records ?? {},
          credentials: parsed.credentials ?? {},
          sessions: parsed.sessions ?? {},
          resetCodes: parsed.resetCodes ?? {},
          googleSignupCodes: parsed.googleSignupCodes ?? {},
          idempotency: parsed.idempotency ?? {},
        };
        for (const [userId, credential] of Object.entries(doc.credentials)) {
          const user = doc.records.users?.[userId];
          if (!user || (user.role !== 'admin' && user.role !== 'organizer')) continue;
          if (credential.name !== String(user.name ?? '') || credential.role !== user.role) {
            doc.credentials[userId] = { ...credential, name: String(user.name ?? ''), role: user.role };
            credentialMetadataChanged = true;
          }
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw new Error(`Could not read ${config.dataFile}: ${(error as Error).message}`);
        }
        doc = emptyDoc();
        await persist();
      }
      if (credentialMetadataChanged) await persist();
    },

    async loadRecords(): Promise<Upsert[]> {
      const rows: Upsert[] = [];
      for (const [collection, byId] of Object.entries(doc.records)) {
        for (const [id, data] of Object.entries(byId)) rows.push({ collection, id, data });
      }
      return rows;
    },

    async commit(upserts: Upsert[], deletes: DeleteOp[], idempotency?: IdempotencyRow) {
      for (const row of upserts) {
        (doc.records[row.collection] ??= {})[row.id] = row.data;
        if (row.collection === 'users') {
          const credential = doc.credentials[row.id];
          if (credential) {
            if (row.data.role === 'admin' || row.data.role === 'organizer') {
              doc.credentials[row.id] = { ...credential, name: String(row.data.name ?? ''), role: row.data.role };
            } else {
              delete doc.credentials[row.id];
            }
          }
        }
      }
      for (const row of deletes) {
        const bucket = doc.records[row.collection];
        if (bucket) delete bucket[row.id];
        if (row.collection === 'users') delete doc.credentials[row.id];
      }
      if (idempotency) {
        const key = idemKey(idempotency.user_id, idempotency.key);
        if (!doc.idempotency[key]) doc.idempotency[key] = idempotency;
      }
      await persist();
    },

    async getIdempotency(userId, key) {
      const stored = doc.idempotency[idemKey(userId, key)];
      if (!stored) return null;
      if (Date.parse(stored.expires_at) <= Date.now()) {
        delete doc.idempotency[idemKey(userId, key)];
        await persist();
        return null;
      }
      return stored satisfies IdempotencyLookup;
    },

    async getCredential(userId) {
      return doc.credentials[userId] ?? null;
    },

    async putCredential(userId, credential) {
      doc.credentials[userId] = credential;
      await persist();
    },

    async createSession(session) {
      doc.sessions[session.id] = session;
      await persist();
    },

    async getSession(id) {
      const row = doc.sessions[id];
      if (!row) return null;
      if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
        delete doc.sessions[id];
        await persist();
        return null;
      }
      return row;
    },

    async deleteSession(id) {
      if (!doc.sessions[id]) return;
      delete doc.sessions[id];
      await persist();
    },

    async purgeSessions() {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      let changed = false;
      for (const [id, row] of Object.entries(doc.sessions)) {
        if (row.expires_at && Date.parse(row.expires_at) < cutoff) {
          delete doc.sessions[id];
          changed = true;
        }
      }
      if (changed) await persist();
    },

    async putResetCode(code) {
      doc.resetCodes[code.email] = code;
      await persist();
    },

    async getResetCode(email) {
      return doc.resetCodes[email] ?? null;
    },

    async deleteResetCode(email) {
      if (!doc.resetCodes[email]) return;
      delete doc.resetCodes[email];
      await persist();
    },

    async putGoogleSignupCode(code) {
      doc.googleSignupCodes[code.email] = code;
      await persist();
    },

    async getGoogleSignupCode(email) {
      return doc.googleSignupCodes[email] ?? null;
    },

    async deleteGoogleSignupCode(email) {
      if (!doc.googleSignupCodes[email]) return;
      delete doc.googleSignupCodes[email];
      await persist();
    },

    async activityPage(query: ActivityQuery): Promise<ActivityPage> {
      const limit = Math.max(1, Math.min(100, query.limit || 40));
      const users = new Map<string, Record<string, any>>();
      for (const user of Object.values(doc.records.users ?? {})) users.set(String(user.id), user);

      let rows = Object.values(doc.records.activities ?? {});
      if (!query.isAdmin) rows = rows.filter((row) => row.actorId === query.userId);
      if (query.actor) rows = rows.filter((row) => row.actorId === query.actor);
      if (query.type && query.type !== 'all') rows = rows.filter((row) => row.type === query.type);
      if (query.role && query.role !== 'all') rows = rows.filter((row) => users.get(String(row.actorId))?.role === query.role);
      if (query.q) {
        const needle = query.q.trim().toLowerCase();
        rows = rows.filter((row) => `${users.get(String(row.actorId))?.name ?? ''} ${row.message ?? ''}`.toLowerCase().includes(needle));
      }

      rows.sort((a, b) => {
        if (a.createdAt === b.createdAt) return String(a.id) < String(b.id) ? 1 : -1;
        return String(a.createdAt) < String(b.createdAt) ? 1 : -1;
      });

      const total = rows.length;
      const cursor = query.cursor ? decodeCursor(query.cursor) : null;
      // A cursor we can't read means "past the end" (same as the Supabase driver), not a restart from page one.
      if (query.cursor && !cursor) return { items: [], nextCursor: null, total: 0 };

      let start = 0;
      if (cursor) {
        const [at, id] = cursor;
        start = rows.findIndex((row) => row.createdAt < at || (row.createdAt === at && String(row.id) < id));
        if (start < 0) start = rows.length;
      }

      const items = rows.slice(start, start + limit);
      const last = items[items.length - 1];
      return {
        items,
        total,
        nextCursor: start + limit < rows.length && last ? encodeCursor(String(last.createdAt), String(last.id)) : null,
      };
    },
  };
}
