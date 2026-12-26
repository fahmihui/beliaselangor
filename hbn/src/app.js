const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tx } = require('./db');
const { BLANK } = require('./seed');
const auth = require('./auth');
const V = require('./views');
const A = require('./admin');
const { UserError } = require('./errors');

// Pages of the 2025 website, so shared links and search results still work.
const OLD = { '/aktiviti': '/2025#pengisian', '/semarak-hbn-daerah': '/2025#daerah', '/info-hbn': '/2025', '/tempat': '/2025', '/daftar': '/2025', '/hubungi': '/2025', '/mlsyc-2025': '/2025' };
const TYPES = [['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff], ['png', (b) => b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))], ['webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP']];

// Malaysia is UTC+8 all year.
const malaysiaNow = (ms) => { const s = new Date(ms + 8 * 3600e3).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };

function createApp(db, { clock = Date.now, env = process.env, uploadDir = env.UPLOAD_DIR || path.join(__dirname, '..', 'data', 'uploads') } = {}) {
  const app = express(), site = (env.BASE_URL || 'https://beliaselangor.org').replace(/\/$/, ''), prod = env.NODE_ENV === 'production';
  fs.mkdirSync(uploadDir, { recursive: true });
  const row = (r) => r && { ...r, data: JSON.parse(r.data) };
  const editions = () => db.prepare('SELECT * FROM editions ORDER BY year DESC').all().map(row);
  const edition = (y) => row(db.prepare('SELECT * FROM editions WHERE year = ?').get(Number(y)));
  const save = (y, data) => db.prepare('UPDATE editions SET data = ?, edited = 1 WHERE year = ?').run(JSON.stringify(data), y);
  const announcements = (y) => db.prepare('SELECT * FROM announcements WHERE year = ? ORDER BY id DESC').all(y);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({ 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; script-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'" });
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
  app.use('/gambar', express.static(uploadDir, { maxAge: '30d', immutable: true, index: false }));

  // ---- Public pages, BM at / and English at /en
  const show = (lang, req, res, o) => res.set('Cache-Control', 'public, max-age=30').send(V.layout({ lang, site, year: db.prepare("SELECT year FROM editions WHERE status = 'active'").get().year, ...o }));
  for (const lang of ['ms', 'en']) {
    const r = express.Router(), en = lang === 'en';
    const split = () => { const all = editions(); return { active: all.find((e) => e.status === 'active'), archived: all.filter((e) => e.status === 'archived') }; };
    r.get('/', (req, res) => { const s = split(); show(lang, req, res, { path: '/', body: V.home({ ...s, announcements: announcements(s.active.year), now: malaysiaNow(clock()), lang }) }); });
    r.get('/atur-cara', (req, res) => show(lang, req, res, { path: '/atur-cara', title: en ? 'Programme' : 'Atur cara', body: V.programmePage({ ...split(), now: malaysiaNow(clock()), lang }) }));
    r.get('/arkib', (req, res) => show(lang, req, res, { path: '/arkib', title: en ? 'Archive' : 'Arkib', body: V.archivePage({ ...split(), lang }) }));
    r.get('/:year', (req, res, next) => {
      const e = /^\d{4}$/.test(req.params.year) && edition(req.params.year);
      if (!e) return next();
      // The coming edition has no page of its own until the event has started.
      if (e.status === 'active' && V.stageOf(e.data, malaysiaNow(clock())) === 'before') return res.redirect(302, en ? '/en' : '/');
      show(lang, req, res, { path: `/${e.year}`, title: `HBN Selangor ${e.year}`, desc: V.pick(e.data.intro, lang), image: (e.data.photos[0] || e.data.posters[0])?.src, body: V.editionPage({ edition: e, lang }) });
    });
    app.use(en ? '/en' : '/', r);
  }
  for (const [from, to] of Object.entries(OLD)) app.get(from, (req, res) => res.redirect(301, to));
  app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /urus\nSitemap: ${site}/sitemap.xml\n`));
  app.get('/sitemap.xml', (req, res) => {
    const paths = ['/', '/atur-cara', '/arkib', ...editions().filter((e) => e.status === 'archived').map((e) => `/${e.year}`)];
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.flatMap((p) => [p, p === '/' ? '/en' : `/en${p}`]).map((p) => `<url><loc>${V.esc(site + p)}</loc></url>`).join('')}</urlset>`);
  });

  // ---- Organiser screen
  const u = express.Router();
  u.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET') { // same-origin forms only
      const origin = req.get('origin'), fetchSite = req.get('sec-fetch-site');
      let host = ''; try { host = new URL(origin).host; } catch { /* no or opaque origin */ }
      if (host !== req.get('host') && fetchSite !== 'same-origin') return res.status(403).send('Permintaan ditolak.');
    }
    req.admin = auth.adminOf(db, req);
    next();
  });
  u.use(express.urlencoded({ extended: false, limit: '50kb' }));
  u.post('/masuk', (req, res) => {
    try { res.set('Set-Cookie', auth.cookie(auth.login(db, req.body?.email, req.body?.password), prod)).redirect(303, '/urus'); } catch (e) {
      if (!(e instanceof UserError)) throw e;
      res.status(401).send(A.loginPage({ error: true, text: e.message }));
    }
  });
  u.use((req, res, next) => { if (req.admin) return next(); if (req.method === 'GET') return res.send(A.loginPage()); res.redirect(303, '/urus'); });
  u.post('/keluar', (req, res) => { auth.logout(db, req); res.set('Set-Cookie', auth.cookie('', prod)).redirect(303, '/'); });

  const SAID = { simpan: 'Disimpan.', siar: 'Pengumuman disiarkan.', turun: 'Pengumuman diturunkan.', tutup: 'Edisi ditutup dan kini di arkib.', gambar: 'Gambar dikemas kini.' };
  const msg = (req) => (Object.hasOwn(SAID, req.query.ok || '') ? { text: SAID[req.query.ok] } : null);
  const dash = (req, res, m = msg(req)) => { const all = editions(); res.send(A.dashboard({ editions: all, announcements: announcements(all.find((e) => e.status === 'active').year), admin: req.admin, msg: m })); };
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const act = (fn, back) => (req, res) => {
    try { res.redirect(303, fn(req)); } catch (e) {
      if (!(e instanceof UserError)) throw e;
      res.status(400); back(req, res, { error: true, text: e.message });
    }
  };
  u.get('/', (req, res) => dash(req, res));
  u.post('/pengumuman', act((req) => {
    const ms = str(req.body.ms, 160), y = db.prepare("SELECT year FROM editions WHERE status = 'active'").get().year;
    if (!ms) throw new UserError('Sila isi mesej BM.');
    db.prepare('INSERT INTO announcements (year, ms, en) VALUES (?,?,?)').run(y, ms, str(req.body.en, 160));
    return '/urus?ok=siar';
  }, dash));
  u.post('/pengumuman/:id/padam', (req, res) => { db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(req.params.id) || 0); res.redirect(303, '/urus?ok=turun'); });
  u.post('/tutup', act((req) => {
    const a = row(db.prepare("SELECT * FROM editions WHERE status = 'active'").get());
    if (str(req.body.confirm, 10) !== String(a.year)) throw new UserError(`Edisi tidak ditutup. Taip ${a.year} untuk mengesahkan.`);
    if (!a.data.start) throw new UserError('Edisi tidak ditutup. Tetapkan tarikh acara dahulu.');
    if (V.stageOf(a.data, malaysiaNow(clock())) !== 'after') throw new UserError('Edisi tidak ditutup. Acara belum tamat.');
    tx(db, () => {
      delete a.data.register;
      db.prepare("UPDATE editions SET status = 'archived', data = ?, edited = 1, closed_at = ? WHERE year = ?").run(JSON.stringify(a.data), new Date(clock()).toISOString(), a.year);
      db.prepare('DELETE FROM announcements WHERE year = ?').run(a.year);
      db.prepare("INSERT INTO editions (year, status, data, edited) VALUES (?, 'active', ?, 1)").run(a.year + 1, JSON.stringify(BLANK));
    });
    return '/urus?ok=tutup';
  }, dash));

  u.param('year', (req, res, next, y) => { req.edition = /^\d{4}$/.test(y) ? edition(y) : null; next(req.edition ? undefined : 'route'); });
  const edit = (req, res, m = msg(req)) => res.send(A.editPage({ edition: req.edition, admin: req.admin, msg: m }));
  u.get('/:year', (req, res) => edit(req, res));
  u.post('/:year/butiran', act((req) => {
    const { edition: e, body: b } = req, d = e.data, iso = (v) => { const s = str(v, 10); if (s && (!/^\d{4}-\d\d-\d\d$/.test(s) || new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) !== s)) throw new UserError('Tarikh tidak sah.'); return s; };
    const start = iso(b.start), end = iso(b.end) || start;
    if (end && !start) throw new UserError('Sila isi tarikh mula.');
    if (end < start) throw new UserError('Tarikh tamat mesti selepas tarikh mula.');
    if (start && Number(start.slice(0, 4)) !== e.year) throw new UserError(`Tarikh mesti dalam tahun ${e.year}.`);
    if (V.dayCount({ start, end }) > 14) throw new UserError('Acara tidak boleh melebihi 14 hari.');
    const register = str(b.register, 500);
    if (register && !/^https:\/\//i.test(register)) throw new UserError('Pautan pendaftaran mesti bermula dengan https://');
    Object.assign(d, { start, end, venue: str(b.venue, 140), theme: str(b.theme, 100), intro: [str(b.intro_ms, 600), str(b.intro_en, 600)] });
    if (e.status === 'active') d.register = register;
    save(e.year, d);
    return `/urus/${e.year}?ok=simpan`;
  }, edit));
  u.post('/:year/atur-cara', act((req) => {
    const { edition: e, body: b } = req, list = e.data.programme, i = b.i === '' || b.i === undefined ? -1 : Number(b.i);
    if (i !== -1 && !list[i]) throw new UserError('Acara itu tidak ditemui. Muat semula halaman.');
    if (b.del) { if (i >= 0) list.splice(i, 1); } else {
      const day = Number(b.day), ms = str(b.ms, 140);
      if (!Number.isInteger(day) || day < 1 || day > Math.max(V.dayCount(e.data), 2)) throw new UserError('Hari tidak sah.');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '')) throw new UserError('Masa tidak sah.');
      if (!ms) throw new UserError('Sila isi nama acara.');
      const item = [day, b.time, [ms, str(b.en, 140)], str(b.place, 100)];
      if (i >= 0) list[i] = item; else list.push(item);
      list.sort((x, y) => x[0] - y[0] || x[1].localeCompare(y[1]));
    }
    save(e.year, e.data);
    return `/urus/${e.year}?ok=simpan`;
  }, edit));

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 20, fields: 5 } }).array('photos', 20);
  u.post('/:year/gambar', (req, res, next) => upload(req, res, (err) => {
    if (err instanceof multer.MulterError) { res.status(400); return edit(req, res, { error: true, text: err.code === 'LIMIT_FILE_SIZE' ? 'Setiap gambar mesti bawah 8 MB.' : 'Pilih paling banyak 20 gambar sekali.' }); }
    next(err);
  }), act((req) => {
    const files = (req.files || []).map((f) => ({ f, ext: TYPES.find(([, ok]) => ok(f.buffer))?.[0] })), credit = str(req.body.credit, 80);
    if (!files.length || files.some((x) => !x.ext)) throw new UserError('Pilih gambar JPG, PNG atau WebP.');
    if (!credit) throw new UserError('Sila isi kredit gambar.');
    // Read again: another organiser may have saved while the photos were uploading.
    const e = edition(req.edition.year);
    for (const { f, ext } of files) {
      const name = `${e.year}-${crypto.randomBytes(9).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(uploadDir, name), f.buffer);
      e.data.photos.push({ src: `/gambar/${name}`, credit });
    }
    save(e.year, e.data);
    return `/urus/${e.year}?ok=gambar`;
  }, edit));
  u.post('/:year/gambar/ubah', act((req) => {
    const { edition: e, body: b } = req, list = e.data.photos, i = list.findIndex((p) => p.src === b.src);
    if (i < 0) throw new UserError('Gambar itu tidak ditemui.');
    const [p] = list.splice(i, 1);
    if (b.act === 'cover') list.unshift(p);
    save(e.year, e.data);
    if (b.act !== 'cover' && /^\/gambar\/[\w-]+\.\w+$/.test(p.src)) fs.rmSync(path.join(uploadDir, path.basename(p.src)), { force: true });
    return `/urus/${e.year}?ok=gambar`;
  }, edit));
  app.use('/urus', u);

  app.use((req, res) => {
    const en = /^\/en(\/|$)/.test(req.path), lang = en ? 'en' : 'ms';
    res.status(404); show(lang, req, res, { path: '/', title: en ? 'Page not found' : 'Halaman tidak ditemui', body: V.message(en ? 'Page not found' : 'Halaman tidak ditemui', en ? 'Try the home page or the archive.' : 'Cuba laman utama atau arkib.') });
  });
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const code = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (code === 500) console.error('[hbn]', err);
    res.status(code).type('text').send('Maaf, ada masalah. Sila cuba lagi.');
  });
  return app;
}

module.exports = { createApp, malaysiaNow };
