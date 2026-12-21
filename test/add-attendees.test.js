const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const { createApp } = require('../src/app');

const form = (cookie, body) => ({ method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

test('organiser adds unregistered members as present after the program ended', () => {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const reg = auth.createMember(db, { name: 'Ali Berdaftar', email: 'a@contoh.com', password: 'ahli12345' });
  const walk = auth.createMember(db, { name: 'Ali Walkin', email: 'w@contoh.com', password: 'ahli12345' });
  const canc = auth.createMember(db, { name: 'Ali Batal', email: 'c@contoh.com', password: 'ahli12345' });
  const pid = svc.createProgram(db, { title: 'Gotong Royong', starts_at: ago(48), ends_at: ago(45), points: 7, status: 'published' }, admin);
  db.prepare('INSERT INTO registrations (program_id, member_id) VALUES (?,?)').run(pid, reg);
  db.prepare("INSERT INTO registrations (program_id, member_id, status) VALUES (?,?,'cancelled')").run(pid, canc);

  // Search leaves out people already on the list, but finds the walk-in and the cancelled one.
  assert.deepEqual(svc.attendCandidates(db, pid, 'Ali').map((m) => m.name).sort(), ['Ali Batal', 'Ali Walkin']);
  assert.deepEqual(svc.attendCandidates(db, pid, 'A'), []);
  // Username (with or without @) and full e-mail; a partial e-mail finds nobody.
  db.prepare("UPDATE members SET username = 'aliwalk' WHERE id = ?").run(walk);
  assert.deepEqual(svc.attendCandidates(db, pid, '@aliwalk').map((m) => m.id), [walk]);
  assert.equal(svc.attendCandidates(db, pid, 'aliwalk')[0].email, null);
  const byEmail = svc.attendCandidates(db, pid, 'W@Contoh.com');
  assert.deepEqual(byEmail.map((m) => [m.id, m.email]), [[walk, 'w@contoh.com']]);
  assert.deepEqual(svc.attendCandidates(db, pid, 'contoh.com'), []);

  assert.equal(svc.addAttendees(db, pid, [String(walk), String(canc)], admin), 2);
  for (const id of [walk, canc]) {
    const r = svc.getRegistration(db, pid, id);
    assert.equal(r.status, 'attended');
    assert.equal(r.walk_in, 1);
    assert.equal(svc.pointsBalance(db, id), 7);
  }
  // Adding again does nothing and never doubles points.
  assert.equal(svc.addAttendees(db, pid, [walk], admin), 0);
  assert.equal(svc.pointsBalance(db, walk), 7);
  assert.equal(svc.attendees(db, pid).filter((a) => a.status === 'attended').length, 2);
});

test('admin page shows the add-attendee card and the form marks people present', async () => {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const walk = auth.createMember(db, { name: 'Siti Walkin', email: 'w@contoh.com', password: 'ahli12345' });
  const pid = svc.createProgram(db, { title: 'Bengkel', starts_at: ago(30), ends_at: ago(28), points: 5, status: 'published' }, admin);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${auth.createSession(db, admin)}`;
  try {
    let html = await (await fetch(`${base}/admin/program/${pid}?tambah=Siti`, { headers: { cookie } })).text();
    assert.match(html, /Tambah peserta hadir/);
    assert.match(html, /sudah selesai/);
    assert.match(html, /Siti Walkin/);
    let r = await fetch(`${base}/admin/program/${pid}/tambah-hadir`, form(cookie, { member_id: walk }));
    assert.equal(r.headers.get('location'), `/admin/program/${pid}?m=added`);
    assert.equal(svc.getRegistration(db, pid, walk).status, 'attended');
    r = await fetch(`${base}/admin/program/${pid}/tambah-hadir`, form(cookie, {}));
    assert.equal(r.headers.get('location'), `/admin/program/${pid}?m=addnone`);
  } finally { server.close(); }
});
