const crypto = require('node:crypto');
const { UserError } = require('./errors');
const { tx } = require('./db');
const members = require('./members');

const SESSION_DAYS = 30;
const COOKIE = 'mbs_sid';
const MAX_LOGIN_FAILS = 3;
const LOCK_MINUTES = 15;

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
function ensureAdmin(db, { email, password, name = 'Urus Setia MBS', reset = false } = {}) {
  if (!email || !password) return null;
  const found = db.prepare('SELECT id FROM members WHERE email = ?').get(String(email).trim().toLowerCase());
  if (found) {
    // ADMIN_PASSWORD_RESET=1 (set by hand in hPanel, then removed) puts the
    // admin password back to ADMIN_PASSWORD when it has been forgotten.
    if (reset) { setPassword(db, found.id, password); return 'reset'; }
    return null;
  }
  return createMember(db, { name, email, password, role: 'admin' });
}

// New password for a member. Signs out every other session (keepSession stays).
function setPassword(db, memberId, password, { keepSession = null } = {}) {
  if (!password || password.length < 8) throw new UserError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
  if (password.length > 200) throw new UserError('Kata laluan terlalu panjang.');
  tx(db, () => {
    db.prepare('UPDATE members SET password_hash = ? WHERE id = ?').run(hashPassword(password), memberId);
    db.prepare('DELETE FROM sessions WHERE member_id = ? AND id IS NOT ?').run(memberId, keepSession);
    db.prepare('DELETE FROM login_failures WHERE key = ?').run(`m:${memberId}`); // a new password lifts the login lock
  });
}

// Temporary password an admin reads out to a member who forgot theirs:
// 10 characters without look-alikes (0/O, 1/l/I).
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(10), (b) => abc[b % abc.length]).join('');
}

// login accepts the e-mail or the username (anything without an @).
const loginId = (s) => String(s || '').trim().toLowerCase();
const findLogin = (db, id) => (id && db.prepare(`SELECT * FROM members WHERE ${id.includes('@') ? 'email' : 'username'} = ? COLLATE NOCASE AND deleted_at IS NULL`).get(id)) || null;

function login(db, emailOrUsername, password) {
  const m = findLogin(db, loginId(emailOrUsername));
  return m && verifyPassword(password || '', m.password_hash) ? m : null;
}

// login() for the public form: MAX_LOGIN_FAILS wrong passwords in a row lock
// the account for LOCK_MINUTES, even against the right password. Counted per
// account, so its e-mail and username share one count. Names with no account
// are counted and locked the same way, so the answer never shows who is a
// member. The count starts again after a login, a new password, or
// LOCK_MINUTES without a wrong try.
// Returns { member } or { member: null, left } or { member: null, lockedMinutes }.
function attemptLogin(db, emailOrUsername, password, now = Date.now()) {
  const id = loginId(emailOrUsername);
  const m = findLogin(db, id);
  const key = m ? `m:${m.id}` : `x:${crypto.createHash('sha256').update(id).digest('hex')}`;
  const at = (ms) => new Date(ms).toISOString();
  const windowStart = at(now - LOCK_MINUTES * 60e3);
  db.prepare('DELETE FROM login_failures WHERE last_at <= ?').run(windowStart);
  const row = db.prepare('SELECT fails, locked_until FROM login_failures WHERE key = ?').get(key);
  if (row?.locked_until) return { member: null, lockedMinutes: Math.max(1, Math.ceil((Date.parse(row.locked_until) - now) / 60e3)) };
  if (m && verifyPassword(password || '', m.password_hash)) {
    db.prepare('DELETE FROM login_failures WHERE key = ?').run(key);
    return { member: m };
  }
  const fails = (row?.fails || 0) + 1;
  const locked = fails >= MAX_LOGIN_FAILS;
  db.prepare(`INSERT INTO login_failures (key, fails, last_at, locked_until) VALUES (?,?,?,?)
    ON CONFLICT(key) DO UPDATE SET fails = excluded.fails, last_at = excluded.last_at, locked_until = excluded.locked_until`)
    .run(key, fails, at(now), locked ? at(now + LOCK_MINUTES * 60e3) : null);
  return locked ? { member: null, lockedMinutes: LOCK_MINUTES } : { member: null, left: MAX_LOGIN_FAILS - fails };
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
  const find = db.prepare(`SELECT m.id, m.name, m.email, m.username, m.avatar, m.role, m.ic_hash, m.gender, m.district_id, m.consent_at, m.referral_source,
      m.birth_date, m.guardian_consent_at, m.email_pending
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
  hashPassword, verifyPassword, createMember, ensureAdmin, setPassword, tempPassword, login, attemptLogin, createSession,
  sessionMiddleware, setSessionCookie, clearSessionCookie, UserError,
};
