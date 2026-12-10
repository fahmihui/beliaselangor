// SQLite storage using Node's built-in node:sqlite (Node 22.13+), so there is
// nothing native to compile on the host. Swap for Postgres/MySQL later if the
// hosting choice needs it; the SQL here is plain.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- Minimal member account. ASSUMPTION: the member-accounts work will extend
-- this table (IC number, district/daerah, affiliate body, etc.). Kept small on
-- purpose so registration and points have something to hang off.
CREATE TABLE IF NOT EXISTS members (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone         TEXT,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS programs (
  id             INTEGER PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE,
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  location       TEXT NOT NULL DEFAULT '',
  starts_at      TEXT NOT NULL,          -- ISO 8601, stored in UTC
  ends_at        TEXT NOT NULL,
  capacity       INTEGER,                -- NULL = unlimited
  points         INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  allow_walk_in  INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','closed','cancelled')),
  checkin_secret TEXT NOT NULL,          -- seeds the rotating QR token
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS registrations (
  id            INTEGER PRIMARY KEY,
  program_id    INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  member_id     INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','cancelled','attended')),
  walk_in       INTEGER NOT NULL DEFAULT 0,
  registered_at TEXT NOT NULL DEFAULT (datetime('now')),
  checked_in_at TEXT,
  UNIQUE (program_id, member_id)
);

-- Append-only points ledger. A member's balance is SUM(delta). Rewards
-- redemption (a later piece of work) writes negative rows here.
-- The UNIQUE on (source_type, source_id) is what stops a double award if the
-- same check-in is submitted twice.
CREATE TABLE IF NOT EXISTS points_ledger (
  id          INTEGER PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  delta       INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  source_type TEXT NOT NULL,             -- 'checkin', 'adjustment', 'redemption', ...
  source_id   TEXT NOT NULL,
  created_by  INTEGER REFERENCES members(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_ledger_member ON points_ledger(member_id);
CREATE INDEX IF NOT EXISTS idx_reg_member ON registrations(member_id);
`;

function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'mbs.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}

// Run fn inside a transaction; rolls back on throw.
function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { openDb, tx };
