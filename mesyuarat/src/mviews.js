// HTML for meetings, attendance, minutes and actions (Phase 2), following the
// person's eMesyuarat meeting-page design.
const { esc } = require('./views');
const { ROLES, can } = require('./roles');
const { fmtDay, fmtDate, fmtClock, fmtYmd, toLocal, ymd } = require('./time');
const { parseAgenda } = require('./minutes');

const svg = (d, size = 20, color = 'currentColor') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  cal: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  pin: svg('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>', 22, '#ea272e'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  qr: svg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>'),
  sparkle: svg('<path d="M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'),
};
const MEET_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="4" width="15" height="16" rx="3" fill="#fff"/><path d="M4 8h9v8H4z" fill="#34A853"/><path d="M4 8h5v4H4z" fill="#4285F4"/><path d="M9 12h4v4H9z" fill="#FBBC04"/><path d="M16 9l6-4v14l-6-4z" fill="#fff"/></svg>';

const MODE = { fizikal: 'Fizikal', dalam_talian: 'Dalam talian', hibrid: 'Hibrid' };
const ACT_STATUS = { belum: 'Belum mula', dalam_tindakan: 'Dalam tindakan', selesai: 'Selesai' };
const ACT_TAG = { belum: 'r', dalam_tindakan: 'w', selesai: '' };
const MIN_STATUS = { draf: 'Draf', semakan: 'Menunggu pengesahan', disahkan: 'Disahkan' };

const crumb = (...parts) => `<div class="crumb">MBS${parts.map((x) => ` <span aria-hidden="true">›</span> ${x}`).join('')}</div>`;
const header = (m, sub) => `${crumb('<a href="/" style="color:inherit">Mesyuarat</a>', `<a href="/m/${m.id}" style="color:inherit">${esc(m.ref)}</a>`, ...(sub ? [esc(sub)] : []))}
<p class="kicker">Mesyuarat <span aria-hidden="true">&nbsp;/&nbsp;</span> ${esc(m.ref)}</p><h1>${esc(m.title)}</h1>
<p class="meta"><span>${I.cal}${esc(fmtDay(m.starts_at))}</span><span>${I.clock}${esc(fmtClock(m.starts_at))}</span><span>${I.pin}${esc(m.venue || '-')} · ${MODE[m.mode]}</span></p>`;

// ---------- list ----------
function row(m) {
  const d = new Date(new Date(m.starts_at).getTime() + 8 * 3600e3);
  const mon = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'][d.getUTCMonth()];
  const tag = m.min_status === 'disahkan' ? '<span class="tag">Minit disahkan</span>'
    : m.archived_at ? '<span class="tag no">Diarkib</span>' : new Date(m.starts_at) > new Date() ? '<span class="tag w">Akan datang</span>' : '<span class="tag no">Selesai</span>';
  return `<a href="/m/${m.id}"><span class="dt"><b>${d.getUTCDate()}</b><small>${mon} ${d.getUTCFullYear()}</small></span>
<span><span class="k">${esc(m.ref)}</span><br><span class="tt">${esc(m.title)}</span><br><span class="sm">${esc(fmtClock(m.starts_at))} · ${esc(m.venue || '-')} · ${MODE[m.mode]}</span></span>${tag}</a>`;
}
const listCard = (title, ms, empty) => `<section class="card" style="margin-bottom:18px"><div class="hd"><h2>${title}</h2><span class="small muted">${ms.length}</span></div>
${ms.length ? `<nav class="mlist">${ms.map(row).join('')}</nav>` : `<p class="muted small" style="padding:20px;margin:0">${empty}</p>`}</section>`;

function homePage(user, upcoming, past) {
  const create = can(user, 'meeting.create') ? `<a class="btn" href="/m/baru">${I.plus}Mesyuarat baru</a>` : '';
  return `${crumb('Mesyuarat')}<div style="display:flex;justify-content:space-between;gap:12px;align-items:end;flex-wrap:wrap">
<div><p class="kicker">eMesyuarat</p><h1>Mesyuarat saya</h1></div><div style="margin-bottom:14px">${create}</div></div>
${listCard('Mesyuarat akan datang', upcoming, can(user, 'meeting.create') ? 'Tiada mesyuarat dijadualkan. Tekan "Mesyuarat baru" untuk mencipta.' : 'Tiada mesyuarat akan datang yang anda dijemput.')}
${listCard('Mesyuarat lepas', past, 'Tiada mesyuarat lepas.')}`;
}

function archivePage(ms) {
  return `${crumb('Arkib')}<p class="kicker">eMesyuarat</p><h1>Arkib</h1>${listCard('Mesyuarat diarkib', ms, 'Tiada mesyuarat diarkib.')}`;
}

// ---------- create / edit ----------
function meetingForm(m, err) {
  const v = m || { mode: 'fizikal' };
  const e = err ? `<div class="flash err" role="alert">${esc(err)}</div>` : '';
  return `${crumb('<a href="/" style="color:inherit">Mesyuarat</a>', m?.id ? 'Sunting' : 'Baru')}<p class="kicker">Urus Setia</p><h1>${m?.id ? 'Sunting mesyuarat' : 'Mesyuarat baru'}</h1>${e}
<form class="card bd stack" method="post" action="${m?.id ? `/m/${m.id}/sunting` : '/m/baru'}">
<div class="grid-f"><label>Rujukan (singkatan)<input name="ref" required maxlength="40" value="${esc(v.ref)}" placeholder="cth. AMT 03/2026"></label>
<label>Mod<select name="mode">${Object.entries(MODE).map(([k, l]) => `<option value="${k}"${v.mode === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
<label>Tajuk mesyuarat<input name="title" required maxlength="200" value="${esc(v.title)}" placeholder="cth. Mesyuarat Ahli Majlis Tertinggi Bil. 03/2026"></label>
<div class="grid-f"><label>Mula (waktu Malaysia)<input type="datetime-local" name="starts_at" required value="${esc(v.starts_local ?? toLocal(v.starts_at))}"></label>
<label>Tamat (pilihan)<input type="datetime-local" name="ends_at" value="${esc(v.ends_local ?? toLocal(v.ends_at))}"></label></div>
<label>Tempat<input name="venue" maxlength="160" value="${esc(v.venue)}" placeholder="cth. PLK Meru"></label>
<label>Pautan Google Meet (pilihan)<input name="meet_url" maxlength="300" value="${esc(v.meet_url)}" placeholder="https://meet.google.com/abc-defg-hij"></label>
<label>Agenda (satu perkara setiap baris; mula dengan "-" untuk butiran di bawahnya)
<textarea name="agenda" rows="8" placeholder="Ucapan Aluan Dato' Presiden&#10;Pengesahan Minit Mesyuarat AMT Bil. 02/2026&#10;Program akan datang&#10;- TOT Madani MBM&#10;Hal-hal lain">${esc(v.agenda)}</textarea></label>
<label>Korum (bilangan ahli; kosongkan untuk lebih separuh daripada ahli yang dijemput)<input type="number" name="quorum" min="1" max="500" value="${esc(v.quorum ?? '')}" style="max-width:220px"></label>
<div><button class="btn">${m?.id ? 'Simpan' : 'Cipta mesyuarat'}</button> <a class="btn out" href="${m?.id ? `/m/${m.id}` : '/'}">Batal</a></div></form>`;
}

// ---------- meeting page ----------
function stepList(min) {
  const st = min?.status;
  const drafted = !!min && (st !== 'draf' || min.has_text);
  const s = [
    ['Transkrip mesyuarat', 'off', 'Fasa 3'],
    ['Draf minit', drafted ? 'done' : 'on'],
    ['Semakan SUA', st === 'semakan' || st === 'disahkan' ? 'done' : drafted ? 'on' : ''],
    ['Pengesahan Presiden', st === 'disahkan' ? 'done' : st === 'semakan' ? 'on' : ''],
  ];
  const done = s.filter((x) => x[1] === 'done').length;
  return `<div class="prog"><i style="width:${Math.round((done / 3) * 100)}%"></i></div><ul class="steps">${s.map(([l, c, note]) =>
    `<li class="${c === 'off' ? 'off' : ''}"><span class="dot ${c}"></span>${l}${note ? ` <span class="small">(${note})</span>` : ''}</li>`).join('')}</ul>`;
}

function meetingPage(user, m, { docs, min, actions, attendCount, invited }) {
  const manage = can(user, 'meeting.edit');
  const meet = m.meet_url ? `<a class="btn" href="${esc(m.meet_url)}" target="_blank" rel="noopener">${MEET_ICON}Mulakan Google Meet</a>` : '';
  const qr = can(user, 'attendance.manage') ? `<a class="btn out" href="/m/${m.id}/qr">${I.qr}QR Kehadiran</a>` : '';
  const att = `<a class="btn out" href="/m/${m.id}/kehadiran">${I.users}Kehadiran (${attendCount})</a>`;
  const edit = manage ? `<a class="btn out" href="/m/${m.id}/sunting">Sunting</a>` : '';
  const docRows = docs.map((d, i) => `<li><span class="n">${String(i + 1).padStart(2, '0')}</span><span class="ic">${I.doc}</span>
<a class="t" href="${esc(d.url)}" target="_blank" rel="noopener"><b>${esc(d.title)}</b><small>${esc(d.note || 'Google Drive')}</small></a>
${manage ? `<form method="post" action="/m/${m.id}/dokumen/${d.id}/padam" class="noprint"><button class="linkbtn" aria-label="Padam ${esc(d.title)}">Padam</button></form>` : ''}<span class="go" aria-hidden="true">›</span></li>`).join('');
  const addDoc = manage ? `<details class="noprint" style="padding:0 20px 18px"><summary class="btn out sm" style="list-style:none;display:inline-flex">${I.plus}Tambah pautan</summary>
<form class="stack" method="post" action="/m/${m.id}/dokumen" style="margin-top:14px">
<label>Tajuk dokumen<input name="title" required maxlength="160" placeholder="cth. Laporan Setiausaha Agung"></label>
<div class="grid-f"><label>Catatan (pilihan)<input name="note" maxlength="120" placeholder="cth. Untuk pengesahan"></label>
<label>Pautan Google Drive<input name="url" required maxlength="500" placeholder="https://drive.google.com/file/d/..."></label></div>
<p class="small muted" style="margin:0">Pastikan fail dikongsi kepada ahli mesyuarat di Google Drive (cth. "Sesiapa yang ada pautan boleh lihat").</p>
<div><button class="btn sm">Simpan pautan</button></div></form></details>` : '';
  const done = actions.filter((a) => a.status === 'selesai').length;
  const archived = m.archived_at ? '<div class="flash err">Mesyuarat ini telah diarkib.</div>' : '';
  const archiveBtn = can(user, 'meeting.archive') ? `<form method="post" action="/m/${m.id}/${m.archived_at ? 'nyaharkib' : 'arkib'}" class="noprint" style="margin-top:18px">
<button class="linkbtn">${m.archived_at ? 'Keluarkan dari arkib' : 'Arkibkan mesyuarat ini'}</button></form>` : '';
  const agenda = parseAgenda(m.agenda);
  return `${archived}${header(m)}<div class="actions-row noprint">${meet}${qr}${att}${edit}</div>
<div class="grid2"><div class="stack">
<section class="card"><div class="hd"><h2>Dokumen mesyuarat</h2></div>
${docs.length ? `<ul class="docs">${docRows}</ul>` : '<p class="muted small" style="padding:20px;margin:0">Belum ada dokumen.</p>'}${addDoc}</section>
<section class="card"><div class="hd"><h2>Agenda</h2></div><div class="bd">${agenda.length ? `<ol style="margin:0;padding-left:20px">${agenda.map((a) => `<li style="margin-bottom:6px">${esc(a.title)}${a.subs.length ? `<ul class="muted small">${a.subs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>` : '<p class="muted small" style="margin:0">Belum ada agenda.</p>'}</div></section>
</div>
<aside class="side"><section class="card"><div class="bd"><div style="display:flex;justify-content:space-between;gap:10px;align-items:start"><h2>Penjanaan minit</h2>
<span class="pill">${min ? MIN_STATUS[min.status] : 'Belum mula'}</span></div>${min?.source === 'muat_naik' ? '<p class="small muted" style="margin:12px 0 0">Minit rasmi telah dimuat naik sebagai fail.</p>' : stepList(min)}
<a class="btn block" href="/m/${m.id}/minit" style="margin-top:18px">${I.sparkle}${min ? 'Buka minit' : can(user, 'minutes.draft') ? 'Mula draf minit' : 'Lihat minit'}</a></div></section>
<section class="card warm"><div class="bd"><div style="display:flex;justify-content:space-between"><h2 style="font-size:18px">Tindakan biro</h2><b>${done}/${actions.length}</b></div>
<p class="small muted" style="margin:6px 0 12px">Semak tugasan dan tarikh akhir setiap biro.</p>
<a href="/m/${m.id}/tindakan" style="font-weight:600;display:inline-flex;gap:8px;align-items:center;text-decoration:none">${I.arrow}Lihat tindakan</a></div></section>
<section class="card"><div class="bd small"><b>Dijemput:</b> ${invited} orang${m.meet_url ? '' : '<br><span class="muted">Pautan Google Meet belum ditetapkan.</span>'}</div></section>
</aside></div>${archiveBtn}`;
}

// ---------- attendance ----------
function attendancePage(user, m, { invitees, guests, quorum, present }) {
  const manage = can(user, 'attendance.manage');
  const ok = present >= quorum;
  const rows = invitees.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.name || r.email)}</b>${r.name ? '' : '<div class="small muted">belum log masuk</div>'}</td>
<td>${manage ? `<form class="inline" method="post" action="/m/${m.id}/jemputan/${r.user_id}"><input name="jawatan" value="${esc(r.jawatan)}" maxlength="80" aria-label="Jawatan">
<select name="category" aria-label="Kategori"><option value="ahli"${r.category === 'ahli' ? ' selected' : ''}>Ahli</option><option value="turut_hadir"${r.category === 'turut_hadir' ? ' selected' : ''}>Turut hadir</option></select>
<button class="btn sm out">Simpan</button></form>` : `${esc(r.jawatan)} <span class="small muted">${r.category === 'ahli' ? '' : '(turut hadir)'}</span>`}</td>
<td>${r.att_id ? `<span class="tag">Hadir ${esc(fmtClock(r.checked_in_at))}</span> <span class="small muted">${r.method === 'qr' ? 'QR' : 'manual'}</span>` : '<span class="tag no">Belum hadir</span>'}</td>
${manage ? `<td class="noprint"><form class="inline" method="post" action="/m/${m.id}/kehadiran/${r.user_id}">${r.att_id ? '<input type="hidden" name="hadir" value="0"><button class="linkbtn">Batal hadir</button>' : '<input type="hidden" name="hadir" value="1"><button class="btn sm">Tanda hadir</button>'}</form>
<form method="post" action="/m/${m.id}/jemputan/${r.user_id}/padam"><button class="linkbtn">Buang</button></form></td>` : ''}</tr>`).join('');
  const guestRows = guests.map((g) => `<li>${esc(g.name)}${g.jawatan ? ` · ${esc(g.jawatan)}` : ''} <span class="small muted">(${g.category === 'ahli' ? 'ahli' : 'turut hadir'}, manual)</span>
${manage ? `<form method="post" action="/m/${m.id}/tetamu/${g.id}/padam" style="display:inline"><button class="linkbtn">Buang</button></form>` : ''}</li>`).join('');
  const invite = manage ? `<section class="card noprint" style="margin-top:18px"><div class="hd"><h2>Jemput ahli</h2></div><div class="bd stack">
<form class="stack" method="post" action="/m/${m.id}/jemput">
<label>E-mel Portal Ahli, satu setiap baris. Tambah jawatan selepas koma.
<textarea name="senarai" rows="5" placeholder="presiden@contoh.com, Presiden&#10;sua@contoh.com, Setiausaha Agung"></textarea></label>
<label style="max-width:280px">Kategori<select name="category"><option value="ahli">Ahli (dikira dalam korum)</option><option value="turut_hadir">Turut hadir (cth. Sekretariat)</option></select></label>
<div><button class="btn sm">Jemput</button></div></form>
<form class="stack" method="post" action="/m/${m.id}/tetamu" style="border-top:1px solid var(--line);padding-top:14px">
<b>Tambah kehadiran tanpa akaun (manual)</b><div class="grid-f"><label>Nama<input name="name" required maxlength="120"></label><label>Jawatan<input name="jawatan" maxlength="80"></label></div>
<label style="max-width:280px">Kategori<select name="category"><option value="turut_hadir">Turut hadir</option><option value="ahli">Ahli</option></select></label>
<div><button class="btn sm out">Tambah</button></div></form></div></section>` : '';
  return `${header(m, 'Kehadiran')}
<section class="card" style="margin-bottom:18px"><div class="bd quorum"><div><div class="big ${ok ? 'ok-t' : 'bad-t'}">${present}/${quorum}</div><div class="small muted">ahli hadir / korum</div></div>
<div><b class="${ok ? 'ok-t' : 'bad-t'}">${ok ? 'Korum dicapai' : `Belum cukup korum: perlu ${quorum - present} lagi`}</b>
<div class="small muted">Korum ${m.quorum ? 'ditetapkan Urus Setia' : 'lebih separuh daripada ahli yang dijemput'}. Turut hadir tidak dikira.</div></div>
${can(user, 'attendance.manage') ? `<a class="btn out sm noprint" href="/m/${m.id}/qr" style="margin-left:auto">${I.qr}Papar QR</a>` : ''}</div></section>
<section class="card"><div class="hd"><h2>Senarai jemputan</h2><span class="small muted">${invitees.length} orang</span></div>
<div class="tbl"><table><thead><tr><th>Bil</th><th>Nama</th><th>Jawatan</th><th>Status</th>${manage ? '<th class="noprint"></th>' : ''}</tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">Belum ada jemputan.</td></tr>'}</tbody></table></div></section>
${guests.length ? `<section class="card" style="margin-top:18px"><div class="hd"><h2>Kehadiran manual</h2></div><div class="bd"><ul style="margin:0;padding-left:18px">${guestRows}</ul></div></section>` : ''}${invite}`;
}

function qrScreen(m) {
  return `<div class="qrbox"><p class="kicker" style="margin:0">QR Kehadiran · ${esc(m.ref)}</p><h1 style="margin:0">${esc(m.title)}</h1>
<img id="qr" src="/m/${m.id}/qr.svg" alt="Kod QR kehadiran" data-src="/m/${m.id}/qr.svg">
<p style="margin:0">Imbas dengan kamera telefon dan log masuk dengan akaun Portal Ahli.</p>
<p class="small muted" style="margin:0">Kod bertukar setiap 30 saat. Gambar kod yang dikongsi tidak boleh digunakan.</p>
<div class="noprint"><a href="/m/${m.id}/kehadiran">Lihat kehadiran</a></div></div><script src="/qr-refresh.js"></script>`;
}

function checkinResult(m, ok, msg) {
  return `<section class="card" style="max-width:560px;margin:auto"><div class="empty">
<div class="big ${ok ? 'ok-t' : 'bad-t'}" style="font-size:44px">${ok ? '✓' : '!'}</div>
<h2 style="margin:10px 0 6px">${ok ? 'Kehadiran direkodkan' : 'Kehadiran tidak direkodkan'}</h2>
<p class="muted" style="margin:0 0 6px">${esc(msg)}</p>${m ? `<p class="small" style="margin:0 0 16px">${esc(m.title)}</p><a class="btn sm" href="/m/${m.id}">Buka mesyuarat</a>` : ''}</div></section>`;
}

// ---------- minutes ----------
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fileKind = (mime) => (mime === 'application/pdf' ? 'PDF' : 'Word');
const uploadBox = (m, replace) => `<section class="card warm noprint" id="muat-naik"><div class="bd stack small">
<b>${replace ? 'Ganti fail minit' : 'Sudah ada minit yang disahkan?'}</b>
<span class="muted">${replace ? 'Fail baharu akan menggantikan fail sedia ada.' : 'Muat naik minit rasmi dalam bentuk PDF atau Word (.docx). eMesyuarat akan membaca tindakan daripada fail untuk anda semak.'}</span>
<form class="stack" method="post" action="/m/${m.id}/minit/fail" enctype="multipart/form-data">
${sourceFields(true)}
<div><button class="btn sm">${I.plus}Muat naik</button></div></form></div></section>`;

function uploadedMinutes(user, m, { min, file, history }) {
  const manage = can(user, 'minutes.draft');
  const open = file ? `<div class="actions-row" style="margin:0">${file.mime === 'application/pdf' ? `<a class="btn" href="/m/${m.id}/minit/fail" target="_blank" rel="noopener">Buka minit</a>` : ''}
<a class="btn out" href="/m/${m.id}/minit/fail?muat=1">Muat turun ${fileKind(file.mime)}</a>${file.source_url ? `<a class="btn out" href="${esc(file.source_url)}" target="_blank" rel="noopener">Buka di Google Drive</a>` : ''}</div>` : '';
  const hist = history.length ? `<details style="margin-top:18px"><summary class="small">Sejarah (${history.length})</summary><ul class="small muted">${history.map((h) => `<li>${esc(fmtDate(h.created_at))} ${esc(fmtClock(h.created_at))}: ${esc(HIST[h.action] || h.action)} oleh ${esc(h.name || '-')}</li>`).join('')}</ul></details>` : '';
  const del = manage ? `<form method="post" action="/m/${m.id}/minit/fail/padam" style="margin-top:14px"><button class="linkbtn">Buang fail minit ini</button></form>` : '';
  return `${header(m, 'Minit')}<div class="grid2"><section class="card"><div class="hd"><h2>Minit mesyuarat</h2><span class="pill">Disahkan</span></div><div class="bd">
<div class="filecard"><span class="ic">${I.doc}</span><div><b>${esc(file?.filename || 'Fail minit')}</b><small>${file ? `${fileKind(file.mime)}, ${kb(file.size)} · ${file.source_url ? 'diambil dari Google Drive' : 'dimuat naik'} ${esc(fmtDate(file.created_at))}` : ''}</small></div></div>
<p class="small muted">Minit ini telah disahkan dan diterbitkan sebelum ini. Fail asal ialah rekod rasmi.${min?.approved_at ? ` Tarikh disahkan: <b>${esc(fmtDate(min.approved_at))}</b>.` : ''}</p>
${open}${hist}${del}</div></section>
<aside class="side"><section class="card"><div class="bd"><h2 style="font-size:19px">Tindakan</h2><p class="small muted" style="margin:6px 0 12px">Tindakan daripada minit ini dipantau di halaman Tindakan.</p>
<a class="btn out block" href="/m/${m.id}/tindakan">Lihat tindakan</a></div></section>${manage ? uploadBox(m, true) : ''}</aside></div>`;
}

const HIST = { simpan: 'draf disimpan', hantar: 'dihantar untuk pengesahan', sahkan: 'disahkan', kembali: 'dikembalikan untuk pindaan', mula: 'draf dimulakan', muat_naik: 'fail minit dimuat naik', buang_fail: 'fail minit dibuang' };

function minutesPage(user, m, { min, items, preparedBy, approvedBy, history, file }) {
  if (min?.source === 'muat_naik') return uploadedMinutes(user, m, { min, file, history });
  const st = min?.status || 'draf';
  const editable = st === 'draf' && can(user, 'minutes.draft');
  const flow = [];
  if (st === 'draf' && can(user, 'minutes.review') && min) flow.push(`<form method="post" action="/m/${m.id}/minit/hantar"><button class="btn">Semakan SUA selesai: hantar kepada Presiden</button></form>`);
  if (st === 'semakan' && can(user, 'minutes.approve')) flow.push(`<form method="post" action="/m/${m.id}/minit/sahkan"><button class="btn">Sahkan minit</button></form>`);
  if (st === 'semakan' && (can(user, 'minutes.approve') || can(user, 'minutes.review'))) flow.push(`<form method="post" action="/m/${m.id}/minit/kembali"><button class="btn out">Kembalikan untuk pindaan</button></form>`);
  const exp = min ? `<a class="btn out sm" href="/m/${m.id}/minit.docx">Muat turun Word</a> <a class="btn out sm" href="/m/${m.id}/minit/cetak" target="_blank" rel="noopener">Cetak / PDF</a>` : '';
  const body = editable
    ? `<form class="stack" method="post" action="/m/${m.id}/minit">${items.map((it, i) => `<div class="mitem"><h3>${i + 1}. ${esc(it.title)}</h3>
<input type="hidden" name="title_${i}" value="${esc(it.title)}">
<label>Perkara (satu butiran setiap baris: menjadi ${i + 1}.1, ${i + 1}.2 ...)<textarea name="points_${i}" rows="${Math.max(3, it.points.length + 1)}">${esc(it.points.join('\n'))}</textarea></label>
<label style="max-width:320px">Tindakan<input name="tindakan_${i}" value="${esc(it.tindakan)}" maxlength="120" placeholder="cth. SUA, MBD, Semua Ketua Biro"></label></div>`).join('')}
<input type="hidden" name="count" value="${items.length}">
<div><button class="btn">Simpan draf</button></div></form>`
    : `<div class="tbl minit-view"><table><thead><tr><th style="width:56px">No.</th><th>Perkara</th><th style="width:160px">Tindakan</th></tr></thead><tbody>
${items.map((it, i) => `<tr><td><b>${i + 1}.</b></td><td><b>${esc(it.title.toUpperCase())}</b>${it.points.map((p, j) => `<p style="margin:8px 0 0"><b>${i + 1}.${j + 1}</b> ${esc(p)}</p>`).join('')}</td><td><b>${esc(it.tindakan)}</b></td></tr>`).join('')}</tbody></table></div>`;
  const sign = `<div class="grid-f small" style="margin-top:18px"><div><b>Disediakan oleh</b><br>${esc(preparedBy?.name || '-')}${preparedBy?.jawatan ? `<br><span class="muted">${esc(preparedBy.jawatan)}</span>` : ''}</div>
<div><b>Disahkan oleh</b><br>${st === 'disahkan' ? `${esc(approvedBy?.name || '-')}${approvedBy?.jawatan ? `<br><span class="muted">${esc(approvedBy.jawatan)}</span>` : ''}<br><span class="muted">${esc(fmtDate(min.approved_at))}</span>` : '<span class="muted">Belum disahkan</span>'}</div></div>`;
  const hist = history.length ? `<details style="margin-top:18px"><summary class="small">Sejarah pindaan (${history.length})</summary><ul class="small muted">${history.map((h) => `<li>${esc(fmtDate(h.created_at))} ${esc(fmtClock(h.created_at))}: ${esc(HIST[h.action] || h.action)} oleh ${esc(h.name || '-')}</li>`).join('')}</ul></details>` : '';
  const note = st === 'draf' && !editable ? '<div class="flash ok">Minit sedang disediakan oleh Urus Setia.</div>' : '';
  return `${header(m, 'Minit')}<div class="grid2"><section class="card"><div class="hd"><h2>Minit mesyuarat</h2><span class="pill">${MIN_STATUS[st]}</span></div><div class="bd">${note}
${items.length ? body : '<p class="muted">Tambah agenda pada mesyuarat dahulu (Sunting), kemudian mula draf minit.</p>'}${sign}${hist}</div></section>
<aside class="side"><section class="card"><div class="bd"><h2 style="font-size:19px">Penjanaan minit</h2>${stepList(min ? { ...min, has_text: items.some((x) => x.points.length) } : null)}
<div class="stack" style="margin-top:18px">${flow.join('')}</div></div></section>
<section class="card warm"><div class="bd stack small"><b>Eksport</b><div>${exp || '<span class="muted">Tersedia selepas draf disimpan.</span>'}</div>
<span class="muted">Kehadiran diambil terus daripada rekod QR dan manual.</span></div></section>${st === 'draf' && can(user, 'minutes.draft') ? uploadBox(m, false) : ''}</aside></div>`;
}

// ---------- upload existing minutes ----------
const UPLOAD_ERR = {
  filebesar: 'Fail terlalu besar. Had saiz ialah 10 MB.',
  filebad: 'Sila pilih fail PDF atau Word (.docx), atau tampal pautan Google Drive. Fail .doc lama perlu disimpan semula sebagai .docx atau PDF.',
  drivelink: 'Pautan tidak sah. Gunakan pautan fail Google Drive atau Google Docs.',
  drivefail: 'Fail tidak dapat diambil dari Google Drive. Pastikan fail dikongsi "Sesiapa yang ada pautan boleh lihat" dan ia fail PDF, Word atau Google Docs.',
};
const FILE_ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const sourceFields = (compact) => `<label${compact ? '' : ' style="font-weight:600"'}>Pilih fail PDF atau Word<input type="file" name="fail" accept="${FILE_ACCEPT}"></label>
<div class="or"><span>atau</span></div>
<label${compact ? '' : ' style="font-weight:600"'}>Tampal pautan Google Drive<input name="pautan" maxlength="500" placeholder="https://drive.google.com/file/d/.../view" inputmode="url"></label>
<span class="small muted">Fail di Google Drive mesti dikongsi "Sesiapa yang ada pautan boleh lihat". Google Docs juga boleh.</span>`;
function uploadStart(err) {
  return `${crumb('<a href="/minit" style="color:inherit">Minit</a>', 'Muat naik')}<p class="kicker">Urus Setia</p><h1>Muat naik minit sedia ada</h1>
${err ? `<div class="flash err" role="alert">${esc(err)}</div>` : ''}
<form class="card" method="post" action="/minit/muat-naik" enctype="multipart/form-data" style="max-width:720px"><div class="bd stack">
<p style="margin:0">Untuk minit yang telah disahkan dan diterbitkan sebelum eMesyuarat. Pilih fail PDF atau Word (.docx) sehingga 10 MB, atau tampal pautan Google Drive.</p>
<p class="small muted" style="margin:0">eMesyuarat akan membaca tajuk, tarikh, masa, tempat dan lajur Tindakan daripada fail. Anda boleh semak dan betulkan semuanya sebelum disimpan.</p>
${sourceFields(false)}
<div><button class="btn">${I.plus}Muat naik dan semak</button> <a class="btn out" href="/minit">Batal</a></div></div></form>`;
}

function uploadReview(f, { target, details: d, actions, form, err, body }) {
  const val = (k, fallback) => esc(body ? body[k] ?? '' : fallback ?? '');
  const starts = d.date ? `${d.date}T${d.start || '09:00'}` : '';
  const ends = d.date && d.end ? `${d.date}T${d.end}` : '';
  const meetingFields = target ? `<p style="margin:0">Mesyuarat: <b>${esc(target.ref)}</b> ${esc(target.title)}</p>` : `<h2 style="font-size:19px;margin:0">1. Butiran mesyuarat</h2>
<p class="small muted" style="margin:0">Diisi daripada fail. Sila semak.</p>
<div class="grid-f"><label>Rujukan (singkatan)<input name="ref" required maxlength="40" value="${val('ref', d.ref)}" placeholder="cth. AMT 01/2026"></label>
<label>Mod<select name="mode">${Object.entries(MODE).map(([k, l]) => `<option value="${k}"${(body?.mode || 'fizikal') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
<label>Tajuk mesyuarat<input name="title" required maxlength="200" value="${val('title', d.title)}"></label>
<div class="grid-f"><label>Mula (waktu Malaysia)<input type="datetime-local" name="starts_at" required value="${val('starts_at', starts)}"></label>
<label>Tamat (pilihan)<input type="datetime-local" name="ends_at" value="${val('ends_at', ends)}"></label></div>
<label>Tempat<input name="venue" maxlength="160" value="${val('venue', d.venue)}"></label>
${d.attendance ? `<p class="small muted" style="margin:0">Jumlah kehadiran dalam fail: <b>${esc(d.attendance)}</b> (senarai kehadiran kekal dalam fail minit).</p>` : ''}`;
  const rows = [...actions, { minit_ref: '', task: '', owner: '' }, { minit_ref: '', task: '', owner: '' }];
  const pick = (i, k, v) => esc(body ? body[`${k}_${i}`] ?? '' : v ?? '');
  const checked = (i, k, def) => ((body ? body[`${k}_${i}`] === '1' : def) ? ' checked' : '');
  const table = `<div class="tbl"><table class="review"><thead><tr><th style="width:52px">Ambil</th><th style="width:76px">Rujukan</th><th>Tugasan</th><th style="width:190px">Biro / pegawai</th><th style="width:150px">Tarikh akhir</th><th style="width:70px">Selesai</th></tr></thead><tbody>
${rows.map((a, i) => `<tr><td><input type="checkbox" name="ambil_${i}" value="1" aria-label="Ambil tindakan ${i + 1}"${checked(i, 'ambil', true)}></td>
<td><input name="ref_${i}" maxlength="20" value="${pick(i, 'ref', a.minit_ref)}" aria-label="Rujukan"></td>
<td><input name="task_${i}" maxlength="500" value="${pick(i, 'task', a.task)}" aria-label="Tugasan"${a.task ? '' : ' placeholder="Tambah tindakan lain (pilihan)"'}></td>
<td><input name="owner_${i}" maxlength="120" value="${pick(i, 'owner', a.owner)}" aria-label="Biro atau pegawai"></td>
<td><input type="date" name="due_${i}" value="${pick(i, 'due', '')}" aria-label="Tarikh akhir"></td>
<td><input type="checkbox" name="selesai_${i}" value="1" aria-label="Sudah selesai"${checked(i, 'selesai', false)}></td></tr>`).join('')}</tbody></table></div>`;
  const step = target ? '' : '2. ';
  return `${crumb('<a href="/minit" style="color:inherit">Minit</a>', 'Semak muat naik')}<p class="kicker">Urus Setia</p><h1>Semak minit yang dimuat naik</h1>
${err ? `<div class="flash err" role="alert">${esc(err)}</div>` : ''}
<div class="filecard" style="margin-bottom:16px"><span class="ic">${I.doc}</span><div><b>${esc(f.filename)}</b><small>${fileKind(f.mime)}, ${kb(f.size)}${f.source_url ? ' · dari Google Drive' : ''}</small></div></div>
<form class="stack" method="post" action="/minit/fail/${f.id}">
<section class="card"><div class="bd stack">${meetingFields}
<label style="max-width:260px">Tarikh minit disahkan (pilihan)<input type="date" name="approved_on" value="${val('approved_on', '')}"></label></div></section>
<section class="card"><div class="bd stack"><h2 style="font-size:19px;margin:0">${step}Tindakan daripada minit</h2>
<p class="small muted" style="margin:0">${actions.length ? `${actions.length} tindakan dibaca daripada lajur Tindakan. Nyahtanda yang bukan tindakan, betulkan teks jika perlu, dan tanda Selesai bagi yang sudah dilaksanakan.` : 'Tiada tindakan dapat dibaca daripada fail ini. Anda boleh menambahnya di bawah atau kemudian di halaman Tindakan.'}</p>
${table}<input type="hidden" name="count" value="${rows.length}"></div></section>
<p class="small muted" style="margin:0">Minit akan disimpan sebagai <b>Disahkan</b>. Hanya Urus Setia, Pengesah, Pemantau dan ahli yang dijemput ke mesyuarat ini boleh membukanya.</p>
<div><button class="btn">Simpan minit</button></div></form>
<form method="post" action="/minit/fail/${f.id}/batal" style="margin-top:10px"><button class="linkbtn">Batal dan buang fail ini</button></form>`;
}

function minutesPrint(m, { items, attendance, preparedBy, approvedBy, status, approvedAt }) {
  const { masa, dayName } = require('./minutes');
  const ahli = attendance.filter((a) => a.category === 'ahli');
  const turut = attendance.filter((a) => a.category === 'turut_hadir');
  const att = (rows, start) => rows.map((r, i) => `<tr><td>${start + i}</td><td>${esc(String(r.name).toUpperCase())}</td><td>${esc(String(r.jawatan || '').toUpperCase())}</td></tr>`).join('');
  const agenda = parseAgenda(m.agenda);
  const COLS = '<colgroup><col style="width:8%"><col style="width:55%"><col style="width:37%"></colgroup>';
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8"><title>Minit ${esc(m.title)}</title><style>
body{font:11pt/1.45 Arial,sans-serif;color:#000;max-width:780px;margin:24px auto;padding:0 16px}h1{font-size:13pt;text-align:center;margin:0 0 18px}
table{width:100%;border-collapse:collapse;margin:6px 0 14px}td,th{border:1px solid #000;padding:5px 8px;vertical-align:top;text-align:left}th{background:#f2f2f2}
.att{table-layout:fixed}.kv td{border:0;padding:1px 8px 1px 0}.sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:40px}.line{margin-top:50px}
.draft{text-align:right;font-style:italic;font-weight:bold;font-size:9pt}@media print{.noprint{display:none}body{margin:0}}</style></head><body>
<p class="noprint"><button id="cetak">Cetak / Simpan PDF</button></p>${status !== 'disahkan' ? '<p class="draft">DRAF: belum disahkan</p>' : ''}
<h1>MINIT ${esc(m.title.toUpperCase())}</h1>
<table class="kv"><tr><td><b>Tarikh</b></td><td>: ${esc(fmtDate(m.starts_at))}, ${esc(dayName(m.starts_at))}</td></tr><tr><td><b>Tempat</b></td><td>: ${esc(m.venue || '-')}</td></tr><tr><td><b>Masa</b></td><td>: ${esc(masa(m))}</td></tr></table>
<p><b>KEHADIRAN</b></p><table class="att">${COLS}<tr><th>BIL.</th><th>NAMA</th><th>JAWATAN</th></tr>${att(ahli, 1)}</table>
${turut.length ? `<p><b>Turut Hadir</b></p><table class="att">${COLS}${att(turut, ahli.length + 1)}</table>` : ''}
<p><b>MINIT MESYUARAT</b></p><p><b>Agenda:</b></p><ol>${agenda.map((a) => `<li>${esc(a.title)}${a.subs.length ? `<ul>${a.subs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>
<table><tr><th style="width:40px">NO.</th><th>PERKARA</th><th style="width:110px">TINDAKAN</th></tr>
${items.map((it, i) => `<tr><td><b>${i + 1}.</b></td><td><b>${esc(it.title.toUpperCase())}</b>${it.points.map((p, j) => `<p><b>${i + 1}.${j + 1}</b>&nbsp; ${esc(p)}</p>`).join('')}</td><td><b>${esc(it.tindakan)}</b></td></tr>`).join('')}</table>
<div class="sign"><div><b>Disediakan Oleh:</b><div class="line">_____________________________</div>${preparedBy ? `<b>${esc(preparedBy.name.toUpperCase())}</b><br>${esc(preparedBy.jawatan || '')}<br>` : ''}Majlis Belia Negeri Selangor</div>
<div><b>Disahkan Oleh:</b><div class="line">_____________________________</div>${status === 'disahkan' && approvedBy ? `<b>${esc(approvedBy.name.toUpperCase())}</b><br>${esc(approvedBy.jawatan || '')}<br>${esc(fmtDate(approvedAt))}<br>` : ''}Majlis Belia Negeri Selangor</div></div>
<script src="/cetak.js"></script></body></html>`;
}

// ---------- actions ----------
function actionRow(user, a, { showMeeting, canEditAll, invitees }) {
  const mine = a.owner_user_id && a.owner_user_id === user.id;
  const overdue = a.status !== 'selesai' && a.due_date && ymd(a.due_date) < new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const upd = (canEditAll || mine) ? `<form class="inline noprint" method="post" action="/tindakan/${a.id}" style="margin-top:8px;flex-wrap:wrap">
<select name="status" aria-label="Status">${Object.entries(ACT_STATUS).map(([k, l]) => `<option value="${k}"${a.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
<input name="progress" value="${esc(a.progress)}" maxlength="500" placeholder="Kemaskini kemajuan" aria-label="Kemajuan" style="min-width:200px;flex:1">
<button class="btn sm out">Kemaskini</button></form>` : '';
  const del = canEditAll ? `<form method="post" action="/tindakan/${a.id}/padam" class="noprint" style="display:inline"><button class="linkbtn">Padam</button></form>` : '';
  return `<tr><td>${esc(a.minit_ref || '-')}</td><td><b>${esc(a.task)}</b>${a.progress ? `<div class="small muted">${esc(a.progress)}</div>` : ''}
${showMeeting ? `<div class="small"><a href="/m/${a.meeting_id}">${esc(a.meeting_ref)}</a></div>` : ''}${upd}</td>
<td>${esc(a.owner || '-')}${a.owner_name ? `<div class="small muted">${esc(a.owner_name)}</div>` : ''}</td>
<td>${a.due_date ? `<span class="${overdue ? 'bad-t' : ''}">${esc(fmtYmd(a.due_date))}</span>${overdue ? '<div class="small bad-t">Lewat</div>' : ''}` : '-'}</td>
<td><span class="tag ${ACT_TAG[a.status]}">${ACT_STATUS[a.status]}</span> ${del}</td></tr>`;
}
const actionTable = (user, list, o) => `<div class="tbl"><table><thead><tr><th style="width:70px">Rujukan</th><th>Tugasan</th><th>Biro / pegawai</th><th>Tarikh akhir</th><th>Status</th></tr></thead>
<tbody>${list.map((a) => actionRow(user, a, o)).join('') || '<tr><td colspan="5" class="muted">Tiada tindakan.</td></tr>'}</tbody></table></div>`;

function meetingActionsPage(user, m, { actions, invitees }) {
  const manage = can(user, 'actions.manage');
  const form = manage ? `<section class="card noprint" style="margin-top:18px"><div class="hd"><h2>Tambah tindakan</h2></div><form class="bd stack" method="post" action="/m/${m.id}/tindakan">
<div class="grid-f"><label>Rujukan minit<input name="minit_ref" maxlength="20" placeholder="cth. 5.4.1"></label><label>Tarikh akhir<input type="date" name="due_date"></label></div>
<label>Tugasan<textarea name="task" required maxlength="500" rows="2" placeholder="cth. Menyediakan dan mengemukakan kertas kerja biro"></textarea></label>
<div class="grid-f"><label>Biro / pegawai bertanggungjawab<input name="owner" maxlength="120" placeholder="cth. Semua Ketua Biro"></label>
<label>Pengguna yang boleh kemaskini (pilihan)<select name="owner_user_id"><option value="">Tiada</option>${invitees.map((u) => `<option value="${u.user_id}">${esc(u.name || u.email)}${u.jawatan ? ` (${esc(u.jawatan)})` : ''}</option>`).join('')}</select></label></div>
<div><button class="btn sm">Tambah tindakan</button></div></form></section>` : '';
  return `${header(m, 'Tindakan')}<section class="card"><div class="hd"><h2>Tindakan susulan</h2><span class="small muted">${actions.filter((a) => a.status === 'selesai').length}/${actions.length} selesai</span></div>
${actionTable(user, actions, { canEditAll: manage, invitees })}</section>${form}`;
}

function actionsPage(user, list, filter, all) {
  const f = (k, l) => `<a class="btn sm ${filter === k ? '' : 'out'}" href="/tindakan?s=${k}">${l}</a>`;
  return `${crumb('Tindakan')}<p class="kicker">eMesyuarat</p><h1>Tindakan</h1>
<p class="muted small" style="margin-top:-6px">${all ? 'Semua tindakan susulan daripada mesyuarat.' : 'Tindakan yang diberikan kepada anda.'}</p>
<div class="actions-row">${f('aktif', 'Belum selesai')}${f('lewat', 'Lewat')}${f('selesai', 'Selesai')}${f('semua', 'Semua')}</div>
<section class="card">${actionTable(user, list, { showMeeting: true, canEditAll: can(user, 'actions.manage') })}</section>`;
}

function minitIndex(user, rows) {
  const up = can(user, 'minutes.draft') && can(user, 'meeting.create')
    ? `<div class="actions-row noprint"><a class="btn" href="/minit/muat-naik">${I.plus}Muat naik minit sedia ada</a></div>` : '';
  return `${crumb('Minit')}<p class="kicker">eMesyuarat</p><h1>Minit</h1>${up}<section class="card"><div class="tbl"><table><thead><tr><th>Mesyuarat</th><th>Tarikh</th><th>Status minit</th></tr></thead><tbody>
${rows.map((r) => `<tr><td><a href="/m/${r.id}/minit"><b>${esc(r.ref)}</b></a><div class="small muted">${esc(r.title)}</div></td><td>${esc(fmtDate(r.starts_at))}</td>
<td><span class="tag ${r.status === 'disahkan' ? '' : r.status ? 'w' : 'no'}">${r.status ? MIN_STATUS[r.status] : 'Belum mula'}</span>${r.source === 'muat_naik' ? ' <span class="small muted">(fail dimuat naik)</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Tiada mesyuarat.</td></tr>'}</tbody></table></div></section>`;
}

module.exports = {
  homePage, archivePage, meetingForm, meetingPage, attendancePage, qrScreen, checkinResult,
  minutesPage, minutesPrint, meetingActionsPage, actionsPage, minitIndex, uploadStart, uploadReview, UPLOAD_ERR, ROLES,
};
