// Self-service password reset ("Lupa kata laluan"), without the Urus Setia.
//
// E-mail:   a link with a one-time token, valid 60 minutes.
// WhatsApp: a 6-digit code, valid 10 minutes, 5 tries, typed on the page the
//           member is sent to after asking (its URL carries a random handle).
//
// Only hashes of the token / code are stored. Every request gets the same
// answer whether or not the account exists, so the form can't be used to
// find out who is a member. Limits: 3 requests per account and 10 per IP
// address an hour. A completed reset signs the account out everywhere and
// cancels its other open resets.
const crypto = require('node:crypto');
const { UserError } = require('./errors');
const auth = require('./auth');
const { normalisePhone } = require('./notify');

const EMAIL_MINUTES = 60;
const CODE_MINUTES = 10;
const MAX_CODE_TRIES = 5;
const PER_MEMBER_HOUR = 3;
const PER_IP_HOUR = 10;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const iso = (ms) => new Date(ms).toISOString();

// Account from what the member typed: e-mail, phone number or username.
function findAccount(db, identifier) {
  const id = String(identifier || '').trim();
  if (!id) return null;
  const live = 'deleted_at IS NULL AND password_hash <> \'!\'';
  if (id.includes('@')) return db.prepare(`SELECT id, name, email, phone FROM members WHERE email = ? COLLATE NOCASE AND ${live}`).get(id.toLowerCase()) || null;
  if (/^[\d\s+()-]+$/.test(id)) {
    const want = normalisePhone(id);
    if (!want) return null;
    const hits = db.prepare(`SELECT id, name, email, phone FROM members WHERE phone IS NOT NULL AND ${live}`).all()
      .filter((m) => normalisePhone(m.phone) === want);
    return hits.length === 1 ? hits[0] : null; // a number shared by two accounts can't say which one
  }
  return db.prepare(`SELECT id, name, email, phone FROM members WHERE username = ? COLLATE NOCASE AND ${live}`).get(id) || null;
}

// Returns null when nothing should be sent (no account, no phone for
// WhatsApp, or over a limit). Otherwise what the caller must deliver.
// handle is returned in every case so the caller can send the member on to
// the code page even when nothing was sent, which keeps the answer the same.
function request(db, { identifier, channel, ip = null, now = Date.now() }) {
  if (channel !== 'email' && channel !== 'whatsapp') throw new UserError('Pilih cara penghantaran.');
  const handle = crypto.randomBytes(18).toString('base64url');
  const hourAgo = iso(now - 3600e3);
  if (ip && db.prepare('SELECT COUNT(*) n FROM password_resets WHERE ip = ? AND created_at > ?').get(ip, hourAgo).n >= PER_IP_HOUR) return { handle, send: null, why: 'ip-limit' };
  const m = findAccount(db, identifier);
  if (!m) return { handle, send: null, why: 'no-account' };
  if (db.prepare('SELECT COUNT(*) n FROM password_resets WHERE member_id = ? AND created_at > ?').get(m.id, hourAgo).n >= PER_MEMBER_HOUR) return { handle, send: null, why: 'member-limit' };
  const phone = channel === 'whatsapp' ? normalisePhone(m.phone) : null;
  if (channel === 'whatsapp' && !phone) return { handle, send: null, why: 'no-phone' };
  const ins = db.prepare(`INSERT INTO password_resets (member_id, channel, handle, secret_hash, ip, created_at, expires_at)
    VALUES (?,?,?,?,?,?,?)`);
  if (channel === 'email') {
    const token = crypto.randomBytes(32).toString('base64url');
    ins.run(m.id, channel, handle, sha(token), ip, iso(now), iso(now + EMAIL_MINUTES * 60e3));
    return { handle, send: { channel, member: m, to: m.email, token }, why: 'sent' };
  }
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  ins.run(m.id, channel, handle, sha(`${handle}:${code}`), ip, iso(now), iso(now + CODE_MINUTES * 60e3));
  return { handle, send: { channel, member: m, to: phone, code }, why: 'sent' };
}

const open = (row, now) => row && !row.used_at && row.expires_at > iso(now);

function findToken(db, token, now = Date.now()) {
  if (!token || typeof token !== 'string') return null;
  const row = db.prepare("SELECT * FROM password_resets WHERE secret_hash = ? AND channel = 'email'").get(sha(token));
  return open(row, now) ? row : null;
}

function findHandle(db, handle, now = Date.now()) {
  if (!handle || typeof handle !== 'string') return null;
  const row = db.prepare("SELECT * FROM password_resets WHERE handle = ? AND channel = 'whatsapp'").get(handle);
  return open(row, now) && row.attempts < MAX_CODE_TRIES ? row : null;
}

function finish(db, row, password) {
  auth.setPassword(db, row.member_id, password); // also signs out every session
  db.prepare('UPDATE password_resets SET used_at = ? WHERE member_id = ? AND used_at IS NULL').run(iso(Date.now()), row.member_id);
  return row.member_id;
}

function checkPasswords(password, confirm) {
  if (password !== confirm) throw new UserError('Kata laluan baru tidak sepadan.');
  if (!password || password.length < 8) throw new UserError('Kata laluan mesti sekurang-kurangnya 8 aksara.');
}

function completeWithToken(db, { token, password, confirm }) {
  const row = findToken(db, token);
  if (!row) throw new UserError('Pautan ini tidak sah atau sudah tamat tempoh. Minta pautan baru.');
  checkPasswords(password, confirm);
  // The link reached this inbox, so the address is confirmed too.
  db.prepare('UPDATE members SET email_pending = NULL WHERE id = ?').run(row.member_id);
  return finish(db, row, password);
}

function completeWithCode(db, { handle, code, password, confirm }) {
  // One message for every failure, so a made-up handle looks like a real one.
  const bad = 'Kod salah atau sudah tamat tempoh. Semak kod dalam WhatsApp anda, atau minta kod baru.';
  checkPasswords(password, confirm);
  const row = findHandle(db, handle);
  if (!row) throw new UserError(bad);
  const given = String(code || '').replace(/\D/g, '');
  if (sha(`${handle}:${given}`) !== row.secret_hash) {
    db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    throw new UserError(bad);
  }
  return finish(db, row, password);
}

module.exports = {
  findAccount, request, findToken, findHandle, completeWithToken, completeWithCode,
  EMAIL_MINUTES, CODE_MINUTES, MAX_CODE_TRIES,
};
