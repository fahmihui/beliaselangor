// "Siapa perkenalkan MBS kepada anda?" and Mata Belia for the introducer.
//
// A new member says how they heard of MBS: another member (by username), media
// sosial, laman web, keluarga, sekolah, universiti or lain-lain. When it is a
// member, that introducer earns points once the new member completes the
// profile (IC valid and unique), by the new member's age from the IC birth
// date (AGE_BANDS, person's choice 2026-12-21): 15-17 = 5, 18-20 = 4,
// 21-24 = 3, 25-30 = 2, 31 and above = 1. Under 15 earns nothing (my reading).
// No limit on how many new members one introducer is paid for (person's
// choice 2026-12-22, replaces a cap of 10 a month).
//
// Rules against gaming: no self-referral, no pair referring each other, and
// the introducer must have joined before the member. Members who joined
// before this question existed answer it on their profile (person's ask,
// 2026-12-19). Once an introducer is saved it can't be changed by the member.
const { UserError } = require('./errors');
const { ageOn } = require('./pii');

// [lowest age, highest age, points], youngest first.
const AGE_BANDS = [[15, 17, 5], [18, 20, 4], [21, 24, 3], [25, 30, 2], [31, Infinity, 1]];
const pointsForAge = (age) => AGE_BANDS.find(([lo, hi]) => age >= lo && age <= hi)?.[2] ?? 0;
const bandText = () => AGE_BANDS.map(([lo, hi, p]) => `${hi === Infinity ? `${lo} tahun ke atas` : `${lo}-${hi} tahun`}: ${p} mata`).join(', ');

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

// Form fields -> { referral_source, referral_detail, referrer_id }.
// Fields: referral_source, referral_username, referral_detail.
// opts.member: the stored row when editing ({ id, created_at, referrer_id }),
// null at sign-up. Returns {} when the form has no such section (older forms)
// or the introducer is already locked in.
function parseReferral(db, body, { member = null } = {}) {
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

const newMember = (db, id) => db.prepare(`SELECT id, name, referrer_id, birth_date, ic_hash, gender, district_id, consent_at, deleted_at
  FROM members WHERE id = ?`).get(id);

// After a profile write. Pays once per new member, when the profile is
// complete (IC verified and unique).
function onProfileSaved(db, memberId) {
  const m = newMember(db, memberId);
  if (!m?.referrer_id || m.deleted_at || !(m.ic_hash && m.gender && m.district_id && m.consent_at)) return;
  if (!m.birth_date) return;
  const age = ageOn(m.birth_date), pts = pointsForAge(age);
  if (pts > 0) award(db, m.referrer_id, pts, `Perkenal ahli baru (${age} tahun): ${m.name}`, 'referral_signup', m.id);
}

// Pays introducers for new members still unpaid, such as those above the old
// cap of 10 a month. Runs at startup; the ledger's unique source row means
// nobody is paid twice. Returns how many introductions were paid.
function payMissing(db) {
  const paid = () => db.prepare("SELECT COUNT(*) AS n FROM points_ledger WHERE source_type = 'referral_signup'").get().n;
  const before = paid();
  const ids = db.prepare(`SELECT id FROM members WHERE referrer_id IS NOT NULL AND deleted_at IS NULL
    AND CAST(id AS TEXT) NOT IN (SELECT source_id FROM points_ledger WHERE source_type = 'referral_signup') ORDER BY id`).all();
  for (const { id } of ids) onProfileSaved(db, id);
  return paid() - before;
}

// For the member's account page.
function introducedBy(db, memberId) {
  return db.prepare(`SELECT r.username, r.name FROM members m JOIN members r ON r.id = m.referrer_id WHERE m.id = ?`).get(memberId) || null;
}
function myReferrals(db, memberId) {
  return db.prepare(`SELECT COUNT(*) AS joined,
      (SELECT COALESCE(SUM(delta),0) FROM points_ledger WHERE member_id = ? AND source_type = 'referral_signup') AS points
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

module.exports = { AGE_BANDS, pointsForAge, bandText, SOURCES, DETAIL_PROMPT, sourceName, parseReferral, onProfileSaved, payMissing, introducedBy, myReferrals, stats };
