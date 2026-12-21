/**
 * The migration step (ROADMAP B2), run as its own Cloud Run job before each deploy:
 *   APP_ENV=production tsx src/migrate.ts
 *
 * It connects as the migration role (DATABASE_URL here is that role's URL, from
 * Secret Manager), applies Drizzle's migrations, then grants the app's own role
 * (APP_DB_ROLE) only what the API needs:
 *   - read and write rows, no DDL (it can't create, alter or drop anything)
 *   - audit_log: insert and select only, so even a compromised API can't rewrite
 *     history (the append-only trigger is a second lock; SECURITY.md §4.11)
 *
 * When backups run (B12), the backup role (BACKUP_DB_ROLE) gets read access and
 * nothing else, so a leaked backup credential can't change data.
 *
 * The API itself never migrates on a server (config.migrateOnStart is false there).
 */
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));
const ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

/** Gives the app role row access only. Safe to run again on every deploy. */
export async function grantAppRole(sql: postgres.Sql, role: string) {
  if (!ROLE.test(role)) throw new Error('APP_DB_ROLE must be a plain lower-case Postgres role name.');
  const r = sql(role);
  await sql`revoke create on schema public from public`;
  await sql`grant usage on schema public to ${r}`;
  await sql`grant select, insert, update, delete on all tables in schema public to ${r}`;
  await sql`grant usage, select on all sequences in schema public to ${r}`;
  await sql`revoke update, delete, truncate on table audit_log from ${r}`;
  // Drizzle's own bookkeeping is no business of the app.
  await sql`revoke all on all tables in schema drizzle from ${r}`.catch(() => undefined);
}

/** Read-only access for the nightly pg_dump: every table and sequence, including Drizzle's record of migrations. */
export async function grantBackupRole(sql: postgres.Sql, role: string) {
  if (!ROLE.test(role)) throw new Error('BACKUP_DB_ROLE must be a plain lower-case Postgres role name.');
  const r = sql(role);
  for (const schema of ['public', 'drizzle']) {
    const s = sql(schema);
    await sql`grant usage on schema ${s} to ${r}`;
    await sql`grant select on all tables in schema ${s} to ${r}`;
    await sql`grant select on all sequences in schema ${s} to ${r}`;
  }
}

export async function runMigrations(url: string, opts: { tls: boolean; appRole?: string; backupRole?: string }) {
  const sql = postgres(url, { max: 1, ssl: opts.tls ? 'verify-full' : false, onnotice: () => undefined });
  try {
    await migrate(drizzle(sql), { migrationsFolder });
    if (opts.appRole) await grantAppRole(sql, opts.appRole);
    if (opts.backupRole) await grantBackupRole(sql, opts.backupRole);
  } finally {
    await sql.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const env = process.env.APP_ENV;
  const server = env === 'staging' || env === 'production';
  const url = process.env.DATABASE_URL;
  if (!env || !['local', 'test', 'staging', 'production'].includes(env) || !url) {
    console.error('Set APP_ENV and DATABASE_URL (the migration role’s connection string).');
    process.exit(1);
  }
  const appRole = process.env.APP_DB_ROLE || undefined;
  if (server && !appRole) {
    console.error('APP_DB_ROLE is required in staging and production, so the API runs without DDL rights.');
    process.exit(1);
  }
  const backupRole = process.env.BACKUP_DB_ROLE || undefined;
  await runMigrations(url, { tls: server, appRole, backupRole });
  console.log(JSON.stringify({ migrated: true, grantedTo: appRole ?? null, readOnly: backupRole ?? null }));
}
