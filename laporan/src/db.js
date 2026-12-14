// SQLite via Node's built-in node:sqlite (Node 22.13+). DB_FILE must live
// outside the deploy folder so Hostinger redeploys keep it.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- One row per Perhimpunan Agung Tahunan. folder_id = the Google Drive folder
-- the documents of that PAT are read from.
CREATE TABLE IF NOT EXISTS pats (
  id         INTEGER PRIMARY KEY,
  number     INTEGER NOT NULL UNIQUE,      -- kali ke-
  year       INTEGER NOT NULL,             -- year the PAT is held
  report_year INTEGER NOT NULL,            -- year the Penyata reports on
  date       TEXT NOT NULL DEFAULT '',     -- YYYY-MM-DD (Malaysia)
  venue      TEXT NOT NULL DEFAULT '',
  folder_id  TEXT NOT NULL DEFAULT '',
  is_current INTEGER NOT NULL DEFAULT 0,
  synced_at  TEXT,
  sync_error TEXT
);

-- One row per file in a PAT folder.
CREATE TABLE IF NOT EXISTS documents (
  id           INTEGER PRIMARY KEY,
  pat_id       INTEGER NOT NULL REFERENCES pats(id) ON DELETE CASCADE,
  drive_id     TEXT NOT NULL,
  file_name    TEXT NOT NULL,
  section      INTEGER NOT NULL,           -- see sections.js
  title        TEXT NOT NULL,
  sort_key     TEXT NOT NULL,
  mime         TEXT NOT NULL,
  version      TEXT NOT NULL,              -- Drive modifiedTime/md5 of the cached copy
  size         INTEGER,
  pages        INTEGER,
  status       TEXT NOT NULL DEFAULT 'baru' CHECK (status IN ('baru','sedia','ralat','tidak_disokong')),
  error        TEXT,
  restricted   INTEGER NOT NULL DEFAULT 0, -- 1 = peserta PAT sahaja (registered for the PAT program on ahli)
  downloadable INTEGER NOT NULL DEFAULT 1,
  overridden   INTEGER NOT NULL DEFAULT 0, -- admin changed restricted/downloadable: sync keeps them
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pat_id, drive_id)
);

-- Old Para Perwakilan list (unused since 2026-12-14: access now follows PAT program registration).
CREATE TABLE IF NOT EXISTS delegates (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  name  TEXT NOT NULL DEFAULT '',
  wakil TEXT NOT NULL DEFAULT ''
);

-- Sessions opened after a valid ticket from ahli.beliaselangor.com.
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  member_id  INTEGER NOT NULL,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'member',
  expires_at TEXT NOT NULL
);

-- SSO tickets already used (one use each).
CREATE TABLE IF NOT EXISTS used_tickets (
  jti        TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

-- Read counts per document per day (no personal data).
CREATE TABLE IF NOT EXISTS doc_views (
  doc_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  day    TEXT NOT NULL,
  views  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (doc_id, day)
);

-- Dashboard: one row per programme.
CREATE TABLE IF NOT EXISTS programs (
  id             INTEGER PRIMARY KEY,
  year           INTEGER NOT NULL,
  date           TEXT NOT NULL,            -- YYYY-MM-DD (first day)
  name           TEXT NOT NULL,
  organiser      TEXT NOT NULL DEFAULT '',
  organiser_type TEXT NOT NULL DEFAULT 'Negeri', -- Negeri, Daerah, Badan Gabungan, Badan Bersekutu
  district       TEXT NOT NULL DEFAULT '',
  biro           TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL DEFAULT '',
  participants   INTEGER,
  source         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS programs_year ON programs(year);

-- Dashboard: which bodies sent an activity report for a year.
CREATE TABLE IF NOT EXISTS report_returns (
  year      INTEGER NOT NULL,
  body_type TEXT NOT NULL,                 -- Daerah, Badan
  body      TEXT NOT NULL,
  submitted INTEGER NOT NULL,
  PRIMARY KEY (year, body_type, body)
);
`;

function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'laporan.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  // Columns added after the first release.
  const add = (table, col, type) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  };
  add('pats', 'program_slug', "TEXT NOT NULL DEFAULT ''"); // the PAT's program on ahli.beliaselangor.com
  add('sessions', 'progs', "TEXT NOT NULL DEFAULT '[]'"); // ahli program slugs the reader registered for
  add('programs', 'involvement', "TEXT NOT NULL DEFAULT ''"); // MBS role: Anjuran MBS, Anjuran Bersama, Jemputan, Mesyuarat...
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const getSetting = (db, key, dflt = '') => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? dflt;
const setSetting = (db, key, value) => db.prepare(
  'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));

module.exports = { openDb, tx, getSetting, setSetting };
