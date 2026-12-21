import { TERMS_VERSION } from '@talented/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { buildApp } from './app';
import { loadConfig } from './config';
import type { DbHandle } from './db';
import { testDb } from './test/db';
import { seedIfEmpty } from './db/seed';
import type { Notice, Services } from './services';

let app: FastifyInstance;
let handle: DbHandle;
const sent: Array<{ userIds: string[]; notice: Notice }> = [];
const codes = new Map<string, string>();
const lockouts: string[] = [];

const services: Services = {
  async notify(userIds, notice) { sent.push({ userIds, notice }); },
  async sendCode(email, code) { codes.set(email, code); },
  async sendLockout(email) { lockouts.push(email); },
};

beforeAll(async () => {
  handle = await testDb();
  await seedIfEmpty(handle.db);
  app = await buildApp({ db: handle.db, config: loadConfig({ APP_ENV: 'test' }), services });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function token(role: 'talent' | 'agency' | 'company') {
  const res = await app.inject({ method: 'POST', url: '/auth/demo', payload: { role } });
  return res.json().accessToken as string;
}
async function signInAs(email: string) {
  await app.inject({ method: 'POST', url: '/auth/code', payload: { email } });
  const res = await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: codes.get(email) } });
  return res.json().accessToken as string;
}
/** Each test that hammers an endpoint uses its own client IP, so per-IP limits don't leak between tests. */
let ipSeq = 10;
const freshIp = () => `203.0.113.${ipSeq++}`;
function post(url: string, payload: object, ip = '127.0.0.1') {
  return app.inject({ method: 'POST', url, payload, remoteAddress: ip });
}
const wrong = (email: string) => (codes.get(email) === '000000' ? '111111' : '000000');
function call(t: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) {
  return app.inject({ method, url, payload, headers: { authorization: `Bearer ${t}` } });
}

describe('auth and onboarding', () => {
  it('rejects requests without a token', async () => {
    expect((await app.inject({ method: 'GET', url: '/me' })).statusCode).toBe(401);
  });

  it('signs in with an email code and keeps under-18s out', async () => {
    const t = await signInAs('new.person@example.com');
    const base = { termsVersion: TERMS_VERSION, name: 'New Person', workTypes: ['acting'], languages: ['English'], region: 'East' };
    const young = await call(t, 'POST', '/me/talent', { ...base, dateOfBirth: `${new Date().getFullYear() - 17}-01-01` });
    expect(young.statusCode).toBe(403);
    expect(young.json().error).toBe('under_age');
    expect((await call(t, 'POST', '/me/talent', { ...base, dateOfBirth: '1995-01-01' })).statusCode).toBe(200);
    expect((await call(t, 'GET', '/me')).json().user.roles).toEqual(['talent']);
  });

  it('rejects a wrong code and limits attempts', async () => {
    await app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'guess@example.com' } });
    const bad = await app.inject({ method: 'POST', url: '/auth/verify', payload: { email: 'guess@example.com', code: wrong('guess@example.com') } });
    expect(bad.json().error).toBe('wrong_code');
  });

  it('checks UEN format and holds new organisations for verification', async () => {
    const t = await signInAs('owner@example.com');
    expect((await call(t, 'POST', '/orgs', { termsVersion: TERMS_VERSION, kind: 'company', name: 'Test Co', uen: '12345', yourName: 'Owner' })).statusCode).toBe(400);
    const ok = await call(t, 'POST', '/orgs', { termsVersion: TERMS_VERSION, kind: 'company', name: 'Test Co', uen: '202412345A', yourName: 'Owner' });
    expect(ok.json().verification).toBe('pending');
    const post = await call(t, 'POST', '/castings', {});
    expect(post.json().error).toBe('not_verified');
  });
});

describe('sign-in limits (F3, F7)', () => {
  it('caps how many codes one email can be sent', async () => {
    const ip = freshIp();
    for (let i = 0; i < 3; i++) expect((await post('/auth/code', { email: 'flood@example.com' }, ip)).statusCode).toBe(200);
    const fourth = await post('/auth/code', { email: 'flood@example.com' }, ip);
    expect(fourth.statusCode).toBe(429);
    expect(fourth.json().error).toBe('rate_limited');
    expect(Number(fourth.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('caps code requests from one IP across many emails', async () => {
    const ip = freshIp();
    for (let i = 0; i < 20; i++) expect((await post('/auth/code', { email: `spray${i}@example.com` }, ip)).statusCode).toBe(200);
    expect((await post('/auth/code', { email: 'spray-last@example.com' }, ip)).statusCode).toBe(429);
  });

  it('stops guessing on one code after 5 tries', async () => {
    const email = 'five@example.com';
    await post('/auth/code', { email }, freshIp());
    for (let i = 0; i < 5; i++) expect((await post('/auth/verify', { email, code: wrong(email) }, freshIp())).json().error).toBe('wrong_code');
    const right = await post('/auth/verify', { email, code: codes.get(email) }, freshIp());
    expect(right.json().error).toBe('too_many_attempts');
  });

  it('locks an email after 20 wrong codes, even across new codes, and emails the owner', async () => {
    const email = 'brute@example.com';
    let status = 0;
    let error = '';
    // A new code every 5 wrong tries; each request comes from a different IP, as a botnet would.
    for (let i = 0; i < 20 && error !== 'locked'; i++) {
      if (i % 5 === 0) {
        await clearCodeLimits(email);
        await post('/auth/code', { email }, freshIp());
      }
      const res = await post('/auth/verify', { email, code: wrong(email) }, freshIp());
      status = res.statusCode;
      error = res.json().error;
    }
    expect(status).toBe(429);
    expect(error).toBe('locked');
    expect(lockouts).toContain(email);
    // Even the right code is refused while locked.
    await clearCodeLimits(email);
    await post('/auth/code', { email }, freshIp());
    const res = await post('/auth/verify', { email, code: codes.get(email) }, freshIp());
    expect(res.json().error).toBe('locked');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(3000);
  });

  it('stores sign-in codes as keyed hashes, not plain SHA-256', async () => {
    const email = 'hash@example.com';
    await post('/auth/code', { email }, freshIp());
    const { createHash } = await import('node:crypto');
    const rows = await handle.db.execute(sql`select code_hash from sign_in_codes where email = ${email}`);
    const stored = (Array.isArray(rows) ? rows : (rows as { rows: Array<{ code_hash: string }> }).rows)[0]!.code_hash;
    expect(stored).not.toBe(createHash('sha256').update(codes.get(email)!).digest('hex'));
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('sessions (F5)', () => {
  async function signIn(email: string) {
    await post('/auth/code', { email }, freshIp());
    return (await post('/auth/verify', { email, code: codes.get(email), deviceLabel: 'Test phone' }, freshIp())).json() as { accessToken: string; refreshToken: string; expiresIn: number };
  }

  it('issues a 15-minute access token and a refresh token that works once', async () => {
    const first = await signIn('rotate@example.com');
    expect(first.expiresIn).toBe(900);
    const second = (await post('/auth/refresh', { refreshToken: first.refreshToken })).json();
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await call(second.accessToken, 'GET', '/me')).statusCode).toBe(200);
  });

  it('revokes the whole session when a used refresh token comes back', async () => {
    const first = await signIn('stolen@example.com');
    const second = (await post('/auth/refresh', { refreshToken: first.refreshToken })).json();
    // Pretend the reuse happens after the race window.
    await handle.db.execute(sql`update refresh_tokens set used_at = now() - interval '1 minute' where used_at is not null`);
    expect((await post('/auth/refresh', { refreshToken: first.refreshToken })).statusCode).toBe(401);
    expect((await call(second.accessToken, 'GET', '/me')).json().error).toBe('session_ended');
    expect((await post('/auth/refresh', { refreshToken: second.refreshToken })).statusCode).toBe(401);
  });

  it('signs out now, not when the token expires', async () => {
    const s = await signIn('leaver@example.com');
    expect((await call(s.accessToken, 'POST', '/auth/sign-out')).statusCode).toBe(200);
    expect((await call(s.accessToken, 'GET', '/me')).statusCode).toBe(401);
    expect((await post('/auth/refresh', { refreshToken: s.refreshToken })).statusCode).toBe(401);
  });

  it('signs out everywhere and lists live sessions', async () => {
    const a = await signIn('everywhere@example.com');
    await clearCodeLimits('everywhere@example.com');
    const b = await signIn('everywhere@example.com');
    const list = (await call(a.accessToken, 'GET', '/me/sessions')).json() as Array<{ current: boolean; deviceLabel: string }>;
    expect(list).toHaveLength(2);
    expect(list.filter((x) => x.current)).toHaveLength(1);
    await call(a.accessToken, 'POST', '/auth/sign-out-all');
    expect((await call(b.accessToken, 'GET', '/me')).statusCode).toBe(401);
  });

  it('refuses suspended users and members of suspended organisations straight away', async () => {
    const s = await signIn('suspend-me@example.com');
    await handle.db.execute(sql`update users set status = 'suspended' where email = 'suspend-me@example.com'`);
    expect((await call(s.accessToken, 'GET', '/me')).json().error).toBe('account_unavailable');
    const company = await token('company');
    await handle.db.execute(sql`update orgs set suspended_at = now() where id = 'org_skyline'`);
    try {
      const kelvin = await signInAs('kelvin@example.com');
      expect((await call(kelvin, 'GET', '/me')).json().error).toBe('org_suspended');
      expect((await call(company, 'GET', '/me')).statusCode).toBe(200);
    } finally {
      await handle.db.execute(sql`update orgs set suspended_at = null where id = 'org_skyline'`);
    }
  });

  it('rejects tokens signed with an unknown key or the wrong algorithm', async () => {
    const { SignJWT } = await import('jose');
    const forged = await new SignJWT({ sid: 'ses_x' }).setProtectedHeader({ alg: 'HS256', kid: 'nope' }).setSubject('u_daniel').setIssuer('talented-api').setExpirationTime('5m').sign(new TextEncoder().encode('x'.repeat(40)));
    expect((await call(forged, 'GET', '/me')).statusCode).toBe(401);
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"u_daniel","sid":"x"}').toString('base64url')}.`;
    expect((await call(none, 'GET', '/me')).statusCode).toBe(401);
  });
});

async function clearCodeLimits(email: string) {
  // Test helper: lets a test request more codes than the per-email limit allows, to reach the failure lockout.
  await handle.db.execute(sql`delete from rate_limits where key like 'code:%' and key not like 'code:ip:%'`);
  void email;
}

describe('web sessions (F6)', () => {
  const web = { 'x-talented-client': 'web' };
  const cookieOf = (setCookie: string | string[] | undefined) => String(Array.isArray(setCookie) ? setCookie[0] : setCookie ?? '');
  const valueOf = (c: string) => c.split(';')[0]!.split('=').slice(1).join('=');
  async function webSignIn(email: string) {
    const ip = freshIp();
    await post('/auth/code', { email }, ip);
    return app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: codes.get(email) }, headers: web, remoteAddress: ip });
  }

  it('keeps the refresh token out of the body, in an HttpOnly SameSite=Strict cookie for /auth/refresh only', async () => {
    const res = await webSignIn('webby@example.com');
    expect(res.statusCode).toBe(200);
    expect(res.json().refreshToken).toBeUndefined();
    expect(res.json().accessToken).toBeTruthy();
    const c = cookieOf(res.headers['set-cookie']);
    expect(c).toMatch(/^talented_rt=[\w-]{40,};/);
    expect(c).toContain('HttpOnly');
    expect(c).toContain('SameSite=Strict');
    expect(c).toContain('Path=/auth/refresh');
  });

  it('refreshes from the cookie, rotates it, and refuses the old one', async () => {
    const first = cookieOf((await webSignIn('webrotate@example.com')).headers['set-cookie']);
    const r = await app.inject({ method: 'POST', url: '/auth/refresh', headers: { ...web, cookie: `other=1; talented_rt=${valueOf(first)}` } });
    expect(r.statusCode).toBe(200);
    expect(r.json().refreshToken).toBeUndefined();
    const second = cookieOf(r.headers['set-cookie']);
    expect(valueOf(second)).not.toBe(valueOf(first));
    expect((await call(r.json().accessToken, 'GET', '/me')).statusCode).toBe(200);
    // Straight away, that's another tab racing: refused, but the newer cookie is left alone.
    const raced = await app.inject({ method: 'POST', url: '/auth/refresh', headers: { ...web, cookie: `talented_rt=${valueOf(first)}` } });
    expect(raced.statusCode).toBe(409);
    expect(raced.headers['set-cookie']).toBeUndefined();
    // Later, it's a copied token: the session ends and the cookie is cleared.
    await handle.db.execute(sql`update refresh_tokens set used_at = now() - interval '1 minute' where used_at is not null`);
    const again = await app.inject({ method: 'POST', url: '/auth/refresh', headers: { ...web, cookie: `talented_rt=${valueOf(first)}` } });
    expect(again.statusCode).toBe(401);
    expect(cookieOf(again.headers['set-cookie'])).toContain('Max-Age=0');
  });

  it('answers 401 when a web client has no cookie, and ignores a body token from a web client', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/refresh', headers: web, payload: { refreshToken: 'x'.repeat(43) } });
    expect(res.statusCode).toBe(401);
  });

  it('clears the cookie on sign-out', async () => {
    const s = await webSignIn('webleaver@example.com');
    const out = await app.inject({ method: 'POST', url: '/auth/sign-out', headers: { ...web, authorization: `Bearer ${s.json().accessToken}` } });
    expect(out.statusCode).toBe(200);
    expect(cookieOf(out.headers['set-cookie'])).toMatch(/^talented_rt=;.*Max-Age=0/);
    const c = cookieOf(s.headers['set-cookie']);
    expect((await app.inject({ method: 'POST', url: '/auth/refresh', headers: { ...web, cookie: `talented_rt=${valueOf(c)}` } })).statusCode).toBe(401);
  });

  it('lets only our origins send credentials and the web-client header', async () => {
    const pre = (origin: string) => app.inject({ method: 'OPTIONS', url: '/auth/refresh', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-talented-client' } });
    const ours = await pre('http://localhost:8081');
    expect(ours.headers['access-control-allow-origin']).toBe('http://localhost:8081');
    expect(ours.headers['access-control-allow-credentials']).toBe('true');
    expect(String(ours.headers['access-control-allow-headers'])).toContain('x-talented-client');
    const theirs = await pre('https://evil.example');
    expect(theirs.headers['access-control-allow-origin']).toBeUndefined();
    expect(theirs.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('still gives native apps the refresh token in the body', async () => {
    const ip = freshIp();
    await post('/auth/code', { email: 'native@example.com' }, ip);
    const res = await post('/auth/verify', { email: 'native@example.com', code: codes.get('native@example.com') }, ip);
    expect(res.json().refreshToken).toBeTruthy();
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('castings and applications', () => {
  it('shows talent what they can do on each role', async () => {
    const t = await token('talent');
    const feed = (await call(t, 'GET', '/castings')).json() as Array<{ id: string; roles: Array<{ id: string; canApply: boolean; linkedAgency: string | null; blockedReason: string | null; fit: string[] }> }>;
    const dad = feed.find((c) => c.id === 'c_telco')!.roles.find((r) => r.id === 'r_dad')!;
    expect(dad.canApply).toBe(true);
    expect(dad.linkedAgency).toBe('Starlight Talent');
    expect(dad.fit).toContain('Mandarin');
    const crew = feed.find((c) => c.id === 'c_airline')!.roles[0]!;
    expect(crew.canApply).toBe(false);
    expect(crew.blockedReason).toMatch(/Ask your agent/);
    // closed castings are not in the feed
    expect(feed.some((c) => c.id === 'c_bank')).toBe(false);
  });

  it('hides a client name when the agency asks', async () => {
    const t = await token('talent');
    const c = (await call(t, 'GET', '/castings/c_lookbook')).json();
    expect(c.client).toBe('a skincare brand');
    expect(JSON.stringify(c)).not.toContain('Lumière');
    expect(c.roles[0].feeNote).toBe('half day, before 20% agency fee');
  });

  it('applies, links the agency and tells everyone', async () => {
    const t = await token('talent');
    sent.length = 0;
    const res = await call(t, 'POST', '/applications', { roleId: 'r_dad', answer: 'No', confirmedDates: [] });
    expect(res.statusCode).toBe(200);
    expect(res.json().linkedAgencyId).toBe('org_starlight');
    expect(sent.map((s) => s.notice.title)).toEqual(['New applicant', 'Direct application, linked to you']);
    expect((await call(t, 'POST', '/applications', { roleId: 'r_dad', confirmedDates: [] })).statusCode).toBe(409);

    const today = (await call(await token('agency'), 'GET', '/agency/today')).json();
    expect(today.needsReply.some((n: { kind: string; talent: { name: string } }) => n.kind === 'direct_application' && n.talent.name === 'Daniel Lim')).toBe(true);
  });

  it('refuses dates that are not in the casting and missing self-tapes', async () => {
    const t = await token('talent');
    expect((await call(t, 'POST', '/applications', { roleId: 'r_mum', confirmedDates: ['1999-01-01'] })).statusCode).toBe(400);
    const host = await call(t, 'POST', '/applications', { roleId: 'r_host', confirmedDates: [] });
    expect(host.json().message).toMatch(/self-tape/);
  });

  it('lets only the casting side move stages', async () => {
    const talent = await token('talent');
    const company = await token('company');
    const mine = (await call(talent, 'GET', '/me/applications')).json();
    const dad = mine.find((a: { role: { id: string } }) => a.role.id === 'r_dad');
    expect((await call(talent, 'POST', `/applications/${dad.id}/status`, { status: 'shortlisted' })).statusCode).toBe(409);
    expect((await call(company, 'POST', `/applications/${dad.id}/status`, { status: 'shortlisted' })).statusCode).toBe(200);
    expect((await call(company, 'POST', `/applications/${dad.id}/status`, { status: 'sent' as never })).statusCode).toBe(400);
    const again = (await call(talent, 'GET', '/me/applications')).json();
    expect(again.find((a: { id: string }) => a.id === dad.id).status).toBe('shortlisted');
    // another organisation can't touch it
    expect((await call(await token('agency'), 'POST', `/applications/${dad.id}/status`, { status: 'booked' })).statusCode).toBe(403);
  });

  it('shows applicants only to the poster, with representation', async () => {
    const company = await token('company');
    const list = (await call(company, 'GET', '/castings/c_telco/applicants')).json();
    const junwei = list.applicants.find((a: { talent: { name: string } }) => a.talent.name === 'Jun Wei Ong');
    expect(junwei.agency.name).toBe('Bloom Models');
    expect((await call(await token('agency'), 'GET', '/castings/c_telco/applicants')).statusCode).toBe(403);
  });
});

describe('agencies', () => {
  it('submits roster talent, with availability, and only where allowed', async () => {
    const t = await token('agency');
    const roster = (await call(t, 'GET', '/roles/r_dad/roster')).json();
    expect(roster.length).toBe(6);
    const res = await call(t, 'POST', '/submissions', { roleId: 'r_dad', talentIds: ['u_priya', 'u_daniel'] });
    expect(res.json()).toMatchObject({ submitted: 1, alreadyIn: ['u_daniel'] });
    expect((await call(t, 'POST', '/submissions', { roleId: 'r_dad', talentIds: ['u_ravi'] })).json().error).toBe('not_on_roster');
    expect((await call(t, 'POST', '/submissions', { roleId: 'r_host', talentIds: ['u_mei'] })).json().error).toBe('no_submissions');
  });

  it('posts a casting for a client', async () => {
    const t = await token('agency');
    const closesAt = new Date(Date.now() + 5 * 86400_000).toISOString();
    const res = await call(t, 'POST', '/castings', {
      title: 'Serum launch', category: 'ecom', clientName: 'Lumière Skin', clientHidden: true, clientDescriptor: 'a skincare brand',
      closesAt, usage: { media: ['online'], territory: 'SG', durationMonths: 6 }, location: 'Kallang', agencyCommissionPct: 20,
      roles: [{ name: 'Model, 20–28', ageMin: 20, ageMax: 28, feeCents: 45000, feeUnit: 'half_day', shootDates: ['2030-01-18'], applicationMode: 'roster_only', selfTape: 'none' }],
    });
    expect(res.statusCode).toBe(200);
    const mine = (await call(t, 'GET', '/org/castings')).json();
    expect(mine.some((c: { title: string; clientName: string }) => c.title === 'Serum launch' && c.clientName === 'Lumière Skin')).toBe(true);
    // Siti is a freelancer: roster only shuts her out
    const feedRole = (await call(await token('talent'), 'GET', `/castings/${res.json().id}`)).json().roles[0];
    expect(feedRole.canApply).toBe(true); // Daniel is on Starlight's roster
  });

  it('companies cannot use roster options or commissions', async () => {
    const t = await token('company');
    const res = await call(t, 'POST', '/castings', {
      title: 'Test', category: 'tvc', closesAt: new Date(Date.now() + 86400_000).toISOString(),
      usage: { media: ['tv'], territory: 'SG', durationMonths: 12 }, location: 'Studio', agencyCommissionPct: 10,
      roles: [{ name: 'Role', ageMin: 20, ageMax: 30, feeCents: 1000, feeUnit: 'day', shootDates: ['2030-01-01'], applicationMode: 'open', selfTape: 'none' }],
    });
    expect(res.statusCode).toBe(400);
  });

  it('shows the roster week and nudges stale calendars', async () => {
    const t = await token('agency');
    const roster = (await call(t, 'GET', '/agency/roster')).json();
    expect(roster.dates).toHaveLength(7);
    expect(roster.staleCount).toBe(1); // Priya has no calendar
    expect((await call(t, 'POST', '/agency/nudge')).json().nudged).toBe(1);
  });

  it('shares a package without contact details and expires it', async () => {
    const t = await token('agency');
    const res = await call(t, 'POST', '/packages', { title: 'Options', clientName: 'Client', talentIds: ['u_mei', 'u_chloe'], show: { photos: true, sizes: false, reels: true, rates: false } });
    const { token: link } = res.json();
    const pub = await app.inject({ method: 'GET', url: `/public/packages/${link}` });
    expect(pub.statusCode).toBe(200);
    const body = JSON.stringify(pub.json());
    expect(body).not.toMatch(/@example\.com/);
    expect(pub.json().talent[0]).not.toHaveProperty('heightCm');
    expect((await call(t, 'POST', '/packages', { title: 'Other', clientName: 'Other Co', talentIds: ['u_ravi'], show: { photos: true, sizes: true, reels: true, rates: true } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/public/packages/nope' })).statusCode).toBe(404);
  });
});

describe('messaging', () => {
  it('holds scam messages and shows only a placeholder to the recipient', async () => {
    const talent = await token('talent');
    const threads = (await call(talent, 'GET', '/threads')).json();
    const scam = threads.find((t: { id: string }) => t.id === 't_scam');
    expect(scam.heldOnly).toBe(true);
    expect(scam.last.body).toBe('');
    const company = await token('company');
    const res = await call(company, 'POST', '/threads/t_bank/messages', { body: 'Please transfer the deposit to me first.' });
    expect(res.json().held).toBe(true);
    const ok = await call(company, 'POST', '/threads/t_bank/messages', { body: 'See you Thursday!' });
    expect(ok.json().held).toBe(false);
  });

  it('reveals the callback address only after the talent confirms', async () => {
    const talent = await token('talent');
    const thread = (await call(talent, 'GET', '/threads/t_bank')).json();
    const invite = thread.messages.find((m: { kind: string }) => m.kind === 'callback_invite');
    expect((await call(await token('company'), 'POST', `/messages/${invite.id}/respond`, { response: 'confirmed' })).statusCode).toBe(403);
    const res = await call(talent, 'POST', `/messages/${invite.id}/respond`, { response: 'confirmed' });
    expect(res.json().address).toMatch(/Anson Road/);
    expect((await call(talent, 'POST', `/messages/${invite.id}/respond`, { response: 'declined' })).statusCode).toBe(409);
  });

  it('keeps people out of threads they are not in', async () => {
    expect((await call(await token('agency'), 'GET', '/threads/t_scam')).statusCode).toBe(403);
  });
});

describe('public pages', () => {
  it('lists open castings without an account and without talent-specific fields', async () => {
    const res = await app.inject({ method: 'GET', url: '/public/castings' });
    expect(res.statusCode).toBe(200);
    const list = res.json() as Array<{ id: string; roles: Array<Record<string, unknown>> }>;
    expect(list.map((c) => c.id)).toContain('c_telco');
    expect(list.map((c) => c.id)).not.toContain('c_bank');
    expect(list[0]!.roles[0]).not.toHaveProperty('canApply');
    expect((await app.inject({ method: 'GET', url: '/public/castings/c_lookbook' })).json().client).toBe('a skincare brand');
  });
});

describe('browser and logging hygiene (F8, F9)', () => {
  it('allows CORS only for configured origins, and native apps without an Origin', async () => {
    const pre = (origin: string) => app.inject({ method: 'OPTIONS', url: '/me', headers: { origin, 'access-control-request-method': 'GET' } });
    expect((await pre('http://localhost:8081')).headers['access-control-allow-origin']).toBe('http://localhost:8081');
    expect((await pre('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });

  it('sends security headers, and keeps signed-in responses out of shared caches (F15)', async () => {
    const open = await app.inject({ method: 'GET', url: '/health' });
    expect(open.headers['x-content-type-options']).toBe('nosniff');
    expect(open.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(open.headers['cache-control']).toBeUndefined();
    const mine = await call(await token('talent'), 'GET', '/me');
    expect(mine.headers['cache-control']).toBe('private, no-store');
  });

  it('never logs package tokens, query strings or credentials', async () => {
    const { redactUrl, loggerOptions } = await import('./app');
    expect(redactUrl('/public/packages/AbC123secret')).toBe('/public/packages/:redacted');
    expect(redactUrl('/public/packages/AbC123secret?x=1')).toBe('/public/packages/:redacted');
    expect(redactUrl('/castings?token=abc')).toBe('/castings');
    expect(loggerOptions.redact.paths).toContain('req.headers.authorization');
    const logged = JSON.stringify(loggerOptions.serializers.req({ method: 'GET', url: '/public/packages/AbC123secret' }));
    expect(logged).not.toContain('AbC123secret');
  });
});

describe('Scout opt-in (F4)', () => {
  it('only shows freelancers who opted in, to verified agencies', async () => {
    const agency = await token('agency');
    const ids = ((await call(agency, 'GET', '/agency/scout')).json() as Array<{ id: string }>).map((x) => x.id);
    expect(ids.sort()).toEqual(['u_faizal', 'u_ravi', 'u_siti']);
    const faizal = await signInAs('faizal@example.com');
    expect((await call(faizal, 'PATCH', '/me/talent/settings', { openToRepresentation: false })).statusCode).toBe(200);
    expect(((await call(agency, 'GET', '/agency/scout')).json() as Array<{ id: string }>).map((x) => x.id)).not.toContain('u_faizal');
    await call(faizal, 'PATCH', '/me/talent/settings', { openToRepresentation: true });
    expect((await call(await token('company'), 'GET', '/agency/scout')).statusCode).toBe(403);
  });

  it('refuses self-tape links that are not on the allowlist', async () => {
    const t = await token('talent');
    const res = await call(t, 'POST', '/applications', { roleId: 'r_host', confirmedDates: [], selfTapeUrl: 'https://evil.example/login' });
    expect(res.statusCode).toBe(400);
  });
});

describe('data rights (F14, F16, F18)', () => {
  async function signInFresh(email: string) {
    await post('/auth/code', { email }, freshIp());
    return (await post('/auth/verify', { email, code: codes.get(email) }, freshIp())).json() as { accessToken: string; refreshToken: string };
  }

  it('keeps only the birth year after the 18+ check', async () => {
    const t = await signInAs('dob@example.com');
    await call(t, 'POST', '/me/talent', { termsVersion: TERMS_VERSION, name: 'Dob Person', workTypes: ['acting'], languages: ['English'], region: 'East', dateOfBirth: '1994-03-07' });
    const res = await handle.db.execute(sql`select * from users where email = 'dob@example.com'`);
    const row = (Array.isArray(res) ? res : (res as { rows: Record<string, unknown>[] }).rows)[0]!;
    expect(row.birth_year).toBe(1994);
    expect(row.adult_confirmed_at).toBeTruthy();
    expect(Object.keys(row)).not.toContain('date_of_birth');
  });

  it('exports a person’s own data and not other people’s messages', async () => {
    const t = await token('talent');
    const res = await call(t, 'GET', '/me/export');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    const data = res.json();
    expect(data.account.email).toBe('daniel@example.com');
    expect(data.applications.length).toBeGreaterThan(0);
    expect(data.messagesYouSent.every((m: { threadId: string }) => m.threadId)).toBe(true);
    expect(JSON.stringify(data)).not.toContain('portfolio shoot fee'); // Star Search's message to Daniel
  });

  it('deletes an account after a 14-day grace period, which can be cancelled', async () => {
    const email = 'leaving@example.com';
    const a = await signInFresh(email);
    await call(a.accessToken, 'POST', '/me/talent', { termsVersion: TERMS_VERSION, name: 'Leaving Soon', workTypes: ['acting'], languages: ['English'], region: 'East', dateOfBirth: '1990-01-01' });
    const b = await signInFresh(email);
    expect((await call(a.accessToken, 'POST', '/me/delete', { confirm: 'yes' })).statusCode).toBe(400);
    const req = await call(a.accessToken, 'POST', '/me/delete', { confirm: 'DELETE' });
    expect(req.statusCode).toBe(200);
    // Other devices are signed out; this one can still cancel.
    expect((await call(b.accessToken, 'GET', '/me')).statusCode).toBe(401);
    expect((await call(a.accessToken, 'GET', '/me')).json().user.deletionRequestedAt).toBeTruthy();
    expect((await call(a.accessToken, 'POST', '/me/delete/cancel')).statusCode).toBe(200);
    expect((await call(a.accessToken, 'GET', '/me')).json().user.deletionRequestedAt).toBeNull();

    await call(a.accessToken, 'POST', '/me/delete', { confirm: 'DELETE' });
    const { purgeDueAccounts } = await import('./routes/account');
    const { createMediaStore } = await import('./media');
    const media = createMediaStore(loadConfig({ APP_ENV: 'test' }));
    expect(await purgeDueAccounts(handle.db, media, new Date(Date.now() + 13 * 86400_000))).toBe(0);
    expect(await purgeDueAccounts(handle.db, media, new Date(Date.now() + 15 * 86400_000))).toBe(1);
    expect((await call(a.accessToken, 'GET', '/me')).statusCode).toBe(401);
    const res = await handle.db.execute(sql`select email, name, status, birth_year from users where email like 'deleted-%'`);
    const row = (Array.isArray(res) ? res : (res as { rows: Record<string, unknown>[] }).rows)[0]!;
    expect(row).toMatchObject({ name: 'Deleted account', status: 'deleted', birth_year: null });
    const profile = await handle.db.execute(sql`select count(*)::int as n from talent_profiles tp join users u on u.id = tp.user_id where u.status = 'deleted'`);
    expect((Array.isArray(profile) ? profile : (profile as { rows: Array<{ n: number }> }).rows)[0]!.n).toBe(0);
    // Signing in again with the same email starts a brand-new account.
    const again = await signInFresh(email);
    expect((await call(again.accessToken, 'GET', '/me')).json().user.roles).toEqual([]);
  });

  it('stops notifications to a device when it signs out', async () => {
    const s = await signInFresh('pushy@example.com');
    expect((await call(s.accessToken, 'POST', '/me/push-token', { token: 'ExponentPushToken[pushy-device-1]', platform: 'ios' })).statusCode).toBe(200);
    const count = async () => {
      const r = await handle.db.execute(sql`select count(*)::int as n from push_tokens where token = 'ExponentPushToken[pushy-device-1]'`);
      return (Array.isArray(r) ? r : (r as { rows: Array<{ n: number }> }).rows)[0]!.n;
    };
    expect(await count()).toBe(1);
    await call(s.accessToken, 'POST', '/auth/sign-out');
    expect(await count()).toBe(0);
  });

  it('keeps the audit log append-only', async () => {
    await expect(handle.db.execute(sql`update audit_log set action = 'x'`)).rejects.toThrow();
    await expect(handle.db.execute(sql`delete from audit_log`)).rejects.toThrow();
    const res = await handle.db.execute(sql`select action from audit_log where action like 'account.%'`);
    const actions = (Array.isArray(res) ? res : (res as { rows: Array<{ action: string }> }).rows).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['account.export', 'account.delete_requested', 'account.delete_cancelled', 'account.purged']));
  });
});

describe('report and block (F12)', () => {
  it('lets people report what they can see, and nothing else', async () => {
    const daniel = await token('talent');
    const ok = await call(daniel, 'POST', '/reports', { subjectType: 'message', subjectId: 'm9', reason: 'asks_for_money', note: 'Asked me to pay' });
    expect(ok.statusCode).toBe(200);
    expect((await call(await token('agency'), 'POST', '/reports', { subjectType: 'message', subjectId: 'm9', reason: 'scam' })).statusCode).toBe(404);
    expect((await call(daniel, 'POST', '/reports', { subjectType: 'user', subjectId: 'u_kelvin', reason: 'scam' })).statusCode).toBe(404);
    expect((await call(daniel, 'POST', '/reports', { subjectType: 'user', subjectId: 'u_starsearch', reason: 'fake' })).statusCode).toBe(200);
    expect((await call(daniel, 'POST', '/reports', { subjectType: 'casting', subjectId: 'c_airline', reason: 'other' })).statusCode).toBe(200);
  });

  it('stops messages both ways once someone is blocked, until unblocked', async () => {
    const daniel = await token('talent');
    const grace = await token('company');
    expect((await call(daniel, 'POST', '/blocks', { userId: 'u_grace' })).statusCode).toBe(200);
    try {
      expect((await call(grace, 'POST', '/threads/t_bank/messages', { body: 'Hello?' })).json().error).toBe('blocked');
      expect((await call(daniel, 'POST', '/threads/t_bank/messages', { body: 'Hi' })).json().error).toBe('blocked');
      expect((await call(grace, 'POST', '/threads/t_bank/invite', { date: '2027-01-05', time: '10:00', durationMinutes: 30, area: 'Tanjong Pagar', address: '1 Somewhere Road' })).json().error).toBe('blocked');
      const view = (await call(daniel, 'GET', '/threads/t_bank')).json();
      expect(view.blocked).toContain('u_grace');
      expect(view.messages.some((m: { senderId: string }) => m.senderId === 'u_grace')).toBe(false);
      expect(((await call(daniel, 'GET', '/me/blocks')).json() as Array<{ name: string }>)[0]!.name).toBe('Northbay Films');
    } finally {
      await call(daniel, 'DELETE', '/blocks/u_grace');
    }
    expect((await call(grace, 'POST', '/threads/t_bank/messages', { body: 'Back again' })).statusCode).toBe(200);
  });

  it('hides talent from Scout for an agency they blocked', async () => {
    await handle.db.execute(sql`insert into blocks (blocker_id, blocked_id) values ('u_siti', 'u_amanda')`);
    try {
      const ids = ((await call(await token('agency'), 'GET', '/agency/scout')).json() as Array<{ id: string }>).map((x) => x.id);
      expect(ids).not.toContain('u_siti');
    } finally {
      await handle.db.execute(sql`delete from blocks where blocker_id = 'u_siti'`);
    }
  });

  it('shows a released held message and removes a denied one', async () => {
    const daniel = await token('talent');
    const body = async () => ((await call(daniel, 'GET', '/threads/t_scam')).json().messages as Array<{ id: string; body: string; held: boolean }>).find((m) => m.id === 'm9');
    expect((await body())!.body).toBe('');
    await handle.db.execute(sql`update messages set review = 'released' where id = 'm9'`);
    expect((await body())!.body).toContain('portfolio');
    await handle.db.execute(sql`update messages set review = 'denied' where id = 'm9'`);
    expect(await body()).toBeUndefined();
    await handle.db.execute(sql`update messages set review = null where id = 'm9'`);
  });
});
