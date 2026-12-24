const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const forum = require('../src/forum');
const svc = require('../src/programs');
const buletin = require('../src/newsletter');

const approve = async () => ({ decision: 'approve', labels: [], reason: '', model: 'test' });
let n = 0;
function signup(db, name, extra = {}) {
  const p = members.parseProfile(db, { gender: 'L', district: 'gombak', consent: '1',
    ic: `0203151${String(++n).padStart(5, '0')}`, ...extra }, { requireConsent: true });
  return auth.createMember(db, { name, email: `${name.toLowerCase()}@x.my`, password: 'password1' }, p);
}
// Every value in every table, to prove a string is gone from the database.
function dump(db) {
  return db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    .map(({ name }) => JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all())).join('\n');
}

// Zulkarnain was introduced by Aiman, started a topic, got a newsletter that
// failed, was the test address of another and asked for a password reset.
async function setup() {
  const db = openDb(':memory:');
  const aiman = signup(db, 'Aiman');
  db.prepare("UPDATE members SET username = 'aiman' WHERE id = ?").run(aiman);
  const z = signup(db, 'Zulkarnain', { referral_source: 'ahli', referral_username: 'aiman' });
  const own = await forum.createThread(db, z, { category: 'umum', title: 'Rahsia Zul', body: 'Isi pertama' }, approve);
  const other = await forum.createThread(db, aiman, { category: 'umum', title: 'Topik Aiman', body: 'Isi kedua' }, approve);
  const issue = buletin.createIssue(db, { month: '2026-12' });
  buletin.queueIssue(db, issue, { base: 'https://contoh.my' });
  db.prepare("UPDATE newsletter_sends SET status = 'retry', error = '550 zulkarnain@x.my unknown' WHERE member_id = ?").run(z);
  buletin.logTest(db, issue, 'Zulkarnain@x.my');
  const reset = db.prepare(`INSERT INTO password_resets (member_id, channel, handle, secret_hash, ip, created_at, expires_at)
    VALUES (?, 'email', ?, 'h', ?, '2026-12-01', '2026-12-02')`);
  reset.run(z, 'hz', '203.0.113.7');
  reset.run(aiman, 'ha', '203.0.113.8');
  return { db, aiman, z, own, other, issue };
}

function assertClean({ db, aiman, z, own, other, issue }, before) {
  const all = dump(db);
  for (const s of ['zulkarnain', 'rahsia zul', '203.0.113.7']) assert.ok(!all.toLowerCase().includes(s), `${s} is gone`);
  // Counts and points are unchanged, and the other member is untouched.
  assert.equal(svc.pointsBalance(db, aiman), before.aiman);
  assert.equal(svc.pointsBalance(db, z), before.z);
  assert.equal(buletin.progress(db, issue).total, 2);
  assert.equal(forum.getThread(db, other.threadId).title, 'Topik Aiman');
  assert.equal(forum.getThread(db, own.threadId).public, 0);
  assert.ok(all.includes('aiman@x.my') && all.includes('203.0.113.8') && all.includes('Topik forum: Topik Aiman'));
}
const points = ({ db, aiman, z }) => ({ aiman: svc.pointsBalance(db, aiman), z: svc.pointsBalance(db, z) });

test('deleting an account leaves no name, e-mail, topic title or IP anywhere', async () => {
  const s = await setup();
  const before = points(s);
  assert.ok(before.aiman > 0 && before.z > 0);
  members.deleteAccount(s.db, s.z);
  assertClean(s, before);
  // The queued newsletter is skipped, not sent to an empty address.
  const sent = [];
  await buletin.sendBatch(s.db, { send: async (m) => { sent.push(m.to); }, base: 'https://contoh.my', gapMs: 0 });
  assert.deepEqual(sent, ['aiman@x.my']);
});

test('startup cleanup covers accounts deleted earlier, once, and leaves live members alone', async () => {
  const s = await setup();
  const before = points(s);
  assert.equal(members.cleanDeletedAccounts(s.db), 0, 'no deleted accounts yet');
  // As the old deleteAccount left it. The test newsletter row carried no member id.
  s.db.prepare("DELETE FROM newsletter_sends WHERE member_id IS NULL").run();
  s.db.prepare(`UPDATE members SET name = 'Ahli dipadam', email = 'dipadam-${s.z}@invalid', ic_hash = NULL, ic_enc = NULL,
    deleted_at = datetime('now') WHERE id = ?`).run(s.z);
  s.db.prepare("UPDATE forum_posts SET status = 'removed', body = '' WHERE member_id = ?").run(s.z);
  assert.match(dump(s.db), /Zulkarnain/, 'the old code left the name behind');
  assert.equal(members.cleanDeletedAccounts(s.db), 1);
  assertClean(s, before);
  assert.equal(members.cleanDeletedAccounts(s.db), 0, 'nothing left the second time');
});
