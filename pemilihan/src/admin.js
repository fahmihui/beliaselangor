// Panel Jawatankuasa Pemilihan (JK): review nominations, publish candidates,
// review manifestos, complaints, settings, public documents and JK accounts.
const auth = require('./auth');
const rules = require('./rules');
const files = require('./files');
const nom = require('./nominations');
const manifesto = require('./manifesto');
const settingsSvc = require('./settings');
const pii = require('./pii');
const { UserError } = require('./errors');
const { esc, fmtDate, toLocalInput, fromLocalInput } = require('./views');

function sendCsv(res, filename, rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  res.set('Cache-Control', 'no-store').type('text/csv').attachment(filename)
    .send('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
}

module.exports = function adminRoutes(app, { db, render, S, now, withUploads, firstFiles }) {
  const adminOnly = (req, res, next) => (req.admin ? next() : res.redirect(303, '/admin/log-masuk'));
  const tabs = (active) => `<div class="row" style="margin-bottom:14px">${[
    ['/admin', 'Pencalonan'], ['/admin/manifesto', 'Manifesto'], ['/admin/aduan', 'Aduan'], ['/admin/tetapan', 'Tetapan'],
    ['/admin/dokumen', 'Dokumen awam'], ['/admin/jk', 'Akaun JK'], ['/admin/log', 'Log audit'],
  ].map(([h, l]) => `<a class="btn small ${h === active ? '' : 'secondary'}" href="${h}">${l}</a>`).join('')}</div>`;
  // Runs fn; on UserError shows it on the given page, otherwise redirects with ?m=done.
  const act = (fn, back) => (req, res) => {
    try { fn(req); res.redirect(303, `${typeof back === 'function' ? back(req) : back}?m=done`); } catch (e) {
      if (!(e instanceof UserError)) throw e;
      render(req, res, 'Ralat', `<div class="card"><a href="${esc(typeof back === 'function' ? back(req) : back)}">Kembali</a></div>`, { type: 'err', msg: e.message }, 400);
    }
  };

  app.get('/admin/log-masuk', (req, res) => render(req, res, 'Log masuk JK', `<h1>Panel Jawatankuasa Pemilihan</h1>
<p class="lead">Portal ini terhad kepada Jawatankuasa Pemilihan buat masa ini.</p>
<div class="card" style="max-width:460px"><form class="stack" method="post" action="/admin/log-masuk">
<label>E-mel<input type="email" name="email" required autocomplete="username"></label>
<label>Kata laluan<input type="password" name="password" required autocomplete="current-password"></label><button>Log masuk</button></form></div>`));
  app.post('/admin/log-masuk', (req, res) => {
    try {
      const id = auth.login(db, 'admin', req.body?.email, req.body?.password);
      if (!id) throw new UserError('E-mel atau kata laluan salah.');
      auth.setSessionCookie(res, auth.createSession(db, 'admin', id), req.secure);
      res.redirect(303, '/admin');
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      render(req, res, 'Log masuk JK', '<div class="card"><a href="/admin/log-masuk">Cuba lagi</a></div>', { type: 'err', msg: e.message }, 401);
    }
  });

  // ----- Nominations list -----
  app.get('/admin', adminOnly, (req, res) => {
    const s = S();
    const status = nom.STATUS_LABEL[req.query.status] ? req.query.status : '';
    const rows = db.prepare(`SELECT n.*, (SELECT COUNT(*) FROM approvals a WHERE a.nomination_id = n.id) AS approvals,
        EXISTS(SELECT 1 FROM approvals a WHERE a.nomination_id = n.id AND a.admin_id = ?) AS mine
      FROM nominations n ${status ? 'WHERE n.status = ?' : ''} ORDER BY n.id`).all(...(status ? [req.admin.id, status] : [req.admin.id]));
    const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) c FROM nominations GROUP BY status').all().map((r) => [r.status, r.c]));
    const pub = s.candidates_published === '1';
    const pubBy = pub && s.candidates_published_by ? db.prepare('SELECT name FROM admins WHERE id = ?').get(Number(s.candidates_published_by)) : null;
    const accepted = counts.accepted || 0;
    const shown = db.prepare("SELECT COUNT(*) c FROM nominations WHERE status = 'accepted' AND display_approved_at IS NOT NULL").get().c;
    render(req, res, 'Panel JK', `<h1>Panel Jawatankuasa Pemilihan</h1>${tabs('/admin')}
<div class="grid">${Object.entries(nom.STATUS_LABEL).map(([k, l]) => `<a class="card" style="text-decoration:none;color:inherit" href="/admin?status=${k}"><div class="small muted">${esc(l)}</div><div style="font-size:30px;font-weight:900">${counts[k] || 0}</div></a>`).join('')}</div>
<div class="card soft"><h2>Paparan awam calon</h2>
<p>Halaman Calon dan manifesto di halaman Kempen ${pub ? `<b>DIPAPARKAN</b> kepada umum${pubBy ? ` oleh ${esc(pubBy.name)}` : ''} pada ${esc(fmtDate(s.candidates_published_at))}` : '<b>tersembunyi</b> daripada umum'}.
${shown} daripada ${accepted} calon yang diterima telah diluluskan untuk paparan. Hanya calon yang diluluskan dipaparkan.</p>
<div class="row"><form method="post" action="/admin/nombor"><button class="secondary">Jana nombor calon (ikut abjad)</button></form>
<form method="post" action="/admin/terbit"><input type="hidden" name="on" value="${pub ? '0' : '1'}"><button>${pub ? 'Sembunyikan senarai calon' : 'Terbitkan senarai calon'}</button></form>
<a class="btn secondary" href="/admin/eksport.csv">Muat turun CSV</a></div></div>
<div class="card"><h2>${status ? esc(nom.STATUS_LABEL[status]) : 'Semua pencalonan'} ${status ? '<a class="small" href="/admin">(semua)</a>' : ''}</h2>
<table><tr><th>Rujukan</th><th>Calon</th><th>Jawatan</th><th>Pertubuhan</th><th>Status</th><th>Paparan</th></tr>
${rows.map((n) => `<tr><td><a href="/admin/pencalonan/${n.id}">${esc(n.ref_no)}</a></td><td>${esc(n.name)}${n.ballot_no ? ` <span class="pill">No. ${n.ballot_no}</span>` : ''}</td>
<td>${esc(rules.POSITION[n.position]?.name)}</td><td class="small">${esc(rules.orgName(n.org))}</td>
<td><span class="small">${esc(nom.STATUS_LABEL[n.status])}</span>${n.status === 'submitted' ? `<div class="small muted">${n.approvals}/${esc(s.approvals_required)} AJK${n.mine ? ', termasuk anda' : ''}</div>` : ''}${n.appeal_at && !n.appeal_outcome ? ' <span class="pill warn">Rayuan</span>' : ''}</td>
<td>${n.display_approved_at ? '<span class="pill ok">Lulus</span>' : '<span class="small muted">Tidak</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Tiada pencalonan.</td></tr>'}</table></div>`);
  });

  app.get('/admin/pencalonan/:id', adminOnly, (req, res) => {
    const s = S();
    const n = nom.get(db, Number(req.params.id));
    if (!n) return render(req, res, 'Tiada', '<div class="card">Pencalonan tidak dijumpai.</div>', null, 404);
    const appr = nom.approvals(db, n.id);
    const docs = db.prepare('SELECT id, kind, title, size, created_at FROM documents WHERE nomination_id = ? ORDER BY id').all(n.id);
    const photo = docs.filter((d) => d.kind === 'gambar').pop();
    const mine = appr.some((a) => a.admin_id === req.admin.id);
    const kv = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    let actions = '';
    if (n.status === 'submitted') {
      actions += `<div class="card soft"><h2>Ulasan Jawatankuasa</h2><p>${appr.length} daripada ${esc(s.approvals_required)} AJK telah menerima.</p>
${mine ? '<p class="small muted">Anda telah menerima pencalonan ini.</p>' : `<form class="stack" method="post" action="/admin/pencalonan/${n.id}/terima">
<label>Ulasan (pilihan)<input name="note" maxlength="500"></label><button>Terima pencalonan</button></form>`}
<details style="margin-top:12px"><summary>Tolak pencalonan</summary><form class="stack" method="post" action="/admin/pencalonan/${n.id}/tolak">
<label>Sebab (dipaparkan kepada calon)<textarea name="reason" rows="3" required minlength="5"></textarea></label><button class="secondary">Tolak</button></form></details></div>`;
    }
    if (n.status === 'rejected' && n.appeal_at && !n.appeal_outcome) {
      actions += `<div class="card soft"><h2>Rayuan</h2><p class="small muted">Dihantar ${esc(fmtDate(n.appeal_at))}</p><p style="white-space:pre-wrap">${esc(n.appeal_text)}</p>
<div class="row"><form method="post" action="/admin/pencalonan/${n.id}/rayuan"><input type="hidden" name="outcome" value="reinstated"><button>Terima rayuan (semak semula)</button></form>
<form method="post" action="/admin/pencalonan/${n.id}/rayuan"><input type="hidden" name="outcome" value="upheld"><button class="secondary">Tolak rayuan</button></form></div></div>`;
    }
    if (n.status === 'accepted') {
      actions += `<div class="card soft"><h2>Paparan awam</h2><p>${n.display_approved_at ? `Diluluskan untuk paparan pada ${esc(fmtDate(n.display_approved_at))}.` : 'Belum diluluskan untuk paparan.'}</p>
<form method="post" action="/admin/pencalonan/${n.id}/paparan"><input type="hidden" name="on" value="${n.display_approved_at ? '0' : '1'}"><button${n.display_approved_at ? ' class="secondary"' : ''}>${n.display_approved_at ? 'Tarik balik paparan' : 'Luluskan paparan'}</button></form>
<details style="margin-top:12px"><summary>Batalkan pencalonan (langgar peraturan)</summary><form class="stack" method="post" action="/admin/pencalonan/${n.id}/batal">
<label>Sebab<textarea name="reason" rows="3" required minlength="5"></textarea></label><button class="secondary">Batalkan calon</button></form></details></div>`;
    }
    render(req, res, n.ref_no, `<p><a href="/admin">← Senarai pencalonan</a></p><h1>${esc(n.ref_no)}</h1>
<div class="split"><div><div class="card"><div class="row">${photo ? `<img src="/foto/${photo.id}" alt="" width="96" height="120" style="object-fit:cover;border-radius:10px">` : ''}
<div><h2>${esc(n.name)}</h2><div>${esc(rules.POSITION[n.position]?.name)}</div><span class="pill">${esc(nom.STATUS_LABEL[n.status])}</span></div></div>
<table>${kv('No. KP', esc(pii.maskIc(n.ic_last4)))}${kv('Tarikh lahir', `${esc(n.birth_date)} (${nom.ageOnVote(n.birth_date, s)} tahun pada hari pemilihan)`)}
${kv('Jantina', n.gender === 'L' ? 'Lelaki' : 'Perempuan')}${kv('Pertubuhan', `${esc(rules.orgName(n.org))}<br><span class="small">${esc(n.org_role)}</span>`)}
${kv('Pekerjaan', esc([n.occupation, n.employer].filter(Boolean).join(', ') || '-'))}${kv('Alamat', esc(n.address))}${kv('Telefon', esc(n.phone))}${kv('E-mel', esc(n.email))}
${kv('Pencadang', `${esc(n.pencadang_name)} (KP ${esc(pii.maskIc(n.pencadang_ic_last4))})<br><span class="small">${esc(rules.orgName(n.pencadang_org))}</span>`)}
${kv('Penyokong', `${esc(n.penyokong_name)} (KP ${esc(pii.maskIc(n.penyokong_ic_last4))})<br><span class="small">${esc(rules.orgName(n.penyokong_org))}</span>`)}
${kv('Dihantar', esc(fmtDate(n.created_at.includes('T') ? n.created_at : `${n.created_at.replace(' ', 'T')}Z`)))}
${n.decision_reason ? kv('Sebab keputusan', esc(n.decision_reason)) : ''}${n.withdraw_reason ? kv('Sebab tarik diri', esc(n.withdraw_reason)) : ''}</table></div>
<div class="card"><h2>Semakan automatik</h2><ul class="checks">${nom.autoChecks(n, s).map(([ok, l]) => `<li class="${ok ? 'y' : 'n'}">${esc(l)}</li>`).join('')}</ul>
<p class="small muted">Sahkan juga dokumen: salinan KP, status insolvensi, tandatangan dan cop pertubuhan, serta status yuran pertubuhan.</p></div></div>
<div>${actions}<div class="card"><h2>Dokumen</h2><ul>${docs.map((d) => `<li><a href="/admin/fail/${d.id}">${esc(d.title || d.kind)}</a> <span class="small muted">${Math.ceil(d.size / 1024)} KB</span></li>`).join('')}</ul></div>
<details class="card"><summary>Tetapkan semula kata laluan calon</summary><form class="stack" method="post" action="/admin/pencalonan/${n.id}/kata-laluan" style="margin-top:10px">
<label>Kata laluan sementara (beritahu calon secara terus)<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><button class="secondary small">Tetapkan</button></form></details>
<div class="card"><h2>AJK yang menerima</h2>${appr.length ? `<ul>${appr.map((a) => `<li>${esc(a.admin_name)} · <span class="small">${esc(fmtDate(a.created_at))}</span>${a.note ? `<div class="small muted">${esc(a.note)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Belum ada.</p>'}</div></div></div>`);
  });

  app.get('/admin/fail/:id', adminOnly, (req, res) => {
    const d = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(req.params.id));
    if (!d) return res.status(404).send('Tiada');
    nom.audit(db, req.admin.id, 'buka-fail', `${d.nomination_id ? nom.refNo(d.nomination_id) : 'awam'} ${d.kind}`);
    files.send(res, d);
  });

  const back = (req) => `/admin/pencalonan/${Number(req.params.id)}`;
  app.post('/admin/pencalonan/:id/terima', adminOnly, act((req) => nom.approve(db, Number(req.params.id), req.admin, req.body?.note, S(), now()), back));
  app.post('/admin/pencalonan/:id/tolak', adminOnly, act((req) => nom.reject(db, Number(req.params.id), req.admin, req.body?.reason, now()), back));
  app.post('/admin/pencalonan/:id/rayuan', adminOnly, act((req) => nom.resolveAppeal(db, Number(req.params.id), req.admin, req.body?.outcome), back));
  app.post('/admin/pencalonan/:id/batal', adminOnly, act((req) => nom.disqualify(db, Number(req.params.id), req.admin, req.body?.reason, now()), back));
  app.post('/admin/pencalonan/:id/paparan', adminOnly, act((req) => nom.setDisplay(db, Number(req.params.id), req.admin, req.body?.on === '1', now()), back));
  app.post('/admin/pencalonan/:id/kata-laluan', adminOnly, act((req) => {
    const n = nom.mustGet(db, Number(req.params.id));
    auth.checkPassword(req.body?.password);
    db.prepare('UPDATE nominations SET password_hash = ? WHERE id = ?').run(auth.hashPassword(req.body.password), n.id);
    db.prepare("DELETE FROM sessions WHERE kind = 'candidate' AND user_id = ?").run(n.id);
    nom.audit(db, req.admin.id, 'reset-kata-laluan', n.ref_no);
  }, back));
  app.post('/admin/nombor', adminOnly, act((req) => nom.assignNumbers(db, req.admin), '/admin'));
  app.post('/admin/terbit', adminOnly, act((req) => {
    const on = req.body?.on === '1';
    settingsSvc.setSettings(db, { candidates_published: on ? '1' : '0', candidates_published_by: String(req.admin.id), candidates_published_at: now().toISOString() });
    nom.audit(db, req.admin.id, on ? 'terbit-calon' : 'sembunyi-calon', '');
  }, '/admin'));
  app.get('/admin/eksport.csv', adminOnly, (req, res) => {
    const rows = db.prepare('SELECT * FROM nominations ORDER BY id').all();
    nom.audit(db, req.admin.id, 'eksport-csv', `${rows.length} baris`);
    sendCsv(res, 'pencalonan-pemilihan-mbs.csv', [
      ['Rujukan', 'Nama', 'Jawatan', 'Pertubuhan', 'Jawatan dalam pertubuhan', 'Telefon', 'E-mel', 'Status', 'No. calon', 'Paparan diluluskan', 'Dihantar'],
      ...rows.map((n) => [n.ref_no, n.name, rules.POSITION[n.position]?.name, rules.orgName(n.org), n.org_role, n.phone, n.email,
        nom.STATUS_LABEL[n.status], n.ballot_no, n.display_approved_at ? 'Ya' : 'Tidak', n.created_at]),
    ]);
  });

  // ----- Manifesto review -----
  app.get('/admin/manifesto', adminOnly, (req, res) => {
    const rows = db.prepare(`SELECT m.*, n.name, n.position, n.ref_no FROM manifestos m JOIN nominations n ON n.id = m.nomination_id
      WHERE n.status = 'accepted' ORDER BY (m.status = 'pending') DESC, m.submitted_at`).all();
    render(req, res, 'Manifesto', `<h1>Semakan manifesto</h1>${tabs('/admin/manifesto')}${rows.map((r) => {
      const m = manifesto.get(db, r.nomination_id);
      const d = m.draft;
      return `<div class="card"><div class="row"><h2 style="margin:0">${esc(r.name)}</h2><span class="small muted">${esc(r.ref_no)} · ${esc(rules.POSITION[r.position]?.name)}</span>
<span class="pill ${r.status === 'pending' ? 'now' : r.status === 'approved' ? 'ok' : ''}">${esc(manifesto.STATUS_LABEL[r.status])}</span></div>
${r.status === 'pending' ? `<p style="font-weight:700">“${esc(d.vision)}”</p><ul>${d.focus.filter(Boolean).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
<div style="white-space:pre-wrap;overflow-wrap:anywhere" class="small">${esc(d.body)}</div>
<p class="small">${d.video_url ? `Video: <a href="${esc(d.video_url)}" rel="noopener nofollow" target="_blank">${esc(d.video_url)}</a><br>` : ''}${d.social_url ? `Media sosial: <a href="${esc(d.social_url)}" rel="noopener nofollow" target="_blank">${esc(d.social_url)}</a><br>` : ''}
${d.pdf_doc_id ? `<a href="/admin/fail/${d.pdf_doc_id}">PDF manifesto</a><br>` : ''}${d.photo_doc_id ? `Gambar baharu:<br><img src="/foto/${d.photo_doc_id}" alt="" width="96" height="120" style="object-fit:cover;border-radius:10px">` : ''}</p>
<div class="row"><form method="post" action="/admin/manifesto/${r.nomination_id}/lulus"><button>Luluskan dan paparkan</button></form></div>
<form class="stack" method="post" action="/admin/manifesto/${r.nomination_id}/pinda" style="margin-top:10px"><label>Minta pindaan (ulasan kepada calon)<textarea name="note" rows="2" required minlength="5"></textarea></label><button class="secondary">Minta pindaan</button></form>`
    : `<p class="small muted">${r.reviewed_at ? `Disemak ${esc(fmtDate(r.reviewed_at))}` : 'Belum dihantar untuk semakan'}${r.published_at ? ` · Dipaparkan sejak ${esc(fmtDate(r.published_at))}` : ''}</p>`}</div>`;
    }).join('') || '<div class="card muted">Belum ada manifesto.</div>'}`);
  });
  app.post('/admin/manifesto/:id/lulus', adminOnly, act((req) => manifesto.approve(db, Number(req.params.id), req.admin, now()), '/admin/manifesto'));
  app.post('/admin/manifesto/:id/pinda', adminOnly, act((req) => manifesto.requestChanges(db, Number(req.params.id), req.admin, req.body?.note, now()), '/admin/manifesto'));

  // ----- Complaints -----
  app.get('/admin/aduan', adminOnly, (req, res) => {
    const rows = db.prepare(`SELECT c.*, n.name AS cand FROM complaints c LEFT JOIN nominations n ON n.id = c.nomination_id ORDER BY c.status, c.id DESC`).all();
    render(req, res, 'Aduan', `<h1>Aduan kempen</h1>${tabs('/admin/aduan')}${rows.map((c) => `<div class="card"><div class="row"><b>${esc(c.name)}</b><span class="small muted">${esc(c.contact)} · ${esc(c.created_at)}</span>
<span class="pill ${c.status === 'open' ? 'now' : 'ok'}">${c.status === 'open' ? 'Terbuka' : 'Selesai'}</span></div>
${c.cand ? `<p class="small">Calon: <a href="/admin/pencalonan/${c.nomination_id}">${esc(c.cand)}</a></p>` : ''}<p style="white-space:pre-wrap">${esc(c.details)}</p>
${c.status === 'open' ? `<form class="stack" method="post" action="/admin/aduan/${c.id}/tutup"><label>Keputusan / tindakan<input name="outcome" required maxlength="1000"></label><button class="small">Tutup aduan</button></form>` : `<p class="small">Keputusan: ${esc(c.outcome)}</p>`}</div>`).join('') || '<div class="card muted">Tiada aduan.</div>'}`);
  });
  app.post('/admin/aduan/:id/tutup', adminOnly, act((req) => {
    const outcome = String(req.body?.outcome || '').trim().slice(0, 1000);
    if (!outcome) throw new UserError('Sila isi keputusan.');
    db.prepare("UPDATE complaints SET status = 'closed', outcome = ? WHERE id = ?").run(outcome, Number(req.params.id));
    nom.audit(db, req.admin.id, 'tutup-aduan', String(req.params.id));
  }, '/admin/aduan'));

  // ----- Settings -----
  const DATE_LABELS = {
    taklimat_at: 'Taklimat', submit_open_at: 'Borang dibuka (cth. 10.00 pagi)', submit_close_at: 'Tarikh akhir hantar borang (cth. 5.00 petang)',
    announce_at: 'Pengumuman calon (7 hari sebelum mengundi)', withdraw_close_at: 'Tarikh akhir menarik diri (5.00 petang)',
    campaign_start_at: 'Kempen bermula', campaign_end_at: 'Kempen tamat (malam sebelum mengundi)', vote_at: 'Hari mengundi (Mesyuarat Agung)',
  };
  const TEXT_LABELS = {
    session_label: 'Sesi', agm_label: 'Teks tarikh pemilihan (jika tarikh belum ditetapkan)', agm_no: 'Mesyuarat Agung ke-', venue: 'Tempat',
    taklimat_mode: 'Kaedah taklimat', taklimat_link: 'Pautan taklimat (https://)', contact_name: 'Pertanyaan: nama', contact_phone: 'Pertanyaan: telefon',
    mt_ruling_ref: 'No. rujukan keputusan Majlis Tertinggi (Fasal 24.1)', approvals_required: 'Bilangan AJK untuk menerima pencalonan',
    min_birth_year: 'Tahun lahir minimum', review_hours: 'Tempoh semakan manifesto (jam)', appeal_hours: 'Tempoh rayuan (jam)',
  };
  app.get('/admin/tetapan', adminOnly, (req, res) => {
    const s = S();
    render(req, res, 'Tetapan', `<h1>Tetapan pemilihan</h1>${tabs('/admin/tetapan')}<form class="stack" method="post" action="/admin/tetapan">
<fieldset><legend>Tarikh dan masa (waktu Malaysia)</legend><div class="two">${Object.entries(DATE_LABELS).map(([k, l]) => `<label>${esc(l)}<input type="datetime-local" name="${k}" value="${esc(toLocalInput(s[k]))}"></label>`).join('')}</div></fieldset>
<fieldset><legend>Maklumat</legend><div class="two">${Object.entries(TEXT_LABELS).map(([k, l]) => `<label>${esc(l)}<input name="${k}" value="${esc(s[k])}"></label>`).join('')}</div></fieldset>
<button>Simpan tetapan</button></form>`);
  });
  app.post('/admin/tetapan', adminOnly, act((req) => {
    const b = req.body || {};
    const out = {};
    for (const k of Object.keys(DATE_LABELS)) {
      const iso = fromLocalInput(String(b[k] || ''));
      if (iso === null) throw new UserError(`${DATE_LABELS[k]}: tarikh tidak sah.`);
      out[k] = iso;
    }
    for (const k of Object.keys(TEXT_LABELS)) out[k] = String(b[k] ?? '').trim().slice(0, 300);
    if (out.taklimat_link && !/^https:\/\//.test(out.taklimat_link)) throw new UserError('Pautan taklimat mesti bermula dengan https://');
    if (!(Number(out.approvals_required) >= 1)) throw new UserError('Bilangan AJK mesti sekurang-kurangnya 1.');
    if (!/^\d{4}$/.test(out.min_birth_year)) throw new UserError('Tahun lahir minimum tidak sah.');
    for (const k of ['review_hours', 'appeal_hours']) if (!(Number(out[k]) > 0)) throw new UserError('Tempoh (jam) mesti nombor positif.');
    const order = ['submit_open_at', 'submit_close_at', 'announce_at', 'campaign_end_at', 'vote_at'].map((k) => out[k]).filter(Boolean);
    if (order.some((d, i) => i && new Date(d) < new Date(order[i - 1]))) throw new UserError('Susunan tarikh tidak betul: borang dibuka, tutup, pengumuman, kempen tamat, hari mengundi.');
    settingsSvc.setSettings(db, out);
    nom.audit(db, req.admin.id, 'tetapan', '');
  }, '/admin/tetapan'));

  // ----- Public documents (Perlembagaan, borang, syarat, tatacara) -----
  app.get('/admin/dokumen', adminOnly, (req, res) => {
    const docs = db.prepare("SELECT id, title, size FROM documents WHERE nomination_id IS NULL AND kind = 'public' ORDER BY id").all();
    render(req, res, 'Dokumen awam', `<h1>Dokumen awam</h1>${tabs('/admin/dokumen')}
<div class="card"><p class="small muted">Dipaparkan di halaman Taklimat untuk dimuat turun.</p><ul>${docs.map((d) => `<li><a href="/dokumen/${d.id}">${esc(d.title)}</a> <span class="small muted">${Math.ceil(d.size / 1024)} KB</span>
<form method="post" action="/admin/dokumen/${d.id}/padam" style="display:inline"><button class="secondary small">Padam</button></form></li>`).join('') || '<li class="muted">Tiada dokumen.</li>'}</ul></div>
<div class="card"><form class="stack" method="post" action="/admin/dokumen" enctype="multipart/form-data">
<label>Tajuk<input name="title" required maxlength="160" placeholder="cth. Perlembagaan MBS"></label>
<label>Fail (PDF, JPG atau PNG, maks 5MB)<input type="file" name="file" required accept="application/pdf,image/jpeg,image/png"></label><button>Muat naik</button></form></div>`);
  });
  app.post('/admin/dokumen', adminOnly, withUploads([{ name: 'file', maxCount: 1 }]), act((req) => {
    if (req.uploadError) throw new UserError(req.uploadError);
    const title = String(req.body?.title || '').trim().slice(0, 160);
    if (!title) throw new UserError('Sila isi tajuk.');
    const file = firstFiles(req).file;
    files.store(db, { kind: 'public', title, file, mime: files.check(file, 'Fail', files.DOCS) });
    nom.audit(db, req.admin.id, 'muat-naik-dokumen', title);
  }, '/admin/dokumen'));
  app.post('/admin/dokumen/:id/padam', adminOnly, act((req) => {
    db.prepare("DELETE FROM documents WHERE id = ? AND nomination_id IS NULL AND kind = 'public'").run(Number(req.params.id));
    nom.audit(db, req.admin.id, 'padam-dokumen', String(req.params.id));
  }, '/admin/dokumen'));

  // ----- JK accounts -----
  app.get('/admin/jk', adminOnly, (req, res) => {
    const rows = db.prepare('SELECT id, name, email, active FROM admins ORDER BY id').all();
    render(req, res, 'Akaun JK', `<h1>Akaun Jawatankuasa Pemilihan</h1>${tabs('/admin/jk')}
<div class="card"><table><tr><th>Nama</th><th>E-mel</th><th></th></tr>${rows.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.email)}</td>
<td>${a.active ? (a.id === req.admin.id ? '<span class="small muted">Anda</span>' : `<form method="post" action="/admin/jk/${a.id}/nyahaktif"><button class="secondary small">Nyahaktif</button></form>`) : '<span class="small muted">Tidak aktif</span>'}</td></tr>`).join('')}</table></div>
<div class="card"><h2>Tambah AJK</h2><form class="stack" method="post" action="/admin/jk"><div class="two"><label>Nama<input name="name" required></label><label>E-mel<input type="email" name="email" required></label></div>
<label>Kata laluan sementara<input type="password" name="password" minlength="8" required autocomplete="new-password"></label><button>Tambah</button></form></div>`);
  });
  app.post('/admin/jk', adminOnly, act((req) => {
    auth.createAdmin(db, req.body || {});
    nom.audit(db, req.admin.id, 'tambah-jk', auth.normEmail(req.body?.email));
  }, '/admin/jk'));
  app.post('/admin/jk/:id/nyahaktif', adminOnly, act((req) => {
    const id = Number(req.params.id);
    if (id === req.admin.id) throw new UserError('Anda tidak boleh menyahaktifkan akaun sendiri.');
    db.prepare('UPDATE admins SET active = 0 WHERE id = ?').run(id);
    db.prepare("DELETE FROM sessions WHERE kind = 'admin' AND user_id = ?").run(id);
    nom.audit(db, req.admin.id, 'nyahaktif-jk', String(id));
  }, '/admin/jk'));

  app.get('/admin/log', adminOnly, (req, res) => {
    const rows = db.prepare('SELECT l.*, a.name FROM audit_log l LEFT JOIN admins a ON a.id = l.admin_id ORDER BY l.id DESC LIMIT 500').all();
    render(req, res, 'Log audit', `<h1>Log audit</h1>${tabs('/admin/log')}<div class="card"><table><tr><th>Masa (UTC)</th><th>Oleh</th><th>Tindakan</th><th>Butiran</th></tr>
${rows.map((r) => `<tr><td class="small">${esc(r.created_at)}</td><td>${esc(r.name || 'Calon')}</td><td>${esc(r.action)}</td><td class="small">${esc(r.detail)}</td></tr>`).join('')}</table></div>`);
  });
};
