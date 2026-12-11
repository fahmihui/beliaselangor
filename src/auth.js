const crypto = require('node:crypto');
const { UserError } = require('./errors');
const { tx } = require('./db');
const members = require('./members');

const SESSION_DAYS = 30;
const COOKIE = 'mbs_sid';

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(pw, stored) {
  const [algo, saltHex, hashHex] = String(stored).split('$');
  if (algo !== 'scrypt') return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
}

// profile: values from members.parseProfile (sign-up form), or null for
// accounts created by scripts/tests, which then have to complete it later.
function createMember(db, { name, email, phone, password, role = 'member' }, profile = null) {
  name = String(name || '').trim();
  email = String(email || '').trim().toLowerCase();
  if (!name) throw new UserError('Sila isi nama.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new UserError('E-mel tidak sah.');
  if (!password || password.length < 8) throw new UserError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
  if (db.prepare('SELECT 1 FROM members WHERE email = ?').get(email)) throw new UserError('E-mel sudah didaftarkan.');
  return tx(db, () => {
    const r = db.prepare('INSERT INTO members (name, email, phone, password_hash, role) VALUES (?,?,?,?,?)')
      .run(name.slice(0, 120), email, String(phone || '').trim().slice(0, 30) || null, hashPassword(password), role);
    const id = Number(r.lastInsertRowid);
    if (profile) members.writeProfile(db, id, profile);
    return id;
  });
}

// First admin for a fresh install, from ADMIN_EMAIL + ADMIN_PASSWORD, so the
// account exists before anyone can sign up with that e-mail. A staff account
// has no member profile. Does nothing once the e-mail is registered.
function ensureAdmin(db, { email, password, name = 'Urus Setia MBS' } = {}) {
  if (!email || !password) return null;
  const found = db.prepare('SELECT id FROM members WHERE email = ?').get(String(email).trim().toLowerCase());
  if (found) return null;
  return createMember(db, { name, email, password, role: 'admin' });
}

// login accepts the e-mail or the username (anything without an @).
function login(db, emailOrUsername, password) {
  const id = String(emailOrUsername || '').trim().toLowerCase();
  if (!id) return null;
  const m = db.prepare(`SELECT * FROM members WHERE ${id.includes('@') ? 'email' : 'username'} = ? COLLATE NOCASE AND deleted_at IS NULL`).get(id);
  if (!m || !verifyPassword(password || '', m.password_hash)) return null;
  return m;
}

function createSession(db, memberId) {
  const id = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (id, member_id, expires_at) VALUES (?,?,?)').run(id, memberId, expires);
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

// Express middleware: attaches req.member (or null).
function sessionMiddleware(db) {
  const find = db.prepare(`SELECT m.id, m.name, m.email, m.username, m.avatar, m.role, m.ic_hash, m.gender, m.district_id, m.consent_at
    FROM sessions s JOIN members m ON m.id = s.member_id
    WHERE s.id = ? AND s.expires_at > ? AND m.deleted_at IS NULL`);
  return (req, res, next) => {
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    req.member = sid ? find.get(sid, new Date().toISOString()) || null : null;
    req.sessionId = req.member ? sid : null;
    next();
  };
}

function setSessionCookie(res, sid, secure) {
  res.setHeader('Set-Cookie',
    `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

module.exports = {
  hashPassword, verifyPassword, createMember, ensureAdmin, login, createSession,
  sessionMiddleware, setSessionCookie, clearSessionCookie, UserError,
};
