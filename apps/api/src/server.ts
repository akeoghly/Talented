import { buildApp } from './app';
import { loadConfig } from './config';
import { connect } from './db';
import { seedIfEmpty } from './db/seed';

const config = loadConfig();
const { db } = await connect({ url: config.databaseUrl, dataDir: config.dataDir, tls: config.databaseTls });
if (config.seedDemo && (await seedIfEmpty(db))) console.log('Loaded the demo data.');
const app = await buildApp({ db, config, logger: true });
await app.listen({ port: config.port, host: config.host });
