const { openDb } = require('./db');
const { createApp } = require('./app');
const { createDrive } = require('./drive');
const { rerenderAll } = require('./sync');

const port = Number(process.env.PORT) || 3000;
const drive = createDrive();
if (!drive) console.log('[laporan] No Google key: documents are added by upload or Drive link in /admin.');
if (!process.env.SSO_SECRET) console.warn('[laporan] SSO_SECRET not set: sign-in with ahli. will fail.');
const syncMs = (Number(process.env.SYNC_MINUTES) || 15) * 60e3;
const db = openDb();
createApp(db, { drive, syncMs }).listen(port, () => {
  console.log(`Portal Laporan PAT on http://localhost:${port}`);
  rerenderAll(db).catch((e) => console.error('[laporan] re-render failed:', e));
});
