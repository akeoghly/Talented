import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from './db';
import { HttpError } from './http';

/**
 * Rate limits (SECURITY.md F3, §4.1, §4.8).
 *
 * Limits that protect accounts (sign-in codes, verification, scouting, messages)
 * are stored in Postgres so they hold across every API instance. A coarse per-IP
 * limit on all requests is kept in memory on each instance, which avoids a
 * database write on every request; Cloudflare adds edge protection in front.
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

type Row = { count: number; reset_at: string | Date };
const rowsOf = (r: unknown): Row[] => (Array.isArray(r) ? r : (r as { rows: Row[] }).rows) as Row[];

/** Counts one hit against `key` and reports whether it is within `max` per window. */
export async function hit(db: Db, key: string, max: number, windowMs: number) {
  const res = await db.execute(sql`
    insert into rate_limits (key, count, reset_at)
    values (${key}, 1, now() + (${windowMs} * interval '1 millisecond'))
    on conflict (key) do update set
      count = case when rate_limits.reset_at <= now() then 1 else rate_limits.count + 1 end,
      reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
    returning count, reset_at`);
  const row = rowsOf(res)[0]!;
  if (Math.random() < 0.01) await sweep(db);
  const retryAfterSec = Math.max(1, Math.ceil((new Date(row.reset_at).getTime() - Date.now()) / 1000));
  return { allowed: row.count <= max, count: row.count, retryAfterSec };
}

/** Counts a hit and throws 429 when over the limit. */
export async function enforce(db: Db, key: string, max: number, windowMs: number, message = 'Too many requests. Please wait a little and try again.') {
  const r = await hit(db, key, max, windowMs);
  if (!r.allowed) throw new HttpError(429, 'rate_limited', message, r.retryAfterSec);
  return r;
}

/** Blocks `key` for `ms` (used for sign-in lockouts). */
export async function block(db: Db, key: string, ms: number) {
  await db.execute(sql`
    insert into rate_limits (key, count, reset_at) values (${key}, 1, now() + (${ms} * interval '1 millisecond'))
    on conflict (key) do update set count = 1, reset_at = excluded.reset_at`);
}

/** Seconds left on a block, or 0 when not blocked. */
export async function blockedFor(db: Db, key: string): Promise<number> {
  const res = await db.execute(sql`select count, reset_at from rate_limits where key = ${key} and reset_at > now()`);
  const row = rowsOf(res)[0];
  return row ? Math.max(1, Math.ceil((new Date(row.reset_at).getTime() - Date.now()) / 1000)) : 0;
}

export async function clear(db: Db, key: string) {
  await db.execute(sql`delete from rate_limits where key = ${key}`);
}

async function sweep(db: Db) {
  await db.execute(sql`delete from rate_limits where reset_at < now() - interval '1 hour'`);
}

/** Keys never contain an email address in clear: they use a keyed hash of it. */
export function subjectKey(pepper: Uint8Array, value: string) {
  return createHmac('sha256', pepper).update(`rl:${value.toLowerCase()}`).digest('base64url').slice(0, 22);
}

/** Coarse per-IP limit on every request, per instance. */
export function perIpLimit(app: FastifyInstance, max = 300, windowMs = MINUTE) {
  const hits = new Map<string, { n: number; reset: number }>();
  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/health') return;
    const now = Date.now();
    if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    const cur = hits.get(req.ip);
    if (!cur || cur.reset <= now) {
      hits.set(req.ip, { n: 1, reset: now + windowMs });
      return;
    }
    cur.n += 1;
    if (cur.n > max) {
      const retry = Math.ceil((cur.reset - now) / 1000);
      return reply.status(429).header('retry-after', String(retry)).send({ error: 'rate_limited', message: 'Too many requests. Please wait a little and try again.' });
    }
  });
}
