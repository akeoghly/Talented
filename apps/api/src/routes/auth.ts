import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { DEMO_ACCOUNTS, orgSignUpSchema, signInSchema, talentSignUpSchema, verifyCodeSchema, isAdult, MIN_AGE, talentSettingsSchema } from '@talented/core';
import { z } from 'zod';
import type { Ctx } from '../context';
import { currentUser, requireRole } from '../context';
import { orgs, pushTokens, representations, sessions, signInCodes, talentProfiles, users } from '../db/schema';
import { conflict, HttpError, notFound, parse, withoutValues } from '../http';
import { block, blockedFor, clear, DAY, enforce, hit, HOUR, MINUTE, subjectKey, usedUp } from '../ratelimit';
import { refreshSession, revokeAllSessions, revokeSession, startSession } from '../sessions';
import { checkAcra } from './admin';
import { newId, today } from '../ids';
import { photosOf } from '../photos';
import { clearSessionCookie, deliverSession, isWebClient, refreshCookie } from '../webSession';
import { describeDevice, edgeLocation, notMeToken, openNotMeToken } from '../signinNotice';
import { audit } from '../audit';
import { countSpike } from '../monitoring';
import { reviewCodeFor } from '../review';

const CODE_TTL_MS = 10 * 60 * 1000;
/** Wrong tries allowed on one code. */
const MAX_ATTEMPTS = 5;
/** Wrong tries allowed per email across all codes in 24 hours, before a 1-hour lockout. */
const MAX_FAILURES_PER_DAY = 20;

export function authRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, config, services } = ctx;

  /** HMAC with a server-side pepper, so a leaked table can't be reversed (F7). */
  const codeHash = (email: string, code: string) => createHmac('sha256', config.codePepper).update(`${email}:${code}`).digest('hex');
  const who = (email: string) => subjectKey(config.codePepper, email);

  // Email sign-in: a six-digit code, no passwords.
  app.post('/auth/code', async (req) => {
    const { email } = parse(signInSchema, req.body);
    const normalized = email.toLowerCase();
    await countSpike(db, ctx.monitor, 'code_requests');
    const slow = 'Too many codes requested. Please wait a little and try again.';
    // Limits stop code guessing by re-requesting, and stop the endpoint being used to flood an inbox (F3).
    // The one per address is loose because many phones share an address; the ones per email are strict.
    await enforce(db, `code:ip:${req.client.key}`, 40, HOUR, slow);
    // Store reviewers get a fixed code, only for accounts that already exist (review.ts). Nothing is
    // emailed, so they may ask more often; wrong codes count as for everyone else.
    const review = reviewCodeFor(config, normalized);
    const fixed = review && (await db.select({ id: users.id }).from(users).where(eq(users.email, normalized))).length ? review.code : null;
    await enforce(db, `code:15m:${who(normalized)}`, fixed ? 15 : 3, 15 * MINUTE, slow);
    await enforce(db, `code:day:${who(normalized)}`, fixed ? 60 : 10, DAY, slow);
    const code = fixed ?? String(randomInt(0, 1_000_000)).padStart(6, '0');
    // A fixed code asked for in its last minutes still ends on time.
    const expiresAt = new Date(Math.min(Date.now() + CODE_TTL_MS, fixed ? review!.until.getTime() : Infinity)).toISOString();
    await db.insert(signInCodes).values({ email: normalized, codeHash: codeHash(normalized, code), attempts: 0, expiresAt })
      .onConflictDoUpdate({ target: signInCodes.email, set: { codeHash: codeHash(normalized, code), attempts: 0, expiresAt } });
    if (fixed) return { sent: true };
    await services.sendCode(normalized, code, {
      device: describeDevice(req.headers['user-agent']),
      // Location headers are only believed when they came from our own edge (app.ts edgeOnly).
      location: config.edgeSecret ? edgeLocation(req.headers) : null,
      notMeUrl: `${config.publicWebUrl}/not-me?t=${notMeToken(config.codePepper, normalized)}`,
    }).catch((cause: unknown) => {
      // For example, the email plan's daily limit is used up. Reported like any 5xx (app.ts).
      throw Object.assign(new HttpError(503, 'email_unavailable', 'We can’t send sign-in emails right now. Please try again later.'), { cause });
    });
    await countSpike(db, ctx.monitor, 'code_emails');
    // The response is the same whether or not an account exists.
    return config.devLogin ? { sent: true, devCode: code } : { sent: true };
  });

  // "This wasn't me", from the sign-in code email (SECURITY.md §4.1): the code is
  // cancelled and every session on the account ends. The link only reaches the inbox
  // owner; the website asks them to confirm, so a mail scanner opening it does nothing.
  app.post('/auth/not-me', async (req) => {
    const { token } = parse(z.object({ token: z.string().min(20).max(600) }), req.body);
    await enforce(db, `not-me:ip:${req.client.key}`, 20, HOUR);
    const email = openNotMeToken(config.codePepper, token);
    if (!email) throw new HttpError(400, 'link_expired', 'This link has expired or isn’t complete. Sign in and use Sign out everywhere in your account settings.');
    await db.delete(signInCodes).where(eq(signInCodes.email, email));
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (user) {
      await revokeAllSessions(ctx, user.id, 'not_me');
      await audit(db, { actorType: 'user', actorId: user.id, action: 'auth.not_me', subjectType: 'user', subjectId: user.id });
    }
    // The same answer whether or not an account exists.
    return { ok: true };
  });

  app.post('/auth/verify', async (req, reply) => {
    const { email, code, deviceLabel } = parse(verifyCodeSchema.extend({ deviceLabel: z.string().trim().max(60).optional() }), req.body);
    const normalized = email.toLowerCase();
    await enforce(db, `verify:ip:${req.client.key}`, 200, HOUR);
    const locked = await blockedFor(db, `lock:${who(normalized)}`);
    if (locked) throw new HttpError(429, 'locked', 'Sign-in is paused for this email after too many wrong codes. Try again later.', locked);
    const expired = () => new HttpError(400, 'code_expired', 'That code has expired. Ask for a new one.');
    // Take one of the five tries before comparing, in one statement. Counting afterwards
    // let requests sent at the same moment all read the same count (finding P2).
    const [row] = await db.update(signInCodes).set({ attempts: sql`${signInCodes.attempts} + 1` })
      .where(and(eq(signInCodes.email, normalized), lt(signInCodes.attempts, MAX_ATTEMPTS), gt(signInCodes.expiresAt, new Date().toISOString()))).returning();
    if (!row) {
      const [spent] = await db.select({ expiresAt: signInCodes.expiresAt }).from(signInCodes).where(eq(signInCodes.email, normalized));
      if (!spent || new Date(spent.expiresAt).getTime() <= Date.now()) throw expired();
      throw new HttpError(429, 'too_many_attempts', 'Too many tries. Ask for a new code.');
    }
    const ok = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(codeHash(normalized, code)));
    if (!ok) {
      await countSpike(db, ctx.monitor, 'failed_codes');
      // Failures count per email across codes, so asking for a new code doesn't reset them.
      const failures = await hit(db, `verify-fail:${who(normalized)}`, MAX_FAILURES_PER_DAY, DAY);
      if (failures.count >= MAX_FAILURES_PER_DAY) {
        await block(db, `lock:${who(normalized)}`, HOUR);
        await db.delete(signInCodes).where(eq(signInCodes.email, normalized));
        await services.sendLockout(normalized).catch((e) => req.log.warn({ err: e }, 'lockout email failed'));
        throw new HttpError(429, 'locked', 'Sign-in is paused for this email after too many wrong codes. Try again later.', 3600);
      }
      throw new HttpError(400, 'wrong_code', 'That code isn’t right.');
    }
    const review = reviewCodeFor(config, normalized);
    const reviewing = review?.code === code ? review : null;
    // Whoever deletes the code gets the session, so one code can't start two. Reviewers share a
    // code that isn't used up, and may sign in on several phones at once.
    const used = reviewing ? [normalized] : await db.delete(signInCodes).where(and(eq(signInCodes.email, normalized), eq(signInCodes.codeHash, row.codeHash))).returning({ email: signInCodes.email });
    if (!used.length) throw expired();
    await clear(db, `verify-fail:${who(normalized)}`);
    let [user] = await db.select().from(users).where(eq(users.email, normalized));
    if (!user && reviewing) throw expired();
    if (!user) {
      await db.insert(users).values({ id: newId('u'), email: normalized, roles: [] }).onConflictDoNothing({ target: users.email });
      [user] = await db.select().from(users).where(eq(users.email, normalized));
    }
    if (user!.status !== 'active') throw new HttpError(403, 'account_unavailable', 'This account isn’t available. Contact support@talented.sg.');
    if (reviewing) await audit(db, { actorType: 'user', actorId: user!.id, action: 'auth.review_code', subjectType: 'user', subjectId: user!.id, detail: { device: deviceLabel ?? null } });
    return deliverSession(config, req, reply, { ...(await startSession(ctx, user!.id, deviceLabel, reviewing?.until)), isNew: user!.roles.length === 0 });
  });

  // Development only: one tap into a demo account for each role.
  app.post('/auth/demo', async (req, reply) => {
    if (!config.devLogin) throw notFound('Demo sign-in');
    const { role } = parse(z.object({ role: z.enum(['talent', 'agency', 'company']) }), req.body);
    const [user] = await db.select().from(users).where(eq(users.email, DEMO_ACCOUNTS[role]));
    if (!user) throw notFound('The demo account');
    return deliverSession(config, req, reply, { ...(await startSession(ctx, user.id, 'Demo')), isNew: false });
  });

  app.post('/auth/refresh', async (req, reply) => {
    // Only refused refreshes count: a phone network's address can carry thousands of good ones.
    const refused = `refresh-refused:ip:${req.client.key}`;
    if (await usedUp(db, refused, 120)) throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a little and try again.');
    const token = z.string().min(20).max(100);
    // Web clients send the token in the cookie (F6); native apps in the body.
    const web = isWebClient(req);
    const presented = web ? refreshCookie(config, req) : undefined;
    if (web && !presented) throw new HttpError(401, 'session_ended', 'Please sign in again.');
    const { refreshToken } = web ? { refreshToken: parse(token, presented) } : parse(z.object({ refreshToken: token }), req.body);
    try {
      return deliverSession(config, req, reply, await refreshSession(ctx, refreshToken));
    } catch (e) {
      if (e instanceof HttpError && e.status === 401) await hit(db, refused, 120, HOUR);
      // Clear the cookie only when the session is over, not when another tab won a race.
      if (web && e instanceof HttpError && e.status === 401) clearSessionCookie(config, reply);
      throw e;
    }
  });

  app.post('/auth/sign-out', async (req, reply) => {
    await currentUser(ctx, req);
    await revokeSession(ctx, req.authUser!.sid, 'signed_out');
    if (isWebClient(req)) clearSessionCookie(config, reply);
    return { ok: true };
  });

  app.post('/auth/sign-out-all', async (req, reply) => {
    const user = await currentUser(ctx, req);
    await revokeAllSessions(ctx, user.id, 'signed_out_everywhere');
    if (isWebClient(req)) clearSessionCookie(config, reply);
    return { ok: true };
  });

  app.get('/me/sessions', async (req) => {
    const user = await currentUser(ctx, req);
    const rows = await db.select({ id: sessions.id, deviceLabel: sessions.deviceLabel, createdAt: sessions.createdAt, lastUsedAt: sessions.lastUsedAt })
      .from(sessions).where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date().toISOString())))
      .orderBy(desc(sessions.lastUsedAt));
    return rows.map((r) => ({ ...r, current: r.id === req.authUser!.sid }));
  });

  app.post('/me/talent', async (req) => {
    const user = await currentUser(ctx, req);
    const input = parse(talentSignUpSchema, req.body);
    if (!isAdult(input.dateOfBirth, today())) {
      throw new HttpError(403, 'under_age', `Talented is for people aged ${MIN_AGE} and over for now.`);
    }
    if (user.roles.includes('talent')) throw conflict('You already have a talent profile.');
    await db.transaction(async (tx) => {
      // The full date is checked and then discarded: only the year is kept (F16).
      await tx.update(users).set({ name: input.name, birthYear: Number(input.dateOfBirth.slice(0, 4)), adultConfirmedAt: new Date().toISOString(), roles: [...user.roles, 'talent'], termsVersion: input.termsVersion, termsAcceptedAt: new Date().toISOString() }).where(eq(users.id, user.id));
      const age = Number(today().slice(0, 4)) - Number(input.dateOfBirth.slice(0, 4));
      await tx.insert(talentProfiles).values({
        userId: user.id, displayName: input.name, playingAgeMin: Math.max(18, age - 3), playingAgeMax: age + 3,
        languages: input.languages, workTypes: input.workTypes, region: input.region, tone: randomInt(0, 6),
      });
    });
    return { ok: true };
  });

  app.post('/orgs', async (req) => {
    const user = await currentUser(ctx, req);
    const input = parse(orgSignUpSchema.extend({ yourName: z.string().trim().min(2).max(80) }), req.body);
    if (user.orgId) throw conflict('You already belong to an organisation.');
    const uen = input.uen.trim().toUpperCase();
    // Only a verified organisation holds a UEN (F11): a pending sign-up doesn't block the real company.
    const [existing] = await db.select().from(orgs).where(and(eq(orgs.uen, uen), eq(orgs.verification, 'verified')));
    if (existing) throw conflict('An organisation with this UEN is already on Talented. Ask its admin to invite you.', 'uen_taken');
    const id = newId('org');
    await db.transaction(async (tx) => {
      // New organisations wait for a manual review against ACRA records before posting or messaging.
      await tx.insert(orgs).values({ id, kind: input.kind, name: input.name, uen, verification: 'pending', divisions: input.kind === 'agency' ? [] : null });
      await tx.update(users).set({ orgId: id, name: user.name || input.yourName, roles: [...new Set([...user.roles, input.kind])], termsVersion: input.termsVersion, termsAcceptedAt: new Date().toISOString() }).where(eq(users.id, user.id));
    });
    // The admin page shows the ACRA result. Cloud Run stops the CPU once a response is sent, so
    // this waits a few seconds rather than running on after it; the hourly job finishes slow ones.
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      checkAcra(ctx, id).catch((err) => req.log.warn({ err: withoutValues(err) }, 'ACRA check failed')),
      new Promise((done) => { timer = setTimeout(done, 4000); }),
    ]);
    clearTimeout(timer);
    return { id, verification: 'pending' };
  });

  app.get('/me', async (req) => {
    const user = await currentUser(ctx, req);
    const [profile] = await db.select().from(talentProfiles).where(eq(talentProfiles.userId, user.id));
    const [org] = user.orgId ? await db.select().from(orgs).where(eq(orgs.id, user.orgId)) : [];
    const reps = await db.select({ agencyId: representations.agencyId, agencyName: orgs.name, directRule: representations.directRule, status: representations.status })
      .from(representations).innerJoin(orgs, eq(orgs.id, representations.agencyId))
      .where(eq(representations.talentId, user.id));
    return {
      user: { id: user.id, email: user.email, name: user.name, roles: user.roles, deletionRequestedAt: user.deletionRequestedAt ? new Date(user.deletionRequestedAt).toISOString() : null },
      profile: profile ?? null,
      photos: profile ? (await photosOf(ctx, [user.id])).get(user.id) ?? [] : [],
      org: org ? { id: org.id, kind: org.kind, name: org.name, verification: org.verification } : null,
      representation: reps.find((r) => r.status === 'active') ?? null,
    };
  });

  app.patch('/me/talent/settings', async (req) => {
    const user = await requireRole(ctx, req, 'talent');
    const input = parse(talentSettingsSchema, req.body);
    await db.update(talentProfiles).set({ openToRepresentation: input.openToRepresentation }).where(eq(talentProfiles.userId, user.id));
    return input;
  });

  app.post('/me/push-token', async (req) => {
    const user = await currentUser(ctx, req);
    const { token, platform } = parse(z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{1,100}\]$/, 'Not a push token'), platform: z.enum(['ios', 'android']) }), req.body);
    const sessionId = req.authUser!.sid;
    await db.insert(pushTokens).values({ token, platform, userId: user.id, sessionId }).onConflictDoUpdate({ target: pushTokens.token, set: { userId: user.id, sessionId } });
    return { ok: true };
  });

}
