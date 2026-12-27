const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { EDITIONS } = require('../src/seed');

const ENV = { ADMIN_EMAIL: 'urus@contoh.test', ADMIN_PASSWORD: 'kata-laluan-ujian', BASE_URL: 'https://contoh.test' };
const at = (s) => Date.parse(`${s}+08:00`);

async function start(t, now = '2027-01-05T10:00:00') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbn-')), state = { now: at(now) }, db = openDb(':memory:', ENV);
  const server = createApp(db, { env: ENV, uploadDir: dir, clock: () => state.now }).listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const get = (p) => fetch(base + p, { redirect: 'manual', headers: { cookie } });
  const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { cookie, origin: base, ...headers }, body: body instanceof FormData ? body : new URLSearchParams(body) });
  const login = async () => { const r = await post('/urus/masuk', { email: ENV.ADMIN_EMAIL, password: ENV.ADMIN_PASSWORD }); assert.equal(r.status, 303); cookie = r.headers.get('set-cookie').split(';')[0]; };
  return { db, dir, state, get, post, login, text: async (p) => (await get(p)).text() };
}
const DETAILS = { start: '2027-05-15', end: '2027-05-16', venue: 'Stadium Contoh', theme: 'Tema', intro_ms: 'Pengenalan BM', intro_en: '', register: 'https://contoh.test/daftar' };

test('every archived edition works in both languages and its pictures exist', async (t) => {
  const s = await start(t);
  for (const y of [2024, 2025, 2026]) {
    assert.match(await s.text(`/${y}`), new RegExp(`<html lang="ms">[^]*HBN Selangor ${y}[^]*Pengisian`));
    assert.match(await s.text(`/en/${y}`), /<html lang="en">[^]*Activities/);
    for (const p of [...EDITIONS[y].photos, ...EDITIONS[y].posters]) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  }
  assert.match(await s.text('/en/2025'), /hreflang="ms" lang="ms"|href="\/2025"/);
});

test('old addresses forward to the 2025 archive', async (t) => {
  const s = await start(t);
  for (const [p, to] of [['/aktiviti', '/2025#pengisian'], ['/semarak-hbn-daerah', '/2025#daerah'], ['/daftar', '/2025']]) {
    const r = await s.get(p); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), to);
  }
  assert.equal((await s.get('/tiada')).status, 404);
  assert.equal((await s.get('/2023')).status, 404);
  assert.equal((await s.get('/2027')).status, 302);
});

test('front page changes before, during and after the event, in Malaysia time', async (t) => {
  const s = await start(t); await s.login();
  assert.match(await s.text('/'), /akan diumumkan di sini dahulu/);
  assert.equal((await s.post('/urus/2027/butiran', DETAILS)).status, 303);
  await s.post('/urus/2027/atur-cara', { i: '', day: '1', time: '14:30', ms: 'Akhir <e-sukan>', en: 'Esports final', place: 'Dewan' });
  await s.post('/urus/2027/atur-cara', { i: '', day: '1', time: '10:00', ms: 'Pintu dibuka', en: '', place: '' });
  assert.match(await s.text('/'), /130 hari lagi/);
  s.state.now = at('2027-05-15T00:00:30');
  assert.match(await s.text('/'), /Kita sedang berlangsung/);
  s.state.now = at('2027-05-15T14:31:00');
  assert.match(await s.text('/en'), /Now<\/span><b>Esports final/);
  assert.match(await s.text('/'), /Akhir &#60;e-sukan&#62;/);
  assert.match(await s.text('/en/atur-cara'), /10\.00 am<\/time><h3>Pintu dibuka/); // no English yet: BM shown
  s.state.now = at('2027-05-16T23:59:00');
  assert.match(await s.text('/'), /Kita sedang berlangsung/);
  s.state.now = at('2027-05-17T00:01:00');
  assert.match(await s.text('/'), /Terima kasih, Belia Selangor/);
});

test('Tutup edisi archives the year, clears notices and opens the next one', async (t) => {
  const s = await start(t); await s.login();
  await s.post('/urus/pengumuman', { ms: 'Hujan sekejap', en: 'Short rain' });
  assert.match(await s.text('/en'), /Short rain/);
  assert.equal((await s.post('/urus/tutup', { confirm: '2027' })).status, 400); // no dates
  await s.post('/urus/2027/butiran', DETAILS);
  assert.equal((await s.post('/urus/tutup', { confirm: '2027' })).status, 400); // not over
  s.state.now = at('2027-05-20T09:00:00');
  assert.equal((await s.post('/urus/tutup', { confirm: '2028' })).status, 400);
  assert.equal((await s.post('/urus/tutup', { confirm: '2027' })).status, 303);
  const home = await s.text('/');
  assert.match(home, /HBN Selangor kembali 2028/); assert.doesNotMatch(home, /Hujan sekejap/);
  assert.match(await s.text('/2027'), /Stadium Contoh/);
  assert.doesNotMatch(await s.text('/2027'), /contoh\.test\/daftar/);
  assert.match(await s.text('/arkib'), /href="\/2027"/);
});

test('organiser screen needs a login and a same-origin form', async (t) => {
  const s = await start(t);
  assert.match(await s.text('/urus'), /Log masuk penganjur/);
  await s.post('/urus/2027/butiran', DETAILS);
  assert.doesNotMatch(await s.text('/'), /Stadium Contoh/);
  await s.login();
  assert.equal((await s.post('/urus/pengumuman', { ms: 'x' }, { origin: 'https://jahat.test' })).status, 403);
  assert.equal((await s.post('/urus/2027/butiran', { ...DETAILS, register: 'javascript:alert(1)' })).status, 400);
  assert.equal((await s.post('/urus/2027/butiran', { ...DETAILS, start: '2027-02-31' })).status, 400);
  assert.equal((await s.post('/urus/2027/butiran', { ...DETAILS, end: '2027-05-01' })).status, 400);
});

test('eight wrong passwords lock the login', async (t) => {
  const s = await start(t);
  for (let i = 0; i < 8; i++) assert.equal((await s.post('/urus/masuk', { email: 'lain@contoh.test', password: 'salah' })).status, 401);
  assert.match(await (await s.post('/urus/masuk', { email: 'lain@contoh.test', password: 'salah' })).text(), /Terlalu banyak cubaan/);
});

test('photos: upload, set as cover, remove, and refuse other files', async (t) => {
  const s = await start(t); await s.login();
  const form = (buf, name) => { const f = new FormData(); f.set('credit', 'Jurugambar'); f.append('photos', new Blob([buf], { type: 'image/jpeg' }), name); return f; };
  assert.equal((await s.post('/urus/2024/gambar', form('<svg onload=1>', 'a.jpg'))).status, 400);
  const jpg = fs.readFileSync(path.join(__dirname, '../public/img/2026-1.jpg'));
  assert.equal((await s.post('/urus/2024/gambar', form(jpg, 'a.jpg'))).status, 303);
  const src = (await s.text('/2024')).match(/\/gambar\/[\w-]+\.jpg/)[0];
  assert.equal((await s.get(src)).status, 200);
  assert.equal((await s.post('/urus/2024/gambar/ubah', { src, act: 'del' })).status, 303);
  assert.equal(fs.readdirSync(s.dir).length, 0);
});

test('a restart refreshes untouched editions and keeps edited ones', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hbn-')), 'a.db');
  let db = openDb(file, {});
  db.prepare("UPDATE editions SET data = '{\"venue\":\"lama\"}' WHERE year = 2024").run();
  db.prepare("UPDATE editions SET data = '{\"venue\":\"disunting\"}', edited = 1 WHERE year = 2025").run();
  db.close(); db = openDb(file, {});
  const venue = (y) => JSON.parse(db.prepare('SELECT data FROM editions WHERE year = ?').get(y).data).venue;
  assert.equal(venue(2024), EDITIONS[2024].venue); assert.equal(venue(2025), 'disunting');
  db.close();
});
