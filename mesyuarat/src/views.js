// Server-rendered HTML in Malay, styled after the person's eMesyuarat design
// (2026-12-19): warm cream background, white cards, MBS red #ea272e primary,
// orange #ef990d and yellow #fbec05 accents, Poppins, red/orange/yellow
// stripe under the header.
const { ROLES, effectiveRole, can } = require('./roles');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const initials = (name) => String(name || '?').trim().split(/\s+/).filter((w) => !/^(bin|binti|a\/l|a\/p)$/i.test(w))
  .slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

const fmtTime = (d) => (d ? new Date(d).toLocaleString('ms-MY', {
  timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
}) : '-');

const CSS = `
@font-face{font-family:Poppins;font-weight:400;font-display:swap;src:url(/fonts/Poppins-Regular.ttf) format("truetype")}
@font-face{font-family:Poppins;font-weight:600;font-display:swap;src:url(/fonts/Poppins-SemiBold.ttf) format("truetype")}
@font-face{font-family:Poppins;font-weight:800;font-display:swap;src:url(/fonts/Poppins-ExtraBold.ttf) format("truetype")}
:root{--red:#ea272e;--red-d:#b3161c;--orange:#ef990d;--yellow:#fbec05;--ink:#1d1414;--muted:#6b5f5a;--line:#f1ddd2;--cream:#fff8ec;--chip:#fdf0e1}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:var(--ink);font:16px/1.5 Poppins,ui-sans-serif,system-ui,sans-serif;
 background:radial-gradient(1100px 500px at 0% 0%,#fff4c9 0,transparent 60%),radial-gradient(900px 600px at 100% 10%,#ffe3d6 0,transparent 60%),#fffdf8}
a{color:var(--red-d)}
a:focus-visible,button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid var(--orange);outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:#fff;padding:10px;z-index:20}
header{background:#fff;position:sticky;top:0;z-index:10}
header .in{max-width:1040px;margin:auto;padding:10px 20px;display:flex;align-items:center;gap:16px}
.stripe{height:4px;background:linear-gradient(90deg,var(--red) 0 50%,var(--orange) 50% 75%,var(--yellow) 75%)}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink);min-height:44px}
.brand img{width:44px;height:44px}.brand span{display:flex;flex-direction:column;line-height:1.15}
.brand b{font-size:21px;font-weight:600;letter-spacing:-.5px}.brand b i{font-style:normal;color:var(--red)}
.brand small{font-size:12.5px;color:var(--muted)}
nav.main{display:flex;gap:4px;margin:0 auto}
nav.main a{color:var(--ink);text-decoration:none;font-weight:600;font-size:15px;padding:8px 12px;border-radius:999px;min-height:40px;display:inline-flex;align-items:center}
nav.main a:hover{background:var(--chip)}nav.main a[aria-current]{background:var(--chip);color:var(--red-d)}
.me{display:flex;align-items:center;gap:10px}
.av{width:42px;height:42px;border-radius:12px;background:var(--red-d);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;flex:none}
.me span{display:flex;flex-direction:column;line-height:1.2}.me b{font-size:14px}.me small{font-size:12.5px;color:var(--muted)}
.me form{margin:0}
.linkbtn{white-space:nowrap;background:none;border:0;color:var(--red-d);font:inherit;font-size:13px;text-decoration:underline;cursor:pointer;padding:6px;min-height:32px}
main{max-width:1040px;margin:auto;padding:24px 20px 40px}
.crumb{font-size:13px;color:var(--muted);display:flex;gap:8px;align-items:center;margin-bottom:16px}
.kicker{font-size:11px;font-weight:800;letter-spacing:3px;text-transform:uppercase;color:var(--red);margin:0 0 4px}
h1{font-size:clamp(26px,4vw,34px);font-weight:800;letter-spacing:-1px;line-height:1.1;margin:0 0 14px;text-transform:uppercase}
h2{font-size:21px;font-weight:800;letter-spacing:-.3px;margin:0}
.card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 2px 10px rgba(120,60,20,.04)}
.card .hd{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:20px;border-bottom:1px solid var(--line)}
.card .bd{padding:20px}
.grid2{display:grid;grid-template-columns:minmax(0,1.85fr) minmax(0,1fr);gap:18px;align-items:start}
.side{display:grid;gap:18px}.side .warm{background:var(--cream)}
.btn{display:inline-flex;align-items:center;gap:8px;justify-content:center;min-height:46px;padding:0 22px;border-radius:999px;border:1.5px solid var(--red);background:var(--red);color:#fff;font:600 15px Poppins,sans-serif;text-decoration:none;cursor:pointer}
.btn{text-align:center;line-height:1.25}.btn:hover{background:var(--red-d);border-color:var(--red-d)}
.btn.out{background:#fff;color:var(--red-d);border-color:#f2a7a0;border-radius:14px}.btn.out:hover{background:#fff5f3}
.btn.sm{min-height:38px;padding:0 14px;font-size:14px}.btn.block{width:100%}
.pill{display:inline-block;white-space:nowrap;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:var(--chip);color:#8a4b00}
.pill.y{background:var(--yellow);color:var(--ink)}.pill.r{background:#fde4e2;color:var(--red-d)}
.muted{color:var(--muted)}.small{font-size:13.5px}
.empty{text-align:center;padding:36px 20px}
.empty .ico{width:56px;height:56px;border-radius:16px;background:var(--chip);display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px}
ul.steps{list-style:none;margin:0;padding:0;display:grid;gap:14px}
ul.steps li{display:flex;gap:12px;align-items:center}
ul.steps .dot{width:18px;height:18px;border-radius:50%;border:1.5px solid #b9aea8;flex:none}
ul.steps .dot.on{border-color:var(--red);box-shadow:inset 0 0 0 4px #fff,inset 0 0 0 9px var(--red)}
.flash{padding:12px 16px;border-radius:12px;margin-bottom:16px;font-size:14.5px}
.flash.ok{background:#eef8ea;color:#24561c}.flash.err{background:#fde4e2;color:#8c1218}
table{width:100%;border-collapse:collapse;font-size:14.5px}
th,td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:middle}
th{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:var(--muted);font-weight:600}
tr:last-child td{border-bottom:0}
input,select{font:inherit;font-size:15px;border:1.5px solid var(--line);border-radius:12px;padding:9px 12px;min-height:44px;background:#fff;color:var(--ink);width:100%}
label{display:grid;gap:6px;font-size:14px;font-weight:600}
.row{display:grid;grid-template-columns:2fr 1.2fr 1.4fr auto;gap:12px;align-items:end}
.inline{display:flex;gap:8px;align-items:center}.inline select,.inline input{min-height:38px;padding:6px 10px;font-size:14px}
.tbl{overflow-x:auto}
.login-wrap{min-height:calc(100vh - 0px);display:flex;align-items:center;justify-content:center;padding:24px}
.login{width:100%;max-width:470px;padding:32px}
.login h1{text-transform:none;font-size:27px;letter-spacing:-.6px;margin:26px 0 12px}
.login .brand b{font-size:27px}.login .brand img{width:62px;height:62px}
.note{background:var(--cream);border-radius:12px;padding:14px 16px;font-size:13.5px;color:var(--muted)}
.foot{display:flex;justify-content:space-between;margin-top:22px;font-size:13.5px}
/* eMesyuarat wordmark: red "e", never upper-cased (person 2026-12-19) */
.em{text-transform:none;letter-spacing:-.2px;white-space:nowrap}.em i{font-style:normal;color:var(--red)}
.kicker .em{color:var(--ink);font-size:14px;letter-spacing:0}
.meta{display:flex;flex-wrap:wrap;gap:8px 24px;color:var(--red);font-weight:600;margin:0 0 18px}
.meta span{display:inline-flex;align-items:center;gap:8px}
.actions-row{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:24px}
.btn svg{flex:none}
ul.docs{list-style:none;margin:0;padding:0}
.or{display:flex;align-items:center;gap:12px;color:var(--muted);font-size:13px}.or:before,.or:after{content:"";flex:1;border-top:1px solid var(--line)}
.filecard{display:flex;gap:14px;align-items:center;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:#fff;margin-bottom:14px}
.filecard .ic{width:42px;height:42px;border-radius:12px;background:var(--chip);display:flex;align-items:center;justify-content:center;flex:none}.filecard b{display:block;word-break:break-word}.filecard small{color:var(--muted)}
table.review input:not([type=checkbox]){width:100%;min-width:90px;padding:8px 10px;font-size:14px}
table.review td{vertical-align:middle}table.review input[type=checkbox]{width:20px;height:20px}
ul.docs li{display:flex;align-items:center;gap:14px;padding:14px 20px;border-bottom:1px solid var(--line)}
ul.docs li:last-child{border-bottom:0}
ul.docs .n{font-size:13px;color:var(--muted);width:20px}
ul.docs .ic{width:42px;height:42px;border-radius:12px;background:var(--chip);display:flex;align-items:center;justify-content:center;flex:none}
ul.docs a.t{flex:1;text-decoration:none;color:var(--ink);min-width:0}
ul.docs a.t b{display:block;font-weight:600}ul.docs a.t small{color:var(--muted);font-size:13px}
ul.docs .go{color:var(--red);font-size:20px}
.mlist a{display:grid;grid-template-columns:86px 1fr auto;gap:16px;align-items:center;padding:16px 20px;border-bottom:1px solid var(--line);text-decoration:none;color:var(--ink)}
.mlist a:last-child{border-bottom:0}.mlist a:hover{background:#fffaf4}
.mlist .dt{background:var(--chip);border-radius:12px;text-align:center;padding:8px 4px;line-height:1.1}
.mlist .dt b{display:block;font-size:24px;font-weight:800;color:var(--red-d)}.mlist .dt small{font-size:12px;color:var(--muted)}
.mlist .k{font-size:11px;font-weight:800;letter-spacing:2px;color:var(--red);text-transform:uppercase}
.mlist .tt{font-weight:600}.mlist .sm{font-size:13px;color:var(--muted)}
.prog{height:6px;border-radius:9px;background:#efe7e1;margin:14px 0 18px;overflow:hidden}.prog i{display:block;height:100%;background:var(--red)}
ul.steps .dot.done{border-color:#2f8a3a;background:#2f8a3a;box-shadow:inset 0 0 0 4px #fff}
ul.steps .off{color:#a69a94}
.stack{display:grid;gap:14px}
textarea{font:inherit;font-size:15px;border:1.5px solid var(--line);border-radius:12px;padding:10px 12px;background:#fff;color:var(--ink);width:100%;min-height:90px}
.grid-f{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.quorum{display:flex;gap:18px;align-items:center;flex-wrap:wrap}
.big{font-size:34px;font-weight:800;line-height:1}
.ok-t{color:#24561c}.bad-t{color:#8c1218}
.tag{display:inline-block;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;background:#eef8ea;color:#24561c;white-space:nowrap}
.tag.no{background:#f4efec;color:var(--muted)}.tag.w{background:#fff3d6;color:#7a4b00}.tag.r{background:#fde4e2;color:#8c1218}
.mitem{border:1px solid var(--line);border-radius:14px;padding:16px;background:#fff}
.mitem h3{margin:0 0 10px;font-size:16px}
.minit-view table{border:1px solid var(--line)}.minit-view td,.minit-view th{border:1px solid var(--line);vertical-align:top}
.qrbox{display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center}
.qrbox img{width:min(70vh,92vw);height:auto;background:#fff;border-radius:16px;padding:14px;border:1px solid var(--line)}
@media(max-width:860px){.grid-f{grid-template-columns:1fr}.mlist a{grid-template-columns:64px 1fr}.mlist a>.tag{display:none}}
@media print{header,footer,.noprint{display:none!important}body{background:#fff}main{padding:0}.card{border:0;box-shadow:none}}
footer{text-align:center;font-size:12.5px;color:var(--muted);padding:10px 20px 30px}
.pw{margin:6px 0 0;font-size:12px;color:var(--muted)}.pw a{color:inherit;display:inline;min-height:0;padding:0;font-weight:inherit}.login .pw{margin-top:18px;text-align:center}
@media(max-width:860px){.grid2{grid-template-columns:1fr}header .in{flex-wrap:wrap;gap:8px 12px}.brand{margin-right:auto}.brand small{display:none}nav.main{order:3;width:100%;margin:0 -6px;overflow-x:auto}.row{grid-template-columns:1fr}.me span{display:none}.login .brand small{display:block}.login{padding:26px 22px}}
`;

// Every "eMesyuarat" in page text gets the wordmark style (not in <title>).
const brandify = (html) => html.replace(/eMesyuarat/g, '<span class="em"><i>e</i>Mesyuarat</span>');

const NAV = [['/', 'Mesyuarat'], ['/minit', 'Minit'], ['/tindakan', 'Tindakan'], ['/arkib', 'Arkib']];

function header(user, current) {
  const nav = NAV.map(([href, label]) => `<a href="${href}"${current === href ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const admin = can(user, 'roles.manage')
    ? `<a href="/admin/pengguna"${current === '/admin/pengguna' ? ' aria-current="page"' : ''}>Pengguna</a>` : '';
  const sub = user.jawatan || ROLES[effectiveRole(user)];
  return `<header><div class="in">
<a class="brand" href="/"><img src="/logo-mbs.png" alt=""><span><b><i>e</i>Mesyuarat</b><small>Majlis Belia Negeri Selangor</small></span></a>
<nav class="main" aria-label="Menu utama">${nav}${admin}</nav>
<div class="me"><div class="av" aria-hidden="true">${esc(initials(user.name))}</div><span><b>${esc(user.name || user.email)}</b><small>${esc(sub)}</small></span>
<form method="post" action="/log-keluar"><button class="linkbtn">Log keluar</button></form></div>
</div><div class="stripe"></div></header>`;
}

function page({ title, user, current, body, flash }) {
  const f = flash ? `<div class="flash ${flash[0]}" role="status">${esc(flash[1])}</div>` : '';
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · eMesyuarat MBS</title><link rel="icon" href="/favicon.png"><style>${CSS}</style></head>
<body><a class="skip" href="#isi">Langkau ke kandungan</a>${user ? header(user, current) : ''}
${brandify(`<main id="isi">${f}${body}</main>
<footer>eMesyuarat · Majlis Belia Negeri Selangor · Log masuk melalui Portal Ahli MBS<p class="pw">Powered By <a href="https://www.instagram.com/adzhadigitalworks/" target="_blank" rel="noopener">@adzhadigitalworks</a></p></footer>`)}</body></html>`;
}

function loginPage({ ahliUrl, flash, next }) {
  const ahliHost = new URL(ahliUrl).host;
  const f = flash ? `<div class="flash ${flash[0]}" role="status" style="margin-top:16px">${esc(flash[1])}</div>` : '';
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Log masuk · eMesyuarat MBS</title><link rel="icon" href="/favicon.png"><style>${CSS}</style></head>
<body><main class="login-wrap" id="isi"><div class="card login">
<div class="brand"><img src="/logo-mbs.png" alt="Logo Majlis Belia Negeri Selangor"><span><b><i>e</i>Mesyuarat</b><small>Majlis Belia Negeri Selangor</small></span></div>
<h1>Log masuk ke ${brandify('eMesyuarat')}</h1>
<p style="margin:0 0 22px">Gunakan akaun Portal Ahli MBS untuk mengakses mesyuarat yang anda dijemput hadir.</p>
<a class="btn block" href="/log-masuk${next ? `?next=${encodeURIComponent(next)}` : ''}" style="min-height:52px;font-size:16px">Log masuk di Portal Ahli MBS</a>
<p class="small muted" style="text-align:center;margin:12px 0 0">${esc(ahliHost)}</p>${f}
<div class="foot"><a href="${esc(ahliUrl)}/lupa-kata-laluan">Lupa kata laluan?</a><a href="${esc(ahliUrl)}/daftar-akaun">Daftar ahli</a></div>
<p class="pw">Powered By <a href="https://www.instagram.com/adzhadigitalworks/" target="_blank" rel="noopener">@adzhadigitalworks</a></p></div></main></body></html>`;
}

const DOC_ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#ea272e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';

function homePage(user) {
  const role = effectiveRole(user);
  const canCreate = can(user, 'meeting.create');
  const intro = {
    admin: 'Anda Admin eMesyuarat. Anda boleh menetapkan peranan pengguna dan mengurus semua mesyuarat.',
    urusetia: 'Anda Urus Setia. Anda boleh mencipta mesyuarat, menjemput ahli dan menyediakan minit.',
    pengesah: 'Anda Pengesah. Anda boleh melihat semua mesyuarat dan mengesahkan minit.',
    pemantau: 'Anda Pemantau. Anda boleh melihat semua mesyuarat dan memantau tindakan susulan setiap biro.',
    ahli: 'Mesyuarat yang anda dijemput hadir akan dipaparkan di sini.',
  }[role];
  return `<div class="crumb">MBS <span aria-hidden="true">›</span> Mesyuarat</div>
<p class="kicker">eMesyuarat</p><h1>Mesyuarat saya</h1>
<div class="grid2"><section class="card" aria-labelledby="h-mes"><div class="hd"><h2 id="h-mes">Mesyuarat akan datang</h2>
${canCreate ? '<span class="pill">Fasa 2</span>' : ''}</div>
<div class="empty"><div class="ico">${DOC_ICON}</div><p style="margin:0 0 4px;font-weight:600">Tiada mesyuarat lagi</p>
<p class="muted small" style="margin:0">${canCreate ? 'Cipta mesyuarat, pautan dokumen Google Drive dan QR kehadiran dibuka dalam Fasa 2.' : 'Anda akan melihat mesyuarat di sini apabila Urus Setia menjemput anda.'}</p></div></section>
<aside class="side"><section class="card"><div class="bd"><h2 style="font-size:19px;margin-bottom:10px">Akses anda</h2>
<p style="margin:0 0 10px"><span class="pill ${role === 'admin' ? 'r' : 'y'}">${esc(ROLES[role])}</span></p>
<p class="small muted" style="margin:0">${esc(intro)}</p></div></section>
<section class="card warm"><div class="bd"><h2 style="font-size:19px;margin-bottom:6px">Akaun Portal Ahli</h2>
<p class="small muted" style="margin:0">Anda log masuk sebagai <b>${esc(user.email)}</b>. Nama dan e-mel dikemas kini dari Portal Ahli setiap kali log masuk.</p></div></section></aside></div>`;
}

function comingSoon(title, what) {
  return `<div class="crumb">MBS <span aria-hidden="true">›</span> ${esc(title)}</div>
<p class="kicker">eMesyuarat</p><h1>${esc(title)}</h1>
<section class="card"><div class="empty"><div class="ico">${DOC_ICON}</div><p style="margin:0 0 4px;font-weight:600">Akan dibuka dalam Fasa 2</p>
<p class="muted small" style="margin:0">${esc(what)}</p></div></section>`;
}

function roleSelect(name, value, disabled) {
  const opts = Object.entries(ROLES).filter(([k]) => k !== 'admin')
    .map(([k, v]) => `<option value="${k}"${k === value ? ' selected' : ''}>${v}</option>`).join('');
  return `<select name="${name}" aria-label="Peranan"${disabled ? ' disabled' : ''}>${opts}</select>`;
}

function usersPage(users, me) {
  const rows = users.map((u) => {
    const r = effectiveRole(u);
    const locked = !!u.ahli_admin;
    const roleCell = locked
      ? `<span class="pill r">Admin</span><div class="small muted">Admin Portal Ahli</div>`
      : `<form class="inline" method="post" action="/admin/pengguna/${u.id}">
${roleSelect('role', r)}<input name="jawatan" value="${esc(u.jawatan)}" placeholder="Jawatan (pilihan)" aria-label="Jawatan" maxlength="80">
<button class="btn sm out">Simpan</button></form>`;
    return `<tr><td><b>${esc(u.name || '(belum log masuk)')}</b><div class="small muted">${esc(u.email)}</div></td>
<td>${roleCell}</td><td class="small muted">${u.last_login_at ? esc(fmtTime(u.last_login_at)) : 'Belum log masuk'}</td></tr>`;
  }).join('');
  return `<div class="crumb">MBS <span aria-hidden="true">›</span> Pengguna</div>
<p class="kicker">Admin</p><h1>Pengguna &amp; peranan</h1>
<section class="card" style="margin-bottom:18px"><div class="hd"><h2>Tambah pengguna</h2></div><div class="bd">
<p class="small muted" style="margin:0 0 14px">Tetapkan peranan sebelum ahli log masuk. Gunakan e-mel akaun Portal Ahli mereka. Ahli lain yang log masuk menjadi Ahli Mesyuarat secara automatik.</p>
<form class="row" method="post" action="/admin/pengguna">
<label>E-mel Portal Ahli<input type="email" name="email" required maxlength="190" placeholder="nama@contoh.com"></label>
<label>Peranan${roleSelect('role', 'urusetia')}</label>
<label>Jawatan (pilihan)<input name="jawatan" maxlength="80" placeholder="cth. Setiausaha Agung"></label>
<button class="btn">Tambah</button></form></div></section>
<section class="card"><div class="hd"><h2>Senarai pengguna</h2><span class="small muted">${users.length} orang</span></div>
<div class="tbl"><table><thead><tr><th>Pengguna</th><th>Peranan &amp; jawatan</th><th>Log masuk terakhir</th></tr></thead><tbody>${rows}</tbody></table></div></section>
<section class="card warm" style="margin-top:18px;background:var(--cream)"><div class="bd small">
<b>Siapa boleh buat apa</b>
<ul style="margin:8px 0 0;padding-left:18px" class="muted">
<li><b>Admin</b>: semua Admin Portal Ahli. Tetapkan peranan dan urus semua mesyuarat.</li>
<li><b>Urus Setia</b>: cipta dan sunting mesyuarat, dokumen, kehadiran, draf minit dan tindakan.</li>
<li><b>Pengesah</b>: lihat semua mesyuarat dan sahkan minit (cth. Presiden).</li>
<li><b>Pemantau</b>: lihat semua mesyuarat dan pantau tindakan susulan semua biro (cth. Pengerusi Majlis Eksekutif).</li>
<li><b>Ahli Mesyuarat</b>: lihat mesyuarat yang dijemput, imbas QR kehadiran dan lihat tindakan sendiri.</li></ul></div></section>`;
}

function errorPage(title, msg) {
  return `<section class="card"><div class="empty"><h2 style="margin-bottom:8px">${esc(title)}</h2><p class="muted" style="margin:0 0 16px">${esc(msg)}</p>
<a class="btn sm" href="/">Kembali ke Mesyuarat</a></div></section>`;
}

module.exports = { esc, initials, page, loginPage, homePage, comingSoon, usersPage, errorPage };
