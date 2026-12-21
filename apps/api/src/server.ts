import './secretsFile';
import { buildApp } from './app';
import { loadConfig } from './config';
import { connect } from './db';
import { seedIfEmpty } from './db/seed';
import { runAll } from './jobs';
import { createMediaStore } from './media';

const config = loadConfig();
const { db } = await connect({ url: config.databaseUrl, dataDir: config.dataDir, tls: config.databaseTls, migrate: config.migrateOnStart });
if (config.seedDemo && (await seedIfEmpty(db))) console.log('Loaded the demo data.');
const media = createMediaStore(config);
const app = await buildApp({ db, config, media, logger: true });
await app.listen({ port: config.port, host: config.host });

// Retention jobs also run hourly while the server is up (the scheduled Cloud Run job is the main trigger).
const runJobs = () => runAll(db, media).catch((err) => app.log.error({ err }, 'scheduled jobs failed'));
setInterval(runJobs, 60 * 60 * 1000).unref();
void runJobs();
