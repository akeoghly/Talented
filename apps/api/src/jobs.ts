/**
 * Scheduled jobs, run as a Cloud Run job by Cloud Scheduler (see infra/):
 *   APP_ENV=production tsx src/jobs.ts purge-accounts
 * The API server also runs them hourly while it's up, so nothing depends on one trigger.
 */
import { loadConfig } from './config';
import { connect, type Db } from './db';
import { purgeDueAccounts } from './routes/account';
import { sweepExpired } from './maintenance';

export const JOBS: Record<string, (db: Db) => Promise<unknown>> = {
  'purge-accounts': (db) => purgeDueAccounts(db),
  'sweep-expired': (db) => sweepExpired(db),
};

export async function runAll(db: Db) {
  const out: Record<string, unknown> = {};
  for (const [name, job] of Object.entries(JOBS)) out[name] = await job(db);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const name = process.argv[2];
  const config = loadConfig();
  const { db, close } = await connect({ url: config.databaseUrl, dataDir: config.dataDir, tls: config.databaseTls });
  const result = name === 'all' ? await runAll(db) : (name && Object.hasOwn(JOBS, name) ? await JOBS[name]!(db) : undefined);
  if (result === undefined && name !== 'all') {
    console.error(`Unknown job. Use one of: all, ${Object.keys(JOBS).join(', ')}`);
    process.exitCode = 1;
  } else console.log(JSON.stringify({ job: name, result }));
  await close();
}
