const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const mediators = require('../src/mediators');
const { createApp } = require('../src/app');

const form = (cookie, body) => ({ method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const did = (db, code) => db.prepare('SELECT id FROM districts WHERE code = ?').get(code).id;
const giveSu = (db, memberId, code, position = 'setiausaha') =>
  db.prepare('INSERT INTO member_positions (member_id, position, district_id) VALUES (?,?,?)').run(memberId, position, did(db, code));

function setup() {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const su = auth.createMember(db, { name: 'Siti SU Klang', email: 'su@contoh.com', password: 'ahli12345' });
  const ajk = auth.createMember(db, { name: 'Ali AJK', email: 'ajk@contoh.com', password: 'ahli12345' });
  giveSu(db, su, 'klang');
  giveSu(db, ajk, 'klang', 'ajk');
  return { db, admin, su, ajk };
}

test('only the SU of that MBS Daerah can be appointed', () => {
  const { db, admin, su, ajk } = setup();
  assert.throws(() => mediators.appoint(db, ajk, 'klang', admin), /Hanya Setiausaha/);
  assert.throws(() => mediators.appoint(db, su, 'petaling', admin), /Hanya Setiausaha/);
  assert.throws(() => mediators.appoint(db, admin, 'klang', admin), /Admin sudah/);
  // Setiausaha of a badan gabungan (not an MBS Daerah) is not eligible either.
  const suBadan = auth.createMember(db, { name: 'SU Badan', email: 'sub@contoh.com', password: 'ahli12345' });
  db.prepare("INSERT INTO member_positions (member_id, position, affiliate_id) VALUES (?, 'setiausaha', (SELECT id FROM affiliates LIMIT 1))").run(suBadan);
  assert.throws(() => mediators.appoint(db, suBadan, 'klang', admin), /Hanya Setiausaha/);
  assert.deepEqual(mediators.candidates(db).map((c) => c.id), [su]);
  // Penolong Setiausaha of the MBS Daerah qualifies too.
  const pen = auth.createMember(db, { name: 'Penolong SU', email: 'pen@contoh.com', password: 'ahli12345' });
  giveSu(db, pen, 'klang', 'penolong-setiausaha');
  assert.equal(mediators.candidates(db).find((c) => c.id === pen).su_title, 'Penolong Setiausaha');
  mediators.appoint(db, pen, 'klang', admin);
  assert.equal(mediators.districtFor(db, pen).code, 'klang');
  mediators.remove(db, pen);
  mediators.appoint(db, su, 'klang', admin);
  assert.equal(mediators.districtFor(db, su).code, 'klang');
  // Dropping the SU jawatan suspends access, and the list says so.
  db.prepare('DELETE FROM member_positions WHERE member_id = ?').run(su);
  assert.equal(mediators.districtFor(db, su), null);
  assert.equal(mediators.list(db)[0].still_su, 0);
  mediators.remove(db, su);
  assert.equal(mediators.list(db).length, 0);
});

test('a mediator runs programs for their own daerah only', async () => {
  const { db, admin, su } = setup();
  const klang = svc.createProgram(db, { title: 'Karnival Klang', starts_at: '2026-12-27T01:00:00Z', ends_at: '2026-12-27T09:00:00Z', district: 'klang' });
  const petaling = svc.createProgram(db, { title: 'Bengkel Petaling', starts_at: '2026-12-27T01:00:00Z', ends_at: '2026-12-27T09:00:00Z', district: 'petaling' });
  const negeri = svc.createProgram(db, { title: 'Program Negeri', starts_at: '2026-12-27T01:00:00Z', ends_at: '2026-12-27T09:00:00Z' });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const adm = `mbs_sid=${auth.createSession(db, admin)}`;
  const med = `mbs_sid=${auth.createSession(db, su)}`;
  try {
    // Before appointment: no admin access at all.
    assert.equal((await fetch(`${base}/admin`, { headers: { cookie: med } })).status, 403);

    // Superadmin appoints from the candidate list.
    let html = await (await fetch(`${base}/admin/mediator`, { headers: { cookie: adm } })).text();
    assert.match(html, /Siti SU Klang/);
    let r = await fetch(`${base}/admin/mediator/lantik`, form(adm, { member_id: su, district: 'klang' }));
    assert.equal(r.headers.get('location'), '/admin/mediator?m=appointed');

    html = await (await fetch(`${base}/admin`, { headers: { cookie: med } })).text();
    assert.match(html, /Program MBS Daerah Klang/);
    assert.match(html, /Karnival Klang/);
    assert.doesNotMatch(html, /Bengkel Petaling|Program Negeri|Senarai ahli/);
    assert.match(html, />Mediator</); // nav link

    for (const path of ['/admin/ahli', '/admin/ahli.csv', '/admin/moderasi', '/admin/inisiatif', '/admin/mediator', '/admin/perkenalan',
      `/admin/program/${petaling}`, `/admin/program/${petaling}/kemaskini`, `/admin/program/${negeri}/qr`, `/admin/program/${petaling}/peserta.csv`]) {
      assert.equal((await fetch(base + path, { headers: { cookie: med } })).status, 403, path);
    }
    assert.equal((await fetch(`${base}/admin/program/${petaling}/hadir/${su}`, form(med, {}))).status, 403);
    assert.equal((await fetch(`${base}/admin/mediator/lantik`, form(med, { member_id: su, district: 'klang' }))).status, 403);
    assert.equal((await fetch(`${base}/admin/program/${klang}`, { headers: { cookie: med } })).status, 200);
    assert.equal((await fetch(`${base}/admin/program/${klang}/qr.json`, { headers: { cookie: med } })).status, 200);

    // New program: forced to Klang even if the form says otherwise.
    const fields = { title: 'Larian Belia Klang', starts_at: '2026-12-28T08:00', ends_at: '2026-12-28T12:00', points: '10', status: 'published', district: 'petaling' };
    r = await fetch(`${base}/admin/program/baru`, form(med, fields));
    assert.equal(r.status, 302);
    const id = Number(r.headers.get('location').match(/\/admin\/program\/(\d+)/)[1]);
    let p = svc.getProgram(db, id);
    assert.equal(p.district_id, did(db, 'klang'));
    assert.equal(p.created_by, su);

    // Editing can't move it out of Klang either.
    r = await fetch(`${base}/admin/program/${id}/kemaskini`, form(med, { ...fields, district: '' }));
    assert.equal(r.status, 302);
    assert.equal(svc.getProgram(db, id).district_id, did(db, 'klang'));

    // Superadmin still sees everything and can withdraw the appointment.
    html = await (await fetch(`${base}/admin`, { headers: { cookie: adm } })).text();
    assert.match(html, /Bengkel Petaling/);
    assert.match(html, />Admin</);
    r = await fetch(`${base}/admin/mediator/${su}/tarik`, form(adm, {}));
    assert.equal(r.headers.get('location'), '/admin/mediator?m=unappointed');
    assert.equal((await fetch(`${base}/admin`, { headers: { cookie: med } })).status, 403);
  } finally { server.close(); }
});

test('MBS Pen SU Agung and Ketua Penerangan run all programs, but no member list', async () => {
  const { db, admin } = setup();
  const mbs = (name, email, position, org = 'Majlis Belia Negeri Selangor') => {
    const id = auth.createMember(db, { name, email, password: 'ahli12345' });
    db.prepare('INSERT INTO member_positions (member_id, position, org_other) VALUES (?,?,?)').run(id, position, org);
    return id;
  };
  const pen = mbs('Pen SU Agung', 'psua@contoh.com', 'penolong-setiausaha-agung');
  const kp = mbs('Ketua Penerangan', 'kp@contoh.com', 'ketua-penerangan');
  const other = mbs('KP Persatuan Lain', 'kpl@contoh.com', 'ketua-penerangan', 'Persatuan Lain');
  const names = mediators.candidates(db).filter((c) => c.scope === 'negeri').map((c) => c.name).sort();
  assert.deepEqual(names, ['Ketua Penerangan', 'Pen SU Agung']);
  assert.throws(() => mediators.appoint(db, other, 'negeri', admin), /Penolong Setiausaha Agung atau Ketua Penerangan/);
  assert.throws(() => mediators.appoint(db, kp, 'klang', admin), /Hanya Setiausaha/);
  mediators.appoint(db, pen, 'negeri', admin);
  mediators.appoint(db, kp, 'negeri', admin);
  assert.equal(mediators.districtFor(db, kp).id, null);

  const negeri = svc.createProgram(db, { title: 'Konvensyen Belia', starts_at: '2026-12-27T01:00:00Z', ends_at: '2026-12-27T09:00:00Z' });
  const klang = svc.createProgram(db, { title: 'Karnival Klang', starts_at: '2026-12-27T01:00:00Z', ends_at: '2026-12-27T09:00:00Z', district: 'klang' });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${auth.createSession(db, kp)}`;
  try {
    const html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    assert.match(html, /Konvensyen Belia/);
    assert.match(html, /Karnival Klang/);
    assert.equal((await fetch(`${base}/admin/program/${negeri}/kemaskini`, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${base}/admin/program/${klang}`, { headers: { cookie } })).status, 200);
    for (const path of ['/admin/ahli', '/admin/moderasi', '/admin/inisiatif', '/admin/mediator']) assert.equal((await fetch(base + path, { headers: { cookie } })).status, 403, path);
    const r = await fetch(`${base}/admin/program/baru`, form(cookie, { title: 'Hari Belia Negeri', starts_at: '2026-12-28T08:00', ends_at: '2026-12-28T12:00', points: '10', status: 'published', district: 'klang' }));
    assert.equal(r.status, 302);
    const id = Number(r.headers.get('location').match(/\/admin\/program\/(\d+)/)[1]);
    assert.equal(svc.getProgram(db, id).district_id, did(db, 'klang')); // free to pick any peringkat
  } finally { server.close(); }
});
