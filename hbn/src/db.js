// SQLite via Node's built-in node:sqlite (Node 22.13+). DB_FILE and UPLOAD_DIR
// must live outside the deploy folder so Hostinger redeploys keep them.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { EDITIONS, BLANK, FIRST_ACTIVE } = require('./seed');
const { seedAdmin } = require('./auth');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- One row per year. Exactly one is active: the front page.
CREATE TABLE IF NOT EXISTS editions (
  year      INTEGER PRIMARY KEY,
  status    TEXT NOT NULL CHECK (status IN ('active','archived')),
  data      TEXT NOT NULL,              -- JSON, shape in seed.js
  edited    INTEGER NOT NULL DEFAULT 0, -- 1 = seed.js no longer overwrites it
  closed_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active ON editions(status) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY,
  year       INTEGER NOT NULL REFERENCES editions(year),
  ms         TEXT NOT NULL,
  en         TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'hbn.db'), env = process.env) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const put = db.prepare(`INSERT INTO editions (year, status, data) VALUES (?, 'archived', ?)
    ON CONFLICT(year) DO UPDATE SET data = excluded.data WHERE edited = 0`);
  for (const [year, data] of Object.entries(EDITIONS)) put.run(Number(year), JSON.stringify({ ...BLANK, ...data }));
  if (!db.prepare("SELECT 1 FROM editions WHERE status = 'active'").get()) {
    db.prepare("INSERT INTO editions (year, status, data, edited) VALUES (?, 'active', ?, 1)").run(FIRST_ACTIVE, JSON.stringify(BLANK));
  }
  seedAdmin(db, env);
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { openDb, tx };
