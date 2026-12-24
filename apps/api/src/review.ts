import { inArray, notInArray, sql } from 'drizzle-orm';
import type { Config } from './config';
import { orgs, users } from './db/schema';

/**
 * Sign-in for the people at Apple and Google who review the apps (docs/STORE.md).
 *
 * They can't open the inbox a code goes to, so until REVIEW_UNTIL these addresses,
 * and no others, get one fixed secret code (REVIEW_CODE) instead of an emailed one.
 * It's a deliberate exception to "every code is random and used once", so:
 *
 * - it only opens accounts that already exist, made the normal way with an emailed code
 * - wrong tries, lockouts and the 10-minute life work as for everyone else
 * - each use is in the audit log, and the session ends on the same date as the code
 * - the server refuses an end date more than REVIEW_MAX_DAYS ahead
 */
export const REVIEW_EMAILS: readonly string[] = ['review-talent@talented.sg', 'review-company@talented.sg', 'review-agency@talented.sg'];
export const REVIEW_MAX_DAYS = 60;

export function reviewCodeFor(config: Pick<Config, 'review'>, email: string, now = Date.now()): { code: string; until: Date } | null {
  const { review } = config;
  return review && REVIEW_EMAILS.includes(email) && now < review.until.getTime() ? review : null;
}

/**
 * Reviewers share a code, so they never meet real people: the review accounts see only
 * each other's castings and talent, and nobody else sees theirs. This holds whether or
 * not a code is set. No viewer means the public website.
 */
const isReviewer = (viewer?: { email: string }) => !!viewer && REVIEW_EMAILS.includes(viewer.email);
const reviewOrgs = sql`(select ${users.orgId} from ${users} where ${users.orgId} is not null and ${inArray(users.email, [...REVIEW_EMAILS])})`;

/** For queries that include `orgs`. */
export const orgsVisibleTo = (viewer?: { email: string }) => (isReviewer(viewer) ? sql`${orgs.id} in ${reviewOrgs}` : sql`${orgs.id} not in ${reviewOrgs}`);
/** For queries that include `users`. */
export const peopleVisibleTo = (viewer: { email: string }) => (isReviewer(viewer) ? inArray(users.email, [...REVIEW_EMAILS]) : notInArray(users.email, [...REVIEW_EMAILS]));
