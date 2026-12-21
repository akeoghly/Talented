import './secretsFile';
import { loadConfig } from './config';
import { connect } from './db';
import { seedIfEmpty } from './db/seed';

const config = loadConfig();
const handle = await connect({ url: config.databaseUrl, dataDir: config.dataDir, tls: config.databaseTls, migrate: config.migrateOnStart });
console.log((await seedIfEmpty(handle.db)) ? 'Loaded the demo data.' : 'The database already has data; nothing loaded.');
await handle.close();
