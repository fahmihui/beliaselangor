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
    assert.match(html, /Assalamualaikum &amp; Salam Sejahtera Urus Setia/);
    assert.match(html, /Terima kasih atas sokongan/);
    assert.match(html, /PAT MBS Kali Ke-42/);
    assert.match(html, /Edisi Januari 2027/);
    assert.match(html, /Ikuti MBS di Facebook/);

    r = await fetch(`${t.base}/admin/buletin/${id}/ujian`, form({ to: 'sua@beliaselangor.com' }, h));
    assert.equal(t.sent.length, 1);
    assert.match(t.sent[0].subject, /^\[UJIAN\]/);
    assert.equal(t.sent[0].to, 'sua@beliaselangor.com');
    await fetch(`${t.base}/admin/buletin/${id}/ujian`, form({ to: 'bukan-emel' }, h));
    assert.equal(t.sent.length, 1);

    r = await fetch(`${t.base}/admin/buletin/${id}/hantar`, form({}, h));
    assert.equal(buletin.getIssue(t.db, id).status, 'sending');
    const n = await buletin.sendBatch(t.db, { send: async (m) => t.sent.push(m), base: 'https://ahli.contoh', dailyLimit: 2, gapMs: 0 });
    assert.equal(n, 1);   // 1 test already counts against the daily limit of 2
    await buletin.sendBatch(t.db, { send: async (m) => t.sent.push(m), base: 'https://ahli.contoh', dailyLimit: 10, gapMs: 0 });
    assert.equal(buletin.getIssue(t.db, id).status, 'sent');
    const toAli = t.sent.find((m) => m.to === 'ali@contoh.com');
    assert.match(toAli.html, /Salam Sejahtera Ali &lt;b&gt;/);
    assert.match(toAli.headers['List-Unsubscribe'], /\/buletin\/berhenti\//);

    // Sent issues are locked and have a web version without personal details.
    r = await fetch(`${t.base}/buletin/2027-01`);
    const web = await r.text();
    assert.match(web, /Salam Sejahtera ahli MBS/);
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


test('birthday wish only for members born in the issue month; festive greeting from the calendar', () => {
  const perayaan = require('../src/perayaan');
  assert.deepEqual(perayaan.forMonth('2027-02').map((c) => c.name), ['Tahun Baharu Cina', 'Ramadan', 'Nuzul Al-Quran']);
  assert.deepEqual(perayaan.forMonth('2027-04'), []);
  assert.match(perayaan.greetingText('2027-03'), /Aidilfitri/);

  const db = openDb(':memory:');
  const jan = auth.createMember(db, { name: 'Siti', email: 's@contoh.com', password: 'rahsia12345' });
  const jun = auth.createMember(db, { name: 'Ah Meng', email: 'm@contoh.com', password: 'rahsia12345' });
  db.prepare('UPDATE members SET birth_date = ? WHERE id = ?').run('2003-01-15', jan);
  db.prepare('UPDATE members SET birth_date = ? WHERE id = ?').run('2001-06-02', jun);
  const id = buletin.createIssue(db, { month: '2027-01' });
  const issue = buletin.getIssue(db, id);
  assert.equal(issue.opts.festive, true);
  const tpl = buletin.render(db, issue, { base: 'https://ahli.contoh' });
  const get = (m) => buletin.messageFor(db, issue, db.prepare('SELECT id, name, email, birth_date FROM members WHERE id = ?').get(m), { base: 'https://ahli.contoh', ...tpl });
  assert.match(get(jan).html, /Selamat Hari Lahir, Siti!/);
  assert.match(get(jan).text, /SELAMAT HARI LAHIR, Siti!/);
  assert.doesNotMatch(get(jun).html, /Hari Lahir/);
  assert.doesNotMatch(get(jun).text, /HARI LAHIR/);
  assert.match(get(jun).html, /Selamat Tahun Baharu 2027/);
  assert.equal(buletin.birthdayCount(db, '2027-01'), 1);
});

test('Januari 2027 issue explains the 2027 points rules', () => {
  const db = openDb(':memory:');
  const issueId = buletin.createIssue(db, { month: '2027-01' });
  const issue = buletin.getIssue(db, issueId);
  assert.equal(issue.opts.rules2027, true);
  const { html, text } = buletin.render(db, issue, { base: "http://x" });
  assert.match(html, /Sistem Mata Belia 2027/);
  assert.match(html, /Antarabangsa/);
  assert.match(html, /Jemputan Luar, menjadi Wakil MBS/);
  assert.match(text, /Inisiatif dilaksanakan: \+50 \(\+15 ahli pasukan\)/);
  const feb = buletin.getIssue(db, buletin.createIssue(db, { month: '2027-02' }));
  assert.equal(feb.opts.rules2027, false);
});

test('a poster file is shown only when its name is a plain image file', () => {
  const db = openDb(':memory:');
  const id = buletin.createIssue(db, { month: '2026-12' });
  const issue = buletin.getIssue(db, id);
  const html = (poster) => buletin.render(db, { ...issue, opts: { ...issue.opts, poster, posterAlt: 'Poster Natal' } }, { base: 'http://x' }).html;
  assert.match(html('natal-2026.jpg'), /http:\/\/x\/img-buletin\/natal-2026\.jpg/);
  assert.match(html('natal-2026.jpg'), /alt="Poster Natal"/);
  assert.doesNotMatch(html('../secret.jpg'), /img-buletin/);
  assert.doesNotMatch(html(''), /img-buletin/);
});

test('an announcement box needs both a title and text', () => {
  const db = openDB();
  function openDB() { return openDb(':memory:'); }
  const issue = buletin.getIssue(db, buletin.createIssue(db, { month: '2027-01' }));
  const out = (o) => buletin.render(db, { ...issue, opts: { ...issue.opts, ...o } }, { base: 'http://x' });
  const both = out({ noticeTitle: 'E-sijil <baharu>', noticeText: 'Isi pengumuman.' });
  assert.match(both.html, /E-sijil &lt;baharu&gt;/);
  assert.match(both.text, /PENGUMUMAN: E-sijil <baharu>/);
  assert.doesNotMatch(out({ noticeTitle: 'Sahaja tajuk' }).html, /Pengumuman/);
});

test('poll: a link never votes by itself, one vote per member, drafts and forged links are refused', async () => {
  const t = await setup();
  try {
    const h = { cookie: t.cookie };
    const id = buletin.createIssue(t.db, { month: '2027-01' });
    await fetch(`${t.base}/admin/buletin/${id}`, form({ subject: 'Januari', pollQuestion: 'Mahu <aplikasi>?', pollText: 'Belum diputuskan.', pollOptions: 'Ya\nTidak' }, h));
    const token = buletin.pollToken(id, t.ali), url = `${t.base}/buletin/undi/${token}`;
    const results = () => buletin.pollResults(t.db, buletin.getIssue(t.db, id)).options.map((o) => o.votes);

    assert.match(await (await fetch(url)).text(), /Ini pratonton/);
    assert.equal((await fetch(url, form({ pilih: '1' }))).status, 400);
    assert.deepEqual(results(), [0, 0]);

    buletin.queueIssue(t.db, id, { base: 'https://ahli.contoh' });
    const sent = [];
    await buletin.sendBatch(t.db, { send: async (m) => sent.push(m), base: 'https://ahli.contoh', gapMs: 0 });
    const mail = sent.find((m) => m.to === 'ali@contoh.com');
    assert.match(mail.html, /Mahu &lt;aplikasi&gt;\?/);
    assert.ok(mail.html.includes(`https://ahli.contoh/buletin/undi/${token}?pilih=2`));
    assert.ok(mail.text.includes(`- Tidak: https://ahli.contoh/buletin/undi/${token}?pilih=2`));

    const page = await (await fetch(`${url}?pilih=2`)).text();
    assert.match(page, /value="2" required checked/);
    assert.deepEqual(results(), [0, 0]);
    assert.match(await (await fetch(url, form({ pilih: '2' }))).text(), /telah direkodkan: <b>Tidak/);
    assert.deepEqual(results(), [0, 1]);
    await fetch(url, form({ pilih: '1' }));
    assert.deepEqual(results(), [1, 0]);
    for (const pilih of ['3', '0', 'x', '1.5']) assert.equal((await fetch(url, form({ pilih }))).status, 400);
    assert.deepEqual(results(), [1, 0]);

    const forged = token.replace(`.${t.ali}.`, `.${t.admin}.`);
    assert.equal((await fetch(`${t.base}/buletin/undi/${forged}`, form({ pilih: '1' }))).status, 404);
    assert.match(await (await fetch(`${t.base}/admin/buletin/${id}`, { headers: h })).text(), /1 ahli telah mengundi/);

    // The web version carries no one's token; its link asks for a sign-in.
    const web = await (await fetch(`${t.base}/buletin/2027-01`)).text();
    assert.match(web, /\/buletin\/2027-01\/undi\?pilih=1/);
    assert.doesNotMatch(web, /buletin\/undi\//);
    let r = await fetch(`${t.base}/buletin/2027-01/undi?pilih=2`, { redirect: 'manual' });
    assert.match(r.headers.get('location'), /^\/log-masuk\?next=/);
    r = await fetch(`${t.base}/buletin/2027-01/undi?pilih=2`, { redirect: 'manual', headers: h });
    assert.equal(r.headers.get('location'), `/buletin/undi/${buletin.pollToken(id, t.admin)}?pilih=2`);

    const members = require('../src/members');
    const { edisi, soalan, jawapan } = members.exportData(t.db, t.ali).undian_buletin[0];
    assert.deepEqual([edisi, soalan, jawapan], ['2027-01', 'Mahu <aplikasi>?', 'Ya']);
    members.deleteAccount(t.db, t.ali);
    assert.deepEqual(results(), [0, 0]);
    assert.equal((await fetch(url, form({ pilih: '1' }))).status, 404);
  } finally { t.server.close(); }
});

test('no poll is shown without a question and two answers', () => {
  const db = openDb(':memory:');
  const issue = buletin.getIssue(db, buletin.createIssue(db, { month: '2027-02' }));
  const html = (o) => buletin.render(db, { ...issue, opts: { ...issue.opts, ...o } }, { base: 'http://x' }).html;
  assert.doesNotMatch(html({}), /Tinjauan ahli/);
  assert.doesNotMatch(html({ pollQuestion: 'Soalan?', pollOptions: 'Ya\nYa' }), /Tinjauan ahli/);
  assert.match(html({ pollQuestion: 'Soalan?', pollOptions: 'Ya\nTidak' }), /Tinjauan ahli/);
});

test('profile reminder: saved from the form, links to the profile page, hidden when empty', async () => {
  const t = await setup();
  try {
    const h = { cookie: t.cookie };
    const id = buletin.createIssue(t.db, { month: '2027-01' });
    const preview = async () => (await fetch(`${t.base}/admin/buletin/${id}/pratonton`, { headers: h })).text();
    assert.doesNotMatch(await preview(), /Kemas kini profil/);
    await fetch(`${t.base}/admin/buletin/${id}`, form({ subject: 'Januari', profileText: 'Semak <minat> anda.' }, h));
    const html = await preview();
    assert.match(html, /Semak &lt;minat&gt; anda\./);
    assert.match(html, /href="[^"]+\/profil"/);
    const { text } = buletin.render(t.db, buletin.getIssue(t.db, id), { base: 'http://x' });
    assert.match(text, /KEMAS KINI PROFIL ANDA\nSemak <minat> anda\.\nhttp:\/\/x\/profil/);
  } finally { t.server.close(); }
});

test('Buletin khas goes only to the audience it names, with a link button in the Pengumuman box', async () => {
  const t = await setup();
  try {
    const h = { cookie: t.cookie };
    const sara = auth.createMember(t.db, { name: 'Sara', email: 'sara@contoh.com', password: 'rahsia12345' });
    const nora = auth.createMember(t.db, { name: 'Nora', email: 'nora@contoh.com', password: 'rahsia12345' });
    t.db.prepare(`UPDATE members SET gender = 'P' WHERE id IN (?, ?)`).run(sara, nora);
    t.db.prepare(`UPDATE members SET gender = 'L' WHERE id = ?`).run(t.ali);
    t.db.prepare(`INSERT INTO member_positions (member_id, position) VALUES (?, 'ajk')`).run(sara);

    let r = await fetch(`${t.base}/admin/buletin/khas`, form({ subject: 'Jemputan kaji selidik AWAM', gender: 'P' }, h));
    assert.equal(r.status, 302);
    const id = Number(/\/admin\/buletin\/(\d+)/.exec(r.headers.get('location'))[1]);
    let n = buletin.getIssue(t.db, id);
    assert.ok(buletin.isSpecial(n.month));
    assert.equal(buletin.recipientCount(t.db, n.opts), 2);
    r = await fetch(`${t.base}/admin/buletin/${id}`, { headers: h });
    assert.match(await r.text(), /Hantar kepada 2 ahli/);

    // A monthly issue for the same month can still be made beside it.
    r = await fetch(`${t.base}/admin/buletin/baru`, form({ month: n.month.slice(0, 7) }, h));
    assert.doesNotMatch(r.headers.get('location'), new RegExp(`/admin/buletin/${id}\\b`));

    await fetch(`${t.base}/admin/buletin/${id}`, form({ subject: 'Jemputan kaji selidik AWAM', intro: 'Salam.', signoff: 'Fahmi', outro: 'Terima kasih.',
      noticeTitle: 'Kaji selidik GBV', noticeText: 'Sila isi.', noticeUrl: 'https://forms.gle/contoh', noticeBtn: 'Isi kaji selidik', audGender: 'P', audPosition: '1' }, h));
    n = buletin.getIssue(t.db, id);
    assert.deepEqual(n.opts.audience, { gender: 'P', position: true });
    assert.equal(buletin.recipientCount(t.db, n.opts), 1);
    r = await fetch(`${t.base}/admin/buletin/${id}/pratonton`, { headers: h });
    const html = await r.text();
    assert.match(html, /Buletin Khas/);
    assert.match(html, /href="https:\/\/forms.gle\/contoh"/);
    assert.match(html, /Isi kaji selidik/);
    assert.doesNotMatch(html, /Program untuk ahli/);

    // A link that isn't https is dropped.
    await fetch(`${t.base}/admin/buletin/${id}`, form({ subject: 'x', noticeTitle: 'a', noticeText: 'b', noticeUrl: 'javascript:alert(1)', audGender: 'P', audPosition: '1' }, h));
    assert.equal(buletin.getIssue(t.db, id).opts.noticeUrl, '');
    await fetch(`${t.base}/admin/buletin/${id}`, form({ subject: 'Jemputan kaji selidik AWAM', noticeTitle: 'Kaji selidik GBV', noticeText: 'Sila isi.', noticeUrl: 'https://forms.gle/contoh', audGender: 'P', audPosition: '1' }, h));

    await fetch(`${t.base}/admin/buletin/${id}/hantar`, form({}, h));
    t.sent.length = 0;
    await buletin.sendBatch(t.db, { send: async (m) => t.sent.push(m), base: 'https://ahli.contoh', dailyLimit: 10, gapMs: 0 });
    assert.deepEqual(t.sent.map((m) => m.to), ['sara@contoh.com']);
    assert.match(t.sent[0].text, /Buka pautan: https:\/\/forms.gle\/contoh/);
    r = await fetch(`${t.base}/buletin/${n.month}`);
    assert.equal(r.status, 200);
  } finally { t.server.close(); }
});
