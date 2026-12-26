const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const everify = require('../src/email-verify');
const svc = require('../src/programs');
const { createApp } = require('../src/app');

const pad = (n) => String(n).padStart(2, '0');
// An IC for someone who turned n today, in Malaysia.
const icAged = (n, tail = '5124') => {
  const d = new Date(Date.now() + 8 * 3600e3);
  return `${pad((d.getUTCFullYear() - n) % 100)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}10${tail}`;
};
const BASE = { gender: 'P', district: 'gombak', consent: '1' };
const existing = (db, email, birth) => {
  const id = auth.createMember(db, { name: email.split('@')[0], email, password: 'password1' }, members.parseProfile(db, { ...BASE, ic: icAged(25, String(5000 + Math.floor(Math.random() * 4999))) }, { requireConsent: true }));
  if (birth) db.prepare('UPDATE members SET birth_date = ? WHERE id = ?').run(birth, id);
  return id;
};
const birthAged = (n) => { const d = new Date(Date.now() + 8 * 3600e3); d.setUTCFullYear(d.getUTCFullYear() - n); return d.toISOString().slice(0, 10); };

function start(db, { fail = false } = {}) {
  const sent = [];
  const notifier = { email: true, whatsapp: false, sendEmail: async (m) => { if (fail) throw new Error('smtp down'); sent.push(m); } };
  const server = createApp(db, { notifier, adminEmail: 'urusetia@x.my' }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const req = async (path, { cookie, body } = {}) => {
    const r = await fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {}, ...(body ? { method: 'POST', body: new URLSearchParams(body) } : {}) });
    return { status: r.status, to: r.headers.get('location'), cookie: r.headers.get('set-cookie')?.split(';')[0], html: await r.text() };
  };
  return { sent, req, close: () => server.close(), as: (id) => `mbs_sid=${auth.createSession(db, id)}` };
}
const linkIn = (m) => new URL(m.text.match(/https?:\S+/)[0]);
const openProgram = (db) => svc.getProgram(db, svc.createProgram(db, { title: 'Bengkel', starts_at: new Date(Date.now() + 36e5).toISOString(), ends_at: new Date(Date.now() + 72e5).toISOString(), points: 5 }));

test('sign-up: under 15 refused, 15 to 17 needs the guardian tick, 18 does not', () => {
  const db = openDb(':memory:');
  const parse = (age, extra) => members.parseProfile(db, { ...BASE, ic: icAged(age), ...extra }, { requireConsent: true });
  assert.throws(() => parse(14, { guardian: '1' }), /15 tahun ke atas/);
  assert.throws(() => parse(15), /ibu, bapa atau penjaga/);
  assert.ok(parse(15, { guardian: '1' }).guardian_consent_at);
  assert.ok(parse(17, { guardian: '1' }).guardian_consent_at);
  assert.equal(parse(18).guardian_consent_at, undefined);
});

test('new member confirms the e-mail before joining a program', async () => {
  const db = openDb(':memory:');
  const s = start(db), p = openProgram(db);
  try {
    let r = await s.req('/daftar-akaun', { body: { ...BASE, name: 'Aina', email: 'Aina@x.my', password: 'password1', ic: icAged(20) } });
    assert.match(r.to, /m=welcomeverify/);
    const { cookie } = r;
    assert.equal(s.sent[0].to, 'aina@x.my');
    r = await s.req(`/program/${p.slug}/daftar`, { cookie, body: {} });
    assert.equal(r.to, '/sahkan-e-mel');
    assert.match((await s.req('/forum', { cookie })).html, /Sahkan e-mel untuk menulis/);

    const link = linkIn(s.sent[0]);
    r = await s.req(link.pathname + link.search);
    assert.match(r.html, /aina@x\.my/);
    assert.equal(db.prepare('SELECT email_pending AS p FROM members').get().p, 1, 'opening the link alone confirms nothing');
    r = await s.req(link.pathname, { body: { t: link.searchParams.get('t') } });
    assert.equal(r.to, '/log-masuk?m=verified');
    assert.equal((await s.req(link.pathname + link.search)).status, 410, 'works once');
    r = await s.req(`/program/${p.slug}/daftar`, { cookie, body: {} });
    assert.match(r.to, /m=registered/);
  } finally { s.close(); }
});

test('members from before are not asked to confirm; a failed send blocks nobody', async () => {
  const db = openDb(':memory:');
  assert.equal(members.gate(db.prepare('SELECT * FROM members WHERE id = ?').get(existing(db, 'lama@x.my'))), null);
  const s = start(db, { fail: true });
  try {
    await s.req('/daftar-akaun', { body: { ...BASE, name: 'Aina', email: 'aina@x.my', password: 'password1', ic: icAged(20) } });
    await new Promise((r) => setTimeout(r, 20));
    const m = db.prepare("SELECT * FROM members WHERE email = 'aina@x.my'").get();
    assert.equal(m.email_pending, 2);
    assert.equal(members.gate(m), null);
  } finally { s.close(); }
});

test('changing e-mail: password, free address, and the link in the new inbox', async () => {
  const db = openDb(':memory:');
  const id = existing(db, 'lama@x.my');
  existing(db, 'orang@x.my');
  const s = start(db), cookie = s.as(id);
  const change = (email, password = 'password1') => s.req('/sahkan-e-mel/tukar', { cookie, body: { email, password } });
  const now = () => db.prepare('SELECT email FROM members WHERE id = ?').get(id).email;
  try {
    assert.match((await change('baru@x.my', 'salah')).html, /Kata laluan semasa salah/);
    assert.match((await change('orang@x.my')).html, /tidak boleh digunakan/);
    assert.match((await change('urusetia@x.my')).html, /tidak boleh digunakan/);
    assert.equal(s.sent.length, 0);
    assert.equal((await change('baru@x.my')).status, 200);
    assert.equal(now(), 'lama@x.my', 'unchanged until the link is used');
    const link = linkIn(s.sent[0]);
    assert.equal(s.sent[0].to, 'baru@x.my');
    await s.req(link.pathname, { cookie, body: { t: link.searchParams.get('t') } });
    assert.equal(now(), 'baru@x.my');
    assert.equal(s.sent[1].to, 'lama@x.my', 'the old address is told');
    for (let i = 0; i < 4; i++) await change(`x${i}@x.my`);
    assert.match((await change('x9@x.my')).html, /Terlalu banyak permintaan/);
  } finally { s.close(); }
});

test('the address can be taken while a link is waiting; links die after 24 hours', () => {
  const db = openDb(':memory:');
  const id = existing(db, 'a@x.my');
  const t = everify.issue(db, id, 'b@x.my');
  existing(db, 'b@x.my');
  assert.throws(() => everify.confirm(db, t), /akaun lain/);
  const old = everify.issue(db, id, 'c@x.my', Date.now() - 25 * 3600e3);
  assert.equal(everify.confirm(db, old), null);
});

test('the Admin account cannot change its e-mail here', async () => {
  const db = openDb(':memory:');
  const id = auth.createMember(db, { name: 'Urus Setia', email: 'urusetia@x.my', password: 'password1', role: 'admin' });
  const s = start(db);
  try { assert.equal((await s.req('/sahkan-e-mel/tukar', { cookie: s.as(id), body: { email: 'z@x.my', password: 'password1' } })).status, 403); } finally { s.close(); }
});

test('current members: under 18 gives consent once, under 15 waits, 18 and over see nothing', async () => {
  const db = openDb(':memory:');
  const teen = existing(db, 'remaja@x.my', birthAged(16)), kid = existing(db, 'kecil@x.my', birthAged(13)), adult = existing(db, 'dewasa@x.my', birthAged(18));
  const s = start(db), p = openProgram(db), join = `/program/${p.slug}/daftar`;
  try {
    const cookie = s.as(teen);
    assert.match((await s.req('/program', { cookie })).html, /Sahkan persetujuan ibu, bapa atau penjaga/);
    let r = await s.req(join, { cookie, body: {} });
    assert.equal(r.to, `/persetujuan-penjaga?next=${encodeURIComponent(`/program/${p.slug}`)}`);
    assert.match((await s.req(r.to, { cookie })).html, /Simpan persetujuan/);
    assert.equal((await s.req('/persetujuan-penjaga', { cookie, body: {} })).status, 400);
    r = await s.req('/persetujuan-penjaga', { cookie, body: { guardian: '1', next: `/program/${p.slug}` } });
    assert.equal(r.to, `/program/${p.slug}?m=guardian`);
    assert.match((await s.req(join, { cookie, body: {} })).to, /m=registered/);
    assert.ok(members.exportData(db, teen).akaun.persetujuan_penjaga);

    const c2 = s.as(kid);
    await s.req('/persetujuan-penjaga', { cookie: c2, body: { guardian: '1' } });
    assert.match((await s.req(join, { cookie: c2, body: {} })).to, /persetujuan-penjaga/);
    assert.match((await s.req('/persetujuan-penjaga', { cookie: c2 })).html, /Umur minimum 15 tahun/);
    assert.match((await s.req(join, { cookie: s.as(adult), body: {} })).to, /m=registered/);
    const st = members.membershipStats(db);
    assert.deepEqual([st.underMinAge, st.noGuardian], [1, 0]);
  } finally { s.close(); }
});

test('the Notis Privasi covers members under 18', () => {
  const notice = require('../src/privacy');
  const { CONSENT_VERSION } = require('../src/members');
  assert.match(notice, /Ahli di bawah 18 tahun/);
  assert.ok(notice.includes(`Versi ${CONSENT_VERSION}`), 'the page shows the version that is saved with consent');
});
