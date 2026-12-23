import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, count, desc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { namesMatch } from '../acra';
import { audit } from '../audit';
import type { Ctx } from '../context';
import {
  acraChecks, adminSessions, admins, auditLog, castings, messages, orgs, reports, signInCodes, threads, users,
} from '../db/schema';
import { HttpError, notFound, parse } from '../http';
import type { Db } from '../db';
import type { Services } from '../services';
import { iso } from '../ids';
import { block, blockedFor, clear, DAY, enforce, hit, HOUR, subjectKey } from '../ratelimit';
import { revokeAllSessions } from '../sessions';
import { newTotpSecret, openSecret, otpauthUri, sealSecret, verifyTotp } from '../totp';
import { countSpike } from '../monitoring';

/**
 * The admin page's API (ROADMAP B7). Separate from user sign-in in every way:
 * only emails in ADMIN_EMAILS, an email code AND an authenticator code, opaque
 * session tokens (prefix adm_) that expire after 30 idle minutes or 8 hours,
 * and every action written to the audit log.
 */

const ADMIN_IDLE_MS = 30 * 60 * 1000;
const ADMIN_MAX_MS = 8 * HOUR;
const CODE_TTL_MS = 10 * 60 * 1000;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const signInAgain = () => new HttpError(401, 'admin_unauthenticated', 'Please sign in to the admin page.');

export interface AdminActor { email: string }

export async function requireAdmin(ctx: Ctx, req: FastifyRequest): Promise<AdminActor> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer adm_')) throw signInAgain();
  const [s] = await ctx.db.select().from(adminSessions).where(eq(adminSessions.tokenHash, sha256(header.slice(7))));
  const now = Date.now();
  if (!s || s.revokedAt || new Date(s.expiresAt).getTime() <= now || new Date(s.lastUsedAt).getTime() + ADMIN_IDLE_MS <= now) throw signInAgain();
  // Removing an email from ADMIN_EMAILS ends its access straight away.
  if (!ctx.config.adminEmails.includes(s.email)) throw signInAgain();
  await ctx.db.update(adminSessions).set({ lastUsedAt: new Date(now).toISOString() }).where(eq(adminSessions.tokenHash, s.tokenHash));
  return { email: s.email };
}

export function adminRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, config, services } = ctx;
  const codeKey = (email: string) => `admin:${email}`;
  const codeHash = (email: string, code: string) => createHmac('sha256', config.codePepper).update(`admin:${email}:${code}`).digest('hex');
  const who = (email: string) => subjectKey(config.codePepper, `admin:${email}`);
  const locked = () => new HttpError(429, 'locked', 'Admin sign-in is paused for this email. Try again in an hour.', 3600);

  async function startAdminSession(email: string, req: FastifyRequest) {
    const token = `adm_${randomBytes(32).toString('base64url')}`;
    await db.insert(adminSessions).values({ tokenHash: sha256(token), email, expiresAt: new Date(Date.now() + ADMIN_MAX_MS).toISOString() });
    await audit(db, { actorType: 'admin', actorId: email, action: 'admin.signed_in', subjectType: 'admin', subjectId: email, detail: { ip: req.client.key } });
    return { token, expiresIn: ADMIN_MAX_MS / 1000 };
  }

  async function failure(email: string) {
    await countSpike(db, ctx.monitor, 'admin_failures');
    const f = await hit(db, `admin-fail:${who(email)}`, 10, DAY);
    if (f.count >= 10) {
      await block(db, `admin-lock:${who(email)}`, HOUR);
      await db.delete(signInCodes).where(eq(signInCodes.email, codeKey(email)));
      throw locked();
    }
  }

  // ---------- sign-in ----------

  app.post('/admin/auth/code', async (req) => {
    const { email } = parse(z.object({ email: z.email().max(200) }), req.body);
    const e = email.toLowerCase();
    await enforce(db, `admin-code:ip:${req.client.key}`, 10, HOUR);
    await enforce(db, `admin-code:${who(e)}`, 5, HOUR);
    // Same answer whether or not the email is an admin.
    if (config.adminEmails.includes(e)) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
      await db.insert(signInCodes).values({ email: codeKey(e), codeHash: codeHash(e, code), attempts: 0, expiresAt })
        .onConflictDoUpdate({ target: signInCodes.email, set: { codeHash: codeHash(e, code), attempts: 0, expiresAt } });
      await db.insert(admins).values({ email: e }).onConflictDoNothing();
      await services.sendAdminCode?.(e, code);
    }
    return { sent: true };
  });

  app.post('/admin/auth/verify', async (req) => {
    const input = parse(z.object({ email: z.email(), code: z.string().regex(/^\d{6}$/), totp: z.string().regex(/^\d{6}$/).optional() }), req.body);
    const e = input.email.toLowerCase();
    await enforce(db, `admin-verify:ip:${req.client.key}`, 30, HOUR);
    if (await blockedFor(db, `admin-lock:${who(e)}`)) throw locked();
    // One answer, and one lockout count, whether the email isn't an admin's, has no code,
    // or the code is wrong: otherwise the difference says which emails are admins.
    const wrong = async () => {
      await failure(e);
      return new HttpError(400, 'wrong_code', 'That code isn’t right, or it has expired. Ask for a new one if you need it.');
    };
    // One of the five tries is taken before comparing, in one statement (finding P2).
    const [row] = config.adminEmails.includes(e) ? await db.update(signInCodes).set({ attempts: sql`${signInCodes.attempts} + 1` })
      .where(and(eq(signInCodes.email, codeKey(e)), lt(signInCodes.attempts, 5), gt(signInCodes.expiresAt, new Date().toISOString()))).returning() : [];
    if (!row) throw await wrong();
    const takeCode = async () => (await db.delete(signInCodes).where(and(eq(signInCodes.email, codeKey(e)), eq(signInCodes.codeHash, row.codeHash))).returning({ email: signInCodes.email })).length > 0;
    const [admin] = await db.select().from(admins).where(eq(admins.email, e));
    const codeOk = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(codeHash(e, input.code)));

    // First sign-in: no authenticator yet. Offer one to enrol; the session starts once a code from it is confirmed.
    if (codeOk && admin && !admin.totpSecret) {
      if (!(await takeCode())) throw await wrong();
      const secret = newTotpSecret();
      const enrolToken = randomBytes(24).toString('base64url');
      await db.update(admins).set({ pendingTotpSecret: sealSecret(config.codePepper, secret), enrolTokenHash: sha256(enrolToken), enrolExpiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString() }).where(eq(admins.email, e));
      return { enrol: { token: enrolToken, secret, uri: otpauthUri(secret, e) } };
    }

    const step = codeOk && admin?.totpSecret && input.totp ? verifyTotp(openSecret(config.codePepper, admin.totpSecret), input.totp, admin.lastTotpStep) : null;
    const wrongTotp = async () => { await failure(e); return new HttpError(400, 'wrong_totp', 'That authenticator code isn’t right.'); };
    if (!codeOk) throw await wrong();
    if (step === null) throw await wrongTotp();
    // Moving the step forward only once stops two requests using the same authenticator code.
    const moved = await db.update(admins).set({ lastTotpStep: step })
      .where(and(eq(admins.email, e), or(isNull(admins.lastTotpStep), lt(admins.lastTotpStep, step)))).returning({ email: admins.email });
    if (!moved.length) throw await wrongTotp();
    if (!(await takeCode())) throw await wrong();
    await clear(db, `admin-fail:${who(e)}`);
    return startAdminSession(e, req);
  });

  app.post('/admin/auth/enrol', async (req) => {
    const input = parse(z.object({ email: z.email(), token: z.string().min(20).max(100), totp: z.string().regex(/^\d{6}$/) }), req.body);
    const e = input.email.toLowerCase();
    await enforce(db, `admin-verify:ip:${req.client.key}`, 30, HOUR);
    if (await blockedFor(db, `admin-lock:${who(e)}`)) throw locked();
    const [admin] = await db.select().from(admins).where(eq(admins.email, e));
    if (!admin || admin.totpSecret || !admin.pendingTotpSecret || !admin.enrolTokenHash || !admin.enrolExpiresAt
      || new Date(admin.enrolExpiresAt).getTime() < Date.now() || !config.adminEmails.includes(e)
      || !timingSafeEqual(Buffer.from(admin.enrolTokenHash), Buffer.from(sha256(input.token)))) {
      throw new HttpError(400, 'enrol_expired', 'This set-up link has expired. Sign in again to start over.');
    }
    const step = verifyTotp(openSecret(config.codePepper, admin.pendingTotpSecret), input.totp, null);
    if (step === null) {
      await failure(e);
      throw new HttpError(400, 'wrong_totp', 'That authenticator code isn’t right. Check the time on your phone.');
    }
    const enrolled = await db.update(admins).set({ totpSecret: admin.pendingTotpSecret, lastTotpStep: step, pendingTotpSecret: null, enrolTokenHash: null, enrolExpiresAt: null, enrolledAt: new Date().toISOString() })
      .where(and(eq(admins.email, e), eq(admins.enrolTokenHash, admin.enrolTokenHash))).returning({ email: admins.email });
    if (!enrolled.length) throw new HttpError(400, 'enrol_expired', 'This set-up link has expired. Sign in again to start over.');
    await audit(db, { actorType: 'admin', actorId: e, action: 'admin.totp_enrolled', subjectType: 'admin', subjectId: e });
    return startAdminSession(e, req);
  });

  app.post('/admin/auth/sign-out', async (req) => {
    const admin = await requireAdmin(ctx, req);
    await db.update(adminSessions).set({ revokedAt: new Date().toISOString() }).where(eq(adminSessions.tokenHash, sha256(req.headers.authorization!.slice(7))));
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'admin.signed_out', subjectType: 'admin', subjectId: admin.email });
    return { ok: true };
  });

  // ---------- overview ----------

  app.get('/admin/overview', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const [pending] = await db.select({ n: count() }).from(orgs).where(eq(orgs.verification, 'pending'));
    const [open] = await db.select({ n: count() }).from(reports).where(eq(reports.status, 'open'));
    const [held] = await db.select({ n: count() }).from(messages).where(and(eq(messages.held, true), isNull(messages.review)));
    const [userCount] = await db.select({ n: count() }).from(users).where(eq(users.status, 'active'));
    return { admin: admin.email, pendingOrgs: pending!.n, openReports: open!.n, heldMessages: held!.n, activeUsers: userCount!.n };
  });

  // ---------- organisations ----------

  app.get('/admin/orgs', async (req) => {
    await requireAdmin(ctx, req);
    const { status } = parse(z.object({ status: z.enum(['pending', 'verified', 'rejected', 'unverified', 'suspended', 'all']).default('pending') }), req.query);
    const rows = await db.select({ o: orgs, a: acraChecks }).from(orgs).leftJoin(acraChecks, eq(acraChecks.orgId, orgs.id))
      .where(status === 'all' ? undefined : status === 'suspended' ? sql`${orgs.suspendedAt} is not null` : eq(orgs.verification, status))
      .orderBy(desc(orgs.createdAt)).limit(200);
    const ids = rows.map((r) => r.o.id);
    const members = ids.length ? await db.select({ orgId: users.orgId, name: users.name, email: users.email }).from(users).where(inArray(users.orgId, ids)) : [];
    // Other sign-ups with the same UEN: two claims to one company need a closer look (F11).
    const uens = [...new Set(rows.map((r) => r.o.uen))];
    const claims = uens.length ? await db.select({ id: orgs.id, uen: orgs.uen, name: orgs.name, verification: orgs.verification }).from(orgs).where(inArray(orgs.uen, uens)) : [];
    return rows.map(({ o, a }) => ({
      id: o.id, kind: o.kind, name: o.name, uen: o.uen, verification: o.verification, suspended: !!o.suspendedAt, createdAt: iso(o.createdAt),
      members: members.filter((m) => m.orgId === o.id).map((m) => ({ name: m.name, email: m.email })),
      sameUen: claims.filter((c) => c.uen === o.uen && c.id !== o.id).map((c) => ({ id: c.id, name: c.name, verification: c.verification })),
      acra: a ? { checkedAt: iso(a.checkedAt), found: a.found, entityName: a.entityName, entityStatus: a.entityStatus, nameMatches: a.nameMatches, error: a.error } : null,
    }));
  });

  app.post('/admin/orgs/:id/acra-check', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const org = await loadOrg(req);
    const result = await checkAcra(ctx, org.id);
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'org.acra_checked', subjectType: 'org', subjectId: org.id, detail: { found: result.found ?? null } });
    return result;
  });

  const decision = z.object({ note: z.string().trim().max(500).optional() });

  app.post('/admin/orgs/:id/verify', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const org = await loadOrg(req);
    const { note } = parse(decision, req.body ?? {});
    const [holder] = await db.select({ id: orgs.id, name: orgs.name }).from(orgs)
      .where(and(eq(orgs.uen, org.uen), eq(orgs.verification, 'verified'), ne(orgs.id, org.id)));
    if (holder) throw new HttpError(409, 'uen_verified_elsewhere', `${holder.name} is already verified with UEN ${org.uen}. Reject or suspend one of them first.`);
    await db.update(orgs).set({ verification: 'verified', verifiedAt: org.verifiedAt ?? new Date().toISOString() }).where(eq(orgs.id, org.id));
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'org.verified', subjectType: 'org', subjectId: org.id, detail: { uen: org.uen, note: note ?? null } });
    await services.notify(await memberIds(org.id), { title: `${org.name} is verified`, body: 'You can now post castings and message talent.', link: '/' });
    return { ok: true };
  });

  app.post('/admin/orgs/:id/reject', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const org = await loadOrg(req);
    const { note } = parse(z.object({ note: z.string().trim().min(3).max(500) }), req.body);
    await db.update(orgs).set({ verification: 'rejected' }).where(eq(orgs.id, org.id));
    // It may have been verified before: what it posted then comes down too.
    await closeCastings(db, org.id);
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'org.rejected', subjectType: 'org', subjectId: org.id, detail: { uen: org.uen, note } });
    await services.notify(await memberIds(org.id), { title: `We couldn’t verify ${org.name}`, body: note, link: '/' });
    return { ok: true };
  });

  app.post('/admin/orgs/:id/suspend', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const org = await loadOrg(req);
    const { note } = parse(z.object({ note: z.string().trim().min(3).max(500) }), req.body);
    const warned = await suspendOrg(org.id);
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'org.suspended', subjectType: 'org', subjectId: org.id, detail: { note, warned } });
    return { ok: true, warned };
  });

  app.post('/admin/orgs/:id/unsuspend', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const org = await loadOrg(req);
    await db.update(orgs).set({ suspendedAt: null }).where(eq(orgs.id, org.id));
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'org.unsuspended', subjectType: 'org', subjectId: org.id });
    return { ok: true };
  });

  // ---------- people ----------

  app.post('/admin/users/:id/suspend', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const { id } = req.params as { id: string };
    const { note } = parse(z.object({ note: z.string().trim().min(3).max(500) }), req.body);
    const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, id), eq(users.status, 'active')));
    if (!u) throw notFound('That account');
    await db.update(users).set({ status: 'suspended' }).where(eq(users.id, id));
    await revokeAllSessions(ctx, id, 'suspended');
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'user.suspended', subjectType: 'user', subjectId: id, detail: { note } });
    return { ok: true };
  });

  app.post('/admin/users/:id/unsuspend', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const { id } = req.params as { id: string };
    const res = await db.update(users).set({ status: 'active' }).where(and(eq(users.id, id), eq(users.status, 'suspended'))).returning({ id: users.id });
    if (!res.length) throw notFound('That suspended account');
    await audit(db, { actorType: 'admin', actorId: admin.email, action: 'user.unsuspended', subjectType: 'user', subjectId: id });
    return { ok: true };
  });

  // ---------- reports ----------

  app.get('/admin/reports', async (req) => {
    await requireAdmin(ctx, req);
    const { status } = parse(z.object({ status: z.enum(['open', 'actioned', 'dismissed']).default('open') }), req.query);
    const rows = await db.select({ r: reports, reporter: users.name }).from(reports).innerJoin(users, eq(users.id, reports.reporterId))
      .where(eq(reports.status, status)).orderBy(desc(reports.createdAt)).limit(200);
    return Promise.all(rows.map(async ({ r, reporter }) => ({
      id: r.id, reason: r.reason, note: r.note, status: r.status, resolution: r.resolution, createdAt: iso(r.createdAt), reporter,
      subject: await describeSubject(r.subjectType, r.subjectId),
    })));
  });

  app.post('/admin/reports/:id/resolve', async (req) => {
    const admin = await requireAdmin(ctx, req);
    const { id } = req.params as { id: string };
    const input = parse(z.object({ status: z.enum(['actioned', 'dismissed']), resolution: z.string().trim().min(3).max(500) }), req.body);
    const res = await db.update(reports).set({ ...input, resolvedAt: new Date().toISOString() }).where(and(eq(reports.id, id), eq(reports.status, 'open'))).returning({ id: reports.id });
    if (!res.length) throw notFound('That open report');
    await audit(db, { actorType: 'admin', actorId: admin.email, action: `report.${input.status}`, subjectType: 'report', subjectId: id, detail: { resolution: input.resolution } });
    return { ok: true };
  });

  // ---------- held messages ----------

  app.get('/admin/held', async (req) => {
    await requireAdmin(ctx, req);
    const rows = await db.select({ m: messages, sender: users.name, senderOrg: orgs.name, subject: threads.subject })
      .from(messages).innerJoin(users, eq(users.id, messages.senderId)).leftJoin(orgs, eq(orgs.id, users.orgId))
      .innerJoin(threads, eq(threads.id, messages.threadId))
      .where(and(eq(messages.held, true), isNull(messages.review))).orderBy(desc(messages.createdAt)).limit(200);
    return rows.map(({ m, sender, senderOrg, subject }) => ({
      id: m.id, threadSubject: subject, senderId: m.senderId, sender: senderOrg ?? sender, body: m.body, reasons: m.heldReasons ?? [], createdAt: iso(m.createdAt),
    }));
  });

  for (const action of ['release', 'deny'] as const) {
    app.post(`/admin/messages/:id/${action}`, async (req) => {
      const admin = await requireAdmin(ctx, req);
      const { id } = req.params as { id: string };
      const res = await db.update(messages).set({ review: action === 'release' ? 'released' : 'denied', reviewedAt: new Date().toISOString() })
        .where(and(eq(messages.id, id), eq(messages.held, true), isNull(messages.review))).returning({ threadId: messages.threadId, senderId: messages.senderId });
      if (!res.length) throw notFound('That held message');
      await audit(db, { actorType: 'admin', actorId: admin.email, action: `message.${action === 'release' ? 'released' : 'denied'}`, subjectType: 'message', subjectId: id });
      if (action === 'deny') return { ok: true, orgSuspended: await suspendRepeatOffender(res[0]!.senderId) };
      if (action === 'release') {
        const [t] = await db.select().from(threads).where(eq(threads.id, res[0]!.threadId));
        await services.notify(t!.participantIds.filter((p) => p !== res[0]!.senderId), { title: 'New message', body: t!.subject, link: `/thread/${t!.id}` });
      }
      return { ok: true };
    });
  }

  // ---------- audit log ----------

  app.get('/admin/audit', async (req) => {
    await requireAdmin(ctx, req);
    const { before } = parse(z.object({ before: z.string().datetime().optional() }), req.query);
    const rows = await db.select().from(auditLog).where(before ? sql`${auditLog.createdAt} < ${before}` : undefined).orderBy(desc(auditLog.createdAt)).limit(100);
    return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt) }));
  });

  // ---------- helpers ----------

  async function loadOrg(req: FastifyRequest) {
    const { id } = req.params as { id: string };
    const [org] = await db.select().from(orgs).where(eq(orgs.id, id));
    if (!org) throw notFound('That organisation');
    return org;
  }

  /**
   * Its open castings close, its members are signed out everywhere, and everyone who has
   * a conversation with it is warned (once). Returns how many people that was.
   */
  async function suspendOrg(orgId: string): Promise<number> {
    const [org] = await db.update(orgs).set({ suspendedAt: new Date().toISOString() }).where(and(eq(orgs.id, orgId), isNull(orgs.suspendedAt))).returning({ name: orgs.name });
    await closeCastings(db, orgId);
    const members = await memberIds(orgId);
    for (const id of members) await revokeAllSessions(ctx, id, 'org_suspended');
    if (!org || !members.length) return 0;
    const contacts = await peopleInContact(members);
    await services.notify(contacts, { title: `We’ve suspended ${org.name}`, body: 'Please don’t meet them, pay them or send them documents. Open talented for more.', link: '/' });
    return contacts.length;
  }

  /** Everyone who shares a conversation with these members, and isn't one of them. */
  async function peopleInContact(members: string[]): Promise<string[]> {
    const rows = await db.select({ ids: threads.participantIds }).from(threads).where(or(...members.map((m) => sql`${threads.participantIds} @> ${JSON.stringify([m])}::jsonb`)));
    return [...new Set(rows.flatMap((r) => r.ids))].filter((id) => !members.includes(id));
  }

  /** Two confirmed attempts to charge talent suspend the organisation until you review it (SECURITY.md §4.6). */
  async function suspendRepeatOffender(senderId: string): Promise<boolean> {
    const [org] = await db.select({ id: orgs.id, suspendedAt: orgs.suspendedAt }).from(users).innerJoin(orgs, eq(orgs.id, users.orgId)).where(eq(users.id, senderId));
    if (!org || org.suspendedAt) return false;
    const [denied] = await db.select({ n: count() }).from(messages).innerJoin(users, eq(users.id, messages.senderId))
      .where(and(eq(users.orgId, org.id), eq(messages.review, 'denied')));
    if (denied!.n < 2) return false;
    await suspendOrg(org.id);
    await audit(db, { actorType: 'system', action: 'org.suspended', subjectType: 'org', subjectId: org.id, detail: { reason: 'two denied messages', denied: denied!.n } });
    return true;
  }

  async function memberIds(orgId: string) {
    return (await db.select({ id: users.id }).from(users).where(eq(users.orgId, orgId))).map((u) => u.id);
  }

  /** Enough about a reported thing to decide, including the message text (admins only). */
  async function describeSubject(type: string, id: string) {
    if (type === 'message') {
      const [m] = await db.select({ m: messages, name: users.name, org: orgs.name }).from(messages).innerJoin(users, eq(users.id, messages.senderId))
        .leftJoin(orgs, eq(orgs.id, users.orgId)).where(eq(messages.id, id));
      return m ? { type, id, label: `Message from ${m.org ?? m.name}`, text: m.m.body, userId: m.m.senderId } : { type, id, label: 'Message (deleted)' };
    }
    if (type === 'user') {
      const [u] = await db.select({ name: users.name, org: orgs.name, status: users.status }).from(users).leftJoin(orgs, eq(orgs.id, users.orgId)).where(eq(users.id, id));
      return u ? { type, id, label: u.org ? `${u.name} at ${u.org}` : u.name, status: u.status, userId: id } : { type, id, label: 'Person (deleted)' };
    }
    const [c] = await db.select({ title: castings.title, orgName: orgs.name, orgId: orgs.id }).from(castings).innerJoin(orgs, eq(orgs.id, castings.postedByOrgId)).where(eq(castings.id, id));
    return c ? { type, id, label: `${c.title} by ${c.orgName}`, orgId: c.orgId } : { type, id, label: 'Casting (deleted)' };
  }
}

export const closeCastings = (db: Db, orgId: string) =>
  db.update(castings).set({ status: 'closed' }).where(and(eq(castings.postedByOrgId, orgId), eq(castings.status, 'open')));

type AcraCtx = { db: Db; services: Pick<Services, 'acraLookup'> };

/** Hourly: looks up waiting organisations whose check never finished or failed. */
export async function finishAcraChecks(ctx: AcraCtx) {
  if (!ctx.services.acraLookup) return 0;
  const rows = await ctx.db.select({ id: orgs.id }).from(orgs).leftJoin(acraChecks, eq(acraChecks.orgId, orgs.id))
    .where(and(eq(orgs.verification, 'pending'), or(isNull(acraChecks.orgId), isNull(acraChecks.found)))).limit(20);
  for (const r of rows) await checkAcra(ctx, r.id);
  return rows.length;
}

/** Runs the ACRA lookup for an organisation and stores the result. Also run when an organisation signs up. */
export async function checkAcra(ctx: AcraCtx, orgId: string) {
  const [org] = await ctx.db.select().from(orgs).where(eq(orgs.id, orgId));
  if (!org) throw notFound('That organisation');
  let row: typeof acraChecks.$inferInsert;
  try {
    if (!ctx.services.acraLookup) throw new Error('ACRA check not available');
    const r = await ctx.services.acraLookup(org.uen);
    row = { orgId, found: r.found, entityName: r.entityName ?? null, entityStatus: r.entityStatus ?? null, nameMatches: r.entityName ? namesMatch(org.name, r.entityName) : null, error: null };
  } catch (e) {
    row = { orgId, found: null, entityName: null, entityStatus: null, nameMatches: null, error: (e as Error).message.slice(0, 200) };
  }
  const values = { ...row, checkedAt: new Date().toISOString() };
  await ctx.db.insert(acraChecks).values(values).onConflictDoUpdate({ target: acraChecks.orgId, set: values });
  return { found: row.found, entityName: row.entityName, entityStatus: row.entityStatus, nameMatches: row.nameMatches, error: row.error };
}
