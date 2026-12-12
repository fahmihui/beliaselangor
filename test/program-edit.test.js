const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const { createApp } = require('../src/app');

const form = (cookie, body) => ({ method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });

test('admin edits a program; slug and QR secret stay', async () => {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const id = svc.createProgram(db, { title: 'Bengkel Media', description: 'Lama', starts_at: '2026-12-20T01:00:00Z', ends_at: '2026-12-20T05:00:00Z', points: 10 });
  const before = svc.getProgram(db, id);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${auth.createSession(db, admin)}`;
  try {
    let r = await fetch(`${base}/admin/program/${id}/sunting`, { headers: { cookie } });
    const html = await r.text();
    assert.match(html, /Sunting program/);
    assert.match(html, /value="2026-12-20T09:00"/); // 01:00 UTC shown as 9:00 Malaysia time
    assert.match(html, />Lama</);
    r = await fetch(`${base}/admin/program/${id}/sunting`, form(cookie, { title: 'Bengkel Media Sosial', description: 'Penerangan baru', location: 'Shah Alam',
      starts_at: '2026-12-20T10:00', ends_at: '2026-12-20T09:00', points: '15', status: 'published' }));
    assert.equal(r.status, 400);
    assert.match(await r.text(), /Penerangan baru/); // form keeps what was typed
    r = await fetch(`${base}/admin/program/${id}/sunting`, form(cookie, { title: 'Bengkel Media Sosial', description: 'Penerangan baru', location: 'Shah Alam',
      starts_at: '2026-12-20T10:00', ends_at: '2026-12-20T13:00', points: '15', status: 'published', interests: 'sukan' }));
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), `/admin/program/${id}?m=updated`);
    const after = svc.getProgram(db, id);
    assert.equal(after.title, 'Bengkel Media Sosial');
    assert.equal(after.description, 'Penerangan baru');
    assert.equal(after.starts_at, '2026-12-20T02:00:00.000Z');
    assert.equal(after.points, 15);
    assert.equal(after.slug, before.slug);
    assert.equal(after.checkin_secret, before.checkin_secret);
  } finally { server.close(); }
});
