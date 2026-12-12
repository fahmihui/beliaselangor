const { openDb } = require('./db');
const { createApp } = require('./app');
const { ensureAdmin } = require('./auth');

const db = openDb();
const made = ensureAdmin(db, {
  email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME,
  reset: process.env.ADMIN_PASSWORD_RESET === '1',
});
if (made === 'reset') console.log(`Admin password for ${process.env.ADMIN_EMAIL} reset to ADMIN_PASSWORD. Remove ADMIN_PASSWORD_RESET now.`);
else if (made) console.log(`Created admin account ${process.env.ADMIN_EMAIL}`);
const port = Number(process.env.PORT) || 3000;
createApp(db, { sweepMs: 2 * 60e3 }).listen(port, () => console.log(`MBS platform on http://localhost:${port}`));
