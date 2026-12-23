const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const forum = require('../src/forum');
const rewards = require('../src/rewards');
const svc = require('../src/programs');
const { currentToken } = require('../src/checkin');
const { createApp } = require('../src/app');

const R = require('../src/points-rules').forumRates();
const ok = async () => ({ decision: 'approve', labels: [], reason: 'OK', model: 'fake' });
const hold = async () => ({ decision: 'flag', labels: ['spam'], reason: 'x', model: 'fake' });
let ic = 500;
function member(db, email, role = 'member') {
  const p = members.parseProfile(db, { ic: `9901011${String(ic++).padStart(5, '0')}`, gender: 'P', district: 'sepang', consent: '1' }, { requireConsent: true });
  return auth.createMember(db, { name: email.split('@')[0], email, password: 'password1', role }, p);
}
const bal = (db, id) => svc.pointsBalance(db, id);

test('topic points: paid on approval, capped monthly, not for held topics, taken back on removal', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my'), admin = member(db, 'admin@x.my', 'admin');
  const t1 = await forum.createThread(db, a, { category: 'umum', title: 'T1', body: 'satu' }, ok);
  assert.equal(bal(db, a), R.topic);
  const held = await forum.createThread(db, a, { category: 'umum', title: 'T2', body: 'dua' }, hold);
  assert.equal(bal(db, a), R.topic, 'held topic earns nothing');
  forum.adminDecide(db, held.postId, admin, 'approve');
  assert.equal(bal(db, a), 2 * R.topic, 'paid once an admin approves it');
  await forum.createThread(db, a, { category: 'umum', title: 'T3', body: 'tiga' }, ok);
  await forum.createThread(db, a, { category: 'umum', title: 'T4', body: 'empat' }, ok);
  assert.equal(bal(db, a), R.topicMonthlyCap * R.topic, 'monthly cap');
  forum.adminDecide(db, t1.postId, admin, 'remove');
  assert.equal(bal(db, a), (R.topicMonthlyCap - 1) * R.topic, 'removed topic is taken back');
});

test('active topic bonus needs 5 different other members', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my');
  const others = [1, 2, 3, 4, 5].map((n) => member(db, `m${n}@x.my`));
  const t = await forum.createThread(db, a, { category: 'umum', title: 'T', body: 'isi' }, ok);
  await forum.reply(db, a, t.threadId, 'balasan sendiri', ok);
  for (const [n, m] of others.slice(0, 4).entries()) {
    await forum.reply(db, m, t.threadId, `setuju ${n}`, ok);
    await forum.reply(db, m, t.threadId, `tambah ${n}`, ok);
  }
  assert.equal(bal(db, a), R.topic, '4 repliers is not enough, however many replies');
  await forum.reply(db, others[4], t.threadId, 'saya pun', ok);
  assert.equal(bal(db, a), R.topic + R.active);
  await forum.reply(db, member(db, 'm6@x.my'), t.threadId, 'lagi', ok);
  assert.equal(bal(db, a), R.topic + R.active, 'paid once');
});

test('initiative path pays founder and team at each stage, with checks', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my'), b = member(db, 'b@x.my'), c = member(db, 'c@x.my');
  const admin = member(db, 'admin@x.my', 'admin'), admin2 = member(db, 'admin2@x.my', 'admin');
  const t = await forum.createThread(db, a, { category: 'idea', title: 'Kem coding', body: 'idea' }, ok);
  assert.throws(() => rewards.propose(db, b, t.threadId, { objective: 'x' }), /penulis topik/);
  assert.throws(() => rewards.propose(db, a, t.threadId, { objective: '' }), /objektif/);
  const id = rewards.propose(db, a, t.threadId, { objective: 'Kem 2 hari', district: 'sepang', budget: '1500' });
  assert.throws(() => rewards.propose(db, a, t.threadId, { objective: 'lagi' }), /sudah ada/);
  rewards.join(db, id, b);
  rewards.join(db, id, admin2);
  const base = bal(db, a);

  assert.throws(() => rewards.advance(db, id, admin2, 'approve'), /sertai/, 'team member cannot approve');
  assert.throws(() => rewards.advance(db, id, admin, 'complete'), /tidak sah/);
  rewards.advance(db, id, admin, 'shortlist');
  assert.equal(bal(db, a), base + R.shortlisted);
  rewards.join(db, id, c);
  rewards.advance(db, id, admin, 'approve');
  assert.equal(bal(db, a), base + R.shortlisted + R.approvedFounder, 'shortlist not paid twice');
  assert.equal(bal(db, b), R.approvedTeam);
  assert.equal(bal(db, c), R.approvedTeam);

  const pid = svc.createProgram(db, { title: 'Kem Coding Sepang', starts_at: new Date(Date.now() + 10 * 60e3).toISOString(),
    ends_at: new Date(Date.now() + 3 * 3600e3).toISOString(), points: 0, allow_walk_in: true });
  assert.throws(() => rewards.advance(db, id, admin, 'complete', { programId: pid }), /sekurang-kurangnya/);
  const p = svc.getProgram(db, pid);
  for (let n = 0; n < R.completedMinAttendees; n++) svc.checkIn(db, pid, member(db, `p${n}@x.my`), { token: currentToken(p) });
  rewards.advance(db, id, admin, 'complete', { programId: pid });
  assert.equal(bal(db, a), base + R.shortlisted + R.approvedFounder + R.completedFounder);
  assert.equal(bal(db, b), R.approvedTeam + R.completedTeam);
  assert.equal(rewards.getInitiative(db, id).stage, 'completed');
  assert.throws(() => rewards.join(db, id, member(db, 'late@x.my')), /tidak menerima/);
  assert.ok(rewards.pathFor(db, t.threadId).slice(2).every((s) => s.done));
});

test('HTTP: author turns topic into initiative; header shows avatar with name on hover', async () => {
  const db = openDb(':memory:');
  member(db, 'a@x.my'); member(db, 'b@x.my');
  const server = createApp(db, { moderator: ok }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ email, password: 'password1', next: '/forum' }) })).headers.get('set-cookie').split(';')[0];
  try {
    const a = await login('a@x.my');
    let r = await fetch(`${base}/forum/baru`, { method: 'POST', redirect: 'manual', headers: { cookie: a },
      body: new URLSearchParams({ category: 'idea', title: 'Gotong-royong pantai', body: 'Jom bersihkan pantai Morib' }) });
    const tid = r.headers.get('location').match(/\/forum\/t\/(\d+)/)[1];
    let html = await (await fetch(`${base}/forum/t/${tid}`, { headers: { cookie: a } })).text();
    assert.match(html, /Laluan ganjaran topik anda/);
    assert.match(html, /class="avatar"[^>]*data-name="a">A</);
    const b = await login('b@x.my');
    html = await (await fetch(`${base}/forum/t/${tid}`, { headers: { cookie: b } })).text();
    assert.ok(!html.includes('Jadikan inisiatif'), 'only the author sees the button');
    r = await fetch(`${base}/forum/t/${tid}/inisiatif`, { method: 'POST', redirect: 'manual', headers: { cookie: a },
      body: new URLSearchParams({ title: 'Gotong-royong Pantai Morib', objective: 'Bersihkan 2km pantai', district: 'kuala-langat' }) });
    assert.match(r.headers.get('location'), /^\/inisiatif\/\d+\?m=proposed/);
    const iid = r.headers.get('location').match(/\d+/)[0];
    r = await fetch(`${base}/inisiatif/${iid}/sertai`, { method: 'POST', redirect: 'manual', headers: { cookie: b } });
    html = await (await fetch(`${base}/inisiatif/${iid}`)).text();
    assert.match(html, /Pasukan \(2\//);
    html = await (await fetch(`${base}/forum/t/${tid}`)).text();
    assert.match(html, /Topik ini telah menjadi inisiatif/);
  } finally { server.close(); }
});
