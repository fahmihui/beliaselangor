// Server-rendered HTML. Malay UI to match beliaselangor.com.
const TZ = 'Asia/Kuala_Lumpur';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Plain text -> safe HTML with http(s):// and www. addresses as clickable links.
// Each piece is escaped on its own, so typed HTML is shown as text, never run.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const linkify = (s) => {
  const text = String(s ?? '');
  let out = '', last = 0;
  for (const m of text.matchAll(URL_RE)) {
    let url = m[0];
    // Leave sentence punctuation and an unmatched closing bracket outside the link.
    while (/[.,;:!?)\]]$/.test(url)) {
      const ch = url.slice(-1);
      if (ch === ')' && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length) break;
      if (ch === ']' && (url.match(/\[/g) || []).length >= (url.match(/\]/g) || []).length) break;
      url = url.slice(0, -1);
    }
    if (!url.includes('.')) continue;
    const href = /^www\./i.test(url) ? `https://${url}` : url;
    out += esc(text.slice(last, m.index))
      + `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`;
    last = m.index + url.length;
  }
  return out + esc(text.slice(last));
};

const fmtDate = (iso) => new Date(iso).toLocaleString('ms-MY', {
  timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

const CSS = `
/* MBS brand palette: #ea272e red, #e93721 red-orange, #ef990d orange, #fbec05 yellow, #ffffff.
   --deep is a darker shade of the brand red for hover and dark buttons (derived, not from the brand list). */
:root{--red:#ea272e;--redorange:#e93721;--orange:#ef990d;--yellow:#fbec05;--deep:#b3161c;--ink:#1a1414;--muted:#6b5f5a;--bg:#fffdf8;--card:#fff;--line:#f4dcd2;--soft:#fff7e6;--field:#fbf6f2}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100vh;background-attachment:fixed;font:16px/1.55 Figtree,ui-sans-serif,system-ui,sans-serif;color:var(--ink);background:var(--bg);
  background-image:radial-gradient(circle at 10% 0%,#fff3c4 0,transparent 38%),radial-gradient(circle at 100% 25%,#ffe6d6 0,transparent 35%)}
a{color:var(--red)}
header{background:rgba(255,255,255,.92);backdrop-filter:blur(8px);position:sticky;top:0;z-index:5}
header::after{content:'';display:block;height:5px;background:linear-gradient(90deg,var(--red) 0 25%,var(--redorange) 25% 50%,var(--orange) 50% 75%,var(--yellow) 75%)}
header .in{max-width:1040px;margin:auto;padding:12px 20px;display:flex;gap:18px;align-items:center;flex-wrap:wrap}
header a{color:var(--ink);text-decoration:none;font-weight:600}
header .brand{margin-right:auto;display:flex;align-items:center;gap:10px;line-height:1.1}header .brand span{display:flex;flex-direction:column}
header .brand b{font-weight:900;font-size:18px;letter-spacing:-.3px;color:var(--deep)}
header .brand small{font-size:10px;font-weight:700;letter-spacing:2.2px;color:var(--red);text-transform:uppercase}
main{max-width:1040px;margin:auto;padding:24px 20px 48px}
h1{font-weight:900;font-size:30px;letter-spacing:-.75px;margin:0 0 6px;text-transform:uppercase}
h2{font-weight:900;font-size:22px;letter-spacing:-.4px;margin:0 0 10px}
h3{font-weight:800}
.eyebrow{font-size:10px;font-weight:700;letter-spacing:2.2px;text-transform:uppercase;color:var(--red);margin:0 0 6px}
.lead{color:var(--red);font-weight:700;margin:0 0 18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px;margin:0 0 14px;box-shadow:0 10px 30px -18px rgba(120,30,10,.25)}
.card.soft{background:var(--soft)}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
.split{display:grid;gap:20px;grid-template-columns:1fr 1fr;align-items:start}
@media(max-width:760px){.split{grid-template-columns:1fr}.split .intro{display:none}}
.muted{color:var(--muted)}.small{font-size:13px}
.pill{display:inline-block;padding:3px 10px;border-radius:99px;background:#eef1f4;font-size:12px;font-weight:700}
.pill.ok{background:var(--yellow);color:var(--ink)}.pill.pts{background:#fde7c4;color:#8a4b00}
.pill.kat{background:#ffe1e2;color:#9b0f15}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--red);color:#fff;border:0;border-radius:24px;
  padding:12px 22px;font:600 15px Figtree,system-ui,sans-serif;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{background:var(--deep)}
.btn.dark,button.dark{background:var(--deep);border-radius:16px}
button.secondary,.btn.secondary{background:transparent;color:var(--redorange);border:1px solid var(--redorange);border-radius:16px}
button.secondary:hover,.btn.secondary:hover{background:#fff0ea}
button.block,.btn.block{width:100%;font-size:17px;padding:14px}
form.stack{display:grid;gap:12px;min-width:0}form.stack input:not([type=checkbox]):not([type=radio]),form.stack select,form.stack textarea{width:100%;max-width:100%;min-width:0}label{display:grid;gap:6px;font-weight:600;font-size:14px}
input,textarea,select{font:16px Figtree,system-ui,sans-serif;padding:14px 18px;border:1px solid rgba(226,232,240,.9);background:var(--field);border-radius:24px;color:#0f172a}
textarea{border-radius:16px}input:focus,textarea:focus,select:focus{outline:2px solid var(--orange);border-color:transparent}
.flash{padding:12px 16px;border-radius:16px;margin-bottom:14px;font-weight:600}.flash.err{background:#fde8e4;color:#8a1c06}.flash.ok{background:#fff6b8;color:var(--ink)}
table{width:100%;border-collapse:collapse;font-size:15px}td,th{padding:10px 8px;border-bottom:1px solid #f3e6df;text-align:left}th{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:var(--muted)}
.big{font-size:44px;font-weight:900;letter-spacing:-1px;color:var(--deep)}
.pcard h3{margin:4px 0 6px;font-size:18px}.pcard h3 a{color:var(--ink);text-decoration:none}
.pcard .poster{display:block;width:calc(100% + 0px);aspect-ratio:4/5;object-fit:cover;border-radius:12px;margin:0 0 10px;background:var(--soft)}
.pcard .date{color:var(--redorange);font-weight:700;font-size:13px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.mstats{margin:0 0 18px}.mstats h3{margin:0 0 12px;font-size:15px}
.kpis{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));margin-bottom:14px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px;border-top:4px solid var(--red)}
.kpi:nth-child(2){border-top-color:var(--redorange)}.kpi:nth-child(3){border-top-color:var(--orange)}.kpi:nth-child(4){border-top-color:var(--yellow)}
.kpi span{display:block;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:var(--muted)}.kpi b{display:block;font-size:34px;line-height:1.15;margin:4px 0}.kpi small{color:var(--muted);font-size:13px}
.mgrid{display:grid;gap:14px;grid-template-columns:1fr 1fr}@media(max-width:760px){.mgrid{grid-template-columns:1fr}}.mgrid .card{margin:0}
.bar{display:grid;grid-template-columns:minmax(90px,38%) 1fr 34px;gap:8px;align-items:center;font-size:13px;margin:5px 0}
.bar.wide{grid-template-columns:minmax(70px,42%) 1fr 92px}.mgrid .full{grid-column:1/-1}.barcols{columns:2;column-gap:36px}.barcols .bar{break-inside:avoid;margin:0;padding:5px 0}@media(max-width:760px){.barcols{columns:1}}
.bar.wide span{white-space:normal}.bar.wide small{font-weight:400;color:var(--muted)}
.bar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bar i{height:10px;background:#f6ece6;border-radius:99px;overflow:hidden}.bar b{display:block;height:100%;background:var(--red);border-radius:99px}.bar em{font-style:normal;text-align:right;font-weight:700}
.cols{display:flex;gap:8px;align-items:flex-end;height:170px}.cols div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;font-size:12px}
.cols i{width:70%;max-width:44px;background:var(--orange);border-radius:8px 8px 0 0;min-height:2px}.cols div:last-child i{background:var(--red)}.cols em{font-style:normal;font-weight:700;margin-bottom:4px}.cols span{color:var(--muted);margin-top:6px;white-space:nowrap}
fieldset{border:1px solid var(--line);border-radius:16px;padding:14px 16px 16px;margin:0;display:grid;gap:12px;min-width:0}
legend{font-weight:800;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:var(--red);padding:0 6px}
.hint{font-weight:400;font-size:13px;color:var(--muted)}
.two{display:grid;gap:12px;grid-template-columns:1fr 1fr}@media(max-width:560px){.two{grid-template-columns:1fr}}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;cursor:pointer;font-weight:600;font-size:14px}
.chip input{position:absolute;opacity:0;pointer-events:none}
.chip span{padding:8px 14px;border-radius:99px;border:1px solid var(--line);background:var(--field)}
.chip input:checked+span{background:var(--yellow);border-color:var(--orange);color:var(--ink)}
.chip input:checked+span::before{content:'✓ '}
.chip input:focus-visible+span{outline:2px solid var(--orange)}
.consent{display:flex;gap:10px;align-items:flex-start;font-weight:400}.consent input{margin-top:4px;width:18px;height:18px}
.filters{display:flex;flex-wrap:wrap;gap:10px}.filters input,.filters select{padding:10px 14px;flex:1 1 160px;min-width:0;max-width:100%}
/* forum */
.post .body{white-space:pre-wrap;overflow-wrap:anywhere;margin-top:10px}
.hiddenpost{border-style:dashed;background:#fffaf5}
.pill.warn{background:#fde8e4;color:#8a1c06}
details.report{margin-top:8px}details.report summary{cursor:pointer;color:var(--muted);font-size:13px}
details.report form{margin-top:8px}details.report select{padding:8px 12px}
ol.path{margin:0 0 8px;padding-left:0;list-style:none;display:grid;gap:6px}
ol.path li{display:flex;gap:10px;align-items:baseline}ol.path b{min-width:52px;color:var(--deep);font-weight:900}
ol.track li.done b{color:#2b7a2b}ol.track li:not(.done){opacity:.75}
ol.stages{display:flex;gap:0;list-style:none;padding:0;margin:8px 0 16px;flex-wrap:wrap}
ol.stages li{flex:1 1 120px;padding:10px 12px;text-align:center;font-weight:700;font-size:13px;background:#f6ece6;color:var(--muted);border-right:2px solid #fff}
ol.stages li:first-child{border-radius:16px 0 0 16px}ol.stages li:last-child{border-radius:0 16px 16px 0;border:0}
ol.stages li.done{background:var(--yellow);color:var(--ink)}
ul.team{padding-left:18px;margin:0 0 12px}ul.team li{margin:4px 0}
table.kv th{font-size:12px;width:38%}
/* header avatar: name shows on hover or keyboard focus */
.avatar{position:relative;display:inline-grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--red);color:#fff!important;
  font-weight:800;font-size:14px;letter-spacing:.5px;text-decoration:none;box-shadow:0 0 0 3px var(--yellow)}
.avatar:hover,.avatar:focus-visible{background:var(--deep);outline:none}
.avatar::after{content:attr(data-name);position:absolute;top:calc(100% + 10px);right:0;white-space:nowrap;background:var(--ink);color:#fff;
  font-size:13px;font-weight:600;letter-spacing:0;padding:6px 10px;border-radius:10px;opacity:0;pointer-events:none;transform:translateY(-4px);transition:.15s}
.avatar:hover::after,.avatar:focus-visible::after{opacity:1;transform:none}
table.kv th{padding:7px 6px}
footer{border-top:1px solid var(--line);padding:18px 20px 28px;text-align:center;font-size:13px;color:var(--muted)}
footer .pw{margin:8px 0 0;font-size:12px}footer .pw a{color:inherit;display:inline;min-height:0;padding:0;font-weight:inherit}
footer nav{display:flex;gap:6px 18px;justify-content:center;flex-wrap:wrap;margin-bottom:6px}
.avatar.pic{background:none;overflow:hidden;padding:0}.avatar.pic svg{display:block;width:40px;height:40px}
.avatar.pic:hover,.avatar.pic:focus-visible{background:none;box-shadow:0 0 0 3px var(--red)}
.lbl{display:block;font-weight:600;font-size:14px;margin-bottom:6px}
.avpick{display:flex;flex-wrap:wrap;gap:10px}
.avopt{position:relative;cursor:pointer;display:block}
.avopt input{position:absolute;opacity:0;width:1px;height:1px}
.avopt svg,.avopt .avnone{display:block;width:64px;height:64px;border-radius:50%;box-shadow:0 0 0 2px #eadfd6;transition:box-shadow .15s}
.avopt .avnone{display:grid;place-items:center;background:var(--red);color:#fff;font-weight:800;font-size:20px}
.avopt input:checked+svg,.avopt input:checked+.avnone{box-shadow:0 0 0 4px var(--red)}
.avopt input:focus-visible+svg,.avopt input:focus-visible+.avnone{outline:3px solid var(--ink);outline-offset:3px}
.posrow{border-top:1px dashed #eadfd6;padding-top:10px;margin-top:10px}
`;

// Avatar initials: first letters of the first two words, skipping
// bin/binti/a/l/a/p style connectors (no photo upload yet).
const { avatarSvg } = require('./avatars');
const agents = require('./agents');

function initials(name) {
  const skip = new Set(['bin', 'binti', 'bt', 'bte', 'b.', 'a/l', 'a/p', 'al', 'ap', 'anak', 'ak', 'd/o', 's/o']);
  const words = String(name || '').trim().split(/\s+/).filter((w) => !skip.has(w.toLowerCase()));
  return (words.slice(0, 2).map((w) => [...w][0]).join('') || '?').toUpperCase();
}

// head: extra tags for public pages (description, canonical URL, JSON-LD object).
const headTags = ({ description, canonical, jsonLd } = {}) => [
  description && `<meta name="description" content="${esc(description)}">`,
  canonical && `<link rel="canonical" href="${esc(canonical)}">`,
  jsonLd && `<script type="application/ld+json">${agents.inScript(jsonLd)}</script>`,
].filter(Boolean).map((t) => `\n${t}`).join('');

const footer = `<footer><nav aria-label="Maklumat MBS"><a href="${esc(agents.LINKS.about)}">Tentang MBS</a><a href="${esc(agents.LINKS.contact)}">Hubungi kami</a><a href="mailto:${agents.EMAIL}">${agents.EMAIL}</a><a href="tel:${agents.PHONE}">${agents.PHONE_TEXT}</a><a href="/privasi">Notis Privasi</a><a href="${esc(agents.LINKS.privacy)}">Dasar Privasi laman web</a></nav>Majlis Belia Negeri Selangor · PPBM 0024/08<br>${esc(agents.ADDRESS)}<p class="pw">Powered By <a href="https://www.instagram.com/adzhadigitalworks/" target="_blank" rel="noopener">@adzhadigitalworks</a></p></footer>`;

function layout({ title, member, flash, body, head }) {
  const nav = member
    ? `${member.role === 'admin' ? '<a href="/admin">Admin</a>' : member.mediator ? `<a href="/admin">${member.mediator.id === null ? 'Pentadbir Negeri' : 'Mediator'}</a>` : ''}<a class="avatar${member.avatar ? ' pic' : ''}" href="/akaun" aria-label="Akaun saya: ${esc(member.name)}" data-name="${esc(member.name)}">${member.avatar ? avatarSvg(member.avatar, 40) : esc(initials(member.name))}</a>
       <form method="post" action="/log-keluar" style="display:inline"><button class="secondary" style="padding:6px 14px">Log keluar</button></form>`
    : `<a href="/log-masuk">Log masuk</a> <a class="btn dark" style="padding:8px 16px" href="/daftar-akaun">Daftar ahli</a>`;
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700;800;900&display=swap" rel="stylesheet"><title>${esc(title)} · Majlis Belia Negeri Selangor</title>${headTags(head)}
<style>${CSS}</style></head><body>
<header><div class="in"><a class="brand" href="/program"><img src="/logo-mbs.png" alt="" width="44" height="44"><span><small>Platform rasmi</small><b>Majlis Belia Negeri Selangor</b></span></a><a href="/program">Program</a><a href="/forum">Forum</a><a href="/papan-pendahulu">Kedudukan</a>${nav}</div></header>
<main>${flash ? `<div class="flash ${flash.type}">${esc(flash.msg)}</div>` : ''}${body}</main>${footer}</body></html>`;
}

// Kategori Program badge; nothing for Umum.
const AUDIENCE_PILL = { berjawatan: 'Pimpinan Sahaja', jemputan: 'Jemputan Khusus' };
const audiencePill = (a) => (AUDIENCE_PILL[a] ? `<span class="pill kat">${AUDIENCE_PILL[a]}</span> ` : '');

function programCard(p) {
  const full = p.capacity != null && p.registered >= p.capacity;
  return `<div class="card pcard">${p.poster_at ? `<a href="/program/${esc(p.slug)}" tabindex="-1" aria-hidden="true"><img class="poster" src="/program/${p.id}/poster?v=${encodeURIComponent(p.poster_at)}" alt="" loading="lazy"></a>` : ''}<div class="date">${esc(fmtDate(p.starts_at))}</div>
<h3><a href="/program/${esc(p.slug)}">${esc(p.title)}</a></h3><div class="muted small">${esc(p.location)}</div>
<p>${audiencePill(p.audience)}${p.points ? `<span class="pill pts">+${p.points} mata</span> ` : ''}
${p.capacity != null ? `<span class="pill">${p.registered}/${p.capacity} tempat</span>` : ''}
${full ? ' <span class="pill">Penuh</span>' : ''}</p></div>`;
}

module.exports = { esc, linkify, fmtDate, layout, programCard, audiencePill, initials, TZ };
