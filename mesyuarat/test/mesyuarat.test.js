// Unit tests always run. The HTTP tests need a MySQL/MariaDB test database:
// TEST_DB_NAME, TEST_DB_USER, TEST_DB_PASSWORD (tables are dropped first).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const sso = require('../src/sso');
const { can, effectiveRole } = require('../src/roles');

test('roles: Portal Ahli admin is always Admin; default is Ahli Mesyuarat', () => {
  assert.equal(effectiveRole({ ahli_admin: 1, role: 'ahli', active: 1 }), 'admin');
  assert.equal(effectiveRole({ ahli_admin: 0, role: 'bogus', active: 1 }), 'ahli');
  const ahli = { role: 'ahli', active: 1 }; const su = { role: 'urusetia', active: 1 }; const pres = { role: 'pengesah', active: 1 };
  assert.ok(!can(ahli, 'meeting.create') && can(ahli, 'meeting.view_invited'));
  assert.ok(can(su, 'meeting.create') && !can(su, 'minutes.approve') && !can(su, 'roles.manage'));
  assert.ok(can(pres, 'minutes.approve') && !can(pres, 'meeting.edit'));
  const pem = { role: 'pemantau', active: 1 };
  assert.ok(can(pem, 'actions.view_all') && can(pem, 'meeting.view_all') && !can(pem, 'minutes.approve') && !can(pem, 'actions.manage'));
  assert.ok(!can({ role: 'urusetia', active: 0 }, 'meeting.create'));
  assert.throws(() => can(su, 'nope'));
});

const dbEnv = process.env.TEST_DB_NAME;
test('HTTP: SSO sign-in, roles, admin page', { skip: !dbEnv && 'set TEST_DB_NAME to run' }, async () => {
  const { poolFromEnv, migrate } = require('../src/db');
  const { createApp } = require('../src/app');
  const pool = poolFromEnv({ DB_NAME: dbEnv, DB_USER: process.env.TEST_DB_USER, DB_PASSWORD: process.env.TEST_DB_PASSWORD });
  for (const t of ['minutes_files', 'actions', 'minutes_history', 'minutes', 'attendance', 'meeting_documents', 'meeting_invitees', 'meetings', 'sessions', 'used_tickets', 'audit_log', 'users', 'schema_migrations']) await pool.query(`DROP TABLE IF EXISTS ${t}`);
  await migrate(pool);
  await migrate(pool); // idempotent
  const SECRET = 'test-secret';
  const BASE = 'http://localhost:3999';
  const server = createApp(pool, { SSO_SECRET: SECRET, BASE_URL: BASE, AHLI_URL: 'https://ahli.example' }).listen(3999);
  const ticket = (sub, email, role = 'member', extra = {}) => sso.sign({ sub, email, name: `Nama ${sub}`, role, aud: BASE,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 120, jti: crypto.randomBytes(9).toString('base64url'), ...extra }, SECRET);
  const get = (p, cookie) => fetch(BASE + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const post = (p, body, cookie, from = BASE) => fetch(BASE + p, { method: 'POST', redirect: 'manual',
    headers: { cookie: cookie || '', origin: from, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const login = async (t) => { const r = await get(`/sso/kembali?ticket=${encodeURIComponent(t)}&next=/`); return (r.headers.get('set-cookie') || '').split(';')[0]; };
  try {
    // Signed out: login page; /log-masuk goes to ahli /sso with our return URL.
    assert.match(await (await get('/')).text(), /Log masuk di Portal Ahli MBS/);
    const lm = await get('/log-masuk?next=/minit');
    assert.equal(lm.status, 302);
    assert.ok(lm.headers.get('location').startsWith('https://ahli.example/sso?return=' + encodeURIComponent(`${BASE}/sso/kembali`)));

    // Bad tickets are refused: forged, wrong site, expired, reused.
    assert.equal(await login('x.y'), '');
    assert.equal(await login(ticket(1, 'a@x.my', 'member', { aud: 'https://evil.example' })), '');
    assert.equal(await login(ticket(1, 'a@x.my', 'member', { exp: 1 })), '');
    const t1 = ticket(1, 'a@x.my');
    const c1 = await login(t1);
    assert.match(c1, /^ms_sid=/);
    assert.equal(await login(t1), '');

    // Member: Ahli Mesyuarat, no admin page.
    assert.match(await (await get('/', c1)).text(), /Ahli Mesyuarat/);
    assert.equal((await get('/admin/pengguna', c1)).status, 403);

    // Portal Ahli admin: Admin; pre-assigns Urus Setia by e-mail before first sign-in.
    const ca = await login(ticket(2, 'admin@x.my', 'admin'));
    assert.equal((await get('/admin/pengguna', ca)).status, 200);
    assert.equal((await post('/admin/pengguna', { email: 'sua@x.my', role: 'urusetia', jawatan: 'Setiausaha Agung' }, ca, 'https://evil.example')).status, 403);
    assert.match((await post('/admin/pengguna', { email: 'SUA@x.my', role: 'urusetia', jawatan: 'Setiausaha Agung' }, ca)).headers.get('location'), /m=added/);
    assert.match((await post('/admin/pengguna', { email: 'sua@x.my', role: 'ahli' }, ca)).headers.get('location'), /m=exists/);
    const cs = await login(ticket(3, 'sua@x.my'));
    const home = await (await get('/', cs)).text();
    assert.match(home, /Setiausaha Agung/);
    assert.match(home, /Mesyuarat baru/);
    const [[row]] = await pool.query('SELECT ahli_id, name FROM users WHERE email = ?', ['sua@x.my']);
    assert.equal(row.ahli_id, 3);

    // Admin changes a role; role 'admin' cannot be given by form.
    const [[a]] = await pool.query('SELECT id FROM users WHERE email = ?', ['a@x.my']);
    await post(`/admin/pengguna/${a.id}`, { role: 'admin', jawatan: '' }, ca);
    assert.equal((await pool.query('SELECT role FROM users WHERE id = ?', [a.id]))[0][0].role, 'ahli');
    await post(`/admin/pengguna/${a.id}`, { role: 'pengesah', jawatan: 'Presiden' }, ca);
    assert.doesNotMatch(await (await get('/', c1)).text(), /Mesyuarat baru/);
    assert.equal((await get('/m/baru', c1)).status, 403);

    // Log out ends the session.
    await post('/log-keluar', {}, c1);
    assert.match(await (await get('/', c1)).text(), /Log masuk di Portal Ahli MBS/);
    assert.deepEqual(await (await get('/sihat')).json(), { ok: true, db: 'ok' });
  } finally {
    server.close();
    await pool.end();
  }
});
