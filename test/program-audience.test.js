const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const members = require('../src/members');
const { createApp } = require('../src/app');

const form = (cookie, body) => ({ method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString();

function setup() {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const leader = auth.createMember(db, { name: 'Pimpinan Daerah', email: 'p@contoh.com', password: 'ahli12345' });
  const negeri = auth.createMember(db, { name: 'Exco Negeri', email: 'n@contoh.com', password: 'ahli12345' });
  const badan = auth.createMember(db, { name: 'Pimpinan Badan', email: 'b@contoh.com', password: 'ahli12345' });
  const plain = auth.createMember(db, { name: 'Ahli Biasa', email: 'a@contoh.com', password: 'ahli12345' });
  db.prepare("INSERT INTO member_positions (member_id, position, district_id) VALUES (?, 'ajk', (SELECT id FROM districts WHERE code = 'klang'))").run(leader);
  db.prepare('INSERT INTO member_positions (member_id, position, org_other) VALUES (?, ?, ?)').run(negeri, 'ketua-biro', members.MBS_NAME);
  db.prepare("INSERT INTO member_positions (member_id, position, affiliate_id) VALUES (?, 'presiden', (SELECT id FROM affiliates LIMIT 1))").run(badan);
  const mk = (title, audience) => svc.createProgram(db, { title, audience, starts_at: soon(24), ends_at: soon(27), points: 5 }, admin);
  return { db, admin, leader, negeri, badan, plain, umum: mk('Karnival Umum', 'umum'), khas: mk('Taklimat Pimpinan', 'berjawatan'), jemp: mk('Majlis Jemputan', 'jemputan') };
}
const titles = (list) => list.map((p) => p.title).sort();

test('each Kategori Program is listed only to its audience', () => {
  const { db, leader, negeri, badan, plain, jemp } = setup();
  assert.deepEqual(titles(svc.listPrograms(db)), ['Karnival Umum']);
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: plain })), ['Karnival Umum']);
  // A jawatan in a badan gabungan is not a jawatan in MBS.
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: badan })), ['Karnival Umum']);
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: leader })), ['Karnival Umum', 'Taklimat Pimpinan']);
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: negeri })), ['Karnival Umum', 'Taklimat Pimpinan']);
  svc.invite(db, jemp, [plain]);
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: plain })), ['Karnival Umum', 'Majlis Jemputan']);
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: leader })), ['Karnival Umum', 'Taklimat Pimpinan']);
  svc.uninvite(db, jemp, plain);
  assert.deepEqual(titles(svc.listPrograms(db, { memberId: plain })), ['Karnival Umum']);
});

test('registration is refused outside the audience', () => {
  const { db, leader, plain, khas, jemp } = setup();
  assert.throws(() => svc.register(db, khas, plain), /pimpinan MBS/);
  assert.ok(svc.register(db, khas, leader));
  assert.throws(() => svc.register(db, jemp, leader), /jemputan khusus sahaja/);
  svc.invite(db, jemp, [leader]);
  assert.ok(svc.register(db, jemp, leader));
});

test('restricted program pages are hidden; admin sets Kategori and invites by name', async () => {
  const { db, admin, leader, plain, khas, jemp } = setup();
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const as = (id) => ({ cookie: `mbs_sid=${auth.createSession(db, id)}` });
  const slug = (id) => svc.getProgram(db, id).slug;
  try {
    let r = await fetch(`${base}/program/${slug(khas)}`, { redirect: 'manual' });
    assert.equal(r.status, 302); // signed out: asked to log in, nothing shown
    r = await fetch(`${base}/program/${slug(khas)}`, { headers: as(plain) });
    assert.equal(r.status, 404);
    r = await fetch(`${base}/program/${slug(khas)}`, { headers: as(leader) });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Pimpinan Sahaja/);
    r = await fetch(`${base}/program`, { headers: as(plain) });
    const list = await r.text();
    assert.match(list, /Karnival Umum/);
    assert.doesNotMatch(list, /Taklimat Pimpinan|Majlis Jemputan/);

    // Admin form has the Kategori field and saves it.
    const cookie = as(admin).cookie;
    r = await fetch(`${base}/admin/program/baru`, { headers: { cookie } });
    assert.match(await r.text(), /Kategori Program[\s\S]*name="audience" value="jemputan"/);
    r = await fetch(`${base}/admin/program/${khas}/kemaskini`, form(cookie, { title: 'Taklimat Pimpinan', starts_at: '2027-01-05T09:00', ends_at: '2027-01-05T12:00', points: '5', points_level: 'daerah', status: 'published', audience: 'umum' }));
    assert.equal(r.status, 302);
    assert.equal(svc.getProgram(db, khas).audience, 'umum');

    // Invite by name on the Urus page.
    r = await fetch(`${base}/admin/program/${jemp}?cari=biasa`, { headers: { cookie } });
    const urus = await r.text();
    assert.match(urus, /Senarai jemputan \(0\)/);
    assert.match(urus, /Ahli Biasa/);
    r = await fetch(`${base}/admin/program/${jemp}/jemput`, form(cookie, { member_id: String(plain) }));
    assert.equal(r.status, 302);
    r = await fetch(`${base}/program/${slug(jemp)}`, { headers: as(plain) });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/admin/program/${jemp}/jemput/${plain}/batal`, form(cookie, {}));
    assert.equal(svc.invitees(db, jemp).length, 0);
  } finally { server.close(); }
});

test('every program gets a short link /p/CODE that opens it', async () => {
  const { db, umum, khas } = setup();
  const code = svc.getProgram(db, umum).short_code;
  assert.match(code, /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);
  assert.notEqual(code, svc.getProgram(db, khas).short_code);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/p/${code.toLowerCase()}`, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), `/program/${svc.getProgram(db, umum).slug}`);
    r = await fetch(`${base}/program/${svc.getProgram(db, umum).slug}`);
    assert.match(await r.text(), new RegExp(`/p/${code}`));
    r = await fetch(`${base}/p/ZZZZ9`, { redirect: 'manual' });
    assert.equal(r.status, 404);
  } finally { server.close(); }
});

test('programs made before short links get one when the database opens', () => {
  const file = require('node:path').join(require('node:os').tmpdir(), `mbs-short-${process.pid}.db`);
  let db = openDb(file);
  const id = svc.createProgram(db, { title: 'Lama', starts_at: soon(1), ends_at: soon(2) });
  db.prepare('UPDATE programs SET short_code = NULL WHERE id = ?').run(id);
  db.close();
  db = openDb(file);
  assert.match(svc.getProgram(db, id).short_code, /^[2-9A-Z]{5}$/);
  db.close();
  require('node:fs').rmSync(file);
});
