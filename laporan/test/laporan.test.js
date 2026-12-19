const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createDrive } = require('../src/drive');
const { syncAll, rerenderAll, renderPdf } = require('../src/sync');
const { parseFileName } = require('../src/sections');
const sso = require('../src/sso');
const dashboard = require('../src/dashboard');

const SECRET = 'rahsia-ujian';
const BASE = 'http://laporan.test';

test('file names pick the section; kewangan is perwakilan-only and read-only', () => {
  assert.deepEqual(
    (({ section, title }) => ({ section, title }))(parseFileName('06 Notis PAT Kali ke-42.pdf')),
    { section: 6, title: 'Notis PAT Kali ke-42' });
  const k = parseFileName('11 Laporan Kewangan 2025.pdf');
  assert.equal(k.restricted, true);
  assert.equal(k.downloadable, false);
  assert.equal(parseFileName('09. Peringatan PAT ke-41.pdf').restricted, true);
  assert.equal(parseFileName('09. Peringatan PAT ke-41.pdf').downloadable, true);
  assert.equal(parseFileName('Penyata Kewangan.pdf').section, 11);
  assert.equal(parseFileName('Gambar.pdf').section, 15);
  assert.equal(parseFileName('00 Penyata Tahunan Penuh.pdf').section, 0);
});

test('tickets: forged, expired, wrong site and reused tickets are refused', () => {
  const used = new Set();
  const markUsed = (j) => (used.has(j) ? false : (used.add(j), true));
  const now = Date.now();
  const good = { sub: 1, email: 'a@b.com', name: 'A', aud: BASE, exp: Math.floor(now / 1000) + 60, jti: 'x1' };
  const t = sso.sign(good, SECRET);
  assert.equal(sso.verify(t, 'lain', { audience: BASE, markUsed }), null);
  assert.equal(sso.verify(sso.sign({ ...good, jti: 'x2', exp: 1 }, SECRET), SECRET, { audience: BASE, markUsed }), null);
  assert.equal(sso.verify(sso.sign({ ...good, jti: 'x3', aud: 'http://lain' }, SECRET), SECRET, { audience: BASE, markUsed }), null);
  assert.equal(sso.verify(t, SECRET, { audience: BASE, markUsed }).email, 'a@b.com');
  assert.equal(sso.verify(t, SECRET, { audience: BASE, markUsed }), null, 'one use only');
});

test('dashboard CSV import', () => {
  const csv = 'Tarikh,Nama Program,Penganjur,Jenis Penganjur,Daerah,Kategori,Bilangan Peserta\n'
    + '18/05/2025,"Hari Belia, Negeri",MBS Negeri,Negeri,Hulu Selangor,Majlis & Sambutan,"1,200"\n'
    + 'salah,Program X,,,,,\n';
  const { programs, badRows } = dashboard.programsFromCsv(csv);
  assert.equal(programs.length, 1);
  assert.equal(programs[0].name, 'Hari Belia, Negeri');
  assert.equal(programs[0].date, '2025-05-18');
  assert.equal(programs[0].participants, 1200);
  assert.deepEqual(badRows, [3]);
});

// A fake renderer: writes N placeholder pages without needing a real PDF.
const fakeRender = async (_file, out) => {
  fs.mkdirSync(out, { recursive: true });
  for (const n of [1, 2]) fs.writeFileSync(path.join(out, `p-000${n}.webp`), 'img');
  for (const n of [1, 2]) fs.writeFileSync(path.join(out, `t-000${n}.webp`), 'img');
  fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify({ pages: 2, w: 1400, h: 1980 }));
};

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laporan-'));
  const docs = path.join(dir, 'docs', 'F42');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(path.join(docs, '06 Notis PAT.pdf'), '%PDF-1.4 notis');
  fs.writeFileSync(path.join(docs, '11 Laporan Kewangan.pdf'), '%PDF-1.4 kewangan');
  fs.writeFileSync(path.join(docs, 'Borang.docx'), 'word');
  const env = { BASE_URL: BASE, SSO_SECRET: SECRET, PAT42_FOLDER_ID: 'F42', PAT41_FOLDER_ID: '' };
  const db = openDb(':memory:');
  const drive = createDrive({ LOCAL_DOCS_DIR: path.join(dir, 'docs') });
  const cache = path.join(dir, 'cache');
  const app = createApp(db, { drive, env, cache, render: fakeRender });
  await syncAll(db, drive, { cache, render: fakeRender, log: {} });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const login = async (email, role = 'member', progs) => {
    const t = sso.sign({ sub: 7, email, name: 'Ahli', role, progs, aud: BASE, exp: Math.floor(Date.now() / 1000) + 60, jti: `j${++n}` }, SECRET);
    const r = await fetch(`${base}/sso/kembali?next=/dokumen&ticket=${encodeURIComponent(t)}`, { redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/dokumen');
    return r.headers.get('set-cookie').split(';')[0];
  };
  return { db, base, login, close: () => server.close() };
}

test('portal: public pages, sign-in, sections and access for PAT registrants', async () => {
  const { db, base, login, close } = await setup();
  try {
    const docs = db.prepare('SELECT * FROM documents ORDER BY sort_key').all();
    const notis = docs.find((d) => d.section === 6);
    const kew = docs.find((d) => d.section === 11);
    const word = docs.find((d) => d.file_name === 'Borang.docx');
    assert.equal(notis.status, 'sedia');
    assert.equal(word.status, 'tidak_disokong');

    let r = await fetch(`${base}/`);
    let html = await r.text();
    assert.match(html, /Kali ke-42/);
    assert.match(html, /Sabtu, 19 Disember 2026/);
    assert.match(html, /beliaselangor\.com/);
    assert.match(html, /ahli\.beliaselangor\.com/);
    assert.equal((await fetch(`${base}/dashboard`)).status, 200, 'dashboard is public');
    let dash = await (await fetch(`${base}/dashboard`)).text();
    // 2026 is hidden from the public for now: newest public year is 2025
    assert.match(dash, /Dashboard Program MBS 2025/);
    assert.doesNotMatch(dash, /tahun=2026/);
    dash = await (await fetch(`${base}/dashboard?tahun=2026`)).text();
    assert.match(dash, /Dashboard Program MBS 2025/);
    assert.doesNotMatch(dash, /Kemaskini sehingga/);
    assert.match(dash, /href="\/dashboard\?tahun=2024"/);
    assert.match(dash, /Penglibatan MBS/);
    assert.match(dash, /Laporan Tahunan MBS 2025/);
    dash = await (await fetch(`${base}/dashboard?tahun=2024`)).text();
    assert.match(dash, /Dashboard Program MBS 2024/);
    assert.match(dash, /Mengikut penganjur/);
    // admins still see 2026, marked as admin-only, and can publish it
    const adm = await login('urusetia@beliaselangor.com', 'admin');
    dash = await (await fetch(`${base}/dashboard`, { headers: { cookie: adm } })).text();
    assert.match(dash, /Dashboard Program MBS 2026/);
    assert.match(dash, /Admin sahaja/);
    assert.match(dash, /Kemaskini sehingga 19 Disember 2026/);
    assert.match(await (await fetch(`${base}/admin`, { headers: { cookie: adm } })).text(), /Paparkan kepada awam/);
    await fetch(`${base}/admin/dashboard/2026/papar`, { method: 'POST', headers: { cookie: adm, 'content-type': 'application/x-www-form-urlencoded' }, body: 'hidden=0', redirect: 'manual' });
    assert.match(await (await fetch(`${base}/dashboard`)).text(), /Dashboard Program MBS 2026/);

    r = await fetch(`${base}/dokumen`, { redirect: 'manual' });
    assert.equal(r.status, 302, 'documents need sign-in');
    r = await fetch(`${base}/log-masuk?next=/dokumen`, { redirect: 'manual' });
    assert.match(r.headers.get('location'), /^https:\/\/ahli\.beliaselangor\.com\/sso\?return=http%3A%2F%2Flaporan\.test%2Fsso%2Fkembali/);

    const member = await login('biasa@contoh.com');
    html = await (await fetch(`${base}/dokumen`, { headers: { cookie: member } })).text();
    assert.match(html, /Notis PAT/);
    assert.match(html, /Untuk ahli yang mendaftar PAT ini/);
    assert.match(html, /Pendaftaran belum dibuka/);
    assert.equal((await fetch(`${base}/d/${notis.id}`, { headers: { cookie: member } })).status, 200);
    assert.equal((await fetch(`${base}/d/${notis.id}/p/1.webp`, { headers: { cookie: member } })).status, 200);
    assert.equal((await fetch(`${base}/d/${notis.id}/p/9.webp`, { headers: { cookie: member } })).status, 404);
    assert.equal((await fetch(`${base}/d/${notis.id}/pdf`, { headers: { cookie: member } })).status, 200, 'members may download');
    assert.equal((await fetch(`${base}/d/${kew.id}`, { headers: { cookie: member } })).status, 403);
    assert.equal((await fetch(`${base}/d/${kew.id}/p/1.webp`, { headers: { cookie: member } })).status, 403);

    // registered for the PAT 42 program on ahli -> restricted documents open
    db.prepare("UPDATE pats SET program_slug = 'pat-mbs-42' WHERE number = 42").run();
    html = await (await fetch(`${base}/dokumen`, { headers: { cookie: member } })).text();
    assert.match(html, /ahli\.beliaselangor\.com\/program\/pat-mbs-42/);
    assert.match(html, /log-masuk-semula/);
    const other = await login('lain@contoh.com', 'member', ['karnival-belia']);
    assert.equal((await fetch(`${base}/d/${kew.id}`, { headers: { cookie: other } })).status, 403);
    const delegate = await login('Wakil@Contoh.com', 'member', ['karnival-belia', 'pat-mbs-42', '../bad slug']);
    r = await fetch(`${base}/log-masuk-semula?next=/pat/42`, { headers: { cookie: other }, redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/log-masuk?next=%2Fpat%2F42');
    assert.equal((await fetch(`${base}/dokumen`, { headers: { cookie: other }, redirect: 'manual' })).status, 302, 'old session ended');
    assert.equal((await fetch(`${base}/d/${kew.id}`, { headers: { cookie: delegate } })).status, 200);
    assert.equal((await fetch(`${base}/d/${kew.id}/p/2.webp`, { headers: { cookie: delegate } })).status, 200);
    assert.equal((await fetch(`${base}/d/${kew.id}/pdf`, { headers: { cookie: delegate } })).status, 403, 'kewangan cannot be downloaded');
    assert.doesNotMatch(await (await fetch(`${base}/d/${kew.id}`, { headers: { cookie: delegate } })).text(), /Muat turun PDF/);

    assert.equal((await fetch(`${base}/admin`, { headers: { cookie: member } })).status, 403);
    const admin = await login('urusetia@beliaselangor.com', 'admin');
    assert.equal((await fetch(`${base}/admin`, { headers: { cookie: admin } })).status, 200);
  } finally { close(); }
});

test('admin: upload a PDF and add one from a Drive link (no Google key)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laporan-up-'));
  const cache = path.join(dir, 'cache');
  const db = openDb(':memory:');
  const pdf = Buffer.from('%PDF-1.4 kewangan');
  const fetchImpl = async (url) => {
    assert.match(String(url), /drive\.usercontent\.google\.com\/download\?id=1AbCdEfGhIjKlMnOpQrStUvWxYz/);
    return new Response(pdf, { headers: { 'content-disposition': 'attachment; filename="11 Laporan Kewangan 2025.pdf"' } });
  };
  const app = createApp(db, { env: { BASE_URL: BASE, SSO_SECRET: SECRET, PAT42_FOLDER_ID: '', PAT41_FOLDER_ID: '' }, cache, render: fakeRender, fetchImpl });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const t = sso.sign({ sub: 1, email: 'urusetia@beliaselangor.com', name: 'U', role: 'admin', aud: BASE, exp: Math.floor(Date.now() / 1000) + 60, jti: 'up1' }, SECRET);
    const cookie = (await fetch(`${base}/sso/kembali?ticket=${encodeURIComponent(t)}`, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
    const pat = db.prepare('SELECT id FROM pats WHERE number = 42').get();
    const fd = new FormData();
    fd.append('fail', new Blob(['%PDF-1.4 notis'], { type: 'application/pdf' }), '06 Notis PAT Kali ke-42.pdf');
    fd.append('fail', new Blob(['bukan pdf'], { type: 'text/plain' }), 'nota.txt');
    let r = await fetch(`${base}/admin/pat/${pat.id}/muat-naik`, { method: 'POST', body: fd, headers: { cookie }, redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/admin?m=uploaded');
    r = await fetch(`${base}/admin/pat/${pat.id}/pautan`, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'pautan=' + encodeURIComponent('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing'), redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/admin?m=uploaded');
    r = await fetch(`${base}/admin/pat/${pat.id}/pautan`, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'pautan=salah', redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/admin?m=badlink');
    await app.whenIdle();
    const docs = db.prepare('SELECT file_name, section, status, restricted, downloadable FROM documents ORDER BY section').all().map((d) => ({ ...d }));
    assert.deepEqual(docs, [
      { file_name: '06 Notis PAT Kali ke-42.pdf', section: 6, status: 'sedia', restricted: 0, downloadable: 1 },
      { file_name: '11 Laporan Kewangan 2025.pdf', section: 11, status: 'sedia', restricted: 1, downloadable: 0 },
    ]);
    const html = await (await fetch(`${base}/`, { headers: { cookie } })).text();
    assert.match(html, /Notis PAT Kali ke-42/, 'Notis shows under Dokumen utama');
  } finally { server.close(); }
});

test('gallery: Drive photo links and uploads become a public gallery', async () => {
  const { createCanvas } = require('@napi-rs/canvas');
  const { takenFromName } = require('../src/gallery');
  assert.equal(takenFromName('20251219_020947230_iOS.jpg'), '2025-12-19T02:09:47.000Z');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laporan-gal-'));
  const db = openDb(':memory:');
  const c = createCanvas(900, 600); c.getContext('2d').fillRect(0, 0, 900, 600);
  const jpg = await c.encode('jpeg', 80);
  const fetchImpl = async (url) => {
    if (/id=1BadBadBadBadBadBadBadBadBad/.test(url)) return new Response('<html>login</html>');
    return new Response(jpg, { headers: { 'content-disposition': 'attachment; filename="20251219_020947230_iOS.jpg"' } });
  };
  const app = createApp(db, { env: { BASE_URL: BASE, SSO_SECRET: SECRET, PAT42_FOLDER_ID: '', PAT41_FOLDER_ID: '' }, cache: path.join(dir, 'cache'), render: fakeRender, fetchImpl });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const t = sso.sign({ sub: 1, email: 'urusetia@beliaselangor.com', name: 'U', role: 'admin', aud: BASE, exp: Math.floor(Date.now() / 1000) + 60, jti: 'g1' }, SECRET);
    const cookie = (await fetch(`${base}/sso/kembali?ticket=${encodeURIComponent(t)}`, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
    const pat = db.prepare('SELECT id FROM pats WHERE number = 41').get();
    const links = ['https://drive.google.com/file/d/1GoodGoodGoodGoodGoodGoodGo/view?usp=drivesdk', 'https://drive.google.com/file/d/1BadBadBadBadBadBadBadBadBad/view', 'bukan-pautan',
      'https://scontent.fkul3-1.fna.fbcdn.net/v/t39.30808-6/604712573_n.jpg?stp=a&oh=1', 'https://scontent.fkul3-1.fna.fbcdn.net/v/t39.30808-6/604712573_n.jpg?stp=b&oh=2', 'https://evil.example.com/x.jpg'].join('\n');
    let r = await fetch(`${base}/admin/galeri/${pat.id}/pautan`, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: 'pautan=' + encodeURIComponent(links), redirect: 'manual' });
    assert.equal(r.headers.get('location'), `/admin/galeri/${pat.id}?m=photos`);
    const fd = new FormData();
    fd.append('foto', new Blob([await c.encode('png')], { type: 'image/png' }), 'pentas.png');
    r = await fetch(`${base}/admin/galeri/${pat.id}/muat-naik`, { method: 'POST', body: fd, headers: { cookie }, redirect: 'manual' });
    assert.equal(r.headers.get('location'), `/admin/galeri/${pat.id}?m=photos`);
    await app.galleryIdle();
    const rows = db.prepare('SELECT status, w, h, taken FROM photos ORDER BY id').all().map((x) => ({ ...x }));
    assert.equal(rows.length, 4, 'one Drive photo, one bad Drive link, one Facebook photo (same photo twice), one upload; other hosts refused');
    assert.deepEqual(rows[0], { status: 'sedia', w: 900, h: 600, taken: '2025-12-19T02:09:47.000Z' });
    assert.equal(rows[1].status, 'ralat');
    assert.equal(rows[2].status, 'sedia');
    assert.equal(rows[3].status, 'sedia');
    const html = await (await fetch(`${base}/pat/41/galeri`, { headers: { cookie } })).text();
    assert.match(html, /3 foto/);
    assert.match(html, /19 Disember 2025, 10:09 PG/, 'time shown in Malaysia time');
    const ok = await fetch(`${base}/g/1/t.webp`, { headers: { cookie } });
    assert.equal(ok.headers.get('content-type'), 'image/webp');
    assert.equal((await fetch(`${base}/g/1/t.webp`)).status, 200, 'gallery photos are public');
    assert.match(await (await fetch(`${base}/pat/41/galeri`)).text(), /3 foto/, 'gallery page is public');
    assert.equal(db.prepare('SELECT date FROM pats WHERE number = 41').get().date, '2025-12-21');
    // default picks are PAT 41 photos 9 and 4,5,7,8: this gallery has only 3, so nothing yet
    let home = await (await fetch(`${base}/`)).text();
    assert.doesNotMatch(home, /class="gprev"/);
    assert.doesNotMatch(home, /class="herophoto"/);
    // Urusetia picks a headline photo and two preview photos in Urus galeri
    const post = (u) => fetch(base + u, { method: 'POST', headers: { cookie }, redirect: 'manual' });
    await post('/admin/foto/4/hero');
    await post('/admin/foto/3/pratonton'); await post('/admin/foto/1/pratonton');
    home = await (await fetch(`${base}/`)).text();
    assert.match(home, /class="herophoto"><a href="\/pat\/41\/galeri#foto-\d"><img src="\/g\/4\/b\.webp"/);
    assert.match(home, /Galeri PAT Kali ke-41/, 'Laman Utama shows the gallery preview');
    assert.deepEqual([...home.matchAll(/<div class="gprev">.*?<\/div>/gs)][0][0].match(/\/g\/(\d+)\/t/g), ['/g/3/t', '/g/1/t'], 'in the order picked');
    assert.match(home, /Lihat semua 3 foto/);
    assert.match(await (await fetch(`${base}/admin/galeri/${pat.id}`, { headers: { cookie } })).text(), /★ Foto utama/);
    await post('/admin/foto/4/hero'); // click again = remove
    assert.doesNotMatch(await (await fetch(`${base}/`)).text(), /class="herophoto"/);
  } finally { server.close(); }
});

test('admin: Tambah dokumen rows carry a section and label for each file or link', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laporan-label-'));
  const db = openDb(':memory:');
  const fetchImpl = async () => new Response(Buffer.from('%PDF-1.4 minit'), { headers: { 'content-disposition': 'attachment; filename="scan0042.pdf"' } });
  const app = createApp(db, { env: { BASE_URL: BASE, SSO_SECRET: SECRET, PAT42_FOLDER_ID: '', PAT41_FOLDER_ID: '' }, cache: path.join(dir, 'cache'), render: fakeRender, fetchImpl });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const t = sso.sign({ sub: 1, email: 'urusetia@beliaselangor.com', name: 'U', role: 'admin', aud: BASE, exp: Math.floor(Date.now() / 1000) + 60, jti: 'lb1' }, SECRET);
    const cookie = (await fetch(`${base}/sso/kembali?ticket=${encodeURIComponent(t)}`, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
    const pat = db.prepare('SELECT id FROM pats WHERE number = 42').get();
    const send = (fd) => fetch(`${base}/admin/pat/${pat.id}/tambah`, { method: 'POST', body: fd, headers: { cookie }, redirect: 'manual' });

    let html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    assert.match(html, new RegExp(`/admin/pat/${pat.id}/dokumen`));
    html = await (await fetch(`${base}/admin/pat/${pat.id}/dokumen`, { headers: { cookie } })).text();
    assert.match(html, /Kandungan/);
    assert.match(html, /value="Notis Perhimpunan Agung Tahunan Kali ke-42"/); // label ready for 06
    assert.match(html, /value="Laporan Kewangan bagi Tahun Berakhir \d{4}"/);
    assert.match(html, /0 daripada 13 bahagian/);

    // a row with a file but no section: nothing is saved
    let fd = new FormData();
    fd.append('label_1', 'Notis');
    fd.append('fail_1', new Blob(['%PDF-1.4 a'], { type: 'application/pdf' }), 'a.pdf');
    let r = await send(fd);
    assert.equal(r.status, 400);
    assert.match(await r.text(), /Baris 1: sila pilih seksyen/);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM documents').get().n, 0);

    fd = new FormData();
    fd.append('section_1', '6'); fd.append('label_1', 'Notis PAT Kali ke-42');
    fd.append('fail_1', new Blob(['%PDF-1.4 notis'], { type: 'application/pdf' }), 'IMG_2231 final v3.pdf');
    fd.append('section_2', '9'); fd.append('label_2', 'Minit PAT Kali ke-41');
    fd.append('pautan_2', 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view');
    fd.append('section_3', '7'); fd.append('label_3', 'Aturcara'); // no file: skipped
    fd.append('section_13', '12'); fd.append('label_13', '');
    fd.append('pautan_13', 'https://drive.google.com/file/d/1ZzZzZzZzZzZzZzZzZzZzZzZz/view'); // empty label -> Kandungan wording
    r = await send(fd);
    assert.equal(r.headers.get('location'), `/admin/pat/${pat.id}/dokumen?m=uploaded`);
    await app.whenIdle();
    const docs = db.prepare('SELECT title, file_name, section, restricted, downloadable, overridden FROM documents ORDER BY section').all().map((d) => ({ ...d }));
    assert.deepEqual(docs, [
      { title: 'Notis PAT Kali ke-42', file_name: 'IMG_2231 final v3.pdf', section: 6, restricted: 0, downloadable: 1, overridden: 1 },
      { title: 'Minit PAT Kali ke-41', file_name: 'scan0042.pdf', section: 9, restricted: 1, downloadable: 1, overridden: 1 },
      { title: `Laporan Program & Aktiviti Badan Gabungan ${db.prepare('SELECT report_year FROM pats WHERE number = 42').get().report_year}`, file_name: 'scan0042.pdf', section: 12, restricted: 0, downloadable: 1, overridden: 1 },
    ]);
    html = await (await fetch(`${base}/admin/pat/${pat.id}/dokumen`, { headers: { cookie } })).text();
    assert.match(html, /3 daripada 13 bahagian/);
    // the label can be changed later
    const notis = db.prepare('SELECT id FROM documents WHERE section = 6').get();
    await fetch(`${base}/admin/dokumen/${notis.id}`, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'section=6&downloadable=1&title=' + encodeURIComponent('Notis Perhimpunan Agung Tahunan ke-42'), redirect: 'manual' });
    assert.equal(db.prepare('SELECT title FROM documents WHERE id = ?').get(notis.id).title, 'Notis Perhimpunan Agung Tahunan ke-42');
    html = await (await fetch(`${base}/`, { headers: { cookie } })).text();
    assert.match(html, /Notis Perhimpunan Agung Tahunan ke-42/);

    // each listed document can be removed from the Kandungan list
    html = await (await fetch(`${base}/admin/pat/${pat.id}/dokumen`, { headers: { cookie } })).text();
    assert.match(html, new RegExp(`form="padam-${notis.id}"`));
    assert.match(html, new RegExp(`<form id="padam-${notis.id}"[^>]*action="/admin/dokumen/${notis.id}/padam"`));
    const notisDir = path.join(dir, 'cache', 'docs', String(notis.id));
    assert.ok(fs.existsSync(notisDir));
    r = await fetch(`${base}/admin/dokumen/${notis.id}/padam`, { method: 'POST', headers: { cookie }, redirect: 'manual' });
    assert.equal(r.headers.get('location'), `/admin/pat/${pat.id}/dokumen?m=deleted`);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM documents WHERE id = ?').get(notis.id).n, 0);
    assert.ok(!fs.existsSync(notisDir));
    html = await (await fetch(`${base}/admin/pat/${pat.id}/dokumen`, { headers: { cookie } })).text();
    assert.match(html, /2 daripada 13 bahagian/);

    // documents already rendered are drawn again once after a renderer change
    let calls = 0;
    const countRender = async (f, out) => { calls++; return fakeRender(f, out); };
    assert.equal(await rerenderAll(db, { cache: path.join(dir, 'cache'), render: countRender, log: {} }), 2);
    assert.equal(await rerenderAll(db, { cache: path.join(dir, 'cache'), render: countRender, log: {} }), 0);
    assert.equal(calls, 2);
  } finally { server.close(); }
});

test('renderer draws text of PDFs whose fonts are not embedded', async () => {
  // A minimal PDF using base-14 Helvetica without embedding it.
  const body = 'BT /F1 48 Tf 40 100 Td (MBS TEKS) Tj ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laporan-font-'));
  fs.writeFileSync(path.join(dir, 'a.pdf'), pdf, 'latin1');
  await renderPdf(path.join(dir, 'a.pdf'), path.join(dir, 'out'));
  const { loadImage, createCanvas } = require('@napi-rs/canvas');
  const img = await loadImage(fs.readFileSync(path.join(dir, 'out', 'p-0001.webp')));
  const c = createCanvas(img.width, img.height); const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  let dark = 0; for (let i = 0; i < px.length; i += 4) if (px[i] < 100) dark++;
  assert.ok(dark > 1000, `expected text pixels, got ${dark}`);
});

test('imbas semula: story page and 9:16 PNG cards; hidden years stay admin-only', async () => {
  const s = await setup();
  try {
    const page = await (await fetch(`${s.base}/imbas/2025`)).text();
    assert.match(page, /Kongsi ke IG Story/);
    assert.match(page, /BADAN GABUNGAN PALING AKTIF/);
    assert.match(page, /MBS DAERAH PALING AKTIF/);
    assert.match(await (await fetch(`${s.base}/dashboard?tahun=2024`)).text(), /Badan gabungan paling aktif \(Top 10\)/);
    assert.match(page, /data-png="\/imbas\/2025\/1\.png"/);
    const r = await fetch(`${s.base}/imbas/2025/1.png`);
    assert.equal(r.headers.get('content-type'), 'image/png');
    const buf = Buffer.from(await r.arrayBuffer());
    assert.equal(buf.readUInt32BE(16), 1080);
    assert.equal(buf.readUInt32BE(20), 1920);
    assert.equal((await fetch(`${s.base}/imbas/2025/99.png`)).status, 404);
    assert.equal((await fetch(`${s.base}/imbas/2026`)).status, 404, '2026 hidden from the public');
    assert.equal((await fetch(`${s.base}/imbas/2026/1.png`)).status, 404);
    const adm = await s.login('urusetia@beliaselangor.com', 'admin');
    assert.equal((await fetch(`${s.base}/imbas/2026`, { headers: { cookie: adm } })).status, 200);
    assert.match((await fetch(`${s.base}/imbas`, { redirect: 'manual' })).headers.get('location'), /\/imbas\/2025$/);
  } finally { s.close(); }
});

test('badan ranking reaches a year loaded before seed hashes existed', () => {
  const { openDb, setSetting, getSetting } = require('../src/db');
  const db = openDb(':memory:');
  db.prepare("INSERT INTO programs (year, date, name, organiser, organiser_type, district, biro, category, participants, source, involvement) VALUES (2024,'2024-01-01','X','','Negeri','','','',NULL,'','')").run();
  dashboard.seed(db);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM programs WHERE year = 2024').get().n, 1, 'old 2024 programmes left alone');
  assert.equal(dashboard.badanActivity(db, 2024).rows[0].body, 'ABIM');
  assert.equal(dashboard.badanActivity(db, 2025).rows[0].body, 'PEPIAS');
  assert.equal(dashboard.badanActivity(db, 2025, 'daerah').rows[0].body, 'Kuala Selangor');
  assert.deepEqual(db.prepare("SELECT body_type, SUM(submitted) s, COUNT(*) n FROM report_returns WHERE year = 2025 GROUP BY body_type ORDER BY body_type").all().map((r) => [r.body_type, r.s, r.n]),
    [['Badan', 9, 21], ['Daerah', 9, 9]]);
  void setSetting; void getSetting;
});
