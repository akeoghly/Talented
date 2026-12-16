import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js';
import { migrate as migratePg } from 'drizzle-orm/postgres-js/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export interface DbHandle {
  db: Db;
  close(): Promise<void>;
}

/**
 * DATABASE_URL set: a real Postgres server (production, staging).
 * Otherwise PGlite, Postgres compiled to WebAssembly, so local development and
 * tests need no database server. `dataDir` keeps PGlite data between runs.
 */
export async function connect(opts: { url?: string; dataDir?: string; tls?: boolean } = {}): Promise<DbHandle> {
  if (opts.url) {
    // Staging and production always verify the server certificate (SECURITY.md F2).
    const client = postgres(opts.url, { max: 10, ssl: opts.tls ? 'verify-full' : false, onnotice: () => undefined });
    const db = drizzlePg(client, { schema });
    await migratePg(db, { migrationsFolder });
    return { db: db as unknown as Db, close: () => client.end() };
  }
  if (opts.dataDir) mkdirSync(opts.dataDir, { recursive: true });
  const client = new PGlite(opts.dataDir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  return { db: db as unknown as Db, close: () => client.close() };
}

export { schema };
