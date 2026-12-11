const { openDb } = require('./db');
const { createApp } = require('./app');
const { createDrive } = require('./drive');

const port = Number(process.env.PORT) || 3000;
const drive = createDrive();
if (!drive) console.warn('[laporan] Google Drive not configured: set GOOGLE_SERVICE_ACCOUNT or GOOGLE_API_KEY.');
if (!process.env.SSO_SECRET) console.warn('[laporan] SSO_SECRET not set: sign-in with ahli. will fail.');
const syncMs = (Number(process.env.SYNC_MINUTES) || 15) * 60e3;
createApp(openDb(), { drive, syncMs }).listen(port, () => console.log(`Portal Laporan PAT on http://localhost:${port}`));
