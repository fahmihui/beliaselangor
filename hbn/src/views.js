// Public pages, in BM (/) and English (/en). Text pairs are [BM, EN].
const MONTHS = { ms: ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
const DAYS = { ms: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') || /^\/(?!\/)/.test(u || '') ? u : '');
// Missing English falls back to BM, so a rushed update still shows on both.
const pick = (v, lang) => (Array.isArray(v) ? (lang === 'en' && v[1]) || v[0] || '' : v || '');

const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const addDays = (iso, n) => new Date(utc(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const dayCount = (d) => (d.start ? Math.round((utc(d.end || d.start) - utc(d.start)) / 864e5) + 1 : 0);
const longDate = (iso, lang) => `${utc(iso).getUTCDate()} ${MONTHS[lang][utc(iso).getUTCMonth()]} ${utc(iso).getUTCFullYear()}`;
function dateRange(d, lang) {
  if (!d.start) return '';
  if (!d.end || d.end === d.start) return longDate(d.start, lang);
  const a = utc(d.start), b = utc(d.end), join = dayCount(d) === 2 ? { ms: 'dan', en: 'and' } : { ms: 'hingga', en: 'to' };
  const left = a.getUTCMonth() === b.getUTCMonth() ? a.getUTCDate() : `${a.getUTCDate()} ${MONTHS[lang][a.getUTCMonth()]}`;
  return `${left} ${join[lang]} ${longDate(d.end, lang)}`;
}
function clock(hhmm, lang) {
  const [h, m] = hhmm.split(':').map(Number), t = `${h % 12 || 12}.${String(m).padStart(2, '0')}`;
  if (lang === 'en') return `${t} ${h < 12 ? 'am' : 'pm'}`;
  return `${t} ${h < 12 ? 'pagi' : h < 14 ? 'tengah hari' : h < 19 ? 'petang' : 'malam'}`;
}

const T = {
  home: ['Utama', 'Home'], programme: ['Atur cara', 'Programme'], archive: ['Arkib', 'Archive'], menu: ['Menu utama', 'Main menu'],
  state: ['Hari Belia Negara Peringkat Negeri Selangor', 'National Youth Day, Selangor State Level'],
  source: ['Maklumat edisi lepas diambil daripada hebahan rasmi MBS dan JBSN Selangor.', 'Past edition details come from official MBS and JBSN Selangor announcements.'],
  past: ['Edisi terdahulu', 'Past editions'], all: ['Semua edisi', 'All editions'], full: ['Buka arkib', 'Open the archive'],
  date: ['Tarikh', 'Date'], venue: ['Lokasi', 'Venue'], theme: ['Tema', 'Theme'], hours: ['Waktu', 'Hours'],
  gallery: ['Galeri', 'Gallery'], posters: ['Poster', 'Posters'], maps: ['Pelan lantai', 'Floor plans'], activities: ['Pengisian', 'Activities'], districts: ['Semarak HBN di daerah', 'Semarak HBN in the districts'],
  links: ['Album dan video', 'Albums and videos'], photosBy: ['Gambar:', 'Photos:'], soon: ['Akan diumumkan', 'To be announced'],
  register: ['Daftar sekarang', 'Register now'], see: ['Lihat atur cara', 'See the programme'], skip: ['Terus ke kandungan', 'Skip to content'],
  empty: ['Atur cara akan disiarkan di sini.', 'The programme will be posted here.'],
};

function helpers(lang) {
  const t = (k) => pick(T[k], lang), L = (v) => esc(pick(v, lang)), u = (p) => (lang === 'en' ? (p === '/' ? '/en' : `/en${p}`) : p);
  const img = (p, alt, eager) => `<img src="${esc(p.src)}" alt="${esc(alt)}"${eager ? '' : ' loading="lazy"'}>`;
  return { t, L, u, img };
}

function layout({ lang, path, title, desc, body, year, site, image }) {
  const { t, u } = helpers(lang), full = title ? `${title} | HBN Selangor` : `HBN Selangor ${year}`;
  const nav = [['/', 'home'], ['/atur-cara', 'programme'], ['/arkib', 'archive']];
  const here = (p) => p === path || (p === '/arkib' && /^\/\d{4}$/.test(path));
  const other = helpers(lang === 'en' ? 'ms' : 'en').u(path);
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(full)}</title><meta name="description" content="${esc(desc || t('state'))}">
<link rel="canonical" href="${esc(site + u(path))}"><link rel="alternate" hreflang="ms" href="${esc(site + path)}"><link rel="alternate" hreflang="en" href="${esc(site + helpers('en').u(path))}">
<meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(desc || t('state'))}"><meta property="og:image" content="${esc(site + (image || '/img/hero.jpg'))}"><meta name="theme-color" content="#f7b32b">
<link rel="icon" href="/img/hbn.png"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bowlby+One&family=Figtree:wght@400;600;700;800&display=swap"><link rel="stylesheet" href="/site.css"></head><body>
<a class="skip" href="#main">${t('skip')}</a>
<header><div class="in"><a class="lg" href="${u('/')}"><img src="/img/hbn.png" alt="" width="52" height="46"><span>HBN<br>Selangor</span></a>
<nav aria-label="${t('menu')}">${nav.map(([p, k]) => `<a href="${u(p)}"${here(p) ? ' aria-current="page"' : ''}>${t(k)}</a>`).join('')}</nav>
<div class="lang" role="group" aria-label="Bahasa / Language">${['ms', 'en'].map((l) => (l === lang ? `<span aria-current="true">${l === 'ms' ? 'BM' : 'EN'}</span>` : `<a href="${other}" hreflang="${l}" lang="${l}" aria-label="${l === 'ms' ? 'Bahasa Melayu' : 'English'}">${l === 'ms' ? 'BM' : 'EN'}</a>`)).join('')}</div></div></header>
<main id="main">${body}</main>
<footer><div class="in row"><img src="/img/mbs.png" alt="Majlis Belia Negeri Selangor" width="58" height="58"><div><b>${t('state')}</b><br><span class="sm">${t('source')} <a href="https://beliaselangor.com">beliaselangor.com</a></span></div></div></footer></body></html>`;
}

function card(e, lang) {
  const { u, img, L } = helpers(lang), d = e.data, cover = d.photos[0] || d.posters[0];
  return `<a class="ed" href="${u(`/${e.year}`)}">${cover ? img(cover, `HBN Selangor ${e.year}`) : `<div class="ph big">${e.year}</div>`}<div class="t"><div class="big">${e.year}</div><b>${L(d.venue)}</b><br>${esc(dateRange(d, lang))}</div></a>`;
}

function programmeList(d, lang, current) {
  const { L } = helpers(lang), out = [];
  for (let day = 1; day <= Math.max(dayCount(d), ...(d.programme || []).map((p) => p[0]), 0); day++) {
    const rows = d.programme.filter((p) => p[0] === day);
    if (!rows.length) continue;
    const iso = d.start && addDays(d.start, day - 1);
    out.push(`<h2 class="day">${iso ? `${DAYS[lang][utc(iso).getUTCDay()]}, ${longDate(iso, lang)}` : `${lang === 'en' ? 'Day' : 'Hari'} ${day}`}</h2><ul class="sch">${rows.map((p) => `<li${p === current ? ' class="on"' : ''}><time>${clock(p[1], lang)}</time><h3>${L(p[2])}${p === current ? ` <span class="sm">${lang === 'en' ? 'happening now' : 'sedang berlangsung'}</span>` : ''}</h3><span>${L(p[3])}</span></li>`).join('')}</ul>`);
  }
  return out.join('');
}

// Which programme items are on now and next. now = { date, time } in Malaysia.
function nowNext(d, now) {
  if (!d.start) return { current: null, next: [] };
  const today = d.programme.filter((p) => addDays(d.start, p[0] - 1) === now.date);
  const started = today.filter((p) => p[1] <= now.time);
  return { current: started.at(-1) || null, next: today.filter((p) => p[1] > now.time).slice(0, started.length ? 2 : 3) };
}
function stageOf(d, now) {
  if (!d.start || now.date < d.start) return 'before';
  return now.date <= (d.end || d.start) ? 'live' : 'after';
}

function home({ active, archived, announcements, now, lang }) {
  const { t, L, u } = helpers(lang), d = active.data, stage = stageOf(d, now), en = lang === 'en', last = archived[0];
  const btn = (href, text, o) => `<a class="btn${o ? ' o' : ''}" href="${esc(href)}">${text}</a>`;
  const reg = safeUrl(d.register), where = [dateRange(d, lang), pick(d.venue, lang)].filter(Boolean).join(', ');
  const H = {
    before: [en ? `HBN Selangor returns in ${active.year}` : `HBN Selangor kembali ${active.year}`,
      where || (en ? 'Date and venue will be announced here first.' : 'Tarikh dan lokasi akan diumumkan di sini dahulu.'),
      (reg ? btn(reg, t('register')) : '') + (d.programme.length ? btn(u('/atur-cara'), t('see'), reg) : last ? btn(u(`/${last.year}`), en ? `See the ${last.year} edition` : `Lihat edisi ${last.year}`, reg) : '')],
    live: [en ? 'We’re on right now!' : 'Kita sedang berlangsung!', where, btn(u('/atur-cara'), t('see')) + (reg ? btn(reg, t('register'), true) : '')],
    after: [en ? 'Thank you, Selangor youth!' : 'Terima kasih, Belia Selangor!', en ? 'Photos from this edition will stay in the archive.' : 'Gambar edisi ini akan kekal di arkib.', btn(u(`/${active.year}`), en ? `HBN Selangor ${active.year}` : `HBN Selangor ${active.year}`) + btn(u('/arkib'), t('full'), true)],
  }[stage];
  const { current, next } = nowNext(d, now), items = [...(current ? [current] : []), ...next];
  const days = d.start ? Math.round((utc(d.start) - utc(now.date)) / 864e5) : 0;
  const cell = (a, b, c) => `<div><span class="mut">${a}</span><b>${b}</b>${c}</div>`;
  let strip = '';
  if (stage === 'live' && items.length) strip = items.map((p) => cell(p === current ? (en ? 'Now' : 'Sekarang') : clock(p[1], lang), L(p[2]), L(p[3]))).join('');
  else if (stage === 'before') {
    strip = [d.start && cell(en ? 'Countdown' : 'Kira detik', en ? `${days} day${days === 1 ? '' : 's'} to go` : `${days} hari lagi`, esc(dateRange(d, lang))),
      last && cell(en ? 'Last edition' : 'Edisi lepas', esc(dateRange(last.data, lang)), L(last.data.venue)),
      last && last.data.facts[1] && cell(...last.data.facts[1].map(L), `HBN Selangor ${last.year}`)].filter(Boolean).join('');
  }
  return `${announcements.length ? `<div class="ann"><div class="in">${announcements.map((a) => `<p>${L([a.ms, a.en])}</p>`).join('')}</div></div>` : ''}
<section class="hero"><div class="bolt" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="in"><div class="tx"><h1>${H[0]}</h1><p>${esc(H[1])}</p><div class="row">${H[2]}</div></div></div></section><div class="edge"></div>
${strip ? `<section class="black sec"><div class="in now">${strip}</div></section>` : ''}
${pick(d.intro, lang) ? `<section class="sec"><div class="in"><p class="lead">${L(d.intro)}</p></div></section>` : ''}
<section class="must sec"><div class="in"><div class="row sp"><h2>${t('past')}</h2>${btn(u('/arkib'), t('full'))}</div><div class="cards">${archived.slice(0, 3).map((e) => card(e, lang)).join('')}</div></div></section>`;
}

function programmePage({ active, now, lang }) {
  const { t } = helpers(lang), d = active.data;
  return `<section class="sec"><div class="in"><h1>${t('programme')} ${active.year}</h1>${programmeList(d, lang, nowNext(d, now).current) || `<p class="lead">${t('empty')}</p>`}</div></section>`;
}

function archivePage({ archived, lang }) {
  const en = lang === 'en';
  return `<section class="must sec"><div class="in"><h1>${en ? 'HBN Selangor archive' : 'Arkib HBN Selangor'}</h1><p class="lead">${en ? 'Every edition keeps its own address: dates, venue, activities, photos and videos.' : 'Setiap edisi kekal pada alamatnya sendiri: tarikh, lokasi, pengisian, gambar dan video.'}</p><div class="cards">${archived.map((e) => card(e, lang)).join('')}</div></div></section>
<section class="sec"><div class="in"><h2>${en ? 'Have memories from earlier editions?' : 'Ada kenangan edisi lebih awal?'}</h2><p class="lead">${en ? 'We are collecting photos and programme books from before 2024. Contact MBS if you have any.' : 'Kami sedang mengumpul gambar dan buku program sebelum 2024. Hubungi MBS jika anda menyimpannya.'}</p></div></section>`;
}

function editionPage({ edition, lang }) {
  const { t, L, u, img } = helpers(lang), d = edition.data, y = edition.year, en = lang === 'en';
  const facts = [[T.date, dateRange(d, lang)], [T.venue, d.venue], [T.theme, d.theme], ...d.facts].filter((f) => pick(f[1], lang));
  const shots = (list, cls, word) => `<div class="gal ${cls}">${list.map((p, i) => `<a href="${esc(p.src)}">${img(p, `HBN Selangor ${y}, ${word} ${i + 1}`)}</a>`).join('')}</div>`;
  const credits = [...new Set(d.photos.map((p) => p.credit).filter(Boolean))];
  const sec = (title, html, id = '') => (html ? `<section class="sec"${id && ` id="${id}"`}><div class="in"><h2>${title}</h2>${html}</div></section>` : '');
  return `<section class="must sec"><div class="in"><a href="${u('/arkib')}"><b>${t('all')}</b></a><h1>HBN Selangor ${y}</h1><p class="lead">${L(d.intro)}</p><dl class="fact">${facts.map((f) => `<div><dt>${L(f[0])}</dt><dd>${L(f[1])}</dd></div>`).join('')}</dl></div></section>
${sec(t('gallery'), (d.photos.length ? shots(d.photos, '', en ? 'photo' : 'gambar') : '') + (credits.length ? `<p class="mut note">${t('photosBy')} ${credits.map(esc).join(', ')}</p>` : '') + (d.galleryNote ? `<p class="mut note">${L(d.galleryNote)}</p>` : ''), 'galeri')}
${sec(t('links'), d.links.length ? `<ul class="lk">${d.links.filter((l) => safeUrl(l[1])).map((l) => `<li><a class="btn o" href="${esc(l[1])}">${L(l[0])}</a></li>`).join('')}</ul>` : '')}
${sec(t('activities'), d.groups.length ? `<div class="grp">${d.groups.map((g) => `<div><h3>${L(g.title)}</h3><ul>${g.items.map((x) => `<li>${L(x)}</li>`).join('')}</ul></div>`).join('')}</div>` : '', 'pengisian')}
${sec(t('programme'), programmeList(d, lang) + (d.programmeNote ? `<p class="mut note">${L(d.programmeNote)}</p>` : ''), 'atur-cara')}
${sec(t('districts'), d.districts.length ? `<ul class="sch ds">${d.districts.map((r) => `<li><h3>${L(r[0])}</h3><time>${L(r[1])}</time><span>${L(r[2])}</span></li>`).join('')}</ul>` : '', 'daerah')}
${sec(t('maps'), d.maps?.length ? `<div class="gal mp">${d.maps.map((m) => `<figure><a href="${esc(m.src)}">${img(m, pick(m.title, lang))}</a><figcaption>${L(m.title)}</figcaption></figure>`).join('')}</div>` : '', 'pelan')}
${sec(t('posters'), d.posters.length ? shots(d.posters, 'po', 'poster') : '', 'poster')}`;
}

const message = (h, p) => `<section class="sec must"><div class="in"><h1>${esc(h)}</h1><p class="lead">${esc(p)}</p></div></section>`;

module.exports = { layout, home, programmePage, archivePage, editionPage, message, stageOf, nowNext, dateRange, dayCount, clock, esc, pick, safeUrl };
