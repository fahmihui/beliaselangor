const express = require('express');
const QRCode = require('qrcode');
const auth = require('./auth');
const svc = require('./programs');
const { currentToken, issueTicket, verifyToken, WINDOW_SECONDS } = require('./checkin');
const { esc, fmtDate, layout, programCard } = require('./views');

// Fixed flash messages, picked by code in the query string, so the URL can't
// be used to put arbitrary text on our page.
const FLASH = {
  registered: ['ok', 'Pendaftaran berjaya. Jumpa anda di program!'],
  cancelled: ['ok', 'Pendaftaran dibatalkan.'],
  welcome: ['ok', 'Akaun anda telah dicipta.'],
  created: ['ok', 'Program telah dicipta.'],
  marked: ['ok', 'Kehadiran direkodkan.'],
};

function safeNext(n) {
  return typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : '/program';
}

// Datetime-local inputs carry no zone. ASSUMPTION: organisers enter Malaysia time.
function myt(local) {
  return local ? `${local}${local.length === 16 ? ':00' : ''}+08:00` : '';
}

function createApp(db, { adminEmail = process.env.ADMIN_EMAIL, baseUrl = process.env.BASE_URL } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.static(require('node:path').join(__dirname, '..', 'public'), { maxAge: '7d' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(auth.sessionMiddleware(db));

  const render = (req, res, title, body, flash, status = 200) => {
    const f = flash || (FLASH[req.query.m] && { type: FLASH[req.query.m][0], msg: FLASH[req.query.m][1] });
    res.status(status).type('html').send(layout({ title, member: req.member, flash: f, body }));
  };
  const err = (msg) => ({ type: 'err', msg });
  const handle = (fn) => async (req, res, next) => {
    try { await fn(req, res, next); } catch (e) {
      if (e instanceof auth.UserError) return render(req, res, 'Ralat', '', err(e.message), 400);
      next(e);
    }
  };
  const requireMember = (req, res, next) =>
    req.member ? next() : res.redirect(`/log-masuk?next=${encodeURIComponent(req.originalUrl)}`);
  const requireAdmin = (req, res, next) =>
    req.member?.role === 'admin' ? next() : render(req, res, 'Tiada akses', '<p>Halaman ini untuk pentadbir sahaja.</p>', null, 403);
  const origin = (req) => baseUrl || `${req.protocol}://${req.get('host')}`;

  app.get('/', (req, res) => res.redirect('/program'));

  // ---------- Accounts (minimal; to be replaced/extended by member accounts work) ----------
  const accountForm = (action, next, signup, values = {}) => `<div class="split">
<div class="card soft intro"><img src="/logo-mbs.png" alt="Logo Majlis Belia Negeri Selangor" width="88" height="88" style="display:block;margin-bottom:14px"><p class="eyebrow">Platform rasmi belia Selangor</p><h1>Ekosistem Belia</h1>
<p class="lead">Daftar program, rekod kehadiran, kumpul mata.</p>
<div class="card"><h3 style="margin:0 0 4px">Program MBS</h3><p class="muted small" style="margin:0">Lihat dan daftar program belia di seluruh Selangor.</p></div>
<div class="card"><h3 style="margin:0 0 4px">Daftar masuk QR</h3><p class="muted small" style="margin:0">Imbas kod QR di lokasi program untuk merekod kehadiran.</p></div>
<div class="card" style="margin:0"><h3 style="margin:0 0 4px">Mata ganjaran</h3><p class="muted small" style="margin:0">Setiap kehadiran menambah mata untuk ditebus kelak.</p></div></div>
<div class="card"><h1 style="text-transform:none;font-size:28px">${signup ? 'Daftar Ahli Baru' : 'Log Masuk'}</h1>
<p class="muted" style="margin-top:0">${signup ? 'Cipta akaun untuk menyertai program MBS.' : 'Akses akaun ahli anda.'}</p>
<form class="stack" method="post" action="${action}"><input type="hidden" name="next" value="${esc(next)}">
${signup ? `<input name="name" required placeholder="Nama penuh" aria-label="Nama penuh" value="${esc(values.name)}">
<input name="phone" placeholder="No. telefon" aria-label="No. telefon" value="${esc(values.phone)}">` : ''}
<input type="email" name="email" required placeholder="E-mel" aria-label="E-mel" value="${esc(values.email)}">
<input type="password" name="password" required placeholder="Kata laluan${signup ? ' (min. 8 aksara)' : ''}" aria-label="Kata laluan" minlength="${signup ? 8 : 1}">
<button class="block">${signup ? 'Daftar' : 'Log Masuk'}</button></form>
<div class="card soft" style="margin:16px 0 0;text-align:center"><p style="margin:0 0 10px;font-weight:600">${signup ? 'Sudah ada akaun?' : 'Belum ada akaun?'}</p>
${signup ? `<a class="btn dark" href="/log-masuk?next=${encodeURIComponent(next)}">Log Masuk</a>`
    : `<a class="btn dark" href="/daftar-akaun?next=${encodeURIComponent(next)}">Daftar Ahli Baru</a>`}</div></div></div>`;

  app.get('/daftar-akaun', (req, res) => render(req, res, 'Daftar ahli', accountForm('/daftar-akaun', safeNext(req.query.next), true)));
  app.post('/daftar-akaun', (req, res) => {
    const next = safeNext(req.body.next);
    try {
      const role = adminEmail && req.body.email?.trim().toLowerCase() === adminEmail.toLowerCase() ? 'admin' : 'member';
      const id = auth.createMember(db, { ...req.body, role });
      auth.setSessionCookie(res, auth.createSession(db, id), req.secure);
      res.redirect(next + (next.includes('?') ? '&' : '?') + 'm=welcome');
    } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      render(req, res, 'Daftar ahli', accountForm('/daftar-akaun', next, true, req.body), err(e.message), 400);
    }
  });

  app.get('/log-masuk', (req, res) => render(req, res, 'Log masuk', accountForm('/log-masuk', safeNext(req.query.next), false)));
  app.post('/log-masuk', (req, res) => {
    const next = safeNext(req.body.next);
    const m = auth.login(db, req.body.email, req.body.password);
    if (!m) return render(req, res, 'Log masuk', accountForm('/log-masuk', next, false, req.body), err('E-mel atau kata laluan salah.'), 401);
    auth.setSessionCookie(res, auth.createSession(db, m.id), req.secure);
    res.redirect(next);
  });

  app.post('/log-keluar', (req, res) => {
    if (req.sessionId) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
    auth.clearSessionCookie(res);
    res.redirect('/program');
  });

  app.get('/akaun', requireMember, (req, res) => {
    const regs = svc.myRegistrations(db, req.member.id);
    const ledger = svc.pointsHistory(db, req.member.id);
    const balance = svc.pointsBalance(db, req.member.id);
    render(req, res, 'Akaun saya', `
<p class="eyebrow">Akaun ahli</p><h1>${esc(req.member.name)}</h1>
<div class="card soft"><div class="eyebrow">Baki mata ganjaran</div><div class="big">${balance}</div></div>
<div class="card"><h2>Program saya</h2>${regs.length ? `<table><tr><th>Program</th><th>Tarikh</th><th>Status</th></tr>
${regs.map((r) => `<tr><td><a href="/program/${esc(r.slug)}">${esc(r.title)}</a></td><td>${esc(fmtDate(r.starts_at))}</td>
<td>${r.status === 'attended' ? '<span class="pill ok">Hadir</span>' : '<span class="pill">Berdaftar</span>'}</td></tr>`).join('')}</table>`
      : '<p class="muted">Belum ada. <a href="/program">Lihat program</a>.</p>'}</div>
<div class="card"><h2>Sejarah mata</h2>${ledger.length ? `<table><tr><th>Tarikh</th><th>Butiran</th><th>Mata</th></tr>
${ledger.map((l) => `<tr><td>${esc(fmtDate(l.created_at.replace(' ', 'T') + (l.created_at.includes('Z') ? '' : 'Z')))}</td><td>${esc(l.reason)}</td>
<td>${l.delta > 0 ? '+' : ''}${l.delta}</td></tr>`).join('')}</table>` : '<p class="muted">Hadir program untuk kumpul mata.</p>'}</div>`);
  });

  // ---------- Program listing and registration ----------
  app.get('/program', (req, res) => {
    const list = svc.listPrograms(db);
    render(req, res, 'Program', `<p class="eyebrow">Program &amp; acara</p><h1>Program MBS</h1>
<p class="lead">Sertai program belia, imbas QR semasa hadir, kumpul mata ganjaran.</p>
${list.length ? `<div class="grid">${list.map(programCard).join('')}</div>` : '<p class="muted">Tiada program dibuka buat masa ini.</p>'}`);
  });

  app.get('/program/:slug', (req, res) => {
    const p = svc.getProgram(db, req.params.slug);
    if (!p || p.status === 'draft') return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    const reg = req.member && svc.getRegistration(db, p.id, req.member.id);
    const active = reg && reg.status !== 'cancelled';
    const ended = Date.parse(p.ends_at) < Date.now();
    let action;
    if (p.status !== 'published' || ended) action = '<p class="muted">Pendaftaran ditutup.</p>';
    else if (reg?.status === 'attended') action = '<p><span class="pill ok">Anda telah hadir</span></p>';
    else if (active) action = `<p><span class="pill ok">Anda telah berdaftar</span></p>
<form method="post" action="/program/${esc(p.slug)}/batal"><button class="secondary">Batal pendaftaran</button></form>`;
    else if (svc.isFull(p)) action = '<p class="muted">Maaf, program ini sudah penuh.</p>';
    else if (!req.member) action = `<a class="btn" href="/log-masuk?next=${encodeURIComponent(`/program/${p.slug}`)}">Log masuk untuk daftar</a>`;
    else action = `<form method="post" action="/program/${esc(p.slug)}/daftar"><button>Daftar program ini</button></form>`;
    render(req, res, p.title, `<div class="card"><p class="eyebrow">Program MBS</p><h1 style="text-transform:none">${esc(p.title)}</h1>
<p><strong>Bila:</strong> ${esc(fmtDate(p.starts_at))} hingga ${esc(fmtDate(p.ends_at))}<br>
<strong>Di mana:</strong> ${esc(p.location)}</p>
<p>${p.points ? `<span class="pill pts">+${p.points} mata bila hadir</span> ` : ''}
${p.capacity != null ? `<span class="pill">${p.registered}/${p.capacity} tempat</span>` : ''}</p>
<div style="white-space:pre-wrap">${esc(p.description)}</div><hr>${action}
<p class="muted">Pada hari program, imbas kod QR di kaunter pendaftaran untuk merekod kehadiran dan dapatkan mata.</p></div>`);
  });

  app.post('/program/:slug/daftar', requireMember, handle((req, res) => {
    const p = svc.getProgram(db, req.params.slug);
    if (!p) throw new auth.UserError('Program tidak dijumpai.');
    svc.register(db, p.id, req.member.id);
    res.redirect(`/program/${p.slug}?m=registered`);
  }));

  app.post('/program/:slug/batal', requireMember, handle((req, res) => {
    const p = svc.getProgram(db, req.params.slug);
    if (!p) throw new auth.UserError('Program tidak dijumpai.');
    svc.cancelRegistration(db, p.id, req.member.id);
    res.redirect(`/program/${p.slug}?m=cancelled`);
  }));

  // ---------- QR check-in (member side) ----------
  // The QR on the venue screen points here with ?t=<rotating token>.
  app.get('/checkin/:id', handle((req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) throw new auth.UserError('Program tidak dijumpai.');
    if (!req.member) {
      if (!verifyToken(p, req.query.t)) throw new auth.UserError('Kod QR sudah tamat tempoh. Sila imbas semula kod di skrin.');
      const next = `/checkin/${p.id}?ticket=${encodeURIComponent(issueTicket(p))}`;
      return render(req, res, 'Daftar masuk', `<div class="card"><h2>${esc(p.title)}</h2>
<p>Log masuk atau daftar sebagai ahli untuk merekod kehadiran anda. Anda ada 15 minit.</p>
<a class="btn" href="/log-masuk?next=${encodeURIComponent(next)}">Log masuk</a>
<a class="btn secondary" href="/daftar-akaun?next=${encodeURIComponent(next)}">Daftar ahli baru</a></div>`);
    }
    const r = svc.checkIn(db, p.id, req.member.id, { token: req.query.t, ticket: req.query.ticket });
    const balance = svc.pointsBalance(db, req.member.id);
    render(req, res, 'Kehadiran direkod', `<div class="card" style="text-align:center">
<div style="width:72px;height:72px;border-radius:50%;background:var(--yellow);color:var(--red);font-size:40px;font-weight:900;display:grid;place-items:center;margin:0 auto 8px">✓</div><h2>${r.status === 'already' ? 'Kehadiran anda sudah direkodkan' : 'Kehadiran direkodkan!'}</h2>
<p>${esc(p.title)}</p>${r.status === 'checked_in' && r.points ? `<p class="big">+${r.points} mata</p>` : ''}
<p class="muted">Baki mata: ${balance}</p><a class="btn secondary" href="/akaun">Akaun saya</a></div>`);
  }));

  // ---------- Admin ----------
  app.use('/admin', requireMember, requireAdmin);

  app.get('/admin', (req, res) => {
    const list = svc.listPrograms(db, { includeAll: true });
    render(req, res, 'Admin', `<p class="eyebrow">Papan pentadbir</p><h1>Urus program</h1><p><a class="btn" href="/admin/program/baru">+ Program baru</a></p>
<div class="card"><table><tr><th>Program</th><th>Tarikh</th><th>Status</th><th>Daftar</th><th></th></tr>
${list.map((p) => `<tr><td>${esc(p.title)}</td><td>${esc(fmtDate(p.starts_at))}</td><td>${esc(p.status)}</td>
<td>${p.registered}${p.capacity != null ? `/${p.capacity}` : ''}</td><td><a href="/admin/program/${p.id}">Urus</a></td></tr>`).join('')}</table></div>`);
  });

  const programForm = (v = {}) => `<div class="card"><h2>Program baru</h2><form class="stack" method="post" action="/admin/program/baru">
<label>Tajuk<input name="title" required value="${esc(v.title)}"></label>
<label>Penerangan<textarea name="description" rows="5">${esc(v.description)}</textarea></label>
<label>Lokasi<input name="location" value="${esc(v.location)}"></label>
<label>Mula (waktu Malaysia)<input type="datetime-local" name="starts_at" required value="${esc(v.starts_at)}"></label>
<label>Tamat (waktu Malaysia)<input type="datetime-local" name="ends_at" required value="${esc(v.ends_at)}"></label>
<label>Kapasiti (kosongkan jika tiada had)<input type="number" min="1" name="capacity" value="${esc(v.capacity)}"></label>
<label>Mata bila hadir<input type="number" min="0" name="points" value="${esc(v.points ?? 10)}"></label>
<label style="display:flex;gap:8px;font-weight:400"><input type="checkbox" name="allow_walk_in" value="1" ${v.allow_walk_in ? 'checked' : ''}> Benarkan peserta walk-in daftar masuk tanpa pendaftaran awal</label>
<label>Status<select name="status"><option value="published">Terbit</option><option value="draft">Draf</option></select></label>
<button>Simpan</button></form></div>`;

  app.get('/admin/program/baru', (req, res) => render(req, res, 'Program baru', programForm()));
  app.post('/admin/program/baru', (req, res) => {
    try {
      const id = svc.createProgram(db, { ...req.body, starts_at: myt(req.body.starts_at), ends_at: myt(req.body.ends_at) });
      res.redirect(`/admin/program/${id}?m=created`);
    } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      render(req, res, 'Program baru', programForm(req.body), err(e.message), 400);
    }
  });

  app.get('/admin/program/:id', (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    const people = svc.attendees(db, p.id);
    const attended = people.filter((a) => a.status === 'attended').length;
    render(req, res, p.title, `<h1>${esc(p.title)}</h1>
<p><a class="btn" href="/admin/program/${p.id}/qr" target="_blank">Buka skrin QR daftar masuk</a>
<a class="btn secondary" href="/admin/program/${p.id}/peserta.csv">Muat turun senarai (CSV)</a>
<a class="btn secondary" href="/program/${esc(p.slug)}">Halaman awam</a></p>
<div class="card"><strong>${people.length}</strong> berdaftar · <strong>${attended}</strong> hadir · ${p.points} mata setiap peserta</div>
<div class="card"><table><tr><th>Nama</th><th>E-mel</th><th>Telefon</th><th>Status</th><th></th></tr>
${people.map((a) => `<tr><td>${esc(a.name)}${a.walk_in ? ' <span class="pill">walk-in</span>' : ''}</td><td>${esc(a.email)}</td><td>${esc(a.phone)}</td>
<td>${a.status === 'attended' ? '<span class="pill ok">Hadir</span>' : 'Berdaftar'}</td>
<td>${a.status === 'attended' ? '' : `<form method="post" action="/admin/program/${p.id}/hadir/${a.member_id}"><button class="secondary" style="padding:4px 10px">Tanda hadir</button></form>`}</td></tr>`).join('')}
</table></div>`);
  });

  app.post('/admin/program/:id/hadir/:memberId', handle((req, res) => {
    svc.manualCheckIn(db, Number(req.params.id), Number(req.params.memberId), req.member.id);
    res.redirect(`/admin/program/${req.params.id}?m=marked`);
  }));

  app.get('/admin/program/:id/peserta.csv', (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return res.sendStatus(404);
    // Prefix formula-looking cells so Excel doesn't execute them.
    const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [['Nama', 'E-mel', 'Telefon', 'Status', 'Walk-in', 'Masa daftar masuk']]
      .concat(svc.attendees(db, p.id).map((a) => [a.name, a.email, a.phone, a.status, a.walk_in ? 'Ya' : '', a.checked_in_at]));
    res.type('text/csv').attachment(`peserta-${p.slug}.csv`).send('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
  });

  // Venue screen: big QR that refreshes itself.
  app.get('/admin/program/:id/qr', (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return res.sendStatus(404);
    res.type('html').send(`<!doctype html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Daftar masuk · ${esc(p.title)}</title><link rel="icon" href="/favicon.png">
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;700;900&display=swap" rel="stylesheet">
<style>body{margin:0;font-family:Figtree,system-ui,sans-serif;text-align:center;background:#fffdf8;color:#1a1414;border-top:10px solid;border-image:linear-gradient(90deg,#ea272e 0 25%,#e93721 25% 50%,#ef990d 50% 75%,#fbec05 75%) 1}
.e{font-size:12px;font-weight:700;letter-spacing:2.6px;color:#ea272e;text-transform:uppercase;margin:28px 0 4px}
h1{margin:0 16px;font-weight:900;letter-spacing:-.75px;font-size:34px}
.box{display:inline-block;background:#fff;border:3px solid #ef990d;border-radius:24px;padding:18px;margin-top:8px}
#qr{width:min(78vw,52vh);height:min(78vw,52vh);display:block}#n{font-size:30px;font-weight:900;color:#ea272e}</style></head><body>
<img src="/logo-mbs.png" alt="Logo Majlis Belia Negeri Selangor" width="64" height="64" style="margin-top:16px"><p class="e" style="margin-top:6px">Majlis Belia Negeri Selangor · Daftar masuk</p><h1>${esc(p.title)}</h1><p>Imbas dengan kamera telefon untuk rekod kehadiran${p.points ? ` dan dapatkan <b>${p.points} mata</b>` : ''}</p>
<div class="box"><img id="qr" alt="Kod QR daftar masuk"></div><p>Hadir: <span id="n">-</span></p>
<script>
async function tick(){try{const r=await fetch(location.pathname+'.json',{cache:'no-store'});const j=await r.json();
document.getElementById('qr').src=j.qr;document.getElementById('n').textContent=j.attended;}catch(e){}}
tick();setInterval(tick,${Math.floor((WINDOW_SECONDS * 1000) / 3)});
</script></body></html>`);
  });

  app.get('/admin/program/:id/qr.json', async (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return res.sendStatus(404);
    const url = `${origin(req)}/checkin/${p.id}?t=${currentToken(p)}`;
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 800, errorCorrectionLevel: 'M' });
    const attended = db.prepare(`SELECT COUNT(*) AS n FROM registrations WHERE program_id=? AND status='attended'`).get(p.id).n;
    res.set('Cache-Control', 'no-store').json({ qr, attended });
  });

  app.use((req, res) => render(req, res, 'Tidak dijumpai', '<p>Halaman tidak dijumpai.</p>', null, 404));
  app.use((e, req, res, _next) => {
    console.error(e);
    render(req, res, 'Ralat', '<p>Maaf, berlaku ralat. Sila cuba lagi.</p>', null, 500);
  });

  return app;
}

module.exports = { createApp, myt };
