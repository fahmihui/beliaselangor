const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createDrive } = require('../src/drive');
const { syncAll } = require('../src/sync');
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
  const login = async (email, role = 'member') => {
    const t = sso.sign({ sub: 7, email, name: 'Ahli', role, aud: BASE, exp: Math.floor(Date.now() / 1000) + 60, jti: `j${++n}` }, SECRET);
    const r = await fetch(`${base}/sso/kembali?next=/dokumen&ticket=${encodeURIComponent(t)}`, { redirect: 'manual' });
    assert.equal(r.headers.get('location'), '/dokumen');
    return r.headers.get('set-cookie').split(';')[0];
  };
  return { db, base, login, close: () => server.close() };
}

test('portal: public pages, sign-in, sections and Para Perwakilan access', async () => {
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

    r = await fetch(`${base}/dokumen`, { redirect: 'manual' });
    assert.equal(r.status, 302, 'documents need sign-in');
    r = await fetch(`${base}/log-masuk?next=/dokumen`, { redirect: 'manual' });
    assert.match(r.headers.get('location'), /^https:\/\/ahli\.beliaselangor\.com\/sso\?return=http%3A%2F%2Flaporan\.test%2Fsso%2Fkembali/);

    const member = await login('biasa@contoh.com');
    html = await (await fetch(`${base}/dokumen`, { headers: { cookie: member } })).text();
    assert.match(html, /Notis PAT/);
    assert.match(html, /Untuk Para Perwakilan sahaja/);
    assert.equal((await fetch(`${base}/d/${notis.id}`, { headers: { cookie: member } })).status, 200);
    assert.equal((await fetch(`${base}/d/${notis.id}/p/1.webp`, { headers: { cookie: member } })).status, 200);
    assert.equal((await fetch(`${base}/d/${notis.id}/p/9.webp`, { headers: { cookie: member } })).status, 404);
    assert.equal((await fetch(`${base}/d/${notis.id}/pdf`, { headers: { cookie: member } })).status, 200, 'members may download');
    assert.equal((await fetch(`${base}/d/${kew.id}`, { headers: { cookie: member } })).status, 403);
    assert.equal((await fetch(`${base}/d/${kew.id}/p/1.webp`, { headers: { cookie: member } })).status, 403);

    db.prepare("INSERT INTO delegates (email, name, wakil) VALUES ('wakil@contoh.com', 'Wakil', 'MBS Daerah Klang')").run();
    const delegate = await login('Wakil@Contoh.com');
    assert.equal((await fetch(`${base}/d/${kew.id}`, { headers: { cookie: delegate } })).status, 200);
    assert.equal((await fetch(`${base}/d/${kew.id}/p/2.webp`, { headers: { cookie: delegate } })).status, 200);
    assert.equal((await fetch(`${base}/d/${kew.id}/pdf`, { headers: { cookie: delegate } })).status, 403, 'kewangan cannot be downloaded');
    assert.doesNotMatch(await (await fetch(`${base}/d/${kew.id}`, { headers: { cookie: delegate } })).text(), /Muat turun PDF/);

    assert.equal((await fetch(`${base}/admin`, { headers: { cookie: member } })).status, 403);
    const admin = await login('urusetia@beliaselangor.com', 'admin');
    assert.equal((await fetch(`${base}/admin`, { headers: { cookie: admin } })).status, 200);
  } finally { close(); }
});
