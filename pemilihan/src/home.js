// Home page (/) and the login page.
// Before login (while the portal is locked) "/" is just the JK login page.
// After login "/" is a landing page that explains the portal's workflow
// (aliran kerja) and features (ciri-ciri), then the schedule.
const rules = require('./rules');
const settingsSvc = require('./settings');
const { esc, fmtDate } = require('./views');

function loginBody({ s, action = '/admin/log-masuk' }) {
  return `<div class="auth">
<section class="auth-brand">
<img src="/logo-mbs.png" alt="Logo Majlis Belia Negeri Selangor" width="88" height="88">
<p class="eyebrow">Portal Pemilihan · ${esc(s.session_label)}</p>
<h1>Pemilihan Majlis Belia Negeri Selangor</h1>
<p class="auth-tag">Belia Selangor Teguh &amp; Mara Bersama</p>
<ul class="auth-points">
<li>Pencalonan, semakan dan pengesahan calon dalam satu sistem</li>
<li>Manifesto calon disemak sebelum diterbitkan</li>
<li>Data peribadi calon disulitkan dan setiap tindakan direkodkan</li>
</ul>
<div class="stripe" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
</section>
<section class="auth-form">
<div class="card">
<p class="eyebrow">Akses terhad</p>
<h2>Log masuk</h2>
<p class="small muted" style="margin:0 0 16px">Portal ini sulit dan terhad kepada Jawatankuasa Pemilihan buat masa ini.</p>
<form class="stack" method="post" action="${esc(action)}">
<label>E-mel<input type="email" name="email" required autocomplete="username" placeholder="nama@beliaselangor.com"></label>
<label>Kata laluan<input type="password" name="password" required autocomplete="current-password"></label>
<button class="block">Log masuk</button></form>
<p class="small muted" style="margin:14px 0 0">Terlupa kata laluan? Hubungi urus setia pemilihan, ${esc(s.contact_name)} (<a href="tel:${esc(String(s.contact_phone || '').replace(/\s/g, ''))}">${esc(s.contact_phone)}</a>).</p>
</div>
</section>
</div>`;
}

// Which workflow step is happening now, from the stage dates.
function currentStep(s, now) {
  const st = settingsSvc.stages(s, now);
  const active = Object.fromEntries(st.map((x) => [x.key, x.status]));
  if (s.vote_at && now >= new Date(s.vote_at)) return 7;
  if (active.kempen === 'active') return 6;
  if (active.calon === 'active') return 5;
  if (s.submit_close_at && now >= new Date(s.submit_close_at)) return 4;
  if (active.hantar === 'active') return 3;
  if (active.taklimat === 'active') return 2;
  return 1;
}

function landingBody({ s, admin, now }) {
  const step = currentStep(s, now);
  const jk = (href) => (admin ? href : null);
  const flow = [
    { who: 'JK', title: 'Persediaan', text: 'Jawatankuasa Pemilihan menetapkan tarikh setiap peringkat, memuat naik dokumen rasmi dan membuka portal.', when: '', whenLabel: 'Sebelum taklimat', href: jk('/admin/tetapan'), link: 'Tetapan' },
    { who: 'Bakal calon', title: 'Taklimat & semak kelayakan', text: 'Hadir taklimat, baca syarat pencalonan, muat turun borang dan semak kelayakan secara segera.', when: s.taklimat_at, href: '/taklimat', link: 'Taklimat' },
    { who: 'Calon', title: 'Hantar borang pencalonan', text: 'Isi borang dalam talian bersama 7 dokumen sokongan. Calon terima nombor rujukan dan akaun Ruang Calon.', when: s.submit_open_at, href: '/hantar', link: 'Hantar Borang' },
    { who: 'JK', title: 'Semakan & pengesahan', text: `Setiap pencalonan disahkan oleh ${esc(s.approvals_required)} AJK. Calon yang ditolak boleh membuat rayuan dalam ${esc(s.appeal_hours)} jam.`, when: s.submit_close_at, href: jk('/admin'), link: 'Panel JK' },
    { who: 'JK', title: 'Pengumuman calon bertanding', text: 'Nombor calon diberi mengikut abjad bagi setiap jawatan. Senarai diterbitkan selepas JK meluluskan paparan.', when: s.announce_at, href: '/calon', link: 'Calon' },
    { who: 'Calon', title: 'Manifesto & kempen', text: 'Calon menulis manifesto di Ruang Calon. JK menyemak sebelum diterbitkan. Orang ramai boleh membuat aduan kempen.', when: s.campaign_start_at, href: '/kempen', link: 'Kempen' },
    { who: 'Perwakilan', title: 'Hari mengundi', text: `Pengundian diadakan semasa Mesyuarat Agung Tahunan ${esc(s.agm_no)} oleh perwakilan yang layak.`, when: s.vote_at, whenLabel: s.vote_at ? '' : s.agm_label },
  ];
  const features = [
    ['01', 'Semakan kelayakan segera', 'Bakal calon menyemak umur, pertubuhan, kewarganegaraan dan status insolvensi sebelum mengisi borang.'],
    ['02', 'Borang pencalonan dalam talian', 'Maklumat calon, pencadang dan penyokong serta dokumen sokongan dihantar sekali gus, dengan semakan syarat automatik.'],
    ['03', 'Ruang Calon', 'Calon log masuk untuk menyemak status, membuat rayuan, menarik diri dan menulis manifesto.'],
    ['04', 'Pengesahan berbilang AJK', `Pencalonan diterima hanya selepas ${esc(s.approvals_required)} AJK Jawatankuasa Pemilihan mengesahkannya.`],
    ['05', 'Paparan calon terkawal', 'Senarai calon dan manifesto hanya dipaparkan selepas diluluskan dan diterbitkan oleh JK.'],
    ['06', 'Aduan kempen', 'Sesiapa boleh menghantar aduan pelanggaran kempen terus kepada Jawatankuasa Pemilihan.'],
    ['07', 'Privasi & log audit', 'No. kad pengenalan, telefon dan alamat disulitkan. Setiap tindakan JK direkodkan dalam log audit.'],
    ['08', 'Laporan & eksport', 'JK boleh mengeksport senarai pencalonan ke CSV untuk mesyuarat dan rekod.'],
  ];
  const timeline = [
    ['Taklimat pencalonan', s.taklimat_at],
    ['Borang dibuka', s.submit_open_at],
    ['Tarikh akhir hantar borang', s.submit_close_at],
    ['Pengumuman calon bertanding', s.announce_at],
    ['Tarikh akhir menarik diri', s.withdraw_close_at],
    ['Tempoh berkempen bermula', s.campaign_start_at],
    ['Tempoh berkempen tamat', s.campaign_end_at],
  ];
  const dateOf = (f) => (f.when ? fmtDate(f.when, false) : f.whenLabel || 'Tarikh akan dimaklumkan');
  return `
<section class="card hero landing">
<div><p class="eyebrow">Mesyuarat Agung Tahunan MBS ${esc(s.agm_no)}</p>
<h1>Portal Pemilihan MBS ${esc(s.session_label)}</h1>
${admin ? `<p class="hello">Selamat datang, <b>${esc(admin.name)}</b>.</p>` : ''}
<p style="margin:0 0 18px;max-width:620px">Portal ini menguruskan pemilihan kepimpinan Majlis Belia Negeri Selangor dari taklimat pencalonan hingga hari mengundi. Berikut aliran kerja dan ciri-ciri utamanya.</p>
<div class="row">${admin ? '<a class="btn" href="/admin">Buka Panel JK</a>' : '<a class="btn" href="/taklimat">Semak syarat &amp; taklimat</a>'}<a class="btn secondary" href="#aliran-kerja">Lihat aliran kerja</a></div></div>
<div class="hero-stat"><span>Hari mengundi</span><b>${esc(s.vote_at ? fmtDate(s.vote_at, false) : s.agm_label)}</b>${s.venue ? `<small>${esc(s.venue)}</small>` : ''}
<span style="margin-top:12px">Peringkat semasa</span><b>${step}. ${esc(flow[step - 1].title)}</b></div>
</section>

<section id="aliran-kerja">
<p class="eyebrow">Aliran kerja</p><h2 class="sec">Tujuh langkah pemilihan</h2>
<ol class="flow">${flow.map((f, i) => {
    const n = i + 1;
    const cls = n < step ? 'done' : n === step ? 'now' : '';
    return `<li class="${cls}"><div class="dot">${n}</div><div class="fbody">
<div class="row" style="gap:8px"><span class="who">${esc(f.who)}</span>${n === step ? '<span class="pill now">Sedang berlangsung</span>' : n < step ? '<span class="pill ok">Selesai</span>' : ''}</div>
<h3>${esc(f.title)}</h3><p>${f.text}</p>
<div class="small muted">${esc(dateOf(f))}${f.href ? ` · <a href="${f.href}">${esc(f.link)} →</a>` : ''}</div></div></li>`;
  }).join('')}</ol>
</section>

<section>
<p class="eyebrow">Ciri-ciri portal</p><h2 class="sec">Apa yang portal ini lakukan</h2>
<div class="features">${features.map(([n, t, d]) => `<div class="card feat"><span class="fno">${n}</span><h3>${esc(t)}</h3><p>${d}</p></div>`).join('')}</div>
</section>

<section class="split">
<div class="card"><h2>Jadual</h2><ol class="timeline">${timeline.map(([l, d]) => `<li><b>${esc(l)}</b><span>${esc(fmtDate(d))}</span></li>`).join('')}
<li><b>Hari mengundi</b><span>${s.vote_at ? esc(fmtDate(s.vote_at)) : esc(s.agm_label)}</span></li></ol></div>
<div class="card"><h2>Jawatan dipertandingkan</h2><table>${rules.POSITIONS.map((p) => `<tr><td>${esc(p.name)}</td><td style="text-align:right"><b>${p.seats}</b> kerusi</td></tr>`).join('')}</table>
<p class="small muted">Pencalonan disahkan oleh Jawatankuasa Pemilihan sebelum Mesyuarat Agung, berdasarkan keputusan Majlis Tertinggi di bawah Fasal 24.1 Perlembagaan MBS (${esc(s.mt_ruling_ref)}). Pengundian diadakan pada hari Mesyuarat Agung.</p></div>
</section>`;
}

module.exports = { loginBody, landingBody, currentStep };
