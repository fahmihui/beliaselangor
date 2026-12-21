const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const sso = require('../src/sso');
const { createApp } = require('../src/app');
const svc = require('../src/programs');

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
    assert.deepEqual(p.progs, []);

    // registered programs travel in the ticket (laporan opens PAT documents to registrants)
    const pid = svc.createProgram(db, { title: 'PAT MBS 42', starts_at: '2099-12-19T01:00:00Z', ends_at: '2099-12-19T09:00:00Z' });
    svc.register(db, pid, id);
    r = await fetch(`${base}/sso?return=${back}`, { redirect: 'manual', headers: { cookie } });
    const t2 = new URL(r.headers.get('location')).searchParams.get('ticket').split('.')[0];
    assert.deepEqual(JSON.parse(Buffer.from(t2, 'base64url').toString()).progs, ['pat-mbs-42']);
  } finally {
    server.close();
    delete process.env.SSO_SECRET;
    delete process.env.SSO_RETURN_ORIGINS;
  }
});

test('built-in sites stay allowed when SSO_RETURN_ORIGINS adds others', () => {
  const o = sso.allowedOrigins({ SSO_RETURN_ORIGINS: 'http://laporan.test' });
  assert.ok(o.includes('http://laporan.test'));
  assert.ok(o.includes('https://beliaselangor.com'));
  assert.ok(o.includes('https://mesyuarat.beliaselangor.com'));
});

test('access tier for the Hab page', () => {
  assert.equal(sso.tierFor({ role: 'admin' }, false), 'admin');
  assert.equal(sso.tierFor({ role: 'member', mediator: { id: 3 } }, true), 'pentadbir');
  assert.equal(sso.tierFor({ role: 'member', mediator: null }, true), 'pimpinan');
  assert.equal(sso.tierFor({ role: 'member', mediator: null }, false), 'ahli');
});

test('/sso/semak answers name and tier once for a beliaselangor.com ticket', async () => {
  process.env.SSO_SECRET = 'rahsia-ujian';
  const db = openDb(':memory:');
  const id = auth.createMember(db, { name: 'Siti', email: 'siti@contoh.com', password: 'password1' });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const semak = (ticket) => fetch(`${base}/sso/semak`, { method: 'POST', body: new URLSearchParams({ ticket }) });
  try {
    const cookie = `mbs_sid=${auth.createSession(db, id)}`;
    const back = encodeURIComponent('https://beliaselangor.com/hab-digitalisasi-mbs/?sso=1');
    let r = await fetch(`${base}/sso?return=${back}`, { redirect: 'manual', headers: { cookie } });
    assert.equal(r.status, 302);
    const ticket = new URL(r.headers.get('location')).searchParams.get('ticket');

    r = await semak(ticket);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, name: 'Siti', tier: 'ahli', aud: 'https://beliaselangor.com' });
    assert.equal((await semak(ticket)).status, 400, 'one use only');
    assert.equal((await semak(`${ticket.split('.')[0]}.AAAA`)).status, 400, 'forged');

    // a ticket made for another portal is refused
    const other = sso.issueTicket({ id, name: 'Siti', email: 'siti@contoh.com', role: 'member' }, 'rahsia-ujian', 'https://laporan.beliaselangor.com');
    assert.equal((await semak(other)).status, 400);
    const expired = sso.issueTicket({ id, name: 'Siti', email: 'siti@contoh.com', role: 'member' }, 'rahsia-ujian', 'https://beliaselangor.com', Date.now() - 600e3);
    assert.equal((await semak(expired)).status, 400);
  } finally {
    server.close();
    delete process.env.SSO_SECRET;
  }
});
