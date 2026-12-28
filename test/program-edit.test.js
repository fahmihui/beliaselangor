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
    let r = await fetch(`${base}/admin/program/${id}/kemaskini`, { headers: { cookie } });
    const html = await r.text();
    assert.match(html, /Kemaskini program/);
    assert.match(html, /value="2026-12-20T09:00"/); // 01:00 UTC shown as 9:00 Malaysia time
    assert.match(html, />Lama</);
    r = await fetch(`${base}/admin/program/${id}/kemaskini`, form(cookie, { title: 'Bengkel Media Sosial', description: 'Penerangan baru', location: 'Shah Alam',
      starts_at: '2026-12-20T10:00', ends_at: '2026-12-20T09:00', points: '15', status: 'published' }));
    assert.equal(r.status, 400);
    assert.match(await r.text(), /Penerangan baru/); // form keeps what was typed
    r = await fetch(`${base}/admin/program/${id}/kemaskini`, form(cookie, { title: 'Bengkel Media Sosial', description: 'Penerangan baru', location: 'Shah Alam',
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

test('admin uploads, replaces and removes a program poster', async () => {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${auth.createSession(db, admin)}`;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 2)]);
  const fields = { title: 'Karnival Belia', description: 'Jom!', location: 'Klang', starts_at: '2026-12-27T09:00', ends_at: '2026-12-27T17:00', points: '10', status: 'published' };
  const post = (url, extra = {}, file) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ ...fields, ...extra })) fd.append(k, v);
    if (file) fd.append('poster', new Blob([file.buf], { type: file.type }), file.name);
    return fetch(base + url, { method: 'POST', body: fd, redirect: 'manual', headers: { cookie } });
  };
  try {
    let r = await post('/admin/program/baru', {}, { buf: Buffer.from('bukan gambar'), type: 'image/png', name: 'x.png' });
    assert.equal(r.status, 400);
    assert.match(await r.text(), /JPG, PNG atau WebP/);
    assert.equal(svc.listPrograms(db, { includeAll: true }).length, 0);

    r = await post('/admin/program/baru', {}, { buf: png, type: 'image/png', name: 'poster.png' });
    assert.equal(r.status, 302);
    const id = Number(r.headers.get('location').match(/program\/(\d+)/)[1]);
    r = await fetch(`${base}/program/${id}/poster`);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), png);
    const p = svc.getProgram(db, id);
    assert.match(await (await fetch(`${base}/program/${p.slug}`)).text(), /\/poster\?v=/);
    assert.match(await (await fetch(`${base}/program`)).text(), /class="poster"/);

    r = await post(`/admin/program/${id}/kemaskini`, {}, { buf: jpg, type: 'image/jpeg', name: 'baru.jpg' });
    assert.equal(r.status, 302);
    assert.equal((await fetch(`${base}/program/${id}/poster`)).headers.get('content-type'), 'image/jpeg');
    r = await post(`/admin/program/${id}/kemaskini`, { description: 'Tanpa poster baru' });
    assert.equal(r.status, 302);
    assert.equal((await fetch(`${base}/program/${id}/poster`)).status, 200); // no file = keep poster
    r = await post(`/admin/program/${id}/kemaskini`, { remove_poster: '1' });
    assert.equal((await fetch(`${base}/program/${id}/poster`)).status, 404);
  } finally { server.close(); }
});

test('admin sets Peringkat Kebangsaan or Antarabangsa; program stays open to every daerah', async () => {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const id = svc.createProgram(db, { title: 'MY-Integriti', starts_at: '2027-01-09T01:00:00Z', ends_at: '2027-01-10T04:00:00Z', points_level: 'kebangsaan', district: 'kebangsaan' });
  let p = svc.getProgram(db, id);
  assert.equal(p.scope, 'kebangsaan');
  assert.equal(p.district_id, null);
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${auth.createSession(db, admin)}`;
  try {
    let r = await fetch(`${base}/admin/program/baru`, { headers: { cookie } });
    let html = await r.text();
    assert.match(html, /<option value="antarabangsa">Antarabangsa<\/option><option value="kebangsaan">Kebangsaan<\/option><option value="" selected>Negeri \(semua daerah\)/);
    r = await fetch(`${base}/admin/program/${id}/kemaskini`, { headers: { cookie } });
    assert.match(await r.text(), /<option value="kebangsaan" selected>Kebangsaan/);
    r = await fetch(`${base}/program/${p.slug}`);
    assert.match(await r.text(), /Peringkat Kebangsaan/);
    r = await fetch(`${base}/admin/program/${id}/kemaskini`, form(cookie, { title: 'MY-Integriti', starts_at: '2027-01-09T09:00', ends_at: '2027-01-10T12:00',
      points_level: 'kebangsaan', district: 'antarabangsa', status: 'published' }));
    assert.equal(r.status, 302);
    assert.equal(svc.getProgram(db, id).scope, 'antarabangsa');
    r = await fetch(`${base}/admin/program/${id}/kemaskini`, form(cookie, { title: 'MY-Integriti', starts_at: '2027-01-09T09:00', ends_at: '2027-01-10T12:00',
      points_level: 'kebangsaan', district: '', status: 'published' }));
    p = svc.getProgram(db, id);
    assert.equal(p.scope, null);
    assert.equal(p.district_id, null);
  } finally { server.close(); }
});
