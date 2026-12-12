const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const { createApp } = require('../src/app');

const form = (o) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...o.headers }, body: new URLSearchParams(o.body).toString() });

test('member changes password; other devices are signed out', async () => {
  const db = openDb(':memory:');
  const id = auth.createMember(db, { name: 'Ali', email: 'ali@contoh.com', password: 'lama12345' });
  const here = auth.createSession(db, id);
  const other = auth.createSession(db, id);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${here}`;
  try {
    let r = await fetch(`${base}/akaun/kata-laluan`, { headers: { cookie } });
    assert.match(await r.text(), /Tukar kata laluan/);
    r = await fetch(`${base}/akaun/kata-laluan`, form({ headers: { cookie }, body: { current: 'salah123', password: 'baru12345', confirm: 'baru12345' } }));
    assert.equal(r.status, 401);
    r = await fetch(`${base}/akaun/kata-laluan`, form({ headers: { cookie }, body: { current: 'lama12345', password: 'baru12345', confirm: 'lain12345' } }));
    assert.match(await r.text(), /tidak sepadan/);
    r = await fetch(`${base}/akaun/kata-laluan`, form({ headers: { cookie }, body: { current: 'lama12345', password: 'pendek', confirm: 'pendek' } }));
    assert.equal(r.status, 400);
    r = await fetch(`${base}/akaun/kata-laluan`, form({ headers: { cookie }, body: { current: 'lama12345', password: 'baru12345', confirm: 'baru12345' } }));
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), '/akaun?m=password');
    assert.ok(auth.login(db, 'ali@contoh.com', 'baru12345'));
    assert.equal(auth.login(db, 'ali@contoh.com', 'lama12345'), null);
    const left = db.prepare('SELECT id FROM sessions WHERE member_id = ?').all(id).map((s) => s.id);
    assert.deepEqual(left, [here]);
    assert.ok(!left.includes(other));
    r = await fetch(`${base}/log-masuk`);
    assert.match(await r.text(), /href="\/lupa-kata-laluan"/);
    r = await fetch(`${base}/lupa-kata-laluan`);
    assert.match(await r.text(), /Urus Setia/);
  } finally { server.close(); }
});

test('admin gives a member a temporary password', async () => {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'urusetia@contoh.com', password: 'admin1234', role: 'admin' });
  const id = auth.createMember(db, { name: 'Siti', email: 'siti@contoh.com', password: 'lupa12345' });
  const memberSid = auth.createSession(db, id);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/admin/ahli/${id}/kata-laluan`, form({ headers: { cookie: `mbs_sid=${memberSid}` }, body: {} }));
    assert.equal(r.status, 403);
    const cookie = `mbs_sid=${auth.createSession(db, admin)}`;
    r = await fetch(`${base}/admin/ahli/${id}/kata-laluan`, form({ headers: { cookie }, body: {} }));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const temp = (await r.text()).match(/user-select:all">([^<]+)</)[1];
    assert.equal(temp.length, 10);
    assert.ok(auth.login(db, 'siti@contoh.com', temp));
    assert.equal(auth.login(db, 'siti@contoh.com', 'lupa12345'), null);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE member_id = ?').get(id).n, 0);
  } finally { server.close(); }
});

test('ADMIN_PASSWORD_RESET puts the admin password back', () => {
  const db = openDb(':memory:');
  const opts = { email: 'urusetia@contoh.com', password: 'asal12345' };
  assert.ok(auth.ensureAdmin(db, opts));
  const id = db.prepare('SELECT id FROM members WHERE email = ?').get(opts.email).id;
  auth.setPassword(db, id, 'terlupa99');
  assert.equal(auth.ensureAdmin(db, opts), null);
  assert.equal(auth.login(db, opts.email, 'asal12345'), null);
  assert.equal(auth.ensureAdmin(db, { ...opts, reset: true }), 'reset');
  assert.ok(auth.login(db, opts.email, 'asal12345'));
});
