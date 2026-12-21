import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config';
import type { Ctx } from './context';
import type { Db } from './db';
import { sendError } from './http';
import { perIpLimit } from './ratelimit';
import { accountRoutes } from './routes/account';
import { agencyRoutes } from './routes/agency';
import { applicationRoutes } from './routes/applications';
import { authRoutes } from './routes/auth';
import { castingRoutes } from './routes/castings';
import { messagingRoutes } from './routes/messaging';
import { safetyRoutes } from './routes/safety';
import { adminRoutes } from './routes/admin';
import { profileRoutes } from './routes/profile';
import { createMediaStore, type MediaStore } from './media';
import { createServices, type Services } from './services';

/**
 * Logging (F9): request URLs are logged, but secret parts of them are not.
 * Package links carry their access token in the path; authorization headers
 * and bodies (which hold sign-in codes and refresh tokens) are never logged.
 */
const SECRET_PATHS: Array<[RegExp, string]> = [[/^\/public\/packages\/[^/?#]+/, '/public/packages/:redacted']];

export function redactUrl(url: string): string {
  let out = url;
  for (const [re, to] of SECRET_PATHS) out = out.replace(re, to);
  // Query strings may carry tokens from old links; keep only the path.
  return out.split('?')[0]!;
}

export const loggerOptions = {
  level: 'info',
  redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'], censor: '[redacted]' },
  serializers: {
    req: (req: { method: string; url: string; ip?: string; id?: string }) => ({ id: req.id, method: req.method, url: redactUrl(req.url) }),
  },
};

/** Browsers may call the API only from our own sites; native apps send no Origin header (F8). */
export function corsOrigin(allowed: string[]) {
  const set = new Set(allowed);
  return (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => cb(null, !origin || set.has(origin));
}

/** The API serves only JSON: nothing in it should render, frame or be cached by shared caches (F15). */
function securityHeaders(app: FastifyInstance, config: Config) {
  const server = config.appEnv === 'staging' || config.appEnv === 'production';
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    if (server) reply.header('strict-transport-security', 'max-age=63072000; includeSubDomains');
    if (req.headers.authorization && !reply.hasHeader('cache-control')) reply.header('cache-control', 'private, no-store');
  });
}

export async function buildApp(opts: { db: Db; config: Config; services?: Services; media?: MediaStore; logger?: boolean; onRoute?: (r: { method: string | string[]; url: string }) => void }) {
  const hops = opts.config.trustProxy;
  const app = Fastify({
    logger: opts.logger ? loggerOptions : false,
    // Behind Cloud Run's front end the client IP comes from X-Forwarded-For; trust exactly the configured number of hops, never more.
    trustProxy: hops > 0 ? (_addr: string, hop: number) => hop < hops : false,
  });
  if (opts.onRoute) app.addHook('onRoute', opts.onRoute);
  await app.register(cors, { origin: corsOrigin(opts.config.corsOrigins), methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], maxAge: 600,
    // The web app's refresh cookie (F6). Safe because origin is an allowlist, never a reflection.
    credentials: true,
    allowedHeaders: ['authorization', 'content-type', 'x-talented-client'],
  });
  perIpLimit(app);
  securityHeaders(app, opts.config);
  const ctx: Ctx = { db: opts.db, config: opts.config, services: opts.services ?? createServices(opts.db, opts.config, app.log), media: opts.media ?? createMediaStore(opts.config) };
  app.setErrorHandler((err, _req, reply) => sendError(err, reply));
  app.get('/health', async () => ({ ok: true }));
  authRoutes(app, ctx);
  accountRoutes(app, ctx);
  castingRoutes(app, ctx);
  applicationRoutes(app, ctx);
  agencyRoutes(app, ctx);
  messagingRoutes(app, ctx);
  safetyRoutes(app, ctx);
  adminRoutes(app, ctx);
  profileRoutes(app, ctx);
  return app;
}
