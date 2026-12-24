import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { loadConfig } from './config';
import { applications, auditLog, castingRoles, castings, orgs, sessions, talentProfiles, users } from './db/schema';
import { REVIEW_EMAILS, reviewCodeFor } from './review';
import { harness, type Harness } from './test/actors';

/** The fixed sign-in code for app store reviewers: a deliberate exception, so its limits are tested. */

const CODE = '482913';
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const UNTIL = day(20);
const TALENT = 'review-talent@talented.sg';
const COMPANY = 'review-company@talented.sg';
let h: Harness;
let ip = 0;
const post = (url: string, payload: object) => h.app.inject({ method: 'POST', url, payload, remoteAddress: `203.0.113.${(ip++ % 250) + 1}` });
const ask = (email: string) => post('/auth/code', { email });
const enter = (email: string, code: string) => post('/auth/verify', { email, code, deviceLabel: 'iPhone' });

beforeAll(async () => {
  h = await harness({ REVIEW_CODE: CODE, REVIEW_UNTIL: UNTIL });
  await h.handle.db.insert(users).values({ id: 'u_review', email: TALENT, name: 'Review Talent', roles: ['talent'] });
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await h.close(); });

describe('store reviewers’ sign-in code', () => {
  it('opens a review account, as often as needed, without sending an email', async () => {
    const asked = await ask('Review-Talent@talented.sg');
    // The answer gives nothing away, even here where codes are normally shown.
    expect(asked.json()).toEqual({ sent: true });
    expect(h.codes.has(TALENT)).toBe(false);
    const both = await Promise.all([enter(TALENT, CODE), enter(TALENT, CODE)]);
    expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(both[0]!.json().isNew).toBe(false);
  });

  it('writes each use to the audit log, and ends the session with the code', async () => {
    const log = await h.handle.db.select().from(auditLog).where(eq(auditLog.action, 'auth.review_code'));
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({ actorId: 'u_review', subjectId: 'u_review', detail: { device: 'iPhone' } });
    const started = await h.handle.db.select().from(sessions).where(eq(sessions.userId, 'u_review'));
    expect(started.map((s) => new Date(s.expiresAt).toISOString())).toEqual(Array(2).fill(new Date(`${UNTIL}T23:59:59+08:00`).toISOString()));
  });

  it('is no use without asking first, nor for anyone else', async () => {
    await h.handle.db.execute(sql`delete from sign_in_codes`);
    expect((await enter(TALENT, CODE)).json().error).toBe('code_expired');
    for (const email of ['daniel@example.com', 'review-other@talented.sg', 'review-talent@talented.sg.example.com']) {
      await ask(email);
      expect(h.codes.get(email)).toMatch(/^\d{6}$/);
      if (h.codes.get(email) !== CODE) expect((await enter(email, CODE)).json().error).toBe('wrong_code');
    }
  });

  it('never creates an account: a review address without one gets an emailed code', async () => {
    await ask(COMPANY);
    const emailed = h.codes.get(COMPANY)!;
    expect(emailed).toMatch(/^\d{6}$/);
    expect((await enter(COMPANY, emailed === CODE ? '000000' : CODE)).json().error).toBe('wrong_code');
    expect((await enter(COMPANY, emailed)).json().isNew).toBe(true);
    await ask(COMPANY);
    expect((await enter(COMPANY, CODE)).statusCode).toBe(200);
  });

  it('stops at five wrong tries, and locks after twenty, like any other code', async () => {
    let last = '';
    for (let round = 0; round < 4; round++) {
      await ask(TALENT);
      const tries = await Promise.all(Array.from({ length: 7 }, () => enter(TALENT, '000000')));
      expect(tries.filter((r) => r.json().error === 'wrong_code').length).toBeLessThanOrEqual(5);
      last = (await enter(TALENT, CODE)).json().error;
      expect(last).toMatch(/too_many_attempts|locked/);
    }
    expect(last).toBe('locked');
    await h.handle.db.execute(sql`delete from rate_limits`);
  });

  it('doesn’t open a suspended account', async () => {
    await h.handle.db.update(users).set({ status: 'suspended' }).where(eq(users.id, 'u_review'));
    await ask(TALENT);
    expect((await enter(TALENT, CODE)).statusCode).toBe(403);
    await h.handle.db.update(users).set({ status: 'active' }).where(eq(users.id, 'u_review'));
  });
});

describe('reviewers and real people never meet', () => {
  let reviewer: string, reviewAgency: string;
  const get = async (url: string, token?: string) => (await h.app.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {}, remoteAddress: '203.0.113.9' }));
  const apply = (roleId: string, token: string) => h.app.inject({ method: 'POST', url: '/applications', payload: { roleId, confirmedDates: [] }, headers: { authorization: `Bearer ${token}` } });

  beforeAll(async () => {
    const { db } = h.handle;
    await db.execute(sql`delete from rate_limits`);
    await db.insert(orgs).values([{ id: 'org_rev', kind: 'company', name: 'App Review (talented)', uen: 'T00LL0001A', verification: 'verified' }, { id: 'org_rev2', kind: 'agency', name: 'App Review Agency (talented)', uen: 'T00LL0002A', verification: 'verified' }]);
    await db.update(users).set({ orgId: 'org_rev', roles: ['company'] }).where(eq(users.email, COMPANY));
    await db.insert(users).values({ id: 'u_review_agency', email: 'review-agency@talented.sg', name: 'Review Agency', roles: ['agency'], orgId: 'org_rev2' });
    await db.insert(talentProfiles).values({ userId: 'u_review', displayName: 'Review Talent', playingAgeMin: 25, playingAgeMax: 35, languages: ['English'], workTypes: ['acting'], region: 'Central', openToRepresentation: true });
    const [real] = await db.select().from(castings).where(eq(castings.id, 'c_telco'));
    const [role] = await db.select().from(castingRoles).where(eq(castingRoles.castingId, 'c_telco'));
    await db.insert(castings).values({ ...real!, id: 'c_review', postedByOrgId: 'org_rev', title: 'App review sample casting' });
    await db.insert(castingRoles).values({ ...role!, id: 'r_review', castingId: 'c_review', applicationMode: 'open', selfTape: 'none' });
    await ask(TALENT); reviewer = (await enter(TALENT, CODE)).json().accessToken;
    await ask('review-agency@talented.sg'); reviewAgency = (await enter('review-agency@talented.sg', CODE)).json().accessToken;
  });

  it('shows each side only its own castings, on the website too', async () => {
    const ids = async (url: string, token?: string) => ((await get(url, token)).json() as Array<{ id: string }>).map((c) => c.id);
    expect(await ids('/castings', reviewer)).toEqual(['c_review']);
    expect(await ids('/castings', h.token('freelancer'))).toContain('c_telco');
    expect(await ids('/castings', h.token('freelancer'))).not.toContain('c_review');
    expect(await ids('/public/castings')).not.toContain('c_review');
    expect((await get('/public/castings/c_review')).statusCode).toBe(404);
    expect((await get('/castings/c_review', h.token('freelancer'))).statusCode).toBe(404);
    expect((await get('/castings/c_telco', reviewer)).statusCode).toBe(404);
    expect((await get('/castings/c_review', reviewer)).statusCode).toBe(200);
  });

  it('lets each side apply only on its own side', async () => {
    const [real] = await h.handle.db.select().from(castingRoles).where(eq(castingRoles.castingId, 'c_telco'));
    expect((await apply(real!.id, reviewer)).statusCode).toBe(404);
    expect((await apply('r_review', h.token('freelancer')!)).statusCode).toBe(404);
    expect((await apply('r_review', reviewer)).statusCode).toBe(200);
    expect(await h.handle.db.select().from(applications).where(eq(applications.castingId, 'c_review'))).toHaveLength(1);
  });

  it('keeps Scout apart', async () => {
    const names = async (token: string) => ((await get('/agency/scout', token)).json() as Array<{ id: string }>).map((t) => t.id);
    expect(await names(reviewAgency)).toEqual(['u_review']);
    expect(await names((await h.freshToken('agency'))!)).not.toContain('u_review');
  });
});

describe('its settings', () => {
  const refuses = (env: Record<string, string>, match: RegExp) => expect(() => loadConfig({ APP_ENV: 'test', ...env })).toThrow(match);

  it('is off unless both are set, and refuses unsafe values', () => {
    expect(loadConfig({ APP_ENV: 'test' }).review).toBeUndefined();
    for (const email of REVIEW_EMAILS) expect(reviewCodeFor({}, email)).toBeNull();
    refuses({ REVIEW_CODE: CODE }, /REVIEW_UNTIL must be a date/);
    refuses({ REVIEW_UNTIL: UNTIL }, /REVIEW_CODE must be six digits/);
    refuses({ REVIEW_CODE: '12345', REVIEW_UNTIL: UNTIL }, /six digits/);
    refuses({ REVIEW_CODE: CODE, REVIEW_UNTIL: 'soon' }, /REVIEW_UNTIL must be a date/);
    refuses({ REVIEW_CODE: CODE, REVIEW_UNTIL: day(70) }, /at most 60 days/);
    refuses({ REVIEW_CODE: CODE, REVIEW_UNTIL: UNTIL, ADMIN_EMAILS: TALENT }, /ADMIN_EMAILS can’t include/);
  });

  it('lets a server start after the date has passed, with the code off', () => {
    const config = loadConfig({ APP_ENV: 'test', REVIEW_CODE: CODE, REVIEW_UNTIL: '2026-01-31' });
    expect(reviewCodeFor(config, TALENT)).toBeNull();
  });
});

describe('its end date', () => {
  it('stops working after its last day, even if it was asked for before', async () => {
    const end = new Date(`${UNTIL}T23:59:59+08:00`).getTime();
    vi.useFakeTimers({ toFake: ['Date'], now: end - 60_000 });
    await ask(TALENT);
    vi.setSystemTime(end + 1);
    expect((await enter(TALENT, CODE)).statusCode).toBe(400);
    await ask(TALENT);
    expect(h.codes.get(TALENT)).toMatch(/^\d{6}$/);
  });
});
