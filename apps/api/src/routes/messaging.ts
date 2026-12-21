import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { messageInputSchema, screenMessage } from '@talented/core';
import { z } from 'zod';
import type { Ctx } from '../context';
import { currentUser } from '../context';
import { blocks, castings, messages, notifications, orgs, threadReads, threads, users } from '../db/schema';
import { forbidden, HttpError, notFound, parse } from '../http';
import { assertCanReachOthers, blockedAmong } from '../policy';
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

  app.get('/threads', async (req) => {
    const user = await currentUser(ctx, req);
    const all = await db.select({ t: threads, c: castings }).from(threads).leftJoin(castings, eq(castings.id, threads.castingId))
      .where(sql`${threads.participantIds} @> ${JSON.stringify([user.id])}::jsonb`);
    if (!all.length) return [];
    const ids = all.map((x) => x.t.id);
    const blocked = await blockedAmong(ctx, user.id, [...new Set(all.flatMap((x) => x.t.participantIds))].filter((p) => p !== user.id));
    const msgs = (await db.select().from(messages).where(inArray(messages.threadId, ids)).orderBy(desc(messages.createdAt)))
      .filter((m) => shown(m, user.id, blocked));
    const reads = await db.select().from(threadReads).where(and(eq(threadReads.userId, user.id), inArray(threadReads.threadId, ids)));
    const people = await db.select({ id: users.id, name: users.name, orgName: orgs.name, orgKind: orgs.kind, verified: orgs.verification })
      .from(users).leftJoin(orgs, eq(orgs.id, users.orgId)).where(inArray(users.id, [...new Set(all.flatMap((x) => x.t.participantIds))]));
    return all.map(({ t, c }) => {
      const last = msgs.find((m) => m.threadId === t.id);
      const readAt = reads.find((r) => r.threadId === t.id)?.readAt;
      const others = people.filter((p) => t.participantIds.includes(p.id) && p.id !== user.id);
      const unread = msgs.filter((m) => m.threadId === t.id && m.senderId !== user.id && (!readAt || m.createdAt > readAt)).length;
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
    }).sort((a, b) => (b.last?.createdAt ?? '').localeCompare(a.last?.createdAt ?? ''));
  });

  app.get('/threads/:id', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const t = await myThread(user.id, id);
    const blocked = await blockedAmong(ctx, user.id, t.participantIds.filter((p) => p !== user.id));
    const rows = (await db.select().from(messages).where(eq(messages.threadId, id)).orderBy(asc(messages.createdAt)))
      .filter((m) => shown(m, user.id, blocked));
    const people = await db.select({ id: users.id, name: users.name, orgName: orgs.name, orgKind: orgs.kind })
      .from(users).leftJoin(orgs, eq(orgs.id, users.orgId)).where(inArray(users.id, t.participantIds));
    await db.insert(threadReads).values({ threadId: id, userId: user.id, readAt: nowIso() })
      .onConflictDoUpdate({ target: [threadReads.threadId, threadReads.userId], set: { readAt: nowIso() } });
    return {
      id: t.id, kind: t.kind, subject: t.subject, castingId: t.castingId,
      people: people.map((p) => ({ id: p.id, name: p.name, org: p.orgName, orgKind: p.orgKind })),
      messages: rows.map((m) => visible(m, user.id)),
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
    await enforce(db, `msg:${user.id}`, 60, HOUR, 'You’re sending a lot of messages. Please wait a little.');
    const { body } = parse(messageInputSchema, req.body);
    const screen = screenMessage(body);
    const msgId = newId('m');
    await db.insert(messages).values({ id: msgId, threadId: id, senderId: user.id, kind: 'text', body, held: screen.hold, heldReasons: screen.hold ? screen.reasons : null });
    if (screen.hold) await countSpike(db, ctx.monitor, 'held_messages');
    if (!screen.hold) {
      await services.notify(t.participantIds.filter((p) => p !== user.id), { title: user.name || 'New message', body: body.slice(0, 120), link: `/thread/${id}` });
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
    await enforce(db, `msg:${user.id}`, 60, HOUR, 'You’re sending a lot of messages. Please wait a little.');
    const input = parse(z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/),
      durationMinutes: z.number().int().min(5).max(480), area: z.string().min(2).max(60), address: z.string().min(5).max(200),
    }), req.body);
    const msgId = newId('m');
    await db.insert(messages).values({ id: msgId, threadId: id, senderId: user.id, kind: 'callback_invite', body: 'Callback invite', invite: { ...input, state: 'pending' } });
    await services.notify(t.participantIds.filter((p) => p !== user.id), { title: 'Callback invite', body: `${input.date} ${input.time} · ${input.area}`, link: `/thread/${id}` });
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
    if (m.invite.state !== 'pending') throw new HttpError(409, 'already_answered', 'This invite has already been answered.');
    await db.update(messages).set({ invite: { ...m.invite, state: response } }).where(eq(messages.id, id));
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
