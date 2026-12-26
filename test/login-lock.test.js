const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const { createApp } = require('../src/app');

const MIN = 60e3;
const T = Date.parse('2026-12-26T04:00:00Z');
const setup = () => {
  const db = openDb(':memory:');
  const id = auth.createMember(db, { name: 'Ali', email: 'ali@contoh.com', password: 'betul12345' });
  db.prepare("UPDATE members SET username = 'ali.b' WHERE id = ?").run(id);
  return { db, id, go: (who, pw, now = T) => auth.attemptLogin(db, who, pw, now) };
};

test('three wrong passwords lock the account for 15 minutes, even for the right one', () => {
  const { go } = setup();
  assert.equal(go('ali@contoh.com', 'x').left, 2);
  assert.equal(go('ALI.B', 'x').left, 1); // username and e-mail share one count
  assert.equal(go('ali@contoh.com', 'x').lockedMinutes, 15);
  assert.deepEqual(go('ali@contoh.com', 'betul12345', T + 5 * MIN), { member: null, lockedMinutes: 10 });
  assert.equal(go('ali.b', 'betul12345', T + 15 * MIN - 1).lockedMinutes, 1);
  assert.equal(go('ali@contoh.com', 'betul12345', T + 15 * MIN).member.name, 'Ali');
});

test('a login, or 15 quiet minutes, starts the count again', () => {
  const { go } = setup();
  go('ali.b', 'x'); go('ali.b', 'x');
  assert.ok(go('ali.b', 'betul12345').member);
  assert.equal(go('ali.b', 'x').left, 2);
  assert.equal(go('ali.b', 'x').left, 1);
  assert.equal(go('ali.b', 'x', T + 15 * MIN).left, 2);
});

test('a new password lifts the lock; other accounts are not affected', () => {
  const { db, id, go } = setup();
  auth.createMember(db, { name: 'Siti', email: 'siti@contoh.com', password: 'betul12345' });
  for (let i = 0; i < 3; i++) go('ali.b', 'x');
  assert.ok(go('siti@contoh.com', 'betul12345').member);
  auth.setPassword(db, id, 'baru12345');
  assert.ok(go('ali.b', 'baru12345').member);
});

test('login page: same answers whether or not the account exists', async () => {
  const { db } = setup();
  const server = createApp(db).listen(0);
  const post = async (email, password) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/log-masuk`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ email, password }) });
    return [r.status, ((await r.text()).match(/<div class="flash err"[^>]*>([^<]*)/) || [])[1]];
  };
  try {
    const real = []; const fake = [];
    for (let i = 0; i < 4; i++) { real.push(await post('ali@contoh.com', 'x')); fake.push(await post('tiada@contoh.com', 'x')); }
    assert.deepEqual(real, fake);
    assert.deepEqual(real.map((r) => r[0]), [401, 401, 429, 429]);
    assert.match(real[1][1], /Tinggal 1 cubaan/);
    assert.match(real[2][1], /Cuba lagi dalam 15 minit/);
    assert.equal((await post('ali@contoh.com', 'betul12345'))[0], 429);
  } finally { server.close(); }
});
