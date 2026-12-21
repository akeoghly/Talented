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
import { consoleLog, createMonitor } from './monitoring';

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
  const monitor = createMonitor(config, consoleLog);
  if (name === 'test-alert') {
    // RUNBOOK step 10: proves an alert reaches your phone.
    monitor.alert('Test alert from talented: monitoring works', { kind: 'test' });
    await monitor.flush();
    console.log(JSON.stringify({ job: name, sentry: Boolean(config.sentry) }));
    await close();
    process.exit(0);
  }
  const result = await (async () => name === 'all' ? await runAll(db, media) : (name && Object.hasOwn(JOBS, name) ? await JOBS[name]!(db, media) : undefined))().catch(async (err) => {
    monitor.error(err, `job ${name}`);
    await monitor.flush();
    throw err;
  });
  if (result === undefined && name !== 'all') {
    console.error(`Unknown job. Use one of: all, test-alert, ${Object.keys(JOBS).join(', ')}`);
    process.exitCode = 1;
  } else console.log(JSON.stringify({ job: name, result }));
  await close();
}
