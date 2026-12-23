import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { harness, type Harness } from './test/actors';
import { buildApp } from './app';
import { loadConfig } from './config';
import { testDb } from './test/db';
import { codeEmailHtml } from './services';
import { describeDevice, edgeLocation, notMeToken, NOT_ME_TTL_MS, openNotMeToken } from './signinNotice';

const PEPPER = new TextEncoder().encode('p'.repeat(40));

describe('sign-in code email (B3)', () => {
  let h: Harness;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  it('names the device and carries a working "This wasn’t me" link', async () => {
    const email = 'daniel@example.com';
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    await h.handle.db.execute(sql`delete from rate_limits`);
    await h.app.inject({ method: 'POST', url: '/auth/code', payload: { email }, headers: { 'user-agent': ua, 'cf-ipcity': 'Singapore', 'cf-ipcountry': 'SG' } });
    const info = h.codeInfo.get(email)!;
    expect(info.device).toBe('Safari on iPhone');
    // Without our edge in front, location headers could be made up, so none is shown.
    expect(info.location).toBeNull();
    expect(info.notMeUrl).toMatch(/^http:\/\/localhost:3000\/not-me\?t=[A-Za-z0-9_-]+$/);
    expect(info.notMeUrl).not.toContain('daniel');

    // Daniel has a session; the link ends it and cancels the outstanding code.
    const access = await h.freshToken('talent');
    const before = await h.app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${access}` } });
    expect(before.statusCode).toBe(200);
    await h.app.inject({ method: 'POST', url: '/auth/code', payload: { email } });
    const token = new URL(h.codeInfo.get(email)!.notMeUrl).searchParams.get('t')!;
    const res = await h.app.inject({ method: 'POST', url: '/auth/not-me', payload: { token } });
    expect(res.statusCode).toBe(200);
    const after = await h.app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${access}` } });
    expect(after.statusCode).toBe(401);
    const verify = await h.app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: h.codes.get(email) } });
    expect(verify.json().error).toBe('code_expired');
    const logged = await h.handle.db.execute(sql`select count(*)::int as n from audit_log where action = 'auth.not_me'`);
    expect((logged as unknown as { rows?: Array<{ n: number }> }).rows?.[0]?.n ?? (logged as unknown as Array<{ n: number }>)[0]?.n).toBe(1);
  });

  it('answers the same for an email with no account, and refuses forged links', async () => {
    const ok = await h.app.inject({ method: 'POST', url: '/auth/not-me', payload: { token: notMeToken(loadConfig({ APP_ENV: 'test' }).codePepper, 'nobody@example.com') } });
    expect(ok.json()).toEqual({ ok: true });
    const forged = await h.app.inject({ method: 'POST', url: '/auth/not-me', payload: { token: notMeToken(PEPPER, 'daniel@example.com') } });
    expect(forged.json().error).toBe('link_expired');
  });
});

describe('sign-in notice helpers', () => {
  it('links expire after seven days and can’t be altered', () => {
    const t = notMeToken(PEPPER, 'a@example.com', 1000);
    expect(openNotMeToken(PEPPER, t, 1000)).toBe('a@example.com');
    expect(openNotMeToken(PEPPER, t, 1000 + NOT_ME_TTL_MS + 1)).toBeNull();
    const bytes = Buffer.from(t, 'base64url');
    bytes[bytes.length - 1]! ^= 1;
    expect(openNotMeToken(PEPPER, bytes.toString('base64url'), 1000)).toBeNull();
    expect(openNotMeToken(PEPPER, 'not a token at all', 1000)).toBeNull();
  });

  it('describes common devices', () => {
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('Chrome on Mac');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('Edge on Windows');
    expect(describeDevice('talented/1 CFNetwork/1568.100.1 Darwin/24.0.0')).toBe('the talented app on an iPhone or iPad');
    expect(describeDevice('okhttp/4.12.0')).toBe('the talented app on Android');
    expect(describeDevice(undefined)).toBeNull();
  });

  it('reads Cloudflare location headers, and drops anything odd', () => {
    expect(edgeLocation({ 'cf-ipcity': 'Singapore', 'cf-ipcountry': 'SG' })).toBe('Singapore');
    expect(edgeLocation({ 'cf-ipcity': 'London', 'cf-ipcountry': 'GB' })).toBe('London, United Kingdom');
    expect(edgeLocation({ 'cf-ipcountry': 'MY' })).toBe('Malaysia');
    expect(edgeLocation({ 'cf-ipcity': '<script>', 'cf-ipcountry': 'XX' })).toBeNull();
  });

  it('escapes everything it puts in the HTML email', () => {
    const html = codeEmailHtml('123456', { device: '<b>x</b>', location: null, notMeUrl: 'https://talented.sg/not-me?t=a"b' });
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('t=a&quot;b');
  });
});

describe('email limits (C4)', () => {
  it('explains when email can’t be sent, and warns once before the free plan’s daily limit', async () => {
    const handle = await testDb();
    const alerts: string[] = [];
    const errors: unknown[] = [];
    let down = false;
    const app = await buildApp({ db: handle.db, config: loadConfig({ APP_ENV: 'test' }),
      monitor: { error: (e) => { errors.push(e); }, alert: (m) => { alerts.push(m); }, flush: async () => {} },
      services: { async notify() {}, async sendLockout() {}, async sendCode() { if (down) throw new Error('email send failed: 429'); } } });
    try {
      const ask = (i: number) => app.inject({ method: 'POST', url: '/auth/code', payload: { email: `m${i}@example.com` }, remoteAddress: `203.0.113.${(i % 100) + 1}` });
      for (let i = 0; i < 70; i++) expect((await ask(i)).statusCode).toBe(200);
      expect(alerts).toEqual([]);
      await ask(70);
      await ask(71);
      expect(alerts).toEqual([expect.stringContaining('sign-in emails today')]);
      down = true;
      const res = await ask(72);
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ error: 'email_unavailable', message: expect.stringContaining('try again later') });
      expect(errors).toHaveLength(1);
    } finally {
      await app.close();
      await handle.close();
    }
  });
});

describe('edge secret (B1)', () => {
  it('refuses requests that didn’t come through Cloudflare, and then trusts its location', async () => {
    const handle = await testDb();
    const secret = 'e'.repeat(40);
    const config = loadConfig({ APP_ENV: 'test', EDGE_SECRET: secret });
    const sent: Array<{ location: string | null }> = [];
    const app = await buildApp({ db: handle.db, config, services: {
      async notify() {}, async sendLockout() {},
      async sendCode(_e, _c, info) { if (info) sent.push(info); },
    } });
    try {
      expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
      const direct = await app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'x@example.com' }, headers: { 'cf-ipcountry': 'SG' } });
      expect(direct.statusCode).toBe(403);
      const wrong = await app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'x@example.com' }, headers: { 'x-talented-edge': 'f'.repeat(40) } });
      expect(wrong.statusCode).toBe(403);
      const ok = await app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'x@example.com' }, headers: { 'x-talented-edge': secret, 'cf-ipcountry': 'SG', 'cf-ipcity': 'Singapore' } });
      expect(ok.statusCode).toBe(200);
      expect(sent[0]?.location).toBe('Singapore');
    } finally {
      await app.close();
      await handle.close();
    }
  });

  it('must be long enough', () => {
    expect(() => loadConfig({ APP_ENV: 'test', EDGE_SECRET: 'short' })).toThrow(/EDGE_SECRET/);
  });
});
