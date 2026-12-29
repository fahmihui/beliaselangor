const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const auth = require('./auth');
const svc = require('./programs');
const shortcode = require('./shortcode');
const members = require('./members');
const pii = require('./pii');
const PRIVACY_NOTICE = require('./privacy');
const forum = require('./forum');
const moderation = require('./moderation');
const rewards = require('./rewards');
const board = require('./leaderboard');
const rules = require('./points-rules');
const { currentToken, issueTicket, verifyToken, WINDOW_SECONDS } = require('./checkin');
const { esc, linkify, fmtDate, layout, programCard, audiencePill, initials } = require('./views');
const avatars = require('./avatars');
const sso = require('./sso');
const mediators = require('./mediators');
const referral = require('./referral');
const notify = require('./notify');
const pwreset = require('./password-reset');
const everify = require('./email-verify');
const home = require('./home');
const buletin = require('./newsletter');
const perayaan = require('./perayaan');
const agents = require('./agents');
const certs = require('./certificates');

// Fixed flash messages, picked by code in the query string, so the URL can't
// be used to put arbitrary text on our page.
const FLASH = {
  registered: ['ok', 'Pendaftaran berjaya. Jumpa anda di program!'],
  cancelled: ['ok', 'Pendaftaran dibatalkan.'],
  welcome: ['ok', 'Akaun anda telah dicipta.'],
  welcomeverify: ['ok', 'Akaun anda telah dicipta. Kami telah menghantar pautan pengesahan ke e-mel anda. Sila buka e-mel itu dan sahkan.'],
  guardian: ['ok', 'Terima kasih. Persetujuan ibu, bapa atau penjaga telah direkodkan.'],
  verified: ['ok', 'E-mel anda telah disahkan.'],
  verifysent: ['ok', 'Pautan pengesahan telah dihantar. Semak peti masuk dan folder Spam.'],
  created: ['ok', 'Program telah dicipta.'],
  updated: ['ok', 'Program telah dikemas kini.'],
  marked: ['ok', 'Kehadiran direkodkan.'],
  added: ['ok', 'Peserta ditambah dan ditanda hadir. Mata program sudah diberi.'],
  addnone: ['err', 'Tiada ahli dipilih. Tick nama ahli dahulu.'],
  invited: ['ok', 'Jemputan disimpan. Ahli yang dijemput kini boleh melihat dan mendaftar program ini.'],
  uninvited: ['ok', 'Jemputan dibatalkan.'],
  profile: ['ok', 'Profil anda telah dikemas kini.'],
  deleted: ['ok', 'Akaun anda telah dipadam.'],
  needprofile: ['err', 'Sila lengkapkan profil anda sebelum mendaftar program.'],
  needprofileforum: ['err', 'Sila lengkapkan profil anda sebelum menulis di forum.'],
  posted: ['ok', 'Hantaran anda telah disemak dan dipaparkan.'],
  pendingpost: ['ok', 'Hantaran anda sedang disemak dan akan dipaparkan selepas lulus.'],
  heldpost: ['err', 'Hantaran anda ditahan untuk semakan urus setia kerana mungkin melanggar garis panduan forum.'],
  reported: ['ok', 'Terima kasih. Laporan anda telah dihantar kepada urus setia.'],
  moderated: ['ok', 'Keputusan disimpan.'],
  proposed: ['ok', 'Cadangan inisiatif dihantar. Urus setia MBS akan menilainya.'],
  joined: ['ok', 'Anda kini ahli pasukan inisiatif ini.'],
  password: ['ok', 'Kata laluan anda telah ditukar. Peranti lain telah dilog keluar.'],
  reset: ['ok', 'Kata laluan baru disimpan. Sila log masuk dengan kata laluan baru anda.'],
  appointed: ['ok', 'Mediator telah dilantik.'],
  unappointed: ['ok', 'Lantikan Mediator telah ditarik balik.'],
  bsaved: ['ok', 'Buletin disimpan.'],
  btest: ['ok', 'E-mel ujian telah dihantar. Semak peti masuk (dan folder spam).'],
  btestbad: ['err', 'Alamat e-mel ujian tidak sah.'],
  bqueued: ['ok', 'Buletin sedang dihantar kepada ahli. Kemajuan dipaparkan di bawah.'],
  bnews: ['ok', 'Senarai berita dikemas kini daripada beliaselangor.com.'],
  bnewsfail: ['err', 'Berita dari beliaselangor.com tidak dapat dimuatkan. Cuba lagi sebentar.'],
  bdeleted: ['ok', 'Draf buletin dipadam.'],
  signeradded: ['ok', 'Tandatangan disimpan. Buka contoh e-sijil untuk menyemaknya.'],
  signerremoved: ['ok', 'Tandatangan dipadam.'],
  certchanged: ['ok', 'E-sijil dikemas kini.'],
  bexists: ['err', 'Buletin untuk bulan itu sudah ada.'],
  bnomail: ['err', 'E-mel sua@ belum disambung. Tambah NEWSLETTER_SMTP_USER dan NEWSLETTER_SMTP_PASS di hPanel dahulu.'],
};

function safeNext(n) {
  return typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : '/program';
}

// Datetime-local inputs carry no zone. ASSUMPTION: organisers enter Malaysia time.
function myt(local) {
  return local ? `${local}${local.length === 16 ? ':00' : ''}+08:00` : '';
}

// CSV that opens cleanly in Excel: BOM for UTF-8, and formula-looking cells
// prefixed so Excel doesn't execute them.
function sendCsv(res, filename, rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  res.set('Cache-Control', 'no-store').type('text/csv').attachment(filename)
    .send('\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
}

// moderator: function that checks a post (src/moderation.js); tests pass a fake.
// sweepMs: how often to retry posts whose AI check could not run (0 = off).
// notifier: sends password-reset e-mails / WhatsApp codes (src/notify.js); tests pass a fake.
function createApp(db, {
  adminEmail = process.env.ADMIN_EMAIL, baseUrl = process.env.BASE_URL,
  moderator = moderation.moderate, sweepMs = 0,
  notifier = {
    email: notify.emailConfigured(), whatsapp: notify.whatsappConfigured(),
    sendEmail: notify.sendEmail, sendWhatsAppCode: notify.sendWhatsAppCode,
  },
  // Buletin Bulanan mailbox (sua@) and the Berita source; tests pass fakes.
  newsletterMailer = {
    configured: notify.newsletterConfigured(), from: notify.newsletterFrom(), send: notify.sendNewsletterEmail,
    dailyLimit: Number(process.env.NEWSLETTER_DAILY_LIMIT) || 90,
  },
  fetchBerita = buletin.fetchBerita,
} = {}) {
  if (sweepMs > 0) {
    setInterval(() => forum.sweepPending(db, moderator).catch((e) => console.error('[forum] sweep failed', e)), sweepMs).unref();
  }
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.static(require('node:path').join(__dirname, '..', 'public'), { maxAge: '7d' }));
  // The portal's public address, for links read by search engines and AI agents.
  const site = (baseUrl || agents.DEFAULT_URL).replace(/\/+$/, '');
  agents.mount(app, db, { site, express });
  app.use(express.urlencoded({ extended: false }));
  app.use(auth.sessionMiddleware(db));
  // member.mediator = the MBS Daerah a non-admin may run programs for, or null.
  app.use((req, res, next) => {
    if (req.member) req.member.mediator = req.member.role === 'admin' ? null : mediators.districtFor(db, req.member.id);
    next();
  });

  const GATE_BANNER = {
    umur: `Keahlian Portal Ahli MBS dibuka untuk umur ${members.MIN_AGE} tahun ke atas. <a href="/persetujuan-penjaga">Maklumat lanjut</a>`,
    penjaga: 'Anda berumur bawah 18 tahun. <a href="/persetujuan-penjaga">Sahkan persetujuan ibu, bapa atau penjaga</a> untuk mendaftar program dan menulis di forum.',
    emel: 'Sila sahkan e-mel anda untuk mendaftar program dan menulis di forum. <a href="/sahkan-e-mel">Hantar semula pautan atau tukar e-mel</a>',
  };
  const render = (req, res, title, body, flash, status = 200) => {
    let f = flash || (FLASH[req.query.m] && { type: FLASH[req.query.m][0], msg: FLASH[req.query.m][1] });
    if (!f && req.member && !members.isProfileComplete(req.member) && !req.path.startsWith('/profil')) {
      body = `<div class="flash ok">Profil anda belum lengkap. <a href="/profil">Lengkapkan profil</a> untuk mendaftar program.</div>${body}`;
    } else if (!f && req.member && GATE_BANNER[members.gate(req.member)] && !/^\/(persetujuan-penjaga|sahkan-e-mel)/.test(req.path)) {
      body = `<div class="flash ok">${GATE_BANNER[members.gate(req.member)]}</div>${body}`;
    } else if (!f && req.member && req.member.role === 'member' && !req.member.referral_source && !req.path.startsWith('/profil')) {
      // Members who joined before the question existed: ask them once.
      body = `<div class="flash ok">Soalan baru dalam profil: <b>Siapa perkenalkan MBS kepada anda?</b> <a href="/profil#perkenalan">Jawab sekarang</a></div>${body}`;
    }
    res.status(status).type('html').send(layout({ title, member: req.member, flash: f, body, head: status === 200 ? res.locals.head : undefined }));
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
  // Superadmin = role 'admin' (Urus Setia MBS). Staff = superadmin or a Mediator MBS Daerah.
  const isSuper = (req) => req.member?.role === 'admin';
  const requireStaff = (req, res, next) =>
    isSuper(req) || req.member?.mediator ? next() : render(req, res, 'Tiada akses', '<p>Halaman ini untuk pentadbir sahaja.</p>', null, 403);
  const requireSuper = (req, res, next) =>
    isSuper(req) ? next() : render(req, res, 'Tiada akses', '<p>Halaman ini untuk Admin sahaja.</p>', null, 403);
  // A daerah mediator manages only that daerah's programs; a negeri mediator (id null) manages all programs.
  const canManage = (req, p) => isSuper(req) || (!!req.member?.mediator && (req.member.mediator.id === null || p.district_id === req.member.mediator.id));
  const origin = (req) => baseUrl || `${req.protocol}://${req.get('host')}`;

  app.get('/', (req, res) => res.set('Link', agents.linkHeader('/program')).redirect('/program'));

  // ---------- Accounts and member profile ----------
  const ref = members.referenceData(db);
  const opt = (value, label, current) => `<option value="${esc(value)}"${String(current ?? '') === String(value) ? ' selected' : ''}>${esc(label)}</option>`;

  // Profile fields shared by sign-up and "Kemas kini profil".
  // v: submitted values or the stored profile (codes, not ids).
  const GUARDIAN_TEXT = 'Ibu, bapa atau penjaga saya bersetuju saya menjadi ahli Portal Ahli MBS dan bersetuju MBS memproses data peribadi saya mengikut <a href="/privasi" target="_blank">Notis Privasi</a>.';
  const guardianTick = (v = {}, hidden = false) => `<label class="consent" id="guardian"${hidden ? ' hidden' : ''}><input type="checkbox" name="guardian" value="1"${hidden ? '' : ' required'}${v.guardian ? ' checked' : ''}>
<span><b>Bawah 18 tahun:</b> ${GUARDIAN_TEXT}</span></label>`;
  const isMinorIc = (raw) => {
    const ic = pii.normalizeIc(raw), birth = ic && pii.icBirthDate(ic);
    return !!birth && members.ageToday(birth) < members.ADULT_AGE;
  };
  const profileFields = (v, { signup = false, icMasked = null, needConsent = false } = {}) => {
    const chosen = new Set([].concat(v.interests ?? []).map((i) => (typeof i === 'string' ? i : i.code)));
    const aff = v.affiliate ?? '';
    return `<fieldset><legend>Maklumat peribadi</legend>
<label>Nama penuh (seperti dalam MyKad)<input name="name" required maxlength="120" value="${esc(v.name)}" autocomplete="name"></label>
${icMasked
    ? `<label>No. MyKad<input value="${esc(icMasked)}" disabled><span class="hint">No. IC tidak boleh diubah sendiri. Hubungi urus setia MBS jika tersilap.</span></label>`
    : `<label>No. MyKad<input name="ic" required inputmode="numeric" placeholder="010203-10-1234" pattern="[0-9\\- ]{12,14}" value="${esc(v.ic)}" autocomplete="off">
<span class="hint">Untuk mengesahkan keahlian dan umur (${members.MIN_AGE} tahun ke atas). Disimpan secara tersulit.</span></label>
${guardianTick(v, !isMinorIc(v.ic))}`}
<div class="two"><label>Jantina<select name="gender" required>${opt('', 'Pilih', v.gender)}${ref.genders.map(([c, n]) => opt(c, n, v.gender)).join('')}</select></label>
<label>No. telefon (WhatsApp)<input name="phone" inputmode="tel" maxlength="30" placeholder="012-345 6789" value="${esc(v.phone)}" autocomplete="tel"><span class="muted small" style="font-weight:400">Untuk set semula kata laluan melalui WhatsApp jika anda terlupa.</span></label></div>
<label>Kaum (pilihan)<select name="race">${opt('', 'Tidak dinyatakan', v.race)}${ref.races.map(([c, n]) => opt(c, n, v.race)).join('')}</select>
<span class="hint">Untuk statistik komposisi ahli sahaja. Urus setia hanya melihat jumlah dan peratusan, bukan jawapan anda.</span></label>
</fieldset>
<fieldset><legend>Keahlian MBS</legend>
<label>Daerah<select name="district" required>${opt('', 'Pilih daerah', v.district)}${ref.districts.map((d) => opt(d.code, d.name, v.district)).join('')}</select></label>
<label>Badan gabungan / bersekutu<select name="affiliate" id="aff">${opt('', 'Tiada (ahli individu)', aff)}
<optgroup label="Ahli Gabungan">${ref.affiliates.filter((a) => a.kind === 'gabungan').map((a) => opt(a.code, a.name, aff)).join('')}</optgroup>
<optgroup label="Badan Bersekutu">${ref.affiliates.filter((a) => a.kind === 'bersekutu').map((a) => opt(a.code, a.name, aff)).join('')}</optgroup>
${opt('lain', 'Lain-lain (nyatakan)', aff)}</select></label>
<label id="aff-other"${aff === 'lain' ? '' : ' hidden'}>Nama badan<input name="affiliate_other" maxlength="120" value="${esc(v.affiliate_other)}"></label>
</fieldset>
${positionFields(v)}
<fieldset><legend>Maklumat pendidikan</legend>
<label>Tahap pendidikan tertinggi / semasa<select name="education_level">${opt('', 'Pilih', v.education_level)}${ref.educationLevels.map(([c, n]) => opt(c, n, v.education_level)).join('')}</select></label>
<div class="two"><label>Institusi / sekolah<input name="institution" maxlength="120" value="${esc(v.institution)}"></label>
<label>Bidang pengajian<input name="field_of_study" maxlength="120" value="${esc(v.field_of_study)}"></label></div>
</fieldset>
<fieldset><legend>Minat &amp; kecenderungan</legend><p class="hint" style="margin:0 0 8px">Pilih seberapa banyak. Kami gunakan untuk mencadangkan program yang sesuai.</p>
<div class="chips">${ref.interests.map((i) => `<label class="chip"><input type="checkbox" name="interests" value="${esc(i.code)}"${chosen.has(i.code) ? ' checked' : ''}><span>${esc(i.name)}</span></label>`).join('')}</div>
</fieldset>
${referralFields(v, { signup })}
${signup || needConsent ? `<label class="consent"><input type="checkbox" name="consent" value="1" required${v.consent ? ' checked' : ''}>
<span>Saya telah membaca <a href="/privasi" target="_blank">Notis Privasi</a> dan bersetuju MBS memproses data peribadi saya bagi tujuan yang dinyatakan.</span></label>` : ''}
<script>(function(){var ic=document.querySelector('input[name=ic]'),gd=document.getElementById('guardian');
if(ic&&gd)ic.oninput=function(){var d=ic.value.replace(/\\D/g,''),m=false;if(d.length>=6){var n=new Date(Date.now()+288e5),y=2000+ +d.slice(0,2);if(y>n.getUTCFullYear())y-=100;
m=(n.getUTCFullYear()-y)*1e4+(n.getUTCMonth()+1)*100+n.getUTCDate()-(+d.slice(2,6))<${members.ADULT_AGE}e4}gd.hidden=!m;gd.querySelector('input').required=m};
var s=document.getElementById('aff'),o=document.getElementById('aff-other');if(s)s.onchange=function(){o.hidden=s.value!=='lain'};
var rows=document.getElementById('pos-rows');document.querySelectorAll('input[name=has_position]').forEach(function(r){r.onchange=function(){rows.hidden=!document.getElementById('pos-ya').checked}});
document.querySelectorAll('[data-other]').forEach(function(sel){var t=document.getElementById(sel.dataset.other);sel.onchange=function(){t.hidden=sel.value!=='lain'}});
var rs=document.getElementById('ref-src');if(rs){var P=${JSON.stringify(referral.DETAIL_PROMPT).replace(/</g, '\\u003c')},ru=document.getElementById('ref-user'),rd=document.getElementById('ref-detail'),rl=document.getElementById('ref-detail-label');
var upd=function(){var v=rs.value;ru.hidden=v!=='ahli';ru.querySelector('input').required=v==='ahli';rd.hidden=!P[v];if(P[v])rl.textContent=P[v];rd.querySelector('input').required=v==='lain'};rs.onchange=upd;upd()}})()</script>`;
  };

  // "Siapa perkenalkan MBS kepada anda?" (src/referral.js). v.introducer is set
  // once an introducer is saved: then it is shown, not asked.
  const referralFields = (v, { signup = false } = {}) => {
    if (v.introducer) {
      return `<fieldset><legend>Siapa perkenalkan MBS kepada anda?</legend>
<p style="margin:0">Diperkenalkan oleh <b>${esc(v.introducer.name)}</b> <span class="muted">(@${esc(v.introducer.username)})</span></p>
<p class="hint" style="margin:4px 0 0">Pengenal tidak boleh diubah. Hubungi urus setia MBS jika tersilap.</p></fieldset>`;
    }
    const src = v.referral_source ?? '';
    return `<fieldset id="perkenalan"><legend>Siapa perkenalkan MBS kepada anda?</legend>
${signup || src ? '' : '<p class="hint" style="margin:0 0 8px"><b>Soalan baru.</b> Sila jawab sekali sahaja. Jika seorang ahli MBS memperkenalkan anda, mereka akan menerima mata.</p>'}
<label>Saya mengenali MBS melalui<select name="referral_source" id="ref-src" required>${opt('', 'Pilih', src)}${ref.referralSources.map(([c, n]) => opt(c, n, src)).join('')}</select></label>
<label id="ref-user"${src === 'ahli' ? '' : ' hidden'}>Nama pengguna ahli yang memperkenalkan anda<input name="referral_username" maxlength="31" placeholder="contoh: aiman.selangor" value="${esc(v.referral_username)}" autocapitalize="none" spellcheck="false">
<span class="hint">Pengenal anda akan menerima 1 hingga 5 Mata Belia apabila anda mendaftar, mengikut umur anda (lebih muda, lebih banyak mata). Tidak boleh diubah selepas disimpan.</span></label>
<label id="ref-detail"${referral.DETAIL_PROMPT[src] ? '' : ' hidden'}><span id="ref-detail-label">${esc(referral.DETAIL_PROMPT[src] || '')}</span><input name="referral_detail" maxlength="120" value="${esc(v.referral_detail)}"></label>
</fieldset>`;
  };

  // "Ada jawatan?" Ya/Tidak, then up to 3 jawatan rows. v.positions holds
  // stored rows; after a failed submit the raw pos_N fields are used instead.
  const positionFields = (v) => {
    const has = v.has_position ?? '';
    const rowVal = (n) => {
      const stored = Array.isArray(v.positions) ? v.positions[n - 1] : null;
      if (stored) {
        return { pos: stored.position, other: stored.position_other,
          org: stored.affiliate_code ? `a:${stored.affiliate_code}` : stored.district_code ? `d:${stored.district_code}` : stored.org_other === members.MBS_NAME ? 'mbs' : stored.org_other ? 'lain' : '',
          orgOther: stored.org_other === members.MBS_NAME ? '' : stored.org_other };
      }
      return { pos: v[`pos_${n}`], other: v[`pos_other_${n}`], org: v[`pos_org_${n}`], orgOther: v[`pos_org_other_${n}`] };
    };
    const rows = Array.from({ length: ref.maxPositions }, (_, i) => {
      const n = i + 1, r = rowVal(n);
      return `<div class="posrow"><div class="two">
<label>Jawatan ${n}<select name="pos_${n}" data-other="pos-other-${n}">${opt('', 'Pilih jawatan', r.pos)}${ref.positions.map(([c, name]) => opt(c, name, r.pos)).join('')}</select></label>
<label>Pertubuhan<select name="pos_org_${n}" data-other="pos-org-other-${n}">${opt('', 'Pilih pertubuhan', r.org)}
${opt('mbs', members.MBS_NAME, r.org)}
<optgroup label="Ahli Gabungan">${ref.affiliates.filter((a) => a.kind === 'gabungan').map((a) => opt(`a:${a.code}`, a.name, r.org)).join('')}</optgroup>
<optgroup label="Badan Bersekutu">${ref.affiliates.filter((a) => a.kind === 'bersekutu').map((a) => opt(`a:${a.code}`, a.name, r.org)).join('')}</optgroup>
<optgroup label="Majlis Belia Daerah">${ref.districts.map((d) => opt(`d:${d.code}`, `MBS Daerah ${d.name}`, r.org)).join('')}</optgroup>
${opt('lain', 'Lain-lain (nyatakan)', r.org)}</select></label></div>
<div class="two"><label id="pos-other-${n}"${r.pos === 'lain' ? '' : ' hidden'}>Nama jawatan<input name="pos_other_${n}" maxlength="80" value="${esc(r.other)}"></label>
<label id="pos-org-other-${n}"${r.org === 'lain' ? '' : ' hidden'}>Nama pertubuhan<input name="pos_org_other_${n}" maxlength="120" value="${esc(r.orgOther)}"></label></div></div>`;
    }).join('');
    const yes = has === 'ya' || has === 1, no = has === 'tidak' || has === 0;
    return `<fieldset><legend>Jawatan</legend>
<p class="hint" style="margin:0 0 8px">Adakah anda memegang jawatan dalam Majlis Belia Negeri Selangor, badan gabungan, badan bersekutu atau Majlis Belia Daerah? Isi sehingga 3 jawatan.</p>
<div class="chips"><label class="chip"><input type="radio" name="has_position" id="pos-ya" value="ya" required${yes ? ' checked' : ''}><span>Ya</span></label>
<label class="chip"><input type="radio" name="has_position" value="tidak"${no ? ' checked' : ''}><span>Tidak</span></label></div>
<div id="pos-rows"${yes ? '' : ' hidden'}>${rows}</div></fieldset>`;
  };

  // Profile page only: username for logging in and an avatar.
  const accountFields = (v) => `<fieldset><legend>Log masuk &amp; avatar</legend>
<label>Nama pengguna<input name="username" maxlength="30" pattern="[a-zA-Z0-9._]{3,30}" value="${esc(v.username)}" autocomplete="username" autocapitalize="none" spellcheck="false">
<span class="hint">Pilihan. Boleh digunakan untuk log masuk selain e-mel. 3-30 aksara: huruf, nombor, titik atau garis bawah.</span></label>
<div><span class="lbl">Pilih avatar</span><div class="avpick">
<label class="avopt"><input type="radio" name="avatar" value=""${v.avatar ? '' : ' checked'}><span class="avnone" aria-label="Tiada avatar (guna huruf awal nama)">${esc(initials(v.name))}</span></label>
${avatars.AVATARS.map((a) => `<label class="avopt" title="${esc(a.label)}"><input type="radio" name="avatar" value="${a.code}"${v.avatar === a.code ? ' checked' : ''}>${avatars.avatarSvg(a.code, 64)}</label>`).join('')}
</div><span class="hint">Tanpa avatar, huruf awal nama anda dipaparkan.</span></div></fieldset>`;

  const intro = `<div class="card soft intro"><img src="/logo-mbs.png" alt="Logo Majlis Belia Negeri Selangor" width="88" height="88" style="display:block;margin-bottom:14px"><p class="eyebrow">Platform rasmi belia Selangor</p><h1>Ekosistem Belia</h1>
<p class="lead">Belia Selangor Teguh &amp; Mara Bersama.</p>
<div class="card"><h3 style="margin:0 0 4px">Program MBS</h3><p class="muted small" style="margin:0">Lihat dan daftar program belia di seluruh Selangor.</p></div>
<div class="card"><h3 style="margin:0 0 4px">Daftar masuk QR</h3><p class="muted small" style="margin:0">Imbas kod QR di lokasi program untuk merekod kehadiran.</p></div>
<div class="card"><h3 style="margin:0 0 4px">Mata ganjaran</h3><p class="muted small" style="margin:0">Setiap kehadiran menambah mata untuk ditebus kelak.</p></div>
<div class="card" style="margin:0"><h3 style="margin:0 0 4px">Data anda dilindungi</h3><p class="muted small" style="margin:0">No. IC disimpan secara tersulit dan tidak dipaparkan kepada sesiapa. <a href="/privasi">Notis Privasi</a></p></div></div>`;

  const loginForm = (next, values = {}) => `<div class="split">${intro}
<div class="card"><h1 style="text-transform:none;font-size:28px">Log Masuk</h1><p class="muted" style="margin-top:0">Akses akaun ahli anda.</p>
<form class="stack" method="post" action="/log-masuk"><input type="hidden" name="next" value="${esc(next)}">
<input name="email" required placeholder="E-mel atau nama pengguna" aria-label="E-mel atau nama pengguna" value="${esc(values.email)}" autocomplete="username" autocapitalize="none" spellcheck="false">
<input type="password" name="password" required placeholder="Kata laluan" aria-label="Kata laluan" autocomplete="current-password">
<button class="block">Log Masuk</button></form>
<p class="small" style="text-align:center;margin:12px 0 0"><a href="/lupa-kata-laluan">Lupa kata laluan?</a></p>
<div class="card soft" style="margin:16px 0 0;text-align:center"><p style="margin:0 0 10px;font-weight:600">Belum ada akaun?</p>
<a class="btn dark" href="/daftar-akaun?next=${encodeURIComponent(next)}">Daftar Ahli Baru</a></div></div></div>`;

  const signupForm = (next, values = {}) => `<div class="split">${intro}
<div class="card"><h1 style="text-transform:none;font-size:28px">Daftar Ahli Baru</h1><p class="muted" style="margin-top:0">Satu akaun untuk semua program MBS. Ambil masa kira-kira 2 minit.</p>
<form class="stack" method="post" action="/daftar-akaun"><input type="hidden" name="next" value="${esc(next)}">
${profileFields(values, { signup: true })}
<fieldset><legend>Log masuk</legend>
<label>E-mel<input type="email" name="email" required value="${esc(values.email)}" autocomplete="email"></label>
<label>Kata laluan (min. 8 aksara)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label></fieldset>
<button class="block">Daftar</button></form>
<div class="card soft" style="margin:16px 0 0;text-align:center"><p style="margin:0 0 10px;font-weight:600">Sudah ada akaun?</p>
<a class="btn dark" href="/log-masuk?next=${encodeURIComponent(next)}">Log Masuk</a></div></div></div>`;

  // ?pengenal=username (Ajak kawan link) fills in "Siapa perkenalkan MBS".
  app.get('/daftar-akaun', (req, res) => {
    const u = typeof req.query.pengenal === 'string' && /^[a-zA-Z0-9._]{3,30}$/.test(req.query.pengenal) ? req.query.pengenal : '';
    const ok = u && db.prepare('SELECT 1 FROM members WHERE username = ? COLLATE NOCASE AND deleted_at IS NULL').get(u);
    render(req, res, 'Daftar ahli', signupForm(safeNext(req.query.next), ok ? { referral_source: 'ahli', referral_username: u } : {}));
  });
  app.post('/daftar-akaun', (req, res) => {
    const next = safeNext(req.body.next);
    try {
      const role = adminEmail && req.body.email?.trim().toLowerCase() === adminEmail.toLowerCase() ? 'admin' : 'member';
      const profile = members.parseProfile(db, req.body, { requireConsent: true });
      const id = auth.createMember(db, { ...req.body, role }, profile);
      auth.setSessionCookie(res, auth.createSession(db, id), req.secure);
      const verify = notifier.email && role !== 'admin';
      if (verify) { everify.setPending(db, id); sendVerify(req, { id, name: req.body.name.trim(), email: req.body.email.trim().toLowerCase() }); }
      res.redirect(next + (next.includes('?') ? '&' : '?') + (verify ? 'm=welcomeverify' : 'm=welcome'));
    } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      const { password, ic, ...keep } = req.body; // never echo the password; IC kept so they can fix a typo
      render(req, res, 'Daftar ahli', signupForm(next, { ...keep, ic }), err(e.message), 400);
    }
  });

  app.get('/log-masuk', (req, res) => render(req, res, 'Log masuk', loginForm(safeNext(req.query.next))));
  app.post('/log-masuk', (req, res) => {
    const next = safeNext(req.body.next);
    const { member: m, left, lockedMinutes } = auth.attemptLogin(db, req.body.email, req.body.password);
    if (lockedMinutes) {
      res.set('Retry-After', String(lockedMinutes * 60));
      return render(req, res, 'Log masuk', loginForm(next, req.body), err(`Terlalu banyak cubaan log masuk yang salah. Cuba lagi dalam ${lockedMinutes} minit, atau tekan "Lupa kata laluan?" untuk set semula sekarang.`), 429);
    }
    if (!m) return render(req, res, 'Log masuk', loginForm(next, req.body), err(`E-mel / nama pengguna atau kata laluan salah. Tinggal ${left} cubaan lagi.`), 401);
    auth.setSessionCookie(res, auth.createSession(db, m.id), req.secure);
    res.redirect(next);
  });

  // ---------- Confirming an e-mail address (src/email-verify.js) ----------
  // to: the address to confirm; defaults to the account's own.
  function sendVerify(req, m, to = m.email) {
    const link = `${origin(req).replace(/\/$/, '')}/sahkan-e-mel/pautan?t=${everify.issue(db, m.id, to)}`;
    const hi = `Salam ${m.name},`;
    const ask = to === m.email ? 'Terima kasih kerana mendaftar sebagai ahli Portal Ahli MBS. Sila sahkan e-mel ini.' : 'Kami menerima permintaan untuk menukar e-mel akaun Portal Ahli MBS anda kepada alamat ini.';
    const ignore = 'Jika anda tidak membuat permintaan ini, abaikan e-mel ini.';
    const text = `${hi}\n\n${ask}\n\nBuka pautan ini dan tekan "Sahkan e-mel" (sah selama ${everify.HOURS} jam):\n${link}\n\n${ignore}\n\nMajlis Belia Negeri Selangor`;
    const html = `<p>${esc(hi)}</p><p>${ask}</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#ea272e;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">Sahkan e-mel</a></p>
<p style="color:#555;font-size:14px">Pautan ini sah selama ${everify.HOURS} jam. Jika butang tidak berfungsi, salin pautan ini:<br>${esc(link)}</p>
<p style="color:#555;font-size:14px">${ignore}</p><p>Majlis Belia Negeri Selangor</p>`;
    return notifier.sendEmail({ to, subject: 'Sahkan e-mel Portal Ahli MBS', text, html })
      .then(() => { console.log(`[verify] e-mail sent (member ${m.id})`); return true; })
      .catch((e) => {
        console.error('[verify] e-mail failed', e.code || '', e.message);
        everify.sendFailed(db, m.id); // our problem, not the member's: don't block them
        return false;
      });
  }
  app.use('/sahkan-e-mel', (req, res, next) => { res.set('Referrer-Policy', 'no-referrer').set('Cache-Control', 'no-store'); next(); });

  const emailPage = (m, values = {}) => `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">${m.email_pending ? 'Sahkan e-mel anda' : 'Tukar e-mel'}</h1>
${m.email_pending ? `<p>Kami telah menghantar pautan pengesahan ke <b>${esc(m.email)}</b>. Buka e-mel itu dan tekan "Sahkan e-mel". Semak juga folder Spam.</p>
<form method="post" action="/sahkan-e-mel/hantar"><button class="block">Hantar semula pautan</button></form>
<hr><h2>E-mel tersilap? Tukar di sini</h2>` : `<p>E-mel sekarang: <b>${esc(m.email)}</b></p>`}
<form class="stack" method="post" action="/sahkan-e-mel/tukar">
<label>E-mel baru<input type="email" name="email" required maxlength="200" value="${esc(values.email)}" autocomplete="email"></label>
<label>Kata laluan semasa<input type="password" name="password" required autocomplete="current-password"></label>
<button class="block${m.email_pending ? ' secondary' : ''}">Hantar pautan ke e-mel baru</button></form>
<p class="small muted">E-mel akaun hanya bertukar selepas anda membuka pautan yang dihantar ke e-mel baru.</p><p><a href="/akaun">Kembali ke Akaun saya</a></p></div>`;
  // The Admin's address is tied to ADMIN_EMAIL on the server, so it is not changed here.
  const requireEmailChange = (req, res, next) => {
    if (isSuper(req)) return render(req, res, 'Tukar e-mel', '<p>E-mel akaun Admin ditetapkan dalam tetapan pelayan dan tidak boleh ditukar di sini.</p>', null, 403);
    if (!notifier.email) return render(req, res, 'Tukar e-mel', '<p>Pertukaran e-mel belum tersedia. Sila hubungi Urus Setia MBS.</p>', null, 503);
    next();
  };
  app.get('/sahkan-e-mel', requireMember, requireEmailChange, (req, res) => render(req, res, 'E-mel akaun', emailPage(req.member)));
  const emailError = (req, res, e) => {
    if (!(e instanceof auth.UserError)) throw e;
    render(req, res, 'E-mel akaun', emailPage(req.member, req.body), err(e.message), 400);
  };
  const SEND_FAILED = 'E-mel tidak dapat dihantar sekarang. Sila cuba lagi sebentar.';
  app.post('/sahkan-e-mel/hantar', requireMember, requireEmailChange, async (req, res, next) => {
    try {
      if (!req.member.email_pending) return res.redirect('/akaun');
      if (!await sendVerify(req, req.member)) throw new auth.UserError(SEND_FAILED);
      res.redirect(303, '/sahkan-e-mel?m=verifysent');
    } catch (e) { try { emailError(req, res, e); } catch (x) { next(x); } }
  });
  app.post('/sahkan-e-mel/tukar', requireMember, requireEmailChange, async (req, res, next) => {
    try {
      if (!auth.login(db, req.member.email, req.body.password)) throw new auth.UserError('Kata laluan semasa salah.');
      const to = everify.checkNewEmail(db, req.member.id, req.body.email, adminEmail);
      if (!await sendVerify(req, req.member, to)) throw new auth.UserError(SEND_FAILED);
      render(req, res, 'Semak e-mel anda', `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Semak e-mel baru anda</h1>
<p>Pautan pengesahan telah dihantar ke <b>${esc(to)}</b>. E-mel akaun anda kekal <b>${esc(req.member.email)}</b> sehingga pautan itu dibuka. Pautan sah selama ${everify.HOURS} jam.</p>
<p><a class="btn secondary" href="/akaun">Kembali ke Akaun saya</a></p></div>`);
    } catch (e) { try { emailError(req, res, e); } catch (x) { next(x); } }
  });
  // The link opens a page with a button: mail scanners that open links can't confirm by themselves.
  const deadVerify = `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Pautan tidak sah</h1>
<p>Pautan pengesahan ini sudah digunakan atau tamat tempoh.</p><p><a class="btn" href="/sahkan-e-mel">Minta pautan baru</a></p></div>`;
  app.get('/sahkan-e-mel/pautan', (req, res) => {
    const l = everify.find(db, req.query.t);
    if (!l) return render(req, res, 'Pautan tidak sah', deadVerify, null, 410);
    render(req, res, 'Sahkan e-mel', `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Sahkan e-mel anda</h1>
<p>Tekan butang di bawah untuk mengesahkan <b>${esc(l.email)}</b> bagi akaun Portal Ahli MBS anda.</p>
<form method="post" action="/sahkan-e-mel/pautan"><input type="hidden" name="t" value="${esc(req.query.t)}"><button class="block">Sahkan e-mel</button></form></div>`);
  });
  app.post('/sahkan-e-mel/pautan', handle((req, res) => {
    const old = everify.find(db, req.body.t);
    const done = everify.confirm(db, req.body.t);
    if (!done) return render(req, res, 'Pautan tidak sah', deadVerify, null, 410);
    if (done.changed && notifier.email) {
      const text = `Salam,\n\nE-mel akaun Portal Ahli MBS anda telah ditukar kepada alamat lain. Jika anda tidak membuat pertukaran ini, hubungi Urus Setia MBS dengan segera.\n\nMajlis Belia Negeri Selangor`;
      notifier.sendEmail({ to: old.current_email, subject: 'E-mel Portal Ahli MBS anda telah ditukar', text, html: `<p>${text.replace(/\n\n/g, '</p><p>')}</p>` })
        .catch((e) => console.error('[verify] notice failed', e.code || '', e.message));
    }
    console.log(`[verify] e-mail ${done.changed ? 'changed' : 'confirmed'} (member ${done.memberId})`);
    if (req.member) return res.redirect(303, '/program?m=verified');
    res.redirect(303, '/log-masuk?m=verified');
  }));

  // ---------- Parent's or guardian's consent, for members already under 18 ----------
  app.get('/persetujuan-penjaga', requireMember, (req, res) => {
    const g = members.gate(req.member), next = safeNext(req.query.next);
    if (g !== 'penjaga' && g !== 'umur') return res.redirect(next);
    render(req, res, 'Persetujuan penjaga', `<div class="card" style="max-width:640px">${g === 'umur'
      ? `<h1 style="text-transform:none;font-size:28px">Umur minimum ${members.MIN_AGE} tahun</h1>
<p>Keahlian Portal Ahli MBS dibuka untuk umur ${members.MIN_AGE} tahun ke atas. Anda belum boleh mendaftar program atau menulis di forum.</p>
<p>Akaun dan mata anda kekal disimpan. Apabila anda berumur ${members.MIN_AGE} tahun, log masuk semula dan sahkan persetujuan ibu, bapa atau penjaga. Anda juga boleh <a href="/akaun/padam">memadam akaun</a> pada bila-bila masa.</p>`
      : `<h1 style="text-transform:none;font-size:28px">Persetujuan ibu, bapa atau penjaga</h1>
<p>Ahli berumur bawah 18 tahun memerlukan persetujuan ibu, bapa atau penjaga. Sila tunjukkan halaman ini kepada mereka sebelum menandakan kotak di bawah.</p>
<form class="stack" method="post" action="/persetujuan-penjaga"><input type="hidden" name="next" value="${esc(next)}">
${guardianTick()}<button class="block">Simpan persetujuan</button></form>`}</div>`);
  });
  app.post('/persetujuan-penjaga', requireMember, handle((req, res) => {
    const next = safeNext(req.body.next);
    if (members.gate(req.member) === 'penjaga') members.saveGuardianConsent(db, req.member.id, req.body);
    res.redirect(303, next + (next.includes('?') ? '&' : '?') + 'm=guardian');
  }));

  // Where a member goes to settle members.gate(), then back to next.
  const gateUrl = (g, next, m) => (g === 'profil' ? `/profil?m=${m}&next=${encodeURIComponent(next)}`
    : g === 'emel' ? '/sahkan-e-mel' : `/persetujuan-penjaga?next=${encodeURIComponent(next)}`);

  // Forgotten password (src/password-reset.js). The member gets a link by
  // e-mail or a code by WhatsApp, whichever channels are configured. With
  // neither, or when that fails, the Urus Setia still resets it by hand
  // (Admin > Senarai ahli), giving a temporary password.
  const urusSetiaHelp = `<p class="small muted">Tiada akses kepada e-mel atau WhatsApp akaun anda? Hubungi Urus Setia MBS dengan nama dan e-mel akaun anda. Urus Setia akan memberi kata laluan sementara.</p>`;
  const forgotPage = (values = {}) => {
    const ch = [notifier.email && 'email', notifier.whatsapp && 'whatsapp'].filter(Boolean);
    if (!ch.length) {
      return `<div class="card" style="max-width:560px">
<h1 style="text-transform:none;font-size:28px">Lupa kata laluan?</h1>
<p>Hubungi Urus Setia MBS dan berikan nama serta e-mel akaun anda. Urus Setia akan memberi anda kata laluan sementara.</p>
<ol><li>Log masuk dengan kata laluan sementara itu.</li><li>Pergi ke <b>Akaun saya</b> &rarr; <b>Tukar kata laluan</b> dan pilih kata laluan baru.</li></ol>
<p><a class="btn secondary" href="/log-masuk">Kembali ke Log Masuk</a></p></div>`;
    }
    const pick = values.channel && ch.includes(values.channel) ? values.channel : ch[0];
    const label = { email: 'E-mel (pautan set semula)', whatsapp: 'WhatsApp (kod 6 digit ke no. telefon dalam profil)' };
    const choice = ch.length === 1 ? `<input type="hidden" name="channel" value="${ch[0]}"><p class="muted small" style="margin:0">Kami akan menghantar ${ch[0] === 'email' ? 'pautan ke e-mel akaun anda' : 'kod melalui WhatsApp ke no. telefon dalam profil anda'}.</p>`
      : `<fieldset><legend>Hantar melalui</legend>${ch.map((c) => `<label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="radio" name="channel" value="${c}"${c === pick ? ' checked' : ''} style="width:auto"> ${label[c]}</label>`).join('')}</fieldset>`;
    return `<div class="card" style="max-width:560px">
<h1 style="text-transform:none;font-size:28px">Lupa kata laluan?</h1>
<p class="muted" style="margin-top:0">Set semula kata laluan anda sendiri dalam beberapa minit.</p>
<form class="stack" method="post" action="/lupa-kata-laluan">
<label>E-mel, nama pengguna atau no. telefon<input name="identifier" required value="${esc(values.identifier)}" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="cth. ali@contoh.com atau 012-345 6789"></label>
${choice}
<button class="block">Hantar</button></form>
${urusSetiaHelp}
<p><a href="/log-masuk">Kembali ke Log Masuk</a></p></div>`;
  };
  app.get('/lupa-kata-laluan', (req, res) => render(req, res, 'Lupa kata laluan', forgotPage()));
  app.post('/lupa-kata-laluan', (req, res) => {
    const channel = req.body.channel;
    if (!(channel === 'email' && notifier.email) && !(channel === 'whatsapp' && notifier.whatsapp)) {
      return render(req, res, 'Lupa kata laluan', forgotPage(req.body), err('Pilih cara penghantaran.'), 400);
    }
    // Behind Hostinger's CDN req.ip can be a shared proxy address, so the
    // per-IP limit keys on the first X-Forwarded-For hop when there is one.
    const ip = String(req.get('x-forwarded-for') || '').split(',')[0].trim() || req.ip;
    const { handle, send, why } = pwreset.request(db, { identifier: req.body.identifier, channel, ip });
    console.log(`[reset] ${channel} request: ${why}${send ? ` (member ${send.member.id})` : ''}`);
    if (send?.channel === 'email') {
      const link = `${(baseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '')}/set-semula-kata-laluan?t=${send.token}`;
      const hi = `Salam ${send.member.name},`;
      const text = `${hi}\n\nKami menerima permintaan untuk set semula kata laluan akaun Portal Ahli MBS anda.\n\nBuka pautan ini untuk memilih kata laluan baru (sah selama ${pwreset.EMAIL_MINUTES} minit, sekali guna sahaja):\n${link}\n\nJika anda tidak membuat permintaan ini, abaikan e-mel ini. Kata laluan anda tidak berubah.\n\nMajlis Belia Negeri Selangor`;
      const html = `<p>${esc(hi)}</p><p>Kami menerima permintaan untuk set semula kata laluan akaun Portal Ahli MBS anda.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#ea272e;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">Set semula kata laluan</a></p>
<p style="color:#555;font-size:14px">Pautan ini sah selama ${pwreset.EMAIL_MINUTES} minit dan boleh digunakan sekali sahaja. Jika butang tidak berfungsi, salin pautan ini:<br>${esc(link)}</p>
<p style="color:#555;font-size:14px">Jika anda tidak membuat permintaan ini, abaikan e-mel ini. Kata laluan anda tidak berubah.</p><p>Majlis Belia Negeri Selangor</p>`;
      notifier.sendEmail({ to: send.to, subject: 'Set semula kata laluan Portal Ahli MBS', text, html })
        .then(() => console.log(`[reset] e-mail sent (member ${send.member.id})`))
        .catch((e) => console.error('[reset] e-mail failed', e.code || '', e.message));
    } else if (send?.channel === 'whatsapp') {
      notifier.sendWhatsAppCode({ to: send.to, code: send.code })
        .then(() => console.log(`[reset] WhatsApp sent (member ${send.member.id})`))
        .catch((e) => console.error('[reset] WhatsApp failed', e.message));
    }
    if (channel === 'whatsapp') return res.redirect(303, `/lupa-kata-laluan/kod?h=${handle}`);
    render(req, res, 'Semak e-mel anda', `<div class="card" style="max-width:560px">
<h1 style="text-transform:none;font-size:28px">Semak e-mel anda</h1>
<p>Jika maklumat itu sepadan dengan akaun ahli, kami telah menghantar pautan set semula kata laluan ke e-mel akaun tersebut. Pautan sah selama ${pwreset.EMAIL_MINUTES} minit.</p>
<p class="small muted">Tiada e-mel selepas beberapa minit? Semak folder Spam atau Promosi, atau <a href="/lupa-kata-laluan">cuba lagi</a>.</p>
${urusSetiaHelp}<p><a class="btn secondary" href="/log-masuk">Kembali ke Log Masuk</a></p></div>`);
  });

  const newPasswordFields = `<label>Kata laluan baru (min. 8 aksara)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
<label>Ulang kata laluan baru<input type="password" name="confirm" required minlength="8" autocomplete="new-password"></label>`;
  const tokenPage = (token) => `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Pilih kata laluan baru</h1>
<form class="stack" method="post" action="/set-semula-kata-laluan"><input type="hidden" name="t" value="${esc(token)}">
${newPasswordFields}<button class="block">Simpan kata laluan baru</button></form>
<p class="small muted">Selepas disimpan, anda akan dilog keluar daripada semua peranti dan perlu log masuk semula.</p></div>`;
  const deadLink = `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Pautan tidak sah</h1>
<p>Pautan set semula ini sudah digunakan atau tamat tempoh.</p><p><a class="btn" href="/lupa-kata-laluan">Minta pautan baru</a></p></div>`;
  // The token is in the URL: keep it out of Referer headers.
  app.use(['/set-semula-kata-laluan', '/lupa-kata-laluan'], (req, res, next) => { res.set('Referrer-Policy', 'no-referrer').set('Cache-Control', 'no-store'); next(); });
  app.get('/set-semula-kata-laluan', (req, res) => {
    if (!pwreset.findToken(db, req.query.t)) return render(req, res, 'Pautan tidak sah', deadLink, null, 410);
    render(req, res, 'Kata laluan baru', tokenPage(req.query.t));
  });
  app.post('/set-semula-kata-laluan', (req, res) => {
    try { pwreset.completeWithToken(db, { token: req.body.t, password: req.body.password, confirm: req.body.confirm }); } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      if (!pwreset.findToken(db, req.body.t)) return render(req, res, 'Pautan tidak sah', deadLink, null, 410);
      return render(req, res, 'Kata laluan baru', tokenPage(req.body.t), err(e.message), 400);
    }
    auth.clearSessionCookie(res);
    res.redirect(303, '/log-masuk?m=reset');
  });

  const codePage = (handle) => `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Masukkan kod WhatsApp</h1>
<p class="muted" style="margin-top:0">Jika maklumat itu sepadan dengan akaun ahli yang mempunyai no. telefon, kod 6 digit telah dihantar melalui WhatsApp ke nombor dalam profil. Kod sah selama ${pwreset.CODE_MINUTES} minit.</p>
<form class="stack" method="post" action="/lupa-kata-laluan/kod"><input type="hidden" name="h" value="${esc(handle)}">
<label>Kod 6 digit<input name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]{6,7}" style="letter-spacing:4px;font-size:20px"></label>
${newPasswordFields}<button class="block">Simpan kata laluan baru</button></form>
<p class="small muted">Tiada kod? <a href="/lupa-kata-laluan">Minta kod baru</a> atau pilih e-mel.</p>${urusSetiaHelp}</div>`;
  app.get('/lupa-kata-laluan/kod', (req, res) => {
    if (typeof req.query.h !== 'string' || !req.query.h) return res.redirect('/lupa-kata-laluan');
    render(req, res, 'Kod WhatsApp', codePage(req.query.h));
  });
  app.post('/lupa-kata-laluan/kod', (req, res) => {
    try { pwreset.completeWithCode(db, { handle: req.body.h, code: req.body.code, password: req.body.password, confirm: req.body.confirm }); } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      return render(req, res, 'Kod WhatsApp', codePage(String(req.body.h || '')), err(e.message), 400);
    }
    auth.clearSessionCookie(res);
    res.redirect(303, '/log-masuk?m=reset');
  });

  const passwordPage = `<div class="card" style="max-width:560px"><h1 style="text-transform:none;font-size:28px">Tukar kata laluan</h1>
<form class="stack" method="post" action="/akaun/kata-laluan">
<label>Kata laluan semasa<input type="password" name="current" required autocomplete="current-password"></label>
<label>Kata laluan baru (min. 8 aksara)<input type="password" name="password" required minlength="8" autocomplete="new-password"></label>
<label>Ulang kata laluan baru<input type="password" name="confirm" required minlength="8" autocomplete="new-password"></label>
<button class="block">Simpan kata laluan baru</button></form><p><a href="/akaun">Batal</a></p></div>`;
  app.get('/akaun/kata-laluan', requireMember, (req, res) => render(req, res, 'Tukar kata laluan', passwordPage));
  app.post('/akaun/kata-laluan', requireMember, (req, res) => {
    const fail = (msg, code = 400) => render(req, res, 'Tukar kata laluan', passwordPage, err(msg), code);
    if (!auth.login(db, req.member.email, req.body.current)) return fail('Kata laluan semasa salah.', 401);
    if (req.body.password !== req.body.confirm) return fail('Kata laluan baru tidak sepadan.');
    try { auth.setPassword(db, req.member.id, req.body.password, { keepSession: req.sessionId }); } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      return fail(e.message);
    }
    res.redirect('/akaun?m=password');
  });

  // Sign-in for laporan.beliaselangor.com with the ahli account (src/sso.js).
  app.get('/sso', (req, res) => {
    const secret = process.env.SSO_SECRET;
    const back = sso.checkReturn(req.query.return);
    if (!secret || !back) return render(req, res, 'Log masuk', '<p>Pautan log masuk tidak sah.</p>', null, 400);
    if (!req.member) return res.redirect(`/log-masuk?next=${encodeURIComponent(req.originalUrl)}`);
    // Programs this member is registered for (newest first), e.g. the PAT itself.
    const progs = db.prepare(`SELECT p.slug FROM registrations r JOIN programs p ON p.id = r.program_id
      WHERE r.member_id = ? AND r.status != 'cancelled' ORDER BY p.starts_at DESC LIMIT 50`).all(req.member.id).map((r) => r.slug);
    const tier = sso.tierFor(req.member, svc.hasMbsPosition(db, req.member.id));
    back.searchParams.set('ticket', sso.issueTicket(req.member, secret, back.origin, Date.now(), progs, tier));
    res.set('Cache-Control', 'no-store').redirect(back.toString());
  });

  // beliaselangor.com (WordPress) posts the ticket here to learn who signed in
  // to the Hab Digitalisasi MBS page. Answers only the name and access tier.
  const usedHubTickets = new Map();
  app.post('/sso/semak', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const p = sso.verifyHubTicket(req.body?.ticket, process.env.SSO_SECRET, usedHubTickets);
    if (!p) return res.status(400).json({ ok: false });
    res.json({ ok: true, name: p.name, tier: p.tier || (p.role === 'admin' ? 'admin' : 'ahli'), aud: p.aud });
  });

  app.post('/log-keluar', (req, res) => {
    if (req.sessionId) db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
    auth.clearSessionCookie(res);
    res.redirect('/program');
  });

  // Stored profile -> form values (codes).
  const profileValues = (p) => ({
    name: p.name, phone: p.phone, gender: p.gender, race: p.race, district: p.district_code,
    affiliate: p.affiliate_code || (p.affiliate_other ? 'lain' : ''), affiliate_other: p.affiliate_other,
    education_level: p.education_level, institution: p.institution, field_of_study: p.field_of_study, interests: p.interests,
    has_position: p.has_position == null ? '' : p.has_position ? 'ya' : 'tidak', positions: p.positions,
    username: p.username, avatar: p.avatar,
    referral_source: p.referral_source, referral_detail: p.referral_detail, introducer: p.introducer,
  });

  const profilePage = (p, next, values) => `<p class="eyebrow">Akaun ahli</p><h1>Profil saya</h1>
${members.isProfileComplete(p) ? '' : '<p class="lead">Lengkapkan profil anda untuk mendaftar program MBS.</p>'}
<p class="small muted">Daftar Portal Ahli sejak ${esc(fmtDb(p.created_at))}</p>
<div class="card" style="max-width:720px"><form class="stack" method="post" action="/profil"><input type="hidden" name="next" value="${esc(next)}">
${accountFields(values)}
${profileFields(values, { icMasked: p.ic_last4 ? pii.maskIc(p.ic_last4) : null, needConsent: !p.consent_at })}
<button class="block">Simpan profil</button></form></div>`;

  app.get('/profil', requireMember, (req, res) => {
    const p = members.getProfile(db, req.member.id);
    render(req, res, 'Profil saya', profilePage(p, safeNext(req.query.next || '/akaun'), profileValues(p)));
  });
  app.post('/profil', requireMember, (req, res) => {
    const next = safeNext(req.body.next || '/akaun');
    try {
      members.updateProfile(db, req.member.id, req.body);
      res.redirect(next + (next.includes('?') ? '&' : '?') + 'm=profile');
    } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      const p = members.getProfile(db, req.member.id);
      render(req, res, 'Profil saya', profilePage(p, next, { ...req.body, introducer: p.introducer }), err(e.message), 400);
    }
  });

  const genderName = (g) => ref.genders.find(([c]) => c === g)?.[1] || '';
  const eduName = (c) => ref.educationLevels.find(([k]) => k === c)?.[1] || '';

  app.get('/akaun', requireMember, (req, res) => {
    const regs = svc.myRegistrations(db, req.member.id);
    const ledger = svc.pointsHistory(db, req.member.id);
    const start = board.yearStart(), year = start.ymd.slice(0, 4);
    const balance = svc.pointsThisYear(db, req.member.id, start);
    const past = svc.pointsPastYears(db, req.member.id, start);
    const ranked = board.standings(db, { since: board.yearStart().utc });
    const myRank = ranked.find((r) => r.member_id === req.member.id);
    const rankedCount = ranked.length;
    certs.issueDue(db, { memberId: req.member.id });
    const sijil = certs.forMember(db, req.member.id);
    const p = members.getProfile(db, req.member.id);
    const recs = members.isProfileComplete(p) ? members.recommendedPrograms(db, req.member.id, { limit: 3 }) : [];
    const row = (k, v) => `<tr><th style="width:38%">${k}</th><td>${v || '<span class="muted">-</span>'}</td></tr>`;
    render(req, res, 'Akaun saya', `
<p class="eyebrow">Akaun ahli</p><h1>${esc(p.name)}</h1>
<div class="split">
<div class="card soft" style="margin:0"><div class="eyebrow">Mata Belia ${year}</div><div class="big">${balance}</div>
${past.map((y) => `<p style="margin:2px 0 0">Mata ${y.year}: <b>${y.points}</b> <span class="small muted">(kekal dalam rekod)</span></p>`).join('')}
${myRank ? `<p style="margin:6px 0 0">Kedudukan <b>ke-${myRank.rank}</b> daripada ${rankedCount} ahli tahun ini · <a href="/papan-pendahulu">Papan pendahulu</a></p>` : '<p class="small muted" style="margin:6px 0 0">Kumpul mata tahun ini untuk masuk <a href="/papan-pendahulu">papan pendahulu</a>.</p>'}</div>
<div class="card" style="margin:0"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Profil</h2><a class="btn secondary" style="padding:6px 14px" href="/profil">Kemas kini</a></div>
${members.isProfileComplete(p) ? `<table class="kv">${p.username ? row('Nama pengguna', esc(p.username)) : ''}${row('No. MyKad', esc(pii.maskIc(p.ic_last4)))}${row('Jantina', esc(genderName(p.gender)))}
${row('Kaum', esc(ref.races.find(([c]) => c === p.race)?.[1] || ''))}
${row('Daerah', esc(p.district_name))}${row('Badan', esc(p.affiliate_name || p.affiliate_other || 'Ahli individu'))}
${row('Jawatan', p.positions.length ? p.positions.map((r) => `${esc(r.title)} <span class="muted">· ${esc(r.org)}</span>`).join('<br>') : p.has_position === 0 ? 'Tiada' : '')}
${row('Pendidikan', esc([eduName(p.education_level), p.field_of_study, p.institution].filter(Boolean).join(', ')))}
${row('Minat', p.interests.map((i) => `<span class="pill">${esc(i.name)}</span>`).join(' '))}
${row('Daftar Portal Ahli', esc(fmtDb(p.created_at)))}</table>`
    : `<p>Profil anda belum lengkap. <a href="/profil">Lengkapkan sekarang</a> untuk mendaftar program.</p>
<p class="small muted">Daftar Portal Ahli: ${esc(fmtDb(p.created_at))}</p>`}</div></div>
${recs.length ? `<h2 style="margin-top:24px">Program untuk anda</h2><div class="grid">${recs.map(programCard).join('')}</div>` : ''}
<div class="card" style="margin-top:14px"><form method="post" action="/akaun/buletin" class="row" style="justify-content:space-between;align-items:center;margin:0">
${db.prepare('SELECT newsletter_opt_out FROM members WHERE id = ?').get(req.member.id).newsletter_opt_out
    ? `<span><b>Buletin Bulanan MBS:</b> <span class="muted">tidak melanggan</span></span><input type="hidden" name="langgan" value="1"><button class="secondary" style="padding:6px 14px">Langgan</button>`
    : `<span><b>Buletin Bulanan MBS:</b> dihantar ke ${esc(p.email || req.member.email)} setiap bulan</span><button class="secondary" style="padding:6px 14px">Berhenti melanggan</button>`}</form></div>
<div class="card"><h2>Program saya</h2>${regs.length ? `<table><tr><th>Program</th><th>Tarikh</th><th>Status</th></tr>
${regs.map((r) => `<tr><td><a href="/program/${esc(r.slug)}">${esc(r.title)}</a></td><td>${esc(fmtDate(r.starts_at))}</td>
<td>${r.status === 'attended' ? '<span class="pill ok">Hadir</span>' : '<span class="pill">Berdaftar</span>'}</td></tr>`).join('')}</table>`
      : '<p class="muted">Belum ada. <a href="/program">Lihat program</a>.</p>'}</div>
<div class="card" id="e-sijil"><h2>E-sijil saya</h2>${sijil.length ? `<table>
${sijil.map((c) => `<tr><td><b>${esc(c.title)}</b><br>${esc(certs.dateText(c.starts_at, c.ends_at))}<div class="muted small">No. siri ${esc(c.serial)}</div></td>
<td style="text-align:right"><a class="btn secondary" style="padding:6px 14px;white-space:nowrap" href="${certPdf(c)}">Muat turun</a></td></tr>`).join('')}</table>`
      : '<p class="muted">Belum ada. E-sijil keluar di sini selepas program tamat, jika anda ditanda hadir. Untuk program mulai 1 Januari 2027 yang menyediakan e-sijil.</p>'}</div>
<div class="card"><h2>Sejarah mata</h2>${ledger.length ? `<table><tr><th>Tarikh</th><th>Butiran</th><th>Mata</th></tr>
${ledger.map((l) => `<tr><td>${esc(fmtDate(l.created_at.replace(' ', 'T') + (l.created_at.includes('Z') ? '' : 'Z')))}</td><td>${esc(l.reason)}</td>
<td>${l.delta > 0 ? '+' : ''}${l.delta}</td></tr>`).join('')}</table>` : '<p class="muted">Hadir program untuk kumpul mata.</p>'}</div>
<div class="card soft"><h2>Data peribadi anda</h2><p class="muted small" style="margin-top:0">Di bawah Akta Perlindungan Data Peribadi 2010, anda boleh melihat, membetulkan dan memadam data anda. <a href="/privasi">Notis Privasi</a></p>
<div class="row">${isSuper(req) ? '' : `<a class="btn secondary" href="/sahkan-e-mel">${req.member.email_pending ? 'Sahkan e-mel' : 'Tukar e-mel'}</a>`}<a class="btn secondary" href="/akaun/kata-laluan">Tukar kata laluan</a><a class="btn secondary" href="/akaun/data.json">Muat turun data saya</a><a class="btn secondary" href="/akaun/padam">Padam akaun</a></div></div>`);
  });

  // ---------- Papan pendahulu (src/leaderboard.js) ----------
  // Members only: it shows other members' names.
  app.get('/papan-pendahulu', requireMember, (req, res) => {
    const start = board.yearStart();
    const old = board.pastYear(req.query.tahun); // a finished year, e.g. ?tahun=2026
    const range = old || { since: start.utc };
    const lastYear = board.pastYear(Number(start.ymd.slice(0, 4)) - 1);
    const district = ref.districts.some((d) => d.code === req.query.daerah) ? req.query.daerah : '';
    const affiliate = ref.affiliates.some((a) => a.code === req.query.badan) ? req.query.badan : '';
    const all = board.standings(db, { ...range, district, affiliate });
    const top = all.slice(0, board.PAGE);
    const me = all.find((r) => r.member_id === req.member.id);
    const bodies = district || affiliate ? [] : board.affiliateStandings(db, range).slice(0, 10);
    const sinceText = new Date(`${start.ymd}T00:00:00+08:00`).toLocaleDateString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'long', year: 'numeric' });
    const face = (r) => (r.avatar ? avatars.avatarSvg(r.avatar, 36)
      : `<span class="avatar" aria-hidden="true" style="width:36px;height:36px;font-size:12px;box-shadow:none">${esc(initials(r.name))}</span>`);
    const row = (r) => `<tr${r.member_id === req.member.id ? ' class="me"' : ''}>
<td><span class="rank${r.rank <= 3 ? ' top' : ''}">${r.rank}</span></td>
<td><span class="who">${face(r)}<span>${esc(r.name)}${r.member_id === req.member.id ? ' <span class="pill ok">Anda</span>' : ''}</span></span></td>
<td class="muted">${esc(r.district_name || '')}</td><td class="muted">${esc(r.affiliate_short || 'Individu')}</td>
<td style="text-align:right"><b>${r.points.toLocaleString('en-US')}</b></td></tr>`;
    const filters = `<form method="get" class="filters" style="margin-bottom:14px" aria-label="Tapis papan pendahulu">${old ? `<input type="hidden" name="tahun" value="${old.year}">` : ''}
<select name="daerah" aria-label="Daerah"><option value="">Semua daerah</option>${ref.districts.map((d) => opt(d.code, d.name, district)).join('')}</select>
<select name="badan" aria-label="Badan gabungan atau bersekutu"><option value="">Semua badan</option>${ref.affiliates.map((a) => opt(a.code, a.name, affiliate)).join('')}</select>
<button class="secondary" style="padding:10px 18px">Tapis</button>${district || affiliate ? ` <a href="/papan-pendahulu${old ? `?tahun=${old.year}` : ''}" style="align-self:center">Set semula</a>` : ''}</form>`;
    render(req, res, 'Papan pendahulu', `<style>
.rank{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;font-weight:800}.rank.top{background:var(--yellow)}
.who{display:flex;align-items:center;gap:10px;font-weight:600}.who svg{flex-shrink:0;border-radius:50%}
tr.me td{background:#fff0ea}.board{overflow-x:auto}.board table{min-width:560px}
.bodies{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.bodies div{display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:14px;background:var(--soft)}.bodies b.n{color:var(--deep);width:22px}
</style>
<p class="eyebrow">Mata Belia</p><h1>Papan pendahulu${old ? ` ${old.year}` : ''}</h1>
<p class="muted" style="margin-top:0">${old ? `Kedudukan akhir ikut mata yang dikumpul sepanjang ${old.year}.` : `Kedudukan ikut mata yang dikumpul sejak ${esc(sinceText)}.`} Mata yang ditebus untuk ganjaran tidak mengurangkan kedudukan.${old ? ' <a href="/papan-pendahulu">Lihat tahun ini</a>' : lastYear ? ` <a href="/papan-pendahulu?tahun=${lastYear.year}">Lihat kedudukan ${lastYear.year}</a>` : ''}</p>
${filters}
<div class="card board">${top.length ? `<table><tr><th>#</th><th>Ahli</th><th>Daerah</th><th>Badan</th><th style="text-align:right">Mata</th></tr>
${top.map(row).join('')}
${me && me.rank > board.PAGE ? `<tr><td colspan="5" class="small muted" style="text-align:center">...</td></tr>${row(me)}` : ''}</table>`
      : `<p class="muted">Belum ada mata dikumpul untuk pilihan ini.${old ? '' : ' Hadir program dan imbas QR untuk mula mengumpul.'}</p>`}
${!old && !me && top.length && !district && !affiliate ? '<p class="small muted" style="margin:12px 0 0">Anda belum ada mata tahun ini. Hadir program untuk masuk senarai.</p>' : ''}</div>
${bodies.length ? `<div class="card"><h2>Badan Gabungan paling aktif</h2><p class="small muted" style="margin-top:0">Jumlah mata ahli setiap badan ${old ? `pada ${old.year}` : 'tahun ini'}. <a href="${home.POINTS_GUIDE}" target="_blank" rel="noopener">Cara mata dikira</a></p>
<div class="bodies">${bodies.map((b) => `<div><b class="n">${b.rank}</b><span style="flex:1;min-width:0"><b>${esc(b.short)}</b><br><span class="small muted">${b.members} ahli</span></span><b>${b.points.toLocaleString('en-US')}</b></div>`).join('')}</div></div>` : ''}`);
  });

  app.get('/akaun/data.json', requireMember, (req, res) => {
    res.set('Cache-Control', 'no-store').attachment('data-saya-mbs.json').json(members.exportData(db, req.member.id));
  });

  // ---------- E-sijil (src/certificates.js) ----------
  const certPdf = (c) => `/e-sijil/${c.serial}.pdf`;
  const sendPdf = (res, filename, buf) => res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${filename}"`, 'X-Content-Type-Options': 'nosniff' }).send(buf);
  // The member's own certificate, or any certificate of a program this person manages.
  app.get('/e-sijil/:serial.pdf', requireMember, handle(async (req, res) => {
    const c = certs.getBySerial(db, req.params.serial);
    const mine = c && c.member_id === req.member.id && !c.cancelled_at;
    if (!mine && !(c && canManage(req, c))) return render(req, res, 'Tidak dijumpai', '<p>E-sijil tidak dijumpai.</p>', null, 404);
    sendPdf(res, `e-sijil-${c.slug}.pdf`, await certs.pdfFor(db, c, origin(req)));
  }));

  // Public check page: the QR code on every e-sijil opens /semak-sijil/<no. siri>.
  const checkForm = (value = '') => `<form class="row" method="get" action="/semak-sijil"><input name="no" required value="${esc(value)}" placeholder="Contoh: MBS-2027-K7M2Q9XA" aria-label="No. siri e-sijil" style="flex:1;min-width:220px"><button>Semak</button></form>`;
  app.get('/semak-sijil', (req, res) => {
    if (req.query.no) return res.redirect(`/semak-sijil/${encodeURIComponent(certs.normaliseSerial(req.query.no) || String(req.query.no).slice(0, 40))}`);
    render(req, res, 'Semak e-sijil', `<div class="card" style="max-width:620px;margin:auto"><h1 style="text-transform:none">Semak e-sijil</h1>
<p>Masukkan no. siri di penjuru kanan bawah e-sijil, atau imbas kod QR padanya.</p>${checkForm()}</div>`);
  });
  app.get('/semak-sijil/:serial', (req, res) => {
    res.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    const c = certs.getBySerial(db, req.params.serial);
    const box = (inner) => `<div class="card" style="max-width:620px;margin:auto">${inner}</div>`;
    if (!c) {
      return render(req, res, 'E-sijil tidak dijumpai', box(`<p><span class="pill warn">Tidak dijumpai</span></p><h1 style="text-transform:none">Tiada e-sijil dengan no. siri ini</h1>
<p>Semak semula no. siri dan cuba lagi. Jika masih tidak dijumpai, e-sijil itu tidak dikeluarkan oleh MBS atau pemiliknya telah memadam akaun.</p>${checkForm(req.params.serial)}`), null, 404);
    }
    if (c.cancelled_at) {
      return render(req, res, 'E-sijil dibatalkan', box(`<p><span class="pill warn">Dibatalkan</span></p><h1 style="text-transform:none">E-sijil ini telah dibatalkan</h1>
<p>No. siri ${esc(c.serial)} tidak lagi sah. Sila <a href="${esc(agents.LINKS.contact)}">hubungi MBS</a> untuk maklumat lanjut.</p>`));
    }
    const row = (k, v) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`;
    render(req, res, 'E-sijil sah', box(`<p><span class="pill ok">✓ Sah</span></p><h1 style="text-transform:none">E-sijil ini dikeluarkan oleh MBS</h1>
<p>Pastikan butiran di bawah sama dengan e-sijil yang anda terima.</p>
<table class="kv">${row('Nama', c.name)}${row('Program', c.title)}${row('Tarikh', certs.dateText(c.starts_at, c.ends_at))}${row('No. siri', c.serial)}</table>`));
  });

  const deletePage = `<div class="card" style="max-width:560px"><h1 style="text-transform:none">Padam akaun</h1>
<p>Nama, e-mel, telefon, No. IC, profil dan minat anda akan dipadam serta-merta. Rekod kehadiran dan mata disimpan tanpa nama untuk statistik program dan tidak boleh dipulihkan. E-sijil anda juga dipadam dan tidak lagi boleh disemak; muat turun dahulu jika anda perlukannya.</p>
<form class="stack" method="post" action="/akaun/padam"><label>Masukkan kata laluan untuk sahkan<input type="password" name="password" required autocomplete="current-password"></label>
<button>Padam akaun saya</button></form><p><a href="/akaun">Batal</a></p></div>`;
  app.get('/akaun/padam', requireMember, (req, res) => render(req, res, 'Padam akaun', deletePage));
  app.post('/akaun/padam', requireMember, (req, res) => {
    if (!auth.login(db, req.member.email, req.body.password)) return render(req, res, 'Padam akaun', deletePage, err('Kata laluan salah.'), 401);
    members.deleteAccount(db, req.member.id);
    auth.clearSessionCookie(res);
    res.redirect('/program?m=deleted');
  });

  // Description and canonical URL of a public page.
  const head = (path, description, jsonLd) => ({ description, canonical: `${site}${path}`, jsonLd });

  app.get('/privasi', (req, res) => {
    res.locals.head = head('/privasi', 'Notis Privasi Portal Ahli Majlis Belia Negeri Selangor: data yang dikumpul, tujuannya, perlindungan dan hak anda di bawah APDP 2010.');
    render(req, res, 'Notis Privasi', PRIVACY_NOTICE);
  });

  // ---------- Program listing and registration ----------
  app.get('/program', handle(async (req, res) => {
    res.set('Link', agents.linkHeader('/program')).vary('Accept');
    if (agents.wantsMarkdown(req)) return agents.sendMarkdown(res, agents.homeMd(db, site));
    res.locals.head = head('/program', agents.DESCRIPTION, agents.homeLd(db, site));
    const me = req.member;
    const list = svc.listPrograms(db, { memberId: me?.id });
    const recs = me && members.isProfileComplete(me) ? members.recommendedPrograms(db, me.id) : [];
    const past = home.recentPrograms(db, me?.id, { limit: list.length ? 3 : 6 });
    const news = await home.latestNews();
    const orgs = home.orgs(db);
    const profile = me ? members.getProfile(db, me.id) : null;
    const sum = profile ? home.memberSummary(db, profile) : null;
    const fmtDay = (ymd) => (ymd ? new Date(`${ymd}T00:00:00+08:00`).toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' }) : '');
    const sectionHead = (eyebrow, title, link) => `<div class="hsec"><div><p class="eyebrow" style="margin:0">${eyebrow}</p><h2>${title}</h2></div>${link || ''}</div>`;

    // Kad ringkas ahli: only the signed-in member ever sees their own card.
    const summary = sum ? `<div class="card hsum">
<div><div class="eyebrow">Mata Belia saya · ${board.yearStart().ymd.slice(0, 4)}</div><div class="big">${sum.balance.toLocaleString('en-US')}</div><a class="small" href="/akaun">Sejarah mata</a></div>
<div><div class="eyebrow">Kedudukan tahun ini</div><div class="big">${sum.rank ? `#${sum.rank}` : '-'}</div><span class="small muted">${sum.rank ? `daripada ${sum.rankedCount} ahli` : 'Hadir program untuk masuk senarai'}</span> · <a class="small" href="/papan-pendahulu">Papan pendahulu</a></div>
<div><div class="eyebrow">Program dihadiri</div><div class="big">${sum.attended}</div><span class="small muted">${sum.referred ? `${sum.referred} rakan diperkenalkan` : 'Belum perkenalkan rakan'}</span></div>
<div><div class="eyebrow">Profil lengkap</div><div class="big">${sum.profilePct}%</div><div class="bar" role="progressbar" aria-valuenow="${sum.profilePct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${sum.profilePct}%"></i></div>
${sum.missing.length ? `<a class="small" href="/profil">Lengkapkan: ${esc(sum.missing.slice(0, 2).join(', '))}${sum.missing.length > 2 ? '...' : ''}</a>` : '<span class="small muted">Tahniah, profil lengkap.</span>'}</div>
<p class="small muted hpriv">Hanya anda yang melihat kad ini.</p></div>` : '';

    const openList = list.length ? `<div class="grid">${list.map(programCard).join('')}</div>`
      : `<div class="card soft hempty"><div class="hicon" aria-hidden="true">📅</div><div><h3 style="margin:0 0 4px">Tiada program dibuka buat masa ini</h3>
<p class="muted small" style="margin:0">Program baru diumumkan di sini. Sementara itu, lihat program terkini MBS dan berita di bawah.</p></div></div>`;

    const pastCard = (p) => `<div class="card pcard">${p.poster_at ? `<a href="/program/${esc(p.slug)}" tabindex="-1" aria-hidden="true"><img class="poster" src="/program/${p.id}/poster?v=${encodeURIComponent(p.poster_at)}" alt="" loading="lazy"></a>` : ''}<div class="date">${esc(fmtDate(p.starts_at))}</div>
<h3><a href="/program/${esc(p.slug)}">${esc(p.title)}</a></h3><div class="muted small">${esc(p.location)}</div>
<p><span class="pill">Telah berlangsung</span>${p.attended ? ` <span class="pill ok">${p.attended} hadir</span>` : ''}</p></div>`;
    const pastBlock = past.length ? `${sectionHead('Aktiviti MBS', 'Program terkini MBS', '')}<div class="grid">${past.map(pastCard).join('')}</div>` : '';

    const refLink = profile?.username ? `${origin(req)}/daftar-akaun?pengenal=${encodeURIComponent(profile.username)}` : null;
    const waText = refLink && `Jom sertai Majlis Belia Negeri Selangor (MBS)! Daftar sebagai ahli di sini: ${refLink}`;
    const ajakBlock = `<div class="card hajak" style="margin-top:26px">${sectionHead('Ajak kawan', 'Kumpul Mata Belia bersama rakan', '')}
<div class="hajak-in"><div><p class="small" style="margin-top:0">Setiap rakan yang mendaftar dan melengkapkan profil dengan nama pengguna anda memberi anda mata, ikut umur rakan:</p>
<div class="bands">${referral.AGE_BANDS.map(([lo, hi, pts]) => `<span><b>${pts}</b> mata<br><small>${hi === Infinity ? `${lo}+` : `${lo}-${hi}`} thn</small></span>`).join('')}</div></div><div>
${!me ? `<a class="btn" href="/daftar-akaun">Daftar ahli</a> <a class="btn secondary" href="/log-masuk?next=/program">Log masuk</a>`
    : refLink ? `<label class="small" style="font-weight:600">Pautan jemputan anda<input readonly value="${esc(refLink)}" onclick="this.select()"></label>
<div class="row" style="margin-top:8px"><a class="btn" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener">Kongsi di WhatsApp</a>
<button type="button" class="secondary" onclick="navigator.clipboard&&navigator.clipboard.writeText(${esc(JSON.stringify(refLink))}).then(()=>{this.textContent='Disalin'})">Salin pautan</button></div>
<p class="small muted" style="margin:8px 0 0">Nama pengguna anda: <b>@${esc(profile.username)}</b></p>`
    : `<p class="small">Tetapkan <b>nama pengguna</b> dahulu supaya rakan boleh menyebut anda semasa mendaftar.</p><a class="btn" href="/profil">Tetapkan nama pengguna</a>`}</div></div></div>`;

    const newsBlock = news.length ? `${sectionHead('Berita MBS', 'Berita terkini', `<a class="small" href="${esc(home.SITE)}/category/berita/" target="_blank" rel="noopener">Semua berita</a>`)}
<div class="grid hnews">${news.map((n) => `<a class="card hnew" href="${esc(n.link)}" target="_blank" rel="noopener">${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy">` : ''}
<span class="small muted">${esc(fmtDay(n.date))}</span><b>${esc(n.title)}</b></a>`).join('')}</div>` : '';

    const orgBlock = orgs.length ? `${sectionHead('Rangkaian MBS', 'Badan Gabungan &amp; Bersekutu', `<a class="small" href="${esc(home.directoryUrl)}" target="_blank" rel="noopener">Direktori penuh</a>`)}
<p class="small muted" style="margin-top:-4px">${orgs.filter((o) => o.kind === 'gabungan').length} Ahli Gabungan dan ${orgs.filter((o) => o.kind === 'bersekutu').length} Badan Bersekutu bergabung di bawah MBS. Klik logo untuk ke laman media sosial mereka.</p>
<div class="horgs">${orgs.map((o) => `<a href="${esc(o.link)}" target="_blank" rel="noopener" title="${esc(o.name)}"><img src="${esc(o.logo)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ini',textContent:${esc(JSON.stringify(o.short.slice(0, 4)))}}))">
<b>${esc(o.short)}</b><small>${o.kind === 'gabungan' ? 'Ahli Gabungan' : 'Badan Bersekutu'}${o.members ? ` · ${o.members} ahli portal` : ''}</small></a>`).join('')}</div>` : '';

    render(req, res, 'Program', `<style>
.hsec{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin:26px 0 10px}.hsec h2{margin:2px 0 0}.card .hsec{margin-top:0}
.hsum{display:grid;gap:16px;grid-template-columns:repeat(4,1fr);position:relative;padding-bottom:30px}.hsum .big{font-size:30px;line-height:1.1}
.hpriv{position:absolute;right:20px;bottom:8px;margin:0}@media(max-width:760px){.hsum{grid-template-columns:1fr 1fr}.hpriv{left:20px}}
.bar{height:8px;border-radius:9px;background:var(--soft);margin:4px 0 6px;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--red),var(--orange,#ef990d))}
.hempty{display:flex;gap:14px;align-items:center}.hicon{font-size:30px}
.hlist{list-style:none;padding:0;margin:0;display:grid;gap:12px}.hlist li{display:grid;gap:2px;padding-bottom:12px;border-bottom:1px solid var(--line)}.hlist li:last-child{border:0;padding:0}
.hajak{background:linear-gradient(135deg,#fff8d6,#ffe9dc)}.hajak-in{display:grid;gap:20px;grid-template-columns:1fr 1fr;align-items:center}@media(max-width:760px){.hajak-in{grid-template-columns:1fr;gap:0}}.bands{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:0 0 14px;text-align:center}
.bands span{background:#fff;border-radius:12px;padding:8px 2px;font-size:13px;line-height:1.2}.bands b{font-size:20px;color:var(--deep)}
.hnew{display:grid;gap:6px;text-decoration:none;color:var(--ink);margin:0}.hnew img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px;background:var(--soft)}.hnew:hover b{color:var(--red)}.hnew b{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:15px;line-height:1.3;max-height:3.9em}
@media(max-width:560px){.hnew{grid-template-columns:104px 1fr;grid-template-rows:auto 1fr;column-gap:12px;padding:12px}.hnew img{grid-row:1/3;aspect-ratio:1}.hnew b{font-size:14px}}
.horgs{display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(124px,1fr))}@media(max-width:560px){.horgs{grid-template-columns:repeat(3,1fr);gap:8px}.horgs small{display:none}.horgs a{padding:10px 4px}}
.horgs a{display:grid;justify-items:center;text-align:center;gap:2px;padding:12px 6px;border-radius:14px;background:var(--card);border:1px solid var(--line);text-decoration:none;color:var(--ink)}
.horgs a:hover{border-color:var(--red)}.horgs img,.horgs .ini{width:48px;height:48px;border-radius:50%;object-fit:cover;margin-bottom:6px}
.horgs .ini{display:grid;place-items:center;background:var(--yellow);font-weight:800;font-size:13px}.horgs b{font-size:14px}.horgs small{color:var(--muted);font-size:12px}
</style>
<p class="eyebrow">Program &amp; acara</p><h1>Program MBS</h1>
<p class="lead">Sertai program belia, imbas QR semasa hadir, kumpul mata ganjaran.</p>
${summary}
${recs.length ? `<h2>Disyorkan untuk anda</h2><p class="muted small" style="margin-top:-6px">Berdasarkan minat dan daerah dalam <a href="/profil">profil anda</a>.</p>
<div class="grid">${recs.map(programCard).join('')}</div><h2 style="margin-top:18px">Semua program</h2>` : list.length ? '<h2>Program dibuka</h2>' : ''}
${openList}
${pastBlock}
${ajakBlock}
${newsBlock}
${orgBlock}${agents.webMcpScript}`);
  }));

  // Poster image by program id. Drafts only for admins.
  app.get('/program/:id/poster', (req, res) => {
    const p = /^\d+$/.test(req.params.id) ? svc.getProgram(db, req.params.id) : null;
    const img = p && ((p.status !== 'draft' && svc.canView(db, p, req.member?.id)) || canManage(req, p)) ? svc.getPoster(db, p.id) : null;
    if (!img) return res.sendStatus(404);
    res.set({ 'Content-Type': img.mime, 'Cache-Control': req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(img.data));
  });

  // Pautan pendek: /p/K7M2Q -> the program page (which applies Kategori Program).
  app.get('/p/:code', (req, res) => {
    const code = shortcode.normalise(req.params.code);
    const p = shortcode.valid(code) && db.prepare('SELECT slug FROM programs WHERE short_code = ?').get(code);
    if (!p) return render(req, res, 'Tidak dijumpai', '<p>Pautan program tidak dijumpai.</p>', null, 404);
    res.redirect(`/program/${p.slug}`);
  });
  const shortUrl = (req, p) => (p.short_code ? `${origin(req)}/p/${p.short_code}` : null);
  // Link box with a copy button (falls back to selecting the text).
  const shareBox = (url) => `<div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><input readonly value="${esc(url)}" onclick="this.select()" style="flex:1;min-width:220px;font-weight:700">
<button type="button" class="secondary" onclick="var b=this,i=b.previousElementSibling;i.select();(navigator.clipboard?navigator.clipboard.writeText(i.value):Promise.reject()).then(function(){b.textContent='Disalin ✓'},function(){document.execCommand('copy');b.textContent='Disalin ✓'})">Salin pautan</button></div>`;

  app.get('/program/:slug', (req, res) => {
    const p = svc.getProgram(db, req.params.slug);
    if (!p || p.status === 'draft') return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    const reg = req.member && svc.getRegistration(db, p.id, req.member.id);
    // Berjawatan MBS / Jemputan programs don't exist for anyone else (staff who run it still see it).
    const allowed = svc.canView(db, p, req.member?.id) || (reg && reg.status !== 'cancelled');
    if (!allowed && !canManage(req, p)) {
      if (!req.member) return res.redirect(`/log-masuk?next=${encodeURIComponent(`/program/${p.slug}`)}`);
      return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    }
    // Pimpinan and Jemputan programs get no Markdown, description or JSON-LD.
    if (agents.publicProgram(db, p.slug)) {
      res.set('Link', agents.linkHeader(`/program/${p.slug}`)).vary('Accept');
      if (agents.wantsMarkdown(req)) return agents.sendMarkdown(res, agents.programMd(site, p));
      res.locals.head = head(`/program/${p.slug}`, agents.programDescription(p), agents.programLd(site, p));
    }
    const active = reg && reg.status !== 'cancelled';
    const ended = Date.parse(p.ends_at) < Date.now();
    if (ended && reg?.status === 'attended') certs.issueDue(db, { memberId: req.member.id });
    const sijil = ended && req.member && certs.forMember(db, req.member.id).find((c) => c.program_id === p.id);
    let action;
    if (p.status !== 'published' || ended) action = '<p class="muted">Pendaftaran ditutup.</p>';
    else if (reg?.status === 'attended') action = '<p><span class="pill ok">Anda telah hadir</span></p>';
    else if (active) action = `<p><span class="pill ok">Anda telah berdaftar</span></p>
<form method="post" action="/program/${esc(p.slug)}/batal"><button class="secondary">Batal pendaftaran</button></form>`;
    else if (svc.isFull(p)) action = '<p class="muted">Maaf, program ini sudah penuh.</p>';
    else if (!allowed) action = `<p class="muted">Anda boleh melihat program ini sebagai pengurus. Pendaftaran hanya untuk ${p.audience === 'jemputan' ? 'ahli yang dijemput' : 'pimpinan MBS'}.</p>`;
    else if (!req.member) action = `<a class="btn" href="/log-masuk?next=${encodeURIComponent(`/program/${p.slug}`)}">Log masuk untuk daftar</a>`;
    else action = `<form method="post" action="/program/${esc(p.slug)}/daftar"><button>Daftar program ini</button></form>`;
    render(req, res, p.title, `<div class="card">${p.poster_at ? `<img src="/program/${p.id}/poster?v=${encodeURIComponent(p.poster_at)}" alt="Poster ${esc(p.title)}" style="display:block;width:100%;max-width:560px;margin:0 auto 16px;border-radius:12px">` : ''}<p class="eyebrow">Program MBS</p><h1 style="text-transform:none">${esc(p.title)}</h1>
<p><strong>Bila:</strong> ${esc(fmtDate(p.starts_at))} hingga ${esc(fmtDate(p.ends_at))}<br>
<strong>Di mana:</strong> ${esc(p.location)}${p.district_name ? ` · Daerah ${esc(p.district_name)}` : ''}${p.scope ? ` · Peringkat ${esc(svc.scopeLabel(p.scope))}` : ''}</p>
${members.programInterests(db, p.id).map((i) => `<span class="pill">${esc(i.name)}</span>`).join(' ')}
<p>${audiencePill(p.audience)}${p.points_level ? `<span class="pill">${esc(rules.levelLabel(p.points_level))}</span> ` : ''}${p.points ? `<span class="pill pts">+${p.points} mata bila hadir</span> ` : ''}
${p.capacity != null ? `<span class="pill">${p.registered}/${p.capacity} tempat</span>` : ''}</p>
<div style="white-space:pre-wrap;overflow-wrap:anywhere">${linkify(p.description)}</div><hr>${action}${sijil ? `<p><span class="pill ok">Anda telah hadir</span></p><p><a class="btn" href="${certPdf(sijil)}">Muat turun e-sijil</a></p>` : ''}
${shortUrl(req, p) ? `<p class="small muted" style="margin:14px 0 6px">${p.audience && p.audience !== 'umum' ? 'Pautan program (hanya ahli yang layak boleh buka)' : 'Kongsi program ini'}</p>${shareBox(shortUrl(req, p))}` : ''}
<p class="muted">Pada hari program, imbas kod QR di kaunter pendaftaran untuk merekod kehadiran dan dapatkan mata.</p></div>`);
  });

  app.post('/program/:slug/daftar', requireMember, handle((req, res) => {
    const p = svc.getProgram(db, req.params.slug);
    if (!p) throw new auth.UserError('Program tidak dijumpai.');
    const g = members.gate(req.member);
    if (g) return res.redirect(gateUrl(g, `/program/${p.slug}`, 'needprofile'));
    svc.register(db, p.id, req.member.id);
    res.redirect(`/program/${p.slug}?m=registered`);
  }));

  app.post('/program/:slug/batal', requireMember, handle((req, res) => {
    const p = svc.getProgram(db, req.params.slug);
    if (!p) throw new auth.UserError('Program tidak dijumpai.');
    svc.cancelRegistration(db, p.id, req.member.id);
    res.redirect(`/program/${p.slug}?m=cancelled`);
  }));

  // ---------- Community forum ----------
  const POSTED = {
    approved: 'posted', flagged: 'heldpost', pending: 'pendingpost', removed: 'heldpost',
  };
  const canPost = (m) => m && !members.gate(m);
  const fmtDb = (s) => fmtDate(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'));
  const labelText = (labels) => String(labels || '').split(',').filter(Boolean).map((l) => moderation.LABEL_NAMES[l] || l).join(', ');

  const guidelines = `<div class="card soft"><h3 style="margin:0 0 6px">Garis panduan forum</h3>
<p class="small muted" style="margin:0">Hormati semua ahli. Dilarang spam, iklan, penipuan (scam), kandungan lucah, kebencian kaum atau agama, buli, dan mendedahkan data peribadi seperti No. IC atau alamat. Setiap hantaran disemak oleh AI sebelum dipaparkan; hantaran yang meragukan disemak oleh urus setia MBS.</p></div>`;

  const threadRow = (t) => `<tr><td><a href="/forum/t/${t.id}"><strong>${esc(t.title)}</strong></a>
<div class="muted small">${esc(t.author)} · <a href="/forum/k/${esc(t.category_code)}">${esc(t.category_name)}</a></div></td>
<td class="small" style="white-space:nowrap">${t.replies} balasan</td><td class="small muted" style="white-space:nowrap">${esc(fmtDb(t.last_post_at))}</td></tr>`;

  const GATE_BUTTON = {
    profil: 'Lengkapkan profil untuk menulis', umur: `Forum dibuka untuk umur ${members.MIN_AGE} tahun ke atas`,
    penjaga: 'Sahkan persetujuan penjaga untuk menulis', emel: 'Sahkan e-mel untuk menulis',
  };
  const newButton = (req, cat) => (canPost(req.member)
    ? `<a class="btn" href="/forum/baru${cat ? `?k=${esc(cat)}` : ''}">+ Topik baru</a>`
    : req.member ? `<a class="btn secondary" href="${esc(gateUrl(members.gate(req.member), '/forum', 'needprofileforum'))}">${GATE_BUTTON[members.gate(req.member)]}</a>`
      : '<a class="btn" href="/log-masuk?next=/forum">Log masuk untuk menulis</a>');

  app.get('/forum', (req, res) => {
    const cats = forum.listCategories(db);
    const latest = forum.listThreads(db, { limit: 15 });
    res.locals.head = head('/forum', 'Forum Belia Majlis Belia Negeri Selangor: kongsi pandangan, idea dan pengalaman bersama belia Selangor.');
    render(req, res, 'Forum', `<p class="eyebrow">Komuniti</p><h1>Forum Belia</h1>
<p class="lead">Kongsi pandangan, idea dan pengalaman bersama belia Selangor.</p><p>${newButton(req)}</p>
<div class="grid">${cats.map((c) => `<a class="card pcard" style="text-decoration:none;color:inherit" href="/forum/k/${esc(c.code)}">
<h3 style="margin:0 0 4px">${esc(c.name)}</h3><p class="muted small" style="margin:0 0 8px">${esc(c.description)}</p>
<span class="pill">${c.threads} topik</span></a>`).join('')}</div>
<div class="card" style="margin-top:14px"><h2>Topik terkini</h2>${latest.length
    ? `<table>${latest.map(threadRow).join('')}</table>` : '<p class="muted">Belum ada topik. Jadi yang pertama!</p>'}</div>${rewardPath()}${guidelines}`);
  });

  app.get('/forum/k/:code', (req, res) => {
    const c = forum.getCategory(db, req.params.code);
    if (!c) return render(req, res, 'Tidak dijumpai', '<p>Kategori tidak dijumpai.</p>', null, 404);
    const list = forum.listThreads(db, { categoryId: c.id, limit: 100 });
    render(req, res, c.name, `<p class="eyebrow"><a href="/forum">Forum</a></p><h1 style="text-transform:none">${esc(c.name)}</h1>
<p class="lead">${esc(c.description)}</p><p>${newButton(req, c.code)}</p>
<div class="card">${list.length ? `<table>${list.map(threadRow).join('')}</table>` : '<p class="muted">Belum ada topik dalam kategori ini.</p>'}</div>`);
  });

  const threadForm = (v = {}) => `<p class="eyebrow"><a href="/forum">Forum</a></p><h1 style="text-transform:none">Topik baru</h1>
<div class="card" style="max-width:760px"><form class="stack" method="post" action="/forum/baru">
<label>Kategori<select name="category" required>${opt('', 'Pilih kategori', v.category)}${forum.listCategories(db).map((c) => opt(c.code, c.name, v.category)).join('')}</select></label>
<label>Tajuk<input name="title" required maxlength="${forum.TITLE_MAX}" value="${esc(v.title)}"></label>
<label>Mesej<textarea name="body" required rows="8" maxlength="${forum.BODY_MAX}">${esc(v.body)}</textarea></label>
<button class="block">Hantar</button></form></div>${guidelines}`;

  const requirePoster = (req, res, next) => (canPost(req.member) ? next()
    : res.redirect(gateUrl(members.gate(req.member), req.originalUrl.split('?')[0] === '/forum/baru' ? '/forum/baru' : '/forum', 'needprofileforum')));

  app.get('/forum/baru', requireMember, requirePoster, (req, res) => render(req, res, 'Topik baru', threadForm({ category: req.query.k })));
  app.post('/forum/baru', requireMember, requirePoster, async (req, res, next) => {
    try {
      const r = await forum.createThread(db, req.member.id, req.body, moderator);
      res.redirect(`/forum/t/${r.threadId}?m=${POSTED[r.status]}`);
    } catch (e) {
      if (!(e instanceof auth.UserError)) return next(e);
      render(req, res, 'Topik baru', threadForm(req.body), err(e.message), 400);
    }
  });

  const postStatus = (p, isAdmin) => {
    if (p.status === 'approved') return isAdmin && p.reports ? `<span class="pill">${p.reports} laporan</span>` : '';
    const badge = { pending: 'Menunggu semakan', flagged: 'Ditahan untuk semakan', removed: 'Dipadam oleh urus setia' }[p.status];
    return `<span class="pill warn">${badge}</span>${isAdmin && p.mod_labels ? ` <span class="small muted">${esc(labelText(p.mod_labels))}</span>` : ''}`;
  };

  // On a topic page: link to its initiative, or (for the author) the reward
  // tracker and the button to turn the topic into an initiative.
  app.get('/forum/t/:id', (req, res) => {
    const t = forum.getThread(db, Number(req.params.id));
    const isAdmin = req.member?.role === 'admin';
    const posts = t ? forum.threadPosts(db, t.id, req.member) : [];
    // A hidden thread is visible only to its author (to see the review status) and admins.
    if (!t || (!t.public && !isAdmin && !(req.member && t.member_id === req.member.id))) {
      return render(req, res, 'Tidak dijumpai', '<p>Topik tidak dijumpai.</p>', null, 404);
    }
    const reportForm = (p) => (req.member && p.status === 'approved' && p.member_id !== req.member.id
      ? `<details class="report"><summary>Laporkan</summary><form class="row" method="post" action="/forum/p/${p.id}/lapor">
<select name="reason">${['Spam / iklan', 'Penipuan (scam)', 'Kandungan lucah', 'Kebencian / perkauman', 'Gangguan / buli', 'Data peribadi', 'Lain-lain'].map((r) => opt(r, r)).join('')}</select>
<button class="secondary" style="padding:6px 14px">Hantar laporan</button></form></details>` : '');
    render(req, res, t.title, `<p class="eyebrow"><a href="/forum">Forum</a> · <a href="/forum/k/${esc(t.category_code)}">${esc(t.category_name)}</a></p>
<h1 style="text-transform:none">${esc(t.title)}</h1>
${(() => {
    const ini = t.public && rewards.initiativeForThread(db, t.id);
    if (ini) return `<div class="card soft row" style="justify-content:space-between"><div>${stagePill(ini.stage)} Topik ini telah menjadi inisiatif: <strong>${esc(ini.title)}</strong></div><a class="btn secondary" href="/inisiatif/${ini.id}">Lihat inisiatif</a></div>`;
    if (!t.public || !req.member || req.member.id !== t.member_id) return '';
    return `${tracker(rewards.pathFor(db, t.id))}<p><a class="btn" href="/forum/t/${t.id}/inisiatif">Jadikan inisiatif</a> <span class="muted small">Ada idea yang boleh dilaksanakan? Hantar cadangan kepada MBS.</span></p>`;
  })()}
${posts.map((p) => `<div class="card post${p.status !== 'approved' ? ' hiddenpost' : ''}" id="p${p.id}">
<div class="row" style="justify-content:space-between"><div><strong>${esc(p.author)}</strong>${p.district_name ? ` <span class="muted small">· ${esc(p.district_name)}</span>` : ''}
<div class="muted small">${esc(fmtDb(p.created_at))}</div></div><div>${postStatus(p, isAdmin)}</div></div>
<div class="body">${esc(p.body)}</div>${reportForm(p)}</div>`).join('')}
${t.public && !t.locked ? (canPost(req.member)
    ? `<div class="card"><form class="stack" method="post" action="/forum/t/${t.id}/balas"><label>Balas<textarea name="body" required rows="4" maxlength="${forum.BODY_MAX}"></textarea></label>
<button>Hantar balasan</button></form></div>`
    : `<p>${newButton(req).replace('+ Topik baru', 'Balas')}</p>`) : ''}`);
  });

  app.post('/forum/t/:id/balas', requireMember, requirePoster, async (req, res, next) => {
    try {
      const r = await forum.reply(db, req.member.id, Number(req.params.id), req.body.body, moderator);
      res.redirect(`/forum/t/${req.params.id}?m=${POSTED[r.status]}#p${r.postId}`);
    } catch (e) {
      if (!(e instanceof auth.UserError)) return next(e);
      render(req, res, 'Ralat', `<p><a href="/forum/t/${Number(req.params.id)}">Kembali ke topik</a></p>`, err(e.message), 400);
    }
  });

  app.post('/forum/p/:id/lapor', requireMember, handle((req, res) => {
    forum.report(db, Number(req.params.id), req.member.id, req.body.reason);
    const t = db.prepare('SELECT thread_id FROM forum_posts WHERE id = ?').get(Number(req.params.id));
    res.redirect(`/forum/t/${t.thread_id}?m=reported`);
  }));

  // ---------- Initiatives (from forum topics) ----------
  const stagePill = (s) => `<span class="pill ${s === 'completed' ? 'ok' : s === 'declined' ? '' : 'pts'}">${esc(rewards.STAGES[s])}</span>`;
  const rewardPath = (R = rules.forumRates()) => `<div class="card soft"><h3 style="margin:0 0 8px">Dari Idea ke Inisiatif: ganjaran Mata Belia</h3>
<ol class="path">
<li><b>+${R.topic}</b> Mulakan topik yang diluluskan <span class="muted small">(maksimum ${R.topicMonthlyCap} topik sebulan)</span></li>
<li><b>+${R.active}</b> Topik aktif: ${R.activeRepliers} ahli lain membalas</li>
<li><b>+${R.shortlisted}</b> Jadikan cadangan inisiatif, disenarai pendek oleh MBS</li>
<li><b>+${R.approvedFounder}</b> Inisiatif diluluskan MBS <span class="muted small">(+${R.approvedTeam} setiap ahli pasukan)</span></li>
<li><b>+${R.completedFounder}</b> Inisiatif dilaksanakan sebagai program <span class="muted small">(+${R.completedTeam} setiap ahli pasukan)</span></li>
</ol><p class="small muted" style="margin:0">Jumlah sehingga ${R.topic + R.active + R.shortlisted + R.approvedFounder + R.completedFounder} mata untuk pengasas. <a href="/inisiatif">Lihat inisiatif belia</a></p></div>`;

  const tracker = (steps) => `<div class="card soft"><h3 style="margin:0 0 8px">Laluan ganjaran topik anda</h3><ol class="path track">
${steps.map((s) => `<li class="${s.done ? 'done' : ''}"><b>${s.done ? '✓' : `+${s.points}`}</b> ${esc(s.label)}${s.done ? ` <span class="muted small">+${s.points} mata</span>` : ''}</li>`).join('')}</ol></div>`;

  const initiativeForm = (t, v = {}) => `<p class="eyebrow"><a href="/forum/t/${t.id}">Kembali ke topik</a></p><h1 style="text-transform:none">Jadikan inisiatif</h1>
<p class="lead">Ubah idea anda menjadi cadangan yang boleh dinilai dan dilaksanakan oleh MBS.</p>
<div class="card" style="max-width:760px"><form class="stack" method="post" action="/forum/t/${t.id}/inisiatif">
<label>Nama inisiatif<input name="title" required maxlength="150" value="${esc(v.title ?? t.title)}"></label>
<label>Objektif dan apa yang akan dibuat<textarea name="objective" required rows="5" maxlength="2000">${esc(v.objective)}</textarea></label>
<label>Kumpulan sasar<input name="target_group" maxlength="200" placeholder="Contoh: belia luar bandar 18-25 tahun" value="${esc(v.target_group)}"></label>
<div class="two"><label>Daerah<select name="district">${opt('', 'Peringkat negeri', v.district)}${ref.districts.map((d) => opt(d.code, d.name, v.district)).join('')}</select></label>
<label>Anggaran bajet (RM, jika ada)<input name="budget" type="number" min="0" value="${esc(v.budget)}"></label></div>
<label>Bantuan yang diperlukan<textarea name="help_needed" rows="3" maxlength="1000" placeholder="Contoh: dewan, 5 sukarelawan, penaja makanan">${esc(v.help_needed)}</textarea></label>
<button class="block">Hantar cadangan</button></form></div>`;

  const threadFor = (req) => {
    const t = forum.getThread(db, Number(req.params.id));
    if (!t || !t.public) throw new auth.UserError('Topik tidak dijumpai.');
    if (t.member_id !== req.member.id) throw new auth.UserError('Hanya penulis topik boleh mencadangkan inisiatif.');
    return t;
  };
  app.get('/forum/t/:id/inisiatif', requireMember, requirePoster, handle((req, res) => {
    const t = threadFor(req);
    const existing = rewards.initiativeForThread(db, t.id);
    if (existing) return res.redirect(`/inisiatif/${existing.id}`);
    render(req, res, 'Jadikan inisiatif', initiativeForm(t));
  }));
  app.post('/forum/t/:id/inisiatif', requireMember, requirePoster, (req, res, next) => {
    let t;
    try {
      t = threadFor(req);
      const id = rewards.propose(db, req.member.id, t.id, req.body);
      res.redirect(`/inisiatif/${id}?m=proposed`);
    } catch (e) {
      if (!(e instanceof auth.UserError)) return next(e);
      if (!t) return render(req, res, 'Ralat', '', err(e.message), 400);
      render(req, res, 'Jadikan inisiatif', initiativeForm(t, req.body), err(e.message), 400);
    }
  });

  app.get('/inisiatif', (req, res) => {
    const list = rewards.listInitiatives(db, { stages: ['proposed', 'shortlisted', 'approved', 'completed'] });
    res.locals.head = head('/inisiatif', 'Inisiatif belia Selangor: idea dari Forum Belia MBS yang sedang dicadangkan, diluluskan dan dilaksanakan.');
    render(req, res, 'Inisiatif belia', `<p class="eyebrow"><a href="/forum">Forum</a></p><h1>Inisiatif belia</h1>
<p class="lead">Idea dari forum yang sedang diusahakan oleh belia Selangor. Sertai pasukan untuk menjayakannya.</p>
<div class="grid">${list.map((i) => `<a class="card pcard" style="text-decoration:none;color:inherit" href="/inisiatif/${i.id}">
${stagePill(i.stage)}<h3>${esc(i.title)}</h3><div class="muted small">${esc(i.founder)}${i.district_name ? ` · ${esc(i.district_name)}` : ''} · ${i.team_size} ahli pasukan</div></a>`).join('')
  || '<p class="muted">Belum ada inisiatif. Mulakan dengan topik di forum.</p>'}</div>${rewardPath()}`);
  });

  app.get('/inisiatif/:id', (req, res) => {
    const i = rewards.getInitiative(db, Number(req.params.id));
    if (!i) return render(req, res, 'Tidak dijumpai', '<p>Inisiatif tidak dijumpai.</p>', null, 404);
    const mine = req.member && i.team.find((m) => m.member_id === req.member.id);
    const open = ['proposed', 'shortlisted', 'approved'].includes(i.stage);
    const order = ['proposed', 'shortlisted', 'approved', 'completed'];
    const at = order.indexOf(i.stage);
    let action = '';
    if (open && req.member && !mine) {
      action = canPost(req.member) ? `<form method="post" action="/inisiatif/${i.id}/sertai"><button>Sertai pasukan</button></form>`
        : newButton(req).replace('untuk menulis', 'untuk menyertai');
    } else if (open && mine?.role === 'team') {
      action = `<form method="post" action="/inisiatif/${i.id}/keluar"><button class="secondary">Keluar pasukan</button></form>`;
    } else if (open && !req.member) action = `<a class="btn" href="/log-masuk?next=/inisiatif/${i.id}">Log masuk untuk menyertai</a>`;
    const R = rules.forumRates();
    render(req, res, i.title, `<p class="eyebrow"><a href="/inisiatif">Inisiatif belia</a></p>
<h1 style="text-transform:none">${esc(i.title)}</h1><p>${stagePill(i.stage)} <span class="muted small">dari topik <a href="/forum/t/${i.thread_id}">${esc(i.thread_title)}</a></span></p>
${i.stage !== 'declined' ? `<ol class="stages">${order.map((s, n) => `<li class="${n <= at ? 'done' : ''}">${esc(rewards.STAGES[s])}</li>`).join('')}</ol>` : ''}
<div class="split"><div class="card"><h2>Cadangan</h2><div class="body" style="white-space:pre-wrap">${esc(i.objective)}</div>
<table class="kv" style="margin-top:10px">
<tr><th>Kumpulan sasar</th><td>${esc(i.target_group) || '-'}</td></tr>
<tr><th>Daerah</th><td>${esc(i.district_name || 'Peringkat negeri')}</td></tr>
<tr><th>Anggaran bajet</th><td>${i.budget_estimate != null ? `RM${i.budget_estimate.toLocaleString('ms-MY')}` : '-'}</td></tr>
<tr><th>Bantuan diperlukan</th><td style="white-space:pre-wrap">${esc(i.help_needed) || '-'}</td></tr>
${i.program_slug ? `<tr><th>Program</th><td><a href="/program/${esc(i.program_slug)}">${esc(i.program_title)}</a></td></tr>` : ''}
${i.note ? `<tr><th>Catatan MBS</th><td>${esc(i.note)}</td></tr>` : ''}</table></div>
<div class="card"><h2>Pasukan (${i.team.length}/${R.teamMax})</h2><ul class="team">${i.team.map((m) => `<li>${esc(m.name)}${m.role === 'founder' ? ' <span class="pill pts">Pengasas</span>' : ''}</li>`).join('')}</ul>
${action}<p class="small muted">Ahli pasukan mendapat +${R.approvedTeam} mata bila diluluskan dan +${R.completedTeam} mata bila dilaksanakan.</p></div></div>`);
  });

  app.post('/inisiatif/:id/sertai', requireMember, requirePoster, handle((req, res) => {
    rewards.join(db, Number(req.params.id), req.member.id);
    res.redirect(`/inisiatif/${Number(req.params.id)}?m=joined`);
  }));
  app.post('/inisiatif/:id/keluar', requireMember, handle((req, res) => {
    rewards.leave(db, Number(req.params.id), req.member.id);
    res.redirect(`/inisiatif/${Number(req.params.id)}`);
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
    const balance = svc.pointsThisYear(db, req.member.id);
    render(req, res, 'Kehadiran direkod', `<div class="card" style="text-align:center">
<div style="width:72px;height:72px;border-radius:50%;background:var(--yellow);color:var(--red);font-size:40px;font-weight:900;display:grid;place-items:center;margin:0 auto 8px">✓</div><h2>${r.status === 'already' ? 'Kehadiran anda sudah direkodkan' : 'Kehadiran direkodkan!'}</h2>
<p>${esc(p.title)}</p>${r.status === 'checked_in' && r.points ? `<p class="big">+${r.points} mata</p>` : ''}
<p class="muted">Mata Belia tahun ini: ${balance}</p><a class="btn secondary" href="/akaun">Akaun saya</a></div>`);
  }));

  // ---------- Admin ----------
  app.use('/admin', requireMember, requireStaff);
  // Pentadbir Negeri (negeri mediator, above a daerah Mediator, below Admin) runs all
  // programs only; these pages stay with Admin (person 2026-12-19).
  app.use(['/admin/ahli', '/admin/ahli.csv', '/admin/moderasi', '/admin/inisiatif', '/admin/mediator', '/admin/buletin', '/admin/perkenalan', '/admin/tandatangan'], requireSuper);
  // Every /admin/program/:id/... page: the program must be one this person may manage.
  app.use('/admin/program/:id', (req, res, next) => {
    if (!/^\d+$/.test(req.params.id) || isSuper(req)) return next();
    const p = svc.getProgram(db, req.params.id);
    if (p && canManage(req, p)) return next();
    render(req, res, 'Tiada akses', `<p>Anda hanya boleh mengurus program ${esc(req.member.mediator.label)}.</p>`, null, 403);
  });

  // A 2027 program saved before Kategori Mata existed: it keeps its old points until staff pick one.
  const needsLevel = (p) => rules.usesLevels(p.starts_at) && !p.points_level;

  app.get('/admin', (req, res) => {
    const med = isSuper(req) ? null : req.member.mediator;
    // Active/upcoming first (soonest start on top); finished (end time passed) go to a separate list, latest first.
    const list = svc.listPrograms(db, { includeAll: true }).filter((p) => !med || med.id === null || p.district_id === med.id);
    const now = Date.now();
    const active = list.filter((p) => Date.parse(p.ends_at) >= now);
    const past = list.filter((p) => Date.parse(p.ends_at) < now).reverse();
    const table = (rows, empty) => rows.length ? `<div class="card"><table><tr><th>Program</th><th>Tarikh</th><th>Kategori</th><th>Status</th><th>Daftar</th><th></th></tr>
${rows.map((p) => `<tr><td>${esc(p.title)}</td><td>${esc(fmtDate(p.starts_at))}</td><td>${esc(svc.audienceLabel(p.audience))}</td><td>${esc(p.status)}${needsLevel(p) ? ' <span class="pill pts">Pilih Kategori Mata</span>' : ''}</td>
<td>${p.registered}${p.capacity != null ? `/${p.capacity}` : ''}</td><td><a href="/admin/program/${p.id}">Urus</a> · <a href="/admin/program/${p.id}/kemaskini">Kemaskini</a></td></tr>`).join('')}</table></div>`
      : `<div class="card"><p class="muted" style="margin:0">${empty}</p></div>`;
    const buttons = med ? `<a class="btn" href="/admin/program/baru">+ Program baru</a>`
      : `<a class="btn" href="/admin/program/baru">+ Program baru</a><a class="btn secondary" href="/admin/ahli">Senarai ahli</a><a class="btn secondary" href="/admin/moderasi">Moderasi forum (${forum.pendingCount(db)})</a><a class="btn secondary" href="/admin/inisiatif">Inisiatif</a><a class="btn secondary" href="/admin/mediator">Mediator</a><a class="btn secondary" href="/admin/buletin">Buletin bulanan</a><a class="btn secondary" href="/admin/tandatangan">Tandatangan e-sijil</a>`;
    render(req, res, 'Admin', `<p class="eyebrow">${!med ? 'Papan pentadbir' : med.id === null ? 'Pentadbir Negeri' : `Mediator · ${esc(med.label)}`}</p><h1>${med?.id ? `Program ${esc(med.label)}` : 'Urus program'}</h1>
${med ? `<p class="muted">Anda dilantik oleh Admin sebagai ${med.id === null ? 'Pentadbir Negeri' : 'Mediator'}. Anda boleh menambah dan mengurus program ${med.id ? `peringkat ${esc(med.label)} sahaja` : 'MBS peringkat negeri dan semua daerah'}.</p>` : ''}<p class="row">${buttons}</p>
<h2 id="aktif">Program Aktif &amp; Akan Datang (${active.length})</h2>
${table(active, 'Tiada program aktif atau akan datang.')}
<h2 id="berlangsung">Program Telah Berlangsung (${past.length})</h2>
${table(past, 'Belum ada program yang telah berlangsung.')}`);
  });

  // v.id set = editing an existing program.
  const programForm = (v = {}, med = null) => `<div class="card"><h2>${v.id ? 'Kemaskini program' : 'Program baru'}</h2><form class="stack" method="post" enctype="multipart/form-data" action="${v.id ? `/admin/program/${v.id}/kemaskini` : '/admin/program/baru'}">
<label>Tajuk<input name="title" required value="${esc(v.title)}"></label>
<label>Penerangan<textarea name="description" rows="5">${esc(v.description)}</textarea></label>
<label>Lokasi<input name="location" value="${esc(v.location)}"></label>
<fieldset><legend>Poster</legend>
${v.poster_at ? `<p style="margin:0 0 8px"><img src="/program/${v.id}/poster?v=${encodeURIComponent(v.poster_at)}" alt="Poster semasa" style="max-width:220px;border-radius:12px;display:block"></p>
<label style="display:flex;gap:8px;font-weight:400"><input type="checkbox" name="remove_poster" value="1"> Buang poster ini</label>` : ''}
<label>${v.poster_at ? 'Tukar poster' : 'Muat naik poster'}<input type="file" name="poster" accept="image/jpeg,image/png,image/webp"></label>
<span class="hint">JPG, PNG atau WebP, maksimum 5 MB. Dipaparkan di halaman program dan senarai program.${v.id ? '' : ' Jika ada ralat pada borang, sila pilih fail semula.'}</span></fieldset>
${med ? `<label>Peringkat<select name="district" disabled>${opt(med.code, med.option, med.code)}</select></label><span class="hint">Sebagai Mediator, program anda sentiasa ${med.id ? `peringkat ${esc(med.label)}` : 'peringkat negeri'}.</span>`
  : `<label>Peringkat<select name="district">${svc.SCOPES.map(([c, label]) => opt(c, label, v.district)).join('')}${opt('', 'Negeri (semua daerah)', v.district ?? '')}${ref.districts.map((d) => opt(d.code, `Daerah ${d.name}`, v.district)).join('')}</select></label>`}
<fieldset><legend>Kategori Program</legend>
${svc.AUDIENCES.map(([c, label, hint]) => `<label style="display:flex;gap:8px;font-weight:400;align-items:flex-start;margin:0 0 6px"><input type="radio" name="audience" value="${c}"${(v.audience || 'umum') === c ? ' checked' : ''} style="margin-top:4px"><span><b>${esc(label)}</b><br><span class="hint">${esc(hint)}</span></span></label>`).join('')}
<p class="hint" style="margin:4px 0 0">Program Pimpinan Sahaja dan Jemputan Khusus tidak dipaparkan kepada orang awam atau ahli lain.${v.id ? '' : ' Untuk Jemputan Khusus, pilih nama ahli di halaman Urus program selepas simpan.'}</p></fieldset>
<fieldset><legend>Minat berkaitan</legend><p class="hint" style="margin:0 0 8px">Program ini akan dicadangkan kepada ahli yang memilih minat ini.</p>
<div class="chips">${ref.interests.map((i) => `<label class="chip"><input type="checkbox" name="interests" value="${esc(i.code)}"${[].concat(v.interests ?? []).includes(i.code) ? ' checked' : ''}><span>${esc(i.name)}</span></label>`).join('')}</div></fieldset>
<label>Mula (waktu Malaysia)<input type="datetime-local" name="starts_at" required value="${esc(v.starts_at)}"></label>
<label>Tamat (waktu Malaysia)<input type="datetime-local" name="ends_at" required value="${esc(v.ends_at)}"></label>
<label>Kapasiti (kosongkan jika tiada had)<input type="number" min="1" name="capacity" placeholder="Contoh: 100" value="${esc(v.capacity)}">
<span class="hint">Jumlah maksimum peserta. Contoh: isi 100 jika dewan muat 100 orang; pendaftaran ditutup sendiri apabila penuh.</span></label>
<label id="mata-kat">Kategori Mata<select name="points_level"><option value="">Pilih kategori</option>${rules.PROGRAM_LEVELS.map(([c, label, pts]) => opt(c, `${label} (${pts} mata)`, v.points_level ?? (!v.id && med?.id ? 'daerah' : ''))).join('')}</select>
<span class="hint">Program mulai 1 Januari 2027: mata bila hadir ikut kategori ini. <b>Jemputan Luar</b> hanya untuk wakil MBS ke program kecil-kecilan, termasuk mesyuarat. Program besar seperti HBN ikut peringkatnya, contohnya Kebangsaan.</span></label>
<label id="mata-manual">Mata bila hadir<input type="number" min="0" name="points" value="${esc(v.points ?? 10)}">
<span class="hint">Untuk program pada tahun 2026 sahaja.</span></label>
<label id="e-sijil" style="display:flex;gap:8px;font-weight:400;align-items:flex-start"><input type="checkbox" name="certificate" value="1"${(v.certificate ?? v.title === undefined) ? ' checked' : ''} style="margin-top:4px"><span><b>Beri e-sijil kepada peserta yang hadir</b><br><span class="hint">E-sijil keluar dalam akaun ahli selepas program tamat. Buang tanda ini untuk mesyuarat atau program yang tidak perlu sijil.</span></span></label>
<script>(function(){var s=document.querySelector('[name=starts_at]'),k=document.getElementById('mata-kat'),m=document.getElementById('mata-manual'),e=document.getElementById('e-sijil');
var upd=function(){var n=!s.value||s.value>='2027';k.hidden=!n;k.querySelector('select').required=n;m.hidden=n;e.hidden=!n};s.addEventListener('input',upd);upd()})()</script>
<label style="display:flex;gap:8px;font-weight:400"><input type="checkbox" name="allow_walk_in" value="1" ${v.allow_walk_in ? 'checked' : ''}> Benarkan peserta walk-in daftar masuk tanpa pendaftaran awal</label>
<label>Status<select name="status">${opt('published', 'Terbit', v.status)}${opt('draft', 'Draf', v.status)}${v.id ? opt('closed', 'Ditutup', v.status) + opt('cancelled', 'Dibatalkan', v.status) : ''}</select></label>
${v.id ? '<p class="hint" style="margin:0">Pautan program dan kod QR kekal sama. Perubahan mata hanya untuk daftar masuk selepas ini.</p>' : ''}
<button>Simpan</button></form>${v.id ? `<p><a href="/admin/program/${v.id}">Batal</a></p>` : ''}</div>`;

  // Stored program -> form values (Malaysia time for the datetime-local inputs).
  const toMyt = (iso) => new Date(new Date(iso).getTime() + 8 * 3600e3).toISOString().slice(0, 16);
  const programValues = (p) => ({
    id: p.id, title: p.title, description: p.description, location: p.location, status: p.status, audience: p.audience,
    district: p.scope || (p.district_id ? db.prepare('SELECT code FROM districts WHERE id = ?').get(p.district_id)?.code : ''),
    interests: members.programInterests(db, p.id).map((i) => i.code),
    starts_at: toMyt(p.starts_at), ends_at: toMyt(p.ends_at), capacity: p.capacity ?? '', points: p.points, points_level: p.points_level, allow_walk_in: p.allow_walk_in, certificate: p.certificate,
    poster_at: p.poster_at,
  });

  // Poster upload: kept in memory, then checked and stored by svc.setPoster.
  const signatureUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: certs.SIGNATURE_MAX, files: 1, fields: 10 } }).single('image');
  const posterUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: svc.POSTER_MAX, files: 1, fields: 40 } }).single('poster');
  const withPoster = (handler) => (req, res, next) => posterUpload(req, res, (e) => {
    if (e) {
      req.posterError = e.code === 'LIMIT_FILE_SIZE' ? 'Poster terlalu besar (had 5 MB).' : 'Muat naik poster gagal.';
      req.body = req.body || {};
    }
    handler(req, res, next);
  });
  const savePoster = (req, id) => {
    if (req.file?.size) svc.setPoster(db, id, req.file.buffer);
    else if (req.body.remove_poster) svc.removePoster(db, id);
  };

  // The daerah a mediator's form is locked to (null for admin and negeri mediators, who pick any peringkat).
  const medOf = (req) => (isSuper(req) || req.member.mediator?.id == null ? null : req.member.mediator);
  // A mediator can't move a program out of their daerah, whatever the form sends.
  const scoped = (req) => (medOf(req) ? { ...req.body, district: medOf(req).code } : req.body);

  app.get('/admin/program/baru', (req, res) => render(req, res, 'Program baru', programForm({}, medOf(req))));
  app.post('/admin/program/baru', withPoster((req, res) => {
    try {
      if (req.posterError) throw new auth.UserError(req.posterError);
      if (req.file?.size && !svc.posterOk(req.file.buffer)) throw new auth.UserError('Poster mesti gambar JPG, PNG atau WebP.');
      const body = scoped(req);
      const id = svc.createProgram(db, { ...body, starts_at: myt(body.starts_at), ends_at: myt(body.ends_at) }, req.member.id, { requireLevel: true });
      savePoster(req, id);
      res.redirect(`/admin/program/${id}?m=created`);
    } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      render(req, res, 'Program baru', programForm(req.body, medOf(req)), err(e.message), 400);
    }
  }));

  app.get('/admin/program/:id/kemaskini', (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    render(req, res, 'Kemaskini program', programForm(programValues(p), medOf(req)));
  });
  app.post('/admin/program/:id/kemaskini', withPoster((req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    try {
      if (req.posterError) throw new auth.UserError(req.posterError);
      if (req.file?.size && !svc.posterOk(req.file.buffer)) throw new auth.UserError('Poster mesti gambar JPG, PNG atau WebP.');
      const body = scoped(req);
      svc.updateProgram(db, p.id, { ...body, starts_at: myt(body.starts_at), ends_at: myt(body.ends_at) }, { requireLevel: true });
      savePoster(req, p.id);
      res.redirect(`/admin/program/${p.id}?m=updated`);
    } catch (e) {
      if (!(e instanceof auth.UserError)) throw e;
      render(req, res, 'Kemaskini program', programForm({ ...req.body, id: p.id, poster_at: p.poster_at }, medOf(req)), err(e.message), 400);
    }
  }));

  app.get('/admin/program/:id', (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return render(req, res, 'Tidak dijumpai', '<p>Program tidak dijumpai.</p>', null, 404);
    const people = svc.attendees(db, p.id);
    const attended = people.filter((a) => a.status === 'attended').length;
    certs.issueDue(db, { programId: p.id });
    const sijil = new Map(certs.forProgram(db, p.id).map((c) => [c.member_id, c]));
    const certForm = (c, action, label) => `<form method="post" action="/admin/program/${p.id}/e-sijil/${c.id}/${action}"><button class="secondary" style="padding:4px 10px">${label}</button></form>`;
    const certCell = (c) => (!c ? '' : `<div class="row" style="gap:6px">${c.cancelled_at ? `<span class="pill warn">E-sijil dibatalkan</span>${certForm(c, 'pulih', 'Pulihkan')}`
      : `<a href="${certPdf(c)}">E-sijil</a>${c.name !== c.current_name ? certForm(c, 'nama', 'Guna nama terkini') : ''}${certForm(c, 'batal', 'Batalkan')}`}</div>`);
    render(req, res, p.title, `<h1>${esc(p.title)}</h1>
<p>${audiencePill(p.audience) || '<span class="pill">Umum</span>'}</p>
${shortUrl(req, p) ? `<div class="card"><h3 style="margin:0 0 8px">Pautan pendek program</h3>${shareBox(shortUrl(req, p))}<p class="hint" style="margin:8px 0 0">Kongsi pautan ini di WhatsApp, poster atau media sosial.${p.audience && p.audience !== 'umum' ? ' Program ini terhad: hanya ahli yang layak boleh membukanya.' : ''}</p></div>` : ''}
<p><a class="btn" href="/admin/program/${p.id}/qr" target="_blank">Buka skrin QR daftar masuk</a>
<a class="btn secondary" href="/admin/program/${p.id}/kemaskini">Kemaskini program</a>
<a class="btn secondary" href="/admin/program/${p.id}/peserta.csv">Muat turun senarai (CSV)</a>
<a class="btn secondary" href="/program/${esc(p.slug)}">Halaman awam</a></p>
<div class="card"><strong>${people.length}</strong> berdaftar · <strong>${attended}</strong> hadir · ${p.points} mata setiap peserta${p.points_level ? ` (${esc(rules.levelLabel(p.points_level))})` : ''}${needsLevel(p) ? ` · <a href="/admin/program/${p.id}/kemaskini"><b>Pilih Kategori Mata 2027</b></a>` : ''}
· <strong>${members.matchingMemberCount(db, p.id)}</strong> ahli berminat${p.district_name ? ` di Daerah ${esc(p.district_name)}` : ''}${certs.available(p.starts_at) ? `<br>E-sijil: ${certNote(p, sijil.size)}` : ''}</div>
<div class="card"><table><tr><th>Nama</th><th>Daerah</th><th>Badan</th><th>Telefon</th><th>Status</th><th></th></tr>
${people.map((a) => `<tr><td>${esc(a.name)}${a.walk_in ? ' <span class="pill">walk-in</span>' : ''}<div class="muted small">${esc(a.email)}</div></td><td>${esc(a.district_name)}</td><td class="small">${esc(a.affiliate_name)}</td><td>${esc(a.phone)}</td>
<td>${a.status === 'attended' ? '<span class="pill ok">Hadir</span>' : 'Berdaftar'}</td>
<td>${a.status === 'attended' ? certCell(sijil.get(a.member_id)) : `<form method="post" action="/admin/program/${p.id}/hadir/${a.member_id}"><button class="secondary" style="padding:4px 10px">Tanda hadir</button></form>`}</td></tr>`).join('')}
</table></div>${addAttendCard(p, req.query.tambah)}${p.audience === 'jemputan' ? inviteCard(p, req.query.cari) : ''}`);
  });

  const certNote = (p, issued) => {
    if (!p.certificate) return `<b>tidak diberi</b>${issued ? ` (${issued} yang sudah dikeluarkan masih sah)` : ''}`;
    if (!certs.signerFor(db, p.starts_at)) return '<span class="pill warn">Menunggu tandatangan Presiden</span> Admin perlu menambahnya sebelum e-sijil boleh dikeluarkan.';
    return Date.parse(p.ends_at) < Date.now() ? `<b>${issued}</b> dikeluarkan` : 'dikeluarkan selepas program tamat kepada peserta yang hadir';
  };
  app.post('/admin/program/:id/e-sijil/:certId/:action', handle((req, res) => {
    certs.change(db, Number(req.params.id), Number(req.params.certId), req.params.action);
    res.redirect(`/admin/program/${req.params.id}?m=certchanged`);
  }));

  // Add members who came but never registered (walk-ins who missed the QR), any time,
  // also after the program ended. Shows name, daerah and jawatan only, so a Mediator can use it.
  const addAttendCard = (p, q) => {
    const found = svc.attendCandidates(db, p.id, q);
    const jaw = (id) => members.positionsText(members.memberPositions(db, id));
    const ended = Date.parse(p.ends_at) < Date.now();
    return `<div class="card" id="tambah-hadir"><h2>Tambah peserta hadir</h2>
<p class="muted small" style="margin-top:0">Untuk ahli yang hadir tetapi tidak mendaftar atau tidak sempat imbas QR${ended ? '. Program ini sudah selesai, tetapi kehadiran masih boleh ditambah' : ''}. Mereka akan ditanda hadir (walk-in) dan menerima ${p.points} mata.</p>
<form class="row" method="get" action="/admin/program/${p.id}#tambah-hadir"><input name="tambah" placeholder="Cari nama ahli (sekurang-kurangnya 2 huruf)" value="${esc(q)}" style="flex:1;min-width:220px"><button class="secondary">Cari</button></form>
${q ? (found.length ? `<form method="post" action="/admin/program/${p.id}/tambah-hadir"><table><tr><th></th><th>Nama</th><th>Daerah</th><th>Jawatan</th></tr>
${found.map((m) => `<tr><td><input type="checkbox" name="member_id" value="${m.id}"></td><td>${esc(m.name)}</td><td>${esc(m.district_name)}</td><td class="small">${esc(jaw(m.id))}</td></tr>`).join('')}
</table><p><button>Tanda hadir ahli dipilih</button></p></form>` : '<p class="muted">Tiada ahli dijumpai dengan nama itu (atau mereka sudah ada dalam senarai peserta). Orang yang belum ada akaun perlu daftar akaun ahli dahulu.</p>') : ''}</div>`;
  };
  app.post('/admin/program/:id/tambah-hadir', handle((req, res) => {
    const n = svc.addAttendees(db, Number(req.params.id), req.body.member_id, req.member.id);
    res.redirect(`/admin/program/${req.params.id}?m=${n ? 'added' : 'addnone'}`);
  }));

  // Kategori Jemputan Khusus: pick members by name. Shows name, daerah and jawatan only.
  const inviteCard = (p, q) => {
    const list = svc.invitees(db, p.id);
    const found = svc.inviteCandidates(db, p.id, q);
    const jaw = (id) => members.positionsText(members.memberPositions(db, id));
    return `<div class="card" id="jemputan"><h2>Senarai jemputan (${list.length})</h2>
<p class="muted small" style="margin-top:0">Hanya ahli dalam senarai ini boleh melihat dan mendaftar program ini. Mereka akan nampak program ini di halaman Program dan Akaun mereka.</p>
<form class="row" method="get" action="/admin/program/${p.id}#jemputan"><input name="cari" placeholder="Cari nama ahli (sekurang-kurangnya 2 huruf)" value="${esc(q)}" style="flex:1;min-width:220px"><button class="secondary">Cari</button></form>
${q ? (found.length ? `<form method="post" action="/admin/program/${p.id}/jemput"><table><tr><th></th><th>Nama</th><th>Daerah</th><th>Jawatan</th></tr>
${found.map((m) => `<tr><td><input type="checkbox" name="member_id" value="${m.id}"></td><td>${esc(m.name)}${m.mbs_position ? ' <span class="pill kat">Pimpinan MBS</span>' : ''}</td><td>${esc(m.district_name)}</td><td class="small">${esc(jaw(m.id))}</td></tr>`).join('')}
</table><p><button>Jemput ahli dipilih</button></p></form>` : '<p class="muted">Tiada ahli dijumpai dengan nama itu (atau mereka sudah dijemput).</p>') : ''}
${list.length ? `<table><tr><th>Nama</th><th>Daerah</th><th>Jawatan</th><th>Status</th><th></th></tr>
${list.map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.district_name)}</td><td class="small">${esc(jaw(m.id))}</td>
<td>${m.reg_status === 'attended' ? '<span class="pill ok">Hadir</span>' : m.reg_status ? 'Berdaftar' : '<span class="muted">Belum daftar</span>'}</td>
<td><form method="post" action="/admin/program/${p.id}/jemput/${m.id}/batal"><button class="secondary" style="padding:4px 10px">Buang</button></form></td></tr>`).join('')}</table>`
    : '<p class="muted">Belum ada ahli dijemput.</p>'}</div>`;
  };
  app.post('/admin/program/:id/jemput', (req, res) => {
    svc.invite(db, Number(req.params.id), req.body.member_id, req.member.id);
    res.redirect(`/admin/program/${req.params.id}?m=invited#jemputan`);
  });
  app.post('/admin/program/:id/jemput/:memberId/batal', (req, res) => {
    svc.uninvite(db, Number(req.params.id), Number(req.params.memberId));
    res.redirect(`/admin/program/${req.params.id}?m=uninvited#jemputan`);
  });

  app.post('/admin/program/:id/hadir/:memberId', handle((req, res) => {
    svc.manualCheckIn(db, Number(req.params.id), Number(req.params.memberId), req.member.id);
    res.redirect(`/admin/program/${req.params.id}?m=marked`);
  }));

  app.get('/admin/program/:id/peserta.csv', (req, res) => {
    const p = svc.getProgram(db, req.params.id);
    if (!p) return res.sendStatus(404);
    const rows = [['Nama', 'E-mel', 'Telefon', 'Jantina', 'Daerah', 'Badan', 'Status', 'Walk-in', 'Masa daftar masuk']]
      .concat(svc.attendees(db, p.id).map((a) => [a.name, a.email, a.phone, a.gender, a.district_name, a.affiliate_name,
        a.status, a.walk_in ? 'Ya' : '', a.checked_in_at]));
    sendCsv(res, `peserta-${p.slug}.csv`, rows);
  });

  // ---------- Tandatangan e-sijil (Admin only) ----------
  const dayText = (ymd) => certs.dateText(`${ymd}T00:00:00+08:00`, `${ymd}T00:00:00+08:00`);
  const signerPage = (v = {}) => {
    const list = certs.listSigners(db), today = certs.mytDay();
    const current = list.find((s) => s.effective_from <= today);
    const state = (s) => (s === current ? '<span class="pill ok">Semasa</span>' : s.effective_from > today ? '<span class="pill pts">Akan datang</span>' : '<span class="pill">Terdahulu</span>');
    return `<p class="eyebrow"><a href="/admin">Papan pentadbir</a></p><h1>Tandatangan e-sijil</h1>
<p class="muted">Nama dan tandatangan Presiden dicetak pada setiap e-sijil, mengikut tarikh mula program. E-sijil yang sudah dikeluarkan tidak berubah.</p>
<div class="card">${list.length ? `<table><tr><th>Presiden</th><th>Tandatangan</th><th>Berkuat kuasa</th><th></th></tr>
${list.map((s) => `<tr><td><b>${esc(s.name)}</b><br>${state(s)}</td><td><img src="/admin/tandatangan/${s.id}/gambar" alt="Tandatangan ${esc(s.name)}" style="max-width:180px;max-height:70px;display:block"></td>
<td>${esc(dayText(s.effective_from))}<div class="muted small">${s.used} e-sijil</div></td>
<td><div class="row"><a class="btn secondary" style="padding:6px 14px" href="/admin/tandatangan/${s.id}/contoh.pdf" target="_blank">Contoh e-sijil</a>${s.used ? '' : `<form method="post" action="/admin/tandatangan/${s.id}/padam"><button class="secondary" style="padding:6px 14px">Padam</button></form>`}</div></td></tr>`).join('')}</table>`
    : '<p style="margin:0"><b>Belum ada tandatangan.</b> E-sijil tidak dikeluarkan sehingga tandatangan Presiden ditambah.</p>'}</div>
<div class="card" style="max-width:620px"><h2>${list.length ? 'Tukar penandatangan' : 'Tambah tandatangan Presiden'}</h2>
<form class="stack" method="post" enctype="multipart/form-data" action="/admin/tandatangan">
<label>Nama penuh Presiden<input name="name" required maxlength="100" value="${esc(v.name)}" placeholder="Seperti yang akan dicetak pada e-sijil"></label>
<label>Gambar tandatangan<input type="file" name="image" required accept="image/png,image/jpeg"><span class="hint">PNG latar lutsinar paling sesuai. JPG berlatar putih juga boleh. Ruang kosong di sekeliling tandatangan dibuang secara automatik. Maksimum 2 MB.</span></label>
<label>Berkuat kuasa mulai<input type="date" name="effective_from" required value="${esc(v.effective_from || (list.length ? today : '2027-01-01'))}"><span class="hint">Program yang bermula pada atau selepas tarikh ini guna tandatangan ini. Program sebelumnya kekal dengan Presiden terdahulu.</span></label>
<button>Simpan</button></form></div>`;
  };
  app.get('/admin/tandatangan', (req, res) => render(req, res, 'Tandatangan e-sijil', signerPage()));
  app.post('/admin/tandatangan', (req, res, next) => signatureUpload(req, res, async (e) => {
    try {
      if (e) throw new auth.UserError(e.code === 'LIMIT_FILE_SIZE' ? 'Gambar tandatangan terlalu besar (had 2 MB).' : 'Muat naik gambar gagal.');
      await certs.addSigner(db, { ...req.body, image: req.file?.buffer }, req.member.id);
      res.redirect('/admin/tandatangan?m=signeradded');
    } catch (x) {
      if (!(x instanceof auth.UserError)) return next(x);
      render(req, res, 'Tandatangan e-sijil', signerPage(req.body), err(x.message), 400);
    }
  }));
  app.get('/admin/tandatangan/:id/gambar', (req, res) => {
    const s = certs.getSigner(db, req.params.id);
    if (!s) return res.sendStatus(404);
    res.set({ 'Content-Type': s.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(s.image));
  });
  app.get('/admin/tandatangan/:id/contoh.pdf', handle(async (req, res) => {
    const s = certs.getSigner(db, req.params.id);
    if (!s) return res.sendStatus(404);
    sendPdf(res, 'contoh-e-sijil.pdf', await certs.samplePdf(s, origin(req)));
  }));
  app.post('/admin/tandatangan/:id/padam', handle((req, res) => {
    certs.removeSigner(db, req.params.id);
    res.redirect('/admin/tandatangan?m=signerremoved');
  }));

  // Member directory. Shows IC as last 4 digits only; no export of IC at all.
  const memberFilters = (q) => ({
    district: q.district || '', affiliate: q.affiliate || '', interest: q.interest || '', gender: q.gender || '',
    position: q.position === 'ya' ? 'ya' : '', q: String(q.q || '').slice(0, 60),
  });
  const referralText = (m) => (m.referral_source === 'ahli' ? `@${m.referrer_username || '?'}`
    : [referral.sourceName(m.referral_source), m.referral_detail].filter(Boolean).join(': '));

  app.get('/admin/perkenalan', (req, res) => {
    const st = referral.stats(db), total = st.sources.reduce((a, r) => a + r.n, 0);
    render(req, res, 'Siapa perkenalkan MBS', `<p class="eyebrow">Papan pentadbir</p><h1>Siapa perkenalkan MBS</h1>
<p class="muted">Jawapan ahli kepada "Siapa perkenalkan MBS kepada anda?". ${st.unanswered} ahli belum menjawab (akaun sebelum soalan ini).</p>
<div class="split"><div class="card" style="margin:0"><h2 style="margin-top:0">Sumber</h2>${st.sources.length ? `<table><tr><th>Sumber</th><th>Ahli</th><th>%</th></tr>
${st.sources.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.n}</td><td>${Math.round((100 * r.n) / total)}%</td></tr>`).join('')}</table>` : '<p class="muted">Belum ada jawapan.</p>'}</div>
<div class="card" style="margin:0"><h2 style="margin-top:0">Pengenal teratas</h2>${st.top.length ? `<table><tr><th>Ahli</th><th>Mendaftar</th><th>Hadir program</th></tr>
${st.top.map((r) => `<tr><td>${esc(r.name)} <span class="muted small">@${esc(r.username || '-')}</span></td><td>${r.joined}</td><td>${r.attended}</td></tr>`).join('')}</table>` : '<p class="muted">Belum ada.</p>'}</div></div>
<p class="small muted">Mata pengenal bagi setiap ahli baru yang melengkapkan profil, ikut umur ahli baru: ${esc(referral.bandText())}.</p>
<p><a class="btn secondary" href="/admin/ahli">Kembali ke senarai ahli</a></p>`);
  });

  // members.created_at is SQLite UTC ('YYYY-MM-DD HH:MM:SS'); show the Malaysian date, e.g. "21 Dis 2026".
  const joinedTime = (s) => (s ? new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'))
    .toLocaleTimeString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', hour: 'numeric', minute: '2-digit' }) : '');
  const joinedDate = (s) => (s ? new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'))
    .toLocaleDateString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric' }) : '');

  const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);
  const membershipDashboard = (st) => {
    const now = new Date();
    const ageBands = [['15 - 17', 15, 17], ['18 - 24', 18, 24], ['25 - 30', 25, 30], ['31 dan ke atas', 31, 999]]
      .map(([label, lo, hi]) => [label, st.birthDates.filter((b) => { const a = pii.ageOn(b, now); return a >= lo && a <= hi; }).length]);
    const aged = st.birthDates.length;
    const maxMonth = Math.max(1, ...st.monthly.map((m) => m.n));
    const monthName = (ym) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString('ms-MY', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const bars = (rows, total) => rows.map(([label, n]) => `<div class="bar"><span>${esc(label)}</span><i><b style="width:${pct(n, total)}%"></b></i><em>${n}</em></div>`).join('');
    const shareBars = (rows, total) => rows.map((r) => {
      const share = ((100 * r.n) / total).toFixed(1);
      return `<div class="bar wide"><span title="${esc(r.name)}">${esc(r.name)}</span><i><b style="width:${share}%"></b></i><em>${share}% <small>(${r.n})</small></em></div>`;
    }).join('');
    const raced = st.races.reduce((a, r) => a + r.n, 0); // members who answered
    const maxDistrict = Math.max(1, ...st.districts.map((d) => d.n));
    const delta = st.month - st.last_month;
    return `<section class="mstats">
<div class="kpis">
<div class="kpi"><span>Jumlah ahli</span><b>${st.total.toLocaleString('en-US')}</b><small>${st.complete} profil lengkap (${pct(st.complete, st.total)}%)</small></div>
<div class="kpi"><span>Baru bulan ini</span><b>${st.month}</b><small>${delta === 0 ? 'Sama seperti' : delta > 0 ? `+${delta} berbanding` : `${delta} berbanding`} bulan lepas (${st.last_month})</small></div>
<div class="kpi"><span>7 hari lepas</span><b>${st.week}</b><small>${st.today} mendaftar hari ini</small></div>
<div class="kpi"><span>Ada jawatan</span><b>${st.with_position}</b><small>${pct(st.with_position, st.total)}% daripada ahli</small></div>
</div>
<div class="mgrid">
<div class="card"><h3>Pendaftaran 6 bulan</h3><div class="cols">${st.monthly.map((m) => `<div><em>${m.n}</em><i style="height:${Math.round((100 * m.n) / maxMonth)}%"></i><span>${esc(monthName(m.ym))}</span></div>`).join('')}</div></div>
<div class="card"><h3>Ikut daerah</h3>${st.districts.map((d) => `<div class="bar"><span>${esc(d.name)}</span><i><b style="width:${Math.round((100 * d.n) / maxDistrict)}%"></b></i><em>${d.n}</em></div>`).join('')}</div>
<div class="card"><h3>Jantina dan umur</h3>${bars([['Lelaki', st.male], ['Perempuan', st.female]], st.male + st.female)}
<div style="height:10px"></div>${bars(ageBands, aged)}
${st.underMinAge || st.noGuardian || st.emailPending ? `<p class="small muted" style="margin:10px 0 0">${[st.underMinAge && `${st.underMinAge} ahli bawah ${members.MIN_AGE} tahun`, st.noGuardian && `${st.noGuardian} ahli bawah 18 tahun belum ada persetujuan penjaga`, st.emailPending && `${st.emailPending} e-mel belum disahkan`].filter(Boolean).join('. ')}.</p>` : ''}</div>
<div class="card"><h3>Komposisi kaum</h3>${raced ? shareBars(st.races, raced) : '<p class="muted small">Belum ada jawapan.</p>'}
<p class="small muted" style="margin:10px 0 0">${raced ? `Peratus daripada ${raced} ahli yang menyatakan kaum. ` : ''}${st.total - raced} ahli belum menyatakan.</p></div>
<div class="card full"><h3>Minat &amp; kecenderungan</h3>${st.withInterest ? `<div class="barcols">${shareBars(st.interests, st.withInterest)}</div>` : '<p class="muted small">Belum ada jawapan.</p>'}
<p class="small muted" style="margin:10px 0 0">${st.withInterest ? `Peratus daripada ${st.withInterest} ahli yang memilih minat. Seorang ahli boleh memilih lebih daripada satu, jadi jumlah boleh melebihi 100%. ` : ''}${st.total - st.withInterest} ahli belum memilih.</p></div>
<div class="card full"><h3>Badan teratas</h3>${st.affiliates.length ? bars(st.affiliates.map((a) => [a.name, a.n]), st.affiliates[0].n) : '<p class="muted small">Belum ada.</p>'}
<p class="small muted" style="margin:10px 0 0">${st.individu} ahli individu (tiada badan)</p></div>
</div></section>`;
  };

  app.get('/admin/ahli', (req, res) => {
    const f = memberFilters(req.query);
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    // No search or filter: only the 10 newest sign-ups. A search shows every match, newest first.
    const list = members.listMembers(db, qs ? f : { limit: 10 });
    const st = members.membershipStats(db);
    render(req, res, 'Senarai ahli', `<p class="eyebrow">Papan pentadbir</p><h1>Senarai ahli</h1>
${membershipDashboard(st)}
<form class="card filters" method="get" action="/admin/ahli">
<input name="q" placeholder="Cari nama, e-mel atau nama pengguna" value="${esc(f.q)}">
<select name="district">${opt('', 'Semua daerah', f.district)}${ref.districts.map((d) => opt(d.code, d.name, f.district)).join('')}</select>
<select name="affiliate">${opt('', 'Semua badan', f.affiliate)}${opt('individu', 'Ahli individu', f.affiliate)}${ref.affiliates.map((a) => opt(a.code, a.name, f.affiliate)).join('')}</select>
<select name="interest">${opt('', 'Semua minat', f.interest)}${ref.interests.map((i) => opt(i.code, i.name, f.interest)).join('')}</select>
<select name="gender">${opt('', 'Semua jantina', f.gender)}${ref.genders.map(([c, n]) => opt(c, n, f.gender)).join('')}</select>
<select name="position">${opt('', 'Semua ahli', f.position)}${opt('ya', 'Ada jawatan', f.position)}</select>
<button>Tapis</button></form>
<p class="row">${qs ? `<strong>${list.length}</strong> ahli sepadan` : `<span><strong>${list.length}</strong> ahli paling baru mendaftar <span class="muted">(daripada ${st.total})</span></span>`} <a class="btn secondary" style="padding:6px 14px" href="/admin/ahli.csv${qs ? `?${qs}` : ''}">Muat turun CSV</a> <a class="btn secondary" style="padding:6px 14px" href="/admin/perkenalan">Siapa perkenalkan MBS</a></p>
<div class="card" style="overflow-x:auto"><table><tr><th>Nama</th><th>MyKad</th><th>Umur</th><th>Jantina</th><th>Daerah</th><th>Badan</th><th>Jawatan</th><th>Minat</th><th>Diperkenalkan</th><th>Daftar sejak</th><th></th></tr>
${list.map((m) => `<tr><td>${esc(m.name)}<div class="muted small">${esc(m.email)}</div></td><td class="small" style="white-space:nowrap">${esc(pii.maskIc(m.ic_last4))}</td>
<td>${m.birth_date ? pii.ageOn(m.birth_date) : ''}</td><td>${esc(m.gender || '')}</td><td>${esc(m.district_name)}</td>
<td class="small">${esc(m.affiliate_name || m.affiliate_other || (m.district_name ? 'Individu' : ''))}</td><td class="small">${esc(m.positions)}</td><td class="small">${esc(m.interests)}</td>
<td class="small">${esc(referralText(m))}${m.referred_count ? `<div class="muted">Perkenal ${m.referred_count} ahli</div>` : ''}</td>
<td class="small" style="white-space:nowrap">${esc(joinedDate(m.created_at))}<div class="muted">${esc(joinedTime(m.created_at))}</div></td>
<td><form method="post" action="/admin/ahli/${m.id}/kata-laluan" onsubmit="return confirm('Set semula kata laluan ahli ini? Kata laluan lama tidak akan berfungsi lagi.')"><button class="secondary" style="padding:4px 10px;white-space:nowrap">Set semula kata laluan</button></form></td></tr>`).join('')}</table></div>`);
  });

  // Forgotten password: a temporary one, shown once to the admin only.
  app.post('/admin/ahli/:id/kata-laluan', (req, res) => {
    const m = db.prepare('SELECT id, name, email FROM members WHERE id = ? AND deleted_at IS NULL').get(Number(req.params.id));
    if (!m) return render(req, res, 'Tidak dijumpai', '<p>Ahli tidak dijumpai.</p>', null, 404);
    const temp = auth.tempPassword();
    auth.setPassword(db, m.id, temp, { keepSession: m.id === req.member.id ? req.sessionId : null });
    console.log(`[admin] ${req.member.email} reset the password of member ${m.id}`);
    res.set('Cache-Control', 'no-store');
    render(req, res, 'Kata laluan sementara', `<div class="card" style="max-width:560px"><p class="eyebrow">Senarai ahli</p>
<h1 style="text-transform:none;font-size:26px">Kata laluan sementara</h1>
<p>${esc(m.name)}<br><span class="muted">${esc(m.email)}</span></p>
<p class="big" style="font-family:ui-monospace,monospace;letter-spacing:1px;user-select:all">${esc(temp)}</p>
<p>Berikan kata laluan ini kepada ahli secara peribadi (contohnya WhatsApp terus kepada ahli). Ia hanya dipaparkan sekali. Minta ahli log masuk dan tukar kata laluan di <b>Akaun saya</b> &rarr; <b>Tukar kata laluan</b>.</p>
<p class="small muted">Semua peranti ahli ini telah dilog keluar.</p>
<p><a class="btn secondary" href="/admin/ahli">Kembali ke senarai ahli</a></p></div>`);
  });

  app.get('/admin/ahli.csv', (req, res) => {
    const rows = [['Nama', 'E-mel', 'Telefon', 'Umur', 'Jantina', 'Daerah', 'Badan', 'Jenis badan', 'Jawatan', 'Pendidikan', 'Institusi', 'Bidang', 'Minat', 'Diperkenalkan melalui', 'Bil. ahli diperkenalkan', 'Tarikh daftar']]
      .concat(members.listMembers(db, memberFilters(req.query)).map((m) => [m.name, m.email, m.phone,
        m.birth_date ? pii.ageOn(m.birth_date) : '', m.gender, m.district_name, m.affiliate_name || m.affiliate_other,
        m.affiliate_kind, m.positions, eduName(m.education_level), m.institution, m.field_of_study, m.interests, referralText(m), m.referred_count, m.created_at]));
    sendCsv(res, 'ahli-mbs.csv', rows);
  });

  // Moderation queue: what the AI held back, what it couldn't check, and what members reported.
  app.get('/admin/moderasi', (req, res) => {
    const q = forum.moderationQueue(db);
    const status = { flagged: 'Ditahan', pending: 'Belum disemak', approved: 'Dilaporkan (masih dipapar)' };
    render(req, res, 'Moderasi forum', `<p class="eyebrow">Papan pentadbir</p><h1>Moderasi forum</h1>
<p class="muted">Hantaran yang ditahan oleh AI, yang belum dapat disemak, atau yang dilaporkan ahli. Model semasa: ${esc(moderation.MODEL)}.</p>
${q.length ? q.map((p) => `<div class="card post"><div class="row" style="justify-content:space-between">
<div><span class="pill ${p.status === 'approved' ? '' : 'warn'}">${status[p.status]}</span> <a href="/forum/t/${p.thread_id}#p${p.id}"><strong>${esc(p.title)}</strong></a>
<div class="muted small">${esc(p.author)} (${esc(p.author_email)}) · ${esc(fmtDb(p.created_at))}</div></div>
<div class="row"><form method="post" action="/admin/moderasi/${p.id}/approve"><button class="secondary" style="padding:6px 14px">Lulus</button></form>
<form method="post" action="/admin/moderasi/${p.id}/remove"><button style="padding:6px 14px">Padam</button></form></div></div>
<div class="body">${esc(p.body)}</div>
<p class="small" style="margin:8px 0 0"><strong>${p.mod_by === 'reports' ? 'Laporan ahli' : p.mod_by === 'rules' ? 'Peraturan automatik' : 'AI'}:</strong>
${esc(labelText(p.mod_labels))}${p.mod_reason ? ` · ${esc(p.mod_reason)}` : ''}${p.reports ? ` · ${p.reports} laporan (${esc(p.report_reasons)})` : ''}</p></div>`).join('')
    : '<div class="card"><p class="muted" style="margin:0">Tiada hantaran untuk disemak.</p></div>'}`);
  });

  app.post('/admin/moderasi/:id/:action', handle((req, res) => {
    forum.adminDecide(db, Number(req.params.id), req.member.id, req.params.action);
    res.redirect('/admin/moderasi?m=moderated');
  }));

  // Initiative decisions. Each step pays Mata Belia (src/rewards.js).
  app.get('/admin/inisiatif', (req, res) => {
    const list = rewards.listInitiatives(db, { stages: ['proposed', 'shortlisted', 'approved'] });
    const done = rewards.listInitiatives(db, { stages: ['completed', 'declined'] });
    const programs = svc.listPrograms(db, { includeAll: true }).filter((p) => Date.parse(p.starts_at) < Date.now());
    const R = rules.forumRates();
    render(req, res, 'Inisiatif', `<p class="eyebrow">Papan pentadbir</p><h1>Inisiatif</h1>
<p class="muted">Senarai pendek +${R.shortlisted} · Lulus +${R.approvedFounder} pengasas, +${R.approvedTeam} pasukan · Dilaksanakan +${R.completedFounder} pengasas, +${R.completedTeam} pasukan (program mesti ada sekurang-kurangnya ${R.completedMinAttendees} kehadiran QR).</p>
${list.map((i) => `<div class="card"><div class="row" style="justify-content:space-between"><div>${stagePill(i.stage)} <a href="/inisiatif/${i.id}"><strong>${esc(i.title)}</strong></a>
<div class="muted small">${esc(i.founder)} · ${i.team_size} ahli pasukan${i.district_name ? ` · ${esc(i.district_name)}` : ''}</div></div></div>
<form class="row" method="post" action="/admin/inisiatif/${i.id}" style="margin-top:10px">
<input name="note" placeholder="Catatan untuk pengasas (pilihan)" style="flex:1 1 220px;padding:8px 14px">
${i.stage === 'proposed' ? `<button name="action" value="shortlist" class="secondary" style="padding:8px 14px">Senarai pendek</button>` : ''}
${i.stage !== 'approved' ? `<button name="action" value="approve" style="padding:8px 14px">Luluskan</button>` : ''}
${i.stage === 'approved' ? `<select name="program_id" style="padding:8px 12px">${opt('', 'Pilih program pelaksanaan')}${programs.map((p) => opt(p.id, p.title)).join('')}</select>
<button name="action" value="complete" style="padding:8px 14px">Tanda dilaksanakan</button>` : ''}
<button name="action" value="decline" class="secondary" style="padding:8px 14px">Tidak diteruskan</button></form></div>`).join('')
  || '<div class="card"><p class="muted" style="margin:0">Tiada inisiatif menunggu keputusan.</p></div>'}
${done.length ? `<div class="card"><h2>Selesai</h2><table>${done.map((i) => `<tr><td><a href="/inisiatif/${i.id}">${esc(i.title)}</a></td><td>${stagePill(i.stage)}</td><td class="small">${esc(i.founder)}</td></tr>`).join('')}</table></div>` : ''}`);
  });

  app.post('/admin/inisiatif/:id', handle((req, res) => {
    rewards.advance(db, Number(req.params.id), req.member.id, req.body.action, { programId: req.body.program_id, note: req.body.note });
    res.redirect('/admin/inisiatif?m=moderated');
  }));

  // Admin appoints Mediators: SU / Penolong SU of an MBS Daerah for that daerah,
  // or the MBS Penolong Setiausaha Agung / Ketua Penerangan for peringkat negeri.
  app.get('/admin/mediator', (req, res) => {
    const current = mediators.list(db);
    const cands = mediators.candidates(db).filter((c) => !c.current);
    render(req, res, 'Mediator', `<p class="eyebrow">Papan pentadbir</p><h1>Mediator</h1>
<p class="muted">Mediator boleh menambah dan mengurus program dalam skopnya sahaja: borang program, poster, senarai peserta, skrin QR dan tanda hadir. Mediator tidak boleh melihat senarai ahli, moderasi forum, inisiatif atau program di luar skopnya. Lantikan tamat sendiri jika jawatan itu dibuang daripada profil ahli.</p>
<div class="card"><table><tr><th>Skop</th><th>Siapa layak (jawatan dalam profil)</th></tr>
<tr><td>MBS Daerah</td><td>Setiausaha atau Penolong Setiausaha, kategori MBS Daerah. Urus program daerah itu sahaja.</td></tr>
<tr><td>Pentadbir Negeri</td><td>Penolong Setiausaha Agung atau Ketua Penerangan, kategori Majlis Belia Negeri Selangor. Urus semua program (negeri dan semua daerah). Tiada akses ke Senarai ahli, Moderasi, Inisiatif atau lantikan Mediator.</td></tr></table></div>
<div class="card"><h2>Mediator semasa (${current.length})</h2>${current.length ? `<table><tr><th>Nama</th><th>Skop</th><th>Dilantik</th><th></th></tr>
${current.map((m) => `<tr><td>${esc(m.name)}<div class="muted small">${esc(m.email)}</div></td><td>${esc(m.scope_name)}${m.still_su ? '' : ' <span class="pill warn">Jawatan sudah tiada: akses digantung</span>'}</td>
<td class="small">${esc(fmtDb(m.appointed_at))}${m.appointed_by_name ? `<div class="muted">oleh ${esc(m.appointed_by_name)}</div>` : ''}</td>
<td><form method="post" action="/admin/mediator/${m.member_id}/tarik" onsubmit="return confirm('Tarik balik lantikan ini?')"><button class="secondary" style="padding:4px 10px;white-space:nowrap">Tarik balik</button></form></td></tr>`).join('')}</table>`
    : '<p class="muted" style="margin:0">Belum ada Mediator dilantik.</p>'}</div>
<div class="card"><h2>Boleh dilantik (${cands.length})</h2>
<p class="hint" style="margin-top:0">Senarai ini daripada jawatan yang diisi ahli dalam profil mereka.</p>
${cands.length ? `<table><tr><th>Nama</th><th>Jawatan</th><th>Skop</th><th></th></tr>
${cands.map((c) => `<tr><td>${esc(c.name)}<div class="muted small">${esc(c.email)}</div></td><td>${esc(c.su_title)}</td><td>${esc(c.scope_name)}${c.appointed ? ' <span class="pill">Mediator skop lain</span>' : ''}</td>
<td><form method="post" action="/admin/mediator/lantik"><input type="hidden" name="member_id" value="${c.id}"><input type="hidden" name="district" value="${esc(c.scope)}"><button style="padding:6px 14px;white-space:nowrap">Lantik Mediator</button></form></td></tr>`).join('')}</table>`
    : '<p class="muted" style="margin:0">Tiada ahli layak yang belum dilantik.</p>'}</div>`);
  });

  app.post('/admin/mediator/lantik', handle((req, res) => {
    mediators.appoint(db, req.body.member_id, req.body.district, req.member.id);
    console.log(`[admin] ${req.member.email} appointed member ${Number(req.body.member_id)} as mediator for ${req.body.district}`);
    res.redirect('/admin/mediator?m=appointed');
  }));

  app.post('/admin/mediator/:id/tarik', handle((req, res) => {
    mediators.remove(db, req.params.id);
    console.log(`[admin] ${req.member.email} removed mediator ${Number(req.params.id)}`);
    res.redirect('/admin/mediator?m=unappointed');
  }));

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

  // ---------- Buletin Bulanan (src/newsletter.js) ----------
  const mail = newsletterMailer;
  const bStatus = { draft: ['Draf', ''], sending: ['Sedang dihantar', 'pts'], sent: ['Telah dihantar', 'ok'] };
  const bPill = (st) => `<span class="pill ${bStatus[st][1]}">${bStatus[st][0]}</span>`;
  const bGet = (req) => buletin.getIssue(db, req.params.id);
  const bNotFound = (req, res) => render(req, res, 'Tidak dijumpai', '<p>Buletin tidak dijumpai.</p>', null, 404);
  const monthOpts = (selected) => {
    const now = buletin.suggestedMonth();
    return [-1, 0, 1, 2].map((n) => buletin.addMonths(now, n)).map((m) => opt(m, buletin.monthLabel(m), selected)).join('');
  };
  const progressBox = (pr, limit) => {
    const daysLeft = pr.queued ? Math.ceil(pr.queued / limit) : 0;
    return `<div class="card soft"><h2>Penghantaran</h2><p class="big" style="margin:0">${pr.sent || 0} / ${pr.total || 0}</p>
<p class="muted" style="margin:4px 0 0">${pr.queued ? `${pr.queued} lagi dalam giliran. Had peti e-mel ialah ${limit} e-mel sehari, jadi baki akan dihantar dalam masa lebih kurang ${daysLeft} hari.` : 'Semua e-mel telah diproses.'}${pr.failed ? ` <b>${pr.failed} gagal</b> selepas 3 cubaan.` : ''}</p></div>`;
  };

  app.get('/admin/buletin', (req, res) => {
    const list = buletin.listIssues(db);
    render(req, res, 'Buletin bulanan', `<p class="eyebrow">Papan pentadbir</p><h1>Buletin bulanan</h1>
<p class="lead">E-mel bulanan kepada ahli, dihantar daripada ${esc(mail.from)}. Penerima setiap buletin boleh dihadkan ikut jantina atau ahli yang ada jawatan.</p>
${mail.configured ? '' : `<div class="flash err">Peti e-mel ${esc(mail.from)} belum disambung. Tambah <b>NEWSLETTER_SMTP_USER</b> dan <b>NEWSLETTER_SMTP_PASS</b> dalam hPanel (Node.js &rarr; Environment variables). Draf dan pratonton tetap boleh dibuat.</div>`}
<div class="card"><h2>Buletin baru</h2><form class="row" method="post" action="/admin/buletin/baru">
<label style="margin:0">Edisi <select name="month">${monthOpts(buletin.suggestedMonth())}</select></label><button>Sediakan draf</button></form>
<p class="hint" style="margin:8px 0 0">Draf diisi secara automatik: program bulan itu, berita terkini dari beliaselangor.com dan ringkasan bulan lalu. Anda boleh menyunting sebelum menghantar. Penerima sekarang: <b>${buletin.recipientCount(db)}</b> ahli.</p></div>
<div class="card"><h2>Buletin khas</h2><form class="stack" method="post" action="/admin/buletin/khas" style="margin:0">
<label>Tajuk e-mel<input name="subject" maxlength="150" required placeholder="cth. Jemputan kaji selidik AWAM untuk pimpinan wanita"></label>
<div class="row"><label style="margin:0">Jantina penerima <select name="gender">${opt('', 'Semua', '')}${opt('P', 'Perempuan sahaja', '')}${opt('L', 'Lelaki sahaja', '')}</select></label>
<label style="display:flex;gap:8px;font-weight:400;margin:0;align-items:center"><input type="checkbox" name="position" value="1"> Ahli yang ada jawatan sahaja</label></div>
<button>Sediakan draf khas</button></form>
<p class="hint" style="margin:8px 0 0">E-mel sekali sahaja di luar buletin bulanan: kata aluan dan kotak Pengumuman (dengan butang pautan), tanpa bahagian automatik. Penerima boleh diubah dalam draf.</p></div>
<div class="card"><table><tr><th>Edisi</th><th>Tajuk</th><th>Status</th><th>Dihantar</th><th></th></tr>
${list.map((n) => `<tr><td>${esc(buletin.isSpecial(n.month) ? `Khas · ${buletin.monthLabel(buletin.baseMonth(n.month))}` : buletin.monthLabel(n.month))}${buletin.audienceOf(n.opts).gender || buletin.audienceOf(n.opts).position ? `<br><span class="muted small">${esc(buletin.audienceLabel(n.opts))}</span>` : ''}</td><td>${esc(n.subject)}</td><td>${bPill(n.status)}</td><td>${n.status === 'draft' ? '-' : `${n.sent}/${n.total}${n.failed ? ` <span class="muted">(${n.failed} gagal)</span>` : ''}`}</td>
<td><a href="/admin/buletin/${n.id}">${n.status === 'draft' ? 'Sunting' : 'Lihat'}</a></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Belum ada buletin.</td></tr>'}</table></div>`);
  });

  app.post('/admin/buletin/baru', handle(async (req, res) => {
    const month = buletin.validMonth(req.body.month) ? req.body.month : buletin.suggestedMonth();
    const have = db.prepare('SELECT id FROM newsletters WHERE month = ?').get(month);
    if (have) return res.redirect(`/admin/buletin/${have.id}?m=bexists`);
    let berita = [], failed = false;
    try { berita = await fetchBerita(); } catch (e) { failed = true; console.error('[buletin] berita fetch failed', e.message); }
    const id = buletin.createIssue(db, { month, createdBy: req.member.id, berita });
    res.redirect(`/admin/buletin/${id}${failed ? '?m=bnewsfail' : ''}`);
  }));

  app.post('/admin/buletin/khas', (req, res) => {
    const id = buletin.createSpecial(db, { subject: req.body.subject, createdBy: req.member.id, audience: { gender: req.body.gender, position: !!req.body.position } });
    res.redirect(`/admin/buletin/${id}`);
  });

  const pollBox = (r) => r ? `<div class="card"><h2>Keputusan tinjauan</h2><p style="margin:0 0 8px"><b>${esc(r.question)}</b></p>
${r.options.map((x) => { const pct = r.total ? Math.round(x.votes / r.total * 100) : 0; return `<div class="bar wide"><span>${esc(x.label)}</span><i><b style="width:${pct}%"></b></i><em>${x.votes} (${pct}%)</em></div>`; }).join('')}
<p class="hint" style="margin:8px 0 0">${r.total} ahli telah mengundi. Hanya jumlah dipaparkan, bukan jawapan setiap ahli.</p></div>` : '';

  app.get('/admin/buletin/:id', (req, res) => {
    const n = bGet(req);
    if (!n) return bNotFound(req, res);
    const o = n.opts;
    const check = (name, label, on) => `<label style="display:flex;gap:8px;font-weight:400"><input type="checkbox" name="${name}" value="1"${on ? ' checked' : ''}> ${label}</label>`;
    const draft = n.status === 'draft';
    const ym = buletin.baseMonth(n.month), aud = buletin.audienceOf(o);
    const recipients = buletin.recipientCount(db, o);
    const form = draft ? `<form class="card stack" method="post" action="/admin/buletin/${n.id}">
<h2>Kandungan</h2>
<label>Tajuk e-mel<input name="subject" maxlength="150" required value="${esc(n.subject)}"></label>
<label>Kata aluan Setiausaha Agung<textarea name="intro" rows="9">${esc(n.intro)}</textarea><span class="hint">Baris kosong memulakan perenggan baru. Ucapan "Assalamualaikum &amp; Salam Sejahtera (nama penuh ahli)," ditambah secara automatik.</span></label>
<label>Penutup (selepas semua bahagian)<textarea name="outro" rows="6">${esc(o.outro || '')}</textarea></label>
<label>Tandatangan<textarea name="signoff" rows="2">${esc(n.signoff)}</textarea></label>
<fieldset><legend>Penerima</legend>
<label>Jantina<select name="audGender">${opt('', 'Semua', aud.gender)}${opt('P', 'Perempuan sahaja', aud.gender)}${opt('L', 'Lelaki sahaja', aud.gender)}</select></label>
${check('audPosition', 'Ahli yang ada jawatan sahaja (seperti tapisan "Ada jawatan" dalam Senarai ahli)', aud.position)}
<p class="hint" style="margin:0">${esc(buletin.audienceLabel(o))}: <b>${recipients}</b> ahli akan menerima buletin ini. Simpan untuk mengemas kini jumlah.</p></fieldset>
<fieldset><legend>Bahagian</legend>
${check('rules2027', 'Sistem Mata Belia 2027 (jadual kadar mata baharu)', o.rules2027)}
${check('points', 'Mata Belia ahli (baki mata setiap penerima)', o.points)}
${check('programs', `Program ${esc(buletin.monthLabel(ym))} (Kategori Umum sahaja)`, o.programs)}
${check('berita', 'Berita terkini dari beliaselangor.com', o.berita)}
${check('birthday', `Ucapan hari lahir kepada ahli yang lahir pada bulan ${esc(buletin.MONTHS[Number(ym.slice(5)) - 1])} (${buletin.birthdayCount(db, ym, o)} ahli, ikut tarikh lahir dalam MyKad)`, o.birthday)}
${check('festive', 'Salam perayaan bulan ini', o.festive)}
<label>Pengumuman: tajuk (pilihan)<input name="noticeTitle" value="${esc(o.noticeTitle || '')}" maxlength="120"></label>
<label>Pengumuman: isi<textarea name="noticeText" rows="5">${esc(o.noticeText || '')}</textarea><span class="hint">Kotak kuning selepas salam perayaan. Kosongkan tajuk atau isi untuk menyembunyikannya.</span></label>
<label>Pengumuman: pautan butang (pilihan, mesti https://)<input name="noticeUrl" type="url" value="${esc(o.noticeUrl || '')}" maxlength="300" placeholder="https://"></label>
<label>Pengumuman: teks butang<input name="noticeBtn" value="${esc(o.noticeBtn || '')}" maxlength="60" placeholder="cth. Isi kaji selidik"></label>
<label>Tinjauan ahli: soalan (pilihan)<input name="pollQuestion" value="${esc(o.pollQuestion || '')}" maxlength="160"></label>
<label>Tinjauan ahli: keterangan<textarea name="pollText" rows="4">${esc(o.pollText || '')}</textarea></label>
<label>Tinjauan ahli: jawapan (satu baris satu jawapan, 2 hingga 4)<textarea name="pollOptions" rows="3">${esc(o.pollOptions || '')}</textarea><span class="hint">Ahli menekan jawapan dalam e-mel dan mengesahkannya di Portal Ahli. Satu undian setiap ahli. Kosongkan soalan untuk menyembunyikannya.</span></label>
<label>Peringatan kemas kini profil (pilihan)<textarea name="profileText" rows="4">${esc(o.profileText || '')}</textarea><span class="hint">Dipaparkan dengan butang ke halaman Profil. Kosongkan untuk menyembunyikannya.</span></label>
<label>Poster (nama fail dalam public/img-buletin, pilihan)<input name="poster" value="${esc(o.poster || '')}" maxlength="80" placeholder="cth. natal-2026.jpg"></label>
<label>Teks alternatif poster<input name="posterAlt" value="${esc(o.posterAlt || '')}" maxlength="120" placeholder="cth. Poster Selamat Hari Natal MBS"></label>
<label>Ucapan perayaan<textarea name="festiveText" rows="3" placeholder="Tiada perayaan dalam senarai untuk bulan ini">${esc(o.festiveText || '')}</textarea><span class="hint">Diisi automatik daripada senarai cuti umum Selangor. Satu baris = satu ucapan.${perayaan.forMonth(ym).length ? ` Bulan ini: ${esc(perayaan.forMonth(ym).map((c) => `${c.name} (${Number(c.date.slice(8))} haribulan)`).join(', '))}.` : ''}</span></label>
${check('recap', `Imbas kembali ${esc(buletin.monthLabel(buletin.addMonths(ym, -1)))} (angka program, kehadiran, ahli baru)`, o.recap)}
${check('recapSame', `Imbas kembali bulan terbitan sendiri (${esc(buletin.monthLabel(ym))}), bukan bulan sebelumnya`, o.recapSame)}
<label>Sorotan lain dalam Imbas kembali (satu baris setiap satu)<textarea name="recapExtra" rows="3">${esc(o.recapExtra || '')}</textarea></label></fieldset>
<fieldset><legend>Berita yang dimasukkan</legend>
${(o.beritaItems || []).map((b, i) => `<label style="display:flex;gap:8px;font-weight:400;align-items:flex-start"><input type="checkbox" name="news" value="${i}"${b.hidden ? '' : ' checked'} style="margin-top:4px"><span>${esc(b.title)} <span class="muted small">· ${esc(new Date(b.date).toLocaleDateString('ms-MY'))}</span></span></label>`).join('') || '<p class="muted small" style="margin:0">Tiada berita dimuatkan.</p>'}
<button class="secondary" formaction="/admin/buletin/${n.id}/berita" style="margin-top:8px">Muat semula berita terkini</button></fieldset>
<button>Simpan &amp; kemas kini pratonton</button></form>
` : progressBox(buletin.progress(db, n.id), mail.dailyLimit) + pollBox(buletin.pollResults(db, n));
    const actions = draft ? `<div class="card"><h2>Hantar</h2>
<form method="post" action="/admin/buletin/${n.id}/ujian" class="row" style="margin:0 0 12px;align-items:center"><input type="email" name="to" required value="${esc(mail.from)}" aria-label="Hantar ujian ke" style="flex:1;min-width:220px"><button class="secondary"${mail.configured ? '' : ' disabled'}>Hantar e-mel ujian</button></form>
<form method="post" action="/admin/buletin/${n.id}/hantar" onsubmit="return confirm('Hantar buletin ini kepada ${recipients} ahli? Selepas ini kandungan tidak boleh diubah.')">
<button${mail.configured && recipients ? '' : ' disabled'}>Hantar kepada ${recipients} ahli</button></form>
<p class="hint">Disimpan dahulu sebelum menghantar. Penerima: ${esc(buletin.audienceLabel(o))}. Had ${mail.dailyLimit} e-mel sehari: ${recipients > mail.dailyLimit ? `${recipients} ahli akan menerima dalam masa lebih kurang ${Math.ceil(recipients / mail.dailyLimit)} hari.` : 'semua ahli menerima hari ini.'}</p>
<form method="post" action="/admin/buletin/${n.id}/padam" onsubmit="return confirm('Padam draf ini?')"><button class="secondary" style="padding:4px 12px">Padam draf</button></form></div>`
      : `<p><a class="btn secondary" href="/buletin/${esc(n.month)}" target="_blank">Versi web</a></p>`;
    render(req, res, n.subject, `<p class="eyebrow"><a href="/admin/buletin">Buletin bulanan</a></p><h1>${esc(buletin.issueLabel(n))}</h1><p>${bPill(n.status)}${aud.gender || aud.position ? ` <span class="pill">${esc(buletin.audienceLabel(o))}</span>` : ''}</p>
<div class="split" style="grid-template-columns:minmax(0,1fr) minmax(0,1.15fr)"><div>${form}${actions}</div>
<div><div class="card" style="padding:0;overflow:hidden"><p class="small muted" style="margin:0;padding:10px 14px;border-bottom:1px solid var(--line)">Pratonton seperti yang diterima oleh <b>${esc(req.member.name)}</b>. Ucapan hari lahir dipaparkan di sini untuk semakan; ahli hanya menerimanya pada bulan lahir mereka.</p>
<iframe src="/admin/buletin/${n.id}/pratonton" title="Pratonton buletin" style="width:100%;height:1400px;border:0;display:block"></iframe></div></div></div>`);
  });

  const bOpts = (n, body) => {
    const keep = new Set([].concat(body.news ?? []).map(String));
    return {
      points: !!body.points, rules2027: !!body.rules2027, programs: !!body.programs, berita: !!body.berita, recap: !!body.recap, recapSame: !!body.recapSame, recapExtra: String(body.recapExtra || '').slice(0, 1500),
      outro: String(body.outro || '').slice(0, 3000), birthday: !!body.birthday, festive: !!body.festive, noticeTitle: String(body.noticeTitle || '').trim().slice(0, 120), noticeText: String(body.noticeText || '').trim().slice(0, 2000),
      pollQuestion: String(body.pollQuestion || '').trim().slice(0, 160), pollText: String(body.pollText || '').trim().slice(0, 1000), pollOptions: String(body.pollOptions || '').trim().slice(0, 400),
      noticeUrl: /^https:\/\/[^\s"<>]+$/.test(String(body.noticeUrl || '').trim()) ? String(body.noticeUrl).trim().slice(0, 300) : '', noticeBtn: String(body.noticeBtn || '').trim().slice(0, 60),
      audience: buletin.audienceOf({ audience: { gender: body.audGender, position: !!body.audPosition } }),
      profileText: String(body.profileText || '').trim().slice(0, 1000), poster: String(body.poster || '').trim().slice(0, 80), posterAlt: String(body.posterAlt || '').trim().slice(0, 120), festiveText: String(body.festiveText || '').slice(0, 1000),
      beritaItems: (n.opts.beritaItems || []).map((b, i) => ({ ...b, hidden: !keep.has(String(i)) })),
    };
  };
  const bSave = (n, body) => buletin.updateIssue(db, n.id, { subject: body.subject, intro: body.intro, signoff: body.signoff, opts: bOpts(n, body) });

  app.post('/admin/buletin/:id', (req, res) => {
    const n = bGet(req);
    if (!n) return bNotFound(req, res);
    bSave(n, req.body);
    res.redirect(`/admin/buletin/${n.id}?m=bsaved`);
  });

  app.post('/admin/buletin/:id/berita', handle(async (req, res) => {
    const n = bGet(req);
    if (!n) return bNotFound(req, res);
    bSave(n, req.body);
    try {
      const fresh = await fetchBerita();
      const saved = buletin.getIssue(db, n.id);
      buletin.updateIssue(db, n.id, { ...saved, opts: { ...saved.opts, beritaItems: fresh } });
      res.redirect(`/admin/buletin/${n.id}?m=bnews`);
    } catch (e) {
      console.error('[buletin] berita fetch failed', e.message);
      res.redirect(`/admin/buletin/${n.id}?m=bnewsfail`);
    }
  }));


  // What the signed-in Admin would receive (draft: rendered now; sent: the frozen copy).
  const bMessage = (req, n, member) => {
    const base = origin(req);
    const tpl = n.html ? { html: n.html, text: n.text } : buletin.render(db, n, { base });
    return buletin.messageFor(db, n, member, { base, ...tpl, showBirthday: true });
  };
  app.get('/admin/buletin/:id/pratonton', (req, res) => {
    const n = bGet(req);
    if (!n) return res.sendStatus(404);
    res.set('Cache-Control', 'no-store').type('html').send(bMessage(req, n, req.member).html);
  });

  app.post('/admin/buletin/:id/ujian', handle(async (req, res) => {
    const n = bGet(req);
    if (!n) return bNotFound(req, res);
    if (!mail.configured) return res.redirect(`/admin/buletin/${n.id}?m=bnomail`);
    // Test e-mails go to one address typed by Admin (default: the sua@ mailbox), personalised as the Admin.
    const to = String(req.body.to || '').trim();
    if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(to)) return res.redirect(`/admin/buletin/${n.id}?m=btestbad`);
    const msg = bMessage(req, n, req.member);
    await mail.send({ ...msg, to, subject: `[UJIAN] ${msg.subject}` });
    buletin.logTest(db, n.id, to);
    console.log(`[buletin] test of issue ${n.id} sent to ${to}`);
    res.redirect(`/admin/buletin/${n.id}?m=btest`);
  }));

  app.post('/admin/buletin/:id/hantar', (req, res) => {
    const n = bGet(req);
    if (!n) return bNotFound(req, res);
    if (!mail.configured) return res.redirect(`/admin/buletin/${n.id}?m=bnomail`);
    const queued = buletin.queueIssue(db, n.id, { base: origin(req) });
    console.log(`[buletin] ${req.member.email} queued issue ${n.id} (${n.month}) for ${queued} members`);
    if (mail.kick) mail.kick();
    res.redirect(`/admin/buletin/${n.id}?m=bqueued`);
  });

  app.post('/admin/buletin/:id/padam', (req, res) => {
    db.prepare(`DELETE FROM newsletters WHERE id = ? AND status = 'draft'`).run(Number(req.params.id));
    res.redirect('/admin/buletin?m=bdeleted');
  });

  // Unsubscribe and subscribe again, by the signed link in each e-mail (no sign-in needed).
  // POST with List-Unsubscribe=One-Click comes from the mail app's own button.
  const unsubPage = (req, res, id, out) => render(req, res, 'Buletin MBS', `<div class="card" style="max-width:560px;margin:auto;text-align:center">
<p class="eyebrow">Buletin bulanan</p><h1 style="font-size:24px;text-transform:none">${out ? 'Anda telah berhenti melanggan' : 'Anda melanggan Buletin MBS'}</h1>
<p>${out ? 'Anda tidak akan menerima Buletin Bulanan MBS lagi. E-mel penting akaun (seperti set semula kata laluan) tetap dihantar.' : 'Anda akan menerima Buletin Bulanan MBS setiap bulan.'}</p>
<form method="post" action="/buletin/${out ? 'langgan' : 'berhenti'}/${esc(req.params.token)}"><button class="secondary">${out ? 'Langgan semula' : 'Berhenti melanggan'}</button></form></div>`);
  app.get('/buletin/berhenti/:token', (req, res) => {
    const id = buletin.memberFromToken(req.params.token);
    if (!id) return render(req, res, 'Pautan tidak sah', '<p>Pautan ini tidak sah.</p>', null, 404);
    buletin.setOptOut(db, id, true);
    unsubPage(req, res, id, true);
  });
  for (const [path, out] of [['berhenti', true], ['langgan', false]]) {
    app.post(`/buletin/${path}/:token`, (req, res) => {
      const id = buletin.memberFromToken(req.params.token);
      if (!id) return res.sendStatus(404);
      buletin.setOptOut(db, id, out);
      if (req.body['List-Unsubscribe'] === 'One-Click') return res.sendStatus(200);
      unsubPage(req, res, id, out);
    });
  }
  // Poll in an issue. The signed link in the e-mail opens this page without signing in;
  // only the button (POST) saves the answer.
  app.use('/buletin/undi', (req, res, next) => { res.set({ 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); next(); });
  const pollPage = (req, res, { issue, memberId }, { picked = null, saved = false, error = '' } = {}) => {
    const poll = buletin.pollOf(issue.opts), mine = buletin.getVote(db, issue.id, memberId);
    const choice = picked ?? mine;
    render(req, res, 'Tinjauan ahli', `<div class="card" style="max-width:560px;margin:auto">
<p class="eyebrow">Tinjauan ahli · Buletin ${esc(buletin.monthLabel(issue.month))}</p><h1 style="font-size:24px;text-transform:none">${esc(poll.question)}</h1>
${issue.status === 'draft' ? '<div class="flash err">Ini pratonton. Undian hanya dikira selepas buletin dihantar kepada ahli.</div>' : ''}
${error ? `<div class="flash err" role="alert">${esc(error)}</div>` : ''}
${saved ? `<div class="flash ok" role="status">Terima kasih! Undian anda telah direkodkan: <b>${esc(poll.options[mine - 1])}</b></div>` : ''}
<form method="post" action="/buletin/undi/${esc(req.params.token)}" class="stack"><fieldset><legend>Jawapan anda</legend>
${poll.options.map((l, i) => `<label style="display:flex;gap:10px;align-items:center;font-weight:700;padding:8px 0"><input type="radio" name="pilih" value="${i + 1}" required${choice === i + 1 ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</fieldset>
<button>${mine ? 'Tukar undian' : 'Hantar undian'}</button></form>
<p class="hint">Satu undian setiap ahli. Anda boleh menukar jawapan melalui pautan yang sama. MBS hanya melihat jumlah undian, bukan jawapan setiap ahli.</p></div>`, null, error ? 400 : 200);
  };
  const badPollLink = (req, res) => render(req, res, 'Pautan tidak sah', '<p>Pautan tinjauan ini tidak sah.</p>', null, 404);
  app.get('/buletin/undi/:token', (req, res) => {
    const v = buletin.voterFromToken(db, req.params.token);
    if (!v) return badPollLink(req, res);
    pollPage(req, res, v, { picked: Number(req.query.pilih) || null });
  });
  app.post('/buletin/undi/:token', (req, res) => {
    const v = buletin.voterFromToken(db, req.params.token);
    if (!v) return badPollLink(req, res);
    if (buletin.vote(db, v.issue, v.memberId, req.body.pilih)) return pollPage(req, res, v, { saved: true });
    pollPage(req, res, v, { error: v.issue.status === 'draft' ? 'Undian pratonton tidak disimpan.' : 'Sila pilih satu jawapan.' });
  });
  // The web version has no personal link, so its buttons ask the member to sign in.
  app.get('/buletin/:month/undi', requireMember, (req, res) => {
    const n = db.prepare(`SELECT id FROM newsletters WHERE month = ? AND status != 'draft'`).get(req.params.month);
    if (!n) return badPollLink(req, res);
    res.redirect(`/buletin/undi/${buletin.pollToken(n.id, req.member.id)}?pilih=${Number(req.query.pilih) || ''}`);
  });

  // Members can switch it from Akaun saya too.
  app.post('/akaun/buletin', requireMember, (req, res) => {
    buletin.setOptOut(db, req.member.id, req.body.langgan !== '1');
    res.redirect('/akaun?m=profile');
  });

  // Web version of a sent issue: same content, no personal details.
  app.get('/buletin/:month', (req, res) => {
    const n = buletin.validKey(req.params.month) && db.prepare(`SELECT id FROM newsletters WHERE month = ? AND status != 'draft'`).get(req.params.month);
    if (!n) return render(req, res, 'Tidak dijumpai', '<p>Buletin tidak dijumpai.</p>', null, 404);
    const issue = buletin.getIssue(db, n.id);
    const html = buletin.personalise(issue.html, { name: 'ahli MBS', points: '-', unsubUrl: `${origin(req)}/akaun`, pollUrl: `${buletin.webUrl(origin(req), issue)}/undi`, web: buletin.webUrl(origin(req), issue) });
    res.type('html').send(html.replace(/<!--mata-->.*?<!--\/mata-->/s, ''));
  });

  app.use((req, res) => render(req, res, 'Tidak dijumpai', '<p>Halaman tidak dijumpai.</p>', null, 404));
  app.use((e, req, res, _next) => {
    console.error(e);
    render(req, res, 'Ralat', '<p>Maaf, berlaku ralat. Sila cuba lagi.</p>', null, 500);
  });

  return app;
}

module.exports = { createApp, myt };
