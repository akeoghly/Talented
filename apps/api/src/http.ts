import type { FastifyReply, FastifyRequest } from 'fastify';
import { jwtVerify, SignJWT } from 'jose';
import type { Role } from '@talented/core';
import { z } from 'zod';
import type { Config } from './config';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public retryAfterSec?: number) {
    super(message);
  }
}

export const badRequest = (message: string, code = 'bad_request') => new HttpError(400, code, message);
export const forbidden = (message = 'You can’t do that.', code = 'forbidden') => new HttpError(403, code, message);
export const notFound = (what = 'That') => new HttpError(404, 'not_found', `${what} wasn’t found.`);
export const conflict = (message: string, code = 'conflict') => new HttpError(409, code, message);

export interface AuthUser {
  id: string;
  /** The session the access token belongs to. */
  sid: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

const ISSUER = 'talented-api';

/** A short-lived access token. Sessions are in sessions.ts. */
export async function signToken(config: Config, userId: string, sessionId: string, ttlSec: number): Promise<string> {
  const { kid, key } = config.jwtKeys.current;
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256', kid })
    .setIssuer(ISSUER)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(key);
}

export async function readToken(config: Config, req: FastifyRequest): Promise<AuthUser | undefined> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return undefined;
  try {
    const keys = [config.jwtKeys.current, ...config.jwtKeys.previous];
    const { payload } = await jwtVerify(header.slice(7), async (h) => {
      const match = keys.find((k) => k.kid === h.kid);
      if (!match) throw new Error('unknown key');
      return match.key;
    }, { algorithms: ['HS256'], issuer: ISSUER });
    return payload.sub && typeof payload.sid === 'string' ? { id: payload.sub, sid: payload.sid } : undefined;
  } catch {
    return undefined;
  }
}

function unstorable(v: unknown, depth = 0): boolean {
  if (typeof v === 'string') return /\0|\p{Surrogate}/u.test(v);
  if (!v || typeof v !== 'object' || depth > 6 || Buffer.isBuffer(v)) return false;
  return Object.values(v).some((x) => unstorable(x, depth + 1));
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  // Postgres can't store a NUL character, nor half an emoji in JSON, so refuse them here
  // rather than fail on an insert with the work half done.
  if (unstorable(value)) throw new HttpError(400, 'invalid', 'That contains a character we can’t accept.');
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, 'invalid', first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Invalid input');
  }
  return result.data;
}

/** The Postgres error behind a failed query (Drizzle wraps it), if that's what this is. */
function databaseError(err: unknown): { code?: string; constraint?: string; query?: string } | null {
  if (!(err instanceof Error)) return null;
  const outer = err as Error & { query?: unknown; cause?: unknown; code?: unknown };
  const isDrizzle = typeof outer.query === 'string';
  const pg = (isDrizzle ? outer.cause ?? {} : err) as { code?: unknown; constraint?: unknown; constraint_name?: unknown; severity?: unknown };
  if (!isDrizzle && !(typeof pg.severity === 'string' && typeof pg.code === 'string')) return null;
  const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return { code: text(pg.code), constraint: text(pg.constraint_name) ?? text(pg.constraint), query: isDrizzle ? (outer.query as string).slice(0, 300) : undefined };
}

/**
 * Failed queries carry their values (message text, emails, code hashes) in the
 * error's message and properties. Logs and Sentry get this copy instead: the
 * parameterised SQL, the error code and the stack, never the values (finding P1).
 */
export function withoutValues(err: unknown): unknown {
  const db = databaseError(err);
  if (!db) return err;
  const clean = new Error(`Database error ${db.code ?? 'unknown'}${db.constraint ? ` on ${db.constraint}` : ''}${db.query ? `: ${db.query}` : ''}`);
  clean.name = 'DatabaseError';
  const frames = ((err as Error).stack ?? '').split('\n').filter((l) => /^\s+at /.test(l));
  clean.stack = [`${clean.name}: ${clean.message}`, ...frames].join('\n');
  return clean;
}

export function sendError(err: unknown, reply: FastifyReply) {
  if (err instanceof HttpError) {
    if (err.retryAfterSec) reply.header('retry-after', String(err.retryAfterSec));
    return reply.status(err.status).send({ error: err.code, message: err.message });
  }
  const status = (err as { statusCode?: number }).statusCode;
  if (status && status < 500) return reply.status(status).send({ error: 'bad_request', message: (err as Error).message });
  const db = databaseError(err);
  // Two requests raced to create the same thing, or a value the database can't hold: the caller's side, not ours.
  if (db?.code === '23505') return reply.status(409).send({ error: 'conflict', message: 'That was already done.' });
  if (db?.code?.startsWith('22')) {
    reply.log.warn(withoutValues(err));
    return reply.status(400).send({ error: 'invalid', message: 'Something in that request isn’t valid.' });
  }
  reply.log.error(withoutValues(err));
  return reply.status(500).send({ error: 'server_error', message: 'Something went wrong on our side.' });
}

export type { Role };
