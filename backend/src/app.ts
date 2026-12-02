/**
 * HTTP surface. Implements docs/BACKEND.md:
 *   GET  /auth/me · POST /auth/login|register|logout|password/*
 *   GET  /public/data (ETag) · GET /workspace · GET /workspace/activity · GET /guest/:token
 *   POST /public/status · POST /actions/:name
 *
 * The optional `/api` prefix is accepted too, so `VITE_API_URL=/api` works behind a same-origin proxy.
 */
import express, { type NextFunction, type Request, type Response } from 'express';
import { createAuthRouter, currentUser } from './auth';
import { config } from './config';
import * as domain from './domain';
import { runAction } from './actions';
import { etagOf, fail, requestId, send, sleep, wrap } from './http';
import { rateLimit } from './rate-limit';
import type { Persistence, Row } from './store/types';

export function createApp(store: Persistence) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(requestId);

  // CORS for a cross-origin frontend (same-origin/proxied setups need none). Credentials are allowed,
  // so the origin is never `*`.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.appOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key, X-Request-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Expose-Headers', 'ETag, Server-Timing, X-Request-Id, Idempotent-Replayed');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  });

  app.use(express.json({ limit: '6mb' }));

  // Same-origin `/api/*` prefix.
  app.use((req, _res, next) => {
    if (req.url === '/api' || req.url.startsWith('/api/')) req.url = req.url.slice(4) || '/';
    next();
  });

  app.get('/healthz', (_req, res) => {
    send(res, 200, {
      ok: true,
      driver: store.driver,
      users: domain.state().users.length,
      events: domain.state().events.length,
      time: new Date().toISOString(),
    });
  });

  const attachUser = wrap(async (req, res, next) => {
    res.locals.user = await currentUser(req, store);
    next();
  });
  app.use(attachUser);

  app.use(createAuthRouter(store));

  const requireUser = (res: Response): domain.StaffUser | null => (res.locals.user as domain.StaffUser | null) ?? null;

  // Staff reload optimisation: session identity and the scoped workspace in one round trip.
  app.get('/bootstrap', (_req, res) => {
    const user = requireUser(res);
    if (!user) return send(res, 200, { user: null, workspace: {} });
    return send(res, 200, { user: { ...user }, workspace: domain.workspaceFor(user) });
  });

  app.get('/public/data', (req, res) => {
    const data = domain.publicData();
    const etag = etagOf(data);
    const cache = { 'Cache-Control': 'no-cache', ETag: etag };
    const ifNoneMatch = String(req.headers['if-none-match'] ?? '')
      .split(',')
      .map((value) => value.trim().replace(/^W\//, ''));
    if (ifNoneMatch.includes(etag)) return send(res, 304, undefined, cache);
    return send(res, 200, data, cache);
  });

  app.get('/workspace', wrap(async (_req, res) => {
    const user = requireUser(res);
    if (!user) return fail(res, 401, 'Please sign in to continue.');
    return send(res, 200, domain.workspaceFor(user));
  }));

  app.get('/workspace/activity', wrap(async (req, res) => {
    const user = requireUser(res);
    if (!user) return fail(res, 401, 'Please sign in to continue.');

    const limit = Math.max(1, Math.min(100, Number.parseInt(String(req.query.limit ?? ''), 10) || 40));
    const page = await store.activityPage({
      userId: user.id,
      isAdmin: user.role === 'admin',
      limit,
      cursor: typeof req.query.cursor === 'string' ? req.query.cursor : null,
      q: typeof req.query.q === 'string' ? req.query.q.trim() || null : null,
      actor: typeof req.query.actor === 'string' ? req.query.actor : null,
      type: typeof req.query.type === 'string' ? req.query.type : null,
      role: typeof req.query.role === 'string' ? req.query.role : null,
    });
    return send(res, 200, page);
  }));

  app.get('/guest/:token', wrap(async (req, res) => {
    return send(res, 200, domain.guestSlice(String(req.params.token ?? '')));
  }));

  app.post('/public/status', wrap(async (req, res) => {
    const reference = String(req.body?.reference ?? '');
    const email = String(req.body?.email ?? '');
    const limit = rateLimit(`status:${req.ip}`, config.rate.statusPer10Minutes, 10 * 60_000);
    const emailLimit = rateLimit(`status:${req.ip}:${email.toLowerCase()}`, config.rate.statusEmailPer10Minutes, 10 * 60_000);
    if (!limit.ok || !emailLimit.ok) {
      res.setHeader('Retry-After', String(Math.max(limit.retryAfter, emailLimit.retryAfter)));
      return fail(res, 429, 'Too many lookups. Please wait a few minutes and try again.');
    }

    // Found and not-found must look the same: pad the answer to a fixed floor.
    const started = Date.now();
    const slice = domain.statusSlice(reference, email);
    await sleep(Math.max(0, 450 - (Date.now() - started)));
    return send(res, 200, slice);
  }));

  app.post('/actions/:name', wrap(async (req, res) => {
    const user = requireUser(res);
    const limit = user
      ? rateLimit(`action:user:${user.id}`, config.rate.actionsPerMinute, 60_000)
      : rateLimit(`action:ip:${req.ip}`, config.rate.actionsAnonPer10Minutes, 10 * 60_000);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return fail(res, 429, 'Too many requests at once. Please wait a moment and try again.');
    }

    const reply = await runAction(
      store,
      String(req.params.name ?? ''),
      { args: req.body?.args, result: req.body?.result },
      String(req.headers['idempotency-key'] ?? ''),
      user,
    );
    return send(res, reply.status, reply.body, reply.headers);
  }));

  app.use((_req, res) => fail(res, 404, 'Not found.'));

  // Express error handler (invalid JSON, oversized bodies, unexpected failures).
  app.use((error: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error?.type === 'entity.too.large') return fail(res, 413, 'That request is too large.');
    if (error instanceof SyntaxError && 'body' in error) return fail(res, 400, 'Invalid JSON.');
    console.error('[server]', error);
    return fail(res, 500, 'Something went wrong on our side. Please try again.');
  });

  return app;
}

export type { Row };
