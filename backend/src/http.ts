/**
 * JSON response helpers implementing the transport parts of docs/BACKEND.md:
 * X-Request-Id, Server-Timing, compression (Brotli, else gzip, ≥ 1 KB), Cache-Control and ETag support.
 */
import { createHash, randomBytes } from 'node:crypto';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const COMPRESS_MIN = 1024;
const startedAt = (res: Response) => (res.locals.started as bigint | undefined) ?? process.hrtime.bigint();
const ms = (from: bigint, to: bigint) => (Number(to - from) / 1e6).toFixed(1);

/** Validates the caller's X-Request-Id, otherwise generates one. */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = String(req.headers['x-request-id'] ?? '');
  const started = process.hrtime.bigint();
  res.locals.started = started;
  res.locals.requestId = /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : randomBytes(8).toString('hex');
  res.setHeader('X-Request-Id', res.locals.requestId);

  // One line per request, tied to the response header. Log the matched route pattern, not the URL, so
  // guest tokens and other path secrets never reach the log; request bodies are never logged.
  res.once('finish', () => {
    const route = typeof req.route?.path === 'string' ? `${req.baseUrl ?? ''}${req.route.path}` : req.path;
    const elapsed = (Number(process.hrtime.bigint() - started) / 1e6).toFixed(0);
    console.log(`[http] ${req.method} ${route} ${res.statusCode} ${elapsed}ms req=${res.locals.requestId}`);
  });

  next();
};

export function send(res: Response, status: number, body?: unknown, extra: Record<string, string> = {}): void {
  const t1 = process.hrtime.bigint();
  const text = body === undefined ? '' : JSON.stringify(body);
  const t2 = process.hrtime.bigint();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Accept-Encoding, Origin',
    ...extra,
  };

  let payload: string | Buffer = text;
  const accept = String(res.req?.headers['accept-encoding'] ?? '');
  if (status !== 304 && Buffer.byteLength(text) >= COMPRESS_MIN) {
    if (/\bbr\b/.test(accept)) {
      payload = brotliCompressSync(text, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } });
      headers['Content-Encoding'] = 'br';
    } else if (/\bgzip\b/.test(accept)) {
      payload = gzipSync(text, { level: 6 });
      headers['Content-Encoding'] = 'gzip';
    }
  }

  const t3 = process.hrtime.bigint();
  const t0 = startedAt(res);
  const dbMs = Number(res.locals.dbMs ?? 0).toFixed(1);
  headers['Server-Timing'] = `app;dur=${ms(t0, t1)}, db;dur=${dbMs}, ser;dur=${ms(t1, t2)}, enc;dur=${ms(t2, t3)}, total;dur=${ms(t0, t3)}`;

  res.status(status);
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.end(status === 304 ? undefined : payload);
}

export const fail = (res: Response, status: number, message: string) => send(res, status, { message });

/** Strong ETag for cache validation. */
export const etagOf = (value: unknown) =>
  `"${createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 27)}"`;

/** Wraps an async route so rejections reach the error middleware. */
export const wrap = (handler: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

/** Accumulates time spent in the database for the current request (Server-Timing: db). */
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
