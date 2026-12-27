// Member profile: IC, jantina, daerah, badan gabungan, pendidikan, minat.
// Also the PDPA rights a member can use themselves: see, correct, download and
// delete their data.
const pii = require('./pii');
const { pollOf } = require('./newsletter-poll');
const { tx } = require('./db');
const { UserError } = require('./errors');
const { EDUCATION_LEVELS, GENDERS, RACES, POSITIONS, MAX_POSITIONS } = require('./reference');
const avatars = require('./avatars');
const referral = require('./referral');

// Bump when the privacy notice text in app.js changes; members who agreed to
// an older version can be asked again.
const CONSENT_VERSION = '2026-12-v5';

// Age rules decided by MBS (2026-12-26), for current and new members: 15 is the
// minimum, and anyone under 18 needs a parent's or guardian's consent.
const MIN_AGE = 15;
const ADULT_AGE = 18;
const ageToday = (birthDate) => pii.ageOn(birthDate, new Date(Date.now() + 8 * 3600e3)); // Malaysian date

const asArray = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const clip = (v, n = 120) => String(v ?? '').trim().slice(0, n) || null;

function referenceData(db) {
  return {
    districts: db.prepare('SELECT * FROM districts ORDER BY name').all(),
    affiliates: db.prepare('SELECT * FROM affiliates WHERE active=1 ORDER BY kind DESC, id').all(), // report order
    interests: db.prepare('SELECT * FROM interests WHERE active=1 ORDER BY name').all(),
    educationLevels: EDUCATION_LEVELS,
    genders: GENDERS,
    races: RACES,
    positions: POSITIONS,
    maxPositions: MAX_POSITIONS,
    referralSources: referral.SOURCES,
  };
}

// Turn submitted form fields into validated profile values.
// opts.memberId: the member being edited (for the duplicate IC check).
// opts.hasIc: the member already has an IC on file, so it is not asked again.
// opts.requireConsent: sign-up must tick the privacy notice.
// opts.member: stored row when editing, for the introducer rules (src/referral.js).
function parseProfile(db, body, { memberId = null, hasIc = false, requireConsent = false, member = null } = {}) {
  const out = {};
  if (!hasIc) {
    const ic = pii.normalizeIc(body.ic);
    if (!ic) throw new UserError('No. IC mesti 12 digit, contoh 010203-10-1234.');
    const birth = pii.icBirthDate(ic);
    if (!birth) throw new UserError('No. IC tidak sah (tarikh lahir tidak wujud).');
    const age = ageToday(birth);
    if (age < MIN_AGE) throw new UserError(`Keahlian Portal Ahli MBS dibuka untuk umur ${MIN_AGE} tahun ke atas.`);
    if (age < ADULT_AGE) {
      if (!body.guardian) throw new UserError('Anda berumur bawah 18 tahun. Sila dapatkan persetujuan ibu, bapa atau penjaga dan tandakan kotak persetujuan.');
      out.guardian_consent_at = new Date().toISOString();
    }
    const hash = pii.hashIc(ic);
    const dup = db.prepare('SELECT id FROM members WHERE ic_hash = ?').get(hash);
    if (dup && dup.id !== memberId) throw new UserError('No. IC ini sudah didaftarkan. Sila log masuk atau hubungi urus setia MBS.');
    Object.assign(out, { ic_enc: pii.encryptIc(ic), ic_hash: hash, ic_last4: ic.slice(-4), birth_date: birth });
  }

  if (!GENDERS.some(([c]) => c === body.gender)) throw new UserError('Sila pilih jantina.');
  out.gender = body.gender;

  // Optional. Forms without the field leave what is stored alone.
  if (body.race !== undefined) {
    out.race = body.race || null;
    if (out.race && !RACES.some(([c]) => c === out.race)) throw new UserError('Pilihan kaum tidak sah.');
  }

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

  Object.assign(out, parsePositions(db, body));
  Object.assign(out, referral.parseReferral(db, body, { member }));

  if (requireConsent) {
    if (!body.consent) throw new UserError('Sila baca dan bersetuju dengan Notis Privasi untuk mendaftar.');
    out.consent_version = CONSENT_VERSION;
    out.consent_at = new Date().toISOString();
  }
  return out;
}

// Jawatan: "Ada jawatan?" Ya/Tidak, then up to MAX_POSITIONS rows of
// jawatan + where (badan gabungan, MBS Daerah or another body). Form fields
// are has_position and pos_N / pos_other_N / pos_org_N / pos_org_other_N.
// pos_org is 'mbs' (MBS itself, state level), 'a:<affiliate code>', 'd:<district code>' or 'lain'.
// 'mbs' is stored as org_other = MBS_NAME, so no schema change is needed.
const MBS_NAME = 'Majlis Belia Negeri Selangor';
function parsePositions(db, body) {
  if (body.has_position !== 'ya' && body.has_position !== 'tidak') {
    // Older forms without the section leave what is stored alone.
    if (body.has_position === undefined) return {};
    throw new UserError('Sila jawab sama ada anda memegang jawatan.');
  }
  if (body.has_position === 'tidak') return { has_position: 0, positions: [] };
  const findA = db.prepare('SELECT id FROM affiliates WHERE code = ? AND active = 1');
  const findD = db.prepare('SELECT id FROM districts WHERE code = ?');
  const positions = [];
  for (let n = 1; n <= MAX_POSITIONS; n++) {
    const code = String(body[`pos_${n}`] || '');
    const org = String(body[`pos_org_${n}`] || '');
    if (!code && !org) continue;
    const row = { n };
    if (!POSITIONS.some(([c]) => c === code)) throw new UserError(`Jawatan ${n}: sila pilih jawatan.`);
    row.position = code;
    row.position_other = code === 'lain' ? clip(body[`pos_other_${n}`], 80) : null;
    if (code === 'lain' && !row.position_other) throw new UserError(`Jawatan ${n}: sila nyatakan nama jawatan.`);
    row.affiliate_id = row.district_id = row.org_other = null;
    if (org.startsWith('a:')) row.affiliate_id = findA.get(org.slice(2))?.id ?? null;
    else if (org.startsWith('d:')) row.district_id = findD.get(org.slice(2))?.id ?? null;
    else if (org === 'mbs') row.org_other = MBS_NAME;
    else if (org === 'lain') row.org_other = clip(body[`pos_org_other_${n}`]);
    if (!row.affiliate_id && !row.district_id && !row.org_other) {
      throw new UserError(`Jawatan ${n}: sila pilih pertubuhan ${org === 'lain' ? 'dan nyatakan namanya' : 'tempat jawatan ini dipegang'}.`);
    }
    positions.push(row);
  }
  if (!positions.length) throw new UserError('Anda memilih "Ya": sila isi sekurang-kurangnya satu jawatan.');
  return { has_position: 1, positions };
}

// Username for logging in instead of the e-mail. Lowercase letters, digits,
// dot and underscore, 3-30 characters; never an e-mail (no @).
const USERNAME_RE = /^[a-z0-9._]{3,30}$/;
function parseUsername(db, value, memberId) {
  const u = String(value ?? '').trim().toLowerCase();
  if (!u) return null;
  if (!USERNAME_RE.test(u) || /^[._]|[._]$/.test(u)) {
    throw new UserError('Nama pengguna: 3-30 aksara, huruf kecil, nombor, titik atau garis bawah sahaja.');
  }
  const taken = db.prepare('SELECT id FROM members WHERE username = ? COLLATE NOCASE').get(u);
  if (taken && taken.id !== memberId) throw new UserError('Nama pengguna ini sudah digunakan. Sila pilih yang lain.');
  return u;
}

const PROFILE_COLUMNS = ['ic_enc', 'ic_hash', 'ic_last4', 'birth_date', 'gender', 'race', 'district_id', 'affiliate_id',
  'affiliate_other', 'education_level', 'institution', 'field_of_study', 'consent_version', 'consent_at', 'has_position',
  'referral_source', 'referral_detail', 'referrer_id', 'guardian_consent_at'];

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
  if (p.positions) {
    db.prepare('DELETE FROM member_positions WHERE member_id = ?').run(memberId);
    const ins = db.prepare(`INSERT INTO member_positions (member_id, position, position_other, affiliate_id, district_id, org_other)
      VALUES (?,?,?,?,?,?)`);
    for (const r of p.positions) ins.run(memberId, r.position, r.position_other, r.affiliate_id, r.district_id, r.org_other);
  }
  referral.onProfileSaved(db, memberId);
}

function updateProfile(db, memberId, body) {
  const m = db.prepare('SELECT id, ic_hash, consent_at, created_at, referrer_id FROM members WHERE id = ?').get(memberId);
  const name = String(body.name || '').trim();
  if (!name) throw new UserError('Sila isi nama.');
  const p = parseProfile(db, body, { memberId, hasIc: !!m.ic_hash, requireConsent: !m.consent_at, member: m });
  const username = parseUsername(db, body.username, memberId);
  const avatar = body.avatar && avatars.CODES.has(String(body.avatar)) ? String(body.avatar) : null;
  tx(db, () => {
    db.prepare('UPDATE members SET name = ?, phone = ?, username = ?, avatar = ? WHERE id = ?')
      .run(name.slice(0, 120), clip(body.phone, 30), username, avatar, memberId);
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
  m.positions = memberPositions(db, memberId);
  m.introducer = referral.introducedBy(db, memberId);
  return m;
}

// A member's jawatan with readable names, for the profile, admin and export.
function memberPositions(db, memberId) {
  return db.prepare(`SELECT p.*, a.code AS affiliate_code, a.name AS affiliate_name, d.code AS district_code, d.name AS district_name
    FROM member_positions p LEFT JOIN affiliates a ON a.id = p.affiliate_id LEFT JOIN districts d ON d.id = p.district_id
    WHERE p.member_id = ? ORDER BY p.id`).all(memberId).map((r) => ({
    ...r,
    title: r.position === 'lain' ? r.position_other : POSITIONS.find(([c]) => c === r.position)?.[1] || r.position,
    org: r.affiliate_name || (r.district_name ? `MBS Daerah ${r.district_name}` : r.org_other),
  }));
}
const positionsText = (list) => list.map((r) => `${r.title}, ${r.org}`).join('; ');

const isProfileComplete = (m) => !!(m && m.ic_hash && m.gender && m.district_id && m.consent_at);

// What a member must settle before joining programs or posting, or null:
// 'profil', 'umur' (under MIN_AGE), 'penjaga' (guardian consent) or 'emel'.
function gate(m) {
  if (!isProfileComplete(m)) return 'profil';
  const age = m.birth_date ? ageToday(m.birth_date) : null;
  if (age !== null && age < MIN_AGE) return 'umur';
  if (age !== null && age < ADULT_AGE && !m.guardian_consent_at) return 'penjaga';
  return m.email_pending === 1 ? 'emel' : null;
}

function saveGuardianConsent(db, memberId, body) {
  if (!body.guardian) throw new UserError('Sila tandakan kotak persetujuan ibu, bapa atau penjaga.');
  db.prepare('UPDATE members SET guardian_consent_at = ? WHERE id = ? AND guardian_consent_at IS NULL').run(new Date().toISOString(), memberId);
}

// PDPA right of access: everything we hold about the member, IC included
// (it is their own data, shown only to them).
function exportData(db, memberId) {
  const m = getProfile(db, memberId);
  return {
    dijana_pada: new Date().toISOString(),
    akaun: {
      nama: m.name, emel: m.email, nama_pengguna: m.username, telefon: m.phone, dicipta: m.created_at,
      no_ic: m.ic_enc ? pii.decryptIc(m.ic_enc) : null, tarikh_lahir: m.birth_date, jantina: m.gender,
      kaum: RACES.find(([c]) => c === m.race)?.[1] || null,
      daerah: m.district_name, badan_gabungan: m.affiliate_name || m.affiliate_other,
      pendidikan: { tahap: m.education_level, institusi: m.institution, bidang: m.field_of_study },
      minat: m.interests.map((i) => i.name),
      jawatan: m.positions.map((r) => ({ jawatan: r.title, badan: r.org })),
      diperkenalkan_oleh: { sumber: referral.sourceName(m.referral_source) || null, butiran: m.referral_detail, ahli: m.introducer?.username || null },
      persetujuan_privasi: { versi: m.consent_version, pada: m.consent_at },
      persetujuan_penjaga: m.guardian_consent_at,
    },
    pendaftaran_program: db.prepare(`SELECT p.title AS program, r.status, r.registered_at, r.checked_in_at
      FROM registrations r JOIN programs p ON p.id = r.program_id WHERE r.member_id = ?`).all(memberId),
    e_sijil: db.prepare(`SELECT c.serial AS no_siri, c.name AS nama, p.title AS program, c.issued_at AS dikeluarkan, c.cancelled_at AS dibatalkan
      FROM certificates c JOIN programs p ON p.id = c.program_id WHERE c.member_id = ? ORDER BY c.id`).all(memberId),
    mata: db.prepare('SELECT delta, reason, created_at FROM points_ledger WHERE member_id = ? ORDER BY id').all(memberId),
    forum: db.prepare(`SELECT t.title AS topik, p.body AS mesej, p.status, p.created_at FROM forum_posts p
      JOIN forum_threads t ON t.id = p.thread_id WHERE p.member_id = ? ORDER BY p.id`).all(memberId),
    undian_buletin: db.prepare(`SELECT n.month AS edisi, n.sections, v.choice, v.voted_at FROM newsletter_votes v
      JOIN newsletters n ON n.id = v.newsletter_id WHERE v.member_id = ? ORDER BY n.month`).all(memberId)
      .map(({ edisi, sections, choice, voted_at }) => {
        const poll = pollOf(JSON.parse(sections));
        return { edisi, soalan: poll?.question ?? null, jawapan: poll?.options[choice - 1] ?? null, pada: voted_at };
      }),
  };
}

// Personal data that lives outside the members row: forum topic titles (and the
// points reasons that quote them), the introducer's points reason (it holds the
// new member's name and age), e-sijil, newsletter e-mail addresses,
// newsletter poll answers and password reset IPs. Rows and points stay. Safe to run again. email: the address
// before it was erased, to catch test newsletters. Returns rows changed.
const TOPIC_REMOVED = 'Topik dipadam';
const REFERRAL_REMOVED = 'Perkenal ahli baru (akaun dipadam)';
function eraseTraces(db, memberId, email = null) {
  let n = 0;
  const run = (sql, ...args) => { n += Number(db.prepare(sql).run(...args).changes); };
  run(`UPDATE points_ledger SET reason = ? WHERE reason != ?
    AND source_type IN ('forum_topic','forum_active','forum_topic_reversal','forum_active_reversal')
    AND source_id IN (SELECT CAST(id AS TEXT) FROM forum_threads WHERE member_id = ?)`, TOPIC_REMOVED, TOPIC_REMOVED, memberId);
  run('UPDATE forum_threads SET title = ? WHERE member_id = ? AND title != ?', TOPIC_REMOVED, memberId, TOPIC_REMOVED);
  run(`UPDATE points_ledger SET reason = ? WHERE source_type = 'referral_signup' AND source_id = ? AND reason != ?`,
    REFERRAL_REMOVED, String(memberId), REFERRAL_REMOVED);
  run(`UPDATE newsletter_sends SET email = '', error = NULL
    WHERE (member_id = ? OR email = ? COLLATE NOCASE) AND (email != '' OR error IS NOT NULL)`, memberId, email);
  run('DELETE FROM password_resets WHERE member_id = ?', memberId);
  run('DELETE FROM email_links WHERE member_id = ?', memberId);
  run('DELETE FROM certificates WHERE member_id = ?', memberId);
  run('DELETE FROM newsletter_votes WHERE member_id = ?', memberId);
  return n;
}

// Accounts deleted before eraseTraces existed. Runs at startup; does nothing
// once they are clean. Returns how many accounts still had something to erase.
function cleanDeletedAccounts(db) {
  return tx(db, () => db.prepare('SELECT id FROM members WHERE deleted_at IS NOT NULL').all()
    .filter(({ id }) => eraseTraces(db, id) > 0).length);
}

// PDPA right to withdraw: erase personal data but keep anonymous rows so
// program attendance numbers and the points ledger still add up.
function deleteAccount(db, memberId) {
  tx(db, () => {
    const { email } = db.prepare('SELECT email FROM members WHERE id = ?').get(memberId);
    db.prepare(`UPDATE members SET name = 'Ahli dipadam', email = ?, phone = NULL, password_hash = '!', username = NULL, avatar = NULL, has_position = NULL,
      ic_enc = NULL, ic_hash = NULL, ic_last4 = NULL, birth_date = NULL, gender = NULL, race = NULL,
      affiliate_other = NULL, referral_detail = NULL, institution = NULL, field_of_study = NULL, education_level = NULL,
      guardian_consent_at = NULL, email_pending = NULL,
      deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
      .run(`dipadam-${memberId}@invalid`, memberId);
    db.prepare('DELETE FROM member_interests WHERE member_id = ?').run(memberId);
    db.prepare('DELETE FROM member_positions WHERE member_id = ?').run(memberId);
    db.prepare('DELETE FROM sessions WHERE member_id = ?').run(memberId);
    // Forum posts are their own words: take them down with the account.
    db.prepare(`UPDATE forum_posts SET status = 'removed', mod_by = 'deleted', body = '' WHERE member_id = ?`).run(memberId);
    eraseTraces(db, memberId, email);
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
  if (f.q) { where.push('(m.name LIKE ? OR m.email LIKE ? OR m.username LIKE ?)'); args.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`); }
  if (f.position === 'ya') where.push('EXISTS (SELECT 1 FROM member_positions mp WHERE mp.member_id = m.id)');
  return db.prepare(`SELECT m.id, m.name, m.email, m.username, m.phone, m.role, m.gender, m.birth_date, m.ic_last4, m.created_at,
      m.education_level, m.institution, m.field_of_study, m.affiliate_other, m.referral_source, m.referral_detail,
      (SELECT r.username FROM members r WHERE r.id = m.referrer_id) AS referrer_username,
      (SELECT COUNT(*) FROM members x WHERE x.referrer_id = m.id AND x.deleted_at IS NULL) AS referred_count,
      d.name AS district_name, a.name AS affiliate_name, a.kind AS affiliate_kind,
      (SELECT group_concat(i.name, ', ') FROM member_interests mi JOIN interests i ON i.id = mi.interest_id WHERE mi.member_id = m.id) AS interests
    FROM members m LEFT JOIN districts d ON d.id = m.district_id LEFT JOIN affiliates a ON a.id = m.affiliate_id
    WHERE ${where.join(' AND ')} ORDER BY m.created_at DESC, m.id DESC LIMIT ?`).all(...args, f.limit || 2000)
    .map((m) => ({ ...m, positions: positionsText(memberPositions(db, m.id)) }));
}

// Membership dashboard for Admin > Senarai ahli. members.created_at is UTC;
// every day/month boundary here is Malaysian time (UTC+8).
function membershipStats(db) {
  const MYT = "datetime(m.created_at, '+8 hours')", TODAY = "date('now', '+8 hours')";
  const live = 'FROM members m WHERE m.deleted_at IS NULL';
  const one = (sql) => db.prepare(sql).get();
  const t = one(`SELECT COUNT(*) AS total,
      SUM(m.ic_hash IS NOT NULL AND m.gender IS NOT NULL AND m.district_id IS NOT NULL AND m.consent_at IS NOT NULL) AS complete,
      SUM(date(${MYT}) = ${TODAY}) AS today,
      SUM(date(${MYT}) > date(${TODAY}, '-7 days')) AS week,
      SUM(strftime('%Y-%m', ${MYT}) = strftime('%Y-%m', ${TODAY})) AS month,
      SUM(strftime('%Y-%m', ${MYT}) = strftime('%Y-%m', ${TODAY}, 'start of month', '-1 month')) AS last_month,
      SUM(m.gender = 'L') AS male, SUM(m.gender = 'P') AS female,
      SUM(EXISTS (SELECT 1 FROM member_positions mp WHERE mp.member_id = m.id)) AS with_position,
      SUM(m.district_id IS NOT NULL AND m.affiliate_id IS NULL) AS individu
    ${live}`);
  for (const k of Object.keys(t)) t[k] = t[k] || 0;
  // Last 6 months, oldest first, months with no sign-ups included.
  const counts = Object.fromEntries(db.prepare(`SELECT strftime('%Y-%m', ${MYT}) AS ym, COUNT(*) AS n ${live}
    AND date(${MYT}) >= date(${TODAY}, 'start of month', '-5 months') GROUP BY ym`).all().map((r) => [r.ym, r.n]));
  const monthly = [];
  for (let i = 5; i >= 0; i--) {
    const ym = one(`SELECT strftime('%Y-%m', ${TODAY}, 'start of month', '-${i} months') AS ym`).ym;
    monthly.push({ ym, n: counts[ym] || 0 });
  }
  const districts = db.prepare(`SELECT d.name, COUNT(m.id) AS n FROM districts d
    LEFT JOIN members m ON m.district_id = d.id AND m.deleted_at IS NULL GROUP BY d.id ORDER BY n DESC, d.name`).all();
  const affiliates = db.prepare(`SELECT a.name, COUNT(*) AS n FROM members m JOIN affiliates a ON a.id = m.affiliate_id
    WHERE m.deleted_at IS NULL GROUP BY a.id ORDER BY n DESC, a.name LIMIT 5`).all();
  const raceCounts = Object.fromEntries(db.prepare(`SELECT m.race, COUNT(*) AS n ${live} AND m.race IS NOT NULL GROUP BY m.race`)
    .all().map((r) => [r.race, r.n]));
  const races = RACES.map(([code, name]) => ({ code, name, n: raceCounts[code] || 0 }));
  // A member can pick several interests, so these don't add up to the member count.
  const interests = db.prepare(`SELECT i.name, COUNT(m.id) AS n FROM interests i
    LEFT JOIN member_interests mi ON mi.interest_id = i.id LEFT JOIN members m ON m.id = mi.member_id AND m.deleted_at IS NULL
    WHERE i.active = 1 GROUP BY i.id ORDER BY n DESC, i.name`).all();
  const withInterest = one(`SELECT COUNT(DISTINCT m.id) AS n FROM members m JOIN member_interests mi ON mi.member_id = m.id
    JOIN interests i ON i.id = mi.interest_id AND i.active = 1 WHERE m.deleted_at IS NULL`).n;
  const ages = db.prepare(`SELECT m.birth_date, m.guardian_consent_at FROM members m WHERE m.deleted_at IS NULL AND m.birth_date IS NOT NULL`).all();
  return { ...t, monthly, districts, affiliates, races, interests, withInterest, birthDates: ages.map((r) => r.birth_date),
    underMinAge: ages.filter((r) => ageToday(r.birth_date) < MIN_AGE).length,
    noGuardian: ages.filter((r) => { const a = ageToday(r.birth_date); return a >= MIN_AGE && a < ADULT_AGE && !r.guardian_consent_at; }).length,
    emailPending: one(`SELECT COUNT(*) AS n ${live} AND m.email_pending IS NOT NULL`).n };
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

// SQL true when member :col holds a jawatan in MBS itself (not a badan gabungan).
const MBS_POSITION_SQL = (col) => `EXISTS (SELECT 1 FROM member_positions mp WHERE mp.member_id = ${col}
  AND mp.affiliate_id IS NULL AND (mp.district_id IS NOT NULL OR mp.org_other = '${MBS_NAME}'))`;
// SQL true when program p is visible to member :col (NULL = signed out). Uses the parameter twice.
const VISIBLE_SQL = `(COALESCE(p.audience, 'umum') = 'umum'
  OR (p.audience = 'berjawatan' AND ${MBS_POSITION_SQL('?')})
  OR (p.audience = 'jemputan' AND EXISTS (SELECT 1 FROM program_invites pi2 WHERE pi2.program_id = p.id AND pi2.member_id = ?)))`;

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
      AND ${VISIBLE_SQL}
    ORDER BY shared DESC, same_district DESC, p.starts_at LIMIT ?`)
    .all(memberId, memberId, nowIso, memberId, memberId, memberId, memberId, limit * 3)
    .filter((p) => p.shared > 0 || p.same_district)
    .slice(0, limit);
}

module.exports = {
  CONSENT_VERSION, MBS_NAME, referenceData, parseProfile, parsePositions, parseUsername, memberPositions, positionsText, writeProfile, updateProfile, getProfile, isProfileComplete, gate, saveGuardianConsent, ageToday, MIN_AGE, ADULT_AGE,
  MBS_POSITION_SQL, VISIBLE_SQL, exportData, deleteAccount, cleanDeletedAccounts, listMembers, membershipStats, programInterests, setProgramInterests, matchingMemberCount, recommendedPrograms,
};
