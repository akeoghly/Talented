import type { FastifyInstance } from 'fastify';
import { and, count, desc, eq, gt, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm';
import { isoDate, messageInputSchema, screenMessage } from '@talented/core';
import { z } from 'zod';
import type { Ctx } from '../context';
import { currentUser } from '../context';
import { blocks, castings, messages, notifications, orgs, threadReads, threads, users } from '../db/schema';
import { forbidden, HttpError, notFound, parse } from '../http';
import { assertCanReachOthers, blockedAmong, suspendedAmong } from '../policy';
import { enforce, HOUR } from '../ratelimit';
import { iso, newId, nowIso } from '../ids';
import { countSpike } from '../monitoring';

export function messagingRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, services } = ctx;

  async function myThread(userId: string, threadId: string) {
    const [t] = await db.select().from(threads).where(eq(threads.id, threadId));
    if (!t) throw notFound('That conversation');
    if (!t.participantIds.includes(userId)) throw forbidden();
    return t;
  }

  /**
   * What a viewer may see of a message. Held messages are shown only to their
   * sender, and as a placeholder to others. A callback's exact address is shown
   * only to whoever sent the invite, and to everyone once the talent confirms.
   */
  function visible(m: typeof messages.$inferSelect, viewerId: string) {
    const mine = m.senderId === viewerId;
    // An admin released it: it reads like any other message (B7, B8).
    if (m.held && m.review === 'released') m = { ...m, held: false, heldReasons: null };
    if (m.held && !mine) return { ...m, body: '', heldReasons: m.heldReasons, invite: null, createdAt: iso(m.createdAt) };
    const invite = m.invite && !mine && m.invite.state !== 'confirmed' ? { ...m.invite, address: '' } : m.invite;
    return { ...m, invite, createdAt: iso(m.createdAt) };
  }

  /** Denied held messages are gone for everyone but the sender; messages from blocked people are hidden. */
  function shown(m: typeof messages.$inferSelect, viewerId: string, blocked: Set<string>) {
    if (m.senderId === viewerId) return true;
    if (m.held && m.review === 'denied') return false;
    return !blocked.has(m.senderId);
  }

  async function assertNoBlock(userId: string, participants: string[]) {
    const blocked = await blockedAmong(ctx, userId, participants.filter((p) => p !== userId));
    if (blocked.size) throw forbidden('You can’t send messages in this conversation because someone in it is blocked.', 'blocked');
  }

  async function assertNotSuspended(userId: string, participants: string[]) {
    const { names, nobodyLeft } = await suspendedAmong(ctx, participants.filter((p) => p !== userId));
    if (nobodyLeft) throw forbidden(`We’ve suspended ${names.join(' and ')}, so messages here are off.`, 'org_suspended');
  }

  /** Notifications show on lock screens and are kept 90 days, so they name the sender and never quote the message (§4.10). */
  async function senderName(user: { name: string; orgId: string | null }) {
    const [org] = user.orgId ? await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, user.orgId)) : [];
    return org?.name || user.name || 'someone on talented';
  }

  app.get('/threads', async (req) => {
    const user = await currentUser(ctx, req);
    const all = await db.select({ t: threads, c: castings }).from(threads).leftJoin(castings, eq(castings.id, threads.castingId))
      .where(sql`${threads.participantIds} @> ${JSON.stringify([user.id])}::jsonb`);
    if (!all.length) return [];
    const ids = all.map((x) => x.t.id);
    const blocked = await blockedAmong(ctx, user.id, [...new Set(all.flatMap((x) => x.t.participantIds))].filter((p) => p !== user.id));
    // The app asks for this every minute, so the database picks the latest message and
    // counts the unread ones; no conversation is loaded in full. Same rule as shown() above.
    const canSee = or(eq(messages.senderId, user.id), and(
      or(eq(messages.held, false), isNull(messages.review), ne(messages.review, 'denied')),
      blocked.size ? notInArray(messages.senderId, [...blocked]) : undefined,
    ));
    const latest = await db.selectDistinctOn([messages.threadId]).from(messages).where(and(inArray(messages.threadId, ids), canSee))
      .orderBy(messages.threadId, desc(messages.createdAt));
    const unreadRows = await db.select({ threadId: messages.threadId, n: count() }).from(messages)
      .leftJoin(threadReads, and(eq(threadReads.threadId, messages.threadId), eq(threadReads.userId, user.id)))
      .where(and(inArray(messages.threadId, ids), ne(messages.senderId, user.id), canSee, or(isNull(threadReads.readAt), gt(messages.createdAt, threadReads.readAt))))
      .groupBy(messages.threadId);
    const lastOf = new Map(latest.map((m) => [m.threadId, m]));
    const unreadOf = new Map(unreadRows.map((r) => [r.threadId, r.n]));
    const people = await db.select({ id: users.id, name: users.name, orgName: orgs.name, orgKind: orgs.kind, verified: orgs.verification })
      .from(users).leftJoin(orgs, eq(orgs.id, users.orgId)).where(inArray(users.id, [...new Set(all.flatMap((x) => x.t.participantIds))]));
    return all.map(({ t, c }) => {
      const last = lastOf.get(t.id);
      const others = people.filter((p) => t.participantIds.includes(p.id) && p.id !== user.id);
      const unread = unreadOf.get(t.id) ?? 0;
      return {
        id: t.id,
        kind: t.kind,
        subject: t.subject,
        castingTitle: c?.title ?? null,
        with: others.map((o) => ({ id: o.id, name: o.orgName ?? o.name, orgKind: o.orgKind, verified: o.verified === 'verified' })),
        last: last ? visible(last, user.id) : null,
        unread,
        needsReply: !!last && last.senderId !== user.id && last.kind !== 'status' && !last.held,
        heldOnly: !!last && last.held && last.senderId !== user.id,
      };
    }).sort((a, b) => (b.last?.createdAt ?? '').localeCompare(a.last?.createdAt ?? '')).slice(0, 200);
  });

  app.get('/threads/:id', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const t = await myThread(user.id, id);
    const blocked = await blockedAmong(ctx, user.id, t.participantIds.filter((p) => p !== user.id));
    const rows = (await db.select().from(messages).where(eq(messages.threadId, id)).orderBy(desc(messages.createdAt)).limit(500)).reverse()
      .filter((m) => shown(m, user.id, blocked));
    const people = await db.select({ id: users.id, name: users.name, orgName: orgs.name, orgKind: orgs.kind })
      .from(users).leftJoin(orgs, eq(orgs.id, users.orgId)).where(inArray(users.id, t.participantIds));
    await db.insert(threadReads).values({ threadId: id, userId: user.id, readAt: nowIso() })
      .onConflictDoUpdate({ target: [threadReads.threadId, threadReads.userId], set: { readAt: nowIso() } });
    return {
      id: t.id, kind: t.kind, subject: t.subject, castingId: t.castingId,
      people: people.map((p) => ({ id: p.id, name: p.name, org: p.orgName, orgKind: p.orgKind })),
      messages: rows.map((m) => visible(m, user.id)),
      // Organisations here that we've suspended: the app warns about them.
      suspended: await suspendedAmong(ctx, t.participantIds.filter((p) => p !== user.id)),
      // People in this conversation the viewer can't message because of a block, either way.
      blocked: [...blocked],
      // Of those, the ones this viewer blocked (and so can unblock).
      blockedByMe: (await db.select({ id: blocks.blockedId }).from(blocks).where(eq(blocks.blockerId, user.id)))
        .map((b) => b.id).filter((b) => t.participantIds.includes(b)),
    };
  });

  app.post('/threads/:id/messages', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const t = await myThread(user.id, id);
    await assertCanReachOthers(ctx, user);
    await assertNoBlock(user.id, t.participantIds);
    await assertNotSuspended(user.id, t.participantIds);
    await enforce(db, `msg:${user.id}`, 60, HOUR, 'You’re sending a lot of messages. Please wait a little.');
    const { body } = parse(messageInputSchema, req.body);
    const screen = screenMessage(body);
    const msgId = newId('m');
    await db.insert(messages).values({ id: msgId, threadId: id, senderId: user.id, kind: 'text', body, held: screen.hold, heldReasons: screen.hold ? screen.reasons : null });
    if (screen.hold) await countSpike(db, ctx.monitor, 'held_messages');
    if (!screen.hold) {
      await services.notify(t.participantIds.filter((p) => p !== user.id), { title: `New message from ${await senderName(user)}`, body: t.subject, link: `/thread/${id}` });
    }
    return { id: msgId, held: screen.hold, heldReasons: screen.reasons };
  });

  /** Casting side sends a callback invite; the exact address stays hidden until confirmed. */
  app.post('/threads/:id/invite', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const t = await myThread(user.id, id);
    // Only the team that posted the casting invites people to its callback.
    const [c] = t.castingId ? await db.select().from(castings).where(eq(castings.id, t.castingId)) : [];
    if (!user.orgId || t.kind !== 'casting' || !c || c.postedByOrgId !== user.orgId) throw forbidden('Only the casting team sends callback invites.');
    await assertCanReachOthers(ctx, user);
    await assertNoBlock(user.id, t.participantIds);
    await assertNotSuspended(user.id, t.participantIds);
    await enforce(db, `msg:${user.id}`, 60, HOUR, 'You’re sending a lot of messages. Please wait a little.');
    const input = parse(z.object({
      date: isoDate, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 14:30'),
      durationMinutes: z.number().int().min(5).max(480), area: z.string().trim().min(2).max(60), address: z.string().trim().min(5).max(200),
    }), req.body);
    // The same screening as a message: an invite can't ask for money either. It's refused, not
    // held, because a held invite would look like a missed callback.
    if (screenMessage(`${input.area}\n${input.address}`).hold) {
      await countSpike(db, ctx.monitor, 'held_messages');
      throw new HttpError(400, 'screened', 'An invite can only hold the time and place. Talent never pay to attend a callback.');
    }
    const msgId = newId('m');
    await db.insert(messages).values({ id: msgId, threadId: id, senderId: user.id, kind: 'callback_invite', body: 'Callback invite', invite: { ...input, state: 'pending' } });
    await services.notify(t.participantIds.filter((p) => p !== user.id), { title: `Callback invite from ${await senderName(user)}`, body: 'Open talented for the time and place.', link: `/thread/${id}` });
    return { id: msgId };
  });

  app.post('/messages/:id/respond', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const { response } = parse(z.object({ response: z.enum(['confirmed', 'declined']) }), req.body);
    const [m] = await db.select().from(messages).where(eq(messages.id, id));
    if (!m || m.kind !== 'callback_invite' || !m.invite) throw notFound('That invite');
    const t = await myThread(user.id, m.threadId);
    // Only the talent answers, not their agency on their behalf.
    if (m.senderId === user.id || user.orgId) throw forbidden('The talent responds to an invite.');
    // Confirming would give the talent an address to go to, on the word of someone we've suspended.
    if (response === 'confirmed') await assertNotSuspended(user.id, [m.senderId]);
    if (m.invite.state !== 'pending') throw new HttpError(409, 'already_answered', 'This invite has already been answered.');
    const answered = await db.update(messages).set({ invite: { ...m.invite, state: response } })
      .where(and(eq(messages.id, id), sql`${messages.invite}->>'state' = 'pending'`)).returning({ id: messages.id });
    if (!answered.length) throw new HttpError(409, 'already_answered', 'This invite has already been answered.');
    await db.insert(messages).values({ id: newId('m'), threadId: m.threadId, senderId: user.id, kind: 'status', body: response === 'confirmed' ? 'Callback confirmed' : 'Asked for another time' });
    await services.notify(t.participantIds.filter((p) => p !== user.id), { title: response === 'confirmed' ? 'Callback confirmed' : 'Callback: another time asked', body: t.subject, link: `/thread/${t.id}` });
    return { ok: true, address: response === 'confirmed' ? m.invite.address : null };
  });

  app.get('/notifications', async (req) => {
    const user = await currentUser(ctx, req);
    const rows = await db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(50);
    return rows.map((n) => ({ ...n, createdAt: iso(n.createdAt), readAt: iso(n.readAt) }));
  });

  app.post('/notifications/read', async (req) => {
    const user = await currentUser(ctx, req);
    await db.update(notifications).set({ readAt: nowIso() }).where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
    return { ok: true };
  });
}
