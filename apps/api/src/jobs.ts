/**
 * Scheduled jobs, run as a Cloud Run job by Cloud Scheduler (see infra/):
 *   APP_ENV=production tsx src/jobs.ts purge-accounts
 * The API server also runs them hourly while it's up, so nothing depends on one trigger.
 */
import './secretsFile';
import { loadConfig } from './config';
import { connect, type Db } from './db';
import { createMediaStore, type MediaStore } from './media';
import { purgeDueAccounts } from './routes/account';
import { sweepExpired } from './maintenance';

export const JOBS: Record<string, (db: Db, media: MediaStore) => Promise<unknown>> = {
  'purge-accounts': (db, media) => purgeDueAccounts(db, media),
  'sweep-expired': (db) => sweepExpired(db),
};

export async function runAll(db: Db, media: MediaStore) {
  const out: Record<string, unknown> = {};
  for (const [name, job] of Object.entries(JOBS)) out[name] = await job(db, media);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const name = process.argv[2];
  const config = loadConfig();
  const { db, close } = await connect({ url: config.databaseUrl, dataDir: config.dataDir, tls: config.databaseTls, migrate: config.migrateOnStart });
  const media = createMediaStore(config);
  const result = name === 'all' ? await runAll(db, media) : (name && Object.hasOwn(JOBS, name) ? await JOBS[name]!(db, media) : undefined);
  if (result === undefined && name !== 'all') {
    console.error(`Unknown job. Use one of: all, ${Object.keys(JOBS).join(', ')}`);
    process.exitCode = 1;
  } else console.log(JSON.stringify({ job: name, result }));
  await close();
}
