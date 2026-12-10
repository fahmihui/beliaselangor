const { openDb } = require('./db');
const { createApp } = require('./app');

const db = openDb();
const port = Number(process.env.PORT) || 3000;
createApp(db, { sweepMs: 2 * 60e3 }).listen(port, () => console.log(`MBS platform on http://localhost:${port}`));
