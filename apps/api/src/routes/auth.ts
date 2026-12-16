import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { DEMO_ACCOUNTS, orgSignUpSchema, signInSchema, talentSignUpSchema, verifyCodeSchema, isAdult, MIN_AGE } from '@talented/core';
import { z } from 'zod';
import type { Ctx } from '../context';
import { currentUser } from '../context';
import { orgs, pushTokens, representations, signInCodes, talentProfiles, users } from '../db/schema';
import { conflict, HttpError, notFound, parse, signToken } from '../http';
import { newId, today } from '../ids';

const hash = (code: string) => createHash('sha256').update(code).digest('hex');
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function authRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, config, services } = ctx;

  // Email sign-in: a six-digit code, no passwords.
  app.post('/auth/code', async (req) => {
    const { email } = parse(signInSchema, req.body);
    const normalized = email.toLowerCase();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
    await db.insert(signInCodes).values({ email: normalized, codeHash: hash(code), attempts: 0, expiresAt })
      .onConflictDoUpdate({ target: signInCodes.email, set: { codeHash: hash(code), attempts: 0, expiresAt } });
    await services.sendCode(normalized, code);
    return config.devLogin ? { sent: true, devCode: code } : { sent: true };
  });

  app.post('/auth/verify', async (req) => {
    const { email, code } = parse(verifyCodeSchema, req.body);
    const normalized = email.toLowerCase();
    const [row] = await db.select().from(signInCodes).where(eq(signInCodes.email, normalized));
    if (!row || new Date(row.expiresAt).getTime() < Date.now()) throw new HttpError(400, 'code_expired', 'That code has expired. Ask for a new one.');
    if (row.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'too_many_attempts', 'Too many tries. Ask for a new code.');
    const ok = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(hash(code)));
    if (!ok) {
      await db.update(signInCodes).set({ attempts: row.attempts + 1 }).where(eq(signInCodes.email, normalized));
      throw new HttpError(400, 'wrong_code', 'That code isn’t right.');
    }
    await db.delete(signInCodes).where(eq(signInCodes.email, normalized));
    let [user] = await db.select().from(users).where(eq(users.email, normalized));
    if (!user) {
      [user] = await db.insert(users).values({ id: newId('u'), email: normalized, roles: [] }).returning();
    }
    return { token: await signToken(config, user!.id), isNew: user!.roles.length === 0 };
  });

  // Development only: one tap into a demo account for each role.
  app.post('/auth/demo', async (req) => {
    if (!config.devLogin) throw notFound('Demo sign-in');
    const { role } = parse(z.object({ role: z.enum(['talent', 'agency', 'company']) }), req.body);
    const [user] = await db.select().from(users).where(eq(users.email, DEMO_ACCOUNTS[role]));
    if (!user) throw notFound('The demo account');
    return { token: await signToken(config, user.id) };
  });

  app.post('/me/talent', async (req) => {
    const user = await currentUser(ctx, req);
    const input = parse(talentSignUpSchema, req.body);
    if (!isAdult(input.dateOfBirth, today())) {
      throw new HttpError(403, 'under_age', `Talented is for people aged ${MIN_AGE} and over for now.`);
    }
    if (user.roles.includes('talent')) throw conflict('You already have a talent profile.');
    await db.transaction(async (tx) => {
      await tx.update(users).set({ name: input.name, dateOfBirth: input.dateOfBirth, roles: [...user.roles, 'talent'] }).where(eq(users.id, user.id));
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
    const [existing] = await db.select().from(orgs).where(eq(orgs.uen, uen));
    if (existing) throw conflict('An organisation with this UEN is already on Talented. Ask its admin to invite you.', 'uen_taken');
    const id = newId('org');
    await db.transaction(async (tx) => {
      // New organisations wait for a manual review against ACRA records before posting or messaging.
      await tx.insert(orgs).values({ id, kind: input.kind, name: input.name, uen, verification: 'pending', divisions: input.kind === 'agency' ? [] : null });
      await tx.update(users).set({ orgId: id, name: user.name || input.yourName, roles: [...new Set([...user.roles, input.kind])] }).where(eq(users.id, user.id));
    });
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
      user: { id: user.id, email: user.email, name: user.name, roles: user.roles },
      profile: profile ?? null,
      org: org ? { id: org.id, kind: org.kind, name: org.name, verification: org.verification } : null,
      representation: reps.find((r) => r.status === 'active') ?? null,
    };
  });

  app.post('/me/push-token', async (req) => {
    const user = await currentUser(ctx, req);
    const { token, platform } = parse(z.object({ token: z.string().min(10).max(300), platform: z.enum(['ios', 'android']) }), req.body);
    await db.insert(pushTokens).values({ token, platform, userId: user.id }).onConflictDoUpdate({ target: pushTokens.token, set: { userId: user.id } });
    return { ok: true };
  });

}
