import { API_BASE_URL, PRERENDER_API_BASE_URL, isApiConfigured } from './config';

export type ApiErrorCode = 'not-configured' | 'network' | 'timeout' | 'unauthorized' | 'forbidden' | 'not-found' | 'conflict' | 'validation' | 'rate-limited' | 'server';

/** Every failed request becomes an ApiError with a short, user-presentable message. */
export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string, public status = 0, public details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

export const NOT_CONNECTED = 'Eventopia isn’t connected to a server yet, so this can’t be completed.';

const byStatus = (status: number): ApiErrorCode =>
  status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : status === 404 ? 'not-found' : status === 409 ? 'conflict'
    : status === 400 || status === 422 ? 'validation' : status === 429 ? 'rate-limited' : 'server';

const fallbackMessage: Record<ApiErrorCode, string> = {
  'not-configured': NOT_CONNECTED,
  network: 'We couldn’t reach the server. Check your connection and try again.',
  timeout: 'The server took too long to answer. Check your connection and try again.',
  unauthorized: 'Please sign in to continue.',
  forbidden: 'You don’t have access to this.',
  'not-found': 'We couldn’t find that.',
  conflict: 'That conflicts with something that already exists.',
  validation: 'Some details need another look.',
  'rate-limited': 'Too many requests at once. Please wait a moment and try again.',
  server: 'Something went wrong on our side. Please try again.',
};

/* ------------------------------------------------------------------ auth context */
/**
 * Bumped whenever the signed-in identity changes (sign-in, sign-out, session restore). Shared GETs are keyed by it
 * and loaders drop responses that started under an older epoch, so one account's data never lands in another's view.
 */
let authEpoch = 0;
export const getAuthEpoch = () => authEpoch;
export const bumpAuthEpoch = () => ++authEpoch;

/* ------------------------------------------------------------------ helpers */
const isAbort = (err: unknown) => (err as Error)?.name === 'AbortError';
const abortError = () => new DOMException('The request was cancelled.', 'AbortError');
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(abortError());
  const t = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  const stop = () => { clearTimeout(t); reject(abortError()); };
  signal?.addEventListener('abort', stop, { once: true });
});
/** A fresh random id (idempotency keys, never secrets). */
export const randomId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

/** Default time limits: reads should be quick; writes get a little longer (bulk changes, slow phones). */
export const TIMEOUT = { get: 15_000, write: 20_000 } as const;
/** Transient failures worth trying again for a GET (never for a 4xx). */
const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface RequestOptions {
  method?: Method;
  body?: unknown;
  /** Caller's cancel signal (page left, newer search…). Aborting it rejects with an AbortError. */
  signal?: AbortSignal;
  /** ms before the request is given up as `timeout`. */
  timeout?: number;
  /** Extra attempts for transient failures. GET only by default (2); writes only retry with an idempotency key. */
  retries?: number;
  /** Sent as `Idempotency-Key`: the server applies a write at most once per key, so a retry can't duplicate it. */
  idempotencyKey?: string;
  headers?: Record<string, string>;
  /** Fetch cache mode (e.g. 'no-cache' to let the browser revalidate its HTTP cache). */
  cache?: RequestCache;
  /** Return the raw status/headers too (conditional GETs need the 304 and the ETag). */
  raw?: boolean;
}
export interface RawResponse<T> { status: number; data: T; headers: Headers }

/* ------------------------------------------------------------------ one attempt */
// The prerenderer runs in Node, where a relative `/api` base cannot be fetched: use the absolute build-time origin.
const apiBase = () => (typeof window === 'undefined' ? PRERENDER_API_BASE_URL : API_BASE_URL);

async function attempt<T>(path: string, o: RequestOptions, method: Method): Promise<RawResponse<T>> {
  const timeout = o.timeout ?? (method === 'GET' ? TIMEOUT.get : TIMEOUT.write);
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeout);
  const onAbort = () => ctrl.abort();
  if (o.signal?.aborted) ctrl.abort(); else o.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    let res: Response;
    try {
      res = await fetch(`${apiBase()}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(o.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(o.idempotencyKey ? { 'Idempotency-Key': o.idempotencyKey } : {}),
          ...o.headers,
        },
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        credentials: 'include',
        // (Node's fetch, used while prerendering, doesn't implement cache modes.)
        ...(o.cache && typeof window !== 'undefined' ? { cache: o.cache } : {}),
        signal: ctrl.signal,
      });
    } catch (err) {
      if (timedOut) throw new ApiError('timeout', fallbackMessage.timeout);
      if (isAbort(err) || o.signal?.aborted) throw abortError();
      throw new ApiError('network', fallbackMessage.network);
    }
    let text: string;
    try { text = res.status === 304 ? '' : await res.text(); } catch (err) {
      if (timedOut) throw new ApiError('timeout', fallbackMessage.timeout);
      if (isAbort(err) || o.signal?.aborted) throw abortError();
      throw new ApiError('network', fallbackMessage.network);
    }
    let data: unknown = undefined;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    if (!res.ok && res.status !== 304) {
      const code = byStatus(res.status);
      const msg = (data && typeof data === 'object' && 'message' in data && typeof (data as { message: unknown }).message === 'string')
        ? (data as { message: string }).message : fallbackMessage[code];
      throw Object.assign(new ApiError(code, msg, res.status, data), { retryAfter: Number(res.headers.get('Retry-After')) || 0 });
    }
    return { status: res.status, data: data as T, headers: res.headers };
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener('abort', onAbort);
  }
}

/** Retries transient failures with exponential backoff and jitter (≈300 ms, 600 ms… capped at 4 s). */
async function withRetry<T>(path: string, o: RequestOptions, method: Method): Promise<RawResponse<T>> {
  // A write is only retried when the server can recognise the repeat (idempotency key) — never blindly.
  const retries = o.retries ?? (method === 'GET' ? 2 : 0);
  const canRetry = method === 'GET' || !!o.idempotencyKey;
  for (let n = 0; ; n++) {
    try { return await attempt<T>(path, o, method); } catch (err) {
      if (isAbort(err) || !canRetry || n >= retries || !(err instanceof ApiError)) throw err;
      const transient = err.code === 'network' || err.code === 'timeout' || RETRY_STATUS.has(err.status);
      // A write that got an answer was processed (or rejected) by the server: only "never arrived" is retried.
      if (!transient || (method !== 'GET' && err.status)) throw err;
      const retryAfter = (err as ApiError & { retryAfter?: number }).retryAfter;
      const backoff = Math.min(4000, 300 * 2 ** n) * (0.75 + Math.random() * 0.5);
      await sleep(retryAfter ? Math.min(retryAfter * 1000, 10_000) : backoff, o.signal);
    }
  }
}

/* ------------------------------------------------------------------ shared GETs */
/**
 * Identical GETs that are in flight at the same time share one network request (same URL, same headers, same
 * auth epoch). The entry is removed as soon as it settles, so this is de-duplication, not caching. Each caller
 * keeps its own signal: the shared request is only cancelled once every caller has gone.
 */
const inflight = new Map<string, { promise: Promise<RawResponse<unknown>>; ctrl: AbortController; users: number }>();

function sharedGet<T>(path: string, o: RequestOptions): Promise<RawResponse<T>> {
  const key = `${authEpoch} GET ${path} ${JSON.stringify(o.headers ?? {})} ${o.cache ?? ''}`;
  let entry = inflight.get(key);
  if (!entry) {
    const ctrl = new AbortController();
    const promise = withRetry<unknown>(path, { ...o, signal: ctrl.signal }, 'GET');
    const created = { promise, ctrl, users: 0 };
    inflight.set(key, created);
    const clear = () => { if (inflight.get(key) === created) inflight.delete(key); };
    promise.then(clear, clear);
    entry = created;
  }
  const e = entry;
  e.users++;
  if (!o.signal) return e.promise as Promise<RawResponse<T>>;
  return new Promise<RawResponse<T>>((resolve, reject) => {
    let done = false;
    const leave = () => {
      if (done) return;
      done = true;
      if (--e.users <= 0) { e.ctrl.abort(); if (inflight.get(key) === e) inflight.delete(key); }
      reject(abortError());
    };
    if (o.signal!.aborted) return leave();
    o.signal!.addEventListener('abort', leave, { once: true });
    e.promise.then(
      (v) => { if (!done) { done = true; o.signal!.removeEventListener('abort', leave); resolve(v as RawResponse<T>); } },
      (err) => { if (!done) { done = true; o.signal!.removeEventListener('abort', leave); reject(err); } },
    );
  });
}

/**
 * JSON request to the backend. Sessions are the server's job (an HttpOnly cookie, sent with
 * `credentials: 'include'`), so the browser app never stores a token itself.
 *
 * GETs: time limit, shared while identical ones are in flight, retried on transient failures.
 * Writes: time limit, never shared, and only retried when they carry an idempotency key.
 */
export async function request<T>(path: string, init: RequestOptions & { raw: true }): Promise<RawResponse<T>>;
export async function request<T>(path: string, init?: RequestOptions): Promise<T>;
export async function request<T>(path: string, init: RequestOptions = {}): Promise<T | RawResponse<T>> {
  if (!isApiConfigured) throw new ApiError('not-configured', NOT_CONNECTED);
  const method: Method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  const res = method === 'GET' ? await sharedGet<T>(path, init) : await withRetry<T>(path, init, method);
  return init.raw ? res : res.data;
}

/** Message for any thrown value (ApiError or not). */
export const errorMessage = (err: unknown) => (err instanceof ApiError ? err.message : fallbackMessage.server);
export { isAbort as isAbortError };
