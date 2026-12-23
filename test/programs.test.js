const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const { currentToken, issueTicket, WINDOW_SECONDS } = require('../src/checkin');
const { createApp } = require('../src/app');

const H = 3600e3;

function setup(progOverrides = {}) {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Admin', email: 'admin@x.my', password: 'password1', role: 'admin' });
  const m1 = auth.createMember(db, { name: 'Ali', email: 'ali@x.my', password: 'password1' });
  const m2 = auth.createMember(db, { name: 'Siti', email: 'siti@x.my', password: 'password1' });
  const pid = svc.createProgram(db, {
    title: 'Bengkel', starts_at: new Date(Date.now() + 10 * 60e3).toISOString(),
    ends_at: new Date(Date.now() + 3 * H).toISOString(), capacity: 1, points: 20, ...progOverrides,
  });
  return { db, admin, m1, m2, pid, p: () => svc.getProgram(db, pid) };
}

test('registration respects capacity and allows re-registering after cancel', () => {
  const { db, m1, m2, pid } = setup();
  svc.register(db, pid, m1);
  assert.equal(svc.register(db, pid, m1), svc.getRegistration(db, pid, m1).id, 'idempotent');
  assert.throws(() => svc.register(db, pid, m2), /penuh/);
  svc.cancelRegistration(db, pid, m1);
  svc.register(db, pid, m2);
  assert.throws(() => svc.register(db, pid, m1), /penuh/);
});

test('QR check-in awards points exactly once', () => {
  const { db, m1, pid, p } = setup();
  svc.register(db, pid, m1);
  const r1 = svc.checkIn(db, pid, m1, { token: currentToken(p()) });
  assert.equal(r1.status, 'checked_in');
  const r2 = svc.checkIn(db, pid, m1, { token: currentToken(p()) });
  assert.equal(r2.status, 'already');
  assert.equal(svc.pointsBalance(db, m1), 20);
  assert.equal(svc.getRegistration(db, pid, m1).status, 'attended');
});

test('expired QR token is rejected, recent one accepted', () => {
  const { db, m1, pid, p } = setup();
  svc.register(db, pid, m1);
  const old = currentToken(p(), Date.now() - 5 * WINDOW_SECONDS * 1000);
  assert.throws(() => svc.checkIn(db, pid, m1, { token: old }), /tamat tempoh/);
  const recent = currentToken(p(), Date.now() - WINDOW_SECONDS * 1000);
  assert.equal(svc.checkIn(db, pid, m1, { token: recent }).status, 'checked_in');
});

test('ticket from sign-in redirect works for 15 minutes only', () => {
  const { db, m1, pid, p } = setup();
  svc.register(db, pid, m1);
  assert.throws(() => svc.checkIn(db, pid, m1, { ticket: issueTicket(p(), Date.now() - 16 * 60e3) }), /tamat tempoh/);
  assert.equal(svc.checkIn(db, pid, m1, { ticket: issueTicket(p(), Date.now() - 10 * 60e3) }).status, 'checked_in');
});

test('token for one program does not work on another', () => {
  const { db, m1, pid, p } = setup();
  const other = svc.createProgram(db, { title: 'Lain', starts_at: p().starts_at, ends_at: p().ends_at, points: 5 });
  svc.register(db, other, m1);
  assert.throws(() => svc.checkIn(db, other, m1, { token: currentToken(p()) }), /tamat tempoh/);
});

test('unregistered member blocked unless walk-in allowed', () => {
  const a = setup();
  assert.throws(() => a.db && svc.checkIn(a.db, a.pid, a.m1, { token: currentToken(a.p()) }), /tidak berdaftar/);
  const b = setup({ allow_walk_in: true, capacity: 1 });
  svc.register(b.db, b.pid, b.m2); // program now full
  const r = svc.checkIn(b.db, b.pid, b.m1, { token: currentToken(b.p()) });
  assert.equal(r.status, 'checked_in');
  assert.equal(svc.getRegistration(b.db, b.pid, b.m1).walk_in, 1);
});

test('check-in closed outside the event window', () => {
  const { db, m1, pid } = setup({
    starts_at: new Date(Date.now() + 5 * H).toISOString(), ends_at: new Date(Date.now() + 6 * H).toISOString(),
  });
  svc.register(db, pid, m1);
  assert.throws(() => svc.checkIn(db, pid, m1, { token: currentToken(svc.getProgram(db, pid)) }), /belum dibuka/);
});

test('manual check-in by admin also awards once', () => {
  const { db, admin, m1, pid, p } = setup();
  svc.register(db, pid, m1);
  svc.manualCheckIn(db, pid, m1, admin);
  svc.checkIn(db, pid, m1, { token: currentToken(p()) });
  assert.equal(svc.pointsBalance(db, m1), 20);
});

// ---------- HTTP flow ----------
test('HTTP: sign up via QR scan, get checked in, see points', async () => {
  const { db, pid, p } = setup({ allow_walk_in: true, capacity: null });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // 1. Scan while signed out -> offered sign-in with a ticket in the link
    let r = await fetch(`${base}/checkin/${pid}?t=${currentToken(p())}`);
    assert.equal(r.status, 200);
    const html = await r.text();
    const next = decodeURIComponent(html.match(/daftar-akaun\?next=([^"]+)"/)[1]);
    assert.match(next, /^\/checkin\/\d+\?ticket=/);

    // 2. Create account, follow redirect back to check-in
    r = await fetch(`${base}/daftar-akaun`, {
      method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ name: 'Baru', email: 'baru@x.my', password: 'password1', next,
        ic: '030405-10-1235', gender: 'L', district: 'klang', consent: '1' }),
    });
    assert.equal(r.status, 302);
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(base + r.headers.get('location'), { headers: { cookie } });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /\+20 mata/);

    // 3. Account page shows balance
    r = await fetch(`${base}/akaun`, { headers: { cookie } });
    assert.match(await r.text(), /class="big">20</);

    // 4. Non-admin can't reach admin
    r = await fetch(`${base}/admin`, { headers: { cookie } });
    assert.equal(r.status, 403);
  } finally { server.close(); }
});

test('HTTP: admin creates program, QR json and CSV work', async () => {
  const { db } = setup();
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ email: 'admin@x.my', password: 'password1', next: '/admin' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(`${base}/admin/program/baru`, { method: 'POST', redirect: 'manual', headers: { cookie },
      body: new URLSearchParams({ title: 'Forum Belia', starts_at: '2027-01-10T09:00', ends_at: '2027-01-10T13:00', points: '15', points_level: 'kebangsaan', capacity: '' }) });
    assert.equal(r.status, 302);
    const id = r.headers.get('location').match(/program\/(\d+)/)[1];
    const prog = svc.getProgram(db, id);
    assert.equal(prog.starts_at, '2027-01-10T01:00:00.000Z', 'entered as Malaysia time');
    assert.equal(prog.points, 20, '2027 program: points come from the Kategori Mata, not the typed number');
    r = await fetch(`${base}/admin/program/${id}/qr.json`, { headers: { cookie } });
    const j = await r.json();
    assert.match(j.qr, /^data:image\/png;base64,/);
    r = await fetch(`${base}/admin/program/${id}/peserta.csv`, { headers: { cookie } });
    assert.match(r.headers.get('content-type'), /text\/csv/);
  } finally { server.close(); }
});

test('HTTP: admin dashboard lists active programs first and finished ones under "Program Telah Berlangsung"', async () => {
  const { db } = setup({ title: 'Bengkel Aktif' });
  svc.createProgram(db, { title: 'Kem Lama', starts_at: new Date(Date.now() - 50 * H).toISOString(), ends_at: new Date(Date.now() - 48 * H).toISOString() });
  svc.createProgram(db, { title: 'Forum Semalam', starts_at: new Date(Date.now() - 26 * H).toISOString(), ends_at: new Date(Date.now() - 24 * H).toISOString() });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ email: 'admin@x.my', password: 'password1', next: '/admin' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    const html = await (await fetch(`${base}/admin`, { headers: { cookie } })).text();
    const [activePart, pastPart] = html.split('Program Telah Berlangsung');
    assert.ok(pastPart, 'finished section shown');
    assert.match(activePart, /Bengkel Aktif/);
    assert.doesNotMatch(activePart, /Kem Lama|Forum Semalam/);
    assert.ok(pastPart.indexOf('Forum Semalam') < pastPart.indexOf('Kem Lama'), 'latest finished first');
    assert.doesNotMatch(pastPart, /Bengkel Aktif/);
  } finally { server.close(); }
});
