import type { FastifyInstance } from 'fastify';
import { and, asc, count, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import {
  APPLY_BLOCK_MESSAGES, castingInputSchema, clientLabel, decideDirectApplication, feeNote, fitReasons, formatSgd,
  usageLong, usageShort, type Casting, type CastingRole,
} from '@talented/core';
import { z } from 'zod';
import type { Ctx, OrgRow } from '../context';
import { currentUser, requireOrg } from '../context';
import { applications, availability, castingRoles, castings, orgs, representations, talentProfiles } from '../db/schema';
import { badRequest, forbidden, notFound, parse } from '../http';
import { iso, newId, nowIso, today } from '../ids';
import { DAY, enforce } from '../ratelimit';

type CastingRow = typeof castings.$inferSelect;
type RoleRow = typeof castingRoles.$inferSelect;

export function castingView(c: CastingRow, poster: Pick<OrgRow, 'name' | 'verification'>) {
  const asCasting = c as unknown as Casting;
  return {
    id: c.id,
    title: c.title,
    category: c.category,
    status: c.status,
    closesAt: iso(c.closesAt),
    location: c.location,
    usage: c.usage,
    usageShort: usageShort(c.usage),
    usageLong: usageLong(c.usage),
    posterType: c.posterType,
    postedByOrgId: c.postedByOrgId,
    posterName: poster.name,
    posterVerified: poster.verification === 'verified',
    client: clientLabel(asCasting) ?? null,
    agencyCommissionPct: c.agencyCommissionPct,
    featured: c.featured,
    createdAt: iso(c.createdAt),
  };
}

export function roleView(r: RoleRow, c: CastingRow) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    ageMin: r.ageMin,
    ageMax: r.ageMax,
    fee: formatSgd(r.feeCents),
    feeCents: r.feeCents,
    feeNote: feeNote(r as CastingRole, c as unknown as Casting),
    shootDates: r.shootDates,
    fittingDate: r.fittingDate,
    applicationMode: r.applicationMode,
    languages: r.languages ?? [],
    screeningQuestion: r.screeningQuestion,
    selfTape: r.selfTape,
  };
}

export function castingRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  /** Public casting list and page for the website and shared links: no account, no talent-specific data. */
  app.get('/public/castings', async () => {
    const rows = await db.select({ c: castings, o: orgs }).from(castings)
      .innerJoin(orgs, eq(orgs.id, castings.postedByOrgId))
      .where(and(eq(castings.status, 'open'), gt(castings.closesAt, nowIso())))
      .orderBy(desc(castings.featured), asc(castings.closesAt)).limit(12);
    const ids = rows.map((r) => r.c.id);
    const roles = ids.length ? await db.select().from(castingRoles).where(inArray(castingRoles.castingId, ids)) : [];
    return rows.map(({ c, o }) => ({ ...castingView(c, o), roles: roles.filter((r) => r.castingId === c.id).map((r) => roleView(r, c)) }));
  });

  app.get('/public/castings/:id', async (req) => {
    const { id } = req.params as { id: string };
    const [row] = await db.select({ c: castings, o: orgs }).from(castings).innerJoin(orgs, eq(orgs.id, castings.postedByOrgId)).where(eq(castings.id, id));
    if (!row) throw notFound('That casting');
    const roles = await db.select().from(castingRoles).where(eq(castingRoles.castingId, id));
    return { ...castingView(row.c, row.o), roles: roles.map((r) => roleView(r, row.c)) };
  });

  /** Talent's view of the open castings, with what they can do on each role. */
  app.get('/castings', async (req) => {
    const user = await currentUser(ctx, req);
    const { filter } = parse(z.object({ filter: z.enum(['all', 'closing', 'tvc', 'ecom', 'print', 'event']).default('all') }), req.query);
    const rows = await db.select({ c: castings, o: orgs }).from(castings)
      .innerJoin(orgs, eq(orgs.id, castings.postedByOrgId))
      .where(and(eq(castings.status, 'open'), gt(castings.closesAt, nowIso())))
      .orderBy(desc(castings.featured), asc(castings.closesAt));
    const filtered = rows.filter(({ c }) => {
      if (filter === 'closing') return new Date(c.closesAt).getTime() - Date.now() < 3 * 86400_000;
      if (filter === 'all') return true;
      return c.category === filter;
    });
    const castingIds = filtered.map((r) => r.c.id);
    const roles = castingIds.length ? await db.select().from(castingRoles).where(inArray(castingRoles.castingId, castingIds)) : [];
    const ctxTalent = await talentContext(user.id);
    return filtered.map(({ c, o }) => ({
      ...castingView(c, o),
      roles: roles.filter((r) => r.castingId === c.id).map((r) => ({ ...roleView(r, c), ...forTalent(ctxTalent, r, c) })),
    }));
  });

  app.get('/castings/:id', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const [row] = await db.select({ c: castings, o: orgs }).from(castings).innerJoin(orgs, eq(orgs.id, castings.postedByOrgId)).where(eq(castings.id, id));
    if (!row) throw notFound('That casting');
    const roles = await db.select().from(castingRoles).where(eq(castingRoles.castingId, id));
    const ctxTalent = await talentContext(user.id);
    return { ...castingView(row.c, row.o), roles: roles.map((r) => ({ ...roleView(r, row.c), ...forTalent(ctxTalent, r, row.c) })) };
  });

  /** Post a casting. Companies post their own; agencies post for clients who came to them directly. */
  app.post('/castings', async (req) => {
    const { org } = await requireOrg(ctx, req, undefined, { verified: true });
    await enforce(db, `castings:${org.id}`, 10, DAY, 'That’s a lot of castings for one day. Try again tomorrow.');
    const input = parse(castingInputSchema, req.body);
    if (org.kind === 'company') {
      if (input.agencyCommissionPct) throw badRequest('Only agencies add a commission.');
      if (input.roles.some((r) => r.applicationMode === 'roster_only' || r.applicationMode === 'roster_and_freelancers')) {
        throw badRequest('Roster options are for agency-posted castings.');
      }
    }
    if (new Date(input.closesAt).getTime() <= Date.now()) throw badRequest('The closing date has already passed.');
    const id = newId('c');
    const { roles, ...casting } = input;
    await db.transaction(async (tx) => {
      await tx.insert(castings).values({
        id, ...casting, postedByOrgId: org.id, posterType: org.kind, status: 'open',
        clientHidden: casting.clientHidden ?? false, agencyCommissionPct: casting.agencyCommissionPct ?? null,
      });
      await tx.insert(castingRoles).values(roles.map((r) => ({ id: newId('r'), castingId: id, ...r })));
    });
    return { id };
  });

  app.post('/castings/:id/close', async (req) => {
    const { org } = await requireOrg(ctx, req);
    const { id } = req.params as { id: string };
    const [c] = await db.select().from(castings).where(eq(castings.id, id));
    if (!c) throw notFound('That casting');
    if (c.postedByOrgId !== org.id) throw forbidden();
    await db.update(castings).set({ status: 'closed' }).where(eq(castings.id, id));
    return { ok: true };
  });

  /** The organisation's own castings with applicant counts. */
  app.get('/org/castings', async (req) => {
    const { org } = await requireOrg(ctx, req);
    const rows = await db.select().from(castings).where(eq(castings.postedByOrgId, org.id)).orderBy(desc(castings.createdAt));
    const ids = rows.map((r) => r.id);
    const counts = ids.length
      ? await db.select({ castingId: applications.castingId, status: applications.status, n: count() }).from(applications)
        .where(inArray(applications.castingId, ids)).groupBy(applications.castingId, applications.status)
      : [];
    const roles = ids.length ? await db.select().from(castingRoles).where(inArray(castingRoles.castingId, ids)) : [];
    return rows.map((c) => {
      const mine = counts.filter((x) => x.castingId === c.id);
      const total = mine.filter((x) => x.status !== 'withdrawn').reduce((a, x) => a + x.n, 0);
      const fresh = mine.filter((x) => x.status === 'sent').reduce((a, x) => a + x.n, 0);
      const shortlisted = mine.filter((x) => ['shortlisted', 'callback', 'booked'].includes(x.status)).reduce((a, x) => a + x.n, 0);
      return {
        ...castingView(c, org),
        clientName: c.clientName,
        roles: roles.filter((r) => r.castingId === c.id).map((r) => roleView(r, c)),
        counts: { total, new: fresh, shortlisted },
      };
    });
  });

  // ---------- helpers ----------

  async function talentContext(userId: string) {
    const [profile] = await db.select().from(talentProfiles).where(eq(talentProfiles.userId, userId));
    if (!profile) return null;
    const [rep] = await db.select().from(representations).where(and(eq(representations.talentId, userId), eq(representations.status, 'active')));
    const days = await db.select().from(availability).where(and(eq(availability.talentId, userId), sql`${availability.date} >= ${today()}`));
    const mine = await db.select({ roleId: applications.roleId, status: applications.status, id: applications.id }).from(applications).where(eq(applications.talentId, userId));
    const [agency] = rep ? await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, rep.agencyId)) : [];
    return { profile, rep, days, mine, agencyName: agency?.name ?? null };
  }

  function forTalent(t: Awaited<ReturnType<typeof talentContext>>, r: RoleRow, c: CastingRow) {
    if (!t) return {};
    const decision = decideDirectApplication({ role: r, casting: c, representation: t.rep });
    const existing = t.mine.find((a) => a.roleId === r.id);
    return {
      fit: fitReasons({ ...r, languages: r.languages ?? undefined }, t.profile, t.days),
      myApplication: existing ? { id: existing.id, status: existing.status } : null,
      canApply: decision.allowed,
      // The agency's name, for "Starlight Talent will be copied and credited".
      linkedAgency: decision.allowed && decision.linkedAgencyId ? t.agencyName : null,
      blockedReason: decision.allowed ? null : APPLY_BLOCK_MESSAGES[decision.reason],
    };
  }
}
