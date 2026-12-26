// Confirming an e-mail address: new sign-ups, and any member changing theirs.
// A one-time link, valid 24 hours, goes to the address being confirmed. The
// account keeps its old address until the link to the new one is used.
//
// members.email_pending: NULL = nothing to confirm (also every account from
// before this existed), 1 = must confirm before joining programs or posting,
// 2 = not confirmed, but the message could not be sent, so nothing is blocked.
// QR check-in is never blocked: the member is already at the venue.
const crypto = require('node:crypto');
const { UserError } = require('./errors');
const { tx } = require('./db');

const HOURS = 24;
const PER_MEMBER_HOUR = 5;

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const iso = (ms) => new Date(ms).toISOString();

const ownerOf = (db, email) => db.prepare('SELECT id FROM members WHERE email = ? COLLATE NOCASE').get(email)?.id;

function checkNewEmail(db, memberId, raw, reserved = null) {
  const email = String(raw || '').trim().toLowerCase();
  if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new UserError('E-mel tidak sah.');
  const owner = ownerOf(db, email);
  if (owner === memberId) throw new UserError('Itu e-mel akaun anda sekarang.');
  if (owner || (reserved && email === reserved.trim().toLowerCase())) throw new UserError('E-mel ini tidak boleh digunakan. Sila guna e-mel lain.');
  return email;
}

// Returns the token to put in the link.
function issue(db, memberId, email, now = Date.now()) {
  const recent = db.prepare('SELECT COUNT(*) AS n FROM email_links WHERE member_id = ? AND created_at > ?').get(memberId, iso(now - 3600e3)).n;
  if (recent >= PER_MEMBER_HOUR) throw new UserError('Terlalu banyak permintaan. Sila cuba lagi selepas satu jam.');
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO email_links (member_id, email, secret_hash, created_at, expires_at) VALUES (?,?,?,?,?)')
    .run(memberId, email, sha(token), iso(now), iso(now + HOURS * 3600e3));
  return token;
}

function find(db, token, now = Date.now()) {
  if (!token || typeof token !== 'string') return null;
  return db.prepare(`SELECT l.*, m.email AS current_email FROM email_links l JOIN members m ON m.id = l.member_id
    WHERE l.secret_hash = ? AND l.used_at IS NULL AND l.expires_at > ? AND m.deleted_at IS NULL`).get(sha(token), iso(now)) || null;
}

// Uses the link. Returns { memberId, email, changed } or null for a dead link.
function confirm(db, token, now = Date.now()) {
  return tx(db, () => {
    const l = find(db, token, now);
    if (!l) return null;
    const owner = ownerOf(db, l.email);
    if (owner && owner !== l.member_id) throw new UserError('E-mel ini sudah digunakan oleh akaun lain.');
    const changed = l.email.toLowerCase() !== l.current_email.toLowerCase();
    db.prepare('UPDATE members SET email = ?, email_pending = NULL WHERE id = ?').run(l.email, l.member_id);
    db.prepare('UPDATE email_links SET used_at = ? WHERE member_id = ? AND used_at IS NULL').run(iso(now), l.member_id);
    // A reset link already sent to the old address must stop working.
    if (changed) db.prepare('UPDATE password_resets SET used_at = ? WHERE member_id = ? AND used_at IS NULL').run(iso(now), l.member_id);
    return { memberId: l.member_id, email: l.email, changed };
  });
}

const setPending = (db, memberId) => db.prepare('UPDATE members SET email_pending = 1 WHERE id = ?').run(memberId);
const sendFailed = (db, memberId) => db.prepare('UPDATE members SET email_pending = 2 WHERE id = ? AND email_pending = 1').run(memberId);

module.exports = { HOURS, checkNewEmail, issue, find, confirm, setPending, sendFailed };
