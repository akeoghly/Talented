import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { Ctx } from './context';
import { pushTokens, refreshTokens, sessions } from './db/schema';
import { HttpError, signToken } from './http';
import { newId } from './ids';

/**
 * Sessions (SECURITY.md F5, §4.2).
 *
 * - An access token is a JWT that lives 15 minutes and names its session (`sid`).
 *   Every request checks that the session is still live, so signing out, a
 *   suspension or "sign out everywhere" takes effect straight away.
 * - A refresh token is 256 random bits, stored only as a SHA-256 hash, and works
 *   once: each refresh returns a new one. Presenting a used one again means it
 *   was copied, so the whole session is revoked.
 * - A session ends after 30 days without use, and after 90 days whatever happens.
 */

export const ACCESS_TTL_SEC = 15 * 60;
const IDLE_MS = 30 * 24 * 3600 * 1000;
const ABSOLUTE_MS = 90 * 24 * 3600 * 1000;
/** Two refreshes racing (two tabs, a retry) is not theft: within this window a reused token is refused without revoking. */
const REUSE_GRACE_MS = 20 * 1000;

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const newRefreshToken = () => randomBytes(32).toString('base64url');

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

async function issue(ctx: Ctx, userId: string, sessionId: string): Promise<TokenPair> {
  const refreshToken = newRefreshToken();
  await ctx.db.insert(refreshTokens).values({ tokenHash: sha256(refreshToken), sessionId });
  return { accessToken: await signToken(ctx.config, userId, sessionId, ACCESS_TTL_SEC), refreshToken, expiresIn: ACCESS_TTL_SEC };
}

export async function startSession(ctx: Ctx, userId: string, deviceLabel?: string, endsBy?: Date): Promise<TokenPair> {
  const id = newId('ses');
  const expiresAt = new Date(Math.min(Date.now() + ABSOLUTE_MS, endsBy?.getTime() ?? Infinity)).toISOString();
  await ctx.db.insert(sessions).values({ id, userId, deviceLabel: deviceLabel ?? null, expiresAt });
  return issue(ctx, userId, id);
}

const signInAgain = () => new HttpError(401, 'session_ended', 'Please sign in again.');

export async function refreshSession(ctx: Ctx, presented: string): Promise<TokenPair> {
  const { db } = ctx;
  const [row] = await db.select({ token: refreshTokens, session: sessions })
    .from(refreshTokens).innerJoin(sessions, eq(sessions.id, refreshTokens.sessionId))
    .where(eq(refreshTokens.tokenHash, sha256(presented)));
  if (!row) throw signInAgain();
  const { token, session } = row;
  if (session.revokedAt) throw signInAgain();

  // Claim the token atomically, so two requests can't both spend it.
  const claimed = await db.update(refreshTokens).set({ usedAt: new Date().toISOString() })
    .where(and(eq(refreshTokens.tokenHash, token.tokenHash), isNull(refreshTokens.usedAt)))
    .returning({ tokenHash: refreshTokens.tokenHash });
  if (claimed.length === 0) {
    const usedAt = token.usedAt ? new Date(token.usedAt).getTime() : Date.now();
    if (Date.now() - usedAt > REUSE_GRACE_MS) {
      await revokeSession(ctx, session.id, 'refresh_token_reuse');
      throw signInAgain();
    }
    // Lost a race with another tab or a retry: not signed out, try again with the newer token.
    throw new HttpError(409, 'refresh_raced', 'Another refresh just happened. Try again.');
  }

  const now = Date.now();
  if (new Date(session.expiresAt).getTime() <= now || new Date(session.lastUsedAt).getTime() + IDLE_MS <= now) {
    await revokeSession(ctx, session.id, 'expired');
    throw signInAgain();
  }
  await db.update(sessions).set({ lastUsedAt: new Date(now).toISOString() }).where(eq(sessions.id, session.id));
  return issue(ctx, session.userId, session.id);
}

export async function revokeSession(ctx: Ctx, sessionId: string, reason: string) {
  // A signed-out device stops getting notifications at once.
  await ctx.db.delete(pushTokens).where(eq(pushTokens.sessionId, sessionId));
  await ctx.db.update(sessions).set({ revokedAt: new Date().toISOString(), revokedReason: reason })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

export async function revokeAllSessions(ctx: Ctx, userId: string, reason: string) {
  await ctx.db.delete(pushTokens).where(eq(pushTokens.userId, userId));
  await ctx.db.update(sessions).set({ revokedAt: new Date().toISOString(), revokedReason: reason })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}
