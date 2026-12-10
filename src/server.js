const { openDb } = require('./db');
const { createApp } = require('./app');
const { ensureAdmin } = require('./auth');

const db = openDb();
if (ensureAdmin(db, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME })) {
  console.log(`Created admin account ${process.env.ADMIN_EMAIL}`);
}
const port = Number(process.env.PORT) || 3000;
createApp(db, { sweepMs: 2 * 60e3 }).listen(port, () => console.log(`MBS platform on http://localhost:${port}`));
