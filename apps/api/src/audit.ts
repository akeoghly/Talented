import type { Db } from './db';
import { auditLog } from './db/schema';
import { newId } from './ids';

/** Writes one row to the append-only audit log (SECURITY.md F13, §4.11). Never store message text or codes here. */
export async function audit(db: Db, entry: {
  actorType: 'user' | 'admin' | 'system';
  actorId?: string | null;
  action: string;
  subjectType: string;
  subjectId: string;
  detail?: Record<string, unknown>;
}) {
  await db.insert(auditLog).values({ id: newId('aud'), ...entry, actorId: entry.actorId ?? null, detail: entry.detail ?? null });
}
