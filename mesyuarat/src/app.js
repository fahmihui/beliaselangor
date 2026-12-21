const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const sso = require('./sso');
const { ROLES, ASSIGNABLE, can } = require('./roles');
const v = require('./views');

const SESSION_DAYS = 14;
const COOKIE = 'ms_sid';

const FLASH = {
  out: ['ok', 'Anda telah log keluar.'],
  badlogin: ['err', 'Log masuk tidak berjaya. Sila cuba lagi.'],
  inactive: ['err', 'Akaun anda tidak aktif di eMesyuarat. Sila hubungi Urus Setia MBS.'],
  saved: ['ok', 'Disimpan.'],
  added: ['ok', 'Pengguna ditambah.'],
  bademail: ['err', 'E-mel tidak sah.'],
  exists: ['err', 'E-mel ini sudah ada dalam senarai.'],
  created: ['ok', 'Mesyuarat dicipta. Tambah dokumen dan jemput ahli.'],
  archived: ['ok', 'Mesyuarat diarkibkan.'],
  deleted: ['ok', 'Dipadam.'],
  dimuatnaik: ['ok', 'Minit telah dimuat naik dan disimpan sebagai minit yang disahkan.'],
  filebesar: ['err', 'Fail terlalu besar. Had saiz ialah 10 MB.'],
  drivelink: ['err', 'Pautan tidak sah. Gunakan pautan fail Google Drive atau Google Docs.'],
  drivefail: ['err', 'Fail tidak dapat diambil dari Google Drive. Pastikan fail dikongsi "Sesiapa yang ada pautan boleh lihat" dan ia fail PDF, Word atau Google Docs.'],
  filebad: ['err', 'Sila pilih fail PDF atau Word (.docx). Fail .doc lama perlu disimpan semula sebagai .docx atau PDF.'],
  docadded: ['ok', 'Pautan dokumen ditambah.'],
  baddoc: ['err', 'Pautan mesti pautan Google Drive atau Google Docs (https://drive.google.com/...).'],
  invited: ['ok', 'Jemputan disimpan.'],
  invitebad: ['err', 'Sebahagian baris diabaikan kerana e-mel tidak sah.'],
  locked: ['err', 'Minit tidak boleh diubah pada peringkat ini.'],
  hantar: ['ok', 'Minit dihantar kepada Presiden untuk pengesahan.'],
  sahkan: ['ok', 'Minit telah disahkan.'],
  kembali: ['ok', 'Minit dikembalikan kepada Urus Setia untuk pindaan.'],
  badaction: ['err', 'Tugasan diperlukan.'],
};

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const safeNext = (n) => (typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : '/');

function createApp(pool, env = process.env) {
  const baseUrl = (env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const ahliUrl = (env.AHLI_URL || 'https://ahli.beliaselangor.com').replace(/\/$/, '');
  const origin = new URL(baseUrl).origin;
  const secure = baseUrl.startsWith('https:');
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const q = async (sql, params) => (await pool.query(sql, params))[0];
  const audit = (userId, action, target = '', detail = null) =>
    q('INSERT INTO audit_log (user_id, action, target, detail) VALUES (?,?,?,?)',
      [userId, action, String(target).slice(0, 120), detail ? JSON.stringify(detail) : null]).catch((e) => console.error('[mesyuarat] audit', e));

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self' " + ahliUrl + "; frame-ancestors 'none'",
    });
    if (secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '7d' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));

  // Forms only from this site (cross-site POSTs are refused).
  app.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    const from = req.get('origin') || (req.get('referer') ? new URL(req.get('referer')).origin : '');
    if (from !== origin) return res.status(403).send('Permintaan ditolak.');
    next();
  });

  // Session -> req.user
  app.use(async (req, res, next) => {
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    if (sid && /^[\w-]{43}$/.test(sid)) {
      const rows = await q(`SELECT u.*, s.id AS sid FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP()`, [sid]);
      if (rows[0] && rows[0].active) req.user = rows[0];
    }
    next();
  });

  const setCookie = (res, value, maxAge) => res.setHeader('Set-Cookie',
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
  const flash = (req) => FLASH[req.query.m] || null;
  const render = (req, res, title, body, current, status = 200) =>
    res.status(status).send(v.page({ title, user: req.user, current, body, flash: flash(req) }));

  const signedIn = (req, res, next) => {
    if (req.user) return next();
    if (req.method === 'GET' && req.path !== '/') return res.redirect(`/?next=${encodeURIComponent(req.originalUrl)}`);
    res.status(200).send(v.loginPage({ ahliUrl, flash: flash(req), next: req.query.next ? safeNext(req.query.next) : '' }));
  };
  const allow = (perm) => (req, res, next) => (can(req.user, perm) ? next()
    : render(req, res, 'Tiada akses', v.errorPage('Tiada akses', 'Halaman ini untuk Admin eMesyuarat sahaja.'), '', 403));

  app.get('/sihat', async (req, res) => {
    try { await q('SELECT 1'); res.json({ ok: true, db: 'ok' }); } catch { res.status(503).json({ ok: false, db: 'error' }); }
  });

  // ---------- sign-in with the Portal Ahli account (ahli /sso) ----------
  app.get('/log-masuk', (req, res) => {
    const next = safeNext(req.query.next);
    if (req.user) return res.redirect(next);
    const back = `${baseUrl}/sso/kembali?next=${encodeURIComponent(next)}`;
    res.redirect(`${ahliUrl}/sso?return=${encodeURIComponent(back)}`);
  });

  app.get('/sso/kembali', async (req, res) => {
    const used = [];
    const p = sso.verify(req.query.ticket, env.SSO_SECRET, { audience: origin, markUsed: (jti, exp) => { used.push([jti, exp]); return true; } });
    if (!p) return res.redirect('/?m=badlogin');
    // One use per ticket: the primary key refuses a second insert.
    try {
      await q('DELETE FROM used_tickets WHERE expires_at < ?', [Math.floor(Date.now() / 1000) - 60]);
      await q('INSERT INTO used_tickets (jti, expires_at) VALUES (?, ?)', used[0]);
    } catch { return res.redirect('/?m=badlogin'); }

    const ahliId = Number(p.sub);
    const email = String(p.email).toLowerCase().slice(0, 190);
    const name = String(p.name || '').slice(0, 120);
    const isAdmin = p.role === 'admin' ? 1 : 0;
    // Match by Portal Ahli id first, then by e-mail (a role given before first sign-in).
    let [user] = await q('SELECT * FROM users WHERE ahli_id = ?', [ahliId]);
    if (!user) [user] = await q('SELECT * FROM users WHERE email = ? AND ahli_id IS NULL', [email]);
    if (user) {
      if (!user.active) return res.redirect('/?m=inactive');
      // E-mail changed on ahli and another row holds the new one: keep the id-matched row.
      const clash = (await q('SELECT id FROM users WHERE email = ? AND id <> ?', [email, user.id]))[0];
      await q('UPDATE users SET ahli_id = ?, name = ?, email = ?, ahli_admin = ?, last_login_at = UTC_TIMESTAMP() WHERE id = ?',
        [ahliId, name, clash ? user.email : email, isAdmin, user.id]);
    } else {
      const r = await q('INSERT INTO users (email, ahli_id, name, ahli_admin, last_login_at) VALUES (?,?,?,?,UTC_TIMESTAMP())', [email, ahliId, name, isAdmin]);
      user = { id: r.insertId };
    }
    const sid = crypto.randomBytes(32).toString('base64url');
    await q('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
    await q('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? DAY)', [sid, user.id, SESSION_DAYS]);
    audit(user.id, 'login', email);
    setCookie(res, sid, SESSION_DAYS * 86400);
    res.set('Cache-Control', 'no-store').redirect(safeNext(req.query.next));
  });

  app.post('/log-keluar', async (req, res) => {
    if (req.user) await q('DELETE FROM sessions WHERE id = ?', [req.user.sid]);
    setCookie(res, '', 0);
    res.redirect('/?m=out');
  });

  // ---------- meetings, attendance, minutes, actions (Phase 2) ----------
  require('./meetings').register(app, { q, render, signedIn, allow, audit, baseUrl, secure });

  // ---------- admin: users and roles ----------
  const listUsers = () => q(`SELECT * FROM users ORDER BY ahli_admin DESC,
    FIELD(role,'urusetia','pengesah','pemantau','ahli'), name = '', name, email`);
  app.get('/admin/pengguna', signedIn, allow('roles.manage'), async (req, res) =>
    render(req, res, 'Pengguna', v.usersPage(await listUsers(), req.user), '/admin/pengguna'));

  const cleanRole = (r) => (ASSIGNABLE.includes(r) ? r : 'ahli');
  const cleanJawatan = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);

  app.post('/admin/pengguna', signedIn, allow('roles.manage'), async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) return res.redirect('/admin/pengguna?m=bademail');
    if ((await q('SELECT 1 FROM users WHERE email = ?', [email]))[0]) return res.redirect('/admin/pengguna?m=exists');
    const role = cleanRole(req.body.role);
    await q('INSERT INTO users (email, role, jawatan) VALUES (?,?,?)', [email, role, cleanJawatan(req.body.jawatan)]);
    audit(req.user.id, 'user.add', email, { role });
    res.redirect('/admin/pengguna?m=added');
  });

  app.post('/admin/pengguna/:id', signedIn, allow('roles.manage'), async (req, res) => {
    const id = Number(req.params.id);
    const [u] = await q('SELECT * FROM users WHERE id = ?', [id]);
    if (!u) return render(req, res, 'Tiada', v.errorPage('Tiada pengguna', 'Pengguna ini tidak dijumpai.'), '', 404);
    const role = cleanRole(req.body.role);
    const jawatan = cleanJawatan(req.body.jawatan);
    await q('UPDATE users SET role = ?, jawatan = ? WHERE id = ?', [role, jawatan, id]);
    audit(req.user.id, 'user.role', u.email, { from: u.role, to: role, jawatan });
    res.redirect('/admin/pengguna?m=saved');
  });

  app.use((req, res) => (req.user
    ? render(req, res, 'Tiada', v.errorPage('Halaman tidak dijumpai', 'Pautan ini tidak wujud.'), '', 404)
    : res.status(404).send('Halaman tidak dijumpai.')));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error('[mesyuarat]', err);
    res.status(500).send('Ralat pelayan. Sila cuba sebentar lagi.');
  });
  return app;
}

module.exports = { createApp, COOKIE, ROLES };
