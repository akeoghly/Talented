import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Sentry from '@sentry/node';
import { buildApp } from './app';
import { loadConfig } from './config';
import { HttpError } from './http';
import { countSpike, createMonitor, SPIKES, type Monitor } from './monitoring';
import { testDb } from './test/db';

/** Monitoring (B11): what gets reported, and what an error report contains. */

const DSN = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';

function fakeMonitor() {
  const errors: Array<{ err: unknown; where: string }> = [];
  const alerts: Array<{ message: string; detail?: Record<string, string | number> }> = [];
  const monitor: Monitor = { error: (err, where) => errors.push({ err, where }), alert: (message, detail) => alerts.push({ message, detail }), flush: async () => {} };
  return { monitor, errors, alerts };
}

describe('monitoring', () => {
  let handle: Awaited<ReturnType<typeof testDb>>;
  beforeAll(async () => { handle = await testDb(); });
  afterAll(async () => { await handle.close(); });

  it('reports server errors with their route, and not 4xx answers', async () => {
    const { monitor, errors } = fakeMonitor();
    const app = await buildApp({ db: handle.db, config: loadConfig({ APP_ENV: 'test' }), monitor });
    app.get('/boom/:id', async () => { throw new Error('database went away'); });
    app.get('/nope', async () => { throw new HttpError(404, 'not_found', 'Not here'); });
    const res = await app.inject({ method: 'GET', url: '/boom/123?token=abc' });
    expect(res.statusCode).toBe(500);
    expect(res.json().message).not.toContain('database');
    expect((await app.inject({ method: 'GET', url: '/nope' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/auth/code', payload: { email: 'not an email' } })).statusCode).toBe(400);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.where).toBe('GET /boom/:id');
    await app.close();
  });

  it('alerts once when an hourly count passes its threshold', async () => {
    const { monitor, alerts } = fakeMonitor();
    const max = SPIKES.held_messages.max;
    for (let i = 0; i < max; i++) await countSpike(handle.db, monitor, 'held_messages');
    expect(alerts).toHaveLength(0);
    await countSpike(handle.db, monitor, 'held_messages');
    await countSpike(handle.db, monitor, 'held_messages');
    expect(alerts).toEqual([{ message: SPIKES.held_messages.message, detail: { kind: 'held_messages', threshold: max, windowMinutes: 60 } }]);
  });

  it('accepts only a real Sentry DSN', () => {
    expect(loadConfig({ APP_ENV: 'test', SENTRY_DSN: DSN }).sentry).toEqual({ dsn: DSN, release: undefined });
    expect(() => loadConfig({ APP_ENV: 'test', SENTRY_DSN: 'https://evil.example.com/1' })).toThrow(/SENTRY_DSN/);
    expect(loadConfig({ APP_ENV: 'test' }).sentry).toBeUndefined();
  });

  it('sends Sentry nothing personal', async () => {
    const sent: string[] = [];
    const transport = (options: Parameters<typeof Sentry.createTransport>[0]) =>
      Sentry.createTransport(options, async (req) => { sent.push(typeof req.body === 'string' ? req.body : new TextDecoder().decode(req.body)); return { statusCode: 200 }; });
    // A release makes Sentry send sessions too (as on Cloud Run), so set one.
    const config = loadConfig({ APP_ENV: 'test', SENTRY_DSN: DSN, RELEASE: 'test-release' });
    const lines: string[] = [];
    const log = { error: (_o: object, m: string) => lines.push(m), warn: (_o: object, m: string) => lines.push(m) };
    const monitor = createMonitor(config, log, { transport });
    const app = await buildApp({ db: handle.db, config, monitor });
    app.post('/public/packages/:token', async (req) => {
      Sentry.setUser({ id: 'u_42', email: 'daniel@example.com', ip_address: '203.0.113.7' });
      throw new Error(`Could not send code 482913 to daniel@example.com (${(req.body as { note: string }).note})`);
    });
    const res = await app.inject({
      method: 'POST', url: '/public/packages/secret-package-token?x=1', remoteAddress: '203.0.113.7',
      headers: { authorization: 'Bearer eyJhbGciOi.eyJzdWIi.sig', cookie: 'talented_refresh=r1', 'user-agent': 'talented-test' },
      payload: { note: 'call me on 91234567' },
    });
    expect(res.statusCode).toBe(500);
    monitor.alert('Many reports in the last hour', { kind: 'reports' });
    await monitor.flush();
    const all = sent.join('\n');
    expect(all).toContain('Could not send code [code] to [email] (call me on [phone])');
    expect(all).toContain('Many reports in the last hour');
    expect(all).toContain('"id":"u_42"');
    expect(all).not.toContain('"type":"session"');
    for (const secret of ['daniel@example.com', '482913', '91234567', '203.0.113.7', 'secret-package-token', 'eyJhbGciOi', 'talented_refresh', 'r1"']) {
      expect(all).not.toContain(secret);
    }
    await app.close();
  });
});
