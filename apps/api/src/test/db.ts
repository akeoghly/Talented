import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { connect, type DbHandle } from '../db';

/**
 * Test database. By default PGlite in memory. With TEST_DATABASE_URL set (CI),
 * each test file gets its own new database on that Postgres server, dropped
 * afterwards, so tests run against the same engine as production.
 */
export async function testDb(): Promise<DbHandle> {
  const admin = process.env.TEST_DATABASE_URL;
  if (!admin) return connect();
  const name = `talented_test_${randomBytes(6).toString('hex')}`;
  const sql = postgres(admin, { max: 1, onnotice: () => undefined });
  await sql.unsafe(`create database ${name}`);
  const url = new URL(admin);
  url.pathname = `/${name}`;
  const handle = await connect({ url: url.toString() });
  return {
    db: handle.db,
    close: async () => {
      await handle.close();
      await sql.unsafe(`drop database if exists ${name} with (force)`);
      await sql.end();
    },
  };
}
