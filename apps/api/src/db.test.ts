import { describe, expect, it } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';
import { connect } from './db';
import { users } from './db/schema';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('queries on a real Postgres server', () => {
  it('plans short queries once and leaves long lists alone', async () => {
    const h = await connect({ url, migrate: false });
    try {
      const one = h.db.select({ n: sql<number>`1` }).from(sql`(select 'a' as id) as users`).where(eq(users.id, 'a'));
      await Promise.all(Array.from({ length: 30 }, () => one.execute()));
      const many = h.db.select({ n: sql<number>`2` }).from(sql`(select 'a' as id) as users`).where(inArray(users.id, Array.from({ length: 40 }, (_, i) => `u${i}`)));
      await Promise.all(Array.from({ length: 30 }, () => many.execute()));
      const names = (await Promise.all(Array.from({ length: 10 }, () => h.sql!`select statement from pg_prepared_statements`))).flat().map((r) => r.statement as string);
      expect(names.some((s) => s.startsWith('select 1 from'))).toBe(true);
      expect(names.some((s) => s.startsWith('select 2 from'))).toBe(false);
    } finally {
      await h.close();
    }
  });
});
