import { and, isNotNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from './db';
import { notifications, packages, refreshTokens, sessions, signInCodes } from './db/schema';

/** Notifications are kept 90 days. */
export const NOTIFICATION_DAYS = 90;
/** Talent packages are kept 30 days after their link expires. */
export const PACKAGE_DAYS_AFTER_EXPIRY = 30;
const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();

/** Removes data that is past its retention period (SECURITY.md data inventory). */
export async function sweepExpired(db: Db) {
  const now = new Date().toISOString();
  const monthAgo = new Date(Date.now() - 30 * 86400_000).toISOString();
  await db.delete(signInCodes).where(lt(signInCodes.expiresAt, now));
  // Sessions that ended more than 30 days ago, with their refresh tokens.
  const old = db.select({ id: sessions.id }).from(sessions)
    .where(or(and(isNotNull(sessions.revokedAt), lt(sessions.revokedAt, monthAgo)), lt(sessions.expiresAt, monthAgo)));
  await db.delete(refreshTokens).where(sql`${refreshTokens.sessionId} in ${old}`);
  await db.delete(sessions).where(or(and(isNotNull(sessions.revokedAt), lt(sessions.revokedAt, monthAgo)), lt(sessions.expiresAt, monthAgo)));
  await db.execute(sql`delete from rate_limits where reset_at < now() - interval '1 day'`);
  // Retention periods published in the privacy notice (apps/web/app/privacy).
  await db.delete(notifications).where(lt(notifications.createdAt, daysAgo(NOTIFICATION_DAYS)));
  await db.delete(packages).where(lt(packages.expiresAt, daysAgo(PACKAGE_DAYS_AFTER_EXPIRY)));
  return { ok: true };
}
