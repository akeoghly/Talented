import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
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

/**
 * Who a limit counts against. An IPv6 customer gets a whole /64, so counting single
 * addresses would hand one person 2^64 separate allowances.
 */
export function ipKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (isIP(ip) !== 6) return ip;
  const [head = '', tail] = ip.split('%')[0]!.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${full.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** The most callers remembered at once; past this, the oldest are forgotten so memory stays bounded. */
const MAX_TRACKED = 50_000;

/** Coarse per-IP limit on every request, per instance. */
export function perIpLimit(app: FastifyInstance, max = 300, windowMs = MINUTE) {
  const hits = new Map<string, { n: number; reset: number }>();
  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/health') return;
    const now = Date.now();
    // Our own website, on its own behalf (cached public pages): one caller for many visitors.
    const limit = req.client.website && !req.client.visitor ? max * 10 : max;
    const cur = hits.get(req.client.key);
    if (!cur || cur.reset <= now) {
      // Map keeps insertion order, so the first keys are the oldest.
      hits.delete(req.client.key);
      if (hits.size >= MAX_TRACKED) hits.delete(hits.keys().next().value!);
      hits.set(req.client.key, { n: 1, reset: now + windowMs });
      return;
    }
    cur.n += 1;
    if (cur.n > limit) {
      const retry = Math.ceil((cur.reset - now) / 1000);
      return reply.status(429).header('retry-after', String(retry)).send({ error: 'rate_limited', message: 'Too many requests. Please wait a little and try again.' });
    }
  });
}
