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
  /** The raw postgres-js client (servers only), for the migration step's grants. */
  sql?: postgres.Sql;
}

/** Queries with more values than this are lists of varying length: remembering each length would only fill memory. */
const MAX_PLANNED_VALUES = 12;

/**
 * Drizzle sends every query unprepared, so Postgres plans it afresh each time. Under
 * load that took twice as long as running the queries (docs/LOAD.md). This prepares the
 * ones with a few values, once per connection. Neon's pooler supports it (PgBouncer,
 * max_prepared_statements). Queries without values, such as migrations, are left alone.
 */
function planOnce(client: postgres.Sql) {
  const unsafe = client.unsafe.bind(client);
  client.unsafe = ((query: string, values?: postgres.ParameterOrJSON<never>[], options?: postgres.UnsafeQueryOptions) =>
    // Last, because Drizzle always passes `prepare: false`.
    unsafe(query, values, { ...options, prepare: !!values?.length && values.length <= MAX_PLANNED_VALUES })) as typeof client.unsafe;
}

/**
 * DATABASE_URL set: a real Postgres server (production, staging).
 * Otherwise PGlite, Postgres compiled to WebAssembly, so local development and
 * tests need no database server. `dataDir` keeps PGlite data between runs.
 */
export async function connect(opts: { url?: string; dataDir?: string; tls?: boolean; migrate?: boolean } = {}): Promise<DbHandle> {
  const runMigrations = opts.migrate ?? true;
  if (opts.url) {
    // Staging and production always verify the server certificate (SECURITY.md F2).
    const client = postgres(opts.url, { max: 10, ssl: opts.tls ? 'verify-full' : false, onnotice: () => undefined });
    planOnce(client);
    const db = drizzlePg(client, { schema });
    if (runMigrations) await migratePg(db, { migrationsFolder });
    return { db: db as unknown as Db, close: () => client.end(), sql: client };
  }
  if (opts.dataDir) mkdirSync(opts.dataDir, { recursive: true });
  const client = new PGlite(opts.dataDir);
  const db = drizzlePglite(client, { schema });
  if (runMigrations) await migratePglite(db, { migrationsFolder });
  return { db: db as unknown as Db, close: () => client.close() };
}

export { schema };
