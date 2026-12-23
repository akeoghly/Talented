import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from './config';
import type { TokenPair } from './sessions';

/**
 * Web sessions (SECURITY.md F6).
 *
 * The mobile web app runs in a browser, where anything kept in localStorage can
 * be read by an injected script. So for web clients the refresh token never
 * reaches JavaScript: the API sets it in an HttpOnly, SameSite=Strict cookie
 * that is sent only to /auth/refresh, and the access token (15 minutes) lives
 * in memory.
 *
 * A web client says so with the `X-Talented-Client: web` header. A custom header
 * can't be sent cross-site without a CORS preflight, and CORS allows only our
 * own origins, so another site can't use the cookie to get a token (on top of
 * SameSite=Strict). Native apps send no header and keep the token in the
 * Keychain / Keystore as before.
 */

export const WEB_CLIENT_HEADER = 'x-talented-client';
const isServer = (config: Config) => config.appEnv === 'staging' || config.appEnv === 'production';
/** Browsers accept a __Secure- cookie only over HTTPS, so nobody on a plain connection can plant one (ASVS 3.3.1). */
export const refreshCookieName = (config: Config) => (isServer(config) ? '__Secure-talented_rt' : 'talented_rt');
const COOKIE_PATH = '/auth/refresh';
/** Matches the 30-day idle limit; every refresh sets the cookie again. */
const COOKIE_MAX_AGE_SEC = 30 * 24 * 3600;

export const isWebClient = (req: FastifyRequest) => req.headers[WEB_CLIENT_HEADER] === 'web';

function cookie(config: Config, value: string, maxAge: number) {
  return [
    `${refreshCookieName(config)}=${value}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Strict',
    ...(isServer(config) ? ['Secure'] : []),
  ].join('; ');
}

/** For a web client, moves the refresh token into the cookie and leaves it out of the body. */
export function deliverSession<T extends TokenPair>(config: Config, req: FastifyRequest, reply: FastifyReply, pair: T) {
  if (!isWebClient(req)) return pair;
  reply.header('set-cookie', cookie(config, pair.refreshToken, COOKIE_MAX_AGE_SEC));
  const { refreshToken: _omit, ...rest } = pair;
  return rest;
}

export function clearSessionCookie(config: Config, reply: FastifyReply) {
  reply.header('set-cookie', cookie(config, '', 0));
}

export function refreshCookie(config: Config, req: FastifyRequest): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === refreshCookieName(config)) return part.slice(i + 1).trim() || undefined;
  }
  return undefined;
}
