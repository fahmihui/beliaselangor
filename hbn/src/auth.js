const crypto = require('node:crypto');
const { UserError } = require('./errors');

const SESSION_HOURS = 12;
const COOKIE = 'hbn_sid';
const norm = (e) => String(e || '').trim().toLowerCase();

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [, salt, hex] = String(stored).split('$');
  return crypto.timingSafeEqual(crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 64), Buffer.from(hex, 'hex'));
}

// The organiser account comes from ADMIN_EMAIL / ADMIN_PASSWORD (set on the host).
function seedAdmin(db, env = process.env) {
  const email = norm(env.ADMIN_EMAIL);
  if (!email || !env.ADMIN_PASSWORD || db.prepare('SELECT 1 FROM admins WHERE email = ?').get(email)) return;
  if (env.ADMIN_PASSWORD.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters.');
  db.prepare('INSERT INTO admins (name, email, password_hash) VALUES (?,?,?)').run(env.ADMIN_NAME || 'Urus Setia HBN', email, hashPassword(env.ADMIN_PASSWORD));
}

// Brute-force brake: 8 failed logins per e-mail per 15 minutes.
const failures = new Map();
const WINDOW = 15 * 60e3;
function login(db, email, password) {
  const key = norm(email).slice(0, 200);
  const f = failures.get(key);
  const recent = f && Date.now() - f.first < WINDOW;
  if (recent && f.count >= 8) throw new UserError('Terlalu banyak cubaan. Sila cuba lagi selepas 15 minit.');
  const row = db.prepare('SELECT id, password_hash FROM admins WHERE email = ?').get(key);
  if (!row || !verifyPassword(password || '', row.password_hash)) {
    if (failures.size > 5000) failures.clear();
    failures.set(key, recent ? { ...f, count: f.count + 1 } : { count: 1, first: Date.now() });
    throw new UserError('E-mel atau kata laluan tidak betul.');
  }
  failures.delete(key);
  const id = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (id, admin_id, expires_at) VALUES (?,?,?)').run(id, row.id, new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString());
  return id;
}

const sidOf = (req) => (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
const adminOf = (db, req) => {
  const sid = sidOf(req);
  return sid ? db.prepare('SELECT a.id, a.name FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id = ? AND s.expires_at > ?').get(sid, new Date().toISOString()) : null;
};
const logout = (db, req) => db.prepare('DELETE FROM sessions WHERE id = ?').run(sidOf(req) || '');
const cookie = (sid, secure) => `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sid ? SESSION_HOURS * 3600 : 0}${secure ? '; Secure' : ''}`;

module.exports = { seedAdmin, login, logout, adminOf, cookie };
