import type { FastifyRequest } from 'fastify';
import { and, eq } from 'drizzle-orm';
import type { Role } from '@talented/core';
import type { Config } from './config';
import type { Db } from './db';
import { orgs, sessions, users } from './db/schema';
import { forbidden, HttpError, readToken } from './http';
import type { MediaStore } from './media';
import type { Monitor } from './monitoring';
import type { Services } from './services';

export interface Ctx {
  db: Db;
  config: Config;
  services: Services;
  media: MediaStore;
  monitor: Monitor;
}

export type UserRow = typeof users.$inferSelect;
export type OrgRow = typeof orgs.$inferSelect;

export async function currentUser(ctx: Ctx, req: FastifyRequest): Promise<UserRow> {
  const auth = await readToken(ctx.config, req);
  if (!auth) throw new HttpError(401, 'unauthenticated', 'Please sign in.');
  // One query checks the session is live, the user is active and their organisation isn't suspended (F5).
  const [row] = await ctx.db.select({ user: users, session: sessions, orgSuspendedAt: orgs.suspendedAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(orgs, eq(orgs.id, users.orgId))
    .where(and(eq(sessions.id, auth.sid), eq(sessions.userId, auth.id)));
  if (!row || row.session.revokedAt || new Date(row.session.expiresAt).getTime() <= Date.now()) {
    throw new HttpError(401, 'session_ended', 'Please sign in again.');
  }
  if (row.user.status !== 'active') throw new HttpError(403, 'account_unavailable', 'This account isn’t available. Contact support@talented.sg.');
  if (row.orgSuspendedAt) throw new HttpError(403, 'org_suspended', 'Your organisation’s account is suspended. Contact support@talented.sg.');
  req.authUser = auth;
  return row.user;
}

export async function requireRole(ctx: Ctx, req: FastifyRequest, role: Role): Promise<UserRow> {
  const user = await currentUser(ctx, req);
  if (!user.roles.includes(role)) throw forbidden(`This needs a ${role} account.`, 'wrong_role');
  return user;
}

/** An agency or company user, with their organisation. */
export async function requireOrg(
  ctx: Ctx,
  req: FastifyRequest,
  kind?: OrgRow['kind'],
  opts: { verified?: boolean } = {},
): Promise<{ user: UserRow; org: OrgRow }> {
  const user = await currentUser(ctx, req);
  if (!user.orgId) throw forbidden('Set up your organisation first.', 'no_org');
  const [org] = await ctx.db.select().from(orgs).where(eq(orgs.id, user.orgId));
  if (!org) throw forbidden('Set up your organisation first.', 'no_org');
  if (kind && org.kind !== kind) throw forbidden(`This needs an ${kind} account.`, 'wrong_role');
  if (opts.verified && org.verification !== 'verified') {
    throw forbidden('Your organisation is being verified. You can post and message once it’s approved.', 'not_verified');
  }
  return { user, org };
}

export function actingRole(org: OrgRow): Role {
  return org.kind === 'agency' ? 'agency' : 'company';
}
