const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const pwreset = require('../src/password-reset');
const { normalisePhone } = require('../src/notify');
const { createApp } = require('../src/app');

const form = (body, headers = {}) => ({ method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });

function setup({ email = true, whatsapp = true } = {}) {
  const db = openDb(':memory:');
  const id = auth.createMember(db, { name: 'Ali', email: 'ali@contoh.com', phone: '012-345 6789', password: 'lama12345' });
  const sent = { email: [], whatsapp: [] };
  const notifier = {
    email, whatsapp,
    sendEmail: async (m) => { sent.email.push(m); },
    sendWhatsAppCode: async (m) => { sent.whatsapp.push(m); },
  };
  const server = createApp(db, { notifier, baseUrl: 'https://ahli.contoh' }).listen(0);
  return { db, id, sent, server, base: `http://127.0.0.1:${server.address().port}` };
}
const tick = () => new Promise((r) => setImmediate(r));

test('phone numbers normalise to WhatsApp format', () => {
  assert.equal(normalisePhone('012-345 6789'), '60123456789');
  assert.equal(normalisePhone('+60 12-345 6789'), '60123456789');
  assert.equal(normalisePhone('011-2345 6789'), '601123456789');
  assert.equal(normalisePhone('123456789'), '60123456789');
  assert.equal(normalisePhone('123'), null);
});

test('e-mail link resets the password and signs out everywhere', async () => {
  const { db, id, sent, server, base } = setup();
  const old = auth.createSession(db, id);
  try {
    let r = await fetch(`${base}/lupa-kata-laluan`);
    let html = await r.text();
    assert.match(html, /name="identifier"/);
    assert.match(html, /value="whatsapp"/);
    r = await fetch(`${base}/lupa-kata-laluan`, form({ identifier: 'ALI@contoh.com', channel: 'email' }));
    assert.match(await r.text(), /Semak e-mel anda/);
    await tick();
    assert.equal(sent.email.length, 1);
    assert.equal(sent.email[0].to, 'ali@contoh.com');
    const link = sent.email[0].text.match(/https:\/\/ahli\.contoh\/set-semula-kata-laluan\?t=([\w-]+)/);
    assert.ok(link, 'link in e-mail');
    const token = link[1];

    r = await fetch(`${base}/set-semula-kata-laluan?t=${token}`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    r = await fetch(`${base}/set-semula-kata-laluan`, form({ t: token, password: 'baru12345', confirm: 'lain12345' }));
    assert.equal(r.status, 400);
    r = await fetch(`${base}/set-semula-kata-laluan`, form({ t: token, password: 'baru12345', confirm: 'baru12345' }));
    assert.equal(r.status, 303);
    assert.equal(r.headers.get('location'), '/log-masuk?m=reset');
    assert.ok(auth.login(db, 'ali@contoh.com', 'baru12345'));
    assert.equal(auth.login(db, 'ali@contoh.com', 'lama12345'), null);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE id = ?').get(old).n, 0);

    // One use only.
    r = await fetch(`${base}/set-semula-kata-laluan?t=${token}`);
    assert.equal(r.status, 410);
    r = await fetch(`${base}/set-semula-kata-laluan`, form({ t: token, password: 'lagi12345', confirm: 'lagi12345' }));
    assert.equal(r.status, 410);
    assert.ok(auth.login(db, 'ali@contoh.com', 'baru12345'));
  } finally { server.close(); }
});

test('unknown accounts get the same answer and nothing is sent', async () => {
  const { sent, server, base } = setup();
  try {
    let r = await fetch(`${base}/lupa-kata-laluan`, form({ identifier: 'tiada@contoh.com', channel: 'email' }));
    assert.match(await r.text(), /Semak e-mel anda/);
    r = await fetch(`${base}/lupa-kata-laluan`, form({ identifier: '019-999 9999', channel: 'whatsapp' }));
    assert.equal(r.status, 303);
    assert.match(r.headers.get('location'), /^\/lupa-kata-laluan\/kod\?h=/);
    await tick();
    assert.equal(sent.email.length + sent.whatsapp.length, 0);
  } finally { server.close(); }
});

test('WhatsApp code by phone number resets the password; wrong codes run out', async () => {
  const { db, sent, server, base } = setup();
  try {
    let r = await fetch(`${base}/lupa-kata-laluan`, form({ identifier: '+6012 345 6789', channel: 'whatsapp' }));
    assert.equal(r.status, 303);
    const loc = r.headers.get('location');
    const h = new URL(loc, base).searchParams.get('h');
    await tick();
    assert.equal(sent.whatsapp.length, 1);
    assert.equal(sent.whatsapp[0].to, '60123456789');
    const code = sent.whatsapp[0].code;
    assert.match(code, /^\d{6}$/);
    r = await fetch(`${base}${loc}`);
    assert.match(await r.text(), /Masukkan kod WhatsApp/);
    const wrong = code === '000000' ? '111111' : '000000';
    r = await fetch(`${base}/lupa-kata-laluan/kod`, form({ h, code: wrong, password: 'baru12345', confirm: 'baru12345' }));
    assert.equal(r.status, 400);
    assert.match(await r.text(), /Kod salah/);
    r = await fetch(`${base}/lupa-kata-laluan/kod`, form({ h, code, password: 'baru12345', confirm: 'baru12345' }));
    assert.equal(r.status, 303);
    assert.ok(auth.login(db, 'ali@contoh.com', 'baru12345'));

    // A fresh code locks after 5 wrong tries, even with the right code after.
    r = await fetch(`${base}/lupa-kata-laluan`, form({ identifier: 'ali@contoh.com', channel: 'whatsapp' }));
    const h2 = new URL(r.headers.get('location'), base).searchParams.get('h');
    await tick();
    const code2 = sent.whatsapp[1].code;
    const bad = code2 === '000000' ? '111111' : '000000';
    for (let n = 0; n < pwreset.MAX_CODE_TRIES; n++) {
      await fetch(`${base}/lupa-kata-laluan/kod`, form({ h: h2, code: bad, password: 'lagi12345', confirm: 'lagi12345' }));
    }
    r = await fetch(`${base}/lupa-kata-laluan/kod`, form({ h: h2, code: code2, password: 'lagi12345', confirm: 'lagi12345' }));
    assert.equal(r.status, 400);
    assert.ok(auth.login(db, 'ali@contoh.com', 'baru12345'));
  } finally { server.close(); }
});

test('requests are limited per account', () => {
  const db = openDb(':memory:');
  auth.createMember(db, { name: 'Ali', email: 'ali@contoh.com', password: 'lama12345' });
  const sends = [1, 2, 3, 4].map(() => pwreset.request(db, { identifier: 'ali@contoh.com', channel: 'email' }).send);
  assert.deepEqual(sends.map(Boolean), [true, true, true, false]);
  // No phone in profile: WhatsApp sends nothing.
  const db2 = openDb(':memory:');
  auth.createMember(db2, { name: 'Abu', email: 'abu@contoh.com', password: 'lama12345' });
  assert.equal(pwreset.request(db2, { identifier: 'abu@contoh.com', channel: 'whatsapp' }).send, null);
});

test('without e-mail or WhatsApp set up, the page points to the Urus Setia', async () => {
  const { server, base } = setup({ email: false, whatsapp: false });
  try {
    const r = await fetch(`${base}/lupa-kata-laluan`);
    const html = await r.text();
    assert.match(html, /Urus Setia/);
    assert.doesNotMatch(html, /name="identifier"/);
  } finally { server.close(); }
});
