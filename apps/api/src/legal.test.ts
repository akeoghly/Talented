import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { TERMS_VERSION } from '@talented/core';
import { harness, type Harness } from './test/actors';
import { notifications, orgs, packages, users } from './db/schema';
import { sweepExpired } from './maintenance';

const DAY = 86400_000;

describe('consent and retention (B13)', () => {
  let h: Harness;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  async function newUser(email: string) {
    await h.handle.db.execute(sql`delete from rate_limits`);
    await h.app.inject({ method: 'POST', url: '/auth/code', payload: { email } });
    const res = await h.app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: h.codes.get(email) } });
    return res.json().accessToken as string;
  }
  const post = (t: string, url: string, payload: object) => h.app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${t}` }, payload });

  it('needs agreement to the current terms to sign up, and records which version and when', async () => {
    const t = await newUser('consent@example.com');
    const talent = { name: 'Consent Person', dateOfBirth: '1992-05-05', workTypes: ['acting'], languages: ['English'], region: 'East' };
    expect((await post(t, '/me/talent', talent)).statusCode).toBe(400);
    expect((await post(t, '/me/talent', { ...talent, termsVersion: '2020-01-01' })).statusCode).toBe(400);
    expect((await post(t, '/me/talent', { ...talent, termsVersion: TERMS_VERSION })).statusCode).toBe(200);
    const [u] = await h.handle.db.select().from(users).where(eq(users.email, 'consent@example.com'));
    expect(u!.termsVersion).toBe(TERMS_VERSION);
    expect(u!.termsAcceptedAt).toBeTruthy();
    const exported = await h.app.inject({ method: 'GET', url: '/me/export', headers: { authorization: `Bearer ${t}` } });
    expect(exported.json().account.termsVersion).toBe(TERMS_VERSION);

    const o = await newUser('consent-org@example.com');
    const org = { kind: 'agency', name: 'Consent Agency', uen: '202412345A', yourName: 'Owner' };
    expect((await post(o, '/orgs', org)).statusCode).toBe(400);
    expect((await post(o, '/orgs', { ...org, termsVersion: TERMS_VERSION })).statusCode).toBe(200);
  });

  it('deletes notifications after 90 days and packages 30 days after they expire', async () => {
    const db = h.handle.db;
    const [someone] = await db.select().from(users).limit(1);
    const [agency] = await db.select({ id: orgs.id }).from(orgs).where(eq(orgs.kind, 'agency')).limit(1);
    const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
    await db.insert(notifications).values([
      { id: 'n_old', userId: someone!.id, title: 'old', body: 'old', createdAt: ago(91) },
      { id: 'n_new', userId: someone!.id, title: 'new', body: 'new', createdAt: ago(89) },
    ]);
    const pkg = { agencyId: agency!.id, title: 't', clientName: 'c', talentIds: [], show: { photos: false, sizes: false, reels: false, rates: false } };
    await db.insert(packages).values([
      { ...pkg, id: 'pk_old', token: 'tok_old_retention_test', expiresAt: ago(31) },
      { ...pkg, id: 'pk_new', token: 'tok_new_retention_test', expiresAt: ago(29) },
    ]);
    await sweepExpired(db);
    const ids = (await db.select({ id: notifications.id }).from(notifications)).map((r) => r.id);
    expect(ids).toContain('n_new');
    expect(ids).not.toContain('n_old');
    const pkgs = (await db.select({ id: packages.id }).from(packages)).map((r) => r.id);
    expect(pkgs).toContain('pk_new');
    expect(pkgs).not.toContain('pk_old');
  });
});
