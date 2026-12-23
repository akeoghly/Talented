import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { audit } from '../audit';
import type { MediaStore } from '../media';
import { photoKey } from '../photos';
import type { Ctx } from '../context';
import { currentUser } from '../context';
import type { Db } from '../db';
import {
  applications, availability, blocks, messages, notifications, orgs, pushTokens, refreshTokens,
  photos, reports, representations, sessions, signInCodes, talentProfiles, threadReads, threads, users,
} from '../db/schema';
import { HttpError, parse } from '../http';
import { iso } from '../ids';
import { DAY, enforce } from '../ratelimit';
import { closeCastings } from './admin';

/** Days between asking to delete an account and the data being erased (F14). */
export const DELETION_GRACE_DAYS = 14;

/**
 * Data rights (SECURITY.md F14, §4.4): a person can download everything we hold
 * about them, and delete their account from inside the app, as Apple requires.
 */
export function accountRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  app.get('/me/export', async (req, reply) => {
    const user = await currentUser(ctx, req);
    await enforce(db, `export:${user.id}`, 5, DAY, 'You can download your data five times a day.');
    await audit(db, { actorType: 'user', actorId: user.id, action: 'account.export', subjectType: 'user', subjectId: user.id });
    reply.header('content-disposition', `attachment; filename="talented-data-${new Date().toISOString().slice(0, 10)}.json"`);
    reply.header('cache-control', 'no-store');
    return exportFor(db, user.id);
  });

  app.post('/me/delete', async (req) => {
    const user = await currentUser(ctx, req);
    parse(z.object({ confirm: z.literal('DELETE') }), req.body);
    if (user.deletionRequestedAt) throw new HttpError(409, 'already_requested', 'Your account is already scheduled for deletion.');
    const now = new Date();
    await db.update(users).set({ deletionRequestedAt: now.toISOString() }).where(eq(users.id, user.id));
    // Every other device is signed out now; this one stays signed in so the person can cancel.
    await db.update(sessions).set({ revokedAt: now.toISOString(), revokedReason: 'deletion_requested' })
      .where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt), ne(sessions.id, req.authUser!.sid)));
    await db.delete(pushTokens).where(eq(pushTokens.userId, user.id));
    await audit(db, { actorType: 'user', actorId: user.id, action: 'account.delete_requested', subjectType: 'user', subjectId: user.id });
    return { deleteOn: new Date(now.getTime() + DELETION_GRACE_DAYS * DAY).toISOString() };
  });

  app.post('/me/delete/cancel', async (req) => {
    const user = await currentUser(ctx, req);
    if (!user.deletionRequestedAt) throw new HttpError(409, 'not_requested', 'Your account isn’t scheduled for deletion.');
    await db.update(users).set({ deletionRequestedAt: null }).where(eq(users.id, user.id));
    await audit(db, { actorType: 'user', actorId: user.id, action: 'account.delete_cancelled', subjectType: 'user', subjectId: user.id });
    return { ok: true };
  });
}

/** Everything held about one person, in a form they can read. Other people's messages are not included. */
export async function exportFor(db: Db, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  const [profile] = await db.select().from(talentProfiles).where(eq(talentProfiles.userId, userId));
  const [org] = user!.orgId ? await db.select({ name: orgs.name, kind: orgs.kind, uen: orgs.uen, verification: orgs.verification }).from(orgs).where(eq(orgs.id, user!.orgId)) : [];
  const myThreads = await db.select({ id: threads.id, subject: threads.subject, kind: threads.kind })
    .from(threads).where(sql`${threads.participantIds} @> ${JSON.stringify([userId])}::jsonb`);
  return {
    exportedAt: new Date().toISOString(),
    about: 'Everything talented holds about you. talented is a product of Maak. Questions: dpo@talented.sg',
    account: {
      id: user!.id, email: user!.email, name: user!.name, roles: user!.roles, birthYear: user!.birthYear,
      adultConfirmedAt: iso(user!.adultConfirmedAt), termsVersion: user!.termsVersion, termsAcceptedAt: iso(user!.termsAcceptedAt), createdAt: iso(user!.createdAt), deletionRequestedAt: iso(user!.deletionRequestedAt),
    },
    organisation: org ?? null,
    talentProfile: profile ?? null,
    // The photos themselves are in the app (Profile › Edit profile); this lists what is stored.
    photos: (await db.select().from(photos).where(eq(photos.userId, userId)).orderBy(photos.position))
      .map((p) => ({ id: p.id, position: p.position, width: p.width, height: p.height, bytes: p.bytes, uploadedAt: iso(p.createdAt) })),
    representation: await db.select({ agency: orgs.name, divisions: representations.divisions, directRule: representations.directRule, status: representations.status })
      .from(representations).innerJoin(orgs, eq(orgs.id, representations.agencyId)).where(eq(representations.talentId, userId)),
    availability: await db.select({ date: availability.date, state: availability.state, note: availability.note }).from(availability).where(eq(availability.talentId, userId)),
    applications: (await db.select().from(applications).where(eq(applications.talentId, userId))).map((a) => ({
      id: a.id, castingId: a.castingId, roleId: a.roleId, status: a.status, source: a.source, answer: a.answer,
      confirmedDates: a.confirmedDates, selfTapeUrl: a.selfTapeUrl, createdAt: iso(a.createdAt),
      history: a.history.map((h) => ({ status: h.status, at: h.at })),
    })),
    conversations: myThreads,
    messagesYouSent: (await db.select().from(messages).where(eq(messages.senderId, userId)).orderBy(desc(messages.createdAt)))
      .map((m) => ({ threadId: m.threadId, kind: m.kind, body: m.body, held: m.held, createdAt: iso(m.createdAt) })),
    notifications: (await db.select().from(notifications).where(eq(notifications.userId, userId)))
      .map((n) => ({ title: n.title, body: n.body, createdAt: iso(n.createdAt), readAt: iso(n.readAt) })),
    devices: (await db.select().from(sessions).where(eq(sessions.userId, userId)))
      .map((s) => ({ device: s.deviceLabel, signedInAt: iso(s.createdAt), lastUsedAt: iso(s.lastUsedAt), endedAt: iso(s.revokedAt) })),
    reportsYouMade: (await db.select().from(reports).where(eq(reports.reporterId, userId)))
      .map((r) => ({ about: r.subjectType, reason: r.reason, note: r.note, status: r.status, createdAt: iso(r.createdAt) })),
    peopleYouBlocked: (await db.select({ id: blocks.blockedId, name: users.name, at: blocks.createdAt }).from(blocks)
      .innerJoin(users, eq(users.id, blocks.blockedId)).where(eq(blocks.blockerId, userId))).map((b) => ({ name: b.name, at: iso(b.at) })),
  };
}

/**
 * Erases accounts whose grace period has ended. The user row stays as a
 * tombstone ("Deleted account") so other people's conversations still read
 * sensibly; everything that identifies the person is removed.
 */
export async function purgeDueAccounts(db: Db, media: MediaStore, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - DELETION_GRACE_DAYS * DAY).toISOString();
  const due = await db.select({ id: users.id, email: users.email, orgId: users.orgId }).from(users)
    .where(and(isNotNull(users.deletionRequestedAt), lte(users.deletionRequestedAt, cutoff), isNull(users.deletedAt)));
  for (const u of due) {
    // Photo files first: if storage fails, nothing else is touched and the next run tries again.
    const shots = await db.select({ id: photos.id }).from(photos).where(eq(photos.userId, u.id));
    for (const p of shots) {
      await media.delete(photoKey(u.id, p.id, 'full'));
      await media.delete(photoKey(u.id, p.id, 'thumb'));
    }
    await db.transaction(async (tx) => {
      await tx.delete(photos).where(eq(photos.userId, u.id));
      const sids = (await tx.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, u.id))).map((s) => s.id);
      if (sids.length) await tx.delete(refreshTokens).where(inArray(refreshTokens.sessionId, sids));
      await tx.delete(sessions).where(eq(sessions.userId, u.id));
      await tx.delete(pushTokens).where(eq(pushTokens.userId, u.id));
      await tx.delete(signInCodes).where(eq(signInCodes.email, u.email));
      await tx.delete(notifications).where(eq(notifications.userId, u.id));
      await tx.delete(threadReads).where(eq(threadReads.userId, u.id));
      await tx.delete(availability).where(eq(availability.talentId, u.id));
      await tx.delete(applications).where(eq(applications.talentId, u.id));
      await tx.delete(representations).where(eq(representations.talentId, u.id));
      await tx.delete(talentProfiles).where(eq(talentProfiles.userId, u.id));
      await tx.delete(blocks).where(or(eq(blocks.blockerId, u.id), eq(blocks.blockedId, u.id)));
      await tx.execute(sql`update packages set talent_ids = talent_ids - ${u.id} where talent_ids ? ${u.id}`);
      await tx.update(messages).set({ body: 'Message deleted', invite: null, heldReasons: null }).where(eq(messages.senderId, u.id));
      await tx.update(users).set({
        email: `deleted-${u.id}@deleted.invalid`, name: 'Deleted account', roles: [], orgId: null, birthYear: null,
        adultConfirmedAt: null, status: 'deleted', deletedAt: now.toISOString(),
      }).where(eq(users.id, u.id));
    });
    // An organisation with nobody left can't answer applicants, so its castings close.
    if (u.orgId) {
      const [left] = await db.select({ id: users.id }).from(users).where(and(eq(users.orgId, u.orgId), ne(users.status, 'deleted'))).limit(1);
      if (!left) await closeCastings(db, u.orgId);
    }
    await audit(db, { actorType: 'system', action: 'account.purged', subjectType: 'user', subjectId: u.id });
  }
  return due.length;
}
