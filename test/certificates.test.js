const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const UPNG = require('@pdf-lib/upng').default;
const jpeg = require('jpeg-js');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const members = require('../src/members');
const certs = require('../src/certificates');
const { createApp } = require('../src/app');

const PNG = fs.readFileSync(path.join(__dirname, '..', 'public', 'favicon.png')); // any valid PNG will do
const AFTER = Date.parse('2027-04-20T10:00:00+08:00');

function setup() {
  const db = openDb(':memory:');
  const mk = (name, email, role) => auth.createMember(db, { name, email, password: 'katalaluan1', role });
  const admin = mk('Urus Setia', 'u@contoh.com', 'admin');
  const aisyah = mk('Nur Aisyah binti Rahman', 'a@contoh.com');
  const amir = mk('Amir Hakimi', 'h@contoh.com');
  const program = (over = {}) => svc.createProgram(db, { title: 'Kem Kepimpinan Belia', starts_at: '2027-04-17T09:00:00+08:00', ends_at: '2027-04-18T17:00:00+08:00',
    points_level: 'negeri', certificate: 1, ...over }, admin);
  return { db, admin, aisyah, amir, program };
}
const signer = (db, name = "Dato' Presiden", from = '2027-01-01') => certs.addSigner(db, { name, effective_from: from, image: PNG });

test('issued once, only to members who attended, only after the program ends', async () => {
  const { db, admin, aisyah, amir, program } = setup();
  const pid = program();
  svc.addAttendees(db, pid, [aisyah], admin);
  db.prepare('INSERT INTO registrations (program_id, member_id) VALUES (?,?)').run(pid, amir); // registered, did not come
  assert.equal(certs.issueDue(db, { now: AFTER }), 0, 'waits for a signature');
  await signer(db);
  assert.equal(certs.issueDue(db, { now: Date.parse('2027-04-18T16:00:00+08:00') }), 0, 'program still running');
  assert.equal(certs.issueDue(db, { now: AFTER }), 1);
  assert.equal(certs.issueDue(db, { now: AFTER }), 0);
  const [c] = certs.forMember(db, aisyah);
  assert.match(c.serial, /^MBS-2027-[2-9A-HJ-NP-Z]{8}$/);
  assert.equal(certs.forMember(db, amir).length, 0);
  svc.addAttendees(db, pid, [amir], admin); // added late: still gets one
  assert.equal(certs.issueDue(db, { memberId: amir, now: AFTER }), 1);
  assert.equal(certs.getBySerial(db, c.serial.toLowerCase().replace(/-/g, ' ')).id, c.id);
});

test('no e-sijil for 2026 programs, programs with it switched off, or cancelled programs', async () => {
  const { db, admin, aisyah, program } = setup();
  await signer(db, 'P', '2026-01-01');
  const old = program({ starts_at: '2026-12-31T09:00:00+08:00', ends_at: '2026-12-31T17:00:00+08:00' });
  const off = program({ certificate: undefined });
  const cancelled = program({ status: 'cancelled' });
  for (const id of [old, off, cancelled]) svc.addAttendees(db, id, [aisyah], admin);
  assert.equal(svc.getProgram(db, old).certificate, 0);
  assert.equal(certs.issueDue(db, { now: AFTER }), 0);
  // The first minutes of 1 January in Malaysia are still 31 December in UTC.
  const first = program({ starts_at: '2027-01-01T00:00:00+08:00', ends_at: '2027-01-01T02:00:00+08:00' });
  svc.addAttendees(db, first, [aisyah], admin);
  assert.equal(certs.issueDue(db, { now: AFTER }), 1);
  assert.match(certs.forMember(db, aisyah)[0].serial, /^MBS-2027-/);
});

test('a new Presiden applies from the set date and never changes issued e-sijil', async () => {
  const { db, admin, aisyah, program } = setup();
  const first = await signer(db, 'Presiden Lama');
  const a = program();
  svc.addAttendees(db, a, [aisyah], admin);
  certs.issueDue(db, { now: AFTER });
  const second = await signer(db, 'Presiden Baharu', '2027-04-18');
  assert.equal(certs.signerFor(db, '2027-04-17T23:00:00+08:00').name, 'Presiden Lama');
  assert.equal(certs.signerFor(db, '2027-04-18T00:30:00+08:00').name, 'Presiden Baharu');
  assert.equal(certs.forMember(db, aisyah)[0].signer_id, first);
  assert.throws(() => certs.removeSigner(db, first), /sudah digunakan/);
  certs.removeSigner(db, second);
  assert.equal(certs.listSigners(db).length, 1);
});

test('blank space and dust around a signature are ignored', () => {
  const w = 600, h = 400, ink = { x: 200, y: 150, w: 120, h: 40 };
  const draw = (paper, alpha) => {
    const px = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const pen = (x >= ink.x && x < ink.x + ink.w && y >= ink.y && y < ink.y + ink.h) || (x < 2 && y < 2); // the strokes, and a speck in the corner
      px.set(pen ? [20, 30, 90, 255] : [paper, paper, paper, alpha], (y * w + x) * 4);
    }
    return px;
  };
  const near = (box) => { for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(box[k] - ink[k]) <= 8, `${k}: ${box[k]}`); };
  const png = (px) => Buffer.from(UPNG.encode([px.buffer.slice(px.byteOffset, px.byteOffset + px.length)], w, h, 0));
  near(certs.inkBox(png(draw(0, 0)), 'image/png')); // see-through background
  near(certs.inkBox(png(draw(255, 255)), 'image/png'));
  near(certs.inkBox(jpeg.encode({ data: draw(205, 255), width: w, height: h }, 90).data, 'image/jpeg')); // photo of grey paper
  assert.equal(certs.inkBox(Buffer.from('rosak'), 'image/jpeg'), null);
});

test('bad signature uploads are refused', async () => {
  const { db } = setup();
  const add = (o) => certs.addSigner(db, { name: 'P', effective_from: '2027-01-01', image: PNG, ...o });
  await assert.rejects(add({ image: Buffer.from('<svg/>') }), /PNG atau JPG/);
  await assert.rejects(add({ image: PNG.subarray(0, 60) }), /PNG atau JPG/); // cut-off file must not hang the server
  await assert.rejects(add({ image: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0]) }), /tidak dapat dibaca/);
  await assert.rejects(add({ image: undefined }), /muat naik/);
  await assert.rejects(add({ name: ' ' }), /nama penuh/);
  await assert.rejects(add({ effective_from: '2027-02-30' }), /Tarikh/);
  assert.equal(certs.listSigners(db).length, 0);
});

test('the name is frozen at issue; staff can refresh, cancel and restore', async () => {
  const { db, admin, aisyah, program } = setup();
  await signer(db);
  const pid = program();
  svc.addAttendees(db, pid, [aisyah], admin);
  certs.issueDue(db, { now: AFTER });
  db.prepare("UPDATE members SET name = 'Orang Lain' WHERE id = ?").run(aisyah);
  const get = () => certs.forProgram(db, pid)[0];
  assert.equal(get().name, 'Nur Aisyah binti Rahman');
  certs.change(db, pid, get().id, 'nama');
  assert.equal(get().name, 'Orang Lain');
  certs.change(db, pid, get().id, 'batal');
  assert.equal(certs.forMember(db, aisyah).length, 0);
  certs.change(db, pid, get().id, 'pulih');
  assert.equal(certs.forMember(db, aisyah).length, 1);
  assert.throws(() => certs.change(db, pid + 1, get().id, 'batal'), /tidak dijumpai/);
  assert.throws(() => certs.change(db, pid, get().id, 'constructor'), /tidak dijumpai/);
  assert.equal(members.exportData(db, aisyah).e_sijil.length, 1);
  members.deleteAccount(db, aisyah);
  assert.equal(certs.forProgram(db, pid).length, 0);
});

test('PDF renders long names, long titles and dates across months', async () => {
  const { db } = setup();
  const id = await signer(db);
  const pdf = await certs.renderPdf({ name: 'Muhammad '.repeat(14), title: 'Program Pembangunan '.repeat(20), date: 'x', serial: 'MBS-2027-AAAAAAAA', url: 'https://contoh.my/x', signer: certs.getSigner(db, id) });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(certs.dateText('2027-04-17T09:00:00+08:00', '2027-04-17T17:00:00+08:00'), '17 April 2027');
  assert.equal(certs.dateText('2027-04-17T09:00:00+08:00', '2027-04-18T17:00:00+08:00'), '17 hingga 18 April 2027');
  assert.equal(certs.dateText('2027-04-30T09:00:00+08:00', '2027-05-02T17:00:00+08:00'), '30 April hingga 2 Mei 2027');
});

test('web: download is private, checking is public, signatures are Admin only', async () => {
  mock.timers.enable({ apis: ['Date'], now: AFTER });
  const { db, admin, aisyah, amir, program } = setup();
  const pid = program();
  svc.addAttendees(db, pid, [aisyah], admin);
  const server = createApp(db, { baseUrl: 'https://ahli.contoh.my' }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const as = (id) => ({ cookie: `mbs_sid=${auth.createSession(db, id)}` });
  const get = (p, headers = {}) => fetch(base + p, { headers, redirect: 'manual' });
  const post = (p, headers, body) => fetch(base + p, { method: 'POST', headers, body, redirect: 'manual' });
  try {
    assert.match(await (await get(`/admin/program/${pid}`, as(admin))).text(), /Menunggu tandatangan Presiden/);
    const fd = new FormData();
    fd.set('name', 'Presiden <b>X</b>'); fd.set('effective_from', '2027-01-01'); fd.set('image', new Blob([PNG]), 't.png');
    assert.equal((await post('/admin/tandatangan', as(aisyah), fd)).status, 403);
    assert.equal((await post('/admin/tandatangan', as(admin), fd)).headers.get('location'), '/admin/tandatangan?m=signeradded');
    assert.match(await (await get('/admin/tandatangan', as(admin))).text(), /Presiden &lt;b&gt;X/);
    assert.equal((await get('/admin/tandatangan/1/gambar', as(aisyah))).status, 403);
    assert.equal((await get('/admin/tandatangan/1/contoh.pdf', as(admin))).headers.get('content-type'), 'application/pdf');

    const akaun = await (await get('/akaun', as(aisyah))).text();
    const url = akaun.match(/\/e-sijil\/(MBS-2027-\w{8})\.pdf/);
    assert.ok(url);
    const pdf = await get(url[0], as(aisyah));
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
    assert.equal((await get(url[0], as(amir))).status, 404);
    assert.equal((await get(url[0])).status, 302);
    assert.equal((await get(url[0], as(admin))).status, 200);
    assert.match(await (await get('/program/kem-kepimpinan-belia', as(aisyah))).text(), /Muat turun e-sijil/);

    const check = await get(`/semak-sijil/${url[1]}`);
    assert.equal(check.headers.get('x-robots-tag'), 'noindex');
    const html = await check.text();
    assert.match(html, /✓ Sah/);
    assert.match(html, /Nur Aisyah binti Rahman/);
    assert.doesNotMatch(html, /a@contoh\.com/);
    assert.equal((await get('/semak-sijil/MBS-2027-ZZZZZZZZ')).status, 404);
    assert.equal((await get(`/semak-sijil?no=${url[1].toLowerCase()}`)).headers.get('location'), `/semak-sijil/${url[1]}`);

    const cid = certs.forProgram(db, pid)[0].id;
    assert.equal((await post(`/admin/program/${pid}/e-sijil/${cid}/batal`, as(aisyah))).status, 403);
    await post(`/admin/program/${pid}/e-sijil/${cid}/batal`, as(admin));
    assert.match(await (await get(`/semak-sijil/${url[1]}`)).text(), /dibatalkan/);
    assert.equal((await get(url[0], as(aisyah))).status, 404);
  } finally { server.close(); mock.timers.reset(); }
});
