// Mediator: a member whom the admin (members.role = 'admin') appoints to run
// programs for one scope only:
//  - an MBS Daerah: its Setiausaha or Penolong Setiausaha (district_id = that daerah)
//  - peringkat negeri: the MBS Penolong Setiausaha Agung or Ketua Penerangan
//    (district_id NULL = every program, negeri and all daerah; person 2026-12-19)
// A mediator keeps role 'member'; the appointment lives in district_mediators.
// Access also needs the qualifying jawatan to still be on their profile, so
// dropping the jawatan ends the access without anyone having to remember.
const { UserError } = require('./errors');
const { MBS_NAME } = require('./members');

// Jawatan that qualify (person 2026-12-19).
const DAERAH_POSITIONS = ['setiausaha', 'penolong-setiausaha'];
// 'penolong-setiausaha' at MBS level is read as Penolong Setiausaha Agung, for
// members who picked it before the "Agung" option existed.
const NEGERI_POSITIONS = ['penolong-setiausaha-agung', 'penolong-setiausaha', 'ketua-penerangan'];
const inList = (l) => `IN ('${l.join("','")}')`;
const NEGERI = 'negeri';

// SQL: member_positions row p qualifies for an appointment with district_id = col.
const QUALIFIES = (col) => `((${col} IS NOT NULL AND p.district_id = ${col} AND p.position ${inList(DAERAH_POSITIONS)})
  OR (${col} IS NULL AND p.district_id IS NULL AND p.affiliate_id IS NULL AND p.org_other = '${MBS_NAME}' AND p.position ${inList(NEGERI_POSITIONS)}))`;

const TITLE = { setiausaha: 'Setiausaha', 'penolong-setiausaha': 'Penolong Setiausaha',
  'penolong-setiausaha-agung': 'Penolong Setiausaha Agung', 'ketua-penerangan': 'Ketua Penerangan' };
const scopeName = (districtName) => (districtName ? `MBS Daerah ${districtName}` : 'Pentadbir Negeri (semua program)');

// Members who can be appointed, one row per scope they qualify for.
function candidates(db) {
  const rows = db.prepare(`SELECT m.id, m.name, m.email, p.position, p.district_id, d.code AS district_code, d.name AS district_name,
      dm.appointed_at, dm.member_id IS NOT NULL AS appointed, dm.district_id AS appointed_district_id
    FROM member_positions p JOIN members m ON m.id = p.member_id LEFT JOIN districts d ON d.id = p.district_id
    LEFT JOIN district_mediators dm ON dm.member_id = m.id
    WHERE m.deleted_at IS NULL AND m.role = 'member' AND ${QUALIFIES('p.district_id')}
    ORDER BY d.name IS NOT NULL, d.name, m.name`).all();
  const out = new Map();
  for (const r of rows) {
    const key = `${r.id}:${r.district_id ?? NEGERI}`;
    const negeri = r.district_id == null;
    const title = negeri && r.position === 'penolong-setiausaha' ? TITLE['penolong-setiausaha-agung'] : TITLE[r.position];
    const prev = out.get(key);
    if (prev) { if (!prev.su_title.includes(title)) prev.su_title += `, ${title}`; continue; }
    out.set(key, { ...r, scope: negeri ? NEGERI : r.district_code, scope_name: scopeName(r.district_name), su_title: title,
      current: !!r.appointed && (r.appointed_district_id ?? null) === (r.district_id ?? null) });
  }
  return [...out.values()];
}

// Current appointments, flagging those whose jawatan has since gone.
function list(db) {
  return db.prepare(`SELECT dm.member_id, dm.appointed_at, dm.district_id, m.name, m.email, d.name AS district_name, a.name AS appointed_by_name,
      EXISTS (SELECT 1 FROM member_positions p WHERE p.member_id = dm.member_id AND ${QUALIFIES('dm.district_id')}) AS still_su
    FROM district_mediators dm JOIN members m ON m.id = dm.member_id LEFT JOIN districts d ON d.id = dm.district_id
    LEFT JOIN members a ON a.id = dm.appointed_by
    WHERE m.deleted_at IS NULL ORDER BY d.name IS NOT NULL, d.name, m.name`).all()
    .map((r) => ({ ...r, scope_name: scopeName(r.district_name) }));
}

// scope: a district code, or 'negeri'.
function appoint(db, memberId, scope, byId) {
  scope = String(scope || '');
  const d = scope === NEGERI ? null : db.prepare('SELECT id, name FROM districts WHERE code = ?').get(scope);
  if (scope !== NEGERI && !d) throw new UserError('Daerah tidak sah.');
  const m = db.prepare(`SELECT id, role FROM members WHERE id = ? AND deleted_at IS NULL`).get(Number(memberId));
  if (!m) throw new UserError('Ahli tidak dijumpai.');
  if (m.role === 'admin') throw new UserError('Admin sudah ada semua akses.');
  const districtId = d ? d.id : null;
  const ok = db.prepare(`SELECT 1 FROM member_positions p WHERE p.member_id = ? AND ${QUALIFIES('?')}`).get(m.id, districtId, districtId, districtId);
  if (!ok) {
    throw new UserError(d
      ? `Hanya Setiausaha atau Penolong Setiausaha MBS Daerah ${d.name} boleh dilantik sebagai Mediator untuk daerah ini.`
      : 'Hanya Penolong Setiausaha Agung atau Ketua Penerangan MBS boleh dilantik sebagai Mediator peringkat negeri.');
  }
  db.prepare(`INSERT INTO district_mediators (member_id, district_id, appointed_by) VALUES (?,?,?)
    ON CONFLICT(member_id) DO UPDATE SET district_id = excluded.district_id, appointed_by = excluded.appointed_by, appointed_at = datetime('now')`)
    .run(m.id, districtId, byId);
}

function remove(db, memberId) {
  const r = db.prepare('DELETE FROM district_mediators WHERE member_id = ?').run(Number(memberId));
  if (!r.changes) throw new UserError('Ahli ini bukan Mediator.');
}

// The scope a member may manage, or null: { id (district id, null = negeri), code, name, label }.
function districtFor(db, memberId) {
  const r = db.prepare(`SELECT dm.district_id AS id, d.code, d.name FROM district_mediators dm LEFT JOIN districts d ON d.id = dm.district_id
    WHERE dm.member_id = ? AND EXISTS (SELECT 1 FROM member_positions p WHERE p.member_id = dm.member_id AND ${QUALIFIES('dm.district_id')})`).get(memberId);
  if (!r) return null;
  return r.id == null ? { id: null, code: '', name: 'Negeri', label: 'Pentadbir Negeri', option: 'Negeri (semua daerah)' }
    : { id: r.id, code: r.code, name: r.name, label: `MBS Daerah ${r.name}`, option: `Daerah ${r.name}` };
}

module.exports = { DAERAH_POSITIONS, NEGERI_POSITIONS, NEGERI, candidates, list, appoint, remove, districtFor };
