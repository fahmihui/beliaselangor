// Phase 2: meetings, documents, invitations, QR + manual attendance, quorum,
// minutes workflow and export, action items. Needs TEST_DB_NAME (see the other test).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const sso = require('../src/sso');
const qr = require('../src/qr');
const { fromLocal, fmtClock, fmtDay } = require('../src/time');
const { parseAgenda } = require('../src/minutes');
const { driveUrl, meetUrl } = require('../src/meetings');

test('time, agenda and link helpers', () => {
  const d = fromLocal('2026-12-18T20:30');
  assert.equal(d.toISOString(), '2026-12-18T12:30:00.000Z');
  assert.equal(fmtDay(d), 'Jumaat, 18 Disember 2026');
  assert.equal(fmtClock(d), '8.30 malam');
  assert.equal(fmtClock(fromLocal('2026-12-18T09:05')), '9.05 pagi');
  const a = parseAgenda('1. Ucapan Aluan\nProgram akan datang\n- TOT Madani\n- ADUN Muda\n\nHal-hal lain');
  assert.deepEqual(a.map((x) => x.title), ['Ucapan Aluan', 'Program akan datang', 'Hal-hal lain']);
  assert.deepEqual(a[1].subs, ['TOT Madani', 'ADUN Muda']);
  assert.ok(driveUrl('https://drive.google.com/file/d/abc/view'));
  assert.equal(driveUrl('https://evil.example/drive.google.com'), null);
  assert.equal(driveUrl('http://drive.google.com/x'), null);
  assert.equal(meetUrl(''), '');
  assert.equal(meetUrl('https://zoom.us/j/1'), null);
});

test('QR tokens rotate and passes expire', () => {
  const s = qr.newSecret();
  const t0 = 1_800_000_000_000;
  const tok = qr.tokenFor(s, t0);
  assert.ok(qr.checkToken(s, tok, t0));
  assert.ok(qr.checkToken(s, tok, t0 + 60e3));
  assert.ok(!qr.checkToken(s, tok, t0 + 120e3));
  assert.ok(!qr.checkToken(qr.newSecret(), tok, t0));
  const pass = qr.issuePass(s, 7, t0);
  assert.ok(qr.checkPass(s, 7, pass, t0 + 60e3));
  assert.ok(!qr.checkPass(s, 8, pass, t0));
  assert.ok(!qr.checkPass(s, 7, pass, t0 + 16 * 60e3));
});

const dbEnv = process.env.TEST_DB_NAME;
test('HTTP: meeting lifecycle', { skip: !dbEnv && 'set TEST_DB_NAME to run' }, async () => {
  const { poolFromEnv, migrate } = require('../src/db');
  const { createApp } = require('../src/app');
  const pool = poolFromEnv({ DB_NAME: dbEnv, DB_USER: process.env.TEST_DB_USER, DB_PASSWORD: process.env.TEST_DB_PASSWORD });
  for (const t of ['minutes_files', 'actions', 'minutes_history', 'minutes', 'attendance', 'meeting_documents', 'meeting_invitees', 'meetings', 'sessions', 'used_tickets', 'audit_log', 'users', 'schema_migrations']) await pool.query(`DROP TABLE IF EXISTS ${t}`);
  await migrate(pool);
  const SECRET = 's2'; const BASE = 'http://localhost:3998';
  const server = createApp(pool, { SSO_SECRET: SECRET, BASE_URL: BASE, AHLI_URL: 'https://ahli.example' }).listen(3998);
  const ticket = (sub, email, role = 'member') => sso.sign({ sub, email, name: `Nama ${sub}`, role, aud: BASE,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 120, jti: crypto.randomBytes(9).toString('base64url') }, SECRET);
  const get = (p, cookie) => fetch(BASE + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const post = (p, body, cookie) => fetch(BASE + p, { method: 'POST', redirect: 'manual',
    headers: { cookie: cookie || '', origin: BASE, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const login = async (sub, email, role) => (await get(`/sso/kembali?ticket=${encodeURIComponent(ticket(sub, email, role))}`)).headers.get('set-cookie').split(';')[0];
  const loc = (r) => r.headers.get('location');
  try {
    const admin = await login(1, 'admin@x.my', 'admin');
    await post('/admin/pengguna', { email: 'sua@x.my', role: 'urusetia', jawatan: 'Setiausaha Agung' }, admin);
    await post('/admin/pengguna', { email: 'pres@x.my', role: 'pengesah', jawatan: 'Presiden' }, admin);
    const sua = await login(2, 'sua@x.my');
    const pres = await login(3, 'pres@x.my');
    const ahli = await login(4, 'ahli@x.my');
    const luar = await login(5, 'luar@x.my');

    // Create (bad then good).
    const startLocal = new Date(Date.now() + 8 * 3600e3 + 30 * 60e3).toISOString().slice(0, 16);
    assert.equal((await post('/m/baru', { ref: 'AMT 03/2026', title: 'X', starts_at: 'bad' }, sua)).status, 400);
    assert.equal((await post('/m/baru', { ref: 'AMT 03/2026', title: 'X', starts_at: startLocal, meet_url: 'https://zoom.us/j/1' }, sua)).status, 400);
    assert.equal((await post('/m/baru', { ref: 'A', title: 'X', starts_at: startLocal }, ahli)).status, 403);
    const r = await post('/m/baru', { ref: 'AMT 03/2026', title: 'Mesyuarat Ahli Majlis Tertinggi Bil. 03/2026', starts_at: startLocal,
      venue: 'PLK Meru', mode: 'hibrid', meet_url: 'https://meet.google.com/abc-defg-hij', agenda: 'Ucapan Aluan\nProgram akan datang\n- TOT Madani\nHal-hal lain' }, sua);
    const id = Number(loc(r).match(/\/m\/(\d+)/)[1]);
    assert.match(await (await get(`/m/${id}`, sua)).text(), /Mulakan Google Meet/);

    // Not invited: cannot see.
    assert.equal((await get(`/m/${id}`, ahli)).status, 404);

    // Documents: Drive only.
    assert.match(loc(await post(`/m/${id}/dokumen`, { title: 'Agenda', url: 'https://example.com/x' }, sua)), /baddoc/);
    assert.match(loc(await post(`/m/${id}/dokumen`, { title: 'Agenda mesyuarat', note: 'Atur cara', url: 'https://drive.google.com/file/d/abc/view' }, sua)), /docadded/);

    // Invite: 2 ahli (one with no account yet) + 1 turut hadir.
    await post(`/m/${id}/jemput`, { senarai: 'ahli@x.my, AMT\nbaru@x.my, Naib Presiden\nbukan-emel', category: 'ahli' }, sua);
    await post(`/m/${id}/jemput`, { senarai: 'sua@x.my, Setiausaha Agung', category: 'turut_hadir' }, sua);
    assert.match(await (await get(`/m/${id}`, ahli)).text(), /Agenda mesyuarat/);
    let page = await (await get(`/m/${id}/kehadiran`, sua)).text();
    assert.match(page, /0\/2/); // quorum: 2 ahli invited -> 2 needed

    // QR check-in: signed in + invited.
    const [[m]] = await pool.query('SELECT qr_secret FROM meetings WHERE id = ?', [id]);
    const tok = qr.tokenFor(m.qr_secret);
    assert.match(await (await get(`/hadir/${id}/${tok}`, ahli)).text(), /Kehadiran direkodkan/);
    assert.match(await (await get(`/hadir/${id}/${tok}`, ahli)).text(), /sudah direkodkan/);
    assert.match(await (await get(`/hadir/${id}/${tok}`, luar)).text(), /tiada dalam senarai jemputan/);
    assert.equal((await get(`/hadir/${id}/AAAAAAAAAAAAAAAA`, ahli)).status, 400);
    // Signed out: pass cookie through sign-in.
    const so = await get(`/hadir/${id}/${tok}`);
    assert.match(loc(so), /\/log-masuk\?next=%2Fhadir%2F\d+%2Fteruskan/);
    const passCookie = so.headers.get('set-cookie').split(';')[0];
    const baru = await login(6, 'baru@x.my');
    assert.match(await (await get(`/hadir/${id}/teruskan`, `${baru}; ${passCookie}`)).text(), /Kehadiran direkodkan/);
    assert.match(await (await get(`/hadir/${id}/teruskan`, baru)).text(), /Sesi imbasan telah tamat/);
    // Manual turut hadir + guest.
    const [[suaRow]] = await pool.query('SELECT id FROM users WHERE email = ?', ['sua@x.my']);
    await post(`/m/${id}/kehadiran/${suaRow.id}`, { hadir: '1' }, sua);
    await post(`/m/${id}/tetamu`, { name: 'Wan Sekretariat', jawatan: 'Sekretariat', category: 'turut_hadir' }, sua);
    page = await (await get(`/m/${id}/kehadiran`, sua)).text();
    assert.match(page, /2\/2/);
    assert.match(page, /Korum dicapai/);
    assert.equal((await get(`/m/${id}/qr.svg`, ahli)).status, 403);
    assert.match(await (await get(`/m/${id}/qr.svg`, sua)).text(), /<svg/);

    // Minutes: draft -> SUA review -> Presiden approves; ahli sees only after approval.
    assert.match(await (await get(`/m/${id}/minit`, sua)).text(), /Ucapan Aluan/);
    await post(`/m/${id}/minit`, { count: '3', title_0: 'Ucapan Aluan', points_0: 'Dato\' Presiden mengucapkan tahniah.\nPenghargaan kepada sekretariat.', tindakan_0: '',
      title_1: 'Program akan datang', points_1: 'TOT Madani 21-23 Februari.', tindakan_1: 'SUA', title_2: 'Hal-hal lain', points_2: '', tindakan_2: '' }, sua);
    assert.match((await (await get(`/m/${id}/minit`, ahli)).text()), /Minit belum disahkan/);
    assert.match(loc(await post(`/m/${id}/minit/sahkan`, {}, pres)), /locked/);
    assert.equal((await post(`/m/${id}/minit/hantar`, {}, pres)).status, 403);
    assert.match(loc(await post(`/m/${id}/minit/hantar`, {}, sua)), /hantar/);
    assert.match(loc(await post(`/m/${id}/minit`, { count: '0' }, sua)), /locked/);
    assert.match(loc(await post(`/m/${id}/minit/sahkan`, {}, pres)), /sahkan/);
    const view = await (await get(`/m/${id}/minit`, ahli)).text();
    assert.match(view, /2\.1<\/b> TOT Madani/);
    const docx = await get(`/m/${id}/minit.docx`, ahli);
    assert.equal(docx.status, 200);
    assert.equal(Buffer.from(await docx.arrayBuffer()).subarray(0, 2).toString(), 'PK');
    const print = await (await get(`/m/${id}/minit/cetak`, sua)).text();
    assert.match(print, /MINIT MESYUARAT AHLI MAJLIS TERTINGGI BIL\. 03\/2026/);
    assert.match(print, /NAMA 4<\/td><td>AMT/);
    assert.match(print, /Turut Hadir/);
    assert.match(print, /WAN SEKRETARIAT/);

    // Actions.
    const [[ahliRow]] = await pool.query('SELECT id FROM users WHERE email = ?', ['ahli@x.my']);
    assert.equal((await post(`/m/${id}/tindakan`, { task: 'x' }, ahli)).status, 403);
    await post(`/m/${id}/tindakan`, { minit_ref: '2.1', task: 'Sediakan kertas kerja', owner: 'Biro Program', owner_user_id: String(ahliRow.id), due_date: '2020-01-01' }, sua);
    let mine = await (await get('/tindakan?s=lewat', ahli)).text();
    assert.match(mine, /Sediakan kertas kerja/);
    const [[act]] = await pool.query('SELECT id FROM actions');
    await post(`/tindakan/${act.id}`, { status: 'selesai', progress: 'Dihantar' }, ahli);
    assert.equal((await pool.query('SELECT status FROM actions WHERE id = ?', [act.id]))[0][0].status, 'selesai');
    assert.equal((await post(`/tindakan/${act.id}`, { status: 'belum' }, luar)).status, 403);
    assert.match(await (await get(`/m/${id}`, sua)).text(), /1\/1/);

    // Archive.
    await post(`/m/${id}/arkib`, {}, sua);
    assert.match(await (await get('/arkib', sua)).text(), /AMT 03\/2026/);
    assert.doesNotMatch(await (await get('/', sua)).text(), /AMT 03\/2026/);
  } finally {
    server.close();
    await pool.end();
  }
});
