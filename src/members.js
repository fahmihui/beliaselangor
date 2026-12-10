// Member profile: IC, jantina, daerah, badan gabungan, pendidikan, minat.
// Also the PDPA rights a member can use themselves: see, correct, download and
// delete their data.
const pii = require('./pii');
const { tx } = require('./db');
const { UserError } = require('./errors');
const { EDUCATION_LEVELS, GENDERS } = require('./reference');

// Bump when the privacy notice text in app.js changes; members who agreed to
// an older version can be asked again.
const CONSENT_VERSION = '2026-12-v1';

const asArray = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const clip = (v, n = 120) => String(v ?? '').trim().slice(0, n) || null;

function referenceData(db) {
  return {
    districts: db.prepare('SELECT * FROM districts ORDER BY name').all(),
    affiliates: db.prepare('SELECT * FROM affiliates WHERE active=1 ORDER BY kind DESC, id').all(), // report order
    interests: db.prepare('SELECT * FROM interests WHERE active=1 ORDER BY name').all(),
    educationLevels: EDUCATION_LEVELS,
    genders: GENDERS,
  };
}

// Turn submitted form fields into validated profile values.
// opts.memberId: the member being edited (for the duplicate IC check).
// opts.hasIc: the member already has an IC on file, so it is not asked again.
// opts.requireConsent: sign-up must tick the privacy notice.
function parseProfile(db, body, { memberId = null, hasIc = false, requireConsent = false } = {}) {
  const out = {};
  if (!hasIc) {
    const ic = pii.normalizeIc(body.ic);
    if (!ic) throw new UserError('No. IC mesti 12 digit, contoh 010203-10-1234.');
    const birth = pii.icBirthDate(ic);
    if (!birth) throw new UserError('No. IC tidak sah (tarikh lahir tidak wujud).');
    const hash = pii.hashIc(ic);
    const dup = db.prepare('SELECT id FROM members WHERE ic_hash = ?').get(hash);
    if (dup && dup.id !== memberId) throw new UserError('No. IC ini sudah didaftarkan. Sila log masuk atau hubungi urus setia MBS.');
    Object.assign(out, { ic_enc: pii.encryptIc(ic), ic_hash: hash, ic_last4: ic.slice(-4), birth_date: birth });
  }

  if (!GENDERS.some(([c]) => c === body.gender)) throw new UserError('Sila pilih jantina.');
  out.gender = body.gender;

  const district = db.prepare('SELECT id FROM districts WHERE code = ?').get(String(body.district || ''));
  if (!district) throw new UserError('Sila pilih daerah.');
  out.district_id = district.id;

  out.affiliate_id = null;
  out.affiliate_other = null;
  if (body.affiliate === 'lain') {
    out.affiliate_other = clip(body.affiliate_other);
    if (!out.affiliate_other) throw new UserError('Sila nyatakan nama badan anda.');
  } else if (body.affiliate) {
    const a = db.prepare('SELECT id FROM affiliates WHERE code = ? AND active = 1').get(String(body.affiliate));
    if (!a) throw new UserError('Badan gabungan tidak sah.');
    out.affiliate_id = a.id;
  }

  out.education_level = body.education_level || null;
  if (out.education_level && !EDUCATION_LEVELS.some(([c]) => c === out.education_level)) throw new UserError('Tahap pendidikan tidak sah.');
  out.institution = clip(body.institution);
  out.field_of_study = clip(body.field_of_study);

  const codes = [...new Set(asArray(body.interests).map(String))];
  const find = db.prepare('SELECT id FROM interests WHERE code = ? AND active = 1');
  out.interest_ids = codes.map((c) => find.get(c)?.id).filter(Boolean);

  if (requireConsent) {
    if (!body.consent) throw new UserError('Sila baca dan bersetuju dengan Notis Privasi untuk mendaftar.');
    out.consent_version = CONSENT_VERSION;
    out.consent_at = new Date().toISOString();
  }
  return out;
}

const PROFILE_COLUMNS = ['ic_enc', 'ic_hash', 'ic_last4', 'birth_date', 'gender', 'district_id', 'affiliate_id',
  'affiliate_other', 'education_level', 'institution', 'field_of_study', 'consent_version', 'consent_at'];

// Write parsed profile values. Call inside a transaction if pairing with other writes.
function writeProfile(db, memberId, p) {
  const cols = PROFILE_COLUMNS.filter((c) => c in p);
  if (cols.length) {
    db.prepare(`UPDATE members SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .run(...cols.map((c) => p[c]), memberId);
  }
  if (p.interest_ids) {
    db.prepare('DELETE FROM member_interests WHERE member_id = ?').run(memberId);
    const ins = db.prepare('INSERT INTO member_interests (member_id, interest_id) VALUES (?,?)');
    for (const id of p.interest_ids) ins.run(memberId, id);
  }
}

function updateProfile(db, memberId, body) {
  const m = db.prepare('SELECT ic_hash, consent_at FROM members WHERE id = ?').get(memberId);
  const name = String(body.name || '').trim();
  if (!name) throw new UserError('Sila isi nama.');
  const p = parseProfile(db, body, { memberId, hasIc: !!m.ic_hash, requireConsent: !m.consent_at });
  tx(db, () => {
    db.prepare('UPDATE members SET name = ?, phone = ? WHERE id = ?').run(name.slice(0, 120), clip(body.phone, 30), memberId);
    writeProfile(db, memberId, p);
  });
}

function getProfile(db, memberId) {
  const m = db.prepare(`SELECT m.*, d.code AS district_code, d.name AS district_name,
      a.code AS affiliate_code, a.name AS affiliate_name, a.kind AS affiliate_kind
    FROM members m LEFT JOIN districts d ON d.id = m.district_id LEFT JOIN affiliates a ON a.id = m.affiliate_id
    WHERE m.id = ?`).get(memberId);
  if (!m) return null;
  m.interests = db.prepare(`SELECT i.code, i.name FROM member_interests mi JOIN interests i ON i.id = mi.interest_id
    WHERE mi.member_id = ? ORDER BY i.name`).all(memberId);
  return m;
}

const isProfileComplete = (m) => !!(m && m.ic_hash && m.gender && m.district_id && m.consent_at);

// PDPA right of access: everything we hold about the member, IC included
// (it is their own data, shown only to them).
function exportData(db, memberId) {
  const m = getProfile(db, memberId);
  return {
    dijana_pada: new Date().toISOString(),
    akaun: {
      nama: m.name, emel: m.email, telefon: m.phone, dicipta: m.created_at,
      no_ic: m.ic_enc ? pii.decryptIc(m.ic_enc) : null, tarikh_lahir: m.birth_date, jantina: m.gender,
      daerah: m.district_name, badan_gabungan: m.affiliate_name || m.affiliate_other,
      pendidikan: { tahap: m.education_level, institusi: m.institution, bidang: m.field_of_study },
      minat: m.interests.map((i) => i.name),
      persetujuan_privasi: { versi: m.consent_version, pada: m.consent_at },
    },
    pendaftaran_program: db.prepare(`SELECT p.title AS program, r.status, r.registered_at, r.checked_in_at
      FROM registrations r JOIN programs p ON p.id = r.program_id WHERE r.member_id = ?`).all(memberId),
    mata: db.prepare('SELECT delta, reason, created_at FROM points_ledger WHERE member_id = ? ORDER BY id').all(memberId),
    forum: db.prepare(`SELECT t.title AS topik, p.body AS mesej, p.status, p.created_at FROM forum_posts p
      JOIN forum_threads t ON t.id = p.thread_id WHERE p.member_id = ? ORDER BY p.id`).all(memberId),
  };
}

// PDPA right to withdraw: erase personal data but keep anonymous rows so
// program attendance numbers and the points ledger still add up.
function deleteAccount(db, memberId) {
  tx(db, () => {
    db.prepare(`UPDATE members SET name = 'Ahli dipadam', email = ?, phone = NULL, password_hash = '!',
      ic_enc = NULL, ic_hash = NULL, ic_last4 = NULL, birth_date = NULL, gender = NULL,
      affiliate_other = NULL, institution = NULL, field_of_study = NULL, education_level = NULL,
      deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
      .run(`dipadam-${memberId}@invalid`, memberId);
    db.prepare('DELETE FROM member_interests WHERE member_id = ?').run(memberId);
    db.prepare('DELETE FROM sessions WHERE member_id = ?').run(memberId);
    // Forum posts are their own words: take them down with the account.
    db.prepare(`UPDATE forum_posts SET status = 'removed', mod_by = 'deleted', body = '' WHERE member_id = ?`).run(memberId);
  });
}

// Admin directory with filters. Never returns the IC beyond the last 4 digits.
function listMembers(db, f = {}) {
  const where = ['m.deleted_at IS NULL'], args = [];
  if (f.district) { where.push('d.code = ?'); args.push(f.district); }
  if (f.affiliate === 'individu') where.push('m.affiliate_id IS NULL');
  else if (f.affiliate) { where.push('a.code = ?'); args.push(f.affiliate); }
  if (f.gender) { where.push('m.gender = ?'); args.push(f.gender); }
  if (f.interest) {
    where.push('EXISTS (SELECT 1 FROM member_interests mi JOIN interests i ON i.id = mi.interest_id WHERE mi.member_id = m.id AND i.code = ?)');
    args.push(f.interest);
  }
  if (f.q) { where.push('(m.name LIKE ? OR m.email LIKE ?)'); args.push(`%${f.q}%`, `%${f.q}%`); }
  return db.prepare(`SELECT m.id, m.name, m.email, m.phone, m.role, m.gender, m.birth_date, m.ic_last4, m.created_at,
      m.education_level, m.institution, m.field_of_study, m.affiliate_other,
      d.name AS district_name, a.name AS affiliate_name, a.kind AS affiliate_kind,
      (SELECT group_concat(i.name, ', ') FROM member_interests mi JOIN interests i ON i.id = mi.interest_id WHERE mi.member_id = m.id) AS interests
    FROM members m LEFT JOIN districts d ON d.id = m.district_id LEFT JOIN affiliates a ON a.id = m.affiliate_id
    WHERE ${where.join(' AND ')} ORDER BY m.name LIMIT 2000`).all(...args);
}

// ---------- Matching members and programs ----------

function programInterests(db, programId) {
  return db.prepare(`SELECT i.code, i.name FROM program_interests pi JOIN interests i ON i.id = pi.interest_id
    WHERE pi.program_id = ? ORDER BY i.name`).all(programId);
}

function setProgramInterests(db, programId, codes) {
  const find = db.prepare('SELECT id FROM interests WHERE code = ?');
  db.prepare('DELETE FROM program_interests WHERE program_id = ?').run(programId);
  const ins = db.prepare('INSERT OR IGNORE INTO program_interests (program_id, interest_id) VALUES (?,?)');
  for (const c of asArray(codes)) { const i = find.get(String(c)); if (i) ins.run(programId, i.id); }
}

// Members whose interests overlap the program's (and, for a district program,
// who live in that district). This is the audience an organiser could invite.
function matchingMemberCount(db, programId) {
  return db.prepare(`SELECT COUNT(DISTINCT m.id) AS n FROM members m
    JOIN member_interests mi ON mi.member_id = m.id
    JOIN program_interests pi ON pi.interest_id = mi.interest_id AND pi.program_id = ?
    JOIN programs p ON p.id = pi.program_id
    WHERE m.deleted_at IS NULL AND (p.district_id IS NULL OR p.district_id = m.district_id)`).get(programId).n;
}

// Upcoming programs ranked for a member: shared interests first, then a
// program in their own district. Programs with neither are left out.
function recommendedPrograms(db, memberId, { limit = 6, nowIso = new Date().toISOString() } = {}) {
  return db.prepare(`SELECT p.*,
      (SELECT COUNT(*) FROM registrations r WHERE r.program_id = p.id AND r.status != 'cancelled') AS registered,
      (SELECT COUNT(*) FROM program_interests pi JOIN member_interests mi ON mi.interest_id = pi.interest_id
         WHERE pi.program_id = p.id AND mi.member_id = ?) AS shared,
      (p.district_id IS NOT NULL AND p.district_id = (SELECT district_id FROM members WHERE id = ?)) AS same_district
    FROM programs p
    WHERE p.status = 'published' AND p.ends_at >= ?
      AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.program_id = p.id AND r.member_id = ? AND r.status != 'cancelled')
      AND (p.district_id IS NULL OR p.district_id = (SELECT district_id FROM members WHERE id = ?))
    ORDER BY shared DESC, same_district DESC, p.starts_at LIMIT ?`)
    .all(memberId, memberId, nowIso, memberId, memberId, limit * 3)
    .filter((p) => p.shared > 0 || p.same_district)
    .slice(0, limit);
}

module.exports = {
  CONSENT_VERSION, referenceData, parseProfile, writeProfile, updateProfile, getProfile, isProfileComplete,
  exportData, deleteAccount, listMembers, programInterests, setProgramInterests, matchingMemberCount, recommendedPrograms,
};
