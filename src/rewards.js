// Mata Belia for forum topics and the initiatives that grow out of them.
//
// The path ("Dari Idea ke Inisiatif"):
//   1. Topik baru diluluskan          +10   (max 3 topics a month)
//   2. Topik aktif: 5 ahli lain balas  +40
//   3. Cadangan inisiatif disenarai pendek oleh MBS   +100 pengasas
//   4. Inisiatif diluluskan MBS        +300 pengasas, +50 setiap ahli pasukan
//   5. Inisiatif dilaksanakan (program berjalan, kehadiran QR)
//                                      +500 pengasas, +150 setiap ahli pasukan
// Rates are proposals sized against the draft points catalogue (half-day
// programme 50, AJK 300, national representation 500). Every award is a
// ledger row with a unique source, so nothing can be paid twice.
const { tx } = require('./db');
const { UserError } = require('./errors');
const svc = require('./programs');

const RATES = {
  topic: 10,
  topicMonthlyCap: 3,
  active: 40,
  activeRepliers: 5,
  shortlisted: 100,
  approvedFounder: 300,
  approvedTeam: 50,
  completedFounder: 500,
  completedTeam: 150,
  completedMinAttendees: 10, // programme must have at least this many QR check-ins
  teamMax: 10,
};

const STAGES = {
  proposed: 'Cadangan', shortlisted: 'Disenarai pendek', approved: 'Diluluskan',
  completed: 'Dilaksanakan', declined: 'Tidak diteruskan',
};

const award = (db, memberId, delta, reason, type, id, by = null) =>
  svc.awardPoints(db, memberId, delta, reason, type, String(id), by);

// ---------- Topic points ----------

// Called when a thread's first post becomes public.
function onTopicApproved(db, threadId) {
  const t = db.prepare('SELECT * FROM forum_threads WHERE id = ?').get(threadId);
  if (!t) return;
  const thisMonth = db.prepare(`SELECT COUNT(*) AS n FROM points_ledger WHERE member_id = ? AND source_type = 'forum_topic'
    AND delta > 0 AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`).get(t.member_id).n;
  if (thisMonth >= RATES.topicMonthlyCap) return;
  award(db, t.member_id, RATES.topic, `Topik forum: ${t.title}`, 'forum_topic', threadId);
}

// Called when an admin removes a thread's first post: take back what it earned.
function onTopicRemoved(db, threadId) {
  for (const type of ['forum_topic', 'forum_active']) {
    const row = db.prepare('SELECT * FROM points_ledger WHERE source_type = ? AND source_id = ?').get(type, String(threadId));
    if (row) award(db, row.member_id, -row.delta, `Ditarik balik: ${row.reason}`, `${type}_reversal`, threadId);
  }
}

// Called when a reply becomes public. Distinct members with a complete
// profile, other than the author, count; the author's own replies don't.
function onReplyApproved(db, threadId) {
  const t = db.prepare('SELECT * FROM forum_threads WHERE id = ?').get(threadId);
  const n = db.prepare(`SELECT COUNT(DISTINCT p.member_id) AS n FROM forum_posts p JOIN members m ON m.id = p.member_id
    WHERE p.thread_id = ? AND p.status = 'approved' AND p.member_id != ? AND m.ic_hash IS NOT NULL
      AND p.id != (SELECT MIN(id) FROM forum_posts WHERE thread_id = ?)`).get(threadId, t.member_id, threadId).n;
  if (n >= RATES.activeRepliers) award(db, t.member_id, RATES.active, `Topik aktif: ${t.title}`, 'forum_active', threadId);
}

// ---------- Initiatives ----------

function getInitiative(db, id) {
  const i = db.prepare(`SELECT i.*, m.name AS founder, d.name AS district_name, t.title AS thread_title,
      p.title AS program_title, p.slug AS program_slug
    FROM initiatives i JOIN members m ON m.id = i.founder_id LEFT JOIN districts d ON d.id = i.district_id
    JOIN forum_threads t ON t.id = i.thread_id LEFT JOIN programs p ON p.id = i.program_id WHERE i.id = ?`).get(id);
  if (!i) return null;
  i.team = db.prepare(`SELECT im.*, m.name FROM initiative_members im JOIN members m ON m.id = im.member_id
    WHERE im.initiative_id = ? ORDER BY im.role DESC, im.joined_at`).all(id);
  return i;
}

const initiativeForThread = (db, threadId) => db.prepare('SELECT * FROM initiatives WHERE thread_id = ?').get(threadId) || null;

function listInitiatives(db, { stages = null } = {}) {
  const where = stages ? `WHERE i.stage IN (${stages.map(() => '?').join(',')})` : '';
  return db.prepare(`SELECT i.*, m.name AS founder, d.name AS district_name,
      (SELECT COUNT(*) FROM initiative_members im WHERE im.initiative_id = i.id) AS team_size
    FROM initiatives i JOIN members m ON m.id = i.founder_id LEFT JOIN districts d ON d.id = i.district_id
    ${where} ORDER BY CASE i.stage WHEN 'proposed' THEN 0 WHEN 'shortlisted' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END, i.updated_at DESC`)
    .all(...(stages || []));
}

const clip = (v, n) => String(v ?? '').trim().slice(0, n);

// The topic's author turns a public topic into an initiative proposal.
function propose(db, memberId, threadId, f) {
  const t = db.prepare(`SELECT t.*, (SELECT status FROM forum_posts WHERE id = (SELECT MIN(id) FROM forum_posts WHERE thread_id = t.id)) AS first_status
    FROM forum_threads t WHERE t.id = ?`).get(threadId);
  if (!t || t.first_status !== 'approved') throw new UserError('Topik tidak dijumpai.');
  if (t.member_id !== memberId) throw new UserError('Hanya penulis topik boleh mencadangkan inisiatif.');
  if (initiativeForThread(db, threadId)) throw new UserError('Topik ini sudah ada cadangan inisiatif.');
  const title = clip(f.title || t.title, 150);
  const objective = clip(f.objective, 2000);
  if (!objective) throw new UserError('Sila nyatakan objektif inisiatif.');
  const district = f.district ? db.prepare('SELECT id FROM districts WHERE code = ?').get(String(f.district))?.id ?? null : null;
  const budget = f.budget === '' || f.budget == null ? null : Math.max(0, Math.round(Number(f.budget)));
  if (Number.isNaN(budget)) throw new UserError('Anggaran bajet mesti nombor.');
  return tx(db, () => {
    const r = db.prepare(`INSERT INTO initiatives (thread_id, founder_id, title, objective, target_group, district_id, budget_estimate, help_needed)
      VALUES (?,?,?,?,?,?,?,?)`).run(threadId, memberId, title, objective, clip(f.target_group, 200), district, budget, clip(f.help_needed, 1000));
    const id = Number(r.lastInsertRowid);
    db.prepare(`INSERT INTO initiative_members (initiative_id, member_id, role) VALUES (?,?,'founder')`).run(id, memberId);
    return id;
  });
}

function join(db, initiativeId, memberId) {
  const i = getInitiative(db, initiativeId);
  if (!i || !['proposed', 'shortlisted', 'approved'].includes(i.stage)) throw new UserError('Inisiatif ini tidak menerima ahli pasukan.');
  if (i.team.some((m) => m.member_id === memberId)) return;
  if (i.team.length >= RATES.teamMax) throw new UserError('Pasukan sudah penuh.');
  db.prepare(`INSERT INTO initiative_members (initiative_id, member_id, role) VALUES (?,?,'team')`).run(initiativeId, memberId);
}

function leave(db, initiativeId, memberId) {
  db.prepare(`DELETE FROM initiative_members WHERE initiative_id = ? AND member_id = ? AND role = 'team'`).run(initiativeId, memberId);
}

// Admin moves an initiative along. Points are paid at each step.
// An admin can't decide on an initiative they founded or are in the team of.
function advance(db, initiativeId, adminId, action, { programId = null, note = '' } = {}) {
  const i = getInitiative(db, initiativeId);
  if (!i) throw new UserError('Inisiatif tidak dijumpai.');
  if (i.team.some((m) => m.member_id === adminId)) throw new UserError('Anda tidak boleh meluluskan inisiatif yang anda sertai. Minta pentadbir lain.');
  const allowed = { shortlist: ['proposed'], approve: ['proposed', 'shortlisted'], complete: ['approved'], decline: ['proposed', 'shortlisted', 'approved'] };
  if (!allowed[action]?.includes(i.stage)) throw new UserError('Tindakan ini tidak sah untuk peringkat semasa.');

  return tx(db, () => {
    const set = (stage, extra = {}) => db.prepare(`UPDATE initiatives SET stage = ?, decided_by = ?, note = ?, program_id = COALESCE(?, program_id),
        updated_at = datetime('now') WHERE id = ?`).run(stage, adminId, clip(note, 500) || null, extra.programId ?? null, i.id);
    const team = i.team.filter((m) => m.role === 'team');
    if (action === 'shortlist') {
      set('shortlisted');
      award(db, i.founder_id, RATES.shortlisted, `Inisiatif disenarai pendek: ${i.title}`, 'initiative_shortlisted', i.id, adminId);
    } else if (action === 'approve') {
      set('approved');
      // Approving straight from 'proposed' also pays the shortlist step.
      award(db, i.founder_id, RATES.shortlisted, `Inisiatif disenarai pendek: ${i.title}`, 'initiative_shortlisted', i.id, adminId);
      award(db, i.founder_id, RATES.approvedFounder, `Inisiatif diluluskan: ${i.title}`, 'initiative_approved', `${i.id}:${i.founder_id}`, adminId);
      for (const m of team) award(db, m.member_id, RATES.approvedTeam, `Pasukan inisiatif diluluskan: ${i.title}`, 'initiative_approved', `${i.id}:${m.member_id}`, adminId);
    } else if (action === 'complete') {
      const p = programId && svc.getProgram(db, Number(programId));
      if (!p) throw new UserError('Sila pilih program yang melaksanakan inisiatif ini.');
      const attended = db.prepare(`SELECT COUNT(*) AS n FROM registrations WHERE program_id = ? AND status = 'attended'`).get(p.id).n;
      if (attended < RATES.completedMinAttendees) {
        throw new UserError(`Program perlu sekurang-kurangnya ${RATES.completedMinAttendees} kehadiran QR (kini ${attended}).`);
      }
      set('completed', { programId: p.id });
      award(db, i.founder_id, RATES.completedFounder, `Inisiatif dilaksanakan: ${i.title}`, 'initiative_completed', `${i.id}:${i.founder_id}`, adminId);
      for (const m of team) award(db, m.member_id, RATES.completedTeam, `Pasukan inisiatif dilaksanakan: ${i.title}`, 'initiative_completed', `${i.id}:${m.member_id}`, adminId);
    } else {
      set('declined');
    }
  });
}

// Points a member has earned (or can still earn) on one initiative, for the tracker.
function pathFor(db, threadId) {
  const t = db.prepare('SELECT member_id FROM forum_threads WHERE id = ?').get(threadId);
  const has = (type, id) => !!db.prepare('SELECT 1 FROM points_ledger WHERE source_type = ? AND source_id = ? AND delta > 0').get(type, String(id));
  const i = initiativeForThread(db, threadId);
  return [
    { label: 'Topik diluluskan', points: RATES.topic, done: has('forum_topic', threadId) },
    { label: `Topik aktif (${RATES.activeRepliers} ahli lain membalas)`, points: RATES.active, done: has('forum_active', threadId) },
    { label: 'Cadangan inisiatif disenarai pendek', points: RATES.shortlisted, done: !!i && has('initiative_shortlisted', i.id) },
    { label: 'Inisiatif diluluskan MBS', points: RATES.approvedFounder, done: !!i && has('initiative_approved', `${i.id}:${t.member_id}`) },
    { label: 'Inisiatif dilaksanakan', points: RATES.completedFounder, done: !!i && has('initiative_completed', `${i.id}:${t.member_id}`) },
  ];
}

module.exports = {
  RATES, STAGES, onTopicApproved, onTopicRemoved, onReplyApproved, getInitiative, initiativeForThread, listInitiatives,
  propose, join, leave, advance, pathFor,
};
