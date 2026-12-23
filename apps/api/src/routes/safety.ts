import type { FastifyInstance } from 'fastify';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { audit } from '../audit';
import type { Ctx } from '../context';
import { currentUser } from '../context';
import { blocks, castings, messages, orgs, reports, threads, users } from '../db/schema';
import { badRequest, forbidden, notFound, parse } from '../http';
import { iso, newId } from '../ids';
import { DAY, enforce } from '../ratelimit';
import { countSpike } from '../monitoring';

export const REPORT_REASONS = ['scam', 'asks_for_money', 'harassment', 'inappropriate', 'fake', 'other'] as const;

/** Report and block (SECURITY.md F12, §4.6). Reports go to the admin queue (B7). */
export function safetyRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  /** Whether two people share a conversation, which is when one can report or block the other. */
  async function shareThread(a: string, b: string) {
    const [row] = await db.select({ id: threads.id }).from(threads)
      .where(sql`${threads.participantIds} @> ${JSON.stringify([a, b])}::jsonb`).limit(1);
    return !!row;
  }

  app.post('/reports', async (req) => {
    const user = await currentUser(ctx, req);
    const input = parse(z.object({
      subjectType: z.enum(['user', 'message', 'casting']),
      subjectId: z.string().min(1).max(60),
      reason: z.enum(REPORT_REASONS),
      note: z.string().trim().max(1000).optional(),
    }), req.body);
    await enforce(db, `reports:${user.id}`, 20, DAY, 'You’ve sent a lot of reports today. Email support@talented.sg if it’s urgent.');
    // You can only report what you can see.
    if (input.subjectType === 'message') {
      const [m] = await db.select({ m: messages, t: threads }).from(messages).innerJoin(threads, eq(threads.id, messages.threadId)).where(eq(messages.id, input.subjectId));
      if (!m || !m.t.participantIds.includes(user.id)) throw notFound('That message');
      if (m.m.senderId === user.id) throw badRequest('You can’t report your own message.');
    } else if (input.subjectType === 'user') {
      if (input.subjectId === user.id) throw badRequest('You can’t report yourself.');
      if (!(await shareThread(user.id, input.subjectId))) throw notFound('That person');
    } else {
      const [c] = await db.select({ id: castings.id }).from(castings).where(and(eq(castings.id, input.subjectId), ne(castings.status, 'draft')));
      if (!c) throw notFound('That casting');
    }
    const id = newId('rep');
    await db.insert(reports).values({ id, reporterId: user.id, ...input, note: input.note ?? null });
    await countSpike(db, ctx.monitor, 'reports');
    await audit(db, { actorType: 'user', actorId: user.id, action: 'report.created', subjectType: input.subjectType, subjectId: input.subjectId, detail: { reportId: id, reason: input.reason } });
    return { id, message: 'Thanks. Our team reviews every report, usually within a day.' };
  });

  app.get('/me/blocks', async (req) => {
    const user = await currentUser(ctx, req);
    const rows = await db.select({ id: users.id, name: users.name, org: orgs.name, createdAt: blocks.createdAt })
      .from(blocks).innerJoin(users, eq(users.id, blocks.blockedId)).leftJoin(orgs, eq(orgs.id, users.orgId))
      .where(eq(blocks.blockerId, user.id)).orderBy(desc(blocks.createdAt));
    return rows.map((r) => ({ id: r.id, name: r.org ?? r.name, createdAt: iso(r.createdAt) }));
  });

  app.post('/blocks', async (req) => {
    const user = await currentUser(ctx, req);
    const { userId } = parse(z.object({ userId: z.string().min(1).max(60) }), req.body);
    await enforce(db, `blocks:${user.id}`, 100, DAY);
    if (userId === user.id) throw badRequest('You can’t block yourself.');
    const [target] = await db.select({ id: users.id, orgId: users.orgId }).from(users).where(eq(users.id, userId));
    if (!target || !(await shareThread(user.id, userId))) throw notFound('That person');
    if (target.orgId && target.orgId === user.orgId) throw forbidden('You can’t block someone in your own organisation.');
    await db.insert(blocks).values({ blockerId: user.id, blockedId: userId }).onConflictDoNothing();
    await audit(db, { actorType: 'user', actorId: user.id, action: 'block.created', subjectType: 'user', subjectId: userId });
    return { ok: true };
  });

  app.delete('/blocks/:userId', async (req) => {
    const user = await currentUser(ctx, req);
    const { userId } = req.params as { userId: string };
    await db.delete(blocks).where(and(eq(blocks.blockerId, user.id), eq(blocks.blockedId, userId)));
    await audit(db, { actorType: 'user', actorId: user.id, action: 'block.removed', subjectType: 'user', subjectId: userId });
    return { ok: true };
  });
}
