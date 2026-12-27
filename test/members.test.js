const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const pii = require('../src/pii');
const svc = require('../src/programs');
const { createApp } = require('../src/app');

const H = 3600e3;
const PROFILE = { ic: '020315-10-5124', gender: 'P', district: 'gombak', affiliate: 'st-john',
  education_level: 'ijazah', institution: 'UiTM', field_of_study: 'Sains Komputer', interests: ['digital', 'sukarelawan'], consent: '1' };

function newMember(db, email, profile = PROFILE) {
  const p = members.parseProfile(db, profile, { requireConsent: true });
  return auth.createMember(db, { name: email.split('@')[0], email, password: 'password1' }, p);
}

const prog = (db, o = {}) => svc.createProgram(db, {
  title: o.title || 'Program', starts_at: new Date(Date.now() + H).toISOString(),
  ends_at: new Date(Date.now() + 3 * H).toISOString(), points: 10, ...o,
});

test('IC parsing: format, birth date, century, gender digit', () => {
  assert.equal(pii.normalizeIc('020315-10-5124'), '020315105124');
  assert.equal(pii.normalizeIc('02031510512'), null);
  assert.equal(pii.icBirthDate('020315105124', new Date('2026-12-09')), '2002-03-15');
  assert.equal(pii.icBirthDate('900101105011', new Date('2026-12-09')), '1990-01-01');
  assert.equal(pii.icBirthDate('020230105124'), null, '30 Feb does not exist');
  assert.equal(pii.icGender('020315105124'), 'P');
  assert.equal(pii.icGender('020315105125'), 'L');
  assert.equal(pii.ageOn('2002-03-15', new Date('2026-03-14T00:00:00Z')), 23);
  assert.equal(pii.ageOn('2002-03-15', new Date('2026-03-15T00:00:00Z')), 24);
});

test('IC is stored encrypted, never in clear', () => {
  const db = openDb(':memory:');
  const id = newMember(db, 'a@x.my');
  const row = db.prepare('SELECT * FROM members WHERE id=?').get(id);
  assert.ok(!JSON.stringify(row).includes('020315105124'), 'no clear IC anywhere in the row');
  assert.equal(row.ic_last4, '5124');
  assert.equal(row.birth_date, '2002-03-15');
  assert.equal(pii.decryptIc(row.ic_enc), '020315105124');
  assert.notEqual(pii.encryptIc('020315105124'), row.ic_enc, 'random IV per encryption');
});

test('sign-up validation: duplicate IC, consent, district, other body', () => {
  const db = openDb(':memory:');
  newMember(db, 'a@x.my');
  assert.throws(() => newMember(db, 'b@x.my', { ...PROFILE, ic: '020315105124' }), /sudah didaftarkan/);
  assert.throws(() => newMember(db, 'c@x.my', { ...PROFILE, ic: '010101101111', consent: '' }), /Notis Privasi/);
  assert.throws(() => newMember(db, 'c@x.my', { ...PROFILE, ic: '010101101111', district: 'putrajaya' }), /daerah/);
  assert.throws(() => newMember(db, 'c@x.my', { ...PROFILE, ic: '010101101111', affiliate: 'lain' }), /nyatakan/);
  const id = newMember(db, 'c@x.my', { ...PROFILE, ic: '010101101111', affiliate: 'lain', affiliate_other: 'Kelab Belia Kg Baru', interests: 'sukan' });
  const p = members.getProfile(db, id);
  assert.equal(p.affiliate_other, 'Kelab Belia Kg Baru');
  assert.deepEqual(p.interests.map((i) => i.code), ['sukan']);
  assert.ok(members.isProfileComplete(p));
});

test('reference data: 9 districts, 12 gabungan + 10 bersekutu', () => {
  const db = openDb(':memory:');
  const r = members.referenceData(db);
  assert.equal(r.districts.length, 9);
  assert.equal(r.affiliates.filter((a) => a.kind === 'gabungan').length, 12);
  assert.equal(r.affiliates.filter((a) => a.kind === 'bersekutu').length, 10);
  assert.ok(r.affiliates.some((a) => a.code === 'myha' && a.kind === 'bersekutu'));
});

test('recommendations: shared interests first, district programs only for that district', () => {
  const db = openDb(':memory:');
  const me = newMember(db, 'a@x.my'); // gombak, digital + sukarelawan
  const sports = prog(db, { title: 'Sukan', interests: ['sukan'] });
  const digital = prog(db, { title: 'Digital', interests: ['digital', 'sukarelawan'] });
  const vol = prog(db, { title: 'Sukarela', interests: ['sukarelawan'] });
  const klang = prog(db, { title: 'Digital Klang', district: 'klang', interests: ['digital'] });
  const gombak = prog(db, { title: 'Gombak', district: 'gombak' });
  const ids = members.recommendedPrograms(db, me).map((p) => p.id);
  assert.deepEqual(ids, [digital, vol, gombak]);
  assert.ok(!ids.includes(sports) && !ids.includes(klang));
  svc.register(db, digital, me);
  assert.ok(!members.recommendedPrograms(db, me).some((p) => p.id === digital), 'already registered is hidden');
  assert.equal(members.matchingMemberCount(db, digital), 1);
  assert.equal(members.matchingMemberCount(db, klang), 0);
});

test('PDPA: export includes own IC; delete erases personal data but keeps points rows', () => {
  const db = openDb(':memory:');
  const id = newMember(db, 'a@x.my');
  svc.awardPoints(db, id, 15, 'Ujian', 'adjustment', 'x1');
  const data = members.exportData(db, id);
  assert.equal(data.akaun.no_ic, '020315105124');
  assert.equal(data.mata.length, 1);
  members.deleteAccount(db, id);
  const row = db.prepare('SELECT * FROM members WHERE id=?').get(id);
  assert.equal(row.ic_enc, null);
  assert.equal(row.ic_hash, null);
  assert.equal(row.name, 'Ahli dipadam');
  assert.equal(auth.login(db, 'a@x.my', 'password1'), null);
  assert.equal(svc.pointsBalance(db, id), 15);
  newMember(db, 'again@x.my'); // the IC can be used again after deletion
});

test('database from v0.1 upgrades in place', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mbs-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', created_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO members (name, email, password_hash) VALUES ('Lama', 'lama@x.my', 'x');`);
  old.close();
  const db = openDb(file);
  const m = db.prepare('SELECT * FROM members').get();
  assert.equal(m.name, 'Lama');
  assert.ok('ic_enc' in m && 'district_id' in m);
  assert.equal(members.isProfileComplete(m), false);
});

// ---------- HTTP ----------
async function withServer(db, fn) {
  const server = createApp(db).listen(0);
  try { await fn(`http://127.0.0.1:${server.address().port}`); } finally { server.close(); }
}
async function loginAs(base, email) {
  const r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ email, password: 'password1', next: '/akaun' }) });
  return r.headers.get('set-cookie').split(';')[0];
}

test('HTTP: incomplete profile is sent to /profil before registering, then can register', async () => {
  const db = openDb(':memory:');
  auth.createMember(db, { name: 'Lama', email: 'lama@x.my', password: 'password1' });
  const pid = prog(db, { title: 'Forum' });
  const slug = svc.getProgram(db, pid).slug;
  await withServer(db, async (base) => {
    const cookie = await loginAs(base, 'lama@x.my');
    let r = await fetch(`${base}/program/${slug}/daftar`, { method: 'POST', redirect: 'manual', headers: { cookie } });
    assert.match(r.headers.get('location'), /^\/profil\?m=needprofile/);
    r = await fetch(`${base}/profil`, { method: 'POST', redirect: 'manual', headers: { cookie },
      body: new URLSearchParams({ name: 'Lama', ...PROFILE, next: `/program/${slug}` }) });
    assert.equal(r.status, 302);
    r = await fetch(`${base}/program/${slug}/daftar`, { method: 'POST', redirect: 'manual', headers: { cookie } });
    assert.match(r.headers.get('location'), /m=registered/);
    r = await fetch(`${base}/akaun`, { headers: { cookie } });
    const html = await r.text();
    assert.match(html, /••••••-••-5124/);
    assert.ok(!html.includes('020315'), 'full IC never rendered');
  });
});

test('HTTP: sign-up form errors keep input but not the password', async () => {
  const db = openDb(':memory:');
  await withServer(db, async (base) => {
    const r = await fetch(`${base}/daftar-akaun`, { method: 'POST',
      body: new URLSearchParams({ name: 'Ali', email: 'ali@x.my', password: 'rahsia123', ic: '020315105124', gender: 'L', district: 'klang' }) });
    assert.equal(r.status, 400);
    const html = await r.text();
    assert.match(html, /Notis Privasi/);
    assert.match(html, /value="Ali"/);
    assert.ok(!html.includes('rahsia123'));
  });
});

test('HTTP: admin member list filters and never exposes full IC', async () => {
  const db = openDb(':memory:');
  auth.createMember(db, { name: 'Admin', email: 'admin@x.my', password: 'password1', role: 'admin' });
  newMember(db, 'gombak@x.my');
  newMember(db, 'klang@x.my', { ...PROFILE, ic: '000822106335', gender: 'L', district: 'klang', affiliate: 'abim', interests: ['sukan'] });
  await withServer(db, async (base) => {
    const cookie = await loginAs(base, 'admin@x.my');
    let r = await fetch(`${base}/admin/ahli?district=klang`, { headers: { cookie } });
    let html = await r.text();
    assert.match(html, /klang@x\.my/);
    assert.ok(!html.includes('gombak@x.my'));
    assert.ok(!html.includes('000822106335') && !html.includes('000822-10'));
    db.prepare("UPDATE members SET created_at = '2026-12-20 18:30:00' WHERE email = 'klang@x.my'").run();
    html = await (await fetch(`${base}/admin/ahli?district=klang`, { headers: { cookie } })).text();
    assert.match(html, /<th>Daftar sejak<\/th>/);
    assert.match(html, /21 Dis 2026/); // UTC evening = next day in Malaysia
    assert.match(html, /2:30 PG/);
    const klang = await loginAs(base, 'klang@x.my');
    const akaun = await (await fetch(`${base}/akaun`, { headers: { cookie: klang } })).text();
    assert.match(akaun, /Daftar Portal Ahli<\/th><td>Isn, 21 Dis 2026, 2:30 PG/);
    assert.match(await (await fetch(`${base}/profil`, { headers: { cookie: klang } })).text(), /Daftar Portal Ahli sejak Isn, 21 Dis 2026, 2:30 PG/);
    r = await fetch(`${base}/admin/ahli.csv?interest=digital`, { headers: { cookie } });
    const csv = await r.text();
    assert.match(csv, /gombak@x\.my/);
    assert.ok(!csv.includes('klang@x.my'));
    assert.ok(!csv.includes('020315'));
    const member = await loginAs(base, 'klang@x.my');
    r = await fetch(`${base}/admin/ahli`, { headers: { cookie: member } });
    assert.equal(r.status, 403);
  });
});

test('ensureAdmin creates the first admin once from env values', () => {
  const db = openDb(':memory:');
  assert.equal(auth.ensureAdmin(db, { email: 'urusetia@x.my' }), null);
  const id = auth.ensureAdmin(db, { email: 'Urusetia@x.my', password: 'rahsia-panjang-1' });
  assert.ok(id);
  assert.equal(auth.login(db, 'urusetia@x.my', 'rahsia-panjang-1').role, 'admin');
  assert.equal(auth.ensureAdmin(db, { email: 'urusetia@x.my', password: 'lain-lain-123' }), null);
  assert.ok(auth.login(db, 'urusetia@x.my', 'rahsia-panjang-1'));
});

test('kaum: optional, validated, admins see percentages only', async () => {
  const db = openDb(':memory:');
  auth.createMember(db, { name: 'Admin', email: 'admin@x.my', password: 'password1', role: 'admin' });
  const answers = ['melayu', 'melayu', 'melayu', 'cina', 'india', 'lain', '', undefined];
  const ids = answers.map((race, i) => newMember(db, `k${i}@x.my`, { ...PROFILE, ic: `020315-10-52${10 + i}`, race }));
  assert.throws(() => members.parseProfile(db, { ...PROFILE, ic: '020315-10-5299', race: 'x' }), /kaum/);

  assert.deepEqual(members.membershipStats(db).races.map((r) => [r.name, r.n]),
    [['Melayu', 3], ['Cina', 1], ['India', 1], ['Lain-lain', 1]]);
  await withServer(db, async (base) => {
    const cookie = await loginAs(base, 'admin@x.my');
    const html = await (await fetch(`${base}/admin/ahli`, { headers: { cookie } })).text();
    assert.match(html, /<span title="Melayu">Melayu<\/span>.*?50\.0% <small>\(3\)/);
    assert.match(html, /<span title="Cina">Cina<\/span>.*?16\.7% <small>\(1\)/);
    assert.match(html, /daripada 6 ahli yang menyatakan kaum\. 3 ahli belum/);
    const csv = await (await fetch(`${base}/admin/ahli.csv`, { headers: { cookie } })).text();
    assert.ok(!/melayu,|kaum/i.test(csv), 'not exported per member');
  });

  // A form without the field keeps the answer; an empty choice clears it.
  const base = { name: 'K', gender: 'P', district: 'gombak' };
  members.updateProfile(db, ids[3], base);
  assert.equal(members.exportData(db, ids[3]).akaun.kaum, 'Cina');
  members.updateProfile(db, ids[3], { ...base, race: '' });
  assert.equal(members.getProfile(db, ids[3]).race, null);
  members.deleteAccount(db, ids[0]);
  assert.equal(members.getProfile(db, ids[0]).race, null);
  assert.equal(members.membershipStats(db).races[0].n, 2);
});

test('dashboard: interests as a share of members who picked any', async () => {
  const db = openDb(':memory:');
  auth.createMember(db, { name: 'Admin', email: 'admin@x.my', password: 'password1', role: 'admin' });
  const picks = [['digital', 'sukan'], ['digital'], [], ['sukan']];
  const ids = picks.map((interests, i) => newMember(db, `m${i}@x.my`, { ...PROFILE, ic: `020315-10-53${10 + i}`, interests }));
  members.deleteAccount(db, ids[3]);
  const st = members.membershipStats(db);
  assert.equal(st.withInterest, 2);
  assert.deepEqual(st.interests.slice(0, 2).map((r) => r.n), [2, 1]);
  await withServer(db, async (base) => {
    const cookie = await loginAs(base, 'admin@x.my');
    const html = await (await fetch(`${base}/admin/ahli`, { headers: { cookie } })).text();
    assert.match(html, /Teknologi &amp; digital<\/span>.*?100\.0% <small>\(2\)/);
    assert.match(html, /Sukan &amp; rekreasi<\/span>.*?50\.0% <small>\(1\)/);
  });
});

test('HTTP: admin member list shows the 10 newest by default, search shows all, dashboard counts', async () => {
  const db = openDb(':memory:');
  auth.createMember(db, { name: 'Admin', email: 'admin@x.my', password: 'password1', role: 'admin' });
  db.prepare("UPDATE members SET created_at = '2025-01-01 00:00:00'").run();
  for (let i = 1; i <= 12; i++) {
    const ic = `0203${String(i).padStart(2, '0')}-10-51${String(20 + i)}`;
    newMember(db, `ahli${i}@x.my`, { ...PROFILE, ic, gender: i % 2 ? 'L' : 'P' });
    // ahli1 is the oldest, ahli12 the newest.
    db.prepare("UPDATE members SET created_at = datetime('now', ?) WHERE email = ?").run(`-${13 - i} hours`, `ahli${i}@x.my`);
  }
  await withServer(db, async (base) => {
    const cookie = await loginAs(base, 'admin@x.my');
    let html = await (await fetch(`${base}/admin/ahli`, { headers: { cookie } })).text();
    assert.match(html, /10<\/strong> ahli paling baru mendaftar/);
    assert.match(html, /daripada 13/);
    assert.ok(html.includes('ahli12@x.my') && html.includes('ahli3@x.my'));
    assert.ok(!html.includes('ahli2@x.my') && !html.includes('ahli1@x.my') && !html.includes('admin@x.my</div>'));
    assert.ok(html.indexOf('ahli12@x.my') < html.indexOf('ahli11@x.my'), 'newest first');
    assert.match(html, /Jumlah ahli<\/span><b>13</);
    assert.match(html, /12 profil lengkap/);
    assert.match(html, /31 dan ke atas/);
    html = await (await fetch(`${base}/admin/ahli?q=ahli`, { headers: { cookie } })).text();
    assert.match(html, /12<\/strong> ahli sepadan/);
    assert.ok(html.includes('ahli1@x.my'));
    const csv = await (await fetch(`${base}/admin/ahli.csv`, { headers: { cookie } })).text();
    assert.equal(csv.trim().split('\n').length, 14); // header + every member
  });
  const st = members.membershipStats(db);
  assert.equal(st.total, 13);
  assert.equal(st.male + st.female, 12);
  assert.equal(st.monthly.length, 6);
  assert.ok(st.week >= 12);
});
