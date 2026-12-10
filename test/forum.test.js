const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const forum = require('../src/forum');
const moderation = require('../src/moderation');
const { createApp } = require('../src/app');

// Fake moderator: flags anything mentioning "scam", can't check "offline", approves the rest.
const calls = [];
const fakeModerator = async ({ title, body }) => {
  calls.push({ title, body });
  if (/offline/.test(body)) return { decision: 'pending', labels: [], reason: 'gagal', model: null };
  if (/scam|duit cepat/i.test(title + body)) return { decision: 'flag', labels: ['scam'], reason: 'Skim cepat kaya.', model: 'fake' };
  return { decision: 'approve', labels: [], reason: 'OK', model: 'fake' };
};

let icSeq = 100;
function member(db, email, role = 'member') {
  const ic = `0101011${String(icSeq++).padStart(5, '0')}`;
  const p = members.parseProfile(db, { ic, gender: 'L', district: 'klang', consent: '1' }, { requireConsent: true });
  return auth.createMember(db, { name: email.split('@')[0], email, password: 'password1', role }, p);
}

test('approved thread is public; flagged and unchecked ones are hidden', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my');
  const ok = await forum.createThread(db, a, { category: 'umum', title: 'Hai semua', body: 'Salam perkenalan dari Klang.' }, fakeModerator);
  assert.equal(ok.status, 'approved');
  const bad = await forum.createThread(db, a, { category: 'umum', title: 'Duit cepat', body: 'Join skim ni, untung 300% seminggu' }, fakeModerator);
  assert.equal(bad.status, 'flagged');
  const off = await forum.createThread(db, a, { category: 'idea', title: 'Cadangan', body: 'offline test' }, fakeModerator);
  assert.equal(off.status, 'pending');
  assert.deepEqual(forum.listThreads(db).map((t) => t.id), [ok.threadId]);
  assert.equal(calls.at(-3).title, 'Hai semua', 'thread title is checked together with the first post');
  const q = forum.moderationQueue(db);
  assert.deepEqual(q.map((p) => p.status), ['flagged', 'pending']);
});

test('rules catch link spam and repeats without calling the AI', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my');
  const before = calls.length;
  const links = await forum.createThread(db, a, { category: 'umum', title: 'Promo', body: 'http://a.co http://b.co http://c.co http://d.co' }, fakeModerator);
  assert.equal(links.status, 'flagged');
  const t = await forum.createThread(db, a, { category: 'umum', title: 'Satu', body: 'Mesej yang sama' }, fakeModerator);
  const again = await forum.reply(db, a, t.threadId, 'mesej  yang SAMA', fakeModerator);
  assert.equal(again.status, 'flagged');
  assert.equal(calls.length - before, 1, 'only the first original post reached the AI');
});

test('reports: 3 members hide a post; admin approval keeps it up', async () => {
  const db = openDb(':memory:');
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => member(db, `${n}@x.my`));
  const admin = member(db, 'admin@x.my', 'admin');
  const t = await forum.createThread(db, a, { category: 'umum', title: 'Topik', body: 'Isi topik' }, fakeModerator);
  assert.throws(() => forum.report(db, t.postId, a), /sendiri/);
  forum.report(db, t.postId, b, 'Spam');
  forum.report(db, t.postId, b, 'Spam'); // same member twice counts once
  forum.report(db, t.postId, c);
  assert.equal(forum.listThreads(db).length, 1);
  forum.report(db, t.postId, d);
  assert.equal(forum.listThreads(db).length, 0, 'hidden after 3 reports');
  forum.adminDecide(db, t.postId, admin, 'approve');
  assert.equal(forum.listThreads(db).length, 1);
});

test('sweep retries posts the AI could not check', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my');
  const r = await forum.createThread(db, a, { category: 'umum', title: 'T', body: 'offline sekejap' }, fakeModerator);
  assert.equal(r.status, 'pending');
  db.prepare(`UPDATE forum_posts SET moderated_at = datetime('now','-1 hour')`).run();
  await forum.sweepPending(db, async () => ({ decision: 'approve', labels: [], reason: 'OK', model: 'fake' }));
  assert.equal(forum.listThreads(db).length, 1);
});

test('rate limit stops floods', async () => {
  const db = openDb(':memory:');
  const a = member(db, 'a@x.my');
  for (let i = 0; i < 5; i++) await forum.createThread(db, a, { category: 'umum', title: `T${i}`, body: `isi ${i}` }, fakeModerator);
  await assert.rejects(forum.createThread(db, a, { category: 'umum', title: 'T6', body: 'isi 6' }, fakeModerator), /terlalu kerap/);
});

test('moderate(): no API key means pending, never approved', async () => {
  const r = await moderation.moderate({ body: 'hello' }, null);
  assert.equal(r.decision, 'pending');
});

test('moderate(): parses Claude structured output, handles refusal', async () => {
  let sent;
  const client = (reply) => ({ beta: { messages: { create: async (req) => { sent = req; return reply; } } } });
  const ok = await moderation.moderate({ title: 'Kerja kosong', body: 'Bayar RM50 untuk daftar kerja' },
    client({ stop_reason: 'end_turn', model: 'claude-opus-5-5',
      content: [{ type: 'text', text: '{"decision":"flag","labels":["scam","bogus"],"reason":"Minta bayaran untuk kerja."}' }] }));
  assert.deepEqual(ok, { decision: 'flag', labels: ['scam'], reason: 'Minta bayaran untuk kerja.', model: 'claude-opus-5-5' });
  assert.equal(sent.output_config.format.type, 'json_schema');
  assert.match(sent.messages[0].content, /<post>\n<title>Kerja kosong<\/title>/);
  const refused = await moderation.moderate({ body: 'x' }, client({ stop_reason: 'refusal', model: 'm', content: [] }));
  assert.equal(refused.decision, 'flag');
});

// ---------- HTTP ----------
test('HTTP: member posts, sees own held post; others and guests do not; admin moderates', async () => {
  const db = openDb(':memory:');
  member(db, 'a@x.my'); member(db, 'b@x.my'); member(db, 'admin@x.my', 'admin');
  auth.createMember(db, { name: 'Tanpa profil', email: 'np@x.my', password: 'password1' });
  const server = createApp(db, { moderator: fakeModerator }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ email, password: 'password1', next: '/forum' }) })).headers.get('set-cookie').split(';')[0];
  try {
    const a = await login('a@x.my');
    let r = await fetch(`${base}/forum/baru`, { method: 'POST', redirect: 'manual', headers: { cookie: a },
      body: new URLSearchParams({ category: 'umum', title: 'Peluang <b>scam</b>', body: 'Daftar sekarang' }) });
    assert.match(r.headers.get('location'), /m=heldpost/);
    const url = base + r.headers.get('location').split('?')[0];
    r = await fetch(url, { headers: { cookie: a } });
    let html = await r.text();
    assert.match(html, /Ditahan untuk semakan/);
    assert.match(html, /Peluang &lt;b&gt;scam&lt;\/b&gt;/, 'escaped');
    assert.equal((await fetch(url)).status, 404, 'guest cannot see');
    assert.equal((await fetch(url, { headers: { cookie: await login('b@x.my') } })).status, 404, 'other member cannot see');

    const np = await login('np@x.my');
    r = await fetch(`${base}/forum/baru`, { redirect: 'manual', headers: { cookie: np } });
    assert.match(r.headers.get('location'), /^\/profil\?m=needprofileforum/);

    const admin = await login('admin@x.my');
    html = await (await fetch(`${base}/admin/moderasi`, { headers: { cookie: admin } })).text();
    assert.match(html, /Skim cepat kaya/);
    const postId = html.match(/\/admin\/moderasi\/(\d+)\/approve/)[1];
    r = await fetch(`${base}/admin/moderasi/${postId}/approve`, { method: 'POST', redirect: 'manual', headers: { cookie: admin } });
    assert.equal(r.status, 302);
    assert.equal((await fetch(url)).status, 200, 'public after admin approval');
    assert.equal((await fetch(`${base}/admin/moderasi`, { headers: { cookie: a } })).status, 403);
  } finally { server.close(); }
});
