const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const sso = require('./sso');
const { SECTIONS, labelMeta } = require('./sections');
const { syncAll, pdfPath, pagesDir, cacheDir, ingest, addManual, docDir } = require('./sync');
const multer = require('multer');
const dashboard = require('./dashboard');
const wrapped = require('./wrapped');
const { createGallery } = require('./gallery');
const { esc, fmtDay, fmtTime, todayMyt, layout } = require('./views');

const SESSION_DAYS = 14;
const COOKIE = 'lp_sid';

const FLASH = {
  out: ['ok', 'Anda telah log keluar.'],
  synced: ['ok', 'Segerak dengan Google Drive selesai.'],
  syncing: ['ok', 'Segerak sedang berjalan. Muat semula halaman ini sebentar lagi.'],
  saved: ['ok', 'Disimpan.'],
  imported: ['ok', 'Data program diimport.'],
  uploaded: ['ok', 'Dokumen diterima. Flipbook sedang disediakan; muat semula halaman ini dalam seminit.'],
  deleted: ['ok', 'Dokumen dipadam.'],
  badlink: ['err', 'Pautan Google Drive tidak sah.'],
  photos: ['ok', 'Foto diterima. Foto sedang diproses di latar belakang; muat semula halaman ini sebentar lagi.'],
  nophoto: ['err', 'Tiada pautan fail atau foto yang sah.'],
  photodel: ['ok', 'Foto dipadam.'],
  nofile: ['err', 'Sila pilih fail PDF.'],
  badlogin: ['err', 'Log masuk tidak berjaya. Sila cuba lagi.'],
};

const GALLERY_CSS = `<style>
.gal{columns:4 240px;column-gap:12px}
.gph{display:block;width:100%;padding:0;margin:0 0 12px;border:0;border-radius:12px;overflow:hidden;background:var(--brick);cursor:zoom-in;break-inside:avoid;min-height:44px}
.gph img{display:block;width:100%;height:auto}
.gph:focus-visible{outline:3px solid var(--amber);outline-offset:2px}
.gcard{display:flex;gap:14px;align-items:center;background:var(--brick);border-radius:16px;padding:12px;text-decoration:none;color:var(--white)}
.gcard img{width:120px;height:90px;object-fit:cover;border-radius:10px}
#lb{position:fixed;inset:0;z-index:50;background:rgba(30,6,6,.96);display:flex;align-items:center;justify-content:center}
#lb[hidden]{display:none}
#lb-img{max-width:calc(100vw - 32px);max-height:calc(100vh - 120px);object-fit:contain;border-radius:6px;touch-action:pan-y pinch-zoom}
.lb-bar{position:absolute;top:0;left:0;right:0;display:flex;gap:12px;align-items:center;padding:10px 14px;flex-wrap:wrap}
#lb-n{font-weight:800;color:var(--amber)}#lb-cap{margin-right:auto;font-size:14px}
.lb-nav{position:absolute;top:50%;transform:translateY(-50%);width:56px;height:72px;font-size:40px;line-height:1;border-radius:12px;background:rgba(88,21,20,.85);color:var(--white);border:2px solid var(--brick)}
#lb-prev{left:8px}#lb-next{right:8px}
.gprev{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.hero.withphoto{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:24px;align-items:center}
.herophoto{position:relative;z-index:1;margin:0}.herophoto img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;border:1px solid var(--line)}
.herophoto figcaption{font-size:14px;margin-top:6px;opacity:.85}
@media(max-width:820px){.hero.withphoto{grid-template-columns:1fr}.herophoto{order:-1}}
.gadm .picks{display:flex;gap:6px;flex-wrap:wrap}.gadm .on{background:var(--amber);color:var(--maroon)}
.gprev a{display:block;border-radius:12px;overflow:hidden;background:var(--brick);min-height:44px}
.gprev img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover}
.gprev a:focus-visible{outline:3px solid var(--amber);outline-offset:2px}
.gadm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.gadm{background:var(--brick);border-radius:12px;padding:8px;display:grid;gap:6px;min-width:0;overflow-wrap:anywhere}
.gadm img,.gph-wait{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px}
.gph-wait{display:flex;align-items:center;justify-content:center;background:var(--maroon);font-size:14px;text-align:center;padding:6px}
@media(max-width:560px){.gprev{grid-template-columns:repeat(2,1fr);gap:8px}.gal{columns:2 140px;column-gap:8px}.gph{margin-bottom:8px}.lb-nav{width:44px;height:60px;font-size:32px}}
</style>`;

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const safeNext = (n) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/dokumen');

// Seeds PAT ke-42 (current) and ke-41 on a fresh install.
function ensurePats(db, env = process.env) {
  // PAT ke-41 was held on 21 Dec 2025 (MBS, 2026-12-12).
  db.prepare("UPDATE pats SET date = '2025-12-21' WHERE number = 41 AND date IN ('', '2025-12-19')").run();
  if (db.prepare('SELECT 1 FROM pats LIMIT 1').get()) return;
  const ins = db.prepare('INSERT INTO pats (number, year, report_year, date, venue, folder_id, is_current) VALUES (?,?,?,?,?,?,?)');
  ins.run(42, 2026, 2025, '2026-12-19', 'Dewan Bunga Lili, Alam Budiman, Seksyen U10, Shah Alam',
    env.PAT42_FOLDER_ID ?? '1PwD39kSowipllT_ek8HkMN1U_mD3XBLM', 1);
  ins.run(41, 2025, 2024, '2025-12-21', '', env.PAT41_FOLDER_ID ?? '1m268wgzO7gPS-AWsMYRpShnI6AIFlAVo', 0);
}

// drive: from drive.js (null = not configured). syncMs: automatic sync interval (0 = off).
function createApp(db, {
  drive = null, env = process.env, syncMs = 0, cache = cacheDir(env), render, fetchImpl = globalThis.fetch, gallerySettings,
} = {}) {
  const baseUrl = (env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const ahliUrl = (env.AHLI_URL || 'https://ahli.beliaselangor.com').replace(/\/$/, '');
  const adminEmails = new Set(String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const syncOpts = { cache, ...(render ? { render } : {}) };
  ensurePats(db, env);

  // Documents added by hand are rendered one at a time in the background.
  let queue = Promise.resolve();
  const enqueue = (doc, file, cleanup = true) => {
    queue = queue.then(() => ingest(db, doc, file, { cache, ...(render ? { render } : {}), version: `manual:${Date.now()}` }))
      .catch((e) => console.error('[upload]', e))
      .finally(() => { if (cleanup) fs.rmSync(file, { force: true }); });
    return queue;
  };
  const MAX_ROWS = 30; // rows in the Dokumen form: 15 Kandungan slots + Dokumen lain
  const incoming = path.join(cache, 'masuk');
  fs.mkdirSync(incoming, { recursive: true });
  const upload = multer({
    dest: incoming,
    limits: { fileSize: 150 * 1024 * 1024, files: 20 },
    fileFilter: (req, file, cb) => cb(null, /\.pdf$/i.test(file.originalname) || file.mimetype === 'application/pdf'),
  });
  // Public Drive file (shared "Anyone with the link") -> local file. Returns its name.
  const fetchDriveLink = async (link, dest) => {
    const m = String(link).match(/(?:\/d\/|[?&]id=)([\w-]{20,})/);
    if (!m) throw new Error('badlink');
    const r = await fetchImpl(`https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t`, { redirect: 'follow' });
    if (!r.ok) throw new Error(`Google Drive ${r.status}. Pastikan fail dikongsi "Sesiapa yang ada pautan".`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('Pautan itu bukan fail PDF yang dikongsi secara pautan.');
    fs.writeFileSync(dest, buf);
    const cd = r.headers.get('content-disposition') || '';
    const name = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1] || (cd.match(/filename="([^"]+)"/i) || [])[1] || `${m[1]}.pdf`);
    return { id: m[1], name };
  };
  dashboard.seed(db);
  const gallery = createGallery(db, { cache, fetchImpl, ...(gallerySettings || {}) });
  gallery.resume();
  // One-time gallery seeds: seed/galeri-pat<N>.txt holds photo links (here: the public
  // PAT ke-41 highlights on MBS's Facebook page). Added once, on the live site only.
  if (env.NODE_ENV === 'production') {
    const seedDir = path.join(__dirname, '..', 'seed');
    for (const f of fs.readdirSync(seedDir).filter((n) => /^galeri-pat\d+\.txt$/.test(n))) {
      const num = Number(f.match(/\d+/)[0]);
      const key = `galeri-seed:${f}`;
      const pat = db.prepare('SELECT id FROM pats WHERE number = ?').get(num);
      if (!pat || db.prepare('SELECT 1 FROM settings WHERE key = ?').get(key)) continue;
      const r = gallery.addLinks(pat.id, fs.readFileSync(path.join(seedDir, f), 'utf8'));
      db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(key, JSON.stringify(r));
      console.log(`[galeri] ${f}: ${r.added} foto ditambah`);
    }
  }
  const photoUpload = multer({
    dest: incoming,
    limits: { fileSize: 30 * 1024 * 1024, files: 100 },
    fileFilter: (req, file, cb) => cb(null, /\.(jpe?g|png|webp)$/i.test(file.originalname) || /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
  });

  if (syncMs > 0 && drive) {
    const run = () => syncAll(db, drive, syncOpts).catch((e) => console.error('[sync]', e));
    setTimeout(run, 5e3).unref();
    setInterval(run, syncMs).unref();
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '7d' }));
  app.get('/vendor/page-flip.js', (req, res) => res.set('Cache-Control', 'public, max-age=604800')
    .sendFile(require.resolve('page-flip/dist/js/page-flip.browser.js')));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  // Forms post only from this site.
  app.use((req, res, next) => {
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== new URL(baseUrl).origin) return res.status(403).send('Forbidden');
    next();
  });

  const findSession = db.prepare('SELECT * FROM sessions WHERE id = ? AND expires_at > ?');
  app.use((req, res, next) => {
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    const s = sid ? findSession.get(sid, new Date().toISOString()) : null;
    req.user = s ? { id: s.member_id, name: s.name, email: s.email, role: s.role, sid } : null;
    if (req.user) {
      req.user.isAdmin = s.role === 'admin' || adminEmails.has(s.email.toLowerCase());
      try { req.user.progs = new Set(JSON.parse(s.progs || '[]')); } catch { req.user.progs = new Set(); }
    }
    next();
  });

  const page = (req, res, { title, body, active, status = 200, flash, extraHead, bodyClass }) => {
    const f = flash || (FLASH[req.query.m] && { type: FLASH[req.query.m][0], msg: FLASH[req.query.m][1] });
    res.status(status).type('html').send(layout({ title, user: req.user, body, flash: f, active, isAdmin: req.user?.isAdmin, extraHead, bodyClass }));
  };
  const requireLogin = (req, res, next) => (req.user ? next() : res.redirect(`/log-masuk?next=${encodeURIComponent(req.originalUrl)}`));
  const requireAdmin = (req, res, next) => (req.user?.isAdmin ? next()
    : page(req, res, { title: 'Tiada akses', body: '<h1>Tiada akses</h1><p>Halaman ini untuk Urusetia sahaja.</p>', status: 403 }));
  // A restricted document (Laporan Kewangan, minit, or any the Urusetia marks)
  // opens to members registered for that PAT's program on ahli (person's
  // decision 2026-12-14; replaced the Para Perwakilan list).
  const patSlug = db.prepare('SELECT program_slug FROM pats WHERE id = ?');
  const isRegistered = (user, patId) => {
    const slug = patSlug.get(patId)?.program_slug;
    return !!slug && !!user?.progs?.has(slug);
  };
  const canRead = (user, doc) => !!user && (!doc.restricted || user.isAdmin || isRegistered(user, doc.pat_id));
  const ahliProgramUrl = (pat) => `${ahliUrl}/program/${encodeURIComponent(pat.program_slug)}`;
  // Why a document is locked, and what the reader can do.
  const lockedHelp = (pat) => (pat.program_slug
    ? `Dokumen berkunci hanya untuk ahli yang mendaftar program PAT ini di ahli.beliaselangor.com. <a href="${esc(ahliProgramUrl(pat))}">Daftar di sini</a>. Sudah mendaftar? <a href="/log-masuk-semula?next=${encodeURIComponent(`/pat/${pat.number}`)}">Log masuk semula</a> untuk mengemas kini akses.`
    : 'Dokumen berkunci hanya untuk ahli yang mendaftar program PAT ini. Pendaftaran belum dibuka.');

  const currentPat = () => db.prepare('SELECT * FROM pats WHERE is_current = 1 ORDER BY number DESC').get()
    || db.prepare('SELECT * FROM pats ORDER BY number DESC').get();
  const pastPats = () => db.prepare('SELECT * FROM pats WHERE is_current = 0 ORDER BY number DESC').all();
  const patById = (id) => db.prepare('SELECT * FROM pats WHERE id = ?').get(Number(id));
  const docsOf = (patId) => db.prepare('SELECT * FROM documents WHERE pat_id = ? ORDER BY sort_key').all(patId);
  // Cache-buster: pages are cached a day, so a re-render must change the URL.
  const pv = (d) => (d.updated_at ? `?v=${encodeURIComponent(d.updated_at)}` : '');
  const firstPage = (docId) => `/d/${docId}/t/1.webp`;
  const galleryForms = (p) => `<form class="stack" method="post" action="/admin/galeri/${p.id}/pautan">
<label>Pautan foto: fail Google Drive, gambar Facebook atau beliaselangor.com (satu setiap baris)<textarea name="pautan" rows="4" placeholder="https://drive.google.com/file/d/.../view"></textarea>
<span class="small muted">Fail Drive mesti dikongsi "Sesiapa yang ada pautan boleh lihat". Pautan folder tidak boleh dibaca tanpa kunci Google. Pautan gambar Facebook (scontent…fbcdn.net) luput selepas beberapa hari.</span></label>
<div><button class="sm">Tambah foto dari pautan</button></div></form>
<form class="stack" method="post" action="/admin/galeri/${p.id}/muat-naik" enctype="multipart/form-data" style="margin-top:12px">
<label>Atau muat naik foto (JPG, PNG, WebP; hingga 100 fail, 30 MB setiap satu)<input type="file" name="foto" accept="image/jpeg,image/png,image/webp" multiple required></label>
<div><button class="sm ghost">Muat naik foto</button></div></form>`;

  // ---------- sign-in with the ahli. account ----------
  app.get('/log-masuk', (req, res) => {
    const next = safeNext(req.query.next);
    if (req.user) return res.redirect(next);
    const back = `${baseUrl}/sso/kembali?next=${encodeURIComponent(next)}`;
    res.redirect(`${ahliUrl}/sso?return=${encodeURIComponent(back)}`);
  });

  const markUsed = (jti, exp) => {
    db.prepare('DELETE FROM used_tickets WHERE expires_at < ?').run(Math.floor(Date.now() / 1000) - 60);
    try { db.prepare('INSERT INTO used_tickets (jti, expires_at) VALUES (?, ?)').run(jti, exp); return true; } catch { return false; }
  };

  app.get('/sso/kembali', (req, res) => {
    const p = sso.verify(req.query.ticket, env.SSO_SECRET, { audience: new URL(baseUrl).origin, markUsed });
    if (!p) return res.redirect('/?m=badlogin');
    const sid = crypto.randomBytes(32).toString('base64url');
    const progs = (Array.isArray(p.progs) ? p.progs : []).filter((x) => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)).slice(0, 50);
    db.prepare('INSERT INTO sessions (id, member_id, name, email, role, expires_at, progs) VALUES (?,?,?,?,?,?,?)')
      .run(sid, p.sub, String(p.name || '').slice(0, 120), String(p.email).toLowerCase(), p.role === 'admin' ? 'admin' : 'member',
        new Date(Date.now() + SESSION_DAYS * 864e5).toISOString(), JSON.stringify(progs));
    res.setHeader('Set-Cookie', `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${req.secure ? '; Secure' : ''}`);
    res.redirect(safeNext(req.query.next));
  });

  // Fresh sign-in, e.g. after registering for the PAT on ahli (new ticket = new program list).
  app.get('/log-masuk-semula', (req, res) => {
    if (req.user) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.user.sid);
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.redirect(`/log-masuk?next=${encodeURIComponent(safeNext(req.query.next))}`);
  });

  app.post('/log-keluar', (req, res) => {
    if (req.user) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.user.sid);
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.redirect('/?m=out');
  });

  // ---------- public pages ----------
  const patLabel = (p) => `PAT Kali ke-${p.number}`;
  const pastCards = (pats) => (pats.length ? `<div class="grid">${pats.map((p) => `<a class="patcard" href="/pat/${p.number}">
<span class="num">${patLabel(p)}</span><b>Penyata Tahunan ${p.report_year}</b><br><span class="muted">${p.date ? esc(fmtDay(p.date)) : `Tahun ${p.year}`}${gallery.counts()[p.id] ? ` · ${gallery.counts()[p.id]} foto` : ''}</span></a>`).join('')}</div>`
    : '<p class="muted">Belum ada laporan terdahulu.</p>');

  // Laman Utama photos: one headline photo and a few in the gallery preview.
  // Chosen by the Urusetia in Urus galeri (settings home:hero, home:preview).
  // Until then: PAT ke-41 photo 9 as headline and photos 4, 5, 7, 8 (person's choice 2026-12-14).
  const readyPhoto = db.prepare("SELECT ph.*, p.number pat_number FROM photos ph JOIN pats p ON p.id = ph.pat_id WHERE ph.id = ? AND ph.status = 'sedia'");
  const setting = (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value;
  const saveSetting = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  const byPosition = (number, positions) => {
    const pat = db.prepare('SELECT id FROM pats WHERE number = ?').get(number);
    const all = pat ? gallery.list(pat.id) : [];
    return positions.map((n) => all[n - 1]?.id).filter(Boolean);
  };
  const heroId = () => { const v = setting('home:hero'); return v != null ? Number(v) || null : byPosition(41, [9])[0] || null; };
  const previewIds = () => { const v = setting('home:preview'); try { return v != null ? JSON.parse(v) : byPosition(41, [4, 5, 7, 8]); } catch { return []; } };
  // Where a photo sits in its PAT gallery (for the #foto-N link).
  const positionOf = (ph) => gallery.list(ph.pat_id).findIndex((x) => x.id === ph.id) + 1;

  const heroPhoto = () => {
    const ph = heroId() && readyPhoto.get(heroId());
    return ph ? `<figure class="herophoto"><a href="/pat/${ph.pat_number}/galeri#foto-${positionOf(ph)}"><img src="/g/${ph.id}/b.webp" alt="Foto Perhimpunan Agung Tahunan Kali ke-${ph.pat_number}" fetchpriority="high"></a>
<figcaption>PAT Kali ke-${ph.pat_number}</figcaption></figure>` : '';
  };

  const galleryPreview = () => {
    const pick = previewIds().map((id) => readyPhoto.get(id)).filter(Boolean);
    if (!pick.length) return '';
    const n = pick[0].pat_number;
    const total = gallery.list(pick[0].pat_id).length;
    return `<section style="margin-top:22px"><h2>Galeri PAT Kali ke-${n}</h2>
<div class="gprev">${pick.map((ph, i) => `<a href="/pat/${ph.pat_number}/galeri#foto-${positionOf(ph)}"><img loading="lazy" src="/g/${ph.id}/t.webp" alt="Foto ${i + 1}, PAT Kali ke-${ph.pat_number}"></a>`).join('')}</div>
<p style="margin-top:14px"><a class="btn ghost" href="/pat/${n}/galeri">Lihat semua ${total} foto</a></p></section>`;
  };

  app.get('/', (req, res) => {
    const pat = currentPat();
    const docs = pat ? docsOf(pat.id).filter((d) => d.status === 'sedia') : [];
    const days = pat?.date ? Math.round((Date.parse(pat.date) - Date.parse(todayMyt())) / 864e5) : null;
    const quick = [6, 7, 8].map((s) => docs.find((d) => d.section === s)).filter(Boolean);
    const penyata = docs.find((d) => d.section === 0);
    const login = req.user ? '' : `<a class="btn" href="/log-masuk?next=/dokumen">Log masuk dengan Akaun Ahli MBS</a>
<a class="btn ghost" href="${esc(ahliUrl)}/daftar-akaun">Belum ada akaun? Daftar</a>`;
    const photo = heroPhoto();
    const body = `<section class="hero${photo ? ' withphoto' : ''}"><div>
<p class="eyebrow">Portal rasmi dokumen PAT</p>
<h1>Perhimpunan Agung Tahunan ${pat ? `Kali ke-${pat.number}` : ''}</h1>
<p class="lead">Majlis Belia Negeri Selangor</p>
${pat ? `<div class="facts">${pat.date ? `<span>📅 ${esc(fmtDay(pat.date))}</span>` : ''}${pat.venue ? `<span>📍 ${esc(pat.venue)}</span>` : ''}</div>` : ''}
${days != null && days > 0 ? `<div class="count"><b>${days}</b><span>hari lagi</span></div>` : days === 0 ? '<div class="count"><b>Hari ini</b></div>' : ''}
<div class="row">${req.user ? `<a class="btn" href="${penyata ? `/d/${penyata.id}` : '/dokumen'}">Baca Penyata Tahunan</a><a class="btn ghost" href="/dokumen">Semua dokumen</a>` : login}</div>
</div>${photo}</section>
${quick.length ? `<section style="margin-bottom:22px"><h2>Dokumen utama</h2><div class="grid">${quick.map((d) => docCard(d, req.user)).join('')}</div></section>` : ''}
<section style="margin-bottom:22px"><h2>Laporan PAT Terdahulu</h2>${pastCards(pastPats())}
<p style="margin-top:12px"><a href="/arkib">Lihat semua dalam Arkib</a></p></section>
<section class="panel"><h2 class="amber">Dashboard Program Tahunan</h2><p>Ringkasan program dan aktiviti MBS sepanjang tahun, mengikut bulan, kategori dan daerah.</p>
<div class="row"><a class="btn" href="/imbas">Imbas Semula (versi cerita)</a><a class="btn ghost" href="/dashboard">Buka Dashboard</a></div></section>
${galleryPreview()}`;
    page(req, res, { title: 'Laman Utama', body, active: 'utama', extraHead: GALLERY_CSS });
  });

  app.get('/dashboard', (req, res) => {
    page(req, res, { title: 'Dashboard', body: dashboard.render(db, Number(req.query.tahun) || 0, { admin: !!req.user?.isAdmin }), active: 'dashboard' });
  });

  // Imbas Semula: the dashboard as a story, with 9:16 PNG cards to share.
  // Hidden years (e.g. 2026 for now) stay admin-only here too.
  const imbasYear = (req, res) => {
    const y = Number(req.params.year);
    const ok = dashboard.years(db, { admin: !!req.user?.isAdmin }).includes(y);
    if (!ok) { res.status(404); page(req, res, { title: 'Tiada', status: 404, body: '<h1>Tiada data</h1><p><a href="/dashboard">Kembali ke Dashboard</a></p>' }); return null; }
    return y;
  };
  app.get('/imbas', (req, res) => {
    const y = dashboard.years(db, { admin: false })[0];
    res.redirect(y ? `/imbas/${y}` : '/dashboard');
  });
  app.get('/imbas/:year', (req, res) => {
    const y = imbasYear(req, res);
    if (y == null) return;
    res.set('Cache-Control', 'no-store').type('html').send(wrapped.page(db, y, { hidden: dashboard.isHidden(db, y) }));
  });
  app.get('/imbas/:year/:n.png', async (req, res, next) => {
    try {
      const y = imbasYear(req, res);
      if (y == null) return;
      const card = wrapped.cards(db, y).find((c) => c.n === Number(req.params.n));
      if (!card) { res.sendStatus(404); return; }
      const buf = await wrapped.png(card, y);
      res.set('Cache-Control', dashboard.isHidden(db, y) ? 'private, no-store' : 'public, max-age=600')
        .set('Content-Disposition', `inline; filename="MBS-Imbas-Semula-${y}-${String(card.n).padStart(2, '0')}.png"`)
        .type('png').send(buf);
    } catch (e) { next(e); }
  });

  app.get('/arkib', (req, res) => {
    const pats = db.prepare('SELECT * FROM pats ORDER BY number DESC').all();
    page(req, res, { title: 'Arkib', active: 'arkib', body: `<p class="eyebrow">Arkib</p><h1>Laporan PAT</h1>
<p class="muted">Dokumen setiap Perhimpunan Agung Tahunan. Log masuk dengan akaun ahli untuk membaca.</p>${pastCards(pats)}` });
  });

  // ---------- documents (signed in) ----------
  function docCard(d, user) {
    const locked = !canRead(user, d);
    const tags = [
      d.pages ? `${d.pages} m/s` : '',
      d.restricted ? 'Peserta PAT sahaja' : '',
      d.status === 'sedia' && !d.downloadable ? 'Baca sahaja' : '',
    ].filter(Boolean).map((t) => `<span class="tag">${t}</span>`).join(' ');
    const inner = `<span class="no">${d.section === 0 ? '★' : String(d.section).padStart(2, '0')}</span>
<span><h3>${esc(d.title)}</h3><span class="meta">${esc(SECTIONS[d.section])}${d.updated_at ? ` · dikemas kini ${esc(fmtTime(d.updated_at))}` : ''}</span><br>${tags}
${locked && user ? '<br><span class="meta">🔒 Untuk ahli yang mendaftar PAT ini</span>' : ''}</span>`;
    return locked && user ? `<div class="doc locked">${inner}</div>` : `<a class="doc" href="/d/${d.id}">${inner}</a>`;
  }

  function patPage(req, res, pat) {
    const docs = docsOf(pat.id);
    const ready = docs.filter((d) => d.status === 'sedia');
    const body = `<p class="eyebrow">${patLabel(pat)}${pat.date ? ` · ${esc(fmtDay(pat.date))}` : ''}</p>
<h1>Dokumen PAT ${pat.year}</h1><p class="muted">Penyata Tahunan ${pat.report_year}${pat.venue ? ` · ${esc(pat.venue)}` : ''}</p>
${(() => { const n = gallery.counts()[pat.id]; return n ? `<p><a class="btn sm" href="/pat/${pat.number}/galeri">Galeri foto (${n})</a></p>` : ''; })()}
${ready.length ? `<div class="grid">${ready.map((d) => docCard(d, req.user)).join('')}</div>`
    : '<div class="panel"><p>Dokumen belum dimuat naik. Sila semak semula nanti.</p></div>'}
${ready.some((d) => !canRead(req.user, d)) ? `<p class="muted small" style="margin-top:16px">${lockedHelp(pat)}</p>` : ''}`;
    page(req, res, { title: `Dokumen ${patLabel(pat)}`, body, active: pat.is_current ? 'dokumen' : 'arkib' });
  }

  app.get('/dokumen', requireLogin, (req, res) => {
    const pat = currentPat();
    if (!pat) return page(req, res, { title: 'Dokumen', body: '<h1>Dokumen</h1><p>Tiada PAT.</p>' });
    patPage(req, res, pat);
  });

  app.get('/pat/:number', requireLogin, (req, res) => {
    const pat = db.prepare('SELECT * FROM pats WHERE number = ?').get(Number(req.params.number));
    if (!pat) return page(req, res, { title: 'Tiada', body: '<h1>PAT tidak dijumpai</h1>', status: 404 });
    patPage(req, res, pat);
  });

  // Loads the document and checks the reader may open it.
  const loadDoc = (req, res, next) => {
    const d = db.prepare('SELECT d.*, p.number pat_number FROM documents d JOIN pats p ON p.id = d.pat_id WHERE d.id = ?').get(Number(req.params.id));
    if (!d || d.status !== 'sedia') return res.status(404).type('text').send('Dokumen tiada.');
    if (!canRead(req.user, d)) {
      return page(req, res, { title: 'Peserta PAT sahaja', status: 403,
        body: `<h1>Untuk peserta PAT sahaja</h1><p>${lockedHelp(patById(d.pat_id))}</p>` });
    }
    req.doc = d;
    next();
  };

  app.get('/d/:id/:kind/:file', requireLogin, loadDoc, (req, res) => {
    const m = String(req.params.file).match(/^(\d{1,4})\.webp$/);
    const n = m ? Number(m[1]) : 0;
    if (!['p', 't'].includes(req.params.kind) || n < 1 || n > req.doc.pages) return res.status(404).end();
    const f = path.join(pagesDir(cache, req.doc), `${req.params.kind}-${String(n).padStart(4, '0')}.webp`);
    res.set('Cache-Control', 'private, max-age=86400').sendFile(f, (e) => e && !res.headersSent && res.status(404).end());
  });

  app.get('/d/:id/pdf', requireLogin, loadDoc, (req, res) => {
    if (!req.doc.downloadable) return res.status(403).type('text').send('Dokumen ini tidak boleh dimuat turun.');
    const name = `${req.doc.title.replace(/[^\w\s.-]+/g, '').trim() || 'dokumen'}.pdf`;
    res.set('Cache-Control', 'private, max-age=3600');
    res.set('Content-Disposition', `${req.query.muat ? 'attachment' : 'inline'}; filename="${name}"`);
    res.type('application/pdf').sendFile(pdfPath(cache, req.doc));
  });

  const countView = db.prepare(`INSERT INTO doc_views (doc_id, day, views) VALUES (?, ?, 1)
    ON CONFLICT(doc_id, day) DO UPDATE SET views = views + 1`);

  app.get('/d/:id', requireLogin, loadDoc, (req, res) => {
    const d = req.doc;
    countView.run(d.id, todayMyt());
    let meta = { w: 1400, h: 1980 };
    try { meta = JSON.parse(fs.readFileSync(path.join(pagesDir(cache, d), 'meta.json'), 'utf8')); } catch { /* default A4 */ }
    const pagesHtml = Array.from({ length: d.pages }, (_, i) =>
      `<div class="page" data-n="${i + 1}"><img alt="Muka surat ${i + 1}" data-src="/d/${d.id}/p/${i + 1}.webp${pv(d)}" draggable="false"></div>`).join('');
    const body = `<div class="fb-top"><div><p class="eyebrow">PAT Kali ke-${d.pat_number} · ${esc(SECTIONS[d.section])}</p><h1 class="fb-title">${esc(d.title)}</h1></div>
<div class="row"><a class="btn sm ghost" href="/d/${d.id}/biasa">Paparan biasa</a>${d.downloadable ? `<a class="btn sm ghost" href="/d/${d.id}/pdf?muat=1">Muat turun PDF</a>` : '<span class="tag">Baca sahaja</span>'}</div></div>
<div id="fb-wrap"><div id="flipbook" data-pages="${d.pages}" data-w="${meta.w}" data-h="${meta.h}" data-restricted="${d.downloadable ? 0 : 1}">${pagesHtml}</div></div>
<div class="fb-bar" role="toolbar" aria-label="Kawalan flipbook">
<button class="sm" id="fb-prev" aria-label="Muka surat sebelum">‹ Sebelum</button>
<label class="fb-jump">m/s <input id="fb-page" type="number" min="1" max="${d.pages}" value="1" inputmode="numeric"> / ${d.pages}</label>
<button class="sm" id="fb-next" aria-label="Muka surat seterusnya">Seterusnya ›</button>
<button class="sm ghost" id="fb-zoom">Zum</button>
<button class="sm ghost" id="fb-thumbs-btn" aria-expanded="false">Gambar kecil</button>
</div>
<div id="fb-thumbs" hidden>${Array.from({ length: d.pages }, (_, i) => `<button class="thumb" data-n="${i + 1}" aria-label="Pergi ke muka surat ${i + 1}"><img loading="lazy" alt="" data-src="/d/${d.id}/t/${i + 1}.webp${pv(d)}"><span>${i + 1}</span></button>`).join('')}</div>
<div id="fb-zoombox" hidden role="dialog" aria-label="Zum muka surat"><div class="zb-bar"><span id="zb-label"></span>
<button class="sm" data-z="1">100%</button><button class="sm" data-z="2">200%</button><button class="sm" data-z="3">300%</button><button class="sm ghost" id="zb-close">Tutup</button></div>
<div class="zb-scroll"><img id="zb-img" alt=""></div></div>
<p class="muted small" style="margin-top:14px">Leret atau tekan butang untuk selak muka surat. Ketik dua kali pada muka surat untuk zum.</p>
<script src="/vendor/page-flip.js"></script><script src="/flipbook.js"></script>`;
    page(req, res, { title: d.title, body, active: 'dokumen', extraHead: '<link rel="stylesheet" href="/flipbook.css">', bodyClass: 'reader' });
  });

  app.get('/d/:id/biasa', requireLogin, loadDoc, (req, res) => {
    const d = req.doc;
    const imgs = Array.from({ length: d.pages }, (_, i) =>
      `<figure style="margin:0 0 16px"><img loading="lazy" src="/d/${d.id}/p/${i + 1}.webp${pv(d)}" alt="Muka surat ${i + 1}" style="width:100%;height:auto;background:#fff;border-radius:6px"><figcaption class="muted small">Muka surat ${i + 1}</figcaption></figure>`).join('');
    page(req, res, { title: d.title, active: 'dokumen', body: `<p class="eyebrow">Paparan biasa</p><h1>${esc(d.title)}</h1>
<div class="row" style="margin-bottom:16px"><a class="btn sm" href="/d/${d.id}">Kembali ke flipbook</a>
${d.downloadable ? `<a class="btn sm ghost" href="/d/${d.id}/pdf">Buka PDF (boleh cari teks)</a>` : ''}</div>
<div style="max-width:900px;margin:auto">${imgs}</div>` });
  });

  // ---------- photo gallery (public) ----------
  const fmtTaken = (iso) => {
    if (!iso) return '';
    const d = new Date(Date.parse(iso) + 8 * 3600e3);
    const h = d.getUTCHours(); const m = String(d.getUTCMinutes()).padStart(2, '0');
    return `${fmtDay(d.toISOString().slice(0, 10))}, ${h % 12 || 12}:${m} ${h < 12 ? 'PG' : 'PTG'}`;
  };

  app.get('/galeri', (req, res) => {
    const counts = gallery.counts();
    const pats = db.prepare('SELECT * FROM pats ORDER BY number DESC').all().filter((p) => counts[p.id]);
    const cards = pats.map((p) => {
      const first = gallery.list(p.id)[0];
      return `<a class="gcard" href="/pat/${p.number}/galeri"><img loading="lazy" src="/g/${first.id}/t.webp" alt="">
<span><b>${patLabel(p)}</b><br><span class="muted">${counts[p.id]} foto</span></span></a>`;
    }).join('');
    page(req, res, { title: 'Galeri', active: 'galeri', extraHead: GALLERY_CSS, body: `<p class="eyebrow">Galeri</p><h1>Galeri foto PAT</h1>
${cards ? `<div class="grid">${cards}</div>` : '<div class="panel"><p>Belum ada foto.</p></div>'}` });
  });

  app.get('/pat/:number/galeri', (req, res) => {
    const pat = db.prepare('SELECT * FROM pats WHERE number = ?').get(Number(req.params.number));
    if (!pat) return page(req, res, { title: 'Tiada', body: '<h1>PAT tidak dijumpai</h1>', status: 404 });
    const photos = gallery.list(pat.id);
    const items = photos.map((ph, i) => `<button class="gph" data-i="${i}" data-src="/g/${ph.id}/b.webp" data-w="${ph.w}" data-h="${ph.h}"
data-cap="${esc(fmtTaken(ph.taken))}"${ph.source.startsWith('drive:') ? ` data-asal="https://drive.google.com/file/d/${esc(ph.source.slice(6))}/view"` : ''}
aria-label="Buka foto ${i + 1}"><img loading="lazy" src="/g/${ph.id}/t.webp" alt="Foto ${i + 1}, ${esc(patLabel(pat))}" width="${Math.round((ph.w * 480) / Math.max(ph.w, ph.h, 1))}" height="${Math.round((ph.h * 480) / Math.max(ph.w, ph.h, 1))}"></button>`).join('');
    page(req, res, { title: `Galeri ${patLabel(pat)}`, active: 'galeri', extraHead: GALLERY_CSS, body: `<p class="eyebrow">Galeri · ${patLabel(pat)}${pat.date ? ` · ${esc(fmtDay(pat.date))}` : ''}</p>
<h1>Foto ${patLabel(pat)}</h1><p class="muted">${photos.length} foto. Ketik foto untuk paparan besar.</p>
<p><a class="btn sm ghost" href="/pat/${pat.number}">Dokumen ${patLabel(pat)}${req.user ? '' : ' (log masuk)'}</a></p>
${photos.length ? `<div class="gal">${items}</div>` : '<div class="panel"><p>Belum ada foto.</p></div>'}
<div id="lb" hidden role="dialog" aria-modal="true" aria-label="Paparan foto"><div class="lb-bar"><span id="lb-n"></span><span id="lb-cap" class="muted"></span>
<a id="lb-asal" class="btn sm ghost" target="_blank" rel="noopener">Muat turun asal</a><button class="sm ghost" id="lb-close">Tutup</button></div>
<button class="lb-nav" id="lb-prev" aria-label="Foto sebelum">‹</button><img id="lb-img" alt=""><button class="lb-nav" id="lb-next" aria-label="Foto seterusnya">›</button></div>
<script src="/galeri.js"></script>` });
  });

  app.get('/g/:id/:kind', (req, res) => {
    const kind = String(req.params.kind).replace(/\.webp$/, '');
    if (!['b', 't'].includes(kind)) return res.status(404).end();
    const ph = db.prepare("SELECT id FROM photos WHERE id = ? AND status = 'sedia'").get(Number(req.params.id));
    if (!ph) return res.status(404).end();
    res.set('Cache-Control', 'public, max-age=604800').type('image/webp')
      .sendFile(gallery.file(ph.id, kind), (e) => e && !res.headersSent && res.status(404).end());
  });

  // ---------- admin (Urusetia) ----------
  const statusLabel = { sedia: 'Sedia', baru: 'Sedang diproses', ralat: 'Ralat', tidak_disokong: 'Bukan PDF' };

  app.get('/admin', requireLogin, requireAdmin, (req, res) => {
    const pats = db.prepare('SELECT * FROM pats ORDER BY number DESC').all();
    const views = db.prepare('SELECT doc_id, SUM(views) v FROM doc_views GROUP BY doc_id').all();
    const vmap = Object.fromEntries(views.map((r) => [r.doc_id, r.v]));
    const driveInfo = drive ? `Disambung (${drive.mode === 'service-account' ? `service account ${esc(drive.account)}` : drive.mode === 'api-key' ? 'kunci API: folder mesti dikongsi "Sesiapa yang ada pautan"' : 'folder tempatan'})`
      : 'Tidak disambung: dokumen ditambah dengan <b>Muat naik</b> atau <b>pautan Google Drive</b> di bawah setiap PAT.';
    const patBlocks = pats.map((p) => {
      const docs = docsOf(p.id);
      return `<section class="panel"><h2>${patLabel(p)}${p.is_current ? ' <span class="tag">Semasa</span>' : ''}</h2>
<form class="stack" method="post" action="/admin/pat/${p.id}">
<div class="two"><label>Tahun PAT<input name="year" type="number" value="${p.year}" required></label><label>Tahun laporan (Penyata)<input name="report_year" type="number" value="${p.report_year}" required></label></div>
<div class="two"><label>Tarikh<input name="date" type="date" value="${esc(p.date)}"></label><label>Tempat<input name="venue" value="${esc(p.venue)}"></label></div>
<label>ID folder Google Drive<input name="folder_id" value="${esc(p.folder_id)}" placeholder="cth. 1PwD39kSowipllT_ek8HkMN1U_mD3XBLM"><span class="small muted">Bahagian selepas /folders/ dalam pautan folder.</span></label>
<label>Program pendaftaran PAT di ahli.beliaselangor.com<input name="program_slug" value="${p.program_slug ? esc(`${ahliUrl}/program/${p.program_slug}`) : ''}" placeholder="${esc(ahliUrl)}/program/..."><span class="small muted">Tampal pautan program PAT ini dari ahli. Ahli yang mendaftar program itu boleh membuka dokumen "Peserta PAT sahaja" (Laporan Kewangan, minit).</span></label>
${!p.program_slug && docs.some((d) => d.restricted) ? '<p class="small"><b>Perhatian:</b> program pendaftaran belum ditetapkan, jadi dokumen "Peserta PAT sahaja" hanya boleh dibuka oleh Urusetia.</p>' : ''}
<label class="check"><input type="checkbox" name="is_current" value="1"${p.is_current ? ' checked' : ''}> PAT semasa (dipaparkan di Laman Utama)</label>
<div><button class="sm">Simpan</button></div></form>
<h3 style="margin-top:18px">Dokumen</h3>
<p>${(() => { const filled = new Set(docs.map((d) => d.section).filter((k) => k <= 12)).size; return `${docs.length} dokumen · ${filled} daripada 13 bahagian Kandungan diisi`; })()}</p>
<p><a class="btn sm" href="/admin/pat/${p.id}/dokumen">Urus dokumen ikut Kandungan</a></p>
<h3 style="margin-top:18px">Galeri foto</h3>
<p>${(() => { const st = gallery.stats(p.id); return `${st.sedia || 0} foto sedia${st.baru ? ` · ${st.baru} sedang diproses` : ''}${st.ralat ? ` · ${st.ralat} ralat` : ''}`; })()}
· <a href="/admin/galeri/${p.id}">Urus galeri</a></p>
<p class="small muted" style="margin-top:12px">Segerak terakhir: ${p.synced_at ? esc(fmtTime(p.synced_at)) : 'belum'}${p.sync_error ? ` · <b>Ralat:</b> ${esc(p.sync_error)}` : ''}</p>
</section>`;
    }).join('');
    page(req, res, { title: 'Admin', active: 'admin', body: `<p class="eyebrow">Urusetia</p><h1>Admin Portal Laporan</h1>
<section class="panel"><h2>Google Drive</h2><p>${driveInfo}</p><p class="small">Nama fail menentukan seksyen: mulakan dengan nombor, cth. <b>06 Notis PAT.pdf</b>, <b>11 Laporan Kewangan.pdf</b>, <b>00 Penyata Tahunan Penuh.pdf</b>. Segerak automatik setiap 15 minit.</p>
${drive ? '<form method="post" action="/admin/segerak"><button>Segerak sekarang</button></form>' : ''}</section>
<section class="panel"><h2>Data dashboard</h2>${dashboard.years(db).map((y) => `<form method="post" action="/admin/dashboard/${y}/papar" class="row" style="align-items:center;margin-bottom:8px">
<a href="/dashboard?tahun=${y}"><b>${y}</b></a> <span class="tag${dashboard.isHidden(db, y) ? '' : ' ok'}">${dashboard.isHidden(db, y) ? 'Admin sahaja' : 'Awam'}</span>
<input type="hidden" name="hidden" value="${dashboard.isHidden(db, y) ? '0' : '1'}"><button class="sm ghost">${dashboard.isHidden(db, y) ? 'Paparkan kepada awam' : 'Sembunyikan (admin sahaja)'}</button></form>`).join('') || '<p>Tiada data.</p>'}
<a class="btn sm" href="/admin/program">Import data program</a></section>
${patBlocks}
<section class="panel"><h2>Tambah PAT</h2><form class="stack" method="post" action="/admin/pat">
<div class="two"><label>Kali ke-<input name="number" type="number" required></label><label>Tahun PAT<input name="year" type="number" required></label></div>
<div class="two"><label>Tahun laporan<input name="report_year" type="number" required></label><label>ID folder Google Drive<input name="folder_id"></label></div>
<div><button class="sm">Tambah</button></div></form></section>
` });
  });

  const intIn = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
  const folderIn = (v) => String(v || '').trim().replace(/^.*\/folders\//, '').replace(/[?#].*$/, '').replace(/[^\w-]/g, '').slice(0, 100);

  app.post('/admin/pat/:id', requireLogin, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const year = intIn(req.body.year, 2000, 2100);
    const ry = intIn(req.body.report_year, 2000, 2100);
    if (!year || !ry) return res.redirect('/admin');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.date || '') ? req.body.date : '';
    // Program link from ahli ("https://ahli.../program/<slug>") or the bare slug.
    const slug = String(req.body.program_slug || '').trim().replace(/^.*\/program\//, '').replace(/[?#/].*$/, '').replace(/[^\w-]/g, '').slice(0, 80);
    db.prepare('UPDATE pats SET year = ?, report_year = ?, date = ?, venue = ?, folder_id = ?, program_slug = ? WHERE id = ?')
      .run(year, ry, date, String(req.body.venue || '').slice(0, 200), folderIn(req.body.folder_id), slug, id);
    if (req.body.is_current) {
      db.prepare('UPDATE pats SET is_current = (id = ?)').run(id);
    } else db.prepare('UPDATE pats SET is_current = 0 WHERE id = ?').run(id);
    res.redirect('/admin?m=saved');
  });

  app.post('/admin/pat', requireLogin, requireAdmin, (req, res) => {
    const number = intIn(req.body.number, 1, 999);
    const year = intIn(req.body.year, 2000, 2100);
    const ry = intIn(req.body.report_year, 2000, 2100);
    if (number && year && ry && !db.prepare('SELECT 1 FROM pats WHERE number = ?').get(number)) {
      db.prepare('INSERT INTO pats (number, year, report_year, folder_id) VALUES (?,?,?,?)').run(number, year, ry, folderIn(req.body.folder_id));
    }
    res.redirect('/admin?m=saved');
  });

  app.post('/admin/dokumen/:id', requireLogin, requireAdmin, (req, res) => {
    const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(req.params.id));
    if (!d) return res.redirect('/admin');
    const section = req.body.section in SECTIONS ? Number(req.body.section) : d.section;
    const title = req.body.title === undefined ? d.title : labelMeta(section, req.body.title).title;
    db.prepare('UPDATE documents SET restricted = ?, downloadable = ?, section = ?, title = ?, sort_key = ?, overridden = 1 WHERE id = ?')
      .run(req.body.restricted ? 1 : 0, req.body.downloadable ? 1 : 0, section, title,
        `${String(section).padStart(2, '0')} ${title.toLowerCase()}`, d.id);
    res.redirect(`/admin/pat/${d.pat_id}/dokumen?m=saved`);
  });

  app.post('/admin/dokumen/:id/padam', requireLogin, requireAdmin, (req, res) => {
    const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(req.params.id));
    if (d) {
      db.prepare('DELETE FROM documents WHERE id = ?').run(d.id);
      fs.rmSync(docDir(cache, d), { recursive: true, force: true });
    }
    res.redirect(d ? `/admin/pat/${d.pat_id}/dokumen?m=deleted` : '/admin');
  });



  // ---------- Dokumen PAT, ikut Kandungan Penyata Tahunan ----------
  // Default label for each Kandungan item, worded like the Penyata.
  const tocLabel = (k, p) => ({
    0: `Penyata Tahunan ${p.report_year}`,
    5: 'Senarai Ahli Jawatankuasa',
    6: `Notis Perhimpunan Agung Tahunan Kali ke-${p.number}`,
    7: `Aturcara Majlis Perasmian Perhimpunan Agung Tahunan Kali ke-${p.number}`,
    8: `Aturan Urusan Mesyuarat Perhimpunan Agung Tahunan Kali ke-${p.number}`,
    9: `Peringatan Perhimpunan Agung Tahunan Kali ke-${p.number - 1}`,
    10: `Laporan Program & Aktiviti ${p.report_year}`,
    11: `Laporan Kewangan bagi Tahun Berakhir ${p.report_year}`,
    12: `Laporan Program & Aktiviti Badan Gabungan ${p.report_year}`,
    13: `Usul-Usul PAT Kali ke-${p.number}`,
    14: `Resolusi PAT Kali ke-${p.number}`,
  }[k] || SECTIONS[k]);
  const TOC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // row n = k + 1
  const EXTRA_FIRST = 16; // "Dokumen lain" rows start here
  const srcInputs = (n) => `<div class="two"><label>Fail PDF<input type="file" name="fail_${n}" accept="application/pdf,.pdf"></label>
<label>atau pautan Google Drive<input name="pautan_${n}" placeholder="https://drive.google.com/file/d/.../view"></label></div>`;
  const secOpts = (sel) => Object.entries(SECTIONS).map(([k, v]) => `<option value="${k}"${Number(k) === sel ? ' selected' : ''}>${String(k).padStart(2, '0')} ${esc(v)}</option>`).join('');
  const extraRow = (n) => `<div class="tocx"><div class="two"><label>Seksyen<select name="section_${n}">${secOpts(15)}</select></label>
<label>Label dokumen<input name="label_${n}" maxlength="150" placeholder="cth. Kertas Kerja Program 2026"></label></div>${srcInputs(n)}</div>`;

  app.get('/admin/pat/:id/dokumen', requireLogin, requireAdmin, (req, res) => {
    const p = patById(req.params.id);
    if (!p) return res.redirect('/admin');
    const docs = docsOf(p.id);
    const views = Object.fromEntries(db.prepare('SELECT doc_id, SUM(views) v FROM doc_views GROUP BY doc_id').all().map((r) => [r.doc_id, r.v]));
    const vmap = views;
    // The Kandungan list sits inside the upload form, so its Padam buttons
    // point (form=...) at separate delete forms placed after that form.
    const docLine = (d) => `<li><a href="/d/${d.id}">${esc(d.title)}</a> <span class="small muted">· ${statusLabel[d.status]}${d.pages ? ` · ${d.pages} m/s` : ''}${d.restricted ? ' · Peserta PAT sahaja' : ''}</span>
<button class="sm ghost padam" form="padam-${d.id}" aria-label="Padam ${esc(d.title)}">Padam</button></li>`;
    const delForm = (d) => `<form id="padam-${d.id}" class="padamform" method="post" action="/admin/dokumen/${d.id}/padam" data-title="${esc(d.title)}"></form>`;
    const items = TOC.map((k) => {
      const mine = docs.filter((d) => d.section === k), n = k + 1;
      return `<div class="toc${mine.length ? ' ada' : ''}"><div class="tocno">${String(k).padStart(2, '0')}</div><div class="tocbody">
<div class="tochead"><b>${esc(SECTIONS[k])}</b>${k === 0 ? ' <span class="small muted">(seluruh buku, pilihan)</span>' : k > 12 ? ' <span class="small muted">(jika ada)</span>' : ''}
<span class="tag ${mine.length ? 'ok' : ''}">${mine.length ? `${mine.length} dokumen` : 'Belum ada'}</span></div>
${mine.length ? `<ul class="toclist">${mine.map(docLine).join('')}</ul>` : ''}
<details${mine.length ? '' : ''}><summary>${mine.length ? '+ Tambah lagi' : '+ Muat naik'}</summary>
<input type="hidden" name="section_${n}" value="${k}">
<label>Label dokumen<input name="label_${n}" maxlength="150" value="${esc(tocLabel(k, p))}"></label>
${srcInputs(n)}</details></div></div>`;
    }).join('');
    const filled = new Set(docs.map((d) => d.section).filter((k) => k <= 12)).size;
    page(req, res, { title: `Dokumen ${patLabel(p)}`, active: 'admin', body: `<p class="eyebrow"><a href="/admin">Admin</a> · ${patLabel(p)}</p>
<h1>Dokumen ${patLabel(p)}</h1>
<p>Disusun ikut <b>Kandungan Penyata Tahunan</b>. ${filled} daripada 13 bahagian (00-12) sudah ada dokumen. Klik <b>+ Muat naik</b> pada bahagian yang berkenaan, semak label, pilih fail PDF <b>atau</b> tampal pautan Google Drive, kemudian klik <b>Simpan</b> di bawah. Boleh isi beberapa bahagian sekaligus.</p>
<form class="docadd" method="post" action="/admin/pat/${p.id}/tambah" enctype="multipart/form-data">
<section class="panel tocpanel"><h2>Kandungan</h2>${items}</section>
<section class="panel"><h2>Dokumen lain</h2><p class="small muted" style="margin-top:0">Dokumen yang tiada dalam Kandungan, contohnya kertas kerja atau slaid.</p>
<div class="docrows">${extraRow(EXTRA_FIRST)}</div><template class="docrow-tpl">${extraRow('__N__')}</template>
<button type="button" class="sm ghost addrow">+ Tambah baris</button></section>
<div class="savebar"><button>Simpan dokumen</button></div></form>
${docs.map(delForm).join('')}
${docs.length ? `<section class="panel"><h2>Urus label dan akses</h2><div style="overflow-x:auto"><table><thead><tr><th>Dokumen</th><th>Seksyen</th><th>Status</th><th>Dibaca</th><th>Tetapan</th></tr></thead><tbody>
${docs.map((d) => `<tr><td><b>${esc(d.title)}</b><br><span class="small muted">${esc(d.file_name)}</span>${d.error ? `<br><span class="small">${esc(d.error)}</span>` : ''}</td>
<td>${String(d.section).padStart(2, '0')} ${esc(SECTIONS[d.section])}<br><span class="small muted">${d.drive_id.startsWith('upload:') ? 'Muat naik' : d.drive_id.startsWith('link:') ? 'Pautan Drive' : 'Folder Drive'}</span></td><td>${statusLabel[d.status]}</td><td>${vmap[d.id] || 0}</td>
<td><form method="post" action="/admin/dokumen/${d.id}" class="stack" style="gap:4px">
<input name="title" value="${esc(d.title)}" maxlength="150" aria-label="Label dokumen">
<select name="section" aria-label="Seksyen">${secOpts(d.section)}</select>
<label class="check"><input type="checkbox" name="restricted" value="1"${d.restricted ? ' checked' : ''}> Peserta PAT sahaja</label>
<label class="check"><input type="checkbox" name="downloadable" value="1"${d.downloadable ? ' checked' : ''}> Boleh muat turun</label>
<button class="sm ghost">Simpan</button></form>
<button class="sm ghost" form="padam-${d.id}" style="margin-top:6px">Padam dokumen</button></td></tr>`).join('')}</tbody></table></div></section>` : ''}
<style>
.toc{display:flex;gap:14px;padding:14px 0;border-bottom:1px solid rgba(255,248,239,.18)}.toc:last-child{border-bottom:0}
.tocno{font-size:28px;font-weight:800;color:#FFA52E;min-width:44px;line-height:1}.toc:not(.ada) .tocno{opacity:.55}
.tocbody{flex:1;min-width:0}.tochead{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.tag.ok{background:#FFA52E;color:#581514}.toclist{margin:6px 0 0;padding-left:18px}.toclist a{color:#FFF8EF}
.toc details{margin-top:8px}.toc summary{cursor:pointer;color:#FFA52E;font-weight:700;min-height:44px;display:flex;align-items:center}
.toc details[open]{background:rgba(0,0,0,.15);border-radius:12px;padding:0 12px 12px}.toc details .two{margin-top:8px}
.tocx{border-top:1px solid rgba(255,248,239,.18);padding-top:10px;margin-bottom:10px}
.toclist li{margin:4px 0}.toclist .padam{margin-left:6px;min-height:32px;padding:4px 12px}
.savebar{position:sticky;bottom:0;padding:12px 0;background:linear-gradient(transparent,#581514 35%);z-index:5}
</style>
<script>
for (const f of document.querySelectorAll('form.padamform')) {
  f.addEventListener('submit', (e) => {
    if (!confirm('Padam dokumen "' + f.dataset.title + '"? Fail dan halaman flipbook akan dibuang dari portal. Tindakan ini tidak boleh dibatalkan.')) e.preventDefault();
  });
}
for (const form of document.querySelectorAll('form.docadd')) {
  const rows = form.querySelector('.docrows'), tpl = form.querySelector('.docrow-tpl');
  form.querySelector('.addrow').addEventListener('click', () => {
    const n = ${EXTRA_FIRST} + rows.children.length;
    if (n > ${MAX_ROWS}) return;
    rows.insertAdjacentHTML('beforeend', tpl.innerHTML.replaceAll('__N__', n));
  });
}
</script>` });
  });

  // One row per document: section + label + (PDF file or Drive link).
  // Every row is checked, and every link fetched, before anything is added.
  app.post('/admin/pat/:id/tambah', requireLogin, requireAdmin, upload.any(), async (req, res) => {
    const pat = patById(req.params.id);
    const files = req.files || [];
    const tmps = files.map((f) => f.path);
    const fail = (msg) => {
      for (const t of tmps) fs.rmSync(t, { force: true });
      page(req, res, { title: 'Admin', active: 'admin', status: 400, flash: { type: 'err', msg },
        body: `<p>Tiada dokumen disimpan. Sila kembali dan cuba lagi (fail perlu dipilih semula).</p><p><a class="btn" href="${pat ? `/admin/pat/${pat.id}/dokumen` : '/admin'}">Kembali</a></p>` });
    };
    if (!pat) return fail('PAT tidak dijumpai.');
    const rows = [];
    for (let n = 1; n <= MAX_ROWS; n++) {
      const file = files.find((f) => f.fieldname === `fail_${n}`);
      const link = String(req.body[`pautan_${n}`] || '').trim();
      const sec = String(req.body[`section_${n}`] ?? '');
      const label = String(req.body[`label_${n}`] || '').trim();
      if (!file && !link) continue; // nothing to add in this row
      const name = `${sec in SECTIONS ? `${String(sec).padStart(2, '0')} ${SECTIONS[sec]}` : `Baris ${n}`}`;
      if (!(sec in SECTIONS)) return fail(`${name}: sila pilih seksyen.`);
      if (file && link) return fail(`${name}: pilih fail PDF atau pautan, bukan kedua-duanya.`);
      rows.push({ n, file, link, section: Number(sec), title: label || tocLabel(Number(sec), pat), name });
    }
    if (!rows.length) return fail('Tiada fail dipilih. Pilih fail PDF atau tampal pautan pada sekurang-kurangnya satu bahagian.');
    for (const r of rows) {
      if (r.file) {
        if (!/\.pdf$/i.test(r.file.originalname) && r.file.mimetype !== 'application/pdf') return fail(`${r.name}: fail mesti PDF.`);
        r.tmp = r.file.path;
        r.name = Buffer.from(r.file.originalname, 'latin1').toString('utf8').replace(/[\\/]/g, '-').slice(0, 200);
        r.key = `upload:${crypto.randomBytes(8).toString('hex')}`;
      } else {
        r.tmp = path.join(incoming, `pautan-${crypto.randomBytes(6).toString('hex')}.pdf`);
        tmps.push(r.tmp);
        try {
          const { id, name } = await fetchDriveLink(r.link, r.tmp);
          Object.assign(r, { name, key: `link:${id}` });
        } catch (e) {
          return fail(`${r.name}: ${e.message === 'badlink' ? 'pautan Google Drive tidak sah.' : e.message}`);
        }
      }
    }
    for (const r of rows) {
      if (r.key.startsWith('link:')) {
        const old = db.prepare('SELECT * FROM documents WHERE pat_id = ? AND drive_id = ?').get(pat.id, r.key);
        if (old) { db.prepare('DELETE FROM documents WHERE id = ?').run(old.id); fs.rmSync(docDir(cache, old), { recursive: true, force: true }); }
      }
      enqueue(addManual(db, pat.id, { key: r.key, fileName: r.name, section: r.section, title: r.title }), r.tmp);
    }
    for (const f of files) if (!rows.some((r) => r.file === f)) fs.rmSync(f.path, { force: true });
    res.redirect(`/admin/pat/${pat.id}/dokumen?m=uploaded`);
  });

  app.post('/admin/pat/:id/muat-naik', requireLogin, requireAdmin, upload.array('fail', 20), (req, res) => {
    const pat = patById(req.params.id);
    const files = req.files || [];
    if (!pat || !files.length) { for (const f of files) fs.rmSync(f.path, { force: true }); return res.redirect('/admin?m=nofile'); }
    for (const f of files) {
      // Browsers send UTF-8 names that multer reads as latin1.
      const name = Buffer.from(f.originalname, 'latin1').toString('utf8').replace(/[\\/]/g, '-').slice(0, 200);
      enqueue(addManual(db, pat.id, { key: `upload:${crypto.randomBytes(8).toString('hex')}`, fileName: name }), f.path);
    }
    res.redirect('/admin?m=uploaded');
  });

  app.post('/admin/pat/:id/pautan', requireLogin, requireAdmin, async (req, res) => {
    const pat = patById(req.params.id);
    if (!pat) return res.redirect('/admin');
    const tmp = path.join(incoming, `pautan-${crypto.randomBytes(6).toString('hex')}.pdf`);
    try {
      const { id, name } = await fetchDriveLink(req.body.pautan, tmp);
      const old = db.prepare('SELECT * FROM documents WHERE pat_id = ? AND drive_id = ?').get(pat.id, `link:${id}`);
      if (old) { db.prepare('DELETE FROM documents WHERE id = ?').run(old.id); fs.rmSync(docDir(cache, old), { recursive: true, force: true }); }
      enqueue(addManual(db, pat.id, { key: `link:${id}`, fileName: name }), tmp);
      res.redirect('/admin?m=uploaded');
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      if (e.message === 'badlink') return res.redirect('/admin?m=badlink');
      page(req, res, { title: 'Admin', active: 'admin', status: 400, flash: { type: 'err', msg: e.message },
        body: '<p><a class="btn" href="/admin">Kembali ke Admin</a></p>' });
    }
  });

  app.post('/admin/dashboard/:year/papar', requireLogin, requireAdmin, (req, res) => {
    const y = Number(req.params.year);
    if (dashboard.years(db).includes(y)) dashboard.setHidden(db, y, req.body.hidden === '1');
    res.redirect('/admin?m=saved');
  });

  app.post('/admin/segerak', requireLogin, requireAdmin, async (req, res) => {
    const job = syncAll(db, drive, syncOpts);
    const done = await Promise.race([job.then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), 20e3))]);
    res.redirect(`/admin?m=${done ? 'synced' : 'syncing'}`);
  });


  const importPage = (req, res, flash, status = 200) => page(req, res, { title: 'Import data program', active: 'admin', flash, status, body: `<p class="eyebrow"><a href="/admin">Admin</a></p><h1>Import data program</h1>
<div class="panel"><p>Lajur: <b>Tarikh, Nama Program, Penganjur, Jenis Penganjur, Daerah, Biro, Kategori, Bilangan Peserta</b>. Tarikh dalam bentuk 18/05/2025. Import menggantikan semua program bagi tahun itu.</p>
<form class="stack" method="post" action="/admin/program">
<div class="two"><label>Tahun<input name="year" type="number" required value="${new Date().getFullYear() - 1}"></label>
<label>ID Google Sheet (pilihan)<input name="sheet_id" placeholder="dari pautan docs.google.com/spreadsheets/d/..."></label></div>
<label>Atau tampal CSV<textarea name="csv" rows="10"></textarea></label>
<div><button>Import</button></div></form></div>` });

  app.get('/admin/program', requireLogin, requireAdmin, (req, res) => importPage(req, res));
  app.post('/admin/program', requireLogin, requireAdmin, async (req, res) => {
    const year = intIn(req.body.year, 2000, 2100);
    try {
      if (!year) throw new Error('Tahun tidak sah.');
      let csv = String(req.body.csv || '');
      const sheet = String(req.body.sheet_id || '').trim().replace(/^.*\/d\//, '').replace(/\/.*$/, '').replace(/[^\w-]/g, '');
      if (sheet) {
        if (!drive?.sheetCsv) throw new Error('Google Drive belum disambung.');
        csv = await drive.sheetCsv(sheet);
      }
      const { programs, badRows } = dashboard.programsFromCsv(csv);
      if (!programs.length) throw new Error('Tiada baris program yang sah.');
      dashboard.importYear(db, { year, programs: programs.filter((p) => p.date.startsWith(String(year))) });
      if (badRows.length) return importPage(req, res, { type: 'err', msg: `Diimport, tetapi baris ${badRows.slice(0, 10).join(', ')} dilangkau (tarikh tidak sah).` });
      res.redirect('/admin?m=imported');
    } catch (e) {
      importPage(req, res, { type: 'err', msg: e.message }, 400);
    }
  });

  // ---------- admin: gallery ----------
  app.get('/admin/galeri/:id', requireLogin, requireAdmin, (req, res) => {
    const pat = db.prepare('SELECT * FROM pats WHERE id = ?').get(Number(req.params.id));
    if (!pat) return res.redirect('/admin');
    const all = gallery.list(pat.id, true);
    const st = gallery.stats(pat.id);
    const hero = heroId(), prev = previewIds();
    const cell = (ph) => `<div class="gadm">${ph.status === 'sedia' ? `<img loading="lazy" src="/g/${ph.id}/t.webp" alt="">`
      : `<div class="gph-wait">${ph.status === 'baru' ? 'Sedang diproses' : `Ralat: ${esc(ph.error)}`}</div>`}
<span class="small muted">${esc(ph.file_name || ph.source.replace(/^drive:/, 'Drive '))}</span>
${ph.status === 'sedia' ? `<div class="picks"><form method="post" action="/admin/foto/${ph.id}/hero"><button class="sm ghost${hero === ph.id ? ' on' : ''}" title="Foto utama di Laman Utama">${hero === ph.id ? '★ Foto utama' : 'Foto utama'}</button></form>
<form method="post" action="/admin/foto/${ph.id}/pratonton"><button class="sm ghost${prev.includes(ph.id) ? ' on' : ''}" title="Pratonton galeri di Laman Utama">${prev.includes(ph.id) ? `✓ Pratonton ${prev.indexOf(ph.id) + 1}` : 'Pratonton'}</button></form></div>` : ''}
<form method="post" action="/admin/foto/${ph.id}/padam"><button class="sm ghost">Padam</button></form></div>`;
    page(req, res, { title: 'Galeri', active: 'admin', extraHead: GALLERY_CSS, body: `<p class="eyebrow">Urusetia · ${patLabel(pat)}</p><h1>Urus galeri</h1>
<p>${st.sedia || 0} sedia · ${st.baru || 0} sedang diproses · ${st.ralat || 0} ralat. <a href="/pat/${pat.number}/galeri">Lihat galeri</a></p>
${st.ralat ? `<form method="post" action="/admin/galeri/${pat.id}/cuba-semula"><button class="sm">Cuba semula foto yang ralat</button></form>` : ''}
${galleryForms(pat)}
<p class="small muted" style="margin-top:18px"><b>Foto utama</b> dipaparkan besar di Laman Utama. <b>Pratonton</b> dipaparkan di bahagian bawah Laman Utama (disyorkan 4 foto, ikut susunan dipilih). Klik sekali lagi untuk buang.</p>
<div class="gadm-grid" style="margin-top:10px">${all.map(cell).join('')}</div>` });
  });

  app.post('/admin/foto/:id/hero', requireLogin, requireAdmin, (req, res) => {
    const ph = readyPhoto.get(Number(req.params.id));
    if (!ph) return res.redirect('/admin');
    saveSetting('home:hero', heroId() === ph.id ? '0' : String(ph.id));
    res.redirect(`/admin/galeri/${ph.pat_id}?m=saved`);
  });
  app.post('/admin/foto/:id/pratonton', requireLogin, requireAdmin, (req, res) => {
    const ph = readyPhoto.get(Number(req.params.id));
    if (!ph) return res.redirect('/admin');
    const ids = previewIds().filter((id) => readyPhoto.get(id));
    const next = ids.includes(ph.id) ? ids.filter((id) => id !== ph.id) : [...ids, ph.id].slice(-8);
    saveSetting('home:preview', JSON.stringify(next));
    res.redirect(`/admin/galeri/${ph.pat_id}?m=saved`);
  });

  app.post('/admin/galeri/:id/pautan', requireLogin, requireAdmin, (req, res) => {
    const pat = db.prepare('SELECT * FROM pats WHERE id = ?').get(Number(req.params.id));
    if (!pat) return res.redirect('/admin');
    const r = gallery.addLinks(pat.id, req.body.pautan || '');
    res.redirect(`/admin/galeri/${pat.id}?m=${r.added || r.skipped ? 'photos' : 'nophoto'}`);
  });

  app.post('/admin/galeri/:id/muat-naik', requireLogin, requireAdmin, photoUpload.array('foto', 100), (req, res) => {
    const pat = db.prepare('SELECT * FROM pats WHERE id = ?').get(Number(req.params.id));
    if (!pat) return res.redirect('/admin');
    const files = (req.files || []).map((f) => ({ path: f.path, originalname: Buffer.from(f.originalname, 'latin1').toString('utf8') }));
    const n = files.length ? gallery.addFiles(pat.id, files) : 0;
    res.redirect(`/admin/galeri/${pat.id}?m=${n || files.length ? 'photos' : 'nophoto'}`);
  });

  app.post('/admin/galeri/:id/cuba-semula', requireLogin, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const bad = db.prepare("SELECT source FROM photos WHERE pat_id = ? AND status = 'ralat' AND source LIKE 'drive:%'").all(id);
    gallery.addLinks(id, bad.map((b) => `https://drive.google.com/file/d/${b.source.slice(6)}/view`).join('\n'));
    res.redirect(`/admin/galeri/${id}?m=photos`);
  });

  app.post('/admin/foto/:id/padam', requireLogin, requireAdmin, (req, res) => {
    const ph = db.prepare('SELECT * FROM photos WHERE id = ?').get(Number(req.params.id));
    if (ph) gallery.remove(ph.id);
    res.redirect(ph ? `/admin/galeri/${ph.pat_id}?m=photodel` : '/admin');
  });

  app.use((req, res) => page(req, res, { title: 'Tiada', body: '<h1>Halaman tidak dijumpai</h1><p><a href="/">Kembali ke Laman Utama</a></p>', status: 404 }));
  app.use((e, req, res, _next) => {
    console.error(e);
    if (!res.headersSent) res.status(500).type('text').send('Ralat pelayan.');
  });
  app.whenIdle = () => queue;
  app.galleryIdle = () => gallery.whenIdle();
  return app;
}

module.exports = { createApp, ensurePats };
