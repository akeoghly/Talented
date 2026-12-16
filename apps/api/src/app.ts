import cors from '@fastify/cors';
import Fastify from 'fastify';
import type { Config } from './config';
import type { Ctx } from './context';
import type { Db } from './db';
import { sendError } from './http';
import { perIpLimit } from './ratelimit';
import { agencyRoutes } from './routes/agency';
import { applicationRoutes } from './routes/applications';
import { authRoutes } from './routes/auth';
import { castingRoutes } from './routes/castings';
import { messagingRoutes } from './routes/messaging';
import { createServices, type Services } from './services';

export async function buildApp(opts: { db: Db; config: Config; services?: Services; logger?: boolean }) {
  const hops = opts.config.trustProxy;
  const app = Fastify({
    logger: opts.logger ?? false,
    // Behind Cloud Run's front end the client IP comes from X-Forwarded-For; trust exactly the configured number of hops, never more.
    trustProxy: hops > 0 ? (_addr: string, hop: number) => hop < hops : false,
  });
  await app.register(cors, { origin: true });
  perIpLimit(app);
  const ctx: Ctx = { db: opts.db, config: opts.config, services: opts.services ?? createServices(opts.db, opts.config, app.log) };
  app.setErrorHandler((err, _req, reply) => sendError(err, reply));
  app.get('/health', async () => ({ ok: true }));
  authRoutes(app, ctx);
  castingRoutes(app, ctx);
  applicationRoutes(app, ctx);
  agencyRoutes(app, ctx);
  messagingRoutes(app, ctx);
  return app;
}
