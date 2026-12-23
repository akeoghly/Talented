import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { ACTORS, harness, type Actor, type Harness } from './test/actors';

/**
 * Access matrix (SECURITY.md §4.3, gate G1).
 *
 * Every route is called as every kind of account. A route not listed here fails
 * the test, so a new endpoint can't ship without its access being decided.
 *
 * "allow" means the request gets past authentication and authorisation (it may
 * still fail validation with 400 or a state check with 409). Everyone else must
 * get 401, 403 or 404, so other people's data is never confirmed or returned.
 */

const SIGNED: Actor[] = ['talent', 'freelancer', 'agency', 'company', 'otherCompany', 'pendingOrg'];
const EVERYONE: Actor[] = [...ACTORS];
const TALENT: Actor[] = ['talent', 'freelancer'];
const ORGS: Actor[] = ['agency', 'company', 'otherCompany', 'pendingOrg'];
const VERIFIED_ORGS: Actor[] = ['agency', 'company', 'otherCompany'];

interface Case {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  route: string;
  url?: string | ((h: Harness) => Promise<string>);
  body?: object;
  allow: Actor[];
  /** Ends the session it uses, so it runs with a new one. */
  freshSession?: boolean;
  why?: string;
}

const CASES: Case[] = [
  { method: 'GET', route: '/health', allow: EVERYONE },
  // Sign-in endpoints take no access token; invalid bodies show they are reachable.
  { method: 'POST', route: '/auth/code', body: {}, allow: EVERYONE },
  { method: 'POST', route: '/auth/verify', body: {}, allow: EVERYONE },
  { method: 'POST', route: '/auth/not-me', body: {}, allow: EVERYONE, why: 'Holds a sealed link from the code email; no account needed' },
  { method: 'POST', route: '/auth/demo', body: {}, allow: EVERYONE },
  { method: 'POST', route: '/auth/refresh', body: {}, allow: EVERYONE },

  { method: 'GET', route: '/me', allow: SIGNED },
  { method: 'GET', route: '/me/sessions', allow: SIGNED },
  { method: 'POST', route: '/me/talent', body: {}, allow: SIGNED },
  { method: 'POST', route: '/orgs', body: {}, allow: SIGNED },
  { method: 'POST', route: '/me/push-token', body: {}, allow: SIGNED },
  { method: 'PATCH', route: '/me/talent/settings', body: {}, allow: TALENT },
  { method: 'PATCH', route: '/me/talent/profile', body: {}, allow: TALENT },
  { method: 'GET', route: '/me/photos', allow: TALENT },
  { method: 'POST', route: '/me/photos', body: {}, allow: TALENT },
  { method: 'PUT', route: '/me/photos/order', body: {}, allow: TALENT },
  { method: 'DELETE', route: '/me/photos/:id', url: '/me/photos/ph_0000000000000000', allow: [], why: 'only your own photos, and unknown ones are 404' },
  // Photo files: only through a valid signed link (photos.test.ts), never by guessing the path.
  { method: 'GET', route: '/media/*', url: '/media/photos/u_daniel/ph_0000000000000000/full.jpg?e=9999999999&s=forged', allow: [], why: 'forged links are 404' },
  { method: 'GET', route: '/me/availability', allow: TALENT },
  { method: 'PUT', route: '/me/availability', body: {}, allow: TALENT },
  { method: 'GET', route: '/me/applications', allow: TALENT },
  { method: 'GET', route: '/me/export', allow: SIGNED },
  // A body without the confirmation word, so nobody's account is really scheduled for deletion here.
  { method: 'POST', route: '/me/delete', body: {}, allow: SIGNED },
  { method: 'POST', route: '/me/delete/cancel', allow: SIGNED },

  { method: 'GET', route: '/public/castings', allow: EVERYONE },
  { method: 'GET', route: '/public/castings/:id', url: '/public/castings/c_telco', allow: EVERYONE },
  { method: 'GET', route: '/public/packages/:token', url: async (h) => `/public/packages/${await packageToken(h)}`, allow: EVERYONE },
  { method: 'GET', route: '/public/packages/:token', url: '/public/packages/not-a-real-token', allow: [], why: 'unknown tokens are 404' },

  { method: 'GET', route: '/castings', allow: SIGNED },
  { method: 'GET', route: '/castings/:id', url: '/castings/c_telco', allow: SIGNED },
  { method: 'POST', route: '/castings', body: {}, allow: VERIFIED_ORGS, why: 'talent and unverified organisations cannot post' },
  { method: 'GET', route: '/org/castings', allow: ORGS },
  { method: 'POST', route: '/castings/:id/close', url: '/castings/c_hotel/close', allow: ['company'], why: 'only the posting organisation' },
  { method: 'GET', route: '/castings/:id/applicants', url: '/castings/c_telco/applicants', allow: ['company'], why: 'only the posting organisation sees applicants' },
  { method: 'GET', route: '/castings/:id/applicants', url: '/castings/c_lookbook/applicants', allow: ['agency'], why: 'an agency sees applicants for its own casting' },

  { method: 'POST', route: '/applications', body: {}, allow: TALENT },
  // Shortlisted to viewed is not a valid move, so allowed actors get 409 and nothing changes.
  { method: 'POST', route: '/applications/:id/status', url: '/applications/a_faizal_dad/status', body: { status: 'viewed' }, allow: ['freelancer', 'company'], why: 'the applicant or the posting organisation' },
  { method: 'POST', route: '/submissions', body: {}, allow: ['agency'] },
  { method: 'GET', route: '/roles/:id/roster', url: '/roles/r_dad/roster', allow: ['agency'] },

  { method: 'GET', route: '/agency/today', allow: ['agency'] },
  { method: 'GET', route: '/agency/roster', allow: ['agency'] },
  { method: 'GET', route: '/agency/roster/:talentId', url: '/agency/roster/u_mei', allow: ['agency'] },
  { method: 'GET', route: '/agency/roster/:talentId', url: '/agency/roster/u_faizal', allow: [], why: 'talent not on the roster' },
  { method: 'PATCH', route: '/agency/roster/:talentId', url: '/agency/roster/u_mei', body: { directRule: 'nope' }, allow: ['agency'] },
  { method: 'PATCH', route: '/agency/roster/:talentId', url: '/agency/roster/u_faizal', body: { notes: 'x' }, allow: [], why: 'talent not on the roster' },
  { method: 'POST', route: '/agency/nudge', allow: ['agency'] },
  { method: 'GET', route: '/agency/scout', allow: ['agency'] },
  { method: 'POST', route: '/packages', body: {}, allow: ['agency'] },
  { method: 'GET', route: '/packages', allow: ['agency'] },
  { method: 'POST', route: '/packages/:id/revoke', url: '/packages/p_lumiere/revoke', allow: ['agency'], why: 'only the agency that made it' },
  { method: 'POST', route: '/packages/:id/revoke', url: '/packages/p_unknown/revoke', allow: [], why: 'unknown packages are 404' },

  { method: 'GET', route: '/threads', allow: SIGNED },
  { method: 'GET', route: '/threads/:id', url: '/threads/t_bank', allow: ['talent', 'agency', 'company'], why: 'participants only' },
  { method: 'POST', route: '/threads/:id/messages', url: '/threads/t_bank/messages', body: { body: '' }, allow: ['talent', 'agency', 'company'] },
  { method: 'POST', route: '/threads/:id/messages', url: '/threads/t_scam/messages', body: { body: '' }, allow: ['talent'], why: 'an unverified organisation cannot message' },
  { method: 'POST', route: '/threads/:id/invite', url: '/threads/t_bank/invite', body: {}, allow: ['company'], why: 'only the posting organisation invites to callbacks' },
  { method: 'POST', route: '/messages/:id/respond', url: '/messages/m4/respond', body: { response: 'declined' }, allow: ['talent'], why: 'only the invited talent answers, not their agency' },
  { method: 'GET', route: '/notifications', allow: SIGNED },
  { method: 'POST', route: '/reports', body: {}, allow: SIGNED },
  { method: 'POST', route: '/reports', body: { subjectType: 'message', subjectId: 'm9', reason: 'scam' }, allow: ['talent', 'pendingOrg'], why: 'only people in the conversation can report its messages; the sender gets 400' },
  { method: 'GET', route: '/me/blocks', allow: SIGNED },
  { method: 'POST', route: '/blocks', body: {}, allow: SIGNED },
  { method: 'DELETE', route: '/blocks/:userId', url: '/blocks/u_nobody', allow: SIGNED },
  { method: 'POST', route: '/notifications/read', allow: SIGNED },
  // Admin page API: user sessions never work here, whatever the account.
  { method: 'POST', route: '/admin/auth/code', body: {}, allow: EVERYONE },
  { method: 'POST', route: '/admin/auth/verify', body: {}, allow: EVERYONE },
  { method: 'POST', route: '/admin/auth/enrol', body: {}, allow: EVERYONE },
  { method: 'POST', route: '/admin/auth/sign-out', allow: [] },
  { method: 'GET', route: '/admin/overview', allow: [] },
  { method: 'GET', route: '/admin/orgs', allow: [] },
  { method: 'POST', route: '/admin/orgs/:id/acra-check', url: '/admin/orgs/org_starsearch/acra-check', allow: [] },
  { method: 'POST', route: '/admin/orgs/:id/verify', url: '/admin/orgs/org_starsearch/verify', body: {}, allow: [] },
  { method: 'POST', route: '/admin/orgs/:id/reject', url: '/admin/orgs/org_starsearch/reject', body: { note: 'nope' }, allow: [] },
  { method: 'POST', route: '/admin/orgs/:id/suspend', url: '/admin/orgs/org_northbay/suspend', body: { note: 'nope' }, allow: [] },
  { method: 'POST', route: '/admin/orgs/:id/unsuspend', url: '/admin/orgs/org_northbay/unsuspend', allow: [] },
  { method: 'POST', route: '/admin/users/:id/suspend', url: '/admin/users/u_daniel/suspend', body: { note: 'nope' }, allow: [] },
  { method: 'POST', route: '/admin/users/:id/unsuspend', url: '/admin/users/u_daniel/unsuspend', allow: [] },
  { method: 'GET', route: '/admin/reports', allow: [] },
  { method: 'POST', route: '/admin/reports/:id/resolve', url: '/admin/reports/rep_x/resolve', body: { status: 'dismissed', resolution: 'nope' }, allow: [] },
  { method: 'GET', route: '/admin/held', allow: [] },
  { method: 'POST', route: '/admin/messages/:id/release', url: '/admin/messages/m9/release', allow: [] },
  { method: 'POST', route: '/admin/messages/:id/deny', url: '/admin/messages/m9/deny', allow: [] },
  { method: 'GET', route: '/admin/audit', allow: [] },
  // Last: signing out everywhere ends every session the other cases use.
  { method: 'POST', route: '/auth/sign-out', allow: SIGNED, freshSession: true },
  { method: 'POST', route: '/auth/sign-out-all', allow: SIGNED, freshSession: true },
];

/** Keys that must never appear in any API response. */
const NEVER = ['codeHash', 'tokenHash', 'dateOfBirth', 'revokedReason', 'code_hash', 'token_hash', 'date_of_birth', 'totpSecret'];

let h: Harness;
let ip = 0;
const responses: Array<{ label: string; actor: Actor; body: string }> = [];

async function packageToken(hh: Harness) {
  const res = await hh.handle.db.execute(sql`select token from packages where id = 'p_lumiere'`);
  const rows = (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as Array<{ token: string }>;
  return rows[0]!.token;
}

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('access matrix', () => {
  it('covers every route', () => {
    const covered = new Set(CASES.map((c) => `${c.method} ${c.route}`));
    const missing = h.routes.map((r) => `${r.method} ${r.url}`).filter((r) => !covered.has(r));
    expect(missing, 'Add these routes to the access matrix').toEqual([]);
    const unknown = [...covered].filter((c) => !h.routes.some((r) => `${r.method} ${r.url}` === c));
    expect(unknown, 'These matrix entries match no route').toEqual([]);
  });

  for (const c of CASES) {
    const label = `${c.method} ${typeof c.url === 'string' ? c.url : c.route}${c.why ? ` (${c.why})` : ''}`;
    it(label, async () => {
      const url = typeof c.url === 'function' ? await c.url(h) : c.url ?? c.route;
      // Denied actors first, so an allowed call that changes state can't hide a hole.
      const order = [...ACTORS].sort((a, b) => Number(c.allow.includes(a)) - Number(c.allow.includes(b)));
      const problems: string[] = [];
      for (const actor of order) {
        const token = c.freshSession ? await h.freshToken(actor) : h.token(actor);
        const res = await h.app.inject({
          method: c.method, url, payload: c.body,
          headers: token ? { authorization: `Bearer ${token}` } : {},
          remoteAddress: `192.0.2.${(ip++ % 250) + 1}`,
        });
        const allowed = c.allow.includes(actor);
        const denied = [401, 403, 404].includes(res.statusCode);
        if (res.statusCode >= 500) problems.push(`${actor}: ${res.statusCode} ${res.body}`);
        else if (allowed && denied) problems.push(`${actor} should be allowed, got ${res.statusCode} ${res.body}`);
        else if (!allowed && !denied) problems.push(`${actor} should be refused, got ${res.statusCode} ${res.body.slice(0, 200)}`);
        if (res.statusCode < 300) responses.push({ label, actor, body: res.body });
      }
      expect(problems).toEqual([]);
    });
  }
});

describe('responses never leak private fields', () => {
  it('has no secrets or dates of birth in any response', () => {
    expect(responses.length).toBeGreaterThan(50);
    const leaks: string[] = [];
    for (const r of responses) {
      for (const key of NEVER) if (r.body.includes(`"${key}"`)) leaks.push(`${r.label} as ${r.actor}: ${key}`);
      // Email addresses appear only in a person's own /me.
      if (r.label !== 'GET /me' && r.label !== 'GET /me/export' && /@example\.com/.test(r.body)) leaks.push(`${r.label} as ${r.actor}: email`);
    }
    expect(leaks).toEqual([]);
  });

  it('keeps a callback address hidden until the talent confirms', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/threads/t_bank', headers: { authorization: `Bearer ${await h.freshToken('agency')}` } });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('10 Anson Road');
  });
});
