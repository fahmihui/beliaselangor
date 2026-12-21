// MySQL (Hostinger) connection and schema migrations.
// On Hostinger the app connects to 127.0.0.1:3306 (not "localhost", which can
// resolve to ::1). Credentials come only from environment variables.
const mysql = require('mysql2/promise');

function poolFromEnv(env = process.env) {
  if (!env.DB_NAME || !env.DB_USER) throw new Error('DB_NAME and DB_USER must be set');
  return mysql.createPool({
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT) || 3306,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD || '',
    connectionLimit: Number(env.DB_POOL) || 5,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: false,
  });
}

// Each migration runs once, in order; schema_migrations records what ran.
// Phase 2 (meetings, documents, attendance, minutes, actions) adds new
// entries at the end; never edit one that has shipped.
const MIGRATIONS = [
  [1, 'users, sessions, tickets, audit', [
    `CREATE TABLE users (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(190) NOT NULL,
      ahli_id INT UNSIGNED NULL,
      name VARCHAR(120) NOT NULL DEFAULT '',
      role ENUM('urusetia','pengesah','pemantau','ahli') NOT NULL DEFAULT 'ahli',
      jawatan VARCHAR(80) NOT NULL DEFAULT '',
      ahli_admin TINYINT(1) NOT NULL DEFAULT 0,
      active TINYINT(1) NOT NULL DEFAULT 1,
      last_login_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_users_email (email),
      UNIQUE KEY uq_users_ahli (ahli_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE sessions (
      id CHAR(43) NOT NULL PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ix_sessions_user (user_id),
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE used_tickets (
      jti VARCHAR(64) NOT NULL PRIMARY KEY,
      expires_at INT UNSIGNED NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
    `CREATE TABLE audit_log (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NULL,
      action VARCHAR(60) NOT NULL,
      target VARCHAR(120) NOT NULL DEFAULT '',
      detail TEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ix_audit_time (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ]],
  [2, 'meetings, invitees, documents, attendance, minutes, actions', [
    `CREATE TABLE meetings (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ref VARCHAR(40) NOT NULL,
      title VARCHAR(200) NOT NULL,
      starts_at DATETIME NOT NULL,
      ends_at DATETIME NULL,
      venue VARCHAR(160) NOT NULL DEFAULT '',
      mode ENUM('fizikal','dalam_talian','hibrid') NOT NULL DEFAULT 'fizikal',
      meet_url VARCHAR(300) NOT NULL DEFAULT '',
      agenda TEXT NULL,
      quorum INT UNSIGNED NULL,
      qr_secret CHAR(43) NOT NULL,
      archived_at DATETIME NULL,
      created_by INT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ix_meetings_start (starts_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE meeting_invitees (
      meeting_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      category ENUM('ahli','turut_hadir') NOT NULL DEFAULT 'ahli',
      jawatan VARCHAR(80) NOT NULL DEFAULT '',
      sort_order INT NOT NULL DEFAULT 0,
      PRIMARY KEY (meeting_id, user_id),
      KEY ix_inv_user (user_id),
      CONSTRAINT fk_inv_meeting FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE,
      CONSTRAINT fk_inv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE meeting_documents (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT UNSIGNED NOT NULL,
      title VARCHAR(160) NOT NULL,
      note VARCHAR(120) NOT NULL DEFAULT '',
      url VARCHAR(500) NOT NULL,
      sort_order INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_doc_meeting FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE attendance (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NULL,
      name VARCHAR(120) NOT NULL,
      jawatan VARCHAR(80) NOT NULL DEFAULT '',
      category ENUM('ahli','turut_hadir') NOT NULL DEFAULT 'ahli',
      method ENUM('qr','manual') NOT NULL,
      checked_in_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      recorded_by INT UNSIGNED NULL,
      UNIQUE KEY uq_att_user (meeting_id, user_id),
      CONSTRAINT fk_att_meeting FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE minutes (
      meeting_id INT UNSIGNED NOT NULL PRIMARY KEY,
      status ENUM('draf','semakan','disahkan') NOT NULL DEFAULT 'draf',
      items MEDIUMTEXT NOT NULL,
      prepared_by INT UNSIGNED NULL,
      submitted_at DATETIME NULL,
      approved_by INT UNSIGNED NULL,
      approved_at DATETIME NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_min_meeting FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE minutes_history (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NULL,
      action VARCHAR(40) NOT NULL,
      items MEDIUMTEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY ix_minh_meeting (meeting_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE actions (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT UNSIGNED NOT NULL,
      minit_ref VARCHAR(20) NOT NULL DEFAULT '',
      task VARCHAR(500) NOT NULL,
      owner VARCHAR(120) NOT NULL DEFAULT '',
      owner_user_id INT UNSIGNED NULL,
      due_date DATE NULL,
      status ENUM('belum','dalam_tindakan','selesai') NOT NULL DEFAULT 'belum',
      progress VARCHAR(500) NOT NULL DEFAULT '',
      updated_by INT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY ix_act_owner (owner_user_id),
      CONSTRAINT fk_act_meeting FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ]],
  // Existing minutes uploaded as PDF/Word. A row with meeting_id NULL is an
  // upload waiting for Urus Setia to confirm the meeting details.
  [3, 'uploaded minutes files', [
    "ALTER TABLE minutes ADD COLUMN source ENUM('editor','muat_naik') NOT NULL DEFAULT 'editor'",
    `CREATE TABLE minutes_files (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      meeting_id INT UNSIGNED NULL,
      target_meeting_id INT UNSIGNED NULL,
      filename VARCHAR(200) NOT NULL,
      mime VARCHAR(100) NOT NULL,
      size INT UNSIGNED NOT NULL,
      data LONGBLOB NOT NULL,
      parsed MEDIUMTEXT NULL,
      uploaded_by INT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_mf_meeting (meeting_id),
      CONSTRAINT fk_mf_meeting FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ]],
  [4, 'minutes file Google Drive link', [
    "ALTER TABLE minutes_files ADD COLUMN source_url VARCHAR(500) NULL AFTER size",
  ]],
];

async function migrate(pool, log = () => {}) {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INT UNSIGNED NOT NULL PRIMARY KEY, name VARCHAR(120) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB`);
  const [rows] = await pool.query('SELECT version FROM schema_migrations');
  const done = new Set(rows.map((r) => r.version));
  for (const [version, name, statements] of MIGRATIONS) {
    if (done.has(version)) continue;
    // MySQL DDL commits implicitly, so a failed migration is reported and
    // stops startup rather than being half-recorded.
    for (const sql of statements) await pool.query(sql);
    await pool.query('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [version, name]);
    log(`[mesyuarat] migration ${version} applied: ${name}`);
  }
}

module.exports = { poolFromEnv, migrate, MIGRATIONS };
