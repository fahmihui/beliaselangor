const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const avatars = require('../src/avatars');
const { createApp } = require('../src/app');

const PROFILE = { ic: '020315-10-5124', gender: 'P', district: 'gombak', affiliate: 'st-john', consent: '1' };

function newMember(db, email = 'siti@x.my', profile = PROFILE) {
  const p = members.parseProfile(db, profile, { requireConsent: true });
  return auth.createMember(db, { name: 'Siti Aminah binti Ali', email, password: 'password1' }, p);
}

test('jawatan: Ya needs at least one complete row; Tidak clears rows', () => {
  const db = openDb(':memory:');
  const id = newMember(db);
  const base = { name: 'Siti', gender: 'P', district: 'gombak' };
  assert.throws(() => members.updateProfile(db, id, { ...base, has_position: 'ya' }), /sekurang-kurangnya satu jawatan/);
  assert.throws(() => members.updateProfile(db, id, { ...base, has_position: 'ya', pos_1: 'setiausaha' }), /pilih pertubuhan/);
  assert.throws(() => members.updateProfile(db, id, { ...base, has_position: 'ya', pos_1: 'lain', pos_org_1: 'a:gpms' }), /nama jawatan/);
  members.updateProfile(db, id, { ...base, has_position: 'ya',
    pos_1: 'setiausaha', pos_org_1: 'a:gpms',
    pos_2: 'lain', pos_other_2: 'Ketua Unit Media', pos_org_2: 'd:klang',
    pos_3: 'ajk', pos_org_3: 'lain', pos_org_other_3: 'Kelab Belia Taman Melati' });
  let p = members.getProfile(db, id);
  assert.equal(p.has_position, 1);
  assert.deepEqual(p.positions.map((r) => r.title), ['Setiausaha', 'Ketua Unit Media', 'Ahli Jawatankuasa']);
  assert.match(p.positions[0].org, /GPMS|Pelajar Melayu/);
  assert.deepEqual(p.positions.slice(1).map((r) => r.org), ['MBS Daerah Klang', 'Kelab Belia Taman Melati']);
  assert.match(members.listMembers(db).find((m) => m.id === id).positions, /Setiausaha, .*; Ketua Unit Media, MBS Daerah Klang/);
  assert.equal(members.listMembers(db, { position: 'ya' }).length, 1);
  assert.equal(members.exportData(db, id).akaun.jawatan.length, 3);

  members.updateProfile(db, id, { ...base, has_position: 'ya', pos_1: 'ajk', pos_org_1: 'mbs' });
  p = members.getProfile(db, id);
  assert.equal(p.positions[0].org, 'Majlis Belia Negeri Selangor');

  members.updateProfile(db, id, { ...base, has_position: 'tidak', pos_1: 'setiausaha', pos_org_1: 'a:gpms' });
  p = members.getProfile(db, id);
  assert.equal(p.has_position, 0);
  assert.equal(p.positions.length, 0);
  assert.equal(members.listMembers(db, { position: 'ya' }).length, 0);
});

test('username: format, uniqueness, and login with username or e-mail', () => {
  const db = openDb(':memory:');
  const a = newMember(db, 'a@x.my');
  const b = newMember(db, 'b@x.my', { ...PROFILE, ic: '010101-10-1235' });
  const base = { name: 'A', gender: 'P', district: 'gombak' };
  assert.throws(() => members.updateProfile(db, a, { ...base, username: 'ab' }), /3-30 aksara/);
  assert.throws(() => members.updateProfile(db, a, { ...base, username: 'siti@x' }), /3-30 aksara/);
  members.updateProfile(db, a, { ...base, username: 'Siti.Aminah' });
  assert.equal(members.getProfile(db, a).username, 'siti.aminah');
  assert.throws(() => members.updateProfile(db, b, { ...base, username: 'SITI.aminah' }), /sudah digunakan/);
  assert.equal(auth.login(db, 'siti.aminah', 'password1').id, a);
  assert.equal(auth.login(db, 'SITI.AMINAH', 'password1').id, a);
  assert.equal(auth.login(db, 'A@X.MY', 'password1').id, a);
  assert.equal(auth.login(db, 'siti.aminah', 'salah123'), null);
  assert.equal(auth.login(db, '', 'password1'), null);
  // clearing the username frees it
  members.updateProfile(db, a, { ...base, username: '' });
  members.updateProfile(db, b, { ...base, username: 'siti.aminah' });
  assert.equal(auth.login(db, 'siti.aminah', 'password1').id, b);
});

test('avatar: only known codes are stored; deleting the account clears extras', () => {
  const db = openDb(':memory:');
  const id = newMember(db);
  const base = { name: 'Siti', gender: 'P', district: 'gombak' };
  assert.equal(avatars.AVATARS.length, 9);
  members.updateProfile(db, id, { ...base, avatar: 'melayu-pt', username: 'siti', has_position: 'ya', pos_1: 'ajk', pos_org_1: 'a:gpms' });
  assert.equal(members.getProfile(db, id).avatar, 'melayu-pt');
  members.updateProfile(db, id, { ...base, avatar: '<script>' });
  assert.equal(members.getProfile(db, id).avatar, null);
  members.deleteAccount(db, id);
  const p = members.getProfile(db, id);
  assert.equal(p.username, null);
  assert.equal(p.positions.length, 0);
});

test('HTTP: profile page saves jawatan, avatar shows in header, username login works', async () => {
  const db = openDb(':memory:');
  newMember(db);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ email: 'siti@x.my', password: 'password1', next: '/akaun' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(`${base}/profil`, { headers: { cookie } });
    let html = await r.text();
    assert.match(html, /Ada jawatan|memegang jawatan/);
    assert.match(html, /name="avatar" value="india-p"/);
    r = await fetch(`${base}/profil`, { method: 'POST', redirect: 'manual', headers: { cookie },
      body: new URLSearchParams({ name: 'Siti', gender: 'P', district: 'gombak', affiliate: 'st-john', username: 'siti_a',
        avatar: 'melayu-pt', has_position: 'ya', pos_1: 'bendahari', pos_org_1: 'a:st-john' }) });
    assert.equal(r.status, 302);
    r = await fetch(`${base}/akaun`, { headers: { cookie } });
    html = await r.text();
    assert.match(html, /class="avatar pic"/);
    assert.match(html, /Bendahari/);
    // a failed save keeps the jawatan rows the member typed
    r = await fetch(`${base}/profil`, { method: 'POST', headers: { cookie },
      body: new URLSearchParams({ name: 'Siti', gender: 'P', district: 'gombak', has_position: 'ya', pos_1: 'lain', pos_org_1: 'a:gpms' }) });
    assert.equal(r.status, 400);
    html = await r.text();
    assert.match(html, /<option value="lain" selected>Lain-lain \(nyatakan\)<\/option>/);
    r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ email: 'siti_a', password: 'password1', next: '/akaun' }) });
    assert.equal(r.status, 302);
  } finally { server.close(); }
});
