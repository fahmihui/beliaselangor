// SQLite storage using Node's built-in node:sqlite (Node 22.13+), so there is
// nothing native to compile on the host. Swap for Postgres/MySQL later if the
// hosting choice needs it; the SQL here is plain.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- Reference tables. Seeded from src/reference.js on every start (upsert by code).
CREATE TABLE IF NOT EXISTS districts (
  id   INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS affiliates (
  id     INTEGER PRIMARY KEY,
  code   TEXT NOT NULL UNIQUE,
  name   TEXT NOT NULL,
  kind   TEXT NOT NULL CHECK (kind IN ('gabungan','bersekutu')),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS interests (
  id     INTEGER PRIMARY KEY,
  code   TEXT NOT NULL UNIQUE,
  name   TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

-- Member account and profile.
-- Personal data (PDPA): the IC number is never stored in clear. ic_enc is
-- AES-256-GCM ciphertext, ic_hash a keyed HMAC used only to block duplicate
-- accounts, ic_last4 is what staff see. See src/pii.js.
-- Profile fields are nullable so accounts made before profiles existed (and
-- test fixtures) still load; the app asks those members to complete them.
CREATE TABLE IF NOT EXISTS members (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone           TEXT,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS member_interests (
  member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  interest_id INTEGER NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
  PRIMARY KEY (member_id, interest_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- Wrong passwords in a row, for the login lock (auth.attemptLogin).
CREATE TABLE IF NOT EXISTS login_failures (
  key          TEXT PRIMARY KEY,       -- 'm:<member id>', or 'x:<sha256>' of a name with no account
  fails        INTEGER NOT NULL,
  last_at      TEXT NOT NULL,
  locked_until TEXT
);

-- Self-service password reset (src/password-reset.js). Only hashes are kept.
CREATE TABLE IF NOT EXISTS password_resets (
  id          INTEGER PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  channel     TEXT NOT NULL CHECK (channel IN ('email','whatsapp')),
  handle      TEXT NOT NULL UNIQUE,   -- random id in the WhatsApp code page URL
  secret_hash TEXT NOT NULL,          -- sha256 of the e-mail token, or of handle:code
  attempts    INTEGER NOT NULL DEFAULT 0,
  ip          TEXT,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_pwreset_secret ON password_resets(secret_hash);
CREATE INDEX IF NOT EXISTS idx_pwreset_member ON password_resets(member_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pwreset_ip ON password_resets(ip, created_at);

-- Links that confirm an e-mail address (src/email-verify.js). Only hashes are kept.
CREATE TABLE IF NOT EXISTS email_links (
  id          INTEGER PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,          -- the address being confirmed
  secret_hash TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_email_links_member ON email_links(member_id, created_at);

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

-- Interests a program serves; used to recommend programs to members.
-- Program poster image, kept in the database so it survives redeploys.
CREATE TABLE IF NOT EXISTS program_posters (
  program_id  INTEGER PRIMARY KEY REFERENCES programs(id) ON DELETE CASCADE,
  mime        TEXT NOT NULL,
  data        BLOB NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS program_interests (
  program_id  INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  interest_id INTEGER NOT NULL REFERENCES interests(id) ON DELETE CASCADE,
  PRIMARY KEY (program_id, interest_id)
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
CREATE INDEX IF NOT EXISTS idx_mi_interest ON member_interests(interest_id);

-- Community forum. A thread's first post carries its body; the thread is
-- public only while that first post is approved.
CREATE TABLE IF NOT EXISTS forum_categories (
  id          INTEGER PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS forum_threads (
  id           INTEGER PRIMARY KEY,
  category_id  INTEGER NOT NULL REFERENCES forum_categories(id),
  member_id    INTEGER NOT NULL REFERENCES members(id),
  title        TEXT NOT NULL,
  locked       INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  last_post_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- status: pending (not yet checked, or check failed), approved (public),
-- flagged (hidden, in the admin queue), removed (admin removed it).
-- mod_*: the latest moderation verdict, from the AI ('claude-...'), simple
-- rules ('rules'), member reports ('reports') or an admin ('admin').
CREATE TABLE IF NOT EXISTS forum_posts (
  id           INTEGER PRIMARY KEY,
  thread_id    INTEGER NOT NULL REFERENCES forum_threads(id) ON DELETE CASCADE,
  member_id    INTEGER NOT NULL REFERENCES members(id),
  body         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','flagged','removed')),
  mod_by       TEXT,
  mod_labels   TEXT NOT NULL DEFAULT '',
  mod_reason   TEXT,
  mod_attempts INTEGER NOT NULL DEFAULT 0,
  moderated_at TEXT,
  reviewed_by  INTEGER REFERENCES members(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forum_reports (
  post_id    INTEGER NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  member_id  INTEGER NOT NULL REFERENCES members(id),
  reason     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (post_id, member_id)
);

-- An initiative grows out of a forum topic (src/rewards.js).
CREATE TABLE IF NOT EXISTS initiatives (
  id              INTEGER PRIMARY KEY,
  thread_id       INTEGER NOT NULL UNIQUE REFERENCES forum_threads(id),
  founder_id      INTEGER NOT NULL REFERENCES members(id),
  title           TEXT NOT NULL,
  objective       TEXT NOT NULL,
  target_group    TEXT NOT NULL DEFAULT '',
  district_id     INTEGER REFERENCES districts(id),
  budget_estimate INTEGER,               -- RM, optional
  help_needed     TEXT NOT NULL DEFAULT '',
  stage           TEXT NOT NULL DEFAULT 'proposed' CHECK (stage IN ('proposed','shortlisted','approved','completed','declined')),
  program_id      INTEGER REFERENCES programs(id),   -- the programme that carried it out
  decided_by      INTEGER REFERENCES members(id),
  note            TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS initiative_members (
  initiative_id INTEGER NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  member_id     INTEGER NOT NULL REFERENCES members(id),
  role          TEXT NOT NULL CHECK (role IN ('founder','team')),
  joined_at     TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (initiative_id, member_id)
);

-- Jawatan held by a member: in a listed badan, an MBS Daerah, or elsewhere.
CREATE TABLE IF NOT EXISTS member_positions (
  id           INTEGER PRIMARY KEY,
  member_id    INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  position     TEXT NOT NULL,                       -- code from POSITIONS
  position_other TEXT,                              -- when position = 'lain'
  affiliate_id INTEGER REFERENCES affiliates(id),
  district_id  INTEGER REFERENCES districts(id),    -- MBS Daerah
  org_other    TEXT                                 -- body not on the list
);
CREATE INDEX IF NOT EXISTS idx_mpos_member ON member_positions(member_id);

-- Mediator MBS Daerah (src/mediators.js): an SU of an MBS Daerah appointed by
-- the superadmin to manage that daerah's programs. One daerah per mediator.
CREATE TABLE IF NOT EXISTS district_mediators (
  member_id    INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  district_id  INTEGER REFERENCES districts(id),          -- NULL = peringkat negeri
  appointed_by INTEGER REFERENCES members(id),
  appointed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Kategori Program "Jemputan": the members invited to a program. Only they
-- (and the program's staff) can see it or register.
CREATE TABLE IF NOT EXISTS program_invites (
  program_id  INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  member_id   INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  invited_by  INTEGER REFERENCES members(id),
  invited_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (program_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_pinv_member ON program_invites(member_id);

-- E-sijil (src/certificates.js). Signers: the Presiden's name and signature,
-- in force for programs starting on or after effective_from (Malaysia date).
CREATE TABLE IF NOT EXISTS certificate_signers (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  mime           TEXT NOT NULL,
  image          BLOB NOT NULL,
  effective_from TEXT NOT NULL,           -- YYYY-MM-DD
  created_by     INTEGER REFERENCES members(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS certificates (
  id              INTEGER PRIMARY KEY,
  registration_id INTEGER NOT NULL UNIQUE REFERENCES registrations(id) ON DELETE CASCADE,
  program_id      INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  member_id       INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  serial          TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,          -- the member's name when issued
  signer_id       INTEGER NOT NULL REFERENCES certificate_signers(id),
  issued_at       TEXT NOT NULL,
  cancelled_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_cert_member ON certificates(member_id);
CREATE INDEX IF NOT EXISTS idx_cert_program ON certificates(program_id);

CREATE INDEX IF NOT EXISTS idx_fp_thread ON forum_posts(thread_id, id);
CREATE INDEX IF NOT EXISTS idx_fp_status ON forum_posts(status);

-- Buletin Bulanan (src/newsletter.js). html/text are frozen when sending starts.
CREATE TABLE IF NOT EXISTS newsletters (
  id          INTEGER PRIMARY KEY,
  month       TEXT NOT NULL UNIQUE,          -- YYYY-MM
  subject     TEXT NOT NULL,
  intro       TEXT NOT NULL DEFAULT '',
  signoff     TEXT NOT NULL DEFAULT '',
  sections    TEXT NOT NULL DEFAULT '{}',    -- JSON: sections on/off + Berita snapshot
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sending','sent')),
  html        TEXT,
  text        TEXT,
  created_by  INTEGER REFERENCES members(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT,
  queued_at   TEXT,
  finished_at TEXT
);
-- One row per e-mail. member_id NULL = a test e-mail to Admin.
CREATE TABLE IF NOT EXISTS newsletter_sends (
  id            INTEGER PRIMARY KEY,
  newsletter_id INTEGER NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
  member_id     INTEGER REFERENCES members(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','retry','sent','failed','skipped')),
  attempts      INTEGER NOT NULL DEFAULT 0,
  error         TEXT,
  sent_at       TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ns_member ON newsletter_sends(newsletter_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ns_status ON newsletter_sends(status);
CREATE INDEX IF NOT EXISTS idx_ns_sent ON newsletter_sends(sent_at);
-- Answers to an issue's poll: one per member, who may change it. choice counts from 1.
CREATE TABLE IF NOT EXISTS newsletter_votes (
  newsletter_id INTEGER NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
  member_id     INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  choice        INTEGER NOT NULL,
  voted_at      TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (newsletter_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_fp_member ON forum_posts(member_id, created_at);
`;

// Columns added after v0.1. Added with ALTER TABLE so databases created by the
// first version upgrade in place. SQLite can't add UNIQUE or FK columns with
// constraints enforced the same way, so uniqueness is an index below.
const ADDED_COLUMNS = {
  members: [
    ['ic_enc', 'TEXT'],            // encrypted IC (src/pii.js)
    ['ic_hash', 'TEXT'],           // HMAC of IC, for duplicate check only
    ['ic_last4', 'TEXT'],
    ['birth_date', 'TEXT'],        // YYYY-MM-DD, derived from IC
    ["gender", "TEXT CHECK (gender IN ('L','P'))"],
    ['race', 'TEXT'],              // kaum: code from RACES, NULL = not answered
    ['district_id', 'INTEGER REFERENCES districts(id)'],
    ['affiliate_id', 'INTEGER REFERENCES affiliates(id)'],  // NULL = individu
    ['affiliate_other', 'TEXT'],   // free text when their body isn't listed
    ['education_level', 'TEXT'],   // code from EDUCATION_LEVELS
    ['institution', 'TEXT'],
    ['field_of_study', 'TEXT'],
    ['consent_version', 'TEXT'],   // privacy notice version agreed to
    ['consent_at', 'TEXT'],
    ['updated_at', 'TEXT'],
    ['deleted_at', 'TEXT'],        // set when the member deletes their account
    ['username', 'TEXT'],          // optional login name, set on the profile page
    ['avatar', 'TEXT'],            // code from src/avatars.js
    ['has_position', 'INTEGER'],   // 1 = holds a jawatan, 0 = none, NULL = not answered
    ['referral_source', 'TEXT'],   // how they heard of MBS: code from referral.SOURCES
    ['referral_detail', 'TEXT'],   // e.g. which platform or school
    ['referrer_id', 'INTEGER REFERENCES members(id)'],  // introducer, when referral_source = 'ahli'
    ['email_pending', 'INTEGER'],       // see src/email-verify.js; NULL = nothing to confirm
    ['guardian_consent_at', 'TEXT'],    // under 18: when the parent/guardian consent was ticked
    ['newsletter_opt_out', 'INTEGER'],  // 1 = berhenti melanggan Buletin Bulanan
  ],
  programs: [
    ['district_id', 'INTEGER REFERENCES districts(id)'],   // NULL = peringkat negeri
    ['created_by', 'INTEGER REFERENCES members(id)'],      // superadmin or mediator who added it
    ['audience', "TEXT NOT NULL DEFAULT 'umum'"],
    ['points_level', 'TEXT'],                              // Kategori Mata from 2027 (src/points-rules.js); NULL = points typed by hand
    ['certificate', 'INTEGER NOT NULL DEFAULT 0'],         // 1 = gives an e-sijil (src/certificates.js)
    ['scope', 'TEXT'],                                     // Peringkat above negeri: antarabangsa | kebangsaan; NULL = negeri or daerah (district_id)
    ['short_code', 'TEXT'],                                // pautan pendek /p/CODE (src/programs.js)          // Kategori Program: umum | berjawatan | jemputan (src/programs.js)
  ],
};

function migrate(db) {
  for (const [table, cols] of Object.entries(ADDED_COLUMNS)) {
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [name, type] of cols) if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_members_ic ON members(ic_hash) WHERE ic_hash IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_members_district ON members(district_id);
    CREATE INDEX IF NOT EXISTS idx_members_affiliate ON members(affiliate_id);
    CREATE INDEX IF NOT EXISTS idx_members_referrer ON members(referrer_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_members_username ON members(username COLLATE NOCASE) WHERE username IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_programs_short ON programs(short_code) WHERE short_code IS NOT NULL;`);
  // Programs made before short links existed get one now.
  const { newShortCode } = require('./shortcode');
  const set = db.prepare('UPDATE programs SET short_code = ? WHERE id = ?');
  for (const { id } of db.prepare('SELECT id FROM programs WHERE short_code IS NULL').all()) set.run(newShortCode(db), id);
}

function seedReference(db) {
  const ref = require('./reference');
  const d = db.prepare('INSERT INTO districts (code, name) VALUES (?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name');
  const a = db.prepare(`INSERT INTO affiliates (code, name, kind) VALUES (?,?,?)
    ON CONFLICT(code) DO UPDATE SET name=excluded.name, kind=excluded.kind`);
  const i = db.prepare('INSERT INTO interests (code, name) VALUES (?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name');
  for (const r of ref.DISTRICTS) d.run(...r);
  for (const r of ref.AFFILIATES) a.run(...r);
  for (const r of ref.INTERESTS) i.run(...r);
  const c = db.prepare(`INSERT INTO forum_categories (code, name, description, sort) VALUES (?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET name=excluded.name, description=excluded.description, sort=excluded.sort`);
  ref.FORUM_CATEGORIES.forEach((r, n) => c.run(r[0], r[1], r[2], n));
}

function openDb(file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'mbs.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  seedReference(db);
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
