const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const sso = require('../src/sso');
const { createApp } = require('../src/app');

test('SSO return URL must be an allowed site', () => {
  const o = ['https://laporan.beliaselangor.com'];
  assert.ok(sso.checkReturn('https://laporan.beliaselangor.com/sso/kembali?next=/', o));
  assert.equal(sso.checkReturn('https://evil.example/sso/kembali', o), null);
  assert.equal(sso.checkReturn('https://laporan.beliaselangor.com.evil.example/', o), null);
  assert.equal(sso.checkReturn('/relative', o), null);
});

test('/sso sends a signed-in member back with a ticket', async () => {
  process.env.SSO_SECRET = 'rahsia-ujian';
  process.env.SSO_RETURN_ORIGINS = 'http://laporan.test';
  const db = openDb(':memory:');
  const id = auth.createMember(db, { name: 'Ali', email: 'ali@contoh.com', password: 'password1' });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const back = encodeURIComponent('http://laporan.test/sso/kembali?next=/dokumen');
    let r = await fetch(`${base}/sso?return=${back}`, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /^\/log-masuk\?next=%2Fsso/);
    r = await fetch(`${base}/sso?return=${encodeURIComponent('https://evil.example/')}`, { redirect: 'manual' });
    assert.equal(r.status, 400);

    const cookie = `mbs_sid=${auth.createSession(db, id)}`;
    r = await fetch(`${base}/sso?return=${back}`, { redirect: 'manual', headers: { cookie } });
    assert.equal(r.status, 302);
    const loc = new URL(r.headers.get('location'));
    assert.equal(loc.origin + loc.pathname, 'http://laporan.test/sso/kembali');
    assert.equal(loc.searchParams.get('next'), '/dokumen');
    const [body, mac] = loc.searchParams.get('ticket').split('.');
    assert.equal(mac, crypto.createHmac('sha256', 'rahsia-ujian').update(body).digest('base64url'));
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    assert.equal(p.email, 'ali@contoh.com');
    assert.equal(p.aud, 'http://laporan.test');
    assert.ok(p.exp - p.iat <= 120);
    assert.equal(p.ic, undefined);
  } finally {
    server.close();
    delete process.env.SSO_SECRET;
    delete process.env.SSO_RETURN_ORIGINS;
  }
});
