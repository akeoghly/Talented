import { eq, inArray, or } from 'drizzle-orm';
import type { Ctx, OrgRow, UserRow } from './context';
import { blocks, orgs, users } from './db/schema';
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

/**
 * Suspended organisations among `others`, and whether anyone else is left to talk to.
 * People who already have a conversation with one are warned and can't write to it (§4.3).
 */
export async function suspendedAmong(ctx: Ctx, others: string[]): Promise<{ names: string[]; nobodyLeft: boolean }> {
  if (!others.length) return { names: [], nobodyLeft: false };
  const people = await ctx.db.select({ name: orgs.name, suspendedAt: orgs.suspendedAt }).from(users)
    .leftJoin(orgs, eq(orgs.id, users.orgId)).where(inArray(users.id, others));
  const names = [...new Set(people.filter((p) => p.suspendedAt).map((p) => p.name!))];
  return { names, nobodyLeft: names.length > 0 && people.every((p) => p.suspendedAt) };
}

/**
 * Blocks (F12). A block against someone in an organisation covers the whole
 * organisation, so a blocked company can't simply message from another seat.
 * Returns the ids among `others` that the user can't contact, in either direction.
 */
export async function blockedAmong(ctx: Ctx, userId: string, others: string[]): Promise<Set<string>> {
  if (!others.length) return new Set();
  const people = await ctx.db.select({ id: users.id, orgId: users.orgId }).from(users).where(inArray(users.id, [userId, ...others]));
  const orgOfId = new Map(people.map((p) => [p.id, p.orgId]));
  const rows = await ctx.db.select().from(blocks).where(or(eq(blocks.blockerId, userId), inArray(blocks.blockerId, others), eq(blocks.blockedId, userId), inArray(blocks.blockedId, others)));
  const sameSide = (a: string, b: string) => a === b || (!!orgOfId.get(a) && orgOfId.get(a) === orgOfId.get(b));
  // Org membership of blocked people we haven't loaded (other seats of a blocked org).
  const extra = rows.flatMap((r) => [r.blockerId, r.blockedId]).filter((id) => !orgOfId.has(id));
  if (extra.length) {
    for (const p of await ctx.db.select({ id: users.id, orgId: users.orgId }).from(users).where(inArray(users.id, extra))) orgOfId.set(p.id, p.orgId);
  }
  const out = new Set<string>();
  for (const other of others) {
    if (rows.some((r) => (sameSide(r.blockerId, userId) && sameSide(r.blockedId, other)) || (sameSide(r.blockerId, other) && sameSide(r.blockedId, userId)))) out.add(other);
  }
  return out;
}
