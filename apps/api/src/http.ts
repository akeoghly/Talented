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

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, 'invalid', first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Invalid input');
  }
  return result.data;
}

export function sendError(err: unknown, reply: FastifyReply) {
  if (err instanceof HttpError) {
    if (err.retryAfterSec) reply.header('retry-after', String(err.retryAfterSec));
    return reply.status(err.status).send({ error: err.code, message: err.message });
  }
  const status = (err as { statusCode?: number }).statusCode;
  if (status && status < 500) return reply.status(status).send({ error: 'bad_request', message: (err as Error).message });
  reply.log.error(err);
  return reply.status(500).send({ error: 'server_error', message: 'Something went wrong on our side.' });
}

export type { Role };
