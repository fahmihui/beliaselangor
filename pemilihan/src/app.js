const path = require('node:path');
const express = require('express');
const multer = require('multer');
const auth = require('./auth');
const rules = require('./rules');
const files = require('./files');
const nom = require('./nominations');
const manifesto = require('./manifesto');
const settingsSvc = require('./settings');
const { UserError } = require('./errors');
const { esc, fmtDate, layout } = require('./views');
const adminRoutes = require('./admin');

// Fixed flash messages chosen by code, so the URL can't put arbitrary text on the page.
const FLASH = {
  submitted: ['ok', 'Borang pencalonan anda telah dihantar. Simpan nombor rujukan anda. Status semakan dipaparkan di bawah.'],
  login: ['ok', 'Anda telah log masuk.'],
  logout: ['ok', 'Anda telah log keluar.'],
  saved: ['ok', 'Draf manifesto disimpan.'],
  sent: ['ok', 'Manifesto dihantar untuk semakan Jawatankuasa Pemilihan.'],
  withdrawn: ['ok', 'Anda telah menarik diri daripada pemilihan.'],
  appealed: ['ok', 'Rayuan anda telah dihantar kepada Jawatankuasa Pemilihan.'],
  complaint: ['ok', 'Aduan anda telah diterima. Jawatankuasa Pemilihan akan menyiasatnya.'],
  done: ['ok', 'Tindakan disimpan.'],
  settings: ['ok', 'Tetapan disimpan.'],
  needlogin: ['err', 'Sila log masuk dahulu.'],
};

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: files.MAX_BYTES, files: 10, fields: 60 } });

// Runs multer but turns its errors (e.g. file too big) into a message for the form.
const withUploads = (fields) => (req, res, next) => upload.fields(fields)(req, res, (err) => {
  if (err) {
    req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'Saiz setiap fail mesti tidak melebihi 5MB.' : 'Muat naik fail gagal. Sila cuba lagi.';
  }
  next();
});
const firstFiles = (req) => Object.fromEntries(Object.entries(req.files || {}).map(([k, v]) => [k, v[0]]));

// locked: while the election is confidential only JK admins can open the
// portal. Every other request goes to the JK login page, and search engines
// are told not to index anything. Set PUBLIC_ACCESS=1 on the host to open it.
function createApp(db, { now = () => new Date(), locked = process.env.PUBLIC_ACCESS !== '1' } = {}) {
  auth.seedAdmin(db);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set('X-Frame-Options', 'DENY').set('Referrer-Policy', 'same-origin').set('X-Content-Type-Options', 'nosniff');
    next();
  });
  if (locked) {
    app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
    app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /\n'));
  }
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '7d' }));
  app.use(express.urlencoded({ extended: false, limit: '200kb' }));
  // Cross-site form posts are refused (on top of SameSite cookies).
  app.use((req, res, next) => {
    if (req.method === 'POST' && req.headers.origin) {
      let host;
      try { host = new URL(req.headers.origin).host; } catch { host = null; }
      if (host !== req.headers.host) return res.status(403).send('Permintaan ditolak.');
    }
    next();
  });
  app.use(auth.sessionMiddleware(db));
  if (locked) {
    const open = new Set(['/admin/log-masuk', '/log-keluar']);
    app.use((req, res, next) => {
      if (req.admin || open.has(req.path)) return next();
      if (req.method === 'GET' || req.method === 'HEAD') return res.redirect(303, '/admin/log-masuk');
      return res.status(403).send('Portal ini terhad kepada Jawatankuasa Pemilihan.');
    });
  }

  const S = () => settingsSvc.getSettings(db);
  const render = (req, res, title, body, flash, status = 200) => {
    const f = flash || (FLASH[req.query.m] && { type: FLASH[req.query.m][0], msg: FLASH[req.query.m][1] });
    res.status(status).set('Cache-Control', 'no-store').type('html').send(layout({
      title, path: req.path, admin: req.admin, candidate: req.candidate, flash: f, body, settings: S(), locked,
    }));
  };
  const ctx = { db, render, S, now, FLASH, withUploads, firstFiles };
  const published = (s) => s.candidates_published === '1';

  // ---------- Utama ----------
  app.get('/', (req, res) => {
    const s = S();
    const st = settingsSvc.stages(s, now());
    const label = { tba: 'Tarikh akan dimaklumkan', upcoming: 'Akan datang', active: 'Sedang berlangsung', done: 'Selesai' };
    const pill = { tba: '', upcoming: '', active: 'now', done: 'ok' };
    const timeline = [
      ['Taklimat pencalonan', s.taklimat_at],
      ['Borang dibuka', s.submit_open_at],
      ['Tarikh akhir hantar borang', s.submit_close_at],
      ['Pengumuman calon bertanding', s.announce_at],
      ['Tarikh akhir menarik diri', s.withdraw_close_at],
      ['Tempoh berkempen bermula', s.campaign_start_at],
      ['Tempoh berkempen tamat', s.campaign_end_at],
    ];
    render(req, res, 'Utama', `
<div class="card hero"><p class="eyebrow">Mesyuarat Agung Tahunan MBS ${esc(s.agm_no)}</p>
<h1>Pemilihan MBS ${esc(s.session_label)}</h1>
<p style="font-size:18px;margin:0 0 16px">Hari pemilihan: <b>${s.vote_at ? esc(fmtDate(s.vote_at, false)) : esc(s.agm_label)}</b>${s.venue ? ` · ${esc(s.venue)}` : ''}</p>
<div class="row"><a class="btn" href="/taklimat">Semak syarat &amp; taklimat</a><a class="btn secondary" href="/hantar">Hantar borang</a></div></div>
<div class="grid">${st.map((x) => `<a class="card stage ${x.status}" href="${x.href}"><div class="no">${x.no}</div><h3>${esc(x.title)}</h3>
<div class="small muted">${x.start ? esc(fmtDate(x.start)) : 'Tarikh akan dimaklumkan'}</div>
${label[x.status] && x.status !== 'tba' ? `<p style="margin:8px 0 0"><span class="pill ${pill[x.status]}">${label[x.status]}</span></p>` : ''}</a>`).join('')}</div>
<div class="split">
<div class="card"><h2>Jadual</h2><ol class="timeline">${timeline.map(([l, d]) => `<li><b>${esc(l)}</b><span>${esc(fmtDate(d))}</span></li>`).join('')}
<li><b>Hari mengundi</b><span>${s.vote_at ? esc(fmtDate(s.vote_at)) : esc(s.agm_label)}</span></li></ol></div>
<div class="card"><h2>Jawatan dipertandingkan</h2><table>${rules.POSITIONS.map((p) => `<tr><td>${esc(p.name)}</td><td style="text-align:right"><b>${p.seats}</b> kerusi</td></tr>`).join('')}</table>
<p class="small muted">Pencalonan disahkan oleh Jawatankuasa Pemilihan sebelum Mesyuarat Agung, berdasarkan keputusan Majlis Tertinggi di bawah Fasal 24.1 Perlembagaan MBS (${esc(s.mt_ruling_ref)}). Pengundian diadakan pada hari Mesyuarat Agung.</p></div>
</div>`);
  });

  // ---------- 1. Taklimat ----------
  const publicDocs = () => db.prepare("SELECT id, title FROM documents WHERE nomination_id IS NULL AND kind = 'public' ORDER BY id").all();
  function taklimatPage(req, res, check) {
    const s = S();
    const docs = publicDocs();
    const orgOptions = orgSelect('org', '', false);
    render(req, res, 'Taklimat & Borang', `
<p class="eyebrow">Peringkat 1</p><h1>Taklimat dan Mengambil Borang Pencalonan</h1>
<div class="split"><div>
<div class="card"><h2>Taklimat pencalonan</h2>
<p><b>Tarikh:</b> ${esc(fmtDate(s.taklimat_at))}<br><b>Kaedah:</b> ${esc(s.taklimat_mode)}</p>
${s.taklimat_link ? `<p><a class="btn" href="${esc(s.taklimat_link)}" rel="noopener" target="_blank">Sertai taklimat</a></p>` : '<p class="muted small">Pautan taklimat akan dikongsi di sini.</p>'}
<p class="small muted">Taklimat menerangkan syarat, cara mengisi borang, dokumen sokongan, tempoh berkempen dan tatacara pengundian.</p></div>
<div class="card"><h2>Syarat-syarat pencalonan</h2><ul class="rules">${rules.SYARAT.map((r) => `<li>${esc(r.replace('{minYear}', s.min_birth_year))}</li>`).join('')}</ul></div>
<div class="card"><h2>Dokumen</h2>${docs.length ? `<ul>${docs.map((d) => `<li><a href="/dokumen/${d.id}">${esc(d.title)}</a></li>`).join('')}</ul>`
    : '<p class="muted">Borang pencalonan, syarat-syarat, tatacara pemilihan dan Perlembagaan MBS akan dimuat naik di sini.</p>'}
<p class="small muted">Dokumen yang perlu disediakan: borang bertandatangan dan bercop pertubuhan, salinan kad pengenalan calon, pencadang dan penyokong, penyata status insolvensi terkini, syarat-syarat yang ditandatangani, dan gambar profil berukuran pasport.</p></div>
</div><div>
<div class="card soft" id="semak"><h2>Semak kelayakan</h2>
${check ? `<div class="flash ${check.ok ? 'ok' : 'err'}">${check.ok ? 'Anda kelihatan layak bertanding. Kelayakan akhir disahkan oleh Jawatankuasa Pemilihan.' : esc(check.reason)}</div>` : ''}
<form class="stack" method="post" action="/taklimat/semak#semak">
<label>Tahun lahir<input name="year" inputmode="numeric" pattern="\\d{4}" required placeholder="cth. 1999"></label>
<label>Pertubuhan yang diwakili ${orgOptions}</label>
<label class="consent"><input type="checkbox" name="citizen"> Saya warganegara Malaysia</label>
<label class="consent"><input type="checkbox" name="notbankrupt"> Saya tidak diisytiharkan bankrap</label>
<button>Semak</button></form></div>
<div class="card"><h2>Langkah seterusnya</h2><ol><li>Hadir taklimat dan baca syarat.</li><li>Lengkapkan borang, dapatkan tandatangan pencadang, penyokong dan cop pertubuhan.</li>
<li>Hantar borang secara dalam talian dalam tempoh <b>${esc(fmtDate(s.submit_open_at))}</b> hingga <b>${esc(fmtDate(s.submit_close_at))}</b>.</li></ol>
<a class="btn" href="/hantar">Ke borang pencalonan</a></div>
</div></div>`);
  }
  app.get('/taklimat', (req, res) => taklimatPage(req, res));
  app.post('/taklimat/semak', (req, res) => {
    const s = S(); const b = req.body || {};
    const year = Number(b.year);
    let reason = null;
    if (!(year > 1900)) reason = 'Sila isi tahun lahir.';
    else if (year < Number(s.min_birth_year)) reason = `Tidak layak: calon mesti lahir pada tahun ${s.min_birth_year} atau selepasnya.`;
    else if (year > (s.vote_at ? new Date(s.vote_at) : now()).getUTCFullYear() - 18) reason = 'Calon mesti berumur sekurang-kurangnya 18 tahun pada hari pemilihan.';
    else if (!rules.ORGS[b.org]) reason = 'Sila pilih pertubuhan.';
    else if (!rules.canStand(b.org)) reason = 'Tidak layak: wakil Badan Bersekutu tidak boleh bertanding, tetapi boleh menjadi penyokong.';
    else if (b.citizen !== 'on') reason = 'Tidak layak: calon mesti warganegara Malaysia.';
    else if (b.notbankrupt !== 'on') reason = 'Tidak layak: calon yang diisytiharkan bankrap tidak boleh bertanding.';
    taklimatPage(req, res, { ok: !reason, reason });
  });
  app.get('/dokumen/:id', (req, res) => {
    const d = db.prepare("SELECT * FROM documents WHERE id = ? AND nomination_id IS NULL AND kind = 'public'").get(Number(req.params.id));
    if (!d) return render(req, res, 'Tiada', '<div class="card">Dokumen tidak dijumpai.</div>', null, 404);
    files.send(res, d);
  });

  // ---------- 2. Hantar borang ----------
  function orgSelect(name, value, withBersekutu, required = true) {
    const opt = (list, prefix = '') => list.map(([c, n]) => {
      const code = prefix + c;
      return `<option value="${esc(code)}"${code === value ? ' selected' : ''}>${esc(prefix ? `MBS Daerah ${n}` : n)}</option>`;
    }).join('');
    return `<select name="${name}"${required ? ' required' : ''}><option value="">Pilih pertubuhan</option>
<optgroup label="MBS Daerah">${opt(rules.DISTRICTS, 'daerah:')}</optgroup>
<optgroup label="Ahli Gabungan">${opt(rules.GABUNGAN)}</optgroup>
${withBersekutu ? `<optgroup label="Badan Bersekutu (penyokong sahaja)">${opt(rules.BERSEKUTU)}</optgroup>` : ''}</select>`;
  }
  ctx.orgSelect = orgSelect;

  function hantarPage(req, res, flash, v = {}) {
    const s = S();
    const open = settingsSvc.submissionOpen(s, now());
    if (!open && !req.admin) {
      const closed = s.submit_close_at && now() >= new Date(s.submit_close_at);
      return render(req, res, 'Hantar Borang', `<p class="eyebrow">Peringkat 2</p><h1>Menghantar Borang Pencalonan</h1>
<div class="card"><h2>${closed ? 'Penghantaran borang telah ditutup' : 'Penghantaran borang belum dibuka'}</h2>
<p>Tempoh menghantar: <b>${esc(fmtDate(s.submit_open_at))}</b> hingga <b>${esc(fmtDate(s.submit_close_at))}</b>.</p>
<p><a href="/taklimat">Semak syarat dan dokumen yang perlu disediakan</a>. Sudah menghantar? <a href="/ruang-calon">Log masuk ke Ruang Calon</a>.</p></div>`, flash);
    }
    const val = (k) => esc(v[k] || '');
    const posOpts = rules.POSITIONS.map((p) => `<option value="${p.code}"${v.position === p.code ? ' selected' : ''}>${esc(p.name)} (${p.seats} kerusi)</option>`).join('');
    const fileInput = ([k, label, allowed]) => `<label>${esc(label)} <span class="hint">${allowed === files.IMAGES ? 'JPG/PNG' : 'PDF, JPG atau PNG'}, maks 5MB</span>
<input type="file" name="${k}" accept="${allowed === files.IMAGES ? 'image/jpeg,image/png' : 'application/pdf,image/jpeg,image/png'}" required></label>`;
    render(req, res, 'Hantar Borang', `<p class="eyebrow">Peringkat 2</p><h1>Menghantar Borang Pencalonan</h1>
${!open ? '<div class="flash err">Pratonton JK: borang belum dibuka kepada umum, penghantaran akan ditolak.</div>' : ''}
<p class="lead">Tarikh akhir: ${esc(fmtDate(s.submit_close_at))}. Semua maklumat mesti sama seperti dalam borang bertandatangan.</p>
<form class="stack" method="post" action="/hantar" enctype="multipart/form-data">
<fieldset><legend>Jawatan</legend><label>Jawatan yang ditandingi<select name="position" required><option value="">Pilih jawatan</option>${posOpts}</select>
<span class="hint">Satu jawatan sahaja.</span></label>
<label class="consent"><input type="checkbox" name="not_mbs_officer"${v.not_mbs_officer ? ' checked' : ''}> (Calon Juru Audit sahaja) Saya bukan pegawai MBS (Fasal 22.1).</label></fieldset>
<fieldset><legend>Maklumat calon</legend>
<label>Nama penuh (seperti dalam kad pengenalan)<input name="name" value="${val('name')}" required maxlength="120"></label>
<div class="two"><label>No. kad pengenalan<input name="ic" value="${val('ic')}" required inputmode="numeric" placeholder="000000-00-0000"><span class="hint">Tarikh lahir dan jantina diambil daripada no. kad pengenalan.</span></label>
<label>No. telefon<input name="phone" value="${val('phone')}" required inputmode="tel"></label></div>
<label>Alamat surat-menyurat<textarea name="address" rows="3" required maxlength="400">${val('address')}</textarea></label>
<div class="two"><label>Pekerjaan (jika ada)<input name="occupation" value="${val('occupation')}" maxlength="120"></label>
<label>Majikan (jika ada)<input name="employer" value="${val('employer')}" maxlength="160"></label></div>
<div class="two"><label>Pertubuhan yang diwakili ${orgSelect('org', v.org, false)}</label>
<label>Jawatan dalam pertubuhan<input name="org_role" value="${val('org_role')}" required maxlength="120"></label></div>
<label class="consent"><input type="checkbox" name="citizen"${v.citizen ? ' checked' : ''} required> Saya warganegara Malaysia.</label>
<label>Status insolvensi<select name="insolvency" required><option value="">Pilih</option><option value="tidak-bankrap"${v.insolvency === 'tidak-bankrap' ? ' selected' : ''}>Tidak bankrap</option><option value="bankrap">Bankrap</option></select></label>
</fieldset>
<fieldset><legend>Pencadang (pertubuhan yang sama)</legend>
<div class="two"><label>Nama pencadang<input name="pencadang_name" value="${val('pencadang_name')}" required></label>
<label>No. kad pengenalan pencadang<input name="pencadang_ic" value="${val('pencadang_ic')}" required inputmode="numeric"></label></div>
<label>Pertubuhan pencadang ${orgSelect('pencadang_org', v.pencadang_org, false)}</label></fieldset>
<fieldset><legend>Penyokong (pertubuhan lain)</legend>
<div class="two"><label>Nama penyokong<input name="penyokong_name" value="${val('penyokong_name')}" required></label>
<label>No. kad pengenalan penyokong<input name="penyokong_ic" value="${val('penyokong_ic')}" required inputmode="numeric"></label></div>
<label>Pertubuhan penyokong ${orgSelect('penyokong_org', v.penyokong_org, true)}</label></fieldset>
<fieldset><legend>Dokumen sokongan</legend>${v.name ? '<p class="flash err small">Sila pilih semula semua fail.</p>' : ''}${nom.UPLOADS.map(fileInput).join('')}</fieldset>
<fieldset><legend>Akaun Ruang Calon</legend><p class="hint" style="margin:0">Digunakan untuk menyemak status, membuat rayuan atau menarik diri, dan menulis manifesto selepas pencalonan diterima.</p>
<label>E-mel calon<input type="email" name="email" value="${val('email')}" required></label>
<div class="two"><label>Kata laluan<input type="password" name="password" minlength="8" required autocomplete="new-password"></label>
<label>Sahkan kata laluan<input type="password" name="password2" minlength="8" required autocomplete="new-password"></label></div></fieldset>
<fieldset><legend>Persetujuan dan akuan</legend>
<label class="consent"><input type="checkbox" name="consent" required${v.consent ? ' checked' : ''}> Jika pencalonan saya diterima, saya bersetuju nama, gambar, jawatan ditandingi, nombor calon, pertubuhan dan manifesto yang diluluskan dipaparkan kepada umum di portal ini. No. kad pengenalan, alamat, telefon dan dokumen sokongan tidak akan dipaparkan.</label>
<label class="consent"><input type="checkbox" name="declare" required${v.declare ? ' checked' : ''}> Saya mengaku semua maklumat yang diberikan adalah benar, saya memenuhi syarat-syarat pencalonan, dan saya akan mematuhi Tatacara Pemilihan. Keputusan Jawatankuasa Pemilihan adalah muktamad.</label></fieldset>
<button class="block">Hantar borang pencalonan</button></form>`, flash);
  }
  app.get('/hantar', (req, res) => hantarPage(req, res));
  app.post('/hantar', withUploads(nom.UPLOADS.map(([name]) => ({ name, maxCount: 1 }))), (req, res) => {
    const s = S(); const b = req.body || {};
    const keep = { ...b, password: '', password2: '', citizen: b.citizen === 'on', consent: b.consent === 'on', declare: b.declare === 'on', not_mbs_officer: b.not_mbs_officer === 'on' };
    try {
      if (!settingsSvc.submissionOpen(s, now())) throw new UserError('Tempoh menghantar borang pencalonan tidak dibuka.');
      if (req.uploadError) throw new UserError(req.uploadError);
      const r = nom.submit(db, b, firstFiles(req), s, now());
      const sid = auth.createSession(db, 'candidate', r.id);
      auth.setSessionCookie(res, sid, req.secure);
      res.redirect(303, '/ruang-calon?m=submitted');
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      hantarPage(req, res, { type: 'err', msg: e.message }, keep);
    }
  });

  // ---------- 3. Calon ----------
  function visibleNomination(id) {
    const s = S();
    if (!published(s)) return null;
    return db.prepare("SELECT * FROM nominations WHERE id = ? AND status = 'accepted' AND display_approved_at IS NOT NULL").get(id) || null;
  }
  app.get('/calon', (req, res) => {
    const s = S();
    const head = '<p class="eyebrow">Peringkat 3</p><h1>Pengumuman Calon Bertanding</h1>';
    if (!published(s)) {
      return render(req, res, 'Calon', `${head}<div class="card"><h2>Senarai calon belum diumumkan</h2>
<p>Senarai calon bertanding akan diumumkan pada <b>${esc(fmtDate(s.announce_at))}</b>, selepas disahkan oleh Jawatankuasa Pemilihan.</p></div>`);
    }
    const list = nom.publicCandidates(db);
    const groups = rules.POSITIONS.map((p) => {
      const c = list.filter((x) => x.position === p.code);
      return `<div class="card"><h2>${esc(p.name)} <span class="pill">${p.seats} kerusi</span></h2>${c.length ? `<div class="grid">${c.map((x) => `
<div class="cand">${x.photo_id ? `<img src="/foto/${x.photo_id}" alt="Gambar ${esc(x.name)}" loading="lazy">` : '<div class="ph"></div>'}
${x.ballot_no ? `<span class="num">${x.ballot_no}</span>` : ''}<h3>${esc(x.name)}</h3><div class="small muted">${esc(rules.orgName(x.org))}</div>
${x.published_json ? `<a class="small" href="/kempen#c${x.id}">Baca manifesto</a>` : ''}</div>`).join('')}</div>` : '<p class="muted">Tiada calon.</p>'}</div>`;
    }).join('');
    render(req, res, 'Calon', `${head}<p class="lead">Diumumkan oleh Jawatankuasa Pemilihan. Tarikh akhir menarik diri: ${esc(fmtDate(s.withdraw_close_at))}.</p>${groups}`);
  });

  app.get('/foto/:id', (req, res) => {
    const d = db.prepare("SELECT * FROM documents WHERE id = ? AND kind IN ('gambar','gambar_cadangan')").get(Number(req.params.id));
    const ok = d && (req.admin || (req.candidate && req.candidate.id === d.nomination_id)
      || (d.kind === 'gambar' && visibleNomination(d.nomination_id)));
    if (!ok) return res.status(404).send('Tiada');
    files.send(res, d, { download: false });
  });

  // ---------- 4. Kempen ----------
  app.get('/kempen', (req, res) => {
    const s = S();
    const over = settingsSvc.campaignOver(s, now());
    const list = published(s) && !over ? nom.publicCandidates(db).filter((c) => c.published_json) : [];
    const cards = list.map((c) => {
      const m = JSON.parse(c.published_json);
      return `<div class="card manifesto" id="c${c.id}"><div class="row">${c.photo_id ? `<img src="/foto/${c.photo_id}" alt="" width="64" height="80" style="object-fit:cover;border-radius:10px">` : ''}
<div><div class="eyebrow">${esc(rules.POSITION[c.position].name)}${c.ballot_no ? ` · Calon no. ${c.ballot_no}` : ''}</div><h3>${esc(c.name)}</h3><div class="small muted">${esc(rules.orgName(c.org))}</div></div></div>
<p style="font-weight:700;font-size:18px">“${esc(m.vision)}”</p><ul>${m.focus.filter(Boolean).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
<details><summary>Manifesto penuh</summary><div class="body">${esc(m.body)}</div></details>
<div class="row small" style="margin-top:8px">${m.video_url ? `<a href="${esc(m.video_url)}" rel="noopener nofollow" target="_blank">Video</a>` : ''}
${m.social_url ? `<a href="${esc(m.social_url)}" rel="noopener nofollow" target="_blank">Media sosial</a>` : ''}
${m.pdf_doc_id ? `<a href="/manifesto/${c.id}/pdf">Dokumen manifesto (PDF)</a>` : ''}</div></div>`;
    }).join('');
    const options = published(s) ? nom.publicCandidates(db).map((c) => `<option value="${c.id}">${esc(c.name)} (${esc(rules.POSITION[c.position].name)})</option>`).join('') : '';
    render(req, res, 'Kempen', `<p class="eyebrow">Peringkat 4</p><h1>Tempoh Berkempen</h1>
<p class="lead">${esc(fmtDate(s.campaign_start_at))} hingga ${esc(fmtDate(s.campaign_end_at))}</p>
<div class="split"><div class="card"><h2>Dibenarkan</h2><ul class="rules"><li>Berkempen secara sihat, beretika dan berhemah.</li><li>Berkongsi manifesto yang diluluskan di portal ini dan media sosial calon.</li><li>Bertemu dan berbincang dengan wakil pertubuhan.</li></ul></div>
<div class="card"><h2>Dilarang</h2><ul class="rules"><li>Fitnah, serangan peribadi atau kenyataan berunsur perkauman dan agama.</li><li>Memberi wang, hadiah atau ganjaran untuk mendapatkan undi.</li><li>Mengganggu perjalanan mesyuarat atau pemilihan.</li></ul>
<p class="small muted">Jawatankuasa Pemilihan boleh membatalkan pencalonan calon yang melanggar peraturan kempen.</p></div></div>
<h2>Manifesto calon</h2>${over ? '<div class="card">Tempoh berkempen telah tamat.</div>' : cards || '<div class="card muted">Manifesto calon akan dipaparkan di sini selepas diluluskan oleh Jawatankuasa Pemilihan.</div>'}
<div class="split"><div class="card soft"><h2>Hari mengundi</h2><p><b>${s.vote_at ? esc(fmtDate(s.vote_at)) : esc(s.agm_label)}</b>${s.venue ? `<br>${esc(s.venue)}` : ''}</p>
<p class="small">Pengundian diadakan semasa Mesyuarat Agung Tahunan ${esc(s.agm_no)}. Hanya perwakilan yang layak mengundi (yuran pertubuhan dijelaskan sekurang-kurangnya 7 hari sebelum Mesyuarat Agung) boleh mengundi. Wakil Badan Bersekutu tidak mengundi.</p></div>
<div class="card" id="aduan"><h2>Aduan kempen</h2><form class="stack" method="post" action="/kempen/aduan#aduan">
<label>Nama anda<input name="name" required maxlength="120"></label><label>Telefon atau e-mel<input name="contact" required maxlength="160"></label>
<label>Calon berkaitan (jika ada)<select name="nomination_id"><option value="">Tidak berkaitan calon tertentu</option>${options}</select></label>
<label>Butiran aduan<textarea name="details" rows="4" required maxlength="3000"></textarea></label><button>Hantar aduan</button></form></div></div>`);
  });
  app.post('/kempen/aduan', (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim().slice(0, 120), contact = String(b.contact || '').trim().slice(0, 160), details = String(b.details || '').trim().slice(0, 3000);
    if (!name || !contact || details.length < 10) return res.redirect(303, '/kempen?m=needdetails#aduan');
    const nid = Number(b.nomination_id) || null;
    db.prepare('INSERT INTO complaints (name, contact, nomination_id, details) VALUES (?,?,?,?)')
      .run(name, contact, nid && nom.get(db, nid) ? nid : null, details);
    res.redirect(303, '/kempen?m=complaint');
  });
  FLASH.needdetails = ['err', 'Sila isi nama, cara dihubungi dan butiran aduan (sekurang-kurangnya 10 aksara).'];
  app.get('/manifesto/:id/pdf', (req, res) => {
    const n = visibleNomination(Number(req.params.id));
    const m = n && manifesto.get(db, n.id).published;
    const d = m?.pdf_doc_id && db.prepare('SELECT * FROM documents WHERE id = ? AND nomination_id = ?').get(m.pdf_doc_id, n.id);
    if (!d) return res.status(404).send('Tiada');
    files.send(res, { ...d, title: `Manifesto ${n.name}` });
  });

  // ---------- Ruang Calon ----------
  app.get('/ruang-calon', (req, res) => {
    if (!req.candidate) {
      return render(req, res, 'Ruang Calon', `<p class="eyebrow">Ruang Calon</p><h1>Log masuk calon</h1>
<div class="split"><div class="card"><form class="stack" method="post" action="/ruang-calon/log-masuk">
<label>E-mel<input type="email" name="email" required autocomplete="username"></label>
<label>Kata laluan<input type="password" name="password" required autocomplete="current-password"></label><button>Log masuk</button></form>
<p class="small muted">Gunakan e-mel dan kata laluan yang ditetapkan semasa menghantar borang. Terlupa kata laluan? Hubungi urus setia pemilihan.</p></div>
<div class="card soft"><h2>Di sini anda boleh</h2><ul><li>Menyemak status semakan pencalonan.</li><li>Membuat rayuan dalam tempoh yang ditetapkan jika ditolak.</li><li>Menarik diri sebelum tarikh akhir.</li><li>Menulis manifesto selepas pencalonan diterima.</li></ul></div></div>`);
    }
    candidatePage(req, res);
  });
  app.post('/ruang-calon/log-masuk', (req, res) => {
    try {
      const id = auth.login(db, 'candidate', req.body?.email, req.body?.password);
      if (!id) throw new UserError('E-mel atau kata laluan salah.');
      auth.setSessionCookie(res, auth.createSession(db, 'candidate', id), req.secure);
      res.redirect(303, '/ruang-calon?m=login');
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      render(req, res, 'Ruang Calon', '<div class="card"><a href="/ruang-calon">Cuba lagi</a></div>', { type: 'err', msg: e.message }, 401);
    }
  });

  function candidatePage(req, res, flash, draftOverride) {
    const s = S();
    const n = nom.get(db, req.candidate.id);
    const approvals = nom.approvals(db, n.id).length;
    const statusPill = { submitted: '', accepted: 'ok', rejected: 'warn', withdrawn: 'warn', disqualified: 'warn' }[n.status];
    let body = `<p class="eyebrow">Ruang Calon</p><h1>${esc(n.name)}</h1>
<div class="card"><table>
<tr><th>No. rujukan</th><td><b>${esc(n.ref_no)}</b></td></tr>
<tr><th>Jawatan</th><td>${esc(rules.POSITION[n.position].name)}</td></tr>
<tr><th>Pertubuhan</th><td>${esc(rules.orgName(n.org))}</td></tr>
<tr><th>Status</th><td><span class="pill ${statusPill}">${esc(nom.STATUS_LABEL[n.status])}</span>
${n.status === 'submitted' ? `<div class="small muted">Disahkan oleh ${approvals} daripada ${esc(s.approvals_required)} AJK Jawatankuasa Pemilihan.</div>` : ''}
${n.ballot_no ? `<div class="small">Nombor calon: <b>${n.ballot_no}</b></div>` : ''}</td></tr>
${n.decision_reason ? `<tr><th>Sebab</th><td>${esc(n.decision_reason)}</td></tr>` : ''}</table></div>`;

    if (n.status === 'rejected') {
      const dl = nom.appealDeadline(n, s);
      if (n.appeal_at) body += `<div class="card soft"><h2>Rayuan</h2><p>Dihantar pada ${esc(fmtDate(n.appeal_at))}.</p>
<p>${n.appeal_outcome === 'upheld' ? '<b>Keputusan: rayuan ditolak.</b>' : 'Sedang dipertimbangkan oleh Jawatankuasa Pemilihan.'}</p></div>`;
      else if (now() <= dl) body += `<div class="card soft"><h2>Buat rayuan</h2><p class="small">Tarikh akhir rayuan: <b>${esc(fmtDate(dl.toISOString()))}</b>.</p>
<form class="stack" method="post" action="/ruang-calon/rayuan"><textarea name="appeal" rows="4" required minlength="20" maxlength="3000"></textarea><button>Hantar rayuan</button></form></div>`;
    }
    if (['submitted', 'accepted'].includes(n.status) && settingsSvc.canWithdraw(s, now())) {
      body += `<details class="card"><summary>Tarik diri daripada pemilihan</summary>
<p class="small">Tarikh akhir: ${esc(fmtDate(s.withdraw_close_at))}. Tindakan ini muktamad.</p>
<form class="stack" method="post" action="/ruang-calon/tarik-diri"><label>Sebab (pilihan)<textarea name="reason" rows="2" maxlength="1000"></textarea></label>
<label class="consent"><input type="checkbox" name="confirm" required> Saya mengesahkan bahawa saya menarik diri.</label><button class="secondary">Tarik diri</button></form></details>`;
    }
    if (n.status === 'accepted') body += manifestoEditor(n, s, draftOverride);
    render(req, res, 'Ruang Calon', body, flash);
  }

  function manifestoEditor(n, s, override) {
    const m = manifesto.get(db, n.id);
    const d = override || m.draft;
    const pill = { pending: 'now', approved: 'ok', changes: 'warn', draft: '' }[m.status] ?? '';
    const photo = db.prepare("SELECT id FROM documents WHERE nomination_id = ? AND kind = 'gambar' ORDER BY id DESC LIMIT 1").get(n.id);
    const pendingPhoto = d.photo_doc_id;
    return `<div class="card"><h2>Manifesto</h2>
<p>Status: <span class="pill ${pill}">${esc(manifesto.STATUS_LABEL[m.status] || 'Belum ditulis')}</span>
${m.published && m.status !== 'approved' ? ' <span class="small muted">Versi yang diluluskan sebelum ini masih dipaparkan.</span>' : ''}</p>
${m.status === 'changes' && m.review_note ? `<div class="flash err">Ulasan JK: ${esc(m.review_note)}</div>` : ''}
<p class="small muted">Manifesto disemak oleh Jawatankuasa Pemilihan dalam masa ${esc(s.review_hours)} jam sebelum dipaparkan di halaman Kempen. Ia dipaparkan sehingga tempoh berkempen tamat. Pindaan selepas diluluskan akan disemak semula.</p>
<form class="stack" method="post" action="/ruang-calon/manifesto" enctype="multipart/form-data">
<label>Visi <span class="hint">maks ${manifesto.LIMITS.vision} aksara</span><input name="vision" maxlength="${manifesto.LIMITS.vision}" value="${esc(d.vision)}"></label>
${[0, 1, 2].map((i) => `<label>Fokus utama ${i + 1}<input name="focus${i + 1}" maxlength="${manifesto.LIMITS.focus}" value="${esc(d.focus[i] || '')}"></label>`).join('')}
<label>Manifesto penuh <span class="hint">maks ${manifesto.LIMITS.words} patah perkataan</span><textarea name="body" rows="12">${esc(d.body)}</textarea></label>
<div class="two"><label>Pautan video (pilihan)<input name="video_url" type="url" placeholder="https://" value="${esc(d.video_url)}"></label>
<label>Pautan media sosial (pilihan)<input name="social_url" type="url" placeholder="https://" value="${esc(d.social_url)}"></label></div>
<label>Dokumen manifesto PDF (pilihan, maks 5MB)<input type="file" name="pdf" accept="application/pdf"></label>
${d.pdf_doc_id ? '<label class="consent"><input type="checkbox" name="remove_pdf"> Buang PDF sedia ada</label>' : ''}
<div class="row">${photo ? `<img src="/foto/${photo.id}" alt="Gambar semasa" width="72" height="90" style="object-fit:cover;border-radius:10px">` : ''}
${pendingPhoto ? `<img src="/foto/${pendingPhoto}" alt="Gambar baharu" width="72" height="90" style="object-fit:cover;border-radius:10px;outline:3px solid var(--orange)"><span class="small muted">Gambar baharu menunggu semakan</span>` : ''}
<label style="flex:1">Tukar gambar profil (pilihan, JPG/PNG)<input type="file" name="gambar" accept="image/jpeg,image/png"></label></div>
<label class="consent"><input type="checkbox" name="ethics"> Saya mengaku manifesto ini benar, tidak mengandungi fitnah, serangan peribadi atau unsur perkauman dan agama, dan mematuhi Tatacara Pemilihan.</label>
<div class="row"><button name="action" value="save" class="secondary">Simpan draf</button><button name="action" value="submit">Hantar untuk semakan</button></div></form></div>`;
  }

  const candidateOnly = (req, res, next) => (req.candidate ? next() : res.redirect(303, '/ruang-calon?m=needlogin'));
  const candAction = (fn, flashCode) => (req, res) => {
    try { fn(req); res.redirect(303, `/ruang-calon?m=${typeof flashCode === 'function' ? flashCode(req) : flashCode}`); } catch (e) {
      if (!(e instanceof UserError)) throw e;
      candidatePage(req, res, { type: 'err', msg: e.message }, req.draftOverride);
    }
  };
  app.post('/ruang-calon/rayuan', candidateOnly, candAction((req) => nom.appeal(db, req.candidate.id, req.body?.appeal, S(), now()), 'appealed'));
  app.post('/ruang-calon/tarik-diri', candidateOnly, candAction((req) => {
    if (req.body?.confirm !== 'on') throw new UserError('Sila tandakan pengesahan untuk menarik diri.');
    nom.withdraw(db, req.candidate.id, req.body?.reason, S(), now());
  }, 'withdrawn'));
  app.post('/ruang-calon/manifesto', candidateOnly, withUploads([{ name: 'pdf', maxCount: 1 }, { name: 'gambar', maxCount: 1 }]), candAction((req) => {
    const b = req.body || {};
    req.draftOverride = { vision: b.vision || '', focus: [b.focus1, b.focus2, b.focus3].map((x) => x || ''), body: b.body || '', video_url: b.video_url || '', social_url: b.social_url || '' };
    if (req.uploadError) throw new UserError(req.uploadError);
    const n = nom.get(db, req.candidate.id);
    if (settingsSvc.campaignOver(S(), now())) throw new UserError('Tempoh berkempen telah tamat.');
    manifesto.save(db, n, b, firstFiles(req), b.action === 'submit' ? 'submit' : 'save', now());
  }, (req) => (req.body?.action === 'submit' ? 'sent' : 'saved')));

  app.post('/log-keluar', (req, res) => {
    if (req.sessionId) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
    auth.clearSessionCookie(res);
    res.redirect(303, '/?m=logout');
  });

  adminRoutes(app, ctx);

  app.use((req, res) => render(req, res, 'Tiada', '<div class="card"><h2>Halaman tidak dijumpai</h2><a href="/">Kembali ke utama</a></div>', null, 404));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).type('html').send('<p>Ralat sistem. Sila cuba lagi.</p>');
  });
  return app;
}

module.exports = { createApp };
