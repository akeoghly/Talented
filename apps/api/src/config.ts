import { REVIEW_EMAILS, REVIEW_MAX_DAYS } from './review';

/**
 * Configuration is secure by default (SECURITY.md finding F1, F2).
 *
 * - APP_ENV must be set: local | test | staging | production.
 * - Development shortcuts (demo sign-in, sign-in codes returned in the response,
 *   built-in secrets, PGlite) exist only for local and test.
 * - Demo sign-in additionally needs the server bound to localhost, so it can't be
 *   reached from another machine.
 * - Staging and production refuse to start without real secrets, a Postgres URL,
 *   an email key and an explicit list of allowed web origins. The database
 *   connection always uses verified TLS there.
 */

export type AppEnv = 'local' | 'test' | 'staging' | 'production';
const APP_ENVS: AppEnv[] = ['local', 'test', 'staging', 'production'];

export interface SigningKey {
  kid: string;
  key: Uint8Array;
}

export interface Config {
  appEnv: AppEnv;
  port: number;
  host: string;
  databaseUrl?: string;
  /** Only for local: keeps PGlite data between runs. */
  dataDir?: string;
  /** Verified TLS to Postgres (always on in staging and production). */
  databaseTls: boolean;
  /** Current key signs; previous keys still verify during a rotation. */
  jwtKeys: { current: SigningKey; previous: SigningKey[] };
  /** Secret mixed into sign-in code hashes. Separate from the JWT keys. */
  codePepper: Uint8Array;
  /** Local and test only: one-tap demo sign-in and codes returned in the response. */
  devLogin: boolean;
  seedDemo: boolean;
  publicWebUrl: string;
  /** Browser origins allowed to call the API. Native apps send no Origin. */
  corsOrigins: string[];
  /** Number of proxy hops to trust for the client IP (Cloudflare, Cloud Run). */
  trustProxy: number;
  /**
   * Set when the API sits behind our Cloudflare edge, which adds this secret to every
   * request it forwards. Requests without it are refused, so nobody can reach the
   * origin directly to fake their IP or Cloudflare's location headers.
   */
  edgeSecret?: string;
  /**
   * Shared with our website only. It lets the website pass on its visitor's IP for
   * rate limits, and on servers the admin API answers to nobody else.
   */
  webSecret?: string;
  /** Servers never run migrations on start: a separate step does, with its own database role (B2). */
  migrateOnStart: boolean;
  pushEnabled: boolean;
  /**
   * Error reports and alerts (B11). Unset means they go to the server log only.
   * Events are scrubbed by @talented/core scrubEvent before they leave the server.
   */
  sentry?: { dsn: string; release?: string };
  email: { provider: 'log' } | { provider: 'resend'; apiKey: string; from: string };
  /** Emails allowed to sign in to the admin page (with an authenticator app too). */
  adminEmails: string[];
  /** The fixed sign-in code for app store reviewers, and when it stops (review.ts). Usually unset. */
  review?: { code: string; until: Date };
  /** data.gov.sg resource ids of the ACRA corporate entity tables; empty means the check is skipped. */
  acraResourceIds: string[];
  /**
   * Where photos are kept (B6). Servers use a private Cloudflare R2 bucket;
   * local runs use a folder (or memory in tests), served by the API itself.
   * Either way photos are only reachable through links signed for 10 minutes.
   */
  media:
    | { driver: 'local'; dir?: string; publicApiUrl: string }
    | { driver: 'r2'; accountId: string; bucket: string; accessKeyId: string; secretAccessKey: string };
}

export class ConfigError extends Error {
  constructor(problems: string[]) {
    super(`The API refused to start because its configuration isn't safe:\n- ${problems.join('\n- ')}`);
  }
}

// Fixed, public values: only ever accepted for local and test.
const DEV_JWT_SECRET = 'local-only-jwt-secret-never-use-on-a-server-000';
const DEV_PEPPER = 'local-only-code-pepper-never-use-on-a-server-00';
const DEV_ORIGINS = ['http://localhost:8081', 'http://localhost:19006', 'http://localhost:3000'];

const isLoopbackHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '::1';

function flag(value: string | undefined): boolean | undefined {
  if (value === undefined || value === '') return undefined;
  if (['1', 'true', 'yes', 'on'].includes(value.toLowerCase())) return true;
  if (['0', 'false', 'no', 'off'].includes(value.toLowerCase())) return false;
  return true; // Anything unexpected counts as "set", so it can't slip past a check.
}

function databaseHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return null;
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const problems: string[] = [];
  const appEnv = env.APP_ENV as AppEnv | undefined;
  if (!appEnv || !APP_ENVS.includes(appEnv)) {
    throw new ConfigError([`APP_ENV must be one of ${APP_ENVS.join(', ')} (got ${appEnv ? `"${appEnv}"` : 'nothing'}).`]);
  }
  const server = appEnv === 'staging' || appEnv === 'production';

  const host = env.HOST ?? (server ? '0.0.0.0' : '127.0.0.1');
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) problems.push('PORT must be a valid port number.');

  // ---- dev shortcuts ----
  const devLoginWanted = flag(env.DEV_LOGIN);
  let devLogin = false;
  if (server) {
    if (devLoginWanted) problems.push('DEV_LOGIN can’t be turned on in staging or production.');
  } else if (appEnv === 'test') {
    devLogin = devLoginWanted ?? true;
  } else {
    devLogin = devLoginWanted ?? true;
    if (devLogin && !isLoopbackHost(host)) {
      problems.push(`Demo sign-in is only allowed when the API listens on localhost (HOST is "${host}"). To test on a phone, set DEV_LOGIN=0; sign-in codes are then printed in this terminal.`);
    }
  }

  // ---- database ----
  const databaseUrl = env.DATABASE_URL || undefined;
  if (server) {
    if (!databaseUrl) problems.push('DATABASE_URL is required in staging and production.');
    if (env.PGLITE_DIR) problems.push('PGLITE_DIR is for local development only.');
  } else if (databaseUrl) {
    const dbHost = databaseHost(databaseUrl);
    if (!dbHost) problems.push('DATABASE_URL isn’t a valid URL.');
    else if (!isLoopbackHost(dbHost)) {
      problems.push('Local and test runs may only use a Postgres on this machine, so development shortcuts can never touch a real database.');
    }
  }

  // ---- signing keys ----
  const secret = env.JWT_SECRET;
  const pepper = env.CODE_PEPPER;
  if (server) {
    if (!secret || secret.length < 32) problems.push('JWT_SECRET must be set to at least 32 random characters.');
    else if (secret === DEV_JWT_SECRET) problems.push('JWT_SECRET is the public development value.');
    if (!pepper || pepper.length < 32) problems.push('CODE_PEPPER must be set to at least 32 random characters.');
    else if (pepper === DEV_PEPPER) problems.push('CODE_PEPPER is the public development value.');
    if (secret && pepper && secret === pepper) problems.push('CODE_PEPPER must be different from JWT_SECRET.');
  } else if (secret !== undefined && secret.length < 32) {
    problems.push('JWT_SECRET must be at least 32 characters.');
  }
  const previous: SigningKey[] = [];
  if (env.JWT_PREVIOUS_SECRET) {
    if (env.JWT_PREVIOUS_SECRET.length < 32) problems.push('JWT_PREVIOUS_SECRET must be at least 32 characters.');
    previous.push({ kid: env.JWT_PREVIOUS_KID || 'previous', key: new TextEncoder().encode(env.JWT_PREVIOUS_SECRET) });
  }
  const kid = env.JWT_KID || 'k1';
  if (previous.some((p) => p.kid === kid)) problems.push('JWT_PREVIOUS_KID must differ from JWT_KID.');

  // ---- web origins ----
  const corsOrigins = (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (server) {
    if (!corsOrigins.length) problems.push('CORS_ORIGINS must list the web origins allowed to call the API.');
    for (const o of corsOrigins) {
      if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)) problems.push(`CORS origin "${o}" must be an https origin with no path.`);
    }
  }

  // ---- email ----
  let email: Config['email'] = { provider: 'log' };
  if (env.RESEND_API_KEY) {
    email = { provider: 'resend', apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM ?? 'talented <hello@talented.sg>' };
  } else if (server) {
    problems.push('RESEND_API_KEY is required in staging and production, so sign-in codes are emailed and never logged.');
  }

  // ---- demo data ----
  const seedDemo = flag(env.SEED_DEMO) ?? !server;
  if (appEnv === 'production' && seedDemo) problems.push('SEED_DEMO can’t be turned on in production.');

  const sentryDsn = env.SENTRY_DSN || undefined;
  if (sentryDsn && !/^https:\/\/[a-f0-9]{32}@o\d+\.ingest\.(?:[a-z]{2}\.)?sentry\.io\/\d+$/.test(sentryDsn)) problems.push('SENTRY_DSN must be the DSN Sentry shows for the project, like https://<key>@o123.ingest.de.sentry.io/456.');

  const edgeSecret = env.EDGE_SECRET || undefined;
  if (edgeSecret !== undefined && edgeSecret.length < 32) problems.push('EDGE_SECRET must be at least 32 random characters.');

  const webSecret = env.WEB_SECRET || undefined;
  if (webSecret !== undefined && webSecret.length < 32) problems.push('WEB_SECRET must be at least 32 random characters.');
  else if (server && !webSecret) problems.push('WEB_SECRET is required in staging and production: only our website may use the admin API.');

  const trustProxy = Number(env.TRUST_PROXY ?? 0);
  if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 5) problems.push('TRUST_PROXY must be a number of proxy hops from 0 to 5.');

  // ---- admin ----
  const adminEmails = (env.ADMIN_EMAILS ?? (server ? '' : 'admin@example.com')).split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (adminEmails.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) problems.push('ADMIN_EMAILS must be a comma-separated list of email addresses.');

  // ---- store review ----
  let review: Config['review'];
  if (env.REVIEW_CODE || env.REVIEW_UNTIL) {
    // The date is included: the code stops at the end of that day in Singapore.
    const until = new Date(/^\d{4}-\d{2}-\d{2}$/.test(env.REVIEW_UNTIL ?? '') ? `${env.REVIEW_UNTIL}T23:59:59+08:00` : NaN);
    if (!/^\d{6}$/.test(env.REVIEW_CODE ?? '')) problems.push('REVIEW_CODE must be six digits, set together with REVIEW_UNTIL.');
    if (Number.isNaN(until.getTime())) problems.push('REVIEW_UNTIL must be a date like 2027-02-10, set together with REVIEW_CODE.');
    else if (until.getTime() > Date.now() + REVIEW_MAX_DAYS * 86_400_000) problems.push(`REVIEW_UNTIL can be at most ${REVIEW_MAX_DAYS} days ahead.`);
    if (adminEmails.some((e) => REVIEW_EMAILS.includes(e))) problems.push('ADMIN_EMAILS can’t include a store review address.');
    review = { code: env.REVIEW_CODE ?? '', until };
  }

  const acraResourceIds = (env.ACRA_RESOURCE_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (acraResourceIds.some((id) => !/^[A-Za-z0-9_-]{4,80}$/.test(id))) problems.push('ACRA_RESOURCE_IDS must be data.gov.sg resource ids.');

  // ---- media ----
  let media: Config['media'];
  const r2 = { accountId: env.R2_ACCOUNT_ID, bucket: env.R2_BUCKET, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY };
  if (Object.values(r2).some(Boolean)) {
    if (Object.values(r2).some((v) => !v)) problems.push('R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are needed together.');
    else if (!/^[a-f0-9]{32}$/i.test(r2.accountId!)) problems.push('R2_ACCOUNT_ID must be the 32-character Cloudflare account id.');
    else if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(r2.bucket!)) problems.push('R2_BUCKET must be a valid bucket name.');
    media = { driver: 'r2', accountId: r2.accountId!, bucket: r2.bucket!, accessKeyId: r2.accessKeyId!, secretAccessKey: r2.secretAccessKey! };
  } else {
    if (server) problems.push('R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required in staging and production: photos never go on the server’s own disk.');
    if (env.MEDIA_DIR && server) problems.push('MEDIA_DIR is for local development only.');
    media = { driver: 'local', dir: env.MEDIA_DIR ?? (appEnv === 'local' ? '.data/media' : undefined), publicApiUrl: env.PUBLIC_API_URL ?? `http://localhost:${port}` };
  }

  if (problems.length) throw new ConfigError(problems);

  return {
    appEnv,
    port,
    host,
    databaseUrl,
    dataDir: !server && !databaseUrl ? env.PGLITE_DIR ?? (appEnv === 'local' ? '.data/pglite' : undefined) : undefined,
    databaseTls: server,
    jwtKeys: { current: { kid, key: new TextEncoder().encode(secret ?? DEV_JWT_SECRET) }, previous },
    codePepper: new TextEncoder().encode(pepper ?? DEV_PEPPER),
    devLogin,
    seedDemo,
    publicWebUrl: env.PUBLIC_WEB_URL ?? (server ? 'https://talented.sg' : 'http://localhost:3000'),
    corsOrigins: server ? corsOrigins : corsOrigins.length ? corsOrigins : DEV_ORIGINS,
    trustProxy,
    edgeSecret,
    webSecret,
    migrateOnStart: !server,
    pushEnabled: flag(env.PUSH_ENABLED) ?? false,
    sentry: sentryDsn ? { dsn: sentryDsn, release: env.RELEASE || env.K_REVISION || undefined } : undefined,
    email,
    adminEmails,
    review,
    acraResourceIds,
    media: media!,
  };
}
