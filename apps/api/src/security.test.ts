import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { buildApp, identifyCaller } from './app';
import { loadConfig, type Config } from './config';
import { applications, availability, castings, orgs, packages, representations, talentProfiles, users } from './db/schema';
import { withoutValues } from './http';
import { ipKey, requestLimit } from './ratelimit';
import { purgeDueAccounts } from './routes/account';
import { finishAcraChecks } from './routes/admin';
import { deliverSession, refreshCookie } from './webSession';
import { harness, type Actor, type Harness } from './test/actors';

/** Regression tests for the Phase C security review (docs/SECURITY.md §2, P1 to P19). */

let h: Harness;
let ip = 0;
const from = () => `203.0.113.${(ip++ % 250) + 1}`;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
const as = (actor: Actor | string, method: Method, url: string, payload?: object) => {
  const token = h.token(actor as Actor) ?? actor;
  return h.app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` }, remoteAddress: from() });
};
const open = (method: Method, url: string, payload?: object, headers: Record<string, string> = {}) => h.app.inject({ method, url, payload, headers, remoteAddress: from() });
const rowsOf = (r: unknown) => (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows) as Array<Record<string, unknown>>;

const casting = (over: object = {}, role: object = {}) => ({
  title: 'Security test casting', category: 'tvc', location: 'Studio, Tai Seng', closesAt: new Date(Date.now() + 5 * 86400_000).toISOString(),
  usage: { media: ['online'], territory: 'Singapore', durationMonths: 6 },
  roles: [{ name: 'Presenter', ageMin: 25, ageMax: 40, feeCents: 50000, feeUnit: 'day', shootDates: ['2030-02-01'], applicationMode: 'open', selfTape: 'none', ...role }], ...over,
});

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('P1: failed queries never put their values in logs, Sentry or answers', () => {
  it('drops the parameters and the row detail, and keeps what helps', async () => {
    const err = await h.handle.db.insert(users).values({ id: 'u_daniel', email: 'secret-person@example.com', name: 'x', roles: [] }).catch((e: unknown) => e) as Error;
    // What Drizzle and Postgres would have logged.
    expect(`${err.message} ${JSON.stringify(err)} ${String((err.cause as Error & { detail?: string })?.detail)}`).toContain('secret-person@example.com');
    const clean = withoutValues(err) as Error;
    const all = `${clean.message} ${clean.stack} ${JSON.stringify(clean, Object.getOwnPropertyNames(clean))}`;
    expect(all).not.toContain('secret-person');
    expect(clean.message).toMatch(/23505.*users/);
    expect(withoutValues(new Error('plain'))).toEqual(new Error('plain'));
  });

  it('answers a value the database can’t hold with 400, not 500', async () => {
    const res = await as('talent', 'GET', '/threads/abc%00def');
    expect(res.statusCode).toBe(400);
    expect((await as('talent', 'POST', '/threads/t_bank/messages', { body: 'a\u0000b' })).statusCode).toBe(400);
    expect((await as('talent', 'POST', '/threads/t_bank/messages', { body: 'half \ud83d emoji' })).statusCode).toBe(400);
    expect((await as('talent', 'POST', '/threads/t_bank/messages', { body: 'whole 🙂 emoji' })).statusCode).toBe(200);
    expect((await as('talent', 'PUT', '/me/availability', { days: [{ date: '2027-99-99', state: 'free' }] })).statusCode).toBe(400);
    expect((await as('talent', 'PUT', '/me/availability', { days: [{ date: '2027-02-30', state: 'free' }] })).statusCode).toBe(400);
    expect((await as('company', 'POST', '/castings', casting({}, { feeCents: 9_999_999_999 }))).statusCode).toBe(400);
    expect((await as('agency', 'PATCH', '/agency/roster/u_daniel', {})).statusCode).toBe(400);
  });
});

describe('P2: sign-in codes hold up when requests arrive together', () => {
  it('allows five tries however they are sent', async () => {
    await open('POST', '/auth/code', { email: 'race@example.com' });
    const code = h.codes.get('race@example.com')!;
    const wrong = code === '000000' ? '111111' : '000000';
    const all = await Promise.all(Array.from({ length: 12 }, () => open('POST', '/auth/verify', { email: 'race@example.com', code: wrong })));
    expect(all.filter((r) => r.json().error === 'wrong_code')).toHaveLength(5);
    // The right code is no good now either.
    expect((await open('POST', '/auth/verify', { email: 'race@example.com', code })).json().error).toBe('too_many_attempts');
  });

  it('gives one session for one code, and one account for one email', async () => {
    await open('POST', '/auth/code', { email: 'twice@example.com' });
    const code = h.codes.get('twice@example.com')!;
    const all = await Promise.all(Array.from({ length: 4 }, () => open('POST', '/auth/verify', { email: 'twice@example.com', code })));
    expect(all.filter((r) => r.statusCode === 200)).toHaveLength(1);
    expect(all.every((r) => r.statusCode < 500)).toBe(true);
    expect(await h.handle.db.select().from(users).where(eq(users.email, 'twice@example.com'))).toHaveLength(1);
  });
});

describe('the web session cookie on servers (ASVS 3.3.1)', () => {
  it('is Secure, HttpOnly and prefixed, and the unprefixed name is ignored', () => {
    const config = { appEnv: 'production' } as Config;
    const set: string[] = [];
    const reply = { header: (_: string, v: string) => { set.push(v); } } as unknown as FastifyReply;
    const req = (cookie?: string) => ({ headers: { 'x-talented-client': 'web', cookie } }) as unknown as FastifyRequest;
    deliverSession(config, req(), reply, { accessToken: 'a', refreshToken: 'r'.repeat(43), expiresIn: 900 });
    expect(set[0]).toMatch(/^__Secure-talented_rt=r+; Path=\/auth\/refresh; .*HttpOnly; SameSite=Strict; Secure$/);
    expect(refreshCookie(config, req('__Secure-talented_rt=good'))).toBe('good');
    expect(refreshCookie(config, req('talented_rt=planted'))).toBeUndefined();
  });
});

describe('P3: who a rate limit counts', () => {
  it('counts an IPv6 customer once, however many addresses they use', () => {
    expect(ipKey('2001:db8:1:2:aaaa::1')).toBe(ipKey('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'));
    expect(ipKey('2001:db8:1:2::1')).not.toBe(ipKey('2001:db8:1:3::1'));
    expect(ipKey('::1')).toBe('0:0:0:0::/64');
    expect(ipKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(ipKey('203.0.113.9')).toBe('203.0.113.9');
  });

  it('lets many signed-in people share one phone network’s address, and still limits each of them', async () => {
    const app = (await import('fastify')).default();
    identifyCaller(app);
    requestLimit(app, async (req) => (req.headers.authorization as string | undefined) ?? null, 5);
    app.get('/x', async () => ({}));
    const get = async (who?: string, remoteAddress = '198.51.100.7') => (await app.inject({ url: '/x', remoteAddress, headers: who ? { authorization: who } : {} })).statusCode;
    for (const who of ['ann', 'ben', 'cat', 'dee']) for (let i = 0; i < 5; i++) expect(await get(who)).toBe(200);
    expect(await get('ann')).toBe(429);
    // Someone else there is unaffected, signed in or not, and strangers get the smaller allowance.
    expect(await get('eve')).toBe(200);
    for (let i = 0; i < 5; i++) expect(await get()).toBe(200);
    expect(await get()).toBe(429);
    // One address still has a ceiling, whoever it says it is.
    let last = 200;
    for (let i = 0; i < 60 && last === 200; i++) last = await get(`made-up-${i}`);
    expect(last).toBe(429);
    await app.close();
  });

  it('counts refused refreshes from one address, never good ones', async () => {
    const address = '198.51.100.8';
    const refresh = (refreshToken: string) => h.app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken }, remoteAddress: address });
    await open('POST', '/auth/code', { email: 'carrier@example.com' });
    let token = (await open('POST', '/auth/verify', { email: 'carrier@example.com', code: h.codes.get('carrier@example.com') })).json().refreshToken as string;
    for (let i = 0; i < 125; i++) {
      const res = await refresh(token);
      expect(res.statusCode).toBe(200);
      token = res.json().refreshToken;
    }
    for (let i = 0; i < 120; i++) expect((await refresh('not-a-real-refresh-token')).statusCode).toBe(401);
    expect((await refresh('not-a-real-refresh-token')).statusCode).toBe(429);
  });

  it('believes a visitor address only from our own website', async () => {
    const secret = 'w'.repeat(40);
    const app = Fastify();
    identifyCaller(app, secret);
    app.get('/who', async (req) => req.client);
    app.get('/admin/x', async () => ({ ok: true }));
    const who = async (headers: Record<string, string>) => (await app.inject({ url: '/who', headers, remoteAddress: '198.51.100.1' })).json();
    expect(await who({ 'x-talented-visitor': '203.0.113.5' })).toEqual({ key: '198.51.100.1', website: false, visitor: false });
    expect(await who({ 'x-talented-visitor': '203.0.113.5', 'x-talented-web': 'guess' })).toMatchObject({ key: '198.51.100.1', website: false });
    expect(await who({ 'x-talented-visitor': '203.0.113.5', 'x-talented-web': secret })).toEqual({ key: '203.0.113.5', website: true, visitor: true });
    expect(await who({ 'x-talented-visitor': 'nonsense', 'x-talented-web': secret })).toMatchObject({ key: '198.51.100.1', visitor: false });
    // With the secret set, the admin API is there for the website alone.
    expect((await app.inject({ url: '/admin/x' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/ADMIN/x' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/admin/x', headers: { 'x-talented-web': secret } })).statusCode).toBe(200);
    await app.close();
  });
});

describe('P4: large bodies', () => {
  const big = Buffer.alloc(2 * 1024 * 1024, 1);
  it('are refused before sign-in, and everywhere but the photo route', async () => {
    const put = (url: string, headers: Record<string, string>) => h.app.inject({ method: 'POST', url, payload: big, headers, remoteAddress: from() });
    expect((await put('/me/photos', { 'content-type': 'image/jpeg' })).statusCode).toBe(401);
    expect((await put('/auth/code', { 'content-type': 'image/jpeg' })).statusCode).toBe(415);
    expect((await put('/auth/code', { 'content-type': 'application/json' })).statusCode).toBe(413);
    expect((await put('/me/photos', { 'content-type': 'image/jpeg', authorization: `Bearer ${h.token('company')}` })).statusCode).toBe(403);
    // Signed in as talent, it's read and then turned down by the image decoder.
    expect((await put('/me/photos', { 'content-type': 'image/jpeg', authorization: `Bearer ${h.token('talent')}` })).json().error).toBe('bad_photo');
  });
});

describe('P5: nobody asks talent for money outside messages either', () => {
  it('screens castings and callback invites like messages', async () => {
    const res = await as('company', 'POST', '/castings', casting({}, { description: 'A small registration fee applies.' }));
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('never pay');
    expect((await as('company', 'POST', '/castings', casting({}, { screeningQuestion: 'Can you pay a deposit first?' }))).statusCode).toBe(400);
    const invite = { date: '2030-02-01', time: '14:30', durationMinutes: 30, area: 'Tai Seng', address: '10 Example Road' };
    expect((await as('company', 'POST', '/threads/t_bank/invite', { ...invite, area: 'Bring deposit $200' })).json().error).toBe('screened');
    expect((await as('company', 'POST', '/threads/t_bank/invite', { ...invite, time: '99:99' })).statusCode).toBe(400);
  });
});

describe('P6: notifications', () => {
  it('name the sender and never quote the message or say where someone will be', async () => {
    await as('company', 'POST', '/threads/t_bank/messages', { body: 'Gate code is 4417, see you there' });
    await as('company', 'POST', '/threads/t_bank/invite', { date: '2030-02-01', time: '14:30', durationMinutes: 30, area: 'Zion Road', address: '10 Example Road' });
    const text = JSON.stringify(h.notices.filter((n) => n.userIds.includes('u_daniel')).map((n) => [n.title, n.body]));
    expect(text).toContain('New message from Northbay');
    for (const s of ['4417', 'Zion Road', '14:30', '2030-02-01']) expect(text).not.toContain(s);
  });
});

describe('P7: an agency’s access ends with the representation', () => {
  it('for the profile, the calendar and the notes', async () => {
    const { db } = h.handle;
    expect((await as('agency', 'GET', '/agency/roster/u_mei')).statusCode).toBe(200);
    await db.update(representations).set({ status: 'ended' }).where(eq(representations.talentId, 'u_mei'));
    try {
      expect((await as('agency', 'GET', '/agency/roster/u_mei')).statusCode).toBe(404);
      expect((await as('agency', 'PATCH', '/agency/roster/u_mei', { notes: 'still here' })).statusCode).toBe(404);
    } finally { await db.update(representations).set({ status: 'active' }).where(eq(representations.talentId, 'u_mei')); }
  });

  it('and never covers work it isn’t credited on', async () => {
    const { db } = h.handle;
    const before = (await as('agency', 'GET', '/agency/roster/u_daniel')).json().inProgress.length;
    await db.insert(applications).values({ id: 'a_private', roleId: 'r_host', castingId: 'c_hotel', talentId: 'u_daniel', source: 'direct', agencyId: null, status: 'sent', confirmedDates: [], history: [] }).onConflictDoNothing();
    expect((await as('agency', 'GET', '/agency/roster/u_daniel')).json().inProgress).toHaveLength(before);
    await db.delete(applications).where(eq(applications.id, 'a_private'));
  });
});

describe('P8: client packages', () => {
  const make = async () => (await as('agency', 'POST', '/packages', { title: 'Options', clientName: 'A client', talentIds: ['u_mei', 'u_daniel'], show: { photos: true, sizes: true, reels: true, rates: false } })).json() as { id: string; token: string };
  const names = async (token: string) => ((await open('GET', `/public/packages/${token}`)).json().talent as Array<{ id: string }>).map((t) => t.id);

  it('drop people who left the agency, are suspended or are deleting their account', async () => {
    const { db } = h.handle;
    const { token } = await make();
    expect(await names(token)).toEqual(['u_mei', 'u_daniel']);
    await db.update(representations).set({ status: 'ended' }).where(eq(representations.talentId, 'u_mei'));
    expect(await names(token)).toEqual(['u_daniel']);
    await db.update(representations).set({ status: 'active' }).where(eq(representations.talentId, 'u_mei'));
    await db.update(users).set({ deletionRequestedAt: new Date().toISOString() }).where(eq(users.id, 'u_mei'));
    expect(await names(token)).toEqual(['u_daniel']);
    await db.update(users).set({ deletionRequestedAt: null }).where(eq(users.id, 'u_mei'));
  });

  it('can be turned off, only by their agency, and count their views', async () => {
    const { id, token } = await make();
    await open('GET', `/public/packages/${token}`);
    await open('GET', `/public/packages/${token}`);
    const mine = ((await as('agency', 'GET', '/packages')).json() as Array<{ id: string; viewCount: number; revokedAt: string | null }>).find((p) => p.id === id)!;
    expect(mine).toMatchObject({ viewCount: 2, revokedAt: null });
    expect((await as('otherCompany', 'POST', `/packages/${id}/revoke`)).statusCode).toBe(403);
    expect((await as('agency', 'POST', `/packages/${id}/revoke`)).statusCode).toBe(200);
    expect((await open('GET', `/public/packages/${token}`)).statusCode).toBe(410);
    const log = rowsOf(await h.handle.db.execute(sql`select action from audit_log where subject_id = ${id}`)).map((r) => r.action);
    expect(log).toEqual(expect.arrayContaining(['package.created', 'package.revoked']));
  });

  it('stop when the agency is suspended or unverified, and last 30 days at most', async () => {
    const { db } = h.handle;
    const { token } = await make();
    await db.update(orgs).set({ suspendedAt: new Date().toISOString() }).where(eq(orgs.id, 'org_starlight'));
    expect((await open('GET', `/public/packages/${token}`)).statusCode).toBe(410);
    await db.update(orgs).set({ suspendedAt: null, verification: 'rejected' }).where(eq(orgs.id, 'org_starlight'));
    expect((await open('GET', `/public/packages/${token}`)).statusCode).toBe(410);
    await db.update(orgs).set({ verification: 'verified' }).where(eq(orgs.id, 'org_starlight'));
    expect((await as('agency', 'POST', '/packages', { title: 'Long', clientName: 'A client', talentIds: ['u_mei'], show: { photos: true, sizes: true, reels: true, rates: false }, expiresInDays: 31 })).statusCode).toBe(400);
    expect((await db.select().from(packages)).length).toBeGreaterThan(0);
  });
});

describe('P9: a suspended or rejected organisation’s castings disappear', () => {
  it('from lists, direct links and applications', async () => {
    const { db } = h.handle;
    const urls = ['/public/castings/c_telco'];
    expect((await open('GET', urls[0]!)).statusCode).toBe(200);
    for (const change of [{ suspendedAt: new Date().toISOString() }, { suspendedAt: null, verification: 'rejected' as const }]) {
      await db.update(orgs).set(change).where(eq(orgs.id, 'org_northbay'));
      expect((await open('GET', urls[0]!)).statusCode).toBe(404);
      expect((await as('talent', 'GET', '/castings/c_telco')).statusCode).toBe(404);
      expect((await open('GET', '/public/castings')).body).not.toContain('c_telco');
      expect((await as('freelancer', 'POST', '/applications', { roleId: 'r_dad', confirmedDates: [] })).statusCode).toBe(404);
    }
    // Rejected after being verified: no more reading applicants.
    expect((await as('company', 'GET', '/castings/c_telco/applicants')).statusCode).toBe(403);
    await db.update(orgs).set({ suspendedAt: null, verification: 'verified' }).where(eq(orgs.id, 'org_northbay'));
  });
});

describe('P10: what talent see of their applications', () => {
  it('is stages and times, not the casting team’s notes', async () => {
    await as('company', 'POST', '/applications/a_faizal_dad/status', { status: 'callback', note: 'Bit wooden, backup choice' });
    const res = await as('freelancer', 'GET', '/me/applications');
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('wooden');
    expect(res.body).not.toContain('byUserId');
    expect(Object.keys(res.json()[0].history[0]).sort()).toEqual(['at', 'status']);
  });
});

describe('P11: the admin sign-in gives nothing away', () => {
  it('answers the same for an admin, a stranger, and no code at all', async () => {
    const ask = (email: string) => open('POST', '/admin/auth/verify', { email, code: '123123' });
    const nobody = await ask('nobody@example.com');
    const noCode = await ask('admin@example.com');
    await open('POST', '/admin/auth/code', { email: 'admin@example.com' });
    const wrong = await ask('admin@example.com');
    expect(nobody.statusCode).toBe(400);
    expect(noCode.json()).toEqual(nobody.json());
    expect(wrong.json()).toEqual(nobody.json());
  });

  it('locks strangers out the same way', async () => {
    let last;
    for (let i = 0; i < 11; i += 1) last = await open('POST', '/admin/auth/verify', { email: 'stranger@example.com', code: '123123' });
    expect(last!.json().error).toBe('locked');
  });
});

describe('P12: limits on new organisations and repeat offenders', () => {
  it('holds a new organisation to three open castings for 30 days', async () => {
    const { db } = h.handle;
    const day = 86400_000;
    await db.update(orgs).set({ verifiedAt: new Date(Date.now() - 2 * day).toISOString() }).where(eq(orgs.id, 'org_skyline'));
    await db.update(castings).set({ status: 'closed' }).where(eq(castings.postedByOrgId, 'org_skyline'));
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const r = await as('otherCompany', 'POST', '/castings', casting());
      expect(r.statusCode).toBe(200);
      ids.push(r.json().id);
    }
    expect((await as('otherCompany', 'POST', '/castings', casting())).json().error).toBe('new_org_limit');
    await as('otherCompany', 'POST', `/castings/${ids[0]}/close`);
    expect((await as('otherCompany', 'POST', '/castings', casting())).statusCode).toBe(200);
    await db.update(orgs).set({ verifiedAt: new Date(Date.now() - 31 * day).toISOString() }).where(eq(orgs.id, 'org_skyline'));
    expect((await as('otherCompany', 'POST', '/castings', casting())).statusCode).toBe(200);
  });
});

describe('P13: jobs', () => {
  it('finish ACRA checks that never completed', async () => {
    const { db } = h.handle;
    await db.insert(orgs).values({ id: 'org_unchecked', kind: 'company', name: 'Test Co', uen: '202412345A', verification: 'pending' });
    const acraLookup = async () => ({ found: true, entityName: 'TEST CO PTE. LTD.', entityStatus: 'Live Company' });
    expect(await finishAcraChecks({ db, services: { acraLookup } })).toBeGreaterThan(0);
    expect(rowsOf(await db.execute(sql`select found from acra_checks where org_id = 'org_unchecked'`))[0]!.found).toBe(true);
    expect(await finishAcraChecks({ db, services: { acraLookup } })).toBe(0);
  });

  it('close an organisation’s castings when its last member is erased', async () => {
    const { db } = h.handle;
    await db.insert(orgs).values({ id: 'org_empty', kind: 'company', name: 'Leaving Co', uen: '202499999Z', verification: 'verified' });
    await db.insert(users).values({ id: 'u_leaver', email: 'leaver@example.com', name: 'Leaver', roles: ['company'], orgId: 'org_empty', deletionRequestedAt: new Date(Date.now() - 20 * 86400_000).toISOString() });
    await db.insert(castings).values({ id: 'c_orphan', postedByOrgId: 'org_empty', posterType: 'company', title: 'Orphan', category: 'tvc', status: 'open', closesAt: new Date(Date.now() + 86400_000).toISOString(), usage: { media: ['online'], territory: 'SG', durationMonths: 1 }, location: 'x' });
    await purgeDueAccounts(db, h.media);
    expect((await db.select({ s: castings.status }).from(castings).where(eq(castings.id, 'c_orphan')))[0]!.s).toBe('closed');
  });
});

describe('P14: profile names and places carry no contact details', () => {
  it('refuses them at sign-up and in the profile', async () => {
    const [p] = await h.handle.db.select().from(talentProfiles).where(eq(talentProfiles.userId, 'u_daniel'));
    const body = { displayName: p!.displayName, playingAgeMin: 30, playingAgeMax: 40, heightCm: 175, languages: ['English'], workTypes: ['acting'], region: 'Tampines', bio: '', openToRepresentation: false };
    expect((await as('talent', 'PATCH', '/me/talent/profile', body)).statusCode).toBe(200);
    expect((await as('talent', 'PATCH', '/me/talent/profile', { ...body, displayName: 'Dan 9123 4567' })).statusCode).toBe(400);
    expect((await as('talent', 'PATCH', '/me/talent/profile', { ...body, region: 'telegram dan' })).statusCode).toBe(400);
  });
});

describe('P15: the conversation list from SQL matches what each person may see', () => {
  it('counts unread, hides denied and blocked messages, and reads whole conversations lazily', async () => {
    const list = async (actor: Actor) => (await as(actor, 'GET', '/threads')).json() as Array<{ id: string; unread: number; last: { body: string; held: boolean } | null; heldOnly: boolean }>;
    await as('talent', 'GET', '/threads/t_bank');
    expect((await list('talent')).find((t) => t.id === 't_bank')!.unread).toBe(0);
    await as('company', 'POST', '/threads/t_bank/messages', { body: 'First' });
    await as('company', 'POST', '/threads/t_bank/messages', { body: 'Second' });
    const now = (await list('talent')).find((t) => t.id === 't_bank')!;
    expect(now).toMatchObject({ unread: 2, last: { body: 'Second' } });
    await as('company', 'POST', '/threads/t_bank/messages', { body: 'Please pay the registration fee' });
    expect((await list('talent')).find((t) => t.id === 't_bank')).toMatchObject({ unread: 3, heldOnly: true, last: { body: '' } });
    await h.handle.db.execute(sql`update messages set review = 'denied' where body = 'Please pay the registration fee'`);
    expect((await list('talent')).find((t) => t.id === 't_bank')).toMatchObject({ unread: 2, last: { body: 'Second' } });
    await as('talent', 'POST', '/blocks', { userId: 'u_grace' });
    expect((await list('talent')).find((t) => t.id === 't_bank')!.unread).toBe(0);
  });
});

describe('P16: push tokens', () => {
  it('must be Expo tokens', async () => {
    expect((await as('talent', 'POST', '/me/push-token', { token: 'https://evil.example/collect', platform: 'ios' })).statusCode).toBe(400);
    expect((await as('talent', 'POST', '/me/push-token', { token: 'ExponentPushToken[abc-DEF_123]', platform: 'ios' })).statusCode).toBe(200);
  });
});

describe('P17: calendars', () => {
  it('stay private from agencies that don’t represent the talent', async () => {
    await h.handle.db.insert(availability).values({ talentId: 'u_faizal', date: '2030-03-01', state: 'booked', note: 'Private reason' }).onConflictDoNothing();
    expect((await as('agency', 'GET', '/roles/r_dad/roster')).body).not.toContain('u_faizal');
  });
});

describe('servers need the website’s secret', () => {
  it('and tests can run without one', async () => {
    const app = await buildApp({ db: h.handle.db, config: loadConfig({ APP_ENV: 'test', WEB_SECRET: 's'.repeat(40) }), media: h.media });
    expect((await app.inject({ method: 'POST', url: '/admin/auth/code', payload: { email: 'admin@example.com' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    await app.close();
  });
});
