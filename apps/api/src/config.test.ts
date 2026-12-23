import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config';

const S = 'a'.repeat(40);
const P = 'b'.repeat(40);
const production = {
  APP_ENV: 'production',
  JWT_SECRET: S,
  CODE_PEPPER: P,
  DATABASE_URL: 'postgres://app@db.example.com/talented',
  RESEND_API_KEY: 're_test',
  CORS_ORIGINS: 'https://talented.sg,https://app.talented.sg',
  R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  R2_BUCKET: 'talented-media-prod',
  R2_ACCESS_KEY_ID: 'key-id',
  R2_SECRET_ACCESS_KEY: 'key-secret',
  WEB_SECRET: 'w'.repeat(40),
};

const refuses = (env: Record<string, string | undefined>, match: RegExp) => {
  expect(() => loadConfig(env)).toThrow(ConfigError);
  expect(() => loadConfig(env)).toThrow(match);
};

describe('configuration is secure by default (F1, F2)', () => {
  it('requires APP_ENV, so a server can never fall back to development defaults', () => {
    refuses({}, /APP_ENV must be one of/);
    refuses({ NODE_ENV: 'production' }, /APP_ENV/);
    refuses({ APP_ENV: 'prod' }, /APP_ENV/);
  });

  it('starts in production with everything set, with TLS and no dev shortcuts', () => {
    const c = loadConfig(production);
    expect(c.devLogin).toBe(false);
    expect(c.seedDemo).toBe(false);
    expect(c.databaseTls).toBe(true);
    expect(c.dataDir).toBeUndefined();
    expect(c.email.provider).toBe('resend');
    expect(c.host).toBe('0.0.0.0');
    expect(c.media.driver).toBe('r2');
  });

  it('keeps photos off the server’s own disk (B6)', () => {
    refuses({ ...production, R2_BUCKET: undefined }, /needed together/);
    refuses({ ...production, R2_ACCOUNT_ID: undefined, R2_BUCKET: undefined, R2_ACCESS_KEY_ID: undefined, R2_SECRET_ACCESS_KEY: undefined }, /photos never go on the server/);
    refuses({ ...production, R2_ACCOUNT_ID: 'nope' }, /32-character/);
    expect(loadConfig({ APP_ENV: 'test' }).media).toMatchObject({ driver: 'local', dir: undefined });
    expect(loadConfig({ APP_ENV: 'local' }).media).toMatchObject({ driver: 'local', dir: '.data/media' });
  });

  it('never migrates on a server: the deploy’s migration step does (B2)', () => {
    expect(loadConfig(production).migrateOnStart).toBe(false);
    expect(loadConfig({ ...production, APP_ENV: 'staging' }).migrateOnStart).toBe(false);
    expect(loadConfig({ APP_ENV: 'local' }).migrateOnStart).toBe(true);
    expect(loadConfig({ APP_ENV: 'test' }).migrateOnStart).toBe(true);
  });

  for (const appEnv of ['staging', 'production']) {
    it(`refuses ${appEnv} without each required secret`, () => {
      const base = { ...production, APP_ENV: appEnv };
      refuses({ ...base, JWT_SECRET: undefined }, /JWT_SECRET must be set/);
      refuses({ ...base, JWT_SECRET: 'short' }, /JWT_SECRET must be set/);
      refuses({ ...base, CODE_PEPPER: undefined }, /CODE_PEPPER must be set/);
      refuses({ ...base, CODE_PEPPER: S }, /different from JWT_SECRET/);
      refuses({ ...base, DATABASE_URL: undefined }, /DATABASE_URL is required/);
      refuses({ ...base, RESEND_API_KEY: undefined }, /RESEND_API_KEY is required/);
      refuses({ ...base, WEB_SECRET: undefined }, /WEB_SECRET is required/);
      refuses({ ...base, WEB_SECRET: 'short' }, /at least 32/);
      refuses({ ...base, CORS_ORIGINS: undefined }, /CORS_ORIGINS must list/);
      refuses({ ...base, CORS_ORIGINS: 'http://talented.sg' }, /must be an https origin/);
      refuses({ ...base, PGLITE_DIR: '/tmp/x' }, /PGLITE_DIR is for local/);
    });

    it(`refuses dev sign-in in ${appEnv}, however it is spelled`, () => {
      for (const v of ['1', 'true', 'yes', 'on', 'maybe']) {
        refuses({ ...production, APP_ENV: appEnv, DEV_LOGIN: v }, /DEV_LOGIN can’t be turned on/);
      }
      expect(loadConfig({ ...production, APP_ENV: appEnv, DEV_LOGIN: '0' }).devLogin).toBe(false);
    });

    it(`refuses the public development secrets in ${appEnv}`, () => {
      refuses({ ...production, APP_ENV: appEnv, JWT_SECRET: 'local-only-jwt-secret-never-use-on-a-server-000' }, /public development value/);
      refuses({ ...production, APP_ENV: appEnv, CODE_PEPPER: 'local-only-code-pepper-never-use-on-a-server-00' }, /public development value/);
    });
  }

  it('refuses demo data in production but allows it in staging', () => {
    refuses({ ...production, SEED_DEMO: '1' }, /SEED_DEMO/);
    expect(loadConfig({ ...production, APP_ENV: 'staging', SEED_DEMO: '1' }).seedDemo).toBe(true);
  });

  it('allows dev sign-in locally only when bound to localhost', () => {
    const local = loadConfig({ APP_ENV: 'local' });
    expect(local.devLogin).toBe(true);
    expect(local.host).toBe('127.0.0.1');
    expect(local.databaseTls).toBe(false);
    expect(local.email.provider).toBe('log');
    refuses({ APP_ENV: 'local', HOST: '0.0.0.0' }, /only allowed when the API listens on localhost/);
    expect(loadConfig({ APP_ENV: 'local', HOST: '0.0.0.0', DEV_LOGIN: '0' }).devLogin).toBe(false);
  });

  it('never lets a local or test run point at a remote database', () => {
    refuses({ APP_ENV: 'local', DATABASE_URL: 'postgres://u@db.example.com/x' }, /only use a Postgres on this machine/);
    refuses({ APP_ENV: 'test', DATABASE_URL: 'postgres://u@10.0.0.5/x' }, /only use a Postgres on this machine/);
    expect(loadConfig({ APP_ENV: 'test', DATABASE_URL: 'postgres://u@localhost:5432/x' }).databaseUrl).toContain('localhost');
  });

  it('supports key rotation with a previous signing key', () => {
    const c = loadConfig({ ...production, JWT_KID: 'k2', JWT_PREVIOUS_SECRET: 'c'.repeat(40), JWT_PREVIOUS_KID: 'k1' });
    expect(c.jwtKeys.current.kid).toBe('k2');
    expect(c.jwtKeys.previous.map((k) => k.kid)).toEqual(['k1']);
    refuses({ ...production, JWT_KID: 'k1', JWT_PREVIOUS_SECRET: 'c'.repeat(40), JWT_PREVIOUS_KID: 'k1' }, /must differ/);
  });

  it('reports every problem at once', () => {
    try {
      loadConfig({ APP_ENV: 'production' });
      expect.unreachable();
    } catch (e) {
      const msg = (e as Error).message;
      for (const k of ['JWT_SECRET', 'CODE_PEPPER', 'DATABASE_URL', 'RESEND_API_KEY', 'CORS_ORIGINS']) expect(msg).toContain(k);
    }
  });
});
