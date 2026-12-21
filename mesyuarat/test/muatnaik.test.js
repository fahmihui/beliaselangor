// Uploading existing (already published) minutes as PDF / Word.
// The HTTP part needs TEST_DB_NAME (see mesyuarat.test.js).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const sso = require('../src/sso');
const mf = require('../src/minitfile');
const minutes = require('../src/minutes');
const { fromLocal } = require('../src/time');

const sampleDocx = () => minutes.toDocx({
  meeting: { ref: 'AMT 01/2026', title: 'Mesyuarat AMT MBS Bil.01/2026', starts_at: fromLocal('2026-02-08T12:30'), ends_at: fromLocal('2026-02-08T15:00'), venue: 'Wyndham Ion Majestic, Genting Highlands' },
  attendance: [{ name: 'Ali', jawatan: 'Presiden', category: 'ahli' }],
  items: [
    { title: 'Ucapan aluan', points: ['Presiden mengalu-alukan ahli.'], tindakan: 'Makluman' },
    { title: 'Hari Belia Negara Selangor 2026', points: ['Tarikh dipinda.'], tindakan: 'MBD K.Langat' },
    { title: 'Tadbir urus kewangan', points: ['Audit dalaman.'], tindakan: 'Bendahari Agung' },
  ],
  preparedBy: { name: 'SUA' }, approvedBy: { name: 'Presiden' }, status: 'disahkan',
});

test('reads dates, times and references from minutes', async () => {
  assert.equal(mf.parseTarikh('8 Februari 2026, Ahad'), '2026-02-08');
  assert.equal(mf.parseTarikh('14 Febuari 2025, Jumaat'), '2025-02-14');
  assert.deepEqual(mf.parseMasa('12:30 t/hari - 3:00 petang'), ['12:30', '15:00']);
  assert.deepEqual(mf.parseMasa('09:30 pagi - 11:50 pagi'), ['09:30', '11:50']);
  assert.deepEqual(mf.parseMasa('8.30 malam'), ['20:30']);
  assert.equal(mf.refFrom('MINIT MESYUARAT AMT MBS BIL.01/2026'), 'AMT 01/2026');
  assert.equal(mf.refFrom('MINIT MESYUARAT AMT MBS BIL.02/2024-2027'), 'AMT 02/2024-2027');
  assert.equal(mf.driveId('https://drive.google.com/file/d/146zAcqwauYlbJe0u3legrjaP7xEXgZc5/view?usp=sharing').id, '146zAcqwauYlbJe0u3legrjaP7xEXgZc5');
  assert.equal(mf.driveId('https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit').doc, true);
  assert.equal(mf.driveId('https://evil.example/file/d/146zAcqwauYlbJe0u3legrjaP7xEXgZc5'), null);
  assert.equal(mf.driveId('http://drive.google.com/file/d/146zAcqwauYlbJe0u3legrjaP7xEXgZc5'), null);
  assert.equal(mf.kindOf(Buffer.from('hello')), null);
  assert.equal(mf.kindOf(Buffer.from('%PDF-1.7 broken')), 'pdf');
  // A broken PDF is still accepted, just with nothing read from it.
  assert.deepEqual(await mf.read(Buffer.from('%PDF-1.7 broken'), 'pdf'), { details: {}, actions: [] });
  const doc = await sampleDocx();
  assert.equal(mf.kindOf(doc), 'docx');
  const r = await mf.read(doc, 'docx');
  assert.deepEqual(r.actions.map((a) => [a.minit_ref, a.owner]), [['2', 'MBD K.Langat'], ['3', 'Bendahari Agung']]);
  assert.equal(r.details.venue, 'Wyndham Ion Majestic, Genting Highlands');
});

const dbEnv = process.env.TEST_DB_NAME;
test('HTTP: upload existing minutes', { skip: !dbEnv && 'set TEST_DB_NAME to run' }, async () => {
  const { poolFromEnv, migrate } = require('../src/db');
  const { createApp } = require('../src/app');
  const pool = poolFromEnv({ DB_NAME: dbEnv, DB_USER: process.env.TEST_DB_USER, DB_PASSWORD: process.env.TEST_DB_PASSWORD });
  for (const t of ['minutes_files', 'actions', 'minutes_history', 'minutes', 'attendance', 'meeting_documents', 'meeting_invitees', 'meetings', 'sessions', 'used_tickets', 'audit_log', 'users', 'schema_migrations']) await pool.query(`DROP TABLE IF EXISTS ${t}`);
  await migrate(pool);
  const SECRET = 's3'; const BASE = 'http://localhost:3997';
  const server = createApp(pool, { SSO_SECRET: SECRET, BASE_URL: BASE, AHLI_URL: 'https://ahli.example' }).listen(3997);
  const ticket = (sub, email, role = 'member') => sso.sign({ sub, email, name: `Nama ${sub}`, role, aud: BASE,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 120, jti: crypto.randomBytes(9).toString('base64url') }, SECRET);
  const get = (p, cookie) => fetch(BASE + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const post = (p, body, cookie) => fetch(BASE + p, { method: 'POST', redirect: 'manual',
    headers: { cookie: cookie || '', origin: BASE, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const upload = (p, buf, name, cookie) => {
    const fd = new FormData();
    fd.append('fail', new Blob([buf]), name);
    return fetch(BASE + p, { method: 'POST', redirect: 'manual', headers: { cookie, origin: BASE }, body: fd });
  };
  const login = async (sub, email, role) => (await get(`/sso/kembali?ticket=${encodeURIComponent(ticket(sub, email, role))}`)).headers.get('set-cookie').split(';')[0];
  const loc = (r) => r.headers.get('location');
  try {
    const admin = await login(1, 'admin@x.my', 'admin');
    await post('/admin/pengguna', { email: 'sua@x.my', role: 'urusetia' }, admin);
    const sua = await login(2, 'sua@x.my');
    const ahli = await login(3, 'ahli@x.my');
    const doc = await sampleDocx();

    // Only Urus Setia; only PDF / Word.
    assert.equal((await get('/minit/muat-naik', ahli)).status, 403);
    assert.equal((await upload('/minit/muat-naik', doc, 'm.docx', ahli)).status, 403);
    const bad = await upload('/minit/muat-naik', Buffer.from('just text'), 'm.txt', sua);
    assert.equal(bad.status, 400);
    assert.match(await bad.text(), /PDF atau Word/);
    const big = await upload('/minit/muat-naik', Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(mf.MAX_BYTES + 10)]), 'b.pdf', sua);
    assert.match(await big.text(), /10 MB/);

    // Upload -> review page prefilled from the file.
    const up = await upload('/minit/muat-naik', doc, 'Minit AMT 01-2026.docx', sua);
    assert.equal(up.status, 302);
    const review = loc(up);
    const page = await (await get(review, sua)).text();
    assert.match(page, /value="AMT 01\/2026"/);
    assert.match(page, /value="2026-02-08T12:30"/);
    assert.match(page, /MBD K.Langat/);
    assert.equal((await get(review, admin)).status, 200); // admin may finish it
    assert.equal((await get(review, ahli)).status, 403);

    // Confirm: meeting created, minutes approved from the file, chosen actions added.
    const done = await post(review, { ref: 'AMT 01/2026', title: 'Mesyuarat AMT MBS Bil.01/2026', starts_at: '2026-02-08T12:30', ends_at: '2026-02-08T15:00',
      venue: 'Genting', mode: 'fizikal', approved_on: '2026-03-14', count: '4',
      ambil_0: '1', ref_0: '2', task_0: 'Hari Belia Negara Selangor 2026', owner_0: 'MBD K.Langat', due_1: '2026-05-01',
      ref_1: '3', task_1: 'Tadbir urus kewangan', owner_1: 'Bendahari Agung', ambil_1: '1', due_1x: '', selesai_1: '1',
      ambil_2: '1', task_2: '', ambil_3: '' }, sua);
    assert.equal(done.status, 302);
    const id = Number(loc(done).match(/\/m\/(\d+)\/minit/)[1]);
    const [[min]] = await pool.query('SELECT status, source, approved_at FROM minutes WHERE meeting_id = ?', [id]);
    assert.equal(min.status, 'disahkan');
    assert.equal(min.source, 'muat_naik');
    assert.equal(min.approved_at.toISOString().slice(0, 10), '2026-03-14');
    const [acts] = await pool.query('SELECT minit_ref, owner, status FROM actions WHERE meeting_id = ? ORDER BY id', [id]);
    assert.deepEqual(acts.map((a) => [a.minit_ref, a.owner, a.status]), [['2', 'MBD K.Langat', 'belum'], ['3', 'Bendahari Agung', 'selesai']]);
    assert.equal((await get(review, sua)).status, 404); // pending upload is used up

    // Minutes page shows the file; download works; editor and exports are closed.
    const mp = await (await get(`/m/${id}/minit`, sua)).text();
    assert.match(mp, /Minit AMT 01-2026\.docx/);
    assert.match(mp, /Muat turun Word/);
    const dl = await get(`/m/${id}/minit/fail?muat=1`, sua);
    assert.equal(dl.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.match(dl.headers.get('content-disposition'), /^attachment/);
    assert.equal(Buffer.from(await dl.arrayBuffer()).length, doc.length);
    assert.equal(loc(await get(`/m/${id}/minit.docx`, sua)), `/m/${id}/minit/fail`);
    assert.equal(loc(await post(`/m/${id}/minit`, { count: '0' }, sua)), `/m/${id}/minit?m=locked`);
    assert.match(await (await get('/minit', sua)).text(), /fail dimuat naik/);

    // Google Drive link instead of a file (fetch faked: the sandbox has no Drive).
    const seen = [];
    mf.fetchImpl = async (url) => {
      seen.push(url);
      if (url.includes('PRIVATEFILE')) return new Response('<html>Sign in</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response(doc, { status: 200, headers: { 'content-disposition': "attachment; filename*=UTF-8''Minit%20AMT%2002-2026.docx" } });
    };
    const viaLink = async (p, link) => {
      const fd = new FormData();
      fd.append('fail', new Blob([]), '');
      fd.append('pautan', link);
      return fetch(BASE + p, { method: 'POST', redirect: 'manual', headers: { cookie: sua, origin: BASE }, body: fd });
    };
    assert.match(await (await viaLink('/minit/muat-naik', 'https://example.com/x')).text(), /Pautan tidak sah/);
    assert.match(await (await viaLink('/minit/muat-naik', 'https://drive.google.com/file/d/PRIVATEFILE_aaaaaaaaaaaaaa/view')).text(), /Sesiapa yang ada pautan/);
    const dl2 = await viaLink('/minit/muat-naik', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing');
    assert.equal(dl2.status, 302);
    assert.equal(seen.at(-1), 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOpQrStUvWxYz&export=download&confirm=t');
    const rv2 = await (await get(loc(dl2), sua)).text();
    assert.match(rv2, /Minit AMT 02-2026\.docx/);
    assert.match(rv2, /dari Google Drive/);
    await viaLink('/minit/muat-naik', 'https://docs.google.com/document/d/1ZyXwVuTsRqPoNmLkJiHgFeDcBa/edit');
    assert.equal(seen.at(-1), 'https://docs.google.com/document/d/1ZyXwVuTsRqPoNmLkJiHgFeDcBa/export?format=pdf');
    const d2 = await post(loc(dl2), { ref: 'AMT 02/2026', title: 'Mesyuarat AMT Bil.02/2026', starts_at: '2026-04-12T10:00', mode: 'fizikal', count: '0' }, sua);
    const id2 = Number(loc(d2).match(/\/m\/(\d+)\/minit/)[1]);
    assert.match(await (await get(`/m/${id2}/minit`, sua)).text(), /Buka di Google Drive/);

    // Not invited: hidden. Invited: can read the approved file.
    assert.equal((await get(`/m/${id}/minit/fail`, ahli)).status, 404);
    await post(`/m/${id}/jemput`, { senarai: 'ahli@x.my, AMT', category: 'ahli' }, sua);
    assert.equal((await get(`/m/${id}/minit/fail`, ahli)).status, 200);

    // Replace on the meeting page, then remove.
    const rep = await upload(`/m/${id}/minit/fail`, doc, 'Minit baharu.docx', sua);
    const rpage = await (await get(loc(rep), sua)).text();
    assert.doesNotMatch(rpage, /name="ref" /); // no meeting fields for an existing meeting
    await post(loc(rep), { count: '0' }, sua);
    const [[f]] = await pool.query('SELECT COUNT(*) n, MAX(filename) name FROM minutes_files WHERE meeting_id = ?', [id]);
    assert.deepEqual([Number(f.n), f.name], [1, 'Minit baharu.docx']);
    await post(`/m/${id}/minit/fail/padam`, {}, sua);
    const [[gone]] = await pool.query('SELECT (SELECT COUNT(*) FROM minutes WHERE meeting_id = ?) a, (SELECT COUNT(*) FROM minutes_files WHERE meeting_id = ?) b', [id, id]);
    assert.deepEqual([Number(gone.a), Number(gone.b)], [0, 0]);
  } finally {
    server.close();
    await pool.end();
  }
});
