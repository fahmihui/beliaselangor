const { openDb } = require('./db');
const { createApp } = require('./app');

const port = Number(process.env.PORT) || 3000;
createApp(openDb()).listen(port, () => console.log(`Pemilihan MBS on http://localhost:${port}`));
