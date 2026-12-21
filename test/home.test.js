const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const home = require('../src/home');
const { createApp } = require('../src/app');

const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const form = (cookie, body) => ({ method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });

function setup() {
  const db = openDb(':memory:');
  home.ensureKbs(db);
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const aiman = auth.createMember(db, { name: 'Aiman', email: 'a@contoh.com', password: 'ahli12345' });
  const siti = auth.createMember(db, { name: 'Siti', email: 's@contoh.com', password: 'ahli12345' });
  db.prepare("UPDATE members SET username = 'aiman.mbs' WHERE id = ?").run(aiman);
  const past = svc.createProgram(db, { title: 'Bengkel Lepas', audience: 'umum', starts_at: ago(50), ends_at: ago(48), points: 5 }, admin);
  const hidden = svc.createProgram(db, { title: 'Taklimat Pimpinan Lepas', audience: 'berjawatan', starts_at: ago(30), ends_at: ago(28) }, admin);
  db.prepare("UPDATE programs SET status = 'published'").run();
  return { db, admin, aiman, siti, past, hidden };
}

test('recent programs: ended, published and only those the member may see', () => {
  const { db, aiman } = setup();
  assert.deepEqual(home.recentPrograms(db, aiman).map((p) => p.title), ['Bengkel Lepas']);
  assert.deepEqual(home.recentPrograms(db, null).map((p) => p.title), ['Bengkel Lepas']);
});

test('Inisiatif KBS is seeded once and validated', () => {
  const { db } = setup();
  assert.equal(home.listKbs(db).length, home.KBS_SEED.length);
  home.ensureKbs(db);
  assert.equal(home.listKbs(db).length, home.KBS_SEED.length);
  assert.throws(() => home.parseKbs({ title: ' ' }), /Tajuk/);
  const v = home.parseKbs({ title: 'X', url: 'javascript:alert(1)', dated: 'bad' });
  assert.equal(v.url, null);
  assert.match(v.dated, /^\d{4}-\d{2}-\d{2}$/);
});

test('Laman Utama: summary card only for its owner; sections and Admin-only KBS page', async () => {
  const { db, admin, aiman, siti } = setup();
  home._setNews([{ title: 'Berita Ujian &amp; PAT', link: `${home.SITE}/berita/ujian/`, date: '2026-12-20', image: null }]);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const as = (id) => `mbs_sid=${auth.createSession(db, id)}`;
  try {
    let html = await (await fetch(`${base}/program`)).text();
    assert.doesNotMatch(html, /Mata Belia saya/);
    for (const s of ['Tiada program dibuka', 'Bengkel Lepas', 'Inisiatif KBS terkini', 'SejaTi MADANI', 'Ajak kawan', 'Berita terkini', 'Badan Gabungan']) assert.match(html, new RegExp(s));
    assert.doesNotMatch(html, /Taklimat Pimpinan Lepas/);

    html = await (await fetch(`${base}/program`, { headers: { cookie: as(aiman) } })).text();
    assert.match(html, /Mata Belia saya/);
    assert.match(html, /daftar-akaun\?pengenal=aiman\.mbs/);
    html = await (await fetch(`${base}/program`, { headers: { cookie: as(siti) } })).text();
    assert.match(html, /Tetapkan nama pengguna/);
    assert.doesNotMatch(html, /aiman\.mbs/);

    // Ajak kawan link fills in the introducer.
    html = await (await fetch(`${base}/daftar-akaun?pengenal=aiman.mbs`)).text();
    assert.match(html, /value="aiman\.mbs"/);
    html = await (await fetch(`${base}/daftar-akaun?pengenal=tiada.orang`)).text();
    assert.doesNotMatch(html, /value="tiada\.orang"/);

    let r = await fetch(`${base}/admin/kbs`, { headers: { cookie: as(aiman) } });
    assert.equal(r.status, 403);
    r = await fetch(`${base}/admin/kbs`, form(as(aiman), { title: 'Sneaky' }));
    assert.equal(r.status, 403);
    r = await fetch(`${base}/admin/kbs`, form(as(admin), { title: 'IYF@KBS 2027', url: 'https://www.kbs.gov.my/', dated: '2026-12-21' }));
    assert.equal(r.status, 302);
    html = await (await fetch(`${base}/program`)).text();
    assert.match(html, /IYF@KBS 2027/);
  } finally {
    server.close();
    home._setNews(null);
  }
});
