import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app';
import { createMediaStore, type MediaStore } from '../media';
import { loadConfig } from '../config';
import type { DbHandle } from '../db';
import { testDb } from './db';
import { seedIfEmpty } from '../db/seed';
import type { CodeRequestInfo, Notice, Services } from '../services';

/** The kinds of account the access matrix checks every route against. */
export const ACTORS = ['anon', 'talent', 'freelancer', 'agency', 'company', 'otherCompany', 'pendingOrg', 'suspended'] as const;
export type Actor = (typeof ACTORS)[number];

const EMAIL: Record<Exclude<Actor, 'anon'>, string> = {
  talent: 'daniel@example.com',         // represented by Starlight
  freelancer: 'faizal@example.com',     // no agency
  agency: 'amanda@example.com',         // Starlight Talent, verified
  company: 'grace@example.com',         // Northbay, verified, posted c_telco
  otherCompany: 'kelvin@example.com',   // Skyline, verified, unrelated to c_telco
  pendingOrg: 'scout@example.com',      // Star Search Asia, not verified
  suspended: 'chloe@example.com',       // talent, suspended after signing in
};

export interface Harness {
  /** Sign-in codes sent, keyed by email (admin codes as admin:<email>). */
  codes: Map<string, string>;
  /** What each sign-in code email said about the request. */
  codeInfo: Map<string, CodeRequestInfo>;
  /** Every in-app notification and push that would have been sent. */
  notices: Array<Notice & { userIds: string[] }>;
  app: FastifyInstance;
  media: MediaStore;
  handle: DbHandle;
  routes: Array<{ method: string; url: string }>;
  token(actor: Actor): string | undefined;
  freshToken(actor: Actor): Promise<string | undefined>;
  close(): Promise<void>;
}

export async function harness(env: Record<string, string> = {}): Promise<Harness> {
  const handle = await testDb();
  await seedIfEmpty(handle.db);
  const codes = new Map<string, string>();
  const codeInfo = new Map<string, CodeRequestInfo>();
  const notices: Harness['notices'] = [];
  const services: Services = {
    async notify(userIds, notice) { notices.push({ userIds, ...notice }); },
    async sendCode(email, code, info) { codes.set(email, code); if (info) codeInfo.set(email, info); },
    async sendLockout() {},
    async sendAdminCode(email, code) { codes.set(`admin:${email}`, code); },
    async acraLookup(uen) { return uen === '202412345A' ? { found: true, entityName: 'TEST CO PTE. LTD.', entityStatus: 'Live Company' } : { found: false }; },
  };
  const routes: Array<{ method: string; url: string }> = [];
  const config = loadConfig({ APP_ENV: 'test', ...env });
  const media = createMediaStore(config);
  const app = await buildApp({
    db: handle.db, config, services, media,
    onRoute: (r) => { for (const m of [r.method].flat()) if (m !== 'HEAD' && m !== 'OPTIONS') routes.push({ method: m, url: r.url }); },
  });
  let ip = 1;
  async function signIn(email: string) {
    const remoteAddress = `198.51.100.${ip++}`;
    await app.inject({ method: 'POST', url: '/auth/code', payload: { email }, remoteAddress });
    const res = await app.inject({ method: 'POST', url: '/auth/verify', payload: { email, code: codes.get(email) }, remoteAddress });
    return res.json().accessToken as string;
  }
  const tokens = new Map<Actor, string>();
  for (const [actor, email] of Object.entries(EMAIL)) tokens.set(actor as Actor, await signIn(email));
  await handle.db.execute(sql`update users set status = 'suspended' where email = ${EMAIL.suspended}`);
  return {
    app, handle, routes, codes, codeInfo, media, notices,
    token: (a) => tokens.get(a),
    freshToken: async (a) => {
      if (a === 'anon' || a === 'suspended') return tokens.get(a);
      // Tests sign the same people in many times; the per-email code limit is tested elsewhere.
      await handle.db.execute(sql`delete from rate_limits where key like 'code:%'`);
      return signIn(EMAIL[a]);
    },
    close: async () => { await app.close(); await handle.close(); },
  };
}
