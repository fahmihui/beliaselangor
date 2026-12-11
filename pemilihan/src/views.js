// Server-rendered HTML, Malay copy. Look follows the MBS member app
// (mywap.my layout, Figtree, MBS brand palette).
const TZ = 'Asia/Kuala_Lumpur';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtDate = (iso, withTime = true) => (iso ? new Date(iso).toLocaleString('ms-MY', {
  timeZone: TZ, weekday: 'short', day: 'numeric', month: 'long', year: 'numeric',
  ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
}) : 'Akan dimaklumkan');

// <input type=datetime-local> values are Malaysia time (UTC+8, no DST).
const toLocalInput = (iso) => (iso ? new Date(new Date(iso).getTime() + 8 * 3600e3).toISOString().slice(0, 16) : '');
const fromLocalInput = (v) => {
  if (!v) return '';
  const d = new Date(`${v}${v.length === 16 ? ':00' : ''}+08:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const CSS = `
/* MBS brand palette: #ea272e red, #e93721 red-orange, #ef990d orange, #fbec05 yellow, #ffffff.
   --deep is a darker red derived for hover and dark buttons. */
:root{--red:#ea272e;--redorange:#e93721;--orange:#ef990d;--yellow:#fbec05;--deep:#b3161c;--ink:#1a1414;--muted:#6b5f5a;--bg:#fffdf8;--card:#fff;--line:#f4dcd2;--soft:#fff7e6;--field:#fbf6f2;--ok:#2b7a2b}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100vh;background-attachment:fixed;font:16px/1.55 Figtree,ui-sans-serif,system-ui,sans-serif;color:var(--ink);background:var(--bg);
  background-image:radial-gradient(circle at 10% 0%,#fff3c4 0,transparent 38%),radial-gradient(circle at 100% 25%,#ffe6d6 0,transparent 35%)}
a{color:var(--red)}
header{background:rgba(255,255,255,.92);backdrop-filter:blur(8px);position:sticky;top:0;z-index:5}
header::after{content:'';display:block;height:5px;background:linear-gradient(90deg,var(--red) 0 25%,var(--redorange) 25% 50%,var(--orange) 50% 75%,var(--yellow) 75%)}
header .in{max-width:1080px;margin:auto;padding:12px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header a{color:var(--ink);text-decoration:none;font-weight:600;font-size:15px}header a.on{color:var(--red)}
header .brand{margin-right:auto;display:flex;align-items:center;gap:10px;line-height:1.1}header .brand span{display:flex;flex-direction:column}
header .brand b{font-weight:900;font-size:18px;letter-spacing:-.3px;color:var(--deep)}
header .brand small{font-size:10px;font-weight:700;letter-spacing:2.2px;color:var(--red);text-transform:uppercase}
main{max-width:1080px;margin:auto;padding:24px 20px 48px}
footer{max-width:1080px;margin:auto;padding:0 20px 40px;color:var(--muted);font-size:14px}
h1{font-weight:900;font-size:30px;letter-spacing:-.75px;margin:0 0 6px;text-transform:uppercase}
h2{font-weight:900;font-size:22px;letter-spacing:-.4px;margin:0 0 10px}h3{font-weight:800;margin:0 0 6px}
.eyebrow{font-size:10px;font-weight:700;letter-spacing:2.2px;text-transform:uppercase;color:var(--red);margin:0 0 6px}
.lead{color:var(--red);font-weight:700;margin:0 0 18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:0 0 14px;box-shadow:0 10px 30px -18px rgba(120,30,10,.25)}
.card.soft{background:var(--soft)}
.hero{background:linear-gradient(120deg,var(--deep),var(--red) 55%,var(--redorange));color:#fff;border:0}
.hero h1{font-size:34px}.hero .eyebrow{color:var(--yellow)}.hero a.btn{background:var(--yellow);color:var(--ink)}.hero a.btn:hover{background:#fff}.hero a.btn.secondary{background:transparent;color:#fff;border:1px solid #fff}.hero a.btn.secondary:hover{background:rgba(255,255,255,.15)}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}
.split{display:grid;gap:20px;grid-template-columns:1fr 1fr;align-items:start}@media(max-width:760px){.split{grid-template-columns:1fr}}
.muted{color:var(--muted)}.small{font-size:13px}
.pill{display:inline-block;padding:3px 10px;border-radius:99px;background:#eef1f4;font-size:12px;font-weight:700}
.pill.ok{background:#dff3d8;color:var(--ok)}.pill.now{background:var(--yellow);color:var(--ink)}.pill.warn{background:#fde8e4;color:#8a1c06}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--red);color:#fff;border:0;border-radius:24px;
  padding:12px 22px;font:600 15px Figtree,system-ui,sans-serif;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{background:var(--deep)}
button.secondary,.btn.secondary{background:transparent;color:var(--redorange);border:1px solid var(--redorange)}
button.secondary:hover,.btn.secondary:hover{background:#fff0ea}
button.small,.btn.small{padding:7px 14px;font-size:13px}
button.block{width:100%;font-size:17px;padding:14px}
form.stack{display:grid;gap:12px;min-width:0}
form.stack input:not([type=checkbox]):not([type=radio]),form.stack select,form.stack textarea{width:100%;max-width:100%;min-width:0}
label{display:grid;gap:6px;font-weight:600;font-size:14px}
input,textarea,select{font:16px Figtree,system-ui,sans-serif;padding:12px 16px;border:1px solid rgba(226,232,240,.9);background:var(--field);border-radius:24px;color:#0f172a}
input[type=file]{border-radius:16px;padding:10px;font-size:14px}
textarea{border-radius:16px}input:focus,textarea:focus,select:focus{outline:2px solid var(--orange);border-color:transparent}
.flash{padding:12px 16px;border-radius:16px;margin-bottom:14px;font-weight:600}.flash.err{background:#fde8e4;color:#8a1c06}.flash.ok{background:#fff6b8;color:var(--ink)}
table{width:100%;border-collapse:collapse;font-size:15px}td,th{padding:10px 8px;border-bottom:1px solid #f3e6df;text-align:left;vertical-align:top}
th{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:var(--muted)}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
fieldset{border:1px solid var(--line);border-radius:16px;padding:14px 16px 16px;margin:0;display:grid;gap:12px;min-width:0}
legend{font-weight:800;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:var(--red);padding:0 6px}
.hint{font-weight:400;font-size:13px;color:var(--muted)}
.two{display:grid;gap:12px;grid-template-columns:1fr 1fr;align-items:start}@media(max-width:560px){.two{grid-template-columns:1fr}}
.consent{display:flex;gap:10px;align-items:flex-start;font-weight:400}.consent input{margin-top:4px;width:18px;height:18px;flex:none}
.stage{position:relative;text-decoration:none;color:var(--ink);display:block}
.stage .no{font-size:40px;font-weight:900;color:var(--red);line-height:1}
.stage.active{border:2px solid var(--orange);background:#fffbe0}
ol.timeline{list-style:none;padding:0;margin:0;display:grid;gap:8px}
ol.timeline li{display:grid;grid-template-columns:minmax(150px,240px) 1fr;gap:12px;padding:8px 0;border-bottom:1px dashed var(--line)}
ol.timeline b{color:var(--deep)}
ul.rules{margin:0;padding-left:20px}ul.rules li{margin:6px 0}
.cand{text-align:center}.cand img,.cand .ph{width:120px;height:150px;object-fit:cover;border-radius:12px;background:#f6ece6;display:block;margin:0 auto 8px}
.cand .num{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--red);color:#fff;font-weight:900}
.manifesto .body{white-space:pre-wrap;overflow-wrap:anywhere}
.checks li{list-style:none}.checks{padding:0;margin:0}.checks .y::before{content:'✓ ';color:var(--ok);font-weight:900}.checks .n::before{content:'✗ ';color:#b00;font-weight:900}
details summary{cursor:pointer;font-weight:700}
`;

const NAV = [['/', 'Utama'], ['/taklimat', 'Taklimat'], ['/hantar', 'Hantar Borang'], ['/calon', 'Calon'], ['/kempen', 'Kempen'], ['/ruang-calon', 'Ruang Calon']];

function layout({ title, path = '', admin, candidate, flash, body, settings, locked = false }) {
  const nav = locked && !admin ? '' : NAV.map(([h, l]) => `<a href="${h}"${(h === '/' ? path === '/' : path.startsWith(h)) ? ' class="on"' : ''}>${l}</a>`).join('');
  const who = admin
    ? `<a href="/admin"${path.startsWith('/admin') ? ' class="on"' : ''}>Panel JK</a><form method="post" action="/log-keluar" style="display:inline"><button class="secondary small">Log keluar</button></form>`
    : candidate ? '<form method="post" action="/log-keluar" style="display:inline"><button class="secondary small">Log keluar</button></form>' : '';
  const s = settings || {};
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">${locked ? '<meta name="robots" content="noindex, nofollow">' : ''}
<link rel="icon" href="/favicon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700;800;900&display=swap" rel="stylesheet">
<title>${esc(title)} · Pemilihan MBS</title><style>${CSS}</style></head><body>
<header><div class="in"><a class="brand" href="/"><img src="/logo-mbs.png" alt="" width="44" height="44"><span><small>Pemilihan ${esc(s.session_label || '')}</small><b>Majlis Belia Negeri Selangor</b></span></a>${nav}${who}</div></header>
<main>${flash ? `<div class="flash ${flash.type}" role="${flash.type === 'err' ? 'alert' : 'status'}">${esc(flash.msg)}</div>` : ''}${body}</main>
<footer>Pertanyaan: <b>${esc(s.contact_name || '')}</b> · <a href="tel:${esc(String(s.contact_phone || '').replace(/\s/g, ''))}">${esc(s.contact_phone || '')}</a> · <i>Belia Selangor Teguh &amp; Mara Bersama</i></footer>
</body></html>`;
}

module.exports = { esc, fmtDate, toLocalInput, fromLocalInput, layout, TZ };
