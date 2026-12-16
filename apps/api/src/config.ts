export interface Config {
  port: number;
  databaseUrl?: string;
  dataDir?: string;
  jwtSecret: Uint8Array;
  /** Dev only: return sign-in codes in the response and allow one-tap demo sign-in. */
  devLogin: boolean;
  seedDemo: boolean;
  publicWebUrl: string;
  pushEnabled: boolean;
  postmarkToken?: string;
  mailFrom: string;
}

export function loadConfig(env = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const secret = env.JWT_SECRET ?? (production ? undefined : 'dev-only-secret-change-me-dev-only-secret');
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be set to at least 32 characters');
  const devLogin = env.DEV_LOGIN ? env.DEV_LOGIN === '1' : !production;
  if (production && devLogin) throw new Error('DEV_LOGIN cannot be enabled in production');
  return {
    port: Number(env.PORT ?? 4000),
    databaseUrl: env.DATABASE_URL,
    dataDir: env.PGLITE_DIR ?? (production ? undefined : '.data/pglite'),
    jwtSecret: new TextEncoder().encode(secret),
    devLogin,
    seedDemo: env.SEED_DEMO ? env.SEED_DEMO === '1' : !production,
    publicWebUrl: env.PUBLIC_WEB_URL ?? 'http://localhost:3000',
    pushEnabled: env.PUSH_ENABLED === '1',
    postmarkToken: env.POSTMARK_TOKEN,
    mailFrom: env.MAIL_FROM ?? 'Talented <hello@example.com>',
  };
}
