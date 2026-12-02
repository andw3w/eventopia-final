/**
 * Supabase driver — Postgres through the service-role key.
 *
 * `supabase/schema.sql` creates the tables and two functions:
 *  - eventopia_commit(upserts, deletes, idempotency) — one transaction for a whole store action;
 *  - eventopia_activity_page(...)                  — server-side keyset pagination for the audit log.
 *
 * RLS is enabled on every table and no anon/authenticated grants are given: only this server (service role)
 * can read or write.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config';
import { decodeCursor, encodeCursor } from './cursor';
import type {
  ActivityPage,
  ActivityQuery,
  Credential,
  GoogleSignupCodeRow,
  IdempotencyLookup,
  Persistence,
  ResetCodeRow,
  SessionRow,
  Upsert,
} from './types';

const fail = (context: string, error: { message: string } | null) => {
  if (error) throw new Error(`${context}: ${error.message}`);
};

const DEDICATED_COLLECTIONS = ['events', 'reservations', 'venues'] as const;
type DedicatedCollection = (typeof DEDICATED_COLLECTIONS)[number];

export function createSupabaseStore(): Persistence {
  const supabase: SupabaseClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { 'X-Client-Info': 'eventopia-backend' } },
  });

  async function loadCollection(collection: DedicatedCollection): Promise<Upsert[]> {
    const pageSize = 1000;
    const records: Upsert[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from(collection)
        .select('id,data')
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);
      fail(`Loading ${collection}`, error);
      const rows = (data ?? []) as Array<{ id: string; data: Record<string, any> }>;
      records.push(...rows.map((row) => ({ collection, id: row.id, data: row.data })));
      if (rows.length < pageSize) break;
    }
    return records;
  }

  return {
    driver: 'supabase',

    async init() {
      for (const table of ['records', ...DEDICATED_COLLECTIONS, 'google_signup_codes']) {
        const key = table === 'google_signup_codes' ? 'email' : 'id';
        const { error } = await supabase.from(table).select(key, { head: true, count: 'exact' }).limit(1);
        fail(`Supabase table ${table} is unavailable (run supabase/schema.sql)`, error);
      }
    },

    async loadRecords() {
      const pageSize = 1000;
      const records: Upsert[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from('records')
          .select('collection,id,data')
          .order('collection', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1);
        fail('Loading records', error);
        const rows = (data ?? []) as Array<{ collection: string; id: string; data: Record<string, any> }>;
        records.push(...rows.filter((row) => !DEDICATED_COLLECTIONS.includes(row.collection as DedicatedCollection)));
        if (rows.length < pageSize) break;
      }
      const dedicatedRecords = await Promise.all(DEDICATED_COLLECTIONS.map(loadCollection));
      return [...records, ...dedicatedRecords.flat()];
    },

    async commit(upserts, deletes, idempotency) {
      if (!upserts.length && !deletes.length && !idempotency) return;
      const { error } = await supabase.rpc('eventopia_commit', {
        p_upserts: upserts,
        p_deletes: deletes,
        p_idempotency: idempotency ?? null,
      });
      fail('Saving changes', error);
    },

    async getIdempotency(userId, key) {
      const { data, error } = await supabase
        .from('idempotency_keys')
        .select('user_id,key,action,fingerprint,status_code,response,expires_at')
        .eq('user_id', userId)
        .eq('key', key)
        .maybeSingle();
      fail('Reading idempotency key', error);
      if (!data) return null;
      const row = data as IdempotencyLookup;
      if (Date.parse(row.expires_at) <= Date.now()) {
        await supabase.from('idempotency_keys').delete().eq('user_id', userId).eq('key', key);
        return null;
      }
      return row;
    },

    async getCredential(userId) {
      const { data, error } = await supabase
        .from('staff_credentials')
        .select('name,role,salt,hash')
        .eq('user_id', userId)
        .maybeSingle();
      fail('Reading credentials', error);
      return (data as Credential | null) ?? null;
    },

    async putCredential(userId, credential) {
      const { error } = await supabase.from('staff_credentials').upsert(
        { user_id: userId, name: credential.name, role: credential.role, salt: credential.salt, hash: credential.hash, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
      fail('Saving credentials', error);
    },

    async createSession(session) {
      const { error } = await supabase.from('sessions').insert(session);
      fail('Creating session', error);
    },

    async getSession(id) {
      const { data, error } = await supabase.from('sessions').select('*').eq('id', id).maybeSingle();
      fail('Reading session', error);
      if (!data) return null;
      const row = data as SessionRow;
      if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
        await supabase.from('sessions').delete().eq('id', id);
        return null;
      }
      return row;
    },

    async deleteSession(id) {
      const { error } = await supabase.from('sessions').delete().eq('id', id);
      fail('Deleting session', error);
    },

    async purgeSessions() {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { error } = await supabase.from('sessions').delete().not('expires_at', 'is', null).lt('expires_at', cutoff);
      fail('Purging sessions', error);
    },

    async putResetCode(code) {
      const { error } = await supabase.from('password_reset_codes').upsert(
        { ...code, created_at: new Date().toISOString() },
        { onConflict: 'email' },
      );
      fail('Saving reset code', error);
    },

    async getResetCode(email) {
      const { data, error } = await supabase.from('password_reset_codes').select('*').eq('email', email).maybeSingle();
      fail('Reading reset code', error);
      return (data as ResetCodeRow | null) ?? null;
    },

    async deleteResetCode(email) {
      const { error } = await supabase.from('password_reset_codes').delete().eq('email', email);
      fail('Deleting reset code', error);
    },

    async putGoogleSignupCode(code) {
      const { error } = await supabase.from('google_signup_codes').upsert(
        { ...code, created_at: new Date().toISOString() },
        { onConflict: 'email' },
      );
      fail('Saving Google signup code', error);
    },

    async getGoogleSignupCode(email) {
      const { data, error } = await supabase.from('google_signup_codes').select('*').eq('email', email).maybeSingle();
      fail('Reading Google signup code', error);
      return (data as GoogleSignupCodeRow | null) ?? null;
    },

    async deleteGoogleSignupCode(email) {
      const { error } = await supabase.from('google_signup_codes').delete().eq('email', email);
      fail('Deleting Google signup code', error);
    },

    async activityPage(query: ActivityQuery): Promise<ActivityPage> {
      const limit = Math.max(1, Math.min(100, query.limit || 40));
      const cursor = query.cursor ? decodeCursor(query.cursor) : null;
      // A cursor we can't read means "past the end", never a silent restart from page one.
      if (query.cursor && !cursor) return { items: [], nextCursor: null, total: 0 };

      const { data, error } = await supabase.rpc('eventopia_activity_page', {
        p_user_id: query.userId,
        p_is_admin: query.isAdmin,
        p_limit: limit,
        p_cursor_at: cursor ? cursor[0] : null,
        p_cursor_id: cursor ? cursor[1] : null,
        p_q: query.q || null,
        p_actor: query.actor || null,
        p_type: query.type && query.type !== 'all' ? query.type : null,
        p_role: query.role && query.role !== 'all' ? query.role : null,
      });
      fail('Reading activity log', error);

      const result = (data ?? { items: [], total: 0 }) as { items: Array<Record<string, any>>; total: number };
      const items = Array.isArray(result.items) ? result.items : [];
      const more = items.length > limit;
      const page = more ? items.slice(0, limit) : items;
      const last = page[page.length - 1];
      return {
        items: page,
        nextCursor: more && last ? encodeCursor(String(last.createdAt), String(last.id)) : null,
        total: Number(result.total) || 0,
      };
    },
  };
}
