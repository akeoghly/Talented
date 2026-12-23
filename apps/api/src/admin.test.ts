import { TERMS_VERSION } from '@talented/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { harness, type Harness } from './test/actors';
import { currentStep, totpAt } from './totp';

/** Admin page API (B7): sign-in with an email code and an authenticator, then moderation. */

let h: Harness;
let ip = 0;
const ADMIN = 'admin@example.com'; // ADMIN_EMAILS default for local and test
const send = (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: object } = {}) =>
  h.app.inject({ method, url, payload: opts.body, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, remoteAddress: `203.0.113.${(ip++ % 200) + 1}` });
let secret = '';
let token = '';

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('admin sign-in', () => {
  it('sends codes only to admin emails, with the same answer either way', async () => {
    const res = await send('POST', '/admin/auth/code', { body: { email: 'daniel@example.com' } });
    expect(res.json()).toEqual({ sent: true });
    expect(h.codes.has('admin:daniel@example.com')).toBe(false);
    expect((await send('POST', '/admin/auth/code', { body: { email: ADMIN } })).json()).toEqual({ sent: true });
    expect(h.codes.get(`admin:${ADMIN}`)).toMatch(/^\d{6}$/);
  });

  it('enrols an authenticator on first sign-in before any session starts', async () => {
    const res = await send('POST', '/admin/auth/verify', { body: { email: ADMIN, code: h.codes.get(`admin:${ADMIN}`) } });
    const { enrol } = res.json();
    expect(enrol.uri).toMatch(/^otpauth:\/\/totp\//);
    secret = enrol.secret;
    expect((await send('POST', '/admin/auth/enrol', { body: { email: ADMIN, token: enrol.token, totp: '000000' === totpAt(secret, currentStep()) ? '111111' : '000000' } })).json().error).toBe('wrong_totp');
    const ok = await send('POST', '/admin/auth/enrol', { body: { email: ADMIN, token: enrol.token, totp: totpAt(secret, currentStep()) } });
    expect(ok.statusCode).toBe(200);
    token = ok.json().token;
    expect(token).toMatch(/^adm_/);
    // The secret is stored encrypted.
    const r = await h.handle.db.execute(sql`select totp_secret from admins where email = ${ADMIN}`);
    expect(JSON.stringify(r)).not.toContain(secret);
  });

  it('needs both codes afterwards, and refuses a reused authenticator code', async () => {
    await send('POST', '/admin/auth/code', { body: { email: ADMIN } });
    const code = h.codes.get(`admin:${ADMIN}`);
    expect((await send('POST', '/admin/auth/verify', { body: { email: ADMIN, code } })).json().error).toBe('wrong_totp');
    // The code from enrolment was already used for this step.
    expect((await send('POST', '/admin/auth/verify', { body: { email: ADMIN, code, totp: totpAt(secret, currentStep()) } })).json().error).toBe('wrong_totp');
    const next = await send('POST', '/admin/auth/verify', { body: { email: ADMIN, code, totp: totpAt(secret, currentStep() + 1) } });
    expect(next.statusCode).toBe(200);
  });

  it('keeps admin and user sessions apart', async () => {
    expect((await send('GET', '/admin/overview', { token: h.token('agency') })).statusCode).toBe(401);
    expect((await send('GET', '/me', { token })).statusCode).toBe(401);
    expect((await send('GET', '/admin/overview', { token })).json().admin).toBe(ADMIN);
  });
});

describe('admin moderation', () => {
  it('checks a new organisation against ACRA and verifies it', async () => {
    // A new company signs up; it can't post until verified.
    await h.app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'owner@testco.sg' }, remoteAddress: '198.51.100.200' });
    const user = (await h.app.inject({ method: 'POST', url: '/auth/verify', payload: { email: 'owner@testco.sg', code: h.codes.get('owner@testco.sg') }, remoteAddress: '198.51.100.200' })).json().accessToken;
    const auth = { authorization: `Bearer ${user}` };
    const org = (await h.app.inject({ method: 'POST', url: '/orgs', headers: auth, payload: { termsVersion: TERMS_VERSION, kind: 'company', name: 'Test Co', uen: '202412345A', yourName: 'Owner' } })).json();
    expect((await h.app.inject({ method: 'POST', url: '/castings', headers: auth, payload: {} })).json().error).toBe('not_verified');

    const check = (await send('POST', `/admin/orgs/${org.id}/acra-check`, { token })).json();
    expect(check).toMatchObject({ found: true, nameMatches: true, entityStatus: 'Live Company' });
    const pending = (await send('GET', '/admin/orgs', { token })).json() as Array<{ id: string; acra: { found: boolean } | null; members: Array<{ email: string }> }>;
    const row = pending.find((o) => o.id === org.id)!;
    expect(row.acra?.found).toBe(true);
    expect(row.members[0]!.email).toBe('owner@testco.sg');

    expect((await send('POST', `/admin/orgs/${org.id}/verify`, { token, body: {} })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'POST', url: '/castings', headers: auth, payload: {} })).statusCode).toBe(400); // past the gate, now just validation
  });

  it('lets two sign-ups claim one UEN, but only one can be verified (F11)', async () => {
    const signUp = async (email: string, name: string) => {
      const from = `198.51.100.${(ip++ % 50) + 150}`;
      await h.app.inject({ method: 'POST', url: '/auth/code', payload: { email }, remoteAddress: from });
      const t = (await h.app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: h.codes.get(email) }, remoteAddress: from })).json().accessToken;
      return h.app.inject({ method: 'POST', url: '/orgs', headers: { authorization: `Bearer ${t}` }, payload: { termsVersion: TERMS_VERSION, kind: 'company', name, uen: '201999999Z', yourName: 'Someone' } });
    };
    const squatter = await signUp('first@squat.example', 'Real Brand Pte Ltd');
    const real = await signUp('ops@realbrand.example', 'Real Brand Pte Ltd');
    expect(squatter.statusCode).toBe(200);
    expect(real.statusCode).toBe(200); // a pending claim doesn't block the real company

    const list = (await send('GET', '/admin/orgs', { token })).json() as Array<{ id: string; sameUen: Array<{ id: string }> }>;
    expect(list.find((o) => o.id === real.json().id)!.sameUen.map((c) => c.id)).toEqual([squatter.json().id]);

    expect((await send('POST', `/admin/orgs/${real.json().id}/verify`, { token, body: {} })).statusCode).toBe(200);
    const second = await send('POST', `/admin/orgs/${squatter.json().id}/verify`, { token, body: {} });
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('uen_verified_elsewhere');
    // Once verified, the UEN is taken for new sign-ups.
    expect((await signUp('late@realbrand.example', 'Real Brand')).json().error).toBe('uen_taken');
  });

  it('resolves reports and reviews held messages', async () => {
    await h.app.inject({ method: 'POST', url: '/reports', headers: { authorization: `Bearer ${h.token('talent')}` }, payload: { subjectType: 'message', subjectId: 'm9', reason: 'asks_for_money' } });
    const open = (await send('GET', '/admin/reports', { token })).json() as Array<{ id: string; subject: { text?: string } }>;
    expect(open[0]!.subject.text).toContain('portfolio shoot fee');
    expect((await send('POST', `/admin/reports/${open[0]!.id}/resolve`, { token, body: { status: 'actioned', resolution: 'Organisation suspended' } })).statusCode).toBe(200);
    expect(((await send('GET', '/admin/reports', { token })).json() as unknown[]).length).toBe(0);

    const held = (await send('GET', '/admin/held', { token })).json() as Array<{ id: string }>;
    expect(held.map((m) => m.id)).toContain('m9');
    expect((await send('POST', '/admin/messages/m9/deny', { token })).statusCode).toBe(200);
    expect((await send('POST', '/admin/messages/m9/release', { token })).statusCode).toBe(404); // already decided
  });

  it('suspends an account and ends its sessions', async () => {
    const before = await h.freshToken('freelancer');
    expect((await send('POST', '/admin/users/u_faizal/suspend', { token, body: { note: 'Test suspension' } })).statusCode).toBe(200);
    expect((await send('GET', '/me', { token: before })).statusCode).toBe(401);
    expect((await send('POST', '/admin/users/u_faizal/unsuspend', { token })).statusCode).toBe(200);
  });

  it('suspends an organisation after two denied fee messages (§4.6)', async () => {
    const say = (body: string) => h.app.inject({ method: 'POST', url: '/threads/t_bank/messages', headers: { authorization: `Bearer ${h.token('company')}` }, payload: { body } });
    const first = (await say('You need to pay a deposit')).json().id;
    const second = (await say('There is a registration fee')).json().id;
    expect((await send('POST', `/admin/messages/${first}/deny`, { token })).json()).toEqual({ ok: true, orgSuspended: false });
    expect((await send('POST', `/admin/messages/${second}/deny`, { token })).json()).toEqual({ ok: true, orgSuspended: true });
    expect((await say('hello')).statusCode).toBe(401);
    expect((await send('GET', '/public/castings/c_telco')).statusCode).toBe(404);
    expect((await send('POST', '/admin/orgs/org_northbay/unsuspend', { token })).statusCode).toBe(200);
  });

  it('warns everyone in contact with a suspended organisation, once, and stops messages to it (§4.3)', async () => {
    const thread = async () => (await h.app.inject({ method: 'GET', url: '/threads/t_bank', headers: { authorization: `Bearer ${await h.freshToken('talent')}` } })).json();
    const write = async () => h.app.inject({ method: 'POST', url: '/threads/t_bank/messages', payload: { body: 'Hello, are we still on?' }, headers: { authorization: `Bearer ${await h.freshToken('talent')}` } });
    expect((await thread()).suspended).toEqual({ names: [], nobodyLeft: false });
    h.notices.length = 0;
    const first = await send('POST', '/admin/orgs/org_northbay/suspend', { token, body: { note: 'Asked talent for deposits' } });
    expect(first.json().warned).toBeGreaterThan(0);
    const about = () => h.notices.filter((n) => n.title.includes('suspended Northbay'));
    expect(about()).toHaveLength(1);
    expect(about()[0]!.userIds).toContain('u_daniel');
    expect(about()[0]!.userIds).not.toContain('u_grace');
    // Suspending it again doesn't alarm people twice.
    expect((await send('POST', '/admin/orgs/org_northbay/suspend', { token, body: { note: 'Again' } })).json().warned).toBe(0);
    expect((await thread()).suspended.names[0]).toContain('Northbay');
    // Confirming their callback would hand over an address to go to.
    const confirm = await h.app.inject({ method: 'POST', url: '/messages/m4/respond', payload: { response: 'confirmed' }, headers: { authorization: `Bearer ${await h.freshToken('talent')}` } });
    expect(confirm.json().error).toBe('org_suspended');
    // The talent's agency is in this conversation too, so they can still talk; with the agency gone as well, they can't.
    expect((await write()).statusCode).toBe(200);
    await send('POST', '/admin/orgs/org_starlight/suspend', { token, body: { note: 'Test' } });
    expect((await write()).json().error).toBe('org_suspended');
    for (const org of ['org_northbay', 'org_starlight']) await send('POST', `/admin/orgs/${org}/unsuspend`, { token });
    expect((await write()).statusCode).toBe(200);
  });

  it('records every admin action in the audit log', async () => {
    const actions = ((await send('GET', '/admin/audit', { token })).json() as Array<{ action: string; actorType: string }>)
      .filter((a) => a.actorType === 'admin').map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['admin.totp_enrolled', 'admin.signed_in', 'org.acra_checked', 'org.verified', 'report.actioned', 'message.denied', 'user.suspended', 'user.unsuspended']));
  });

  it('signs out', async () => {
    expect((await send('POST', '/admin/auth/sign-out', { token })).statusCode).toBe(200);
    expect((await send('GET', '/admin/overview', { token })).statusCode).toBe(401);
  });
});
