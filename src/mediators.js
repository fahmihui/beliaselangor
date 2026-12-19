// Mediator MBS Daerah: a Setiausaha (SU) or Penolong SU of an MBS Daerah whom the superadmin
// (members.role = 'admin') appoints to run programs for that daerah only.
// A mediator keeps role 'member'; the appointment lives in district_mediators.
// Access also needs the SU jawatan to still be on their profile, so dropping
// the jawatan ends the access without anyone having to remember.
const { UserError } = require('./errors');

// Jawatan that qualify (person 2026-12-19): Setiausaha and Penolong Setiausaha.
const SU_POSITIONS = ['setiausaha', 'penolong-setiausaha'];
const IN_SU = `IN ('${SU_POSITIONS.join("','")}')`;

// Members who hold Setiausaha or Penolong Setiausaha of an MBS Daerah, with any current appointment.
function candidates(db) {
  return db.prepare(`SELECT m.id, m.name, m.email, m.username, d.id AS district_id, d.code AS district_code, d.name AS district_name,
      dm.appointed_at, dm.district_id AS appointed_district_id,
      CASE WHEN MAX(p.position = 'setiausaha') THEN 'Setiausaha' ELSE 'Penolong Setiausaha' END AS su_title
    FROM member_positions p JOIN members m ON m.id = p.member_id JOIN districts d ON d.id = p.district_id
    LEFT JOIN district_mediators dm ON dm.member_id = m.id
    WHERE p.position ${IN_SU} AND m.deleted_at IS NULL AND m.role = 'member'
    GROUP BY m.id, d.id ORDER BY d.name, m.name`).all();
}

// Current appointments, flagging those whose SU jawatan has since gone.
function list(db) {
  return db.prepare(`SELECT dm.member_id, dm.appointed_at, m.name, m.email, d.name AS district_name, d.code AS district_code, a.name AS appointed_by_name,
      EXISTS (SELECT 1 FROM member_positions p WHERE p.member_id = dm.member_id AND p.position ${IN_SU} AND p.district_id = dm.district_id) AS still_su
    FROM district_mediators dm JOIN members m ON m.id = dm.member_id JOIN districts d ON d.id = dm.district_id
    LEFT JOIN members a ON a.id = dm.appointed_by
    WHERE m.deleted_at IS NULL ORDER BY d.name, m.name`).all();
}

function appoint(db, memberId, districtCode, byId) {
  const d = db.prepare('SELECT id, name FROM districts WHERE code = ?').get(String(districtCode || ''));
  if (!d) throw new UserError('Daerah tidak sah.');
  const m = db.prepare(`SELECT id, role FROM members WHERE id = ? AND deleted_at IS NULL`).get(Number(memberId));
  if (!m) throw new UserError('Ahli tidak dijumpai.');
  if (m.role === 'admin') throw new UserError('Admin sudah ada semua akses.');
  const su = db.prepare(`SELECT 1 FROM member_positions WHERE member_id = ? AND position ${IN_SU} AND district_id = ?`).get(m.id, d.id);
  if (!su) throw new UserError(`Hanya Setiausaha atau Penolong Setiausaha MBS Daerah ${d.name} boleh dilantik sebagai Mediator untuk daerah ini.`);
  db.prepare(`INSERT INTO district_mediators (member_id, district_id, appointed_by) VALUES (?,?,?)
    ON CONFLICT(member_id) DO UPDATE SET district_id = excluded.district_id, appointed_by = excluded.appointed_by, appointed_at = datetime('now')`)
    .run(m.id, d.id, byId);
}

function remove(db, memberId) {
  const r = db.prepare('DELETE FROM district_mediators WHERE member_id = ?').run(Number(memberId));
  if (!r.changes) throw new UserError('Ahli ini bukan Mediator.');
}

// The daerah a member may manage, or null. Only for non-admins.
function districtFor(db, memberId) {
  return db.prepare(`SELECT d.id, d.code, d.name FROM district_mediators dm JOIN districts d ON d.id = dm.district_id
    WHERE dm.member_id = ? AND EXISTS (SELECT 1 FROM member_positions p WHERE p.member_id = dm.member_id AND p.position ${IN_SU} AND p.district_id = dm.district_id)`)
    .get(memberId) || null;
}

module.exports = { SU_POSITIONS, candidates, list, appoint, remove, districtFor };
