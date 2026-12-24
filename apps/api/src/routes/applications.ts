import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  APPLY_BLOCK_MESSAGES, applySchema, canAgencySubmit, canTransition, clashes, decideDirectApplication, STATUS_LABEL,
  selfTapeHost, statusChangeSchema, submitSchema,
} from '@talented/core';
import type { Ctx } from '../context';
import { actingRole, currentUser, requireOrg, requireRole } from '../context';
import { applications, availability, castingRoles, castings, orgs, representations, talentProfiles, threads, users } from '../db/schema';
import { badRequest, conflict, forbidden, HttpError, notFound, parse } from '../http';
import { iso, newId, nowIso } from '../ids';
import { ensureCastingThread, orgUserIds, postSystem } from '../threads';
import { castingView, roleView } from './castings';
import { DAY, enforce } from '../ratelimit';
import { orgsVisibleTo } from '../review';
import { photosFor, headshotsFor } from '../photos';
import { assertCanReachOthers } from '../policy';

export function applicationRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, services } = ctx;

  async function loadRole(roleId: string, viewer: { email: string }) {
    const [row] = await db.select({ r: castingRoles, c: castings }).from(castingRoles)
      .innerJoin(castings, eq(castings.id, castingRoles.castingId)).innerJoin(orgs, eq(orgs.id, castings.postedByOrgId))
      .where(and(eq(castingRoles.id, roleId), eq(orgs.verification, 'verified'), isNull(orgs.suspendedAt), orgsVisibleTo(viewer)));
    if (!row) throw notFound('That role');
    if (row.c.status !== 'open' || new Date(row.c.closesAt).getTime() < Date.now()) throw new HttpError(409, 'closed', 'This casting has closed.');
    return row;
  }

  // Talent applies themselves.
  app.post('/applications', async (req) => {
    const user = await requireRole(ctx, req, 'talent');
    await enforce(db, `apply:${user.id}`, 60, DAY, 'That’s a lot of applications for one day. Try again tomorrow.');
    const input = parse(applySchema, req.body);
    const { r, c } = await loadRole(input.roleId, user);
    const [rep] = await db.select().from(representations).where(and(eq(representations.talentId, user.id), eq(representations.status, 'active')));
    const decision = decideDirectApplication({ role: r, casting: c, representation: rep });
    if (!decision.allowed) throw forbidden(APPLY_BLOCK_MESSAGES[decision.reason], decision.reason);
    if (r.selfTape === 'required' && !input.selfTapeUrl) throw badRequest('This role needs a self-tape.');
    const unknownDates = input.confirmedDates.filter((d) => !r.shootDates.includes(d) && d !== r.fittingDate);
    if (unknownDates.length) throw badRequest('Only confirm dates from this casting.');
    const [dup] = await db.select().from(applications).where(and(eq(applications.roleId, r.id), eq(applications.talentId, user.id)));
    if (dup) throw conflict('You’ve already applied for this role.', 'already_applied');

    const id = newId('a');
    const at = nowIso();
    await db.insert(applications).values({
      id, roleId: r.id, castingId: c.id, talentId: user.id, source: 'direct', agencyId: decision.linkedAgencyId ?? null, status: 'sent',
      answer: input.answer ?? null, confirmedDates: input.confirmedDates, selfTapeUrl: input.selfTapeUrl ?? null,
      history: [{ status: 'sent', at, byUserId: user.id }],
    });
    const threadId = await ensureCastingThread(db, { castingId: c.id, roleId: r.id, talentId: user.id, agencyId: decision.linkedAgencyId });
    await postSystem(db, threadId, user.id, 'Applied');
    const poster = await orgUserIds(db, [c.postedByOrgId]);
    await services.notify(poster, { title: 'New applicant', body: `${user.name} applied for ${r.name}`, link: `/applicants/${c.id}` });
    if (decision.linkedAgencyId && decision.linkedAgencyId !== c.postedByOrgId) {
      // Agency protection: the agency hears about it and is credited on the application.
      const agents = await orgUserIds(db, [decision.linkedAgencyId]);
      await services.notify(agents, { title: 'Direct application, linked to you', body: `${user.name} applied for ${r.name} · ${c.title}`, link: '/agency' });
    }
    return { id, linkedAgencyId: decision.linkedAgencyId ?? null, threadId };
  });

  app.get('/me/applications', async (req) => {
    const user = await requireRole(ctx, req, 'talent');
    const rows = await db.select({ a: applications, r: castingRoles, c: castings, o: orgs }).from(applications)
      .innerJoin(castingRoles, eq(castingRoles.id, applications.roleId))
      .innerJoin(castings, eq(castings.id, applications.castingId))
      .innerJoin(orgs, eq(orgs.id, castings.postedByOrgId))
      .where(eq(applications.talentId, user.id)).orderBy(desc(applications.createdAt)).limit(200);
    return rows.map(({ a, r, c, o }) => ({
      id: a.id,
      status: a.status,
      statusLabel: STATUS_LABEL[a.status],
      source: a.source,
      createdAt: iso(a.createdAt),
      // Stages and times only: the casting team's notes and who moved it stay with them.
      history: a.history.map((h) => ({ status: h.status, at: h.at })),
      casting: castingView(c, o),
      role: roleView(r, c),
    }));
  });

  // Casting side moves stages; talent may withdraw.
  app.post('/applications/:id/status', async (req) => {
    const user = await currentUser(ctx, req);
    const { id } = req.params as { id: string };
    const input = parse(statusChangeSchema, req.body);
    const [row] = await db.select({ a: applications, c: castings, r: castingRoles }).from(applications)
      .innerJoin(castings, eq(castings.id, applications.castingId))
      .innerJoin(castingRoles, eq(castingRoles.id, applications.roleId)).where(eq(applications.id, id));
    if (!row) throw notFound('That application');
    const { a, c, r } = row;

    let actor: 'talent' | 'agency' | 'company';
    if (a.talentId === user.id) actor = 'talent';
    else if (user.orgId && user.orgId === c.postedByOrgId) {
      const org = await assertCanReachOthers(ctx, user);
      actor = actingRole(org!) as 'agency' | 'company';
    } else throw forbidden();
    if (!canTransition(a.status, input.status, actor)) {
      throw new HttpError(409, 'bad_transition', `Can’t move from ${STATUS_LABEL[a.status]} to ${STATUS_LABEL[input.status]}.`);
    }
    const history = [...a.history, { status: input.status, at: nowIso(), byUserId: user.id, ...(input.note ? { note: input.note } : {}) }];
    // Only if nobody moved it meanwhile, so two taps can't record two stages.
    const moved = await db.update(applications).set({ status: input.status, history }).where(and(eq(applications.id, id), eq(applications.status, a.status))).returning({ id: applications.id });
    if (!moved.length) throw conflict('Someone just changed this application. Refresh and try again.', 'changed');

    if (input.status !== 'viewed') {
      const threadId = await ensureCastingThread(db, { castingId: c.id, roleId: r.id, talentId: a.talentId, agencyId: a.agencyId });
      await postSystem(db, threadId, user.id, STATUS_LABEL[input.status]);
      const tell = actor === 'talent' ? await orgUserIds(db, [c.postedByOrgId]) : [a.talentId, ...(await orgUserIds(db, [a.agencyId]))];
      await services.notify(tell, {
        title: `${STATUS_LABEL[input.status]} · ${c.title}`,
        body: actor === 'talent' ? `An applicant withdrew from ${r.name}.` : `${r.name}: ${STATUS_LABEL[input.status].toLowerCase()}.`,
        link: `/thread/${threadId}`,
      });
    }
    return { ok: true, status: input.status };
  });

  /** Applicants for a casting the organisation posted. */
  app.get('/castings/:id/applicants', async (req) => {
    const { org } = await requireOrg(ctx, req, undefined, { verified: true });
    const { id } = req.params as { id: string };
    const [c] = await db.select().from(castings).where(eq(castings.id, id));
    if (!c) throw notFound('That casting');
    if (c.postedByOrgId !== org.id) throw forbidden();
    const rows = await db.select({ a: applications, p: talentProfiles, agency: orgs }).from(applications)
      .innerJoin(talentProfiles, eq(talentProfiles.userId, applications.talentId))
      .leftJoin(orgs, eq(orgs.id, applications.agencyId))
      .where(eq(applications.castingId, id)).orderBy(desc(applications.createdAt));
    const roles = await db.select().from(castingRoles).where(eq(castingRoles.castingId, id));
    const convos = await db.select().from(threads).where(and(eq(threads.kind, 'casting'), eq(threads.castingId, id)));
    const applicantPhotos = await photosFor(ctx, org, rows.map((x) => x.p.userId));
    return {
      casting: { ...castingView(c, org), clientName: c.clientName },
      roles: roles.map((r) => roleView(r, c)),
      applicants: rows.filter(({ a }) => a.status !== 'withdrawn').map(({ a, p, agency }) => ({
        id: a.id,
        roleId: a.roleId,
        status: a.status,
        source: a.source,
        talent: { id: p.userId, name: p.displayName, playingAgeMin: p.playingAgeMin, playingAgeMax: p.playingAgeMax, heightCm: p.heightCm, languages: p.languages, tone: p.tone, hasReel: p.hasReel, bio: p.bio, photos: applicantPhotos.get(p.userId) ?? [] },
        // Representation is shown so the casting team knows who negotiates.
        agency: agency ? { id: agency.id, name: agency.name } : null,
        hasSelfTape: !!a.selfTapeUrl,
        // The host is shown next to the link so the casting team knows where it leads (F10).
        selfTape: a.selfTapeUrl ? { url: a.selfTapeUrl, host: selfTapeHost(a.selfTapeUrl) } : null,
        answer: a.answer,
        threadId: convos.find((t) => t.participantIds.includes(a.talentId))?.id ?? null,
        createdAt: iso(a.createdAt),
      })),
    };
  });

  // Agency submits roster talent to a role.
  app.post('/submissions', async (req) => {
    const { user, org } = await requireOrg(ctx, req, 'agency', { verified: true });
    await enforce(db, `submit:${org.id}`, 200, DAY, 'That’s a lot of submissions for one day. Try again tomorrow.');
    const input = parse(submitSchema, req.body);
    const { r, c } = await loadRole(input.roleId, user);
    if (!canAgencySubmit(r.applicationMode, org.id, c)) throw forbidden('This role doesn’t take agency submissions from you.', 'no_submissions');
    const roster = await db.select().from(representations)
      .where(and(eq(representations.agencyId, org.id), eq(representations.status, 'active'), inArray(representations.talentId, input.talentIds)));
    const rosterIds = new Set(roster.map((x) => x.talentId));
    const notOnRoster = input.talentIds.filter((t) => !rosterIds.has(t));
    if (notOnRoster.length) throw forbidden('You can only submit talent on your roster.', 'not_on_roster');
    const existing = await db.select({ talentId: applications.talentId }).from(applications)
      .where(and(eq(applications.roleId, r.id), inArray(applications.talentId, input.talentIds)));
    const skip = new Set(existing.map((e) => e.talentId));
    const at = nowIso();
    const toAdd = input.talentIds.filter((t) => !skip.has(t));
    const people = toAdd.length ? await db.select().from(users).where(inArray(users.id, toAdd)) : [];
    for (const talentId of toAdd) {
      await db.insert(applications).values({
        id: newId('a'), roleId: r.id, castingId: c.id, talentId, source: 'agency_submission', agencyId: org.id, status: 'sent',
        answer: input.note ?? null, confirmedDates: [], history: [{ status: 'sent', at, byUserId: user.id }],
      });
      const threadId = await ensureCastingThread(db, { castingId: c.id, roleId: r.id, talentId, agencyId: org.id });
      await postSystem(db, threadId, user.id, `Submitted by ${org.name}`);
    }
    if (toAdd.length) {
      await services.notify(await orgUserIds(db, [c.postedByOrgId]), { title: 'New submissions', body: `${org.name} submitted ${toAdd.length} for ${r.name}`, link: `/applicants/${c.id}` });
      await services.notify(toAdd, { title: 'You’ve been submitted', body: `${org.name} submitted you for ${r.name} · ${c.title}`, link: '/applied' });
    }
    return { submitted: toAdd.length, alreadyIn: [...skip], names: people.map((p) => p.name) };
  });

  /** Roster availability on a role's dates, shown before an agency submits. */
  app.get('/roles/:id/roster', async (req) => {
    const { org } = await requireOrg(ctx, req, 'agency', { verified: true });
    const { id } = req.params as { id: string };
    const [r] = await db.select().from(castingRoles).where(eq(castingRoles.id, id));
    if (!r) throw notFound('That role');
    const rows = await db.select({ p: talentProfiles }).from(representations)
      .innerJoin(talentProfiles, eq(talentProfiles.userId, representations.talentId))
      .where(and(eq(representations.agencyId, org.id), eq(representations.status, 'active')));
    const ids = rows.map((x) => x.p.userId);
    const wanted = r.shootDates.length ? r.shootDates : ['1970-01-01'];
    const days = ids.length ? await db.select().from(availability).where(and(inArray(availability.talentId, ids), inArray(availability.date, wanted))) : [];
    const applied = ids.length ? await db.select().from(applications).where(and(eq(applications.roleId, id), inArray(applications.talentId, ids))) : [];
    const roleHeads = await headshotsFor(ctx, org, ids);
    return rows.map(({ p }) => {
      const mine = days.filter((d) => d.talentId === p.userId);
      const app_ = applied.find((a) => a.talentId === p.userId);
      const fitsAge = p.playingAgeMin <= r.ageMax && p.playingAgeMax >= r.ageMin;
      return {
        talentId: p.userId, name: p.displayName, tone: p.tone, photo: roleHeads.get(p.userId) ?? null,
        playingAgeMin: p.playingAgeMin, playingAgeMax: p.playingAgeMax, heightCm: p.heightCm, languages: p.languages,
        fitsAge,
        clashes: clashes(r.shootDates, mine),
        holds: mine.filter((d) => d.state === 'hold' && r.shootDates.includes(d.date)).map((d) => d.date),
        application: app_ ? { status: app_.status, source: app_.source } : null,
      };
    }).sort((a, b) => Number(b.fitsAge) - Number(a.fitsAge) || a.clashes.length - b.clashes.length);
  });
}
