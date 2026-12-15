process.env.NODE_ENV = 'test';
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pmbs-'));

const test = require('node:test');
const assert = require('node:assert');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const auth = require('../src/auth');
const settings = require('../src/settings');

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PDF = Buffer.from('%PDF-1.4\n%test\n');
const UPLOADS = ['gambar', 'ic_calon', 'ic_pencadang', 'ic_penyokong', 'insolvensi', 'borang', 'syarat'];

function start(db, now, locked = false) {
  const app = createApp(db, { now: () => now.value, locked });
  return new Promise((resolve) => {
    const srv = app.listen(0, () => resolve({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// Minimal browser: keeps the session cookie.
function client(base) {
  let cookie = '';
  const req = async (method, url, body, extraHeaders = {}) => {
    const headers = { ...extraHeaders };
    if (cookie) headers.cookie = cookie;
    let payload = body;
    if (body && !(body instanceof FormData)) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body).toString();
    }
    const r = await fetch(base + url, { method, headers, body: payload, redirect: 'manual' });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    return { status: r.status, location: r.headers.get('location'), text: await r.text(), type: r.headers.get('content-type') };
  };
  return { get: (u, h) => req('GET', u, null, h), post: (u, b, h) => req('POST', u, b, h) };
}

const person = {
  position: 'presiden', name: 'Ahmad Faris bin Ali', ic: '000101-10-1235', phone: '012-3456789',
  address: 'No. 1, Jalan Belia, 40000 Shah Alam', occupation: '', employer: '', org: 'daerah:petaling', org_role: 'Setiausaha',
  citizen: 'on', insolvency: 'tidak-bankrap',
  pencadang_name: 'Siti Aminah', pencadang_ic: '990505-14-5678', pencadang_org: 'daerah:petaling',
  penyokong_name: 'Lim Wei Jie', penyokong_ic: '010203-08-1112', penyokong_org: 'st-john',
  email: 'calon1@example.com', password: 'rahsia1234', password2: 'rahsia1234', consent: 'on', declare: 'on',
};

function form(fields, skipFile) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  for (const k of UPLOADS) {
    if (k === skipFile) continue;
    fd.append(k, new Blob([k === 'gambar' ? JPG : PDF]), k === 'gambar' ? 'foto.jpg' : `${k}.pdf`);
  }
  return fd;
}

test('nomination to published candidate and manifesto', async (t) => {
  const db = openDb(':memory:');
  process.env.ADMIN_EMAIL = 'jk1@mbs.test'; process.env.ADMIN_PASSWORD = 'jkpass1234';
  const now = { value: new Date('2027-11-01T02:00:00Z') };
  const { srv, base } = await start(db, now);
  t.after(() => srv.close());
  auth.createAdmin(db, { name: 'AJK Dua', email: 'jk2@mbs.test', password: 'jkpass1234' });
  auth.createAdmin(db, { name: 'AJK Tiga', email: 'jk3@mbs.test', password: 'jkpass1234' });
  settings.setSettings(db, {
    submit_open_at: '2027-11-01T02:00:00Z', submit_close_at: '2027-11-01T09:00:00Z', announce_at: '2027-11-24T01:00:00Z',
    withdraw_close_at: '2027-11-26T09:00:00Z', campaign_start_at: '2027-11-24T01:00:00Z', campaign_end_at: '2027-11-30T16:00:00Z',
    vote_at: '2027-12-01T01:00:00Z',
  });

  const c = client(base);
  // Rules enforced on submit.
  let r = await c.post('/hantar', form({ ...person, ic: '960101-10-1111' }));
  assert.match(r.text, /lahir pada tahun 1997 atau selepasnya/);
  r = await c.post('/hantar', form({ ...person, org: 'st-john', pencadang_org: 'st-john' }));
  assert.match(r.text, /Badan Bersekutu tidak boleh bertanding/);
  r = await c.post('/hantar', form({ ...person, penyokong_org: 'daerah:petaling' }));
  assert.match(r.text, /Penyokong mesti daripada pertubuhan lain/);
  r = await c.post('/hantar', form({ ...person, pencadang_org: 'abim' }));
  assert.match(r.text, /Pencadang mesti daripada pertubuhan yang sama/);
  r = await c.post('/hantar', form(person, 'insolvensi'));
  assert.match(r.text, /Sila muat naik Penyata status insolvensi/);
  const bad = form(person); bad.set('gambar', new Blob([PDF]), 'foto.jpg');
  r = await c.post('/hantar', bad);
  assert.match(r.text, /format tidak diterima/);
  r = await c.post('/hantar', form({ ...person, position: 'juru-audit' }));
  assert.match(r.text, /bukan pegawai MBS/);

  // Valid submission logs the candidate in.
  r = await c.post('/hantar', form(person));
  assert.equal(r.status, 303); assert.equal(r.location, '/ruang-calon?m=submitted');
  r = await c.get('/ruang-calon');
  assert.match(r.text, /PMBS27-0001/); assert.match(r.text, /Disahkan oleh 0 daripada 3 AJK/);
  const stored = db.prepare('SELECT * FROM nominations').get();
  assert.ok(!JSON.stringify(stored).includes('000101101235'), 'IC must not be stored in clear');

  // Same pencadang can't back another candidate for the same post; same IC can't stand twice.
  const c2 = client(base);
  r = await c2.post('/hantar', form({ ...person, ic: '020202-10-2223', email: 'calon2@example.com', penyokong_ic: '030303-10-3334' }));
  assert.match(r.text, /Pencadang ini telah mencadang/);
  r = await c2.post('/hantar', form({ ...person, position: 'naib-presiden', email: 'calon2@example.com' }));
  assert.match(r.text, /sudah wujud \(PMBS27-0001\)/);

  // Form closed after the deadline.
  now.value = new Date('2027-11-01T09:00:01Z');
  r = await c2.post('/hantar', form({ ...person, ic: '020202-10-2223', email: 'x@example.com', position: 'ahli-majlis' }));
  assert.match(r.text, /tidak dibuka/);

  // Calon page hidden; photo not public.
  r = await c2.get('/calon');
  assert.match(r.text, /belum diumumkan/);
  const photo = db.prepare("SELECT id FROM documents WHERE kind = 'gambar'").get().id;
  assert.equal((await c2.get(`/foto/${photo}`)).status, 404);
  assert.equal((await c.get(`/foto/${photo}`)).status, 200, 'owner sees own photo');

  // Three different AJK accept.
  for (const [i, email] of ['jk1@mbs.test', 'jk2@mbs.test', 'jk3@mbs.test'].entries()) {
    const a = client(base);
    r = await a.post('/admin/log-masuk', { email, password: 'jkpass1234' });
    assert.equal(r.location, '/?m=login');
    r = await a.post('/admin/pencalonan/1/terima', { note: '' });
    assert.equal(r.status, 303);
    if (i === 0) {
      r = await a.post('/admin/pencalonan/1/terima', { note: '' });
      assert.match(r.text, /telah pun menerima/);
    }
  }
  assert.equal(db.prepare('SELECT status FROM nominations WHERE id = 1').get().status, 'accepted');

  // Publish: candidate still hidden until display approved.
  const admin = client(base);
  await admin.post('/admin/log-masuk', { email: 'jk1@mbs.test', password: 'jkpass1234' });
  await admin.post('/admin/terbit', { on: '1' });
  r = await c2.get('/calon');
  assert.doesNotMatch(r.text, /Ahmad Faris/);
  await admin.post('/admin/pencalonan/1/paparan', { on: '1' });
  await admin.post('/admin/nombor', {});
  r = await c2.get('/calon');
  assert.match(r.text, /Ahmad Faris/); assert.match(r.text, /class="num">1</);
  assert.doesNotMatch(r.text, /1235|Shah Alam|012-3456789/, 'no IC, address or phone in public');
  assert.equal((await c2.get(`/foto/${photo}`)).status, 200);

  // Manifesto: draft, submit, approve, shown on Kempen.
  now.value = new Date('2027-11-25T01:00:00Z');
  const body = 'Saya akan memperkasa belia Selangor melalui program kepimpinan, keusahawanan dan sukarelawan di setiap daerah serta memastikan suara belia didengari dalam setiap dasar negeri yang berkaitan dengan masa depan mereka bersama-sama rakan pertubuhan belia.';
  const mf = (action, extra = {}) => { const f = new FormData(); for (const [k, v] of Object.entries({ vision: 'Belia teguh, Selangor maju', focus1: 'Kepimpinan', body, action, ...extra })) f.append(k, v); return f; };
  r = await c.post('/ruang-calon/manifesto', mf('submit'));
  assert.match(r.text, /etika kempen/);
  r = await c.post('/ruang-calon/manifesto', mf('submit', { ethics: 'on' }));
  assert.equal(r.location, '/ruang-calon?m=sent');
  r = await c2.get('/kempen');
  assert.doesNotMatch(r.text, /Belia teguh/);
  await admin.post('/admin/manifesto/1/lulus', {});
  r = await c2.get('/kempen');
  assert.match(r.text, /Belia teguh, Selangor maju/);

  // Complaint.
  r = await c2.post('/kempen/aduan', { name: 'Pengadu', contact: '0123', nomination_id: '1', details: 'Calon memberi hadiah kepada pengundi.' });
  assert.equal(r.location, '/kempen?m=complaint');
  assert.equal(db.prepare('SELECT COUNT(*) c FROM complaints').get().c, 1);

  // Manifestos hidden once campaign is over.
  now.value = new Date('2027-11-30T16:00:01Z');
  r = await c2.get('/kempen');
  assert.match(r.text, /Tempoh berkempen telah tamat/);
});

test('reject, appeal, withdraw and cross-site posts', async (t) => {
  const db = openDb(':memory:');
  process.env.ADMIN_EMAIL = 'jk1@mbs.test'; process.env.ADMIN_PASSWORD = 'jkpass1234';
  const now = { value: new Date('2027-11-01T03:00:00Z') };
  const { srv, base } = await start(db, now);
  t.after(() => srv.close());
  settings.setSettings(db, { submit_open_at: '2027-11-01T02:00:00Z', submit_close_at: '2027-11-01T09:00:00Z', withdraw_close_at: '2027-11-26T09:00:00Z' });

  const c = client(base);
  await c.post('/hantar', form(person));
  const admin = client(base);
  await admin.post('/admin/log-masuk', { email: 'jk1@mbs.test', password: 'jkpass1234' });
  let r = await admin.post('/admin/pencalonan/1/tolak', { reason: 'Cop pertubuhan tiada.' });
  assert.equal(r.status, 303);
  r = await c.get('/ruang-calon');
  assert.match(r.text, /Cop pertubuhan tiada/); assert.match(r.text, /Buat rayuan/);
  r = await c.post('/ruang-calon/rayuan', { appeal: 'Borang yang bercop dilampirkan semula bersama rayuan ini.' });
  assert.equal(r.location, '/ruang-calon?m=appealed');
  await admin.post('/admin/pencalonan/1/rayuan', { outcome: 'reinstated' });
  assert.equal(db.prepare('SELECT status FROM nominations').get().status, 'submitted');

  // Appeal window closes after 24 hours.
  await admin.post('/admin/pencalonan/1/tolak', { reason: 'Masih tidak lengkap.' });
  db.prepare("UPDATE nominations SET appeal_at = NULL, appeal_outcome = NULL").run();
  now.value = new Date(now.value.getTime() + 25 * 3600e3);
  r = await c.post('/ruang-calon/rayuan', { appeal: 'Rayuan kedua yang dihantar terlalu lewat untuk diterima.' });
  assert.match(r.text, /Tempoh rayuan/);

  // Cross-site form posts are refused.
  r = await c.post('/ruang-calon/tarik-diri', { confirm: 'on' }, { origin: 'https://evil.example' });
  assert.equal(r.status, 403);

  // Withdraw (new nomination since the first was rejected).
  now.value = new Date('2027-11-01T04:00:00Z');
  const c3 = client(base);
  r = await c3.post('/hantar', form({ ...person, ic: '020202-10-2223', email: 'calon3@example.com', pencadang_ic: '980808-10-8889', penyokong_ic: '970707-10-7776' }));
  assert.equal(r.status, 303);
  r = await c3.post('/ruang-calon/tarik-diri', { confirm: 'on', reason: 'Urusan peribadi' });
  assert.equal(r.location, '/ruang-calon?m=withdrawn');
  now.value = new Date('2027-11-27T00:00:00Z');
  r = await c3.get('/ruang-calon');
  assert.match(r.text, /Menarik diri/);
});

test('settings validation and admin-only pages', async (t) => {
  const db = openDb(':memory:');
  const now = { value: new Date() };
  const { srv, base } = await start(db, now);
  t.after(() => srv.close());
  const anon = client(base);
  for (const u of ['/admin', '/admin/tetapan', '/admin/eksport.csv', '/admin/fail/1']) {
    assert.equal((await anon.get(u)).status, 303, u);
  }
  const a = client(base);
  await a.post('/admin/log-masuk', { email: 'jk1@mbs.test', password: 'jkpass1234' });
  const r = await a.post('/admin/tetapan', { ...settings.DEFAULTS, submit_open_at: '2027-11-02T10:00', submit_close_at: '2027-11-01T17:00' });
  assert.match(r.text, /Susunan tarikh/);
  const ok = await a.post('/admin/tetapan', { ...settings.DEFAULTS, submit_open_at: '2027-11-01T10:00', submit_close_at: '2027-11-01T17:00' });
  assert.equal(ok.status, 303);
  assert.equal(settings.getSettings(db).submit_open_at, '2027-11-01T02:00:00.000Z', 'input read as Malaysia time');
  const csv = await a.get('/admin/eksport.csv');
  assert.match(csv.type, /text\/csv/);
});

test('locked portal: only JK admins get in, search engines blocked', async (t) => {
  const db = openDb(':memory:');
  process.env.ADMIN_EMAIL = 'jk1@mbs.test'; process.env.ADMIN_PASSWORD = 'jkpass1234';
  const now = { value: new Date('2027-11-01T03:00:00Z') };
  const { srv, base } = await start(db, now, true);
  t.after(() => srv.close());
  settings.setSettings(db, { submit_open_at: '2027-11-01T02:00:00Z', submit_close_at: '2027-11-01T09:00:00Z' });
  const anon = client(base);
  // Before login the home page is just the login page.
  const homeAnon = await anon.get('/');
  assert.equal(homeAnon.status, 200);
  assert.match(homeAnon.text, /action="\/admin\/log-masuk"/);
  assert.doesNotMatch(homeAnon.text, /Aliran kerja/);
  assert.doesNotMatch(homeAnon.text, /<header>/, 'login page has no menu');
  for (const u of ['/taklimat', '/hantar', '/calon', '/kempen', '/ruang-calon', '/admin', '/nope']) {
    const r = await anon.get(u);
    assert.equal(r.status, 303, u); assert.equal(r.location, '/', u);
  }
  assert.equal((await anon.post('/hantar', form(person))).status, 403);
  assert.equal((await anon.post('/ruang-calon/log-masuk', { email: 'a@b.c', password: 'x' })).status, 403);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM nominations').get().c, 0);
  const login = await anon.get('/admin/log-masuk');
  assert.equal(login.status, 200);
  assert.match(login.text, /<meta name="robots" content="noindex, nofollow">/);
  assert.doesNotMatch(login.text, /href="\/kempen"/, 'no public nav for visitors');
  const robots = await anon.get('/robots.txt');
  assert.match(robots.text, /Disallow: \//);
  const head = await fetch(base + '/admin/log-masuk');
  assert.equal(head.headers.get('x-robots-tag'), 'noindex, nofollow');
  // A JK admin can still open every page.
  const bad = await anon.post('/admin/log-masuk', { email: 'jk1@mbs.test', password: 'salah' });
  assert.equal(bad.status, 401); assert.match(bad.text, /E-mel atau kata laluan salah/);
  const a = client(base);
  const li = await a.post('/admin/log-masuk', { email: 'jk1@mbs.test', password: 'jkpass1234' });
  assert.equal(li.location, '/?m=login');
  // After login the home page is the landing page: workflow and features.
  const landing = await a.get('/');
  assert.match(landing.text, /Aliran kerja/);
  assert.match(landing.text, /Ciri-ciri portal/);
  assert.match(landing.text, /Selamat datang/);
  assert.match(landing.text, /3\. Hantar borang pencalonan/, 'submission window open now');
  assert.equal((await a.get('/admin/log-masuk')).location, '/');
  for (const u of ['/', '/taklimat', '/hantar', '/calon', '/kempen', '/admin']) assert.equal((await a.get(u)).status, 200, u);
});
