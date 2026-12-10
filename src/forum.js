// Community forum: categories, threads, replies, reports and the moderation
// queue. Every post is checked (src/moderation.js) before it is public.
const { tx } = require('./db');
const { UserError } = require('./errors');
const moderation = require('./moderation');
const rewards = require('./rewards');

const TITLE_MAX = 150;
const BODY_MAX = 5000;
const REPORTS_TO_HIDE = 3;          // member reports that hide an approved post until reviewed
const RATE = { perWindow: 5, windowMin: 10, perDay: 30 };

function listCategories(db) {
  return db.prepare(`SELECT c.*,
      (SELECT COUNT(*) FROM forum_threads t WHERE t.category_id = c.id AND ${PUBLIC_THREAD}) AS threads,
      (SELECT MAX(t.last_post_at) FROM forum_threads t WHERE t.category_id = c.id AND ${PUBLIC_THREAD}) AS last_post_at
    FROM forum_categories c ORDER BY c.sort`).all();
}

const getCategory = (db, code) => db.prepare('SELECT * FROM forum_categories WHERE code = ?').get(String(code)) || null;

// A thread is public while its first post is approved.
const FIRST_POST = '(SELECT MIN(id) FROM forum_posts fp WHERE fp.thread_id = t.id)';
const PUBLIC_THREAD = `(SELECT status FROM forum_posts WHERE id = ${FIRST_POST}) = 'approved'`;

function listThreads(db, { categoryId = null, limit = 50 } = {}) {
  return db.prepare(`SELECT t.*, m.name AS author, c.code AS category_code, c.name AS category_name,
      (SELECT COUNT(*) - 1 FROM forum_posts p WHERE p.thread_id = t.id AND p.status = 'approved') AS replies
    FROM forum_threads t JOIN members m ON m.id = t.member_id JOIN forum_categories c ON c.id = t.category_id
    WHERE ${PUBLIC_THREAD} ${categoryId ? 'AND t.category_id = ?' : ''}
    ORDER BY t.last_post_at DESC LIMIT ?`).all(...(categoryId ? [categoryId, limit] : [limit]));
}

function getThread(db, id) {
  const t = db.prepare(`SELECT t.*, c.code AS category_code, c.name AS category_name, ${PUBLIC_THREAD} AS public,
      ${FIRST_POST} AS first_post_id
    FROM forum_threads t JOIN forum_categories c ON c.id = t.category_id WHERE t.id = ?`).get(id);
  return t || null;
}

// Posts a viewer may see: approved ones, plus their own hidden ones (so they
// know it is under review), plus everything for admins.
function threadPosts(db, threadId, viewer) {
  const isAdmin = viewer?.role === 'admin';
  return db.prepare(`SELECT p.*, m.name AS author, d.name AS district_name,
      (SELECT COUNT(*) FROM forum_reports r WHERE r.post_id = p.id) AS reports
    FROM forum_posts p JOIN members m ON m.id = p.member_id LEFT JOIN districts d ON d.id = m.district_id
    WHERE p.thread_id = ? AND (p.status = 'approved' OR ? OR (p.member_id = ? AND p.status != 'removed'))
    ORDER BY p.id`).all(threadId, isAdmin ? 1 : 0, viewer?.id ?? -1);
}

function cleanText(s, max, what) {
  const v = String(s ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  if (!v) throw new UserError(`Sila isi ${what}.`);
  if (v.length > max) throw new UserError(`${what[0].toUpperCase()}${what.slice(1)} terlalu panjang (maksimum ${max} aksara).`);
  return v;
}

function checkRate(db, memberId, nowMs = Date.now()) {
  const since = (min) => new Date(nowMs - min * 60e3).toISOString().replace('T', ' ').slice(0, 19);
  const count = (min) => db.prepare('SELECT COUNT(*) AS n FROM forum_posts WHERE member_id = ? AND created_at >= ?').get(memberId, since(min)).n;
  if (count(RATE.windowMin) >= RATE.perWindow) throw new UserError('Anda menghantar terlalu kerap. Cuba lagi dalam beberapa minit.');
  if (count(24 * 60) >= RATE.perDay) throw new UserError('Had hantaran harian telah dicapai. Cuba lagi esok.');
}

async function createThread(db, memberId, { category, title, body }, moderator = moderation.moderate) {
  const cat = getCategory(db, category);
  if (!cat) throw new UserError('Sila pilih kategori.');
  title = cleanText(title, TITLE_MAX, 'tajuk');
  body = cleanText(body, BODY_MAX, 'mesej');
  checkRate(db, memberId);
  const { threadId, postId } = tx(db, () => {
    const t = db.prepare('INSERT INTO forum_threads (category_id, member_id, title) VALUES (?,?,?)').run(cat.id, memberId, title);
    const threadId = Number(t.lastInsertRowid);
    const p = db.prepare('INSERT INTO forum_posts (thread_id, member_id, body) VALUES (?,?,?)').run(threadId, memberId, body);
    return { threadId, postId: Number(p.lastInsertRowid) };
  });
  const status = await applyModeration(db, postId, moderator);
  return { threadId, postId, status };
}

async function reply(db, memberId, threadId, body, moderator = moderation.moderate) {
  const t = getThread(db, threadId);
  if (!t || !t.public) throw new UserError('Topik tidak dijumpai.');
  if (t.locked) throw new UserError('Topik ini telah dikunci.');
  body = cleanText(body, BODY_MAX, 'mesej');
  checkRate(db, memberId);
  const postId = Number(db.prepare('INSERT INTO forum_posts (thread_id, member_id, body) VALUES (?,?,?)')
    .run(threadId, memberId, body).lastInsertRowid);
  const status = await applyModeration(db, postId, moderator);
  return { postId, status };
}

// Run the checks on one post and store the verdict. Returns the new status.
async function applyModeration(db, postId, moderator = moderation.moderate) {
  const p = db.prepare(`SELECT p.*, t.title, (p.id = (SELECT MIN(id) FROM forum_posts WHERE thread_id = p.thread_id)) AS is_first
    FROM forum_posts p JOIN forum_threads t ON t.id = p.thread_id WHERE p.id = ?`).get(postId);
  if (!p || p.status !== 'pending') return p?.status;
  const recent = db.prepare(`SELECT body FROM forum_posts WHERE member_id = ? AND id != ? AND created_at >= datetime('now','-1 day')`)
    .all(p.member_id, p.id).map((r) => r.body);
  const verdict = moderation.precheck(p.body, recent) || await moderator({ title: p.is_first ? p.title : '', body: p.body });
  const status = verdict.decision === 'approve' ? 'approved' : verdict.decision === 'flag' ? 'flagged' : 'pending';
  // Only write if nobody (e.g. an admin) decided while the check was running.
  db.prepare(`UPDATE forum_posts SET status = ?, mod_by = ?, mod_labels = ?, mod_reason = ?, mod_attempts = mod_attempts + 1,
      moderated_at = datetime('now') WHERE id = ? AND status = 'pending'`)
    .run(status, verdict.model, verdict.labels.join(','), verdict.reason, p.id);
  if (status === 'approved') onApproved(db, p.thread_id, p.is_first);
  return status;
}

function onApproved(db, threadId, isFirst) {
  db.prepare(`UPDATE forum_threads SET last_post_at = datetime('now') WHERE id = ?`).run(threadId);
  if (isFirst) rewards.onTopicApproved(db, threadId);
  else rewards.onReplyApproved(db, threadId);
}

// Retry posts whose check could not run (no key, API down). Called on a timer.
async function sweepPending(db, moderator = moderation.moderate, { limit = 10, maxAttempts = 5 } = {}) {
  const ids = db.prepare(`SELECT id FROM forum_posts WHERE status = 'pending' AND mod_attempts < ?
    AND (moderated_at IS NULL OR moderated_at <= datetime('now', '-' || (mod_attempts * 2) || ' minutes'))
    ORDER BY id LIMIT ?`).all(maxAttempts, limit).map((r) => r.id);
  for (const id of ids) await applyModeration(db, id, moderator);
  return ids.length;
}

function report(db, postId, memberId, reason) {
  const p = db.prepare('SELECT * FROM forum_posts WHERE id = ?').get(postId);
  if (!p || p.status !== 'approved') throw new UserError('Hantaran tidak dijumpai.');
  if (p.member_id === memberId) throw new UserError('Anda tidak boleh melaporkan hantaran sendiri.');
  db.prepare('INSERT OR IGNORE INTO forum_reports (post_id, member_id, reason) VALUES (?,?,?)')
    .run(postId, memberId, String(reason || '').trim().slice(0, 200) || null);
  const n = db.prepare('SELECT COUNT(*) AS n FROM forum_reports WHERE post_id = ?').get(postId).n;
  // Posts an admin already approved by hand stay up; reports just show in the queue.
  if (n >= REPORTS_TO_HIDE && p.mod_by !== 'admin') {
    db.prepare(`UPDATE forum_posts SET status = 'flagged', mod_by = 'reports', mod_reason = ?, moderated_at = datetime('now')
      WHERE id = ? AND status = 'approved'`).run(`Dilaporkan oleh ${n} ahli.`, postId);
  }
  return n;
}

// Admin queue: hidden posts first, then public posts that members reported.
function moderationQueue(db) {
  return db.prepare(`SELECT p.*, t.title, t.id AS thread_id, m.name AS author, m.email AS author_email,
      (SELECT COUNT(*) FROM forum_reports r WHERE r.post_id = p.id) AS reports,
      (SELECT group_concat(COALESCE(r.reason, '-'), ' | ') FROM forum_reports r WHERE r.post_id = p.id) AS report_reasons
    FROM forum_posts p JOIN forum_threads t ON t.id = p.thread_id JOIN members m ON m.id = p.member_id
    WHERE p.status IN ('flagged','pending')
       OR (p.status = 'approved' AND p.mod_by != 'admin' AND EXISTS (SELECT 1 FROM forum_reports r WHERE r.post_id = p.id))
    ORDER BY CASE p.status WHEN 'flagged' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, p.id DESC LIMIT 200`).all();
}

function adminDecide(db, postId, adminId, action) {
  const status = { approve: 'approved', remove: 'removed' }[action];
  if (!status) throw new UserError('Tindakan tidak sah.');
  const p = db.prepare(`SELECT p.*, (p.id = (SELECT MIN(id) FROM forum_posts WHERE thread_id = p.thread_id)) AS is_first
    FROM forum_posts p WHERE p.id = ?`).get(postId);
  if (!p) throw new UserError('Hantaran tidak dijumpai.');
  tx(db, () => {
    db.prepare(`UPDATE forum_posts SET status = ?, mod_by = 'admin', reviewed_by = ?, moderated_at = datetime('now')
      WHERE id = ?`).run(status, adminId, postId);
    if (status === 'approved' && p.status !== 'approved') onApproved(db, p.thread_id, p.is_first);
    if (status === 'removed' && p.is_first) rewards.onTopicRemoved(db, p.thread_id);
  });
}

const pendingCount = (db) => db.prepare(`SELECT COUNT(*) AS n FROM forum_posts WHERE status IN ('flagged','pending')`).get().n;

module.exports = {
  TITLE_MAX, BODY_MAX, REPORTS_TO_HIDE, listCategories, getCategory, listThreads, getThread, threadPosts,
  createThread, reply, applyModeration, sweepPending, report, moderationQueue, adminDecide, pendingCount,
};
