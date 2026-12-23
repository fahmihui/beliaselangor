const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const svc = require('../src/programs');
const forum = require('../src/forum');
const rewards = require('../src/rewards');
const rules = require('../src/points-rules');
const board = require('../src/leaderboard');
const { createApp } = require('../src/app');

let ic = 900;
function member(db, name, role = 'member') {
  const p = members.parseProfile(db, { ic: `0101011${String(ic++).padStart(5, '0')}`, gender: 'P', district: 'sepang', consent: '1' }, { requireConsent: true });
  return auth.createMember(db, { name, email: `${name.toLowerCase()}@x.my`, password: 'password1', role }, p);
}
const ok = async () => ({ decision: 'approve', labels: [], reason: 'OK', model: 'fake' });
const at = (iso, fn) => { mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) }); return Promise.resolve().then(fn).finally(() => mock.timers.reset()); };
const prog = (o) => ({ title: 'P', starts_at: '2027-02-01T09:00:00+08:00', ends_at: '2027-02-01T12:00:00+08:00', ...o });
const dated = (db, id, delta, when) => {
  svc.awardPoints(db, id, delta, 'ujian', 'adjustment', `${id}:${when}`);
  db.prepare('UPDATE points_ledger SET created_at = ? WHERE source_id = ?').run(when, `${id}:${when}`);
};

test('forum rates switch at midnight Malaysia time on 1 January 2027', () => {
  assert.equal(rules.forumRates(Date.parse('2026-12-31T15:59:59Z')).topic, 10);
  const r = rules.forumRates(Date.parse('2026-12-31T16:00:00Z'));
  assert.deepEqual([r.topic, r.topicMonthlyCap, r.active, r.activeRepliers, r.shortlisted, r.approvedFounder, r.approvedTeam, r.completedFounder, r.completedTeam], [1, 3, 5, 5, 10, 30, 5, 50, 15]);
});

test('program points follow the Kategori Mata from 2027; 2026 programs keep typed points', () => {
  const db = openDb(':memory:');
  const want = { antarabangsa: 30, kebangsaan: 20, negeri: 10, daerah: 5, 'jemputan-luar': 3, dalaman: 10 };
  for (const [code, pts] of Object.entries(want)) {
    const p = svc.getProgram(db, svc.createProgram(db, prog({ points_level: code, points: 999 }), null, { requireLevel: true }));
    assert.deepEqual([p.points_level, p.points], [code, pts]);
  }
  assert.throws(() => svc.createProgram(db, prog({ points: 50 }), null, { requireLevel: true }), /Kategori Mata/);
  const old = svc.getProgram(db, svc.createProgram(db, prog({ starts_at: '2026-12-31T23:00:00+08:00', points: 15, points_level: 'antarabangsa' }), null, { requireLevel: true }));
  assert.deepEqual([old.points_level, old.points], [null, 15]);
});

test('a topic in 2027 pays 1, and a step paid in 2026 still shows and keeps its 2026 points', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'Aina'), admin = member(db, 'Admin', 'admin');
  const t = await at('2026-12-20T04:00:00Z', () => forum.createThread(db, a, { category: 'umum', title: 'Lama', body: 'x' }, ok));
  assert.equal(svc.pointsBalance(db, a), 10);
  await at('2027-01-05T04:00:00Z', async () => {
    const ini = rewards.propose(db, a, t.threadId, { objective: 'y' });
    rewards.advance(db, ini, admin, 'shortlist');
    assert.equal(svc.pointsBalance(db, a), 20, '10 paid in 2026 + 10 for the 2027 shortlist');
    assert.deepEqual(rewards.pathFor(db, t.threadId).map((s) => [s.points, s.done]), [[10, true], [5, false], [10, true], [30, false], [50, false]]);
    const b = member(db, 'Baru');
    await forum.createThread(db, b, { category: 'umum', title: 'Baru', body: 'z' }, ok);
    assert.equal(svc.pointsBalance(db, b), 1);
  });
});

test('the count starts at 0 in 2027 and 2026 stays on record', () => {
  const db = openDb(':memory:');
  const a = member(db, 'Aina');
  dated(db, a, 40, '2026-12-31 15:59:59');
  dated(db, a, 5, '2026-12-31 16:00:00'); // 1 Jan 2027, 12:00 am MYT
  const start = board.yearStart({ now: new Date('2027-01-02T00:00:00Z'), configured: '' });
  assert.equal(svc.pointsThisYear(db, a, start), 5);
  assert.deepEqual(svc.pointsPastYears(db, a, start).map((y) => ({ ...y })), [{ year: '2026', points: 40 }]);
  assert.equal(svc.pointsBalance(db, a), 45, 'no row is deleted');
  const y = board.pastYear('2026', new Date('2027-01-02T00:00:00Z'));
  assert.deepEqual(board.standings(db, y).map((r) => r.points), [40]);
  assert.equal(board.pastYear('2026', new Date('2026-12-30T00:00:00Z')), null, 'not before the year is over');
  assert.equal(board.pastYear('x'), null);
});

test('HTTP: 2027 program form needs a Kategori Mata; admin list flags programs without one', async () => {
  const db = openDb(':memory:');
  member(db, 'Admin', 'admin');
  svc.createProgram(db, prog({ title: 'Sedia ada', points: 25 }));
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ email: 'admin@x.my', password: 'password1' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    assert.match(await (await fetch(`${base}/admin/program/baru`, { headers: { cookie } })).text(), /termasuk mesyuarat. Program besar seperti HBN ikut peringkatnya/);
    const send = (o) => fetch(`${base}/admin/program/baru`, { method: 'POST', redirect: 'manual', headers: { cookie },
      body: new URLSearchParams({ title: 'Baru', starts_at: '2027-03-01T09:00', ends_at: '2027-03-01T12:00', points: '10', ...o }) });
    r = await send({});
    assert.equal(r.status, 400);
    assert.match(await r.text(), /Sila pilih Kategori Mata/);
    assert.equal((await send({ points_level: 'jemputan-luar' })).status, 302);
    assert.match(await (await fetch(`${base}/admin`, { headers: { cookie } })).text(), /Sedia ada[\s\S]*Pilih Kategori Mata/);
    assert.match(await (await fetch(`${base}/program/baru`)).text(), /Jemputan Luar, menjadi Wakil MBS[\s\S]*\+3 mata bila hadir/);
  } finally { server.close(); }
});
