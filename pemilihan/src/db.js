// SQLite via Node's built-in node:sqlite (Node 22.13+): nothing native to build
// on Hostinger. DB_FILE must live outside the deploy folder so redeploys keep it.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- Key/value settings edited in /admin/tetapan (dates stored as UTC ISO).
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- Jawatankuasa Pemilihan (election committee) accounts.
CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per nomination (Borang Pencalonan). The candidate logs in to Ruang
-- Calon with the e-mail and password set here.
-- PDPA: IC numbers are stored encrypted (ic_enc), a keyed hash finds
-- duplicates, staff see the last 4 digits only. See src/pii.js.
CREATE TABLE IF NOT EXISTS nominations (
  id              INTEGER PRIMARY KEY,
  ref_no          TEXT UNIQUE,
  position        TEXT NOT NULL,
  org             TEXT NOT NULL,
  org_role        TEXT NOT NULL,           -- jawatan dalam pertubuhan
  name            TEXT NOT NULL,
  gender          TEXT NOT NULL CHECK (gender IN ('L','P')),
  ic_enc          TEXT NOT NULL,
  ic_hash         TEXT NOT NULL,
  ic_last4        TEXT NOT NULL,
  birth_date      TEXT NOT NULL,
  occupation      TEXT NOT NULL DEFAULT '',
  employer        TEXT NOT NULL DEFAULT '',
  address         TEXT NOT NULL,
  phone           TEXT NOT NULL,
  email           TEXT NOT NULL COLLATE NOCASE,
  password_hash   TEXT NOT NULL,
  insolvency_ok   INTEGER NOT NULL,        -- declared not bankrupt
  not_mbs_officer INTEGER NOT NULL DEFAULT 0, -- Juru Audit only
  pencadang_name  TEXT NOT NULL,
  pencadang_ic_hash TEXT NOT NULL,
  pencadang_ic_last4 TEXT NOT NULL,
  pencadang_org   TEXT NOT NULL,
  penyokong_name  TEXT NOT NULL,
  penyokong_ic_hash TEXT NOT NULL,
  penyokong_ic_last4 TEXT NOT NULL,
  penyokong_org   TEXT NOT NULL,
  consent_public_at TEXT NOT NULL,
  declared_at     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted','accepted','rejected','withdrawn','disqualified')),
  decided_at      TEXT,
  decision_reason TEXT,
  appeal_text     TEXT,
  appeal_at       TEXT,
  appeal_outcome  TEXT,                    -- 'reinstated' | 'upheld'
  withdrawn_at    TEXT,
  withdraw_reason TEXT,
  ballot_no       INTEGER,
  display_approved_by INTEGER REFERENCES admins(id),
  display_approved_at TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS nominations_ic ON nominations(ic_hash);

-- Ulasan Jawatankuasa: each JK member's acceptance. A nomination is accepted
-- once approvals_required distinct JK members accept it.
CREATE TABLE IF NOT EXISTS approvals (
  nomination_id INTEGER NOT NULL REFERENCES nominations(id) ON DELETE CASCADE,
  admin_id      INTEGER NOT NULL REFERENCES admins(id),
  note          TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (nomination_id, admin_id)
);

-- Uploaded files. Stored outside public/, served only through access checks.
CREATE TABLE IF NOT EXISTS documents (
  id            INTEGER PRIMARY KEY,
  nomination_id INTEGER REFERENCES nominations(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,             -- gambar, ic_calon, ..., manifesto_pdf, public
  title         TEXT NOT NULL DEFAULT '',
  file          TEXT NOT NULL,             -- random name inside UPLOAD_DIR
  mime          TEXT NOT NULL,
  size          INTEGER NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Manifesto: draft the candidate edits, plus the copy the JK last approved
-- (published_json), which stays public while a new edit waits for review.
CREATE TABLE IF NOT EXISTS manifestos (
  nomination_id  INTEGER PRIMARY KEY REFERENCES nominations(id) ON DELETE CASCADE,
  draft_json     TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved','changes')),
  review_note    TEXT,
  submitted_at   TEXT,
  reviewed_by    INTEGER REFERENCES admins(id),
  reviewed_at    TEXT,
  published_json TEXT,
  published_at   TEXT,
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS complaints (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  contact       TEXT NOT NULL,
  nomination_id INTEGER REFERENCES nominations(id) ON DELETE SET NULL,
  details       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  outcome       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('admin','candidate')),
  user_id    INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY,
  admin_id   INTEGER REFERENCES admins(id),
  action     TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'pemilihan.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

module.exports = { openDb, tx };
