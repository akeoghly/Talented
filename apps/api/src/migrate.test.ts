import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { runMigrations } from './migrate';

/**
 * The app's database role gets rows, never DDL, and can't rewrite the audit log
 * (B2, SECURITY.md §4.7 and §4.11). Needs a real Postgres server (CI sets TEST_DATABASE_URL).
 */
describe.skipIf(!process.env.TEST_DATABASE_URL)('migration step', () => {
  it('migrates, then leaves the app role with row access only', async () => {
    const admin = postgres(process.env.TEST_DATABASE_URL!, { max: 1, onnotice: () => undefined });
    const tag = randomBytes(5).toString('hex');
    const name = `talented_mig_${tag}`;
    const role = `talented_app_${tag}`;
    const password = randomBytes(12).toString('hex');
    await admin.unsafe(`create database ${name}`);
    await admin.unsafe(`create role ${role} login password '${password}'`);
    const url = new URL(process.env.TEST_DATABASE_URL!);
    url.pathname = `/${name}`;
    try {
      await runMigrations(url.toString(), { tls: false, appRole: role });
      await runMigrations(url.toString(), { tls: false, appRole: role }); // safe to repeat on every deploy
      const appUrl = new URL(url);
      appUrl.username = role;
      appUrl.password = password;
      const app = postgres(appUrl.toString(), { max: 1, onnotice: () => undefined });
      try {
        await app`insert into audit_log (id, actor_type, action, subject_type, subject_id) values ('aud_t', 'system', 'test', 'x', 'y')`;
        expect((await app`select count(*)::int as n from audit_log`)[0]!.n).toBe(1);
        await expect(app`update audit_log set action = 'changed'`).rejects.toThrow(/permission denied/);
        await expect(app`delete from audit_log`).rejects.toThrow(/permission denied/);
        await expect(app`create table sneaky (id int)`).rejects.toThrow(/permission denied/);
        await expect(app`drop table users`).rejects.toThrow(/must be owner|permission denied/);
        await expect(app`select * from drizzle.__drizzle_migrations`).rejects.toThrow(/permission denied/);
        await app`delete from rate_limits`; // ordinary tables stay writable
      } finally {
        await app.end();
      }
    } finally {
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.unsafe(`drop role if exists ${role}`);
      await admin.end();
    }
  });
});
