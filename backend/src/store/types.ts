/**
 * Persistence contract. Two drivers implement it:
 *  - `supabase` — Postgres tables + two SQL functions (production);
 *  - `file`     — a local JSON file (development without Supabase).
 *
 * The domain engine lives in memory. Reads are served from it; every change is committed here.
 */
export type Row = Record<string, any>;

export interface Upsert {
  collection: string;
  id: string;
  data: Row;
}

export interface DeleteOp {
  collection: string;
  id: string;
}

export type StaffRole = 'admin' | 'organizer';

export interface Credential {
  salt: string;
  hash: string;
  name?: string;
  role?: StaffRole;
}

export interface StaffCredential extends Credential {
  name: string;
  role: StaffRole;
}

export interface SessionRow {
  id: string;
  user_id: string;
  expires_at: string | null;
  created_at: string;
  last_seen_at: string;
}

export interface ResetCodeRow {
  email: string;
  salt: string;
  hash: string;
  expires_at: string;
}

export interface GoogleSignupCodeRow extends ResetCodeRow {
  attempts: number;
}

export interface IdempotencyRow {
  user_id: string;
  key: string;
  action: string;
  fingerprint: string;
  status_code: number;
  response: unknown;
  expires_at: string;
}

export type IdempotencyLookup = IdempotencyRow;

export interface ActivityQuery {
  userId: string;
  isAdmin: boolean;
  limit: number;
  cursor?: string | null;
  q?: string | null;
  actor?: string | null;
  type?: string | null;
  role?: string | null;
}

export interface ActivityPage {
  items: Row[];
  nextCursor: string | null;
  total: number;
}

export interface Persistence {
  readonly driver: 'supabase' | 'file';
  init(): Promise<void>;

  loadRecords(): Promise<Upsert[]>;
  /** Applies record upserts/deletes — and the idempotency record — in one transaction. */
  commit(upserts: Upsert[], deletes: DeleteOp[], idempotency?: IdempotencyRow): Promise<void>;

  getIdempotency(userId: string, key: string): Promise<IdempotencyLookup | null>;

  getCredential(userId: string): Promise<Credential | null>;
  putCredential(userId: string, credential: StaffCredential): Promise<void>;

  createSession(session: SessionRow): Promise<void>;
  getSession(id: string): Promise<SessionRow | null>;
  deleteSession(id: string): Promise<void>;
  purgeSessions(): Promise<void>;

  putResetCode(code: ResetCodeRow): Promise<void>;
  getResetCode(email: string): Promise<ResetCodeRow | null>;
  deleteResetCode(email: string): Promise<void>;

  putGoogleSignupCode(code: GoogleSignupCodeRow): Promise<void>;
  getGoogleSignupCode(email: string): Promise<GoogleSignupCodeRow | null>;
  deleteGoogleSignupCode(email: string): Promise<void>;

  activityPage(query: ActivityQuery): Promise<ActivityPage>;
}
