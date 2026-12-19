const { poolFromEnv, migrate } = require('./db');
const { createApp } = require('./app');

const port = Number(process.env.PORT) || 3000;
if (!process.env.SSO_SECRET) console.warn('[mesyuarat] SSO_SECRET not set: sign-in with Portal Ahli will fail.');

(async () => {
  const pool = poolFromEnv();
  await migrate(pool, console.log);
  createApp(pool).listen(port, () => console.log(`eMesyuarat on http://localhost:${port}`));
})().catch((e) => {
  console.error('[mesyuarat] startup failed:', e.message);
  process.exit(1);
});
