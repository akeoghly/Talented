import { buildSeed } from '@talented/core';
import { count } from 'drizzle-orm';
import type { Db } from './index';
import * as s from './schema';

/** Loads the fictional demo data if the database is empty. */
export async function seedIfEmpty(db: Db, today = new Date().toISOString().slice(0, 10)): Promise<boolean> {
  const [row] = await db.select({ n: count() }).from(s.users);
  if (row && row.n > 0) return false;
  const d = buildSeed(today);
  await db.transaction(async (tx) => {
    await tx.insert(s.orgs).values(d.orgs.map((o) => ({ ...o, divisions: o.divisions ?? null, verifiedAt: o.verification === 'verified' ? new Date(Date.now() - 90 * 86400_000).toISOString() : null })));
    await tx.insert(s.users).values(d.users.map((u) => ({ ...u, birthYear: u.birthYear ?? null, adultConfirmedAt: u.birthYear ? new Date().toISOString() : null, orgId: u.orgId ?? null })));
    await tx.insert(s.talentProfiles).values(d.profiles);
    await tx.insert(s.representations).values(d.representations);
    await tx.insert(s.castings).values(d.castings);
    await tx.insert(s.castingRoles).values(d.roles);
    await tx.insert(s.applications).values(d.applications);
    await tx.insert(s.availability).values(d.availability);
    await tx.insert(s.packages).values(d.packages);
    await tx.insert(s.threads).values(d.threads);
    await tx.insert(s.messages).values(d.messages);
  });
  return true;
}
