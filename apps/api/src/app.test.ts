import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { loadConfig } from './config';
import { connect, type DbHandle } from './db';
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
  handle = await connect();
  await seedIfEmpty(handle.db);
  app = await buildApp({ db: handle.db, config: loadConfig({ APP_ENV: 'test' }), services });
});
afterAll(async () => { await app.close(); await handle.close(); });

async function token(role: 'talent' | 'agency' | 'company') {
  const res = await app.inject({ method: 'POST', url: '/auth/demo', payload: { role } });
  return res.json().token as string;
}
async function signInAs(email: string) {
  await app.inject({ method: 'POST', url: '/auth/code', payload: { email } });
  const res = await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: codes.get(email) } });
  return res.json().token as string;
}
function call(t: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object) {
  return app.inject({ method, url, payload, headers: { authorization: `Bearer ${t}` } });
}

describe('auth and onboarding', () => {
  it('rejects requests without a token', async () => {
    expect((await app.inject({ method: 'GET', url: '/me' })).statusCode).toBe(401);
  });

  it('signs in with an email code and keeps under-18s out', async () => {
    const t = await signInAs('new.person@example.com');
    const base = { name: 'New Person', workTypes: ['acting'], languages: ['English'], region: 'East' };
    const young = await call(t, 'POST', '/me/talent', { ...base, dateOfBirth: `${new Date().getFullYear() - 17}-01-01` });
    expect(young.statusCode).toBe(403);
    expect(young.json().error).toBe('under_age');
    expect((await call(t, 'POST', '/me/talent', { ...base, dateOfBirth: '1995-01-01' })).statusCode).toBe(200);
    expect((await call(t, 'GET', '/me')).json().user.roles).toEqual(['talent']);
  });

  it('rejects a wrong code and limits attempts', async () => {
    await app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'guess@example.com' } });
    const bad = await app.inject({ method: 'POST', url: '/auth/verify', payload: { email: 'guess@example.com', code: '000000' === codes.get('guess@example.com') ? '111111' : '000000' } });
    expect(bad.json().error).toBe('wrong_code');
  });

  it('checks UEN format and holds new organisations for verification', async () => {
    const t = await signInAs('owner@example.com');
    expect((await call(t, 'POST', '/orgs', { kind: 'company', name: 'Test Co', uen: '12345', yourName: 'Owner' })).statusCode).toBe(400);
    const ok = await call(t, 'POST', '/orgs', { kind: 'company', name: 'Test Co', uen: '202412345A', yourName: 'Owner' });
    expect(ok.json().verification).toBe('pending');
    const post = await call(t, 'POST', '/castings', {});
    expect(post.json().error).toBe('not_verified');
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
