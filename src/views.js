// Server-rendered HTML. Malay UI to match beliaselangor.com.
const TZ = 'Asia/Kuala_Lumpur';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtDate = (iso) => new Date(iso).toLocaleString('ms-MY', {
  timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

const CSS = `
:root{--brand:#c8102e;--ink:#1d1d1f;--muted:#666;--bg:#f6f6f7;--card:#fff;--ok:#0a7d3b}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--ink);background:var(--bg)}
header{background:var(--brand);color:#fff}header .in{max-width:960px;margin:auto;padding:12px 16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header a{color:#fff;text-decoration:none}header .brand{font-weight:700;margin-right:auto}
main{max-width:960px;margin:auto;padding:16px}
.card{background:var(--card);border-radius:10px;padding:16px;margin:0 0 12px;box-shadow:0 1px 2px #0001}
.grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.muted{color:var(--muted)}.pill{display:inline-block;padding:2px 8px;border-radius:99px;background:#eee;font-size:13px}
.pill.ok{background:#e3f5ea;color:var(--ok)}.pill.pts{background:#fff4d6;color:#8a5a00}
button,.btn{display:inline-block;background:var(--brand);color:#fff;border:0;border-radius:8px;padding:10px 16px;font:inherit;cursor:pointer;text-decoration:none}
button.secondary,.btn.secondary{background:#fff;color:var(--brand);border:1px solid var(--brand)}
form.stack{display:grid;gap:10px;max-width:480px}label{display:grid;gap:4px;font-weight:600}
input,textarea,select{font:inherit;padding:8px;border:1px solid #ccc;border-radius:6px}
.flash{padding:10px 14px;border-radius:8px;margin-bottom:12px}.flash.err{background:#fde8ea;color:#8a0016}.flash.ok{background:#e3f5ea;color:var(--ok)}
table{width:100%;border-collapse:collapse}td,th{padding:6px 8px;border-bottom:1px solid #eee;text-align:left}
.big{font-size:40px;font-weight:700}
`;

function layout({ title, member, flash, body }) {
  const nav = member
    ? `<a href="/akaun">${esc(member.name)}</a>${member.role === 'admin' ? ' <a href="/admin">Admin</a>' : ''}
       <form method="post" action="/log-keluar" style="display:inline"><button class="secondary" style="padding:4px 10px">Log keluar</button></form>`
    : `<a href="/log-masuk">Log masuk</a> <a href="/daftar-akaun">Daftar ahli</a>`;
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Majlis Belia Negeri Selangor</title>
<style>${CSS}</style></head><body>
<header><div class="in"><a class="brand" href="/program">MBS · Program</a>${nav}</div></header>
<main>${flash ? `<div class="flash ${flash.type}">${esc(flash.msg)}</div>` : ''}${body}</main></body></html>`;
}

function programCard(p) {
  const full = p.capacity != null && p.registered >= p.capacity;
  return `<div class="card"><h3 style="margin:0 0 4px"><a href="/program/${esc(p.slug)}">${esc(p.title)}</a></h3>
<div class="muted">${esc(fmtDate(p.starts_at))}</div><div class="muted">${esc(p.location)}</div>
<p>${p.points ? `<span class="pill pts">+${p.points} mata</span> ` : ''}
${p.capacity != null ? `<span class="pill">${p.registered}/${p.capacity} tempat</span>` : ''}
${full ? ' <span class="pill">Penuh</span>' : ''}</p></div>`;
}

module.exports = { esc, fmtDate, layout, programCard, TZ };
