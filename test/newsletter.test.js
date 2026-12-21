const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const buletin = require('../src/newsletter');
const { createApp } = require('../src/app');

const form = (body, headers = {}) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });
const BERITA = [{ title: 'PAT MBS Kali Ke-42', link: 'https://beliaselangor.com/berita/pat-42/', date: '2026-12-20T13:47:21', excerpt: 'Ringkasan', img: null }];

async function setup({ configured = true } = {}) {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'admin@contoh.com', password: 'rahsia12345' });
  db.prepare(`UPDATE members SET role = 'admin' WHERE id = ?`).run(admin);
  const ali = auth.createMember(db, { name: 'Ali <b>', email: 'ali@contoh.com', password: 'rahsia12345' });
  const sent = [];
  const newsletterMailer = { configured, from: 'sua@beliaselangor.com', send: async (m) => { sent.push(m); }, dailyLimit: 90 };
  const server = createApp(db, { baseUrl: 'https://ahli.contoh', newsletterMailer, fetchBerita: async () => BERITA }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/log-masuk`, form({ login: 'admin@contoh.com', email: 'admin@contoh.com', password: 'rahsia12345' }));
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  return { db, admin, ali, sent, server, base, cookie };
}

test('admin drafts, previews, tests and queues an issue; worker sends within the limit', async () => {
  const t = await setup();
  try {
    const h = { cookie: t.cookie };
    let r = await fetch(`${t.base}/admin/buletin/baru`, form({ month: '2027-01' }, h));
    assert.equal(r.status, 302);
    const id = Number(/\/admin\/buletin\/(\d+)/.exec(r.headers.get('location'))[1]);
    r = await fetch(`${t.base}/admin/buletin/${id}/pratonton`, { headers: h });
    const html = await r.text();
    assert.match(html, /Salam sejahtera Urus Setia/);
    assert.match(html, /PAT MBS Kali Ke-42/);
    assert.match(html, /Edisi Januari 2027/);

    r = await fetch(`${t.base}/admin/buletin/${id}/ujian`, form({}, h));
    assert.equal(t.sent.length, 1);
    assert.match(t.sent[0].subject, /^\[UJIAN\]/);
    assert.equal(t.sent[0].to, 'admin@contoh.com');

    r = await fetch(`${t.base}/admin/buletin/${id}/hantar`, form({}, h));
    assert.equal(buletin.getIssue(t.db, id).status, 'sending');
    const n = await buletin.sendBatch(t.db, { send: async (m) => t.sent.push(m), base: 'https://ahli.contoh', dailyLimit: 2, gapMs: 0 });
    assert.equal(n, 1);   // 1 test already counts against the daily limit of 2
    await buletin.sendBatch(t.db, { send: async (m) => t.sent.push(m), base: 'https://ahli.contoh', dailyLimit: 10, gapMs: 0 });
    assert.equal(buletin.getIssue(t.db, id).status, 'sent');
    const toAli = t.sent.find((m) => m.to === 'ali@contoh.com');
    assert.match(toAli.html, /Salam sejahtera Ali &lt;b&gt;/);
    assert.match(toAli.headers['List-Unsubscribe'], /\/buletin\/berhenti\//);

    // Sent issues are locked and have a web version without personal details.
    r = await fetch(`${t.base}/buletin/2027-01`);
    const web = await r.text();
    assert.match(web, /Salam sejahtera ahli MBS/);
    assert.doesNotMatch(web, /mata<\/div>/);
  } finally { t.server.close(); }
});

test('unsubscribe link stops future issues; forged tokens are refused', async () => {
  const t = await setup();
  try {
    const tok = buletin.unsubToken(t.ali);
    assert.equal(buletin.memberFromToken(tok), t.ali);
    assert.equal(buletin.memberFromToken(`${t.ali}.AAAAAAAAAAAAAAAAAAAAAA`), null);
    assert.equal(buletin.recipientCount(t.db), 2);
    let r = await fetch(`${t.base}/buletin/berhenti/${tok}`);
    assert.match(await r.text(), /berhenti melanggan/);
    assert.equal(buletin.recipientCount(t.db), 1);
    r = await fetch(`${t.base}/buletin/langgan/${tok}`, form({}));
    assert.equal(buletin.recipientCount(t.db), 1 + 1);
    r = await fetch(`${t.base}/buletin/berhenti/${tok}`, form({ 'List-Unsubscribe': 'One-Click' }));
    assert.equal(r.status, 200);
    assert.equal(buletin.recipientCount(t.db), 1);
  } finally { t.server.close(); }
});

test('without the sua@ mailbox nothing can be sent', async () => {
  const t = await setup({ configured: false });
  try {
    const h = { cookie: t.cookie };
    const r = await fetch(`${t.base}/admin/buletin/baru`, form({ month: '2027-01' }, h));
    const id = Number(/\/admin\/buletin\/(\d+)/.exec(r.headers.get('location'))[1]);
    await fetch(`${t.base}/admin/buletin/${id}/hantar`, form({}, h));
    assert.equal(buletin.getIssue(t.db, id).status, 'draft');
    assert.equal(t.sent.length, 0);
  } finally { t.server.close(); }
});

test('programs: only published Kategori Umum in the issue window', () => {
  const db = openDb(':memory:');
  const add = (title, starts, audience = 'umum', status = 'published') => db.prepare(`INSERT INTO programs (slug, title, starts_at, ends_at, status, audience, checkin_secret) VALUES (?,?,?,?,?,?, 'x')`)
    .run(title, title, starts, starts, status, audience);
  add('jan', '2027-01-10T02:00:00.000Z'); add('feb', '2027-02-10T02:00:00.000Z'); add('mac', '2027-03-10T02:00:00.000Z');
  add('pimpinan', '2027-01-11T02:00:00.000Z', 'berjawatan'); add('draf', '2027-01-12T02:00:00.000Z', 'umum', 'draft');
  const got = buletin.issuePrograms(db, '2027-01', new Date('2026-12-21T00:00:00Z')).map((p) => p.title);
  assert.deepEqual(got, ['jan', 'feb']);
});

test('Facebook posts: added with a stored photo, shown in the e-mail; bad links refused', async () => {
  const t = await setup();
  try {
    const h = { cookie: t.cookie };
    let r = await fetch(`${t.base}/admin/buletin/baru`, form({ month: '2027-01' }, h));
    const id = Number(/\/admin\/buletin\/(\d+)/.exec(r.headers.get('location'))[1]);
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b10000000049454e44ae426082', 'hex');
    const fd = new FormData();
    fd.set('link', 'https://www.facebook.com/majlisbeliaselangor/posts/123');
    fd.set('text', 'PAT MBS 42 WRAPPED!');
    fd.set('image', new Blob([png], { type: 'image/png' }), 'a.png');
    r = await fetch(`${t.base}/admin/buletin/${id}/facebook`, { method: 'POST', body: fd, headers: h, redirect: 'manual' });
    assert.match(r.headers.get('location'), /m=bfbadd/);
    const item = buletin.getIssue(t.db, id).opts.fbItems[0];
    assert.equal(item.text, 'PAT MBS 42 WRAPPED!');
    r = await fetch(`${t.base}/buletin/gambar/${item.img}`);
    assert.equal(r.headers.get('content-type'), 'image/png');
    const html = await (await fetch(`${t.base}/admin/buletin/${id}/pratonton`, { headers: h })).text();
    assert.match(html, /PAT MBS 42 WRAPPED!/);
    assert.match(html, /Lihat di Facebook/);

    const bad = new FormData();
    bad.set('link', 'https://evil.example/x'); bad.set('text', 'x');
    r = await fetch(`${t.base}/admin/buletin/${id}/facebook`, { method: 'POST', body: bad, headers: h, redirect: 'manual' });
    assert.match(r.headers.get('location'), /m=bfbbad/);
    assert.equal(buletin.imageHostOk('http://10.0.0.1/x.jpg'), false);
    assert.equal(buletin.imageHostOk('https://scontent.fkul8-2.fna.fbcdn.net/v/x.jpg'), true);
  } finally { t.server.close(); }
});
