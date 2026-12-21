import type { FastifyInstance } from 'fastify';
import { addDays, availabilityInputSchema, packageInputSchema, STATUS_LABEL } from '@talented/core';
import { and, desc, eq, gte, inArray, isNull, lte, ne, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Ctx } from '../context';
import { requireOrg, requireRole } from '../context';
import { applications, availability, castingRoles, castings, messages, orgs, packages, representations, talentProfiles, users } from '../db/schema';
import { forbidden, HttpError, notFound, parse } from '../http';
import { iso, newId, newToken, today } from '../ids';
import { ensureRepresentationThread } from '../threads';
import { headshotsFor, photosFor, type PhotoView } from '../photos';
import { blockedAmong } from '../policy';
import { DAY, enforce, HOUR } from '../ratelimit';

const ACTIVE = ['sent', 'viewed', 'shortlisted', 'callback'] as const;

export function agencyRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, config, services } = ctx;

  async function rosterIds(agencyId: string) {
    const rows = await db.select({ id: representations.talentId }).from(representations)
      .where(and(eq(representations.agencyId, agencyId), eq(representations.status, 'active')));
    return rows.map((r) => r.id);
  }

  /** What needs the agency's attention first. */
  app.get('/agency/today', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency');
    const rows = await db.select({ a: applications, r: castingRoles, c: castings, p: talentProfiles }).from(applications)
      .innerJoin(castingRoles, eq(castingRoles.id, applications.roleId))
      .innerJoin(castings, eq(castings.id, applications.castingId))
      .innerJoin(talentProfiles, eq(talentProfiles.userId, applications.talentId))
      .where(and(eq(applications.agencyId, org.id), inArray(applications.status, [...ACTIVE])))
      .orderBy(desc(applications.createdAt));
    const heads = await headshotsFor(ctx, org, rows.map((x) => x.p.userId));
    const needsReply = rows
      .filter(({ a, c }) => a.status === 'callback' || (a.source === 'direct' && a.status === 'sent' && c.postedByOrgId !== org.id))
      .map(({ a, r, c, p }) => ({
        applicationId: a.id,
        kind: a.status === 'callback' ? 'callback' : 'direct_application',
        talent: { id: p.userId, name: p.displayName, tone: p.tone, photo: heads.get(p.userId) ?? null },
        castingId: c.id, castingTitle: c.title, roleName: r.name,
        createdAt: iso(a.createdAt),
      }));
    const openCastings = await db.select({ c: castings, o: orgs }).from(castings).innerJoin(orgs, eq(orgs.id, castings.postedByOrgId))
      .where(and(eq(castings.status, 'open'), ne(castings.postedByOrgId, org.id), gte(castings.closesAt, new Date().toISOString())))
      .orderBy(castings.closesAt).limit(10);
    const roles = openCastings.length ? await db.select().from(castingRoles).where(inArray(castingRoles.castingId, openCastings.map((x) => x.c.id))) : [];
    return {
      agency: { id: org.id, name: org.name },
      needsReply,
      inProgress: rows.length,
      newCastings: openCastings.map(({ c, o }) => ({
        id: c.id, title: c.title, posterName: o.name, closesAt: iso(c.closesAt),
        roles: roles.filter((r) => r.castingId === c.id && r.applicationMode !== 'direct_only').map((r) => ({ id: r.id, name: r.name })),
      })).filter((c) => c.roles.length),
    };
  });

  /** Roster with seven days of availability from `from` (default today). */
  app.get('/agency/roster', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency');
    const { from } = parse(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query);
    const start = from ?? today();
    const end = addDays(start, 6);
    const rows = await db.select({ rep: representations, p: talentProfiles }).from(representations)
      .innerJoin(talentProfiles, eq(talentProfiles.userId, representations.talentId))
      .where(and(eq(representations.agencyId, org.id), eq(representations.status, 'active')));
    const ids = rows.map((r) => r.p.userId);
    const days = ids.length ? await db.select().from(availability).where(and(inArray(availability.talentId, ids), gte(availability.date, start), lte(availability.date, addDays(start, 13)))) : [];
    const active = ids.length ? await db.select({ a: applications, c: castings }).from(applications).innerJoin(castings, eq(castings.id, applications.castingId))
      .where(and(inArray(applications.talentId, ids), inArray(applications.status, [...ACTIVE]))) : [];
    const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const rosterHeads = await headshotsFor(ctx, org, ids);
    const talent = rows.map(({ rep, p }) => {
      const mine = days.filter((d) => d.talentId === p.userId);
      const top = active.filter((x) => x.a.talentId === p.userId).sort((x, y) => ACTIVE.indexOf(y.a.status as never) - ACTIVE.indexOf(x.a.status as never))[0];
      return {
        id: p.userId, name: p.displayName, tone: p.tone, photo: rosterHeads.get(p.userId) ?? null, divisions: rep.divisions,
        week: dates.map((date) => mine.find((d) => d.date === date)?.state ?? null),
        calendarStale: mine.length === 0,
        status: top ? `${STATUS_LABEL[top.a.status]} · ${top.c.title}` : p.photoCount < 3 ? 'Profile needs photos' : !p.hasReel ? 'Profile missing a reel' : null,
      };
    });
    return { from: start, to: end, dates, talent, staleCount: talent.filter((t) => t.calendarStale).length };
  });

  app.get('/agency/roster/:talentId', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency');
    const { talentId } = req.params as { talentId: string };
    const [row] = await db.select({ rep: representations, p: talentProfiles }).from(representations)
      .innerJoin(talentProfiles, eq(talentProfiles.userId, representations.talentId))
      .where(and(eq(representations.agencyId, org.id), eq(representations.talentId, talentId)));
    if (!row) throw notFound('That talent');
    const start = today();
    const days = await db.select().from(availability).where(and(eq(availability.talentId, talentId), gte(availability.date, start), lte(availability.date, addDays(start, 13))));
    const work = await db.select({ a: applications, r: castingRoles, c: castings }).from(applications)
      .innerJoin(castingRoles, eq(castingRoles.id, applications.roleId)).innerJoin(castings, eq(castings.id, applications.castingId))
      .where(and(eq(applications.talentId, talentId), inArray(applications.status, [...ACTIVE, 'booked'])));
    return {
      profile: row.p,
      photos: (await photosFor(ctx, org, [talentId])).get(talentId) ?? [],
      representation: { divisions: row.rep.divisions, directRule: row.rep.directRule, notes: row.rep.notes },
      calendar: Array.from({ length: 14 }, (_, i) => {
        const date = addDays(start, i);
        const d = days.find((x) => x.date === date);
        return { date, state: d?.state ?? null, note: d?.note ?? null };
      }),
      inProgress: work.map(({ a, r, c }) => ({ id: a.id, status: a.status, statusLabel: STATUS_LABEL[a.status], castingTitle: c.title, roleName: r.name, source: a.source })),
    };
  });

  app.patch('/agency/roster/:talentId', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency', { verified: true });
    const { talentId } = req.params as { talentId: string };
    const input = parse(z.object({ notes: z.string().max(2000).optional(), directRule: z.enum(['cc_me', 'through_me', 'freelance_outside_divisions']).optional() }), req.body);
    const res = await db.update(representations).set(input).where(and(eq(representations.agencyId, org.id), eq(representations.talentId, talentId))).returning();
    if (!res.length) throw notFound('That talent');
    return { ok: true };
  });

  /** Ask everyone whose calendar is empty for the next two weeks to update it. */
  app.post('/agency/nudge', async (req) => {
    const { user, org } = await requireOrg(ctx, req, 'agency', { verified: true });
    await enforce(db, `nudge:${org.id}`, 3, DAY, 'You can nudge your roster up to three times a day.');
    const ids = await rosterIds(org.id);
    const start = today();
    const withDays = ids.length ? await db.selectDistinct({ id: availability.talentId }).from(availability)
      .where(and(inArray(availability.talentId, ids), gte(availability.date, start), lte(availability.date, addDays(start, 13)))) : [];
    const stale = ids.filter((id) => !withDays.some((w) => w.id === id));
    for (const talentId of stale) {
      const threadId = await ensureRepresentationThread(db, talentId, org.id, org.name);
      await db.insert(messages).values({ id: newId('m'), threadId, senderId: user.id, kind: 'text', body: 'Please update your calendar for the next two weeks, so we can submit you for castings.' });
    }
    await services.notify(stale, { title: org.name, body: 'Please update your calendar for the next two weeks.', link: '/calendar' });
    return { nudged: stale.length };
  });

  /**
   * Scout: freelance talent who have chosen to be found (F4). Only verified
   * agencies can search, results are capped, and searches are rate limited so the
   * directory can't be scraped.
   */
  app.get('/agency/scout', async (req) => {
    const { user, org } = await requireOrg(ctx, req, 'agency', { verified: true });
    await enforce(db, `scout:${user.id}`, 120, HOUR, 'That’s a lot of searches. Please wait a little and try again.');
    const q = parse(z.object({
      language: z.string().optional(),
      ageMin: z.coerce.number().int().optional(),
      ageMax: z.coerce.number().int().optional(),
      workType: z.enum(['acting', 'modelling', 'voiceover', 'hosting', 'extras', 'kol']).optional(),
    }), req.query);
    const represented = await db.selectDistinct({ id: representations.talentId }).from(representations).where(eq(representations.status, 'active'));
    const repIds = represented.map((r) => r.id);
    const scoutRows = await db.select().from(talentProfiles).innerJoin(users, eq(users.id, talentProfiles.userId))
      .where(and(eq(talentProfiles.openToRepresentation, true), eq(users.status, 'active'), isNull(users.deletionRequestedAt), repIds.length ? notInArray(talentProfiles.userId, repIds) : undefined))
      .then((r) => r.map((x) => x.talent_profiles));
    // Talent who blocked anyone at this agency (or were blocked by it) never show up.
    const blockedIds = await blockedAmong(ctx, user.id, scoutRows.map((p) => p.userId));
    const rows = scoutRows;
    const scoutHeads = await headshotsFor(ctx, org, rows.map((p) => p.userId));
    return rows.filter((p) =>
      (!q.language || p.languages.includes(q.language)) &&
      (q.ageMin === undefined || p.playingAgeMax >= q.ageMin) &&
      (q.ageMax === undefined || p.playingAgeMin <= q.ageMax) &&
      (!q.workType || p.workTypes.includes(q.workType)),
    ).filter((p) => !blockedIds.has(p.userId)).slice(0, 50).map((p) => ({ id: p.userId, name: p.displayName, tone: p.tone, photo: scoutHeads.get(p.userId) ?? null, playingAgeMin: p.playingAgeMin, playingAgeMax: p.playingAgeMax, heightCm: p.heightCm, languages: p.languages, workTypes: p.workTypes, region: p.region, hasReel: p.hasReel }));
  });

  // ---------- packages ----------

  app.post('/packages', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency', { verified: true });
    await enforce(db, `packages:${org.id}`, 30, DAY, 'That’s a lot of packages for one day. Try again tomorrow.');
    const input = parse(packageInputSchema, req.body);
    const roster = new Set(await rosterIds(org.id));
    if (input.talentIds.some((t) => !roster.has(t))) throw forbidden('Packages can only include your roster.', 'not_on_roster');
    const id = newId('p');
    const token = newToken();
    const expiresAt = new Date(Date.now() + input.expiresInDays * 86400_000).toISOString();
    await db.insert(packages).values({ id, agencyId: org.id, title: input.title, clientName: input.clientName, talentIds: input.talentIds, show: input.show, token, expiresAt });
    return { id, token, url: `${config.publicWebUrl}/p/${token}`, expiresAt };
  });

  app.get('/packages', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency');
    const rows = await db.select().from(packages).where(eq(packages.agencyId, org.id)).orderBy(desc(packages.createdAt));
    return rows.map((p) => ({ ...p, url: `${config.publicWebUrl}/p/${p.token}`, expiresAt: iso(p.expiresAt), createdAt: iso(p.createdAt) }));
  });

  /** Public package page data: no account needed, never contact details. */
  app.get('/public/packages/:token', async (req) => {
    await enforce(db, `pkg-view:${req.ip}`, 120, HOUR);
    const { token } = req.params as { token: string };
    const [p] = await db.select({ p: packages, o: orgs }).from(packages).innerJoin(orgs, eq(orgs.id, packages.agencyId)).where(eq(packages.token, token));
    if (!p) throw notFound('That package');
    if (new Date(p.p.expiresAt).getTime() < Date.now()) throw new HttpError(410, 'expired', 'This package link has expired. Ask the agency for a new one.');
    const profiles = await db.select().from(talentProfiles).where(inArray(talentProfiles.userId, p.p.talentIds));
    const order = new Map(p.p.talentIds.map((id, i) => [id, i]));
    // Photos only when the agency chose to share them, and only while it is verified.
    const pkgPhotos = p.p.show.photos ? await photosFor(ctx, p.o, p.p.talentIds) : new Map<string, PhotoView[]>();
    return {
      title: p.p.title,
      agency: { name: p.o.name, verified: p.o.verification === 'verified' },
      clientName: p.p.clientName,
      expiresAt: iso(p.p.expiresAt),
      show: p.p.show,
      talent: profiles.sort((a, b) => order.get(a.userId)! - order.get(b.userId)!).map((t) => ({
        id: t.userId,
        name: t.displayName,
        tone: t.tone,
        playingAge: `${t.playingAgeMin}–${t.playingAgeMax}`,
        ...(p.p.show.sizes ? { heightCm: t.heightCm, languages: t.languages } : {}),
        ...(p.p.show.photos ? { photoCount: t.photoCount, photos: (pkgPhotos.get(t.userId) ?? []).slice(0, 6).map(({ url, thumbUrl, width, height }) => ({ url, thumbUrl, width, height })) } : {}),
        ...(p.p.show.reels ? { hasReel: t.hasReel } : {}),
      })),
    };
  });

  // ---------- talent calendar ----------

  app.get('/me/availability', async (req) => {
    const user = await requireRole(ctx, req, 'talent');
    const rows = await db.select().from(availability).where(and(eq(availability.talentId, user.id), gte(availability.date, today())));
    return rows;
  });

  app.put('/me/availability', async (req) => {
    const user = await requireRole(ctx, req, 'talent');
    const { days } = parse(availabilityInputSchema, req.body);
    for (const d of days) {
      await db.insert(availability).values({ talentId: user.id, date: d.date, state: d.state, note: d.note ?? null })
        .onConflictDoUpdate({ target: [availability.talentId, availability.date], set: { state: d.state, note: d.note ?? null } });
    }
    return { ok: true, saved: days.length };
  });
}
