import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db';
import { castingRoles, castings, messages, threads, users } from './db/schema';
import { newId } from './ids';

export async function orgUserIds(db: Db, orgIds: Array<string | null | undefined>): Promise<string[]> {
  const ids = orgIds.filter((x): x is string => !!x);
  if (!ids.length) return [];
  const rows = await db.select({ id: users.id }).from(users).where(inArray(users.orgId, ids));
  return rows.map((r) => r.id);
}

/** Uses the GIN index on participant_ids. */
const includes = (userId: string) => sql`${threads.participantIds} @> ${JSON.stringify([userId])}::jsonb`;

/**
 * One thread per talent per casting. Participants: the talent, the posting
 * organisation's team and, when linked, the talent's agency (agency in the chat).
 */
export async function ensureCastingThread(db: Db, opts: { castingId: string; roleId: string; talentId: string; agencyId?: string | null }) {
  const existing = await db.select().from(threads).where(and(eq(threads.kind, 'casting'), eq(threads.castingId, opts.castingId), includes(opts.talentId))).limit(1);
  const found = existing[0];
  const [c] = await db.select().from(castings).where(eq(castings.id, opts.castingId));
  const [r] = await db.select().from(castingRoles).where(eq(castingRoles.id, opts.roleId));
  const participants = [opts.talentId, ...(await orgUserIds(db, [c?.postedByOrgId, opts.agencyId]))];
  if (found) {
    const merged = [...new Set([...found.participantIds, ...participants])];
    if (merged.length !== found.participantIds.length) await db.update(threads).set({ participantIds: merged }).where(eq(threads.id, found.id));
    return found.id;
  }
  const id = newId('t');
  await db.insert(threads).values({
    id, kind: 'casting', castingId: opts.castingId,
    subject: `${c?.title ?? 'Casting'} · ${(r?.name ?? '').split(',')[0]}`,
    participantIds: [...new Set(participants)],
  });
  return id;
}

export async function ensureRepresentationThread(db: Db, talentId: string, agencyId: string, agencyName: string) {
  const all = await db.select().from(threads).where(and(eq(threads.kind, 'representation'), includes(talentId)));
  const agents = await orgUserIds(db, [agencyId]);
  const found = all.find((t) => agents.some((a) => t.participantIds.includes(a)));
  if (found) return found.id;
  const id = newId('t');
  await db.insert(threads).values({ id, kind: 'representation', subject: agencyName, participantIds: [talentId, ...agents] });
  return id;
}

export async function postSystem(db: Db, threadId: string, senderId: string, body: string) {
  await db.insert(messages).values({ id: newId('m'), threadId, senderId, kind: 'status', body });
}
