// "Siapa perkenalkan MBS kepada anda?" and Mata Belia for the introducer.
//
// A new member says how they heard of MBS: another member (by username), media
// sosial, laman web, keluarga, sekolah, universiti or lain-lain. When it is a
// member, that introducer earns points in two steps, so a fake sign-up alone
// is worth little and the bigger award needs a real person at a programme:
//   1. Ahli baru lengkapkan profil (IC sah, unik)         +10   (max 10 a month)
//   2. Ahli baru hadir program pertama (daftar masuk QR)  +40
// Rates are proposals: 50 in total, the same as a half-day programme.
//
// Rules against gaming: no self-referral, no pair referring each other, the
// introducer must have joined before the new member, and an existing member
// can name an introducer only within WINDOW_DAYS of creating their account.
// Once an introducer is saved it can't be changed by the member.
const { UserError } = require('./errors');

const RATES = { signup: 10, signupMonthlyCap: 10, firstAttend: 40 };
const WINDOW_DAYS = 30;

const SOURCES = [
  ['ahli', 'Ahli MBS (nama pengguna)'],
  ['media-sosial', 'Media sosial'],
  ['laman-web', 'Laman web'],
  ['keluarga', 'Keluarga'],
  ['sekolah', 'Sekolah'],
  ['universiti', 'Universiti / kolej'],
  ['lain', 'Lain-lain'],
];
// Optional detail asked for these sources (which platform, which school...).
const DETAIL_PROMPT = {
  'media-sosial': 'Platform mana? (contoh: Facebook, Instagram, TikTok)',
  'laman-web': 'Laman web mana? (pilihan)',
  sekolah: 'Nama sekolah (pilihan)',
  universiti: 'Nama universiti / kolej (pilihan)',
  lain: 'Nyatakan',
};

const sourceName = (c) => SOURCES.find(([k]) => k === c)?.[1] || '';
const clip = (v, n = 120) => String(v ?? '').trim().slice(0, n) || null;

// Within the window for naming an introducer? createdAt is SQLite datetime (UTC).
function inWindow(createdAt, nowMs = Date.now()) {
  if (!createdAt) return true;
  const t = Date.parse(String(createdAt).replace(' ', 'T') + (String(createdAt).includes('Z') ? '' : 'Z'));
  return Number.isNaN(t) || nowMs - t <= WINDOW_DAYS * 864e5;
}

// Form fields -> { referral_source, referral_detail, referrer_id }.
// Fields: referral_source, referral_username, referral_detail.
// opts.member: the stored row when editing ({ id, created_at, referrer_id }),
// null at sign-up. Returns {} when the form has no such section (older forms)
// or the introducer is already locked in.
function parseReferral(db, body, { member = null, nowMs = Date.now() } = {}) {
  if (member?.referrer_id) return {};
  const src = String(body.referral_source ?? '');
  if (body.referral_source === undefined) return {};
  if (!src) {
    if (!member) throw new UserError('Sila pilih siapa atau apa yang memperkenalkan MBS kepada anda.');
    return {}; // editing, left blank: nothing to change
  }
  if (!SOURCES.some(([c]) => c === src)) throw new UserError('Pilihan "Siapa perkenalkan MBS" tidak sah.');
  if (src !== 'ahli') {
    const detail = clip(body.referral_detail);
    if (src === 'lain' && !detail) throw new UserError('Sila nyatakan siapa atau apa yang memperkenalkan MBS kepada anda.');
    return { referral_source: src, referral_detail: detail, referrer_id: null };
  }
  if (member && !inWindow(member.created_at, nowMs)) {
    throw new UserError(`Pengenal ahli hanya boleh diisi dalam ${WINDOW_DAYS} hari selepas akaun dibuat. Sila pilih sumber lain.`);
  }
  const u = String(body.referral_username ?? '').trim().replace(/^@/, '').toLowerCase();
  if (!u) throw new UserError('Sila isi nama pengguna ahli yang memperkenalkan MBS kepada anda.');
  const ref = db.prepare(`SELECT id, created_at, referrer_id FROM members WHERE username = ? COLLATE NOCASE AND deleted_at IS NULL`).get(u);
  if (!ref) throw new UserError(`Tiada ahli dengan nama pengguna "${u}". Semak ejaan atau tanya pengenal anda.`);
  if (member) {
    if (ref.id === member.id) throw new UserError('Anda tidak boleh memperkenalkan diri sendiri.');
    if (ref.referrer_id === member.id) throw new UserError('Ahli ini telah menamakan anda sebagai pengenal mereka.');
    if (ref.created_at > member.created_at) throw new UserError('Pengenal mesti ahli yang mendaftar lebih awal daripada anda.');
  }
  return { referral_source: 'ahli', referral_detail: null, referrer_id: ref.id };
}

const award = (db, memberId, delta, reason, type, id) =>
  db.prepare(`INSERT INTO points_ledger (member_id, delta, reason, source_type, source_id)
    VALUES (?,?,?,?,?) ON CONFLICT (source_type, source_id) DO NOTHING`).run(memberId, delta, reason, type, String(id));

const newMember = (db, id) => db.prepare(`SELECT id, name, referrer_id, ic_hash, gender, district_id, consent_at, deleted_at
  FROM members WHERE id = ?`).get(id);

// Step 1: after a profile write. Pays once per new member, when the profile is
// complete (IC verified and unique), up to the monthly cap.
function onProfileSaved(db, memberId) {
  const m = newMember(db, memberId);
  if (!m?.referrer_id || m.deleted_at || !(m.ic_hash && m.gender && m.district_id && m.consent_at)) return;
  const n = db.prepare(`SELECT COUNT(*) AS n FROM points_ledger WHERE member_id = ? AND source_type = 'referral_signup'
    AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`).get(m.referrer_id).n;
  if (n >= RATES.signupMonthlyCap) return;
  award(db, m.referrer_id, RATES.signup, `Perkenal ahli baru: ${m.name}`, 'referral_signup', m.id);
}

// Step 2: after a check-in. Pays once per new member, on their first attendance.
function onAttended(db, memberId) {
  const m = newMember(db, memberId);
  if (!m?.referrer_id || m.deleted_at) return;
  award(db, m.referrer_id, RATES.firstAttend, `Ahli yang anda perkenalkan hadir program: ${m.name}`, 'referral_attend', m.id);
}

// For the member's account page.
function introducedBy(db, memberId) {
  return db.prepare(`SELECT r.username, r.name FROM members m JOIN members r ON r.id = m.referrer_id WHERE m.id = ?`).get(memberId) || null;
}
function myReferrals(db, memberId) {
  return db.prepare(`SELECT COUNT(*) AS joined,
      SUM(EXISTS (SELECT 1 FROM registrations g WHERE g.member_id = m.id AND g.status = 'attended')) AS attended,
      (SELECT COALESCE(SUM(delta),0) FROM points_ledger WHERE member_id = ? AND source_type IN ('referral_signup','referral_attend')) AS points
    FROM members m WHERE m.referrer_id = ? AND m.deleted_at IS NULL`).get(memberId, memberId);
}

// Admin: where members heard of MBS, and the top introducers.
function stats(db) {
  return {
    sources: db.prepare(`SELECT referral_source AS code, COUNT(*) AS n FROM members
      WHERE deleted_at IS NULL AND referral_source IS NOT NULL GROUP BY referral_source ORDER BY n DESC`).all()
      .map((r) => ({ ...r, name: sourceName(r.code) })),
    unanswered: db.prepare(`SELECT COUNT(*) AS n FROM members WHERE deleted_at IS NULL AND role = 'member' AND referral_source IS NULL`).get().n,
    top: db.prepare(`SELECT r.id, r.name, r.username, COUNT(*) AS joined,
        SUM(EXISTS (SELECT 1 FROM registrations g WHERE g.member_id = m.id AND g.status = 'attended')) AS attended
      FROM members m JOIN members r ON r.id = m.referrer_id
      WHERE m.deleted_at IS NULL GROUP BY r.id ORDER BY joined DESC, attended DESC LIMIT 20`).all(),
  };
}

module.exports = { RATES, WINDOW_DAYS, SOURCES, DETAIL_PROMPT, sourceName, inWindow, parseReferral, onProfileSaved, onAttended, introducedBy, myReferrals, stats };
