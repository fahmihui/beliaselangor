const crypto = require('node:crypto');
const { tx } = require('./db');
const { UserError } = require('./errors');
const { setProgramInterests, MBS_POSITION_SQL, VISIBLE_SQL } = require('./members');
const { verifyToken, verifyTicket, checkinOpen } = require('./checkin');
const { newShortCode } = require('./shortcode');
const rules = require('./points-rules');
const { yearStart } = require('./leaderboard');

// ---------- Kategori Program (who may see and register) ----------
// umum: everyone, signed in or not. berjawatan: members whose profile lists a
// jawatan in MBS (MBS negeri or an MBS Daerah). jemputan: only the members
// invited by name on the program's admin page.
const AUDIENCES = [
  ['umum', 'Umum', 'Semua orang boleh lihat dan daftar.'],
  ['berjawatan', 'Pimpinan Sahaja', 'Hanya ahli yang ada jawatan dalam MBS (negeri atau MBS Daerah) dalam profil.'],
  ['jemputan', 'Jemputan Khusus', 'Hanya ahli yang dijemput (dipilih nama oleh Admin/Mediator).'],
];
const audienceLabel = (code) => AUDIENCES.find(([c]) => c === code)?.[1] || 'Umum';

// ---------- Peringkat above negeri ----------
// A program at Antarabangsa or Kebangsaan level is open to every daerah, like a
// negeri program (district_id NULL); scope only records and shows its level.
const SCOPES = [
  ['antarabangsa', 'Antarabangsa'],
  ['kebangsaan', 'Kebangsaan'],
];
const scopeLabel = (code) => SCOPES.find(([c]) => c === code)?.[1] || '';

const visibleArgs = (memberId) => [memberId ?? null, memberId ?? null];

function hasMbsPosition(db, memberId) {
  return !!memberId && !!db.prepare(`SELECT ${MBS_POSITION_SQL('?')} AS ok`).get(memberId).ok;
}
// May this member (null = signed out) see and register for the program?
function canView(db, program, memberId) {
  const a = program.audience || 'umum';
  if (a === 'umum') return true;
  if (!memberId) return false;
  if (a === 'berjawatan') return hasMbsPosition(db, memberId);
  return !!db.prepare('SELECT 1 FROM program_invites WHERE program_id = ? AND member_id = ?').get(program.id, memberId);
}

function invitees(db, programId) {
  return db.prepare(`SELECT m.id, m.name, d.name AS district_name, i.invited_at,
      (SELECT r.status FROM registrations r WHERE r.program_id = i.program_id AND r.member_id = m.id AND r.status != 'cancelled') AS reg_status
    FROM program_invites i JOIN members m ON m.id = i.member_id LEFT JOIN districts d ON d.id = m.district_id
    WHERE i.program_id = ? AND m.deleted_at IS NULL ORDER BY m.name`).all(programId);
}
function invite(db, programId, memberIds, invitedBy = null) {
  const ok = db.prepare('SELECT 1 FROM members WHERE id = ? AND deleted_at IS NULL');
  const ins = db.prepare('INSERT OR IGNORE INTO program_invites (program_id, member_id, invited_by) VALUES (?,?,?)');
  let n = 0;
  tx(db, () => { for (const id of [].concat(memberIds ?? [])) if (ok.get(Number(id))) n += ins.run(programId, Number(id), invitedBy).changes; });
  return n;
}
const uninvite = (db, programId, memberId) => db.prepare('DELETE FROM program_invites WHERE program_id = ? AND member_id = ?').run(programId, memberId);

// Members to pick from when inviting: name search, MBS jawatan holders first.
// Shows name, daerah and jawatan only (no e-mail, phone or IC), so a Mediator can use it too.
function inviteCandidates(db, programId, q, { limit = 30 } = {}) {
  const term = String(q || '').trim();
  if (term.length < 2) return [];
  return db.prepare(`SELECT m.id, m.name, d.name AS district_name, ${MBS_POSITION_SQL('m.id')} AS mbs_position
    FROM members m LEFT JOIN districts d ON d.id = m.district_id
    WHERE m.deleted_at IS NULL AND m.name LIKE ? ESCAPE '\\'
      AND NOT EXISTS (SELECT 1 FROM program_invites i WHERE i.program_id = ? AND i.member_id = m.id)
    ORDER BY mbs_position DESC, m.name LIMIT ?`).all(`%${term.replace(/[\\%_]/g, (c) => '\\' + c)}%`, programId, limit);
}

function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '')
    .trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'program';
}

// Checks the organiser's form and returns the column values shared by create and update.
// Programs starting from 1 Jan 2027 take their points from the Kategori Mata;
// requireLevel (the admin form) refuses to save one without it.
function programFields(db, p, { requireLevel = false } = {}) {
  const title = String(p.title || '').trim();
  if (!title) throw new UserError('Sila isi tajuk program.');
  const starts = new Date(p.starts_at), ends = new Date(p.ends_at);
  if (isNaN(starts) || isNaN(ends)) throw new UserError('Tarikh/masa tidak sah.');
  if (ends <= starts) throw new UserError('Masa tamat mesti selepas masa mula.');
  const capacity = p.capacity === '' || p.capacity == null ? null : parseInt(p.capacity, 10);
  if (capacity !== null && !(capacity > 0)) throw new UserError('Kapasiti mesti nombor positif.');
  const level = rules.usesLevels(starts) ? rules.levelOf(p.points_level) : null;
  if (requireLevel && !level && rules.usesLevels(starts)) throw new UserError('Sila pilih Kategori Mata untuk program mulai 1 Januari 2027.');
  const points = level ? level[2] : parseInt(p.points ?? 0, 10);
  if (!(points >= 0)) throw new UserError('Mata mesti 0 atau lebih.');
  const status = ['draft', 'published', 'closed', 'cancelled'].includes(p.status) ? p.status : 'published';
  // Optional: a district program (only that daerah's members see it recommended).
  const audience = AUDIENCES.some(([c]) => c === p.audience) ? p.audience : 'umum';
  const scope = SCOPES.some(([c]) => c === p.district) ? p.district : null;
  const districtId = p.district && !scope ? db.prepare('SELECT id FROM districts WHERE code = ?').get(String(p.district))?.id ?? null : null;
  return { title, description: String(p.description || ''), location: String(p.location || ''),
    starts_at: starts.toISOString(), ends_at: ends.toISOString(), capacity, points, points_level: level?.[0] ?? null,
    allow_walk_in: p.allow_walk_in ? 1 : 0, certificate: p.certificate && rules.usesLevels(starts) ? 1 : 0, status, district_id: districtId, scope, audience };
}

// createdBy: the member who added it (kept for the record).
function createProgram(db, p, createdBy = null, opts = {}) {
  const f = programFields(db, p, opts);
  const title = f.title;
  let slug = slugify(title), n = 1;
  while (db.prepare('SELECT 1 FROM programs WHERE slug = ?').get(slug)) slug = `${slugify(title)}-${++n}`;

  return tx(db, () => {
    const r = db.prepare(`INSERT INTO programs
      (slug, title, description, location, starts_at, ends_at, capacity, points, allow_walk_in, status, checkin_secret, district_id, created_by, audience, short_code, points_level, certificate, scope)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      slug, f.title, f.description, f.location, f.starts_at, f.ends_at, f.capacity, f.points,
      f.allow_walk_in, f.status, crypto.randomBytes(32).toString('hex'), f.district_id, createdBy, f.audience, newShortCode(db), f.points_level, f.certificate, f.scope);
    const id = Number(r.lastInsertRowid);
    setProgramInterests(db, id, p.interests);
    return id;
  });
}

// Edit a program. The slug stays the same so shared links and printed QR posters
// keep working. A new points value counts only for check-ins from now on.
function updateProgram(db, id, p, opts = {}) {
  const f = programFields(db, p, opts);
  if (!db.prepare('SELECT 1 FROM programs WHERE id = ?').get(id)) throw new UserError('Program tidak dijumpai.');
  tx(db, () => {
    db.prepare(`UPDATE programs SET title = ?, description = ?, location = ?, starts_at = ?, ends_at = ?, capacity = ?,
      points = ?, allow_walk_in = ?, status = ?, district_id = ?, scope = ?, audience = ?, points_level = ?, certificate = ? WHERE id = ?`).run(
      f.title, f.description, f.location, f.starts_at, f.ends_at, f.capacity, f.points, f.allow_walk_in, f.status, f.district_id, f.scope, f.audience, f.points_level, f.certificate, id);
    setProgramInterests(db, id, p.interests);
  });
}

// ---------- Poster ----------
const POSTER_MAX = 5 * 1024 * 1024;
// Trust the file's first bytes, not its name or the browser's type.
function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
function setPoster(db, programId, buf) {
  const mime = imageType(buf);
  if (!mime) throw new UserError('Poster mesti gambar JPG, PNG atau WebP.');
  if (buf.length > POSTER_MAX) throw new UserError('Poster terlalu besar (had 5 MB).');
  db.prepare(`INSERT INTO program_posters (program_id, mime, data) VALUES (?,?,?)
    ON CONFLICT(program_id) DO UPDATE SET mime = excluded.mime, data = excluded.data,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`).run(programId, mime, buf);
}
const posterOk = (buf) => !!imageType(buf);
const removePoster = (db, programId) => db.prepare('DELETE FROM program_posters WHERE program_id = ?').run(programId);
const getPoster = (db, programId) => db.prepare('SELECT mime, data, updated_at FROM program_posters WHERE program_id = ?').get(programId) || null;

const POSTER_SQL = `(SELECT updated_at FROM program_posters pp WHERE pp.program_id = p.id) AS poster_at`;
const COUNT_SQL = `(SELECT COUNT(*) FROM registrations r WHERE r.program_id = p.id AND r.status != 'cancelled')`;

// includeAll: staff view, every program. Otherwise only open programs that
// memberId (null = signed out) may see under its Kategori Program.
function listPrograms(db, { includeAll = false, memberId = null, nowIso = new Date().toISOString() } = {}) {
  if (includeAll) return db.prepare(`SELECT p.*, ${COUNT_SQL} AS registered, ${POSTER_SQL} FROM programs p ORDER BY p.starts_at`).all();
  return db.prepare(`SELECT p.*, ${COUNT_SQL} AS registered, ${POSTER_SQL} FROM programs p
    WHERE p.status = 'published' AND p.ends_at >= ? AND ${VISIBLE_SQL} ORDER BY p.starts_at`).all(nowIso, ...visibleArgs(memberId));
}

function getProgram(db, idOrSlug) {
  const col = /^\d+$/.test(String(idOrSlug)) ? 'id' : 'slug';
  return db.prepare(`SELECT p.*, ${COUNT_SQL} AS registered, ${POSTER_SQL}, d.name AS district_name
    FROM programs p LEFT JOIN districts d ON d.id = p.district_id WHERE p.${col} = ?`).get(idOrSlug) || null;
}

function getRegistration(db, programId, memberId) {
  return db.prepare('SELECT * FROM registrations WHERE program_id = ? AND member_id = ?').get(programId, memberId) || null;
}

function isFull(program) {
  return program.capacity != null && program.registered >= program.capacity;
}

function register(db, programId, memberId, { walkIn = false } = {}) {
  return tx(db, () => {
    const p = getProgram(db, programId);
    if (!p || p.status !== 'published') throw new UserError('Program tidak dibuka untuk pendaftaran.');
    if (Date.parse(p.ends_at) < Date.now()) throw new UserError('Program ini telah tamat.');
    const existing = getRegistration(db, programId, memberId);
    if (existing && existing.status !== 'cancelled') return existing.id;
    if (!canView(db, p, memberId)) throw new UserError(NOT_FOR_YOU[p.audience] || 'Program tidak dibuka untuk pendaftaran.');
    if (isFull(p)) throw new UserError('Maaf, program ini sudah penuh.');
    if (existing) {
      db.prepare(`UPDATE registrations SET status='registered', walk_in=?, registered_at=datetime('now') WHERE id=?`)
        .run(walkIn ? 1 : 0, existing.id);
      return existing.id;
    }
    const r = db.prepare('INSERT INTO registrations (program_id, member_id, walk_in) VALUES (?,?,?)')
      .run(programId, memberId, walkIn ? 1 : 0);
    return Number(r.lastInsertRowid);
  });
}

const NOT_FOR_YOU = {
  berjawatan: 'Program ini khas untuk pimpinan MBS (ahli yang berjawatan dalam MBS).',
  jemputan: 'Program ini untuk jemputan khusus sahaja.',
};

function cancelRegistration(db, programId, memberId) {
  const r = db.prepare(`UPDATE registrations SET status='cancelled'
    WHERE program_id = ? AND member_id = ? AND status = 'registered'`).run(programId, memberId);
  if (!r.changes) throw new UserError('Tiada pendaftaran aktif untuk dibatalkan.');
}

// proof is { token } from the live QR, or { ticket } carried through sign-in.
// Returns { status: 'checked_in' | 'already', points, program } or throws UserError.
function checkIn(db, programId, memberId, proof, nowMs = Date.now()) {
  const p = getProgram(db, programId);
  if (!p || p.status === 'cancelled' || p.status === 'draft') throw new UserError('Program tidak dijumpai.');
  if (!verifyToken(p, proof.token, nowMs) && !verifyTicket(p, proof.ticket, nowMs)) throw new UserError('Kod QR sudah tamat tempoh. Sila imbas semula kod di skrin.');
  if (!checkinOpen(p, nowMs)) throw new UserError('Daftar masuk belum dibuka atau sudah ditutup untuk program ini.');

  return tx(db, () => {
    let reg = getRegistration(db, programId, memberId);
    if (reg && reg.status === 'attended') return { status: 'already', points: 0, program: p };
    if (!reg || reg.status === 'cancelled') {
      if (!p.allow_walk_in) throw new UserError('Anda tidak berdaftar untuk program ini. Sila hubungi urus setia.');
      if (!canView(db, p, memberId)) throw new UserError(`${NOT_FOR_YOU[p.audience]} Sila hubungi urus setia.`);
      // Walk-ins skip the capacity check: they are physically there already.
      if (reg) db.prepare(`UPDATE registrations SET status='registered', walk_in=1 WHERE id=?`).run(reg.id);
      else db.prepare('INSERT INTO registrations (program_id, member_id, walk_in) VALUES (?,?,1)').run(programId, memberId);
      reg = getRegistration(db, programId, memberId);
    }
    db.prepare(`UPDATE registrations SET status='attended', checked_in_at=? WHERE id=?`)
      .run(new Date(nowMs).toISOString(), reg.id);
    if (p.points > 0) awardPoints(db, memberId, p.points, `Hadir: ${p.title}`, 'checkin', String(reg.id));
    return { status: 'checked_in', points: p.points, program: p };
  });
}

// Organiser override: mark a member present by hand (phone dead, no data, etc.).
function manualCheckIn(db, programId, memberId, adminId) {
  return tx(db, () => {
    const p = getProgram(db, programId);
    const reg = getRegistration(db, programId, memberId);
    if (!p || !reg) throw new UserError('Pendaftaran tidak dijumpai.');
    if (reg.status === 'attended') return { status: 'already' };
    db.prepare(`UPDATE registrations SET status='attended', checked_in_at=datetime('now') WHERE id=?`).run(reg.id);
    if (p.points > 0) awardPoints(db, memberId, p.points, `Hadir: ${p.title} (manual)`, 'checkin', String(reg.id), adminId);
    return { status: 'checked_in' };
  });
}

// Members to add as present by hand: name search, people not yet on the list.
// Same fields as inviteCandidates (name, daerah, jawatan), so a Mediator can use it too.
function attendCandidates(db, programId, q, { limit = 30 } = {}) {
  const term = String(q || '').trim();
  if (term.length < 2) return [];
  return db.prepare(`SELECT m.id, m.name, d.name AS district_name, ${MBS_POSITION_SQL('m.id')} AS mbs_position
    FROM members m LEFT JOIN districts d ON d.id = m.district_id
    WHERE m.deleted_at IS NULL AND m.name LIKE ? ESCAPE '\\'
      AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.program_id = ? AND r.member_id = m.id AND r.status != 'cancelled')
    ORDER BY m.name LIMIT ?`).all(`%${term.replace(/[\\%_]/g, (c) => '\\' + c)}%`, programId, limit);
}

// Organiser adds members who came but never registered (e.g. walk-ins who missed the QR),
// at any time, also after the program has ended. They are marked walk-in, present, and get
// the program's points. The organiser's choice overrides walk-in and Kategori rules.
// Returns how many were newly marked present.
function addAttendees(db, programId, memberIds, adminId) {
  const p = getProgram(db, programId);
  if (!p) throw new UserError('Program tidak dijumpai.');
  const ok = db.prepare('SELECT 1 FROM members WHERE id = ? AND deleted_at IS NULL');
  let n = 0;
  tx(db, () => {
    for (const raw of [].concat(memberIds ?? [])) {
      const memberId = Number(raw);
      if (!ok.get(memberId)) continue;
      let reg = getRegistration(db, programId, memberId);
      if (reg && reg.status === 'attended') continue;
      if (!reg) {
        db.prepare('INSERT INTO registrations (program_id, member_id, walk_in) VALUES (?,?,1)').run(programId, memberId);
        reg = getRegistration(db, programId, memberId);
      } else if (reg.status === 'cancelled') {
        db.prepare('UPDATE registrations SET walk_in=1 WHERE id=?').run(reg.id);
      }
      db.prepare(`UPDATE registrations SET status='attended', checked_in_at=datetime('now') WHERE id=?`).run(reg.id);
      if (p.points > 0) awardPoints(db, memberId, p.points, `Hadir: ${p.title} (manual)`, 'checkin', String(reg.id), adminId);
      n++;
    }
  });
  return n;
}

function awardPoints(db, memberId, delta, reason, sourceType, sourceId, createdBy = null) {
  db.prepare(`INSERT INTO points_ledger (member_id, delta, reason, source_type, source_id, created_by)
    VALUES (?,?,?,?,?,?) ON CONFLICT (source_type, source_id) DO NOTHING`)
    .run(memberId, delta, reason, sourceType, sourceId, createdBy);
}

function pointsBalance(db, memberId) {
  return db.prepare('SELECT COALESCE(SUM(delta),0) AS b FROM points_ledger WHERE member_id = ?').get(memberId).b;
}

// Points of the current points year (starts at 0 every 1 January), and the
// totals of the years before it. Nothing is deleted at the turn of the year:
// pointsBalance above still counts every row.
function pointsThisYear(db, memberId, start = yearStart()) {
  return db.prepare('SELECT COALESCE(SUM(delta),0) AS b FROM points_ledger WHERE member_id = ? AND created_at >= ?').get(memberId, start.utc).b;
}
function pointsPastYears(db, memberId, start = yearStart()) {
  return db.prepare(`SELECT strftime('%Y', created_at, '+8 hours') AS year, SUM(delta) AS points FROM points_ledger
    WHERE member_id = ? AND created_at < ? GROUP BY year ORDER BY year DESC`).all(memberId, start.utc);
}

function pointsHistory(db, memberId) {
  return db.prepare('SELECT * FROM points_ledger WHERE member_id = ? ORDER BY id DESC').all(memberId);
}

function myRegistrations(db, memberId) {
  return db.prepare(`SELECT r.*, p.title, p.slug, p.starts_at, p.location, p.points
    FROM registrations r JOIN programs p ON p.id = r.program_id
    WHERE r.member_id = ? AND r.status != 'cancelled' ORDER BY p.starts_at DESC`).all(memberId);
}

function attendees(db, programId) {
  return db.prepare(`SELECT r.*, m.name, m.email, m.phone, m.gender, d.name AS district_name,
      COALESCE(a.name, m.affiliate_other) AS affiliate_name
    FROM registrations r JOIN members m ON m.id = r.member_id
    LEFT JOIN districts d ON d.id = m.district_id LEFT JOIN affiliates a ON a.id = m.affiliate_id
    WHERE r.program_id = ? AND r.status != 'cancelled'
    ORDER BY m.name`).all(programId);
}

module.exports = {
  SCOPES, scopeLabel,
  AUDIENCES, audienceLabel, VISIBLE_SQL, visibleArgs, hasMbsPosition, canView, invitees, invite, uninvite, inviteCandidates,
  createProgram, updateProgram, setPoster, removePoster, posterOk, getPoster, POSTER_MAX, listPrograms, getProgram, getRegistration, isFull, register, cancelRegistration,
  checkIn, manualCheckIn, attendCandidates, addAttendees, awardPoints, pointsBalance, pointsThisYear, pointsPastYears, pointsHistory, myRegistrations, attendees,
};
