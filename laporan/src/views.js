// Server-rendered HTML, in Malay. Palette for this portal only (person's
// choice 2026-12-11): maroon #581514 background, brick red #862C19 panels,
// burnt orange #CB591C decoration only (never text: 3.25:1 / 2.09:1),
// amber gold #FFA52E headings and highlights, warm white #FFF8EF text.
// Amber on brick red is 4.47:1, so on panels it is used only for large
// headings/numbers (>= 24px or >= 19px bold).
const TZ = 'Asia/Kuala_Lumpur';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];

// '2026-12-19' -> 'Sabtu, 19 Disember 2026'
function fmtDay(ymd) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${HARI[d.getUTCDay()]}, ${+m[3]} ${BULAN[+m[2] - 1]} ${m[1]}`;
}

const fmtTime = (iso) => (iso ? new Date(iso).toLocaleString('ms-MY', {
  timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
}) : '');

const todayMyt = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

const CSS = `
:root{--maroon:#581514;--brick:#862C19;--orange:#CB591C;--amber:#FFA52E;--white:#FFF8EF;--soft:rgba(255,248,239,.78);--line:rgba(255,165,46,.28)}
*{box-sizing:border-box}[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;background:var(--maroon);color:var(--white);font:16px/1.5 Figtree,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--amber)}a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--amber);outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:var(--amber);color:var(--maroon);padding:10px;z-index:20}
header{background:var(--maroon);position:sticky;top:0;z-index:10;border-bottom:4px solid var(--orange)}
header .in{max-width:1240px;margin:auto;padding:10px 20px;display:flex;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--white);margin-right:auto;min-height:44px}
.brand img{width:40px;height:40px}.brand span{display:flex;flex-direction:column;line-height:1.15}
.brand b{font-size:18px;font-weight:900;color:var(--amber)}.brand small{font-size:14px;color:var(--white)}
nav.main{display:flex;gap:4px;align-items:center;flex-wrap:wrap}
nav.main a{color:var(--white);text-decoration:none;font-weight:600;font-size:15px;padding:10px;border-radius:10px;min-height:44px;display:inline-flex;align-items:center}
nav.main a:hover,nav.main a[aria-current]{background:var(--brick)}
nav.main .ext{font-size:14px;color:var(--soft)}
details.sub{position:relative}
details.sub summary{list-style:none;cursor:pointer;color:var(--white);font-weight:600;font-size:15px;padding:10px;border-radius:10px;min-height:44px;display:inline-flex;align-items:center;gap:6px}
details.sub summary::-webkit-details-marker{display:none}
details.sub summary::after{content:"";width:8px;height:8px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg) translateY(-3px)}
details.sub summary:hover,details.sub[open] summary{background:var(--brick)}
details.sub .drop{position:absolute;right:0;top:50px;z-index:20;background:var(--brick);border-radius:14px;padding:8px;display:grid;min-width:250px;box-shadow:0 12px 30px rgba(0,0,0,.4)}
details.sub .drop a{display:block;font-size:15px}details.sub .drop a:hover{background:var(--maroon)}
details.sub .drop small{display:block;font-size:14px;color:var(--soft);font-weight:400}
.menu nav a small{display:block;font-size:14px;color:var(--soft);font-weight:400}
.menu-label{font-size:14px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--soft);padding:12px 14px 4px}
details.menu{display:none}
@media(max-width:1120px){nav.main{display:none}details.menu{display:block;position:relative}
 details.menu summary{list-style:none;cursor:pointer;min-height:44px;min-width:44px;padding:10px 14px;border-radius:10px;background:var(--brick);font-weight:700}
 details.menu summary::-webkit-details-marker{display:none}
 details.menu nav{position:absolute;right:0;top:52px;background:var(--brick);border-radius:14px;padding:8px;display:grid;min-width:240px;box-shadow:0 12px 30px rgba(0,0,0,.4)}
 details.menu nav a{color:var(--white);text-decoration:none;padding:12px 14px;min-height:44px;font-weight:600;border-radius:10px}
 details.menu nav a:hover{background:var(--maroon)}}
@media(max-width:560px){.brand small{display:none}.brand b{font-size:17px}.brand img{width:36px;height:36px}header .in{padding:8px 14px}}
main{max-width:1120px;margin:auto;padding:24px 20px 56px}
h1,h2,h3{color:var(--amber);line-height:1.2}
h1{font-size:30px;font-weight:900;margin:0 0 8px}h2{font-size:24px;font-weight:800;margin:0 0 12px}h3{font-size:19px;font-weight:800;margin:0 0 6px}
p{margin:0 0 12px}.lead{font-size:18px}.muted{color:var(--soft)}.small{font-size:14px}
.eyebrow{font-size:14px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--white);margin:0 0 6px;display:flex;align-items:center;gap:8px}
.eyebrow::before{content:'';width:28px;height:4px;background:var(--orange);border-radius:2px}
.panel{background:var(--brick);border-radius:18px;padding:20px;margin:0 0 16px}
.panel h2,.panel h3{color:var(--white)}.panel .num,.panel h2.amber{color:var(--amber)}
.hero{background:linear-gradient(135deg,var(--brick),var(--maroon));border:1px solid var(--line);border-radius:22px;padding:28px;margin-bottom:20px;position:relative;overflow:hidden}
.hero::after{content:'';position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;border:18px solid var(--orange);opacity:.35}
.hero h1{font-size:34px}.hero .facts{display:grid;gap:6px;margin:14px 0 18px;font-size:18px}
.count{display:inline-flex;align-items:baseline;gap:8px;background:var(--maroon);border:1px solid var(--line);border-radius:14px;padding:10px 16px;margin-bottom:16px}
.count b{font-size:34px;font-weight:900;color:var(--amber)}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.btn,button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:12px 22px;border-radius:14px;border:0;
  background:var(--amber);color:var(--maroon);font:700 16px Figtree,system-ui,sans-serif;text-decoration:none;cursor:pointer}
.btn:hover,button:hover{background:#ffb95c}
.btn.ghost,button.ghost{background:transparent;color:var(--white);border:2px solid var(--white)}
.btn.ghost:hover,button.ghost:hover{background:rgba(255,248,239,.12)}
.btn.sm,button.sm{min-height:44px;padding:8px 14px;font-size:15px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.imbas{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:var(--amber);color:var(--maroon);border-radius:18px;padding:20px 22px;margin:0 0 16px;position:relative;overflow:hidden}
.imbas h2{color:var(--maroon);margin:0 0 4px}.imbas p{margin:0;color:var(--maroon)}.imbas .eyebrow{color:var(--maroon)}.imbas .eyebrow::before{background:var(--maroon)}
.imbas .btn{background:var(--maroon);color:var(--white)}.imbas .btn:hover{background:var(--brick)}
.blogo{width:32px;height:32px;border-radius:50%;object-fit:cover;background:#fff;vertical-align:middle;margin-right:8px;flex:none}
.imbas>*{position:relative;z-index:1}
.imbas::after{content:'';position:absolute;right:-60px;top:-60px;width:180px;height:180px;border-radius:50%;border:28px solid var(--orange);opacity:.55;pointer-events:none}
.doc{display:flex;gap:14px;align-items:flex-start;background:var(--brick);border-radius:16px;padding:16px;text-decoration:none;color:var(--white);min-height:96px;border-left:6px solid var(--orange)}
.doc:hover{outline:2px solid var(--amber)}
.doc .no{font-size:28px;font-weight:900;color:var(--amber);min-width:44px}
.doc h3{color:var(--white);font-size:18px}.doc .meta{font-size:14px;color:var(--soft)}
.doc.locked{border-left-color:var(--soft)}
.tag{display:inline-block;padding:3px 10px;border-radius:99px;font-size:14px;font-weight:700;background:var(--maroon);color:var(--white);border:1px solid var(--line)}
.patcard{display:block;background:var(--brick);border-radius:16px;padding:18px;text-decoration:none;color:var(--white);border-top:6px solid var(--orange)}
.patcard .num{font-size:30px;font-weight:900;color:var(--amber);display:block}
.patcard:hover{outline:2px solid var(--amber)}
.flash{padding:14px 16px;border-radius:14px;margin-bottom:16px;font-weight:600;background:var(--white);color:var(--maroon)}
.flash.err{background:#ffe1d6;color:#581514}
table{width:100%;border-collapse:collapse;font-size:15px}th,td{padding:10px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{font-size:14px;color:var(--soft);font-weight:700}
input,select,textarea{font:16px Figtree,system-ui,sans-serif;padding:12px 14px;border-radius:12px;border:2px solid var(--line);background:var(--maroon);color:var(--white);width:100%}
input:focus,select:focus,textarea:focus{outline:3px solid var(--amber);border-color:transparent}
label{display:grid;gap:6px;font-weight:600;font-size:15px}form.stack{display:grid;gap:14px}
.two{display:grid;gap:14px;grid-template-columns:1fr 1fr}@media(max-width:640px){.two{grid-template-columns:1fr}}
.check{display:flex;gap:10px;align-items:center;font-weight:600;min-height:44px}.check input{width:22px;height:22px}
/* dashboard */
.kpis{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-bottom:16px}
.dashnote{display:inline-block;margin:0 0 12px;padding:8px 14px;border-radius:12px;background:#FFA52E;color:#581514;font-size:15px}
.kpi{background:var(--brick);border-radius:16px;padding:16px}.kpi .num{font-size:36px;font-weight:900;color:var(--amber);line-height:1.1;display:block}
.kpi span{color:var(--white);font-size:15px}
.bars{display:grid;gap:8px}.bar{display:grid;grid-template-columns:minmax(90px,160px) 1fr 48px;gap:10px;align-items:center;font-size:15px}
.bar span{display:flex;align-items:center}.bars.logos .bar{grid-template-columns:minmax(120px,260px) 1fr 48px}
.bar .track{background:var(--maroon);border-radius:8px;height:22px;overflow:hidden}
.bar .fill{height:100%;background:var(--amber);border-radius:8px;min-width:4px}
.bar .fill.alt{background:var(--orange);box-shadow:inset 0 0 0 2px var(--white)}
.bar b{text-align:right}
.months{display:grid;grid-template-columns:repeat(12,1fr);gap:6px;align-items:end;height:200px;padding-top:24px}
.months div{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;font-size:14px}
.months i{display:block;width:100%;max-width:38px;background:var(--amber);border-radius:6px 6px 0 0;min-height:3px}
.months b{font-size:14px}
@media(max-width:560px){.months span{font-size:11px}}
.legend{font-size:14px;color:var(--soft)}
footer{border-top:4px solid var(--orange);background:var(--maroon)}
footer .in{max-width:1120px;margin:auto;padding:22px 20px;display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:15px}
footer a{color:var(--white);min-height:44px;display:inline-flex;align-items:center}
footer .pw{flex-basis:100%;margin:0;font-size:12px;color:var(--white)}footer .pw a{color:inherit;display:inline;min-height:0;padding:0;font-weight:inherit}
footer .tagline{margin-right:auto;color:var(--amber);font-weight:800}
`;

function layout({ title, user, body, flash, active = '', isAdmin = false, extraHead = '', bodyClass = '' }) {
  const ahli = process.env.AHLI_URL || 'https://ahli.beliaselangor.com';
  const links = [
    ['/', 'Laman Utama', 'utama'],
    ['/dokumen', 'Dokumen PAT', 'dokumen'],
    ['/dashboard', 'Dashboard', 'dashboard'],
    ['/arkib', 'Arkib', 'arkib'],
    ['/galeri', 'Galeri', 'galeri'],
    ...(isAdmin ? [['/admin', 'Admin', 'admin']] : []),
  ];
  const navLinks = links.map(([href, label, key]) =>
    `<a href="${href}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const extItems = `<a href="${esc(ahli)}">Portal Ahli<small>ahli.beliaselangor.com</small></a><a href="https://beliaselangor.com">Laman utama MBS<small>beliaselangor.com</small></a>`;
  const ext = `<details class="sub"><summary>Portal Ahli</summary><div class="drop">${extItems}</div></details>`;
  const extMenu = `<div class="menu-label">Portal Ahli</div>${extItems}`;
  const acct = user
    ? `<form method="post" action="/log-keluar" style="display:contents"><button class="ghost sm" title="Log keluar ${esc(user.name)}">Log keluar</button></form>`
    : '<a class="btn sm" href="/log-masuk">Log masuk</a>';
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)} | Portal Laporan PAT MBS</title>
<link rel="icon" href="/favicon.png"><style>${CSS}</style>${extraHead}</head>
<body class="${bodyClass}"><a class="skip" href="#isi">Langkau ke kandungan</a>
<header><div class="in">
<a class="brand" href="/"><img src="/logo-mbs.png" alt=""><span><b>Portal Laporan PAT</b><small>Majlis Belia Negeri Selangor</small></span></a>
<nav class="main" aria-label="Utama">${navLinks}${ext}</nav>${acct}
<details class="menu"><summary aria-label="Menu">Menu</summary><nav aria-label="Menu">${navLinks}${extMenu}</nav></details>
</div></header>
<main id="isi">${flash ? `<div class="flash ${flash.type === 'err' ? 'err' : ''}" role="status">${esc(flash.msg)}</div>` : ''}${body}</main>
<footer><div class="in"><span class="tagline">Belia Selangor Teguh &amp; Mara Bersama</span>
<a href="https://beliaselangor.com">Laman utama MBS</a><a href="${esc(ahli)}">Portal Ahli MBS</a>${user ? `<span class="muted">Log masuk sebagai ${esc(user.name)}</span>` : ''}<p class="pw">Powered By <a href="https://www.instagram.com/adzhadigitalworks/" target="_blank" rel="noopener">@adzhadigitalworks</a></p></div></footer>
<script>document.addEventListener('click',e=>{document.querySelectorAll('details.sub[open]').forEach(d=>{if(!d.contains(e.target))d.removeAttribute('open')})})</script>
</body></html>`;
}

module.exports = { esc, fmtDay, fmtTime, todayMyt, layout, BULAN, HARI };
