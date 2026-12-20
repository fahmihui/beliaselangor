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
