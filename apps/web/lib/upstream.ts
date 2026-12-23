import 'server-only';
import { headers } from 'next/headers';

/**
 * How this server introduces itself to the API. The API limits requests by IP and
 * would otherwise see one address for every visitor, so one person could use up
 * everyone's allowance. WEB_SECRET proves the request is ours (apps/api/src/app.ts
 * identifyCaller); only then does the API believe the visitor's address.
 */
export function asWebsite(): Record<string, string> {
  const secret = process.env.WEB_SECRET;
  return secret ? { 'x-talented-web': secret } : {};
}

/** For a request made on one visitor's behalf. Never use it with a cached fetch. */
export async function forVisitor(): Promise<Record<string, string>> {
  const ip = visitorIp((await headers()).get('x-forwarded-for'), Number(process.env.TRUST_PROXY ?? 0));
  return { ...asWebsite(), ...(ip ? { 'x-talented-visitor': ip } : {}) };
}

/** Each proxy we trust adds one address at the end; anything before those is whatever the visitor sent. */
export function visitorIp(forwardedFor: string | null, trustedHops: number): string | null {
  if (!forwardedFor || !(trustedHops > 0)) return null;
  return forwardedFor.split(',').map((s) => s.trim()).at(-trustedHops) ?? null;
}
