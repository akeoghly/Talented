import { eq } from 'drizzle-orm';
import type { Ctx, OrgRow, UserRow } from './context';
import { orgs } from './db/schema';
import { forbidden } from './http';

/**
 * Who may act (SECURITY.md §4.3). Route handlers call these instead of
 * re-deriving the rules, and the access matrix test (access.test.ts) checks
 * every route against every kind of account.
 *
 * Reading is allowed to any member of an organisation; anything that reaches
 * talent or the public (posting, messaging, invites, status changes, packages,
 * nudges) needs a verified organisation. Suspension is checked earlier, on every
 * request, in currentUser.
 */

export const notVerified = () => forbidden('Your organisation is being verified. You can post and message once it’s approved.', 'not_verified');

export async function orgFor(ctx: Ctx, user: UserRow): Promise<OrgRow | null> {
  if (!user.orgId) return null;
  const [org] = await ctx.db.select().from(orgs).where(eq(orgs.id, user.orgId));
  return org ?? null;
}

/** Talent act as themselves; organisation members only once their organisation is verified. */
export async function assertCanReachOthers(ctx: Ctx, user: UserRow): Promise<OrgRow | null> {
  const org = await orgFor(ctx, user);
  if (user.orgId && (!org || org.verification !== 'verified')) throw notVerified();
  return org;
}
