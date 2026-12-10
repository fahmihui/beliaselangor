const crypto = require('node:crypto');
const { UserError } = require('./errors');

const SESSION_HOURS = 12;
const COOKIE = 'pmbs_sid';

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}

function verifyPassword(pw, stored) {
  const [algo, saltHex, hashHex] = String(stored).split('$');
  if (algo !== 'scrypt') return false;
  const hash = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
}

function checkPassword(pw) {
  if (!pw || String(pw).length < 8) throw new UserError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
}

const normEmail = (e) => String(e || '').trim().toLowerCase();
function checkEmail(e) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new UserError('E-mel tidak sah.');
}

function createAdmin(db, { name, email, password }) {
  name = String(name || '').trim(); email = normEmail(email);
  if (!name) throw new UserError('Sila isi nama.');
  checkEmail(email); checkPassword(password);
  if (db.prepare('SELECT 1 FROM admins WHERE email = ?').get(email)) throw new UserError('E-mel sudah didaftarkan.');
  return Number(db.prepare('INSERT INTO admins (name, email, password_hash) VALUES (?,?,?)')
    .run(name.slice(0, 120), email, hashPassword(password)).lastInsertRowid);
}

// First JK account comes from ADMIN_EMAIL / ADMIN_PASSWORD (set on the host).
function seedAdmin(db, env = process.env) {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return;
  if (db.prepare('SELECT 1 FROM admins WHERE email = ?').get(normEmail(env.ADMIN_EMAIL))) return;
  createAdmin(db, { name: env.ADMIN_NAME || 'Urus Setia Pemilihan', email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
}

// Simple brute-force brake: 8 failed logins per e-mail per 15 minutes.
const failures = new Map();
function tooManyFailures(key) {
  const f = failures.get(key);
  return !!f && f.count >= 8 && Date.now() - f.first < 15 * 60e3;
}
function noteFailure(key) {
  const f = failures.get(key);
  if (!f || Date.now() - f.first >= 15 * 60e3) failures.set(key, { count: 1, first: Date.now() });
  else f.count++;
}

function login(db, kind, email, password) {
  email = normEmail(email);
  const key = `${kind}:${email}`;
  if (tooManyFailures(key)) throw new UserError('Terlalu banyak cubaan. Sila cuba lagi selepas 15 minit.');
  const row = kind === 'admin'
    ? db.prepare('SELECT id, password_hash FROM admins WHERE email = ? AND active = 1').get(email)
    // A candidate may have an older withdrawn/rejected nomination: use the latest.
    : db.prepare('SELECT id, password_hash FROM nominations WHERE email = ? ORDER BY id DESC LIMIT 1').get(email);
  if (!row || !verifyPassword(password || '', row.password_hash)) { noteFailure(key); return null; }
  failures.delete(key);
  return row.id;
}

function createSession(db, kind, userId) {
  const id = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (id, kind, user_id, expires_at) VALUES (?,?,?,?)')
    .run(id, kind, userId, new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString());
  return id;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// Attaches req.admin or req.candidate (or neither).
function sessionMiddleware(db) {
  const find = db.prepare('SELECT kind, user_id FROM sessions WHERE id = ? AND expires_at > ?');
  const admin = db.prepare('SELECT id, name, email FROM admins WHERE id = ? AND active = 1');
  const cand = db.prepare('SELECT id, name, email, ref_no, status FROM nominations WHERE id = ?');
  return (req, res, next) => {
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    const s = sid ? find.get(sid, new Date().toISOString()) : null;
    req.admin = s?.kind === 'admin' ? admin.get(s.user_id) || null : null;
    req.candidate = s?.kind === 'candidate' ? cand.get(s.user_id) || null : null;
    req.sessionId = s ? sid : null;
    next();
  };
}

function setSessionCookie(res, sid, secure) {
  res.setHeader('Set-Cookie', `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_HOURS * 3600}${secure ? '; Secure' : ''}`);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

module.exports = {
  hashPassword, verifyPassword, checkPassword, checkEmail, normEmail, createAdmin, seedAdmin, login,
  createSession, sessionMiddleware, setSessionCookie, clearSessionCookie,
};
