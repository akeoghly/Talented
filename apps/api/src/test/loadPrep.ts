/** Fills the load test's throwaway database and writes sign-in tokens for it (scripts/load/run.sh). */
import { readFileSync, writeFileSync } from 'node:fs';
import { loadConfig } from '../config';
import { connect } from '../db';
import { signToken } from '../http';

const [seed, out] = process.argv.slice(2) as [string, string];
// Local settings refuse any database that isn't on this machine.
const config = loadConfig({ APP_ENV: 'local', DEV_LOGIN: '0', DATABASE_URL: process.env.DATABASE_URL });
const { sql, close } = await connect({ url: config.databaseUrl });
await sql!.unsafe(readFileSync(seed, 'utf8'));
await sql!`insert into sessions (id, user_id, expires_at) select 'ls_' || substr(id, 4), id, now() + interval '30 days' from users where id like 'lu_%'`;
const tokens = async (role: string, n: number) => {
  const people = await sql!<{ id: string }[]>`select id from users where roles ? ${role} order by id limit ${n}`;
  return Promise.all(people.map(async ({ id }) => ({ id, t: await signToken(config, id, `ls_${id.slice(3)}`, 7200) })));
};
writeFileSync(out, JSON.stringify({ talent: await tokens('talent', 440), agency: await tokens('agency', 30), company: await tokens('company', 30) }));
await close();
