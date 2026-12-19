// npm run migrate: apply schema migrations and exit (also runs at startup).
const { poolFromEnv, migrate } = require('./db');

(async () => {
  const pool = poolFromEnv();
  await migrate(pool, console.log);
  await pool.end();
  console.log('[mesyuarat] schema up to date');
})().catch((e) => { console.error(e.message); process.exit(1); });
