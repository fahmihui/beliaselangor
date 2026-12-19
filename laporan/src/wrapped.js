// "Imbas Semula": the programme dashboard told as a year-in-review story.
// Each card is one 1080x1920 SVG (Instagram Story size). The same SVG is shown
// in the story page and rasterised to PNG for download/share, so what people
// see is what they post. Text is wrapped here with the bundled Figtree font,
// which the page also loads, so line breaks match in both.
// Palette: the laporan portal palette (views.js). Burnt orange only for shapes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas');
const { esc, BULAN, HARI } = require('./views');
const { getSetting } = require('./db');
const { badanActivity } = require('./dashboard');

const W = 1080, H = 1920;
const FONT_FILE = path.join(__dirname, '..', 'public', 'fonts', 'Figtree.ttf');
GlobalFonts.registerFromPath(FONT_FILE, 'Figtree');
const measureCtx = createCanvas(10, 10).getContext('2d');
const FAMILY = 'Figtree, ui-sans-serif, system-ui, sans-serif';

const C = { maroon: '#581514', brick: '#862C19', orange: '#CB591C', amber: '#FFA52E', white: '#FFF8EF' };
// fg = body text, hi = big numbers/words, deco = shapes, deco2 = second shape colour.
const THEMES = {
  maroon: { bg: C.maroon, fg: C.white, hi: C.amber, deco: C.orange, deco2: C.brick },
  brick: { bg: C.brick, fg: C.white, hi: C.amber, deco: C.orange, deco2: C.maroon },
  amber: { bg: C.amber, fg: C.maroon, hi: C.maroon, deco: C.orange, deco2: C.white },
  white: { bg: C.white, fg: C.maroon, hi: C.brick, deco: C.amber, deco2: C.orange },
};

const fmtN = (n) => Number(n || 0).toLocaleString('ms-MY');
const fmt1 = (n) => Number(n).toLocaleString('ms-MY', { maximumFractionDigits: 1 });

function wrap(text, size, weight, max) {
  measureCtx.font = `${weight} ${size}px Figtree`;
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (line && measureCtx.measureText(t).width > max) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
// Largest size (from `size` down) at which text fits in `maxLines` lines.
function fit(text, size, weight, max, maxLines, min = 40) {
  let s = size;
  let lines = wrap(text, s, weight, max);
  while (s > min && (lines.length > maxLines || lines.some((l) => { measureCtx.font = `${weight} ${s}px Figtree`; return measureCtx.measureText(l).width > max; }))) {
    s -= 4;
    lines = wrap(text, s, weight, max);
  }
  return { size: s, lines };
}

// One <text>; `d` = entrance step for the page animation (ignored in the PNG).
function txt(x, y, s, { size, weight = 600, fill, anchor = 'start', d = 0, n, ls = 0, cls = '' }) {
  return `<text x="${x}" y="${y}" font-family="${FAMILY}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${ls ? ` letter-spacing="${ls}"` : ''} class="a ${cls}" style="--d:${d}"${n != null ? ` data-n="${n}"` : ''}>${esc(s)}</text>`;
}
function lines(x, y, arr, size, lh, o) {
  return arr.map((l, i) => txt(x, y + i * lh, l, { size, ...o })).join('');
}

// Big geometric shapes behind the text, one style per card.
function deco(kind, t) {
  const g = (inner) => `<g class="deco deco-${kind}">${inner}</g>`;
  switch (kind) {
    case 'rings': return g([520, 420, 320, 220].map((r, i) => `<circle cx="1010" cy="250" r="${r}" fill="none" stroke="${i % 2 ? t.deco2 : t.deco}" stroke-width="56"/>`).join(''));
    case 'sun': return g(`<circle cx="1080" cy="0" r="380" fill="${t.deco}"/>${[0, 1, 2, 3].map((i) => `<rect x="680" y="${120 + i * 70}" width="420" height="24" fill="${t.bg}"/>`).join('')}`);
    case 'blobs': return g(`<circle cx="-40" cy="380" r="300" fill="${t.deco}"/><circle cx="250" cy="170" r="190" fill="${t.deco2}"/><circle cx="1080" cy="1960" r="250" fill="${t.deco}"/>`);
    case 'stripes': return g(`<g transform="rotate(-30 540 960)">${[0, 1, 2, 3].map((i) => `<rect x="-600" y="${-180 + i * 150}" width="2400" height="${i % 2 ? 40 : 90}" fill="${i % 2 ? t.deco2 : t.deco}"/>`).join('')}</g>`);
    case 'dots': {
      let s = '';
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) s += `<circle cx="${700 + c * 70}" cy="${120 + r * 70}" r="${14 + ((r + c) % 3) * 6}" fill="${(r + c) % 2 ? t.deco : t.deco2}"/>`;
      return g(s);
    }
    case 'arch': return g(`<path d="M80 1920 V1500 a460 460 0 0 1 920 0 V1920 Z" fill="${t.deco}"/><path d="M260 1920 V1560 a280 280 0 0 1 560 0 V1920 Z" fill="${t.deco2}"/>`);
    default: return '';
  }
}

// Logo + name at the foot of every card, inside Instagram's safe area.
function foot(t, year, logo) {
  return `<g class="a" style="--d:6"><image href="${logo}" x="80" y="1620" width="96" height="96"/>
${txt(196, 1662, 'Majlis Belia Negeri Selangor', { size: 34, weight: 800, fill: t.fg })}
${txt(196, 1706, `Imbas Semula ${year} · laporan.beliaselangor.com`, { size: 28, weight: 500, fill: t.fg })}</g>`;
}

function kicker(t, s, y = 330) {
  return `<rect x="80" y="${y - 40}" width="56" height="10" rx="5" fill="${t.deco}" class="a" style="--d:0"/>${txt(80, y + 16, s.toUpperCase(), { size: 36, weight: 800, fill: t.fg, ls: 3, d: 0 })}`;
}

// Round logo of a badan (public/badan/<key>.jpg). In the PNG it is inlined.
const BADAN_DIR = path.join(__dirname, '..', 'public', 'badan');
const logoCache = {};
function badanHref(key, inline) {
  if (!key || !/^[a-z0-9-]+$/.test(key) || !fs.existsSync(path.join(BADAN_DIR, `${key}.jpg`))) return '';
  if (!inline) return `/badan/${key}.jpg`;
  return (logoCache[key] ??= `data:image/jpeg;base64,${fs.readFileSync(path.join(BADAN_DIR, `${key}.jpg`)).toString('base64')}`);
}
let clipN = 0;
function roundLogo(href, cx, cy, r, ring) {
  if (!href) return '';
  const id = `lg${++clipN}`;
  return `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="#fff" stroke="${ring}" stroke-width="3"/>
<image href="${href}" x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>`;
}

// Numbered ranking: "1  Program Belia ......... 60"
function ranking(t, rows, y, { step = 110, max = 5, size = 44, logo } = {}) {
  const top = rows.slice(0, max);
  const big = Math.max(...top.map((r) => r.n), 1);
  return top.map((r, i) => {
    const yy = y + i * step;
    const href = logo ? logo(r.logo) : '';
    const lx = href ? 250 : 170;
    const label = fit(r.label, size, 700, 640 - (lx - 170), 1, 28);
    return `<g class="a" style="--d:${3 + i * (max > 5 ? 0.3 : 0.5)}">
${txt(80, yy, String(i + 1), { size: size + 20, weight: 900, fill: t.hi })}
${href ? roundLogo(href, 204, yy - 18, 30, t.fg) : ''}
${txt(lx, yy - 8, label.lines[0], { size: label.size, weight: 700, fill: t.fg })}
${txt(1000, yy - 8, fmtN(r.n), { size, weight: 900, fill: t.fg, anchor: 'end' })}
<rect x="${lx}" y="${yy + 16}" width="${1000 - lx}" height="10" rx="5" fill="${t.fg}" opacity=".18"/>
<rect x="${lx}" y="${yy + 16}" width="${Math.max(10, (r.n / big) * (1000 - lx))}" height="10" rx="5" fill="${t.hi}" class="grow"/></g>`;
  }).join('');
}

function svgDoc(t, body, { year, logo, label }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">
<rect width="${W}" height="${H}" fill="${t.bg}"/>${body}${foot(t, year, logo)}</svg>`;
}

// Everything the cards need, read once per year.
function stats(db, year) {
  const q = (sql, ...a) => db.prepare(sql).all(year, ...a);
  const one = (sql) => db.prepare(sql).get(year);
  const total = one('SELECT COUNT(*) n FROM programs WHERE year = ?').n;
  if (!total) return null;
  const months = Array(12).fill(0);
  for (const r of q('SELECT CAST(substr(date,6,2) AS INTEGER) m, COUNT(*) n FROM programs WHERE year = ? GROUP BY m')) months[r.m - 1] = r.n;
  const days = Array(7).fill(0);
  const weeks = new Set();
  for (const r of q('SELECT date FROM programs WHERE year = ?')) {
    const [y, m, d] = r.date.split('-').map(Number);
    const t = Date.UTC(y, m - 1, d);
    days[new Date(t).getUTCDay()]++;
    weeks.add(Math.min(51, Math.floor((t - Date.UTC(y, 0, 1)) / 6048e5)));
  }
  let membership = null;
  try { membership = JSON.parse(getSetting(db, `membership_${year}`, 'null')); } catch { /* none */ }
  const ret = q('SELECT body_type, SUM(submitted) s, COUNT(*) n FROM report_returns WHERE year = ? GROUP BY body_type');
  return {
    year, total, months, days, weeks: weeks.size,
    peserta: one('SELECT SUM(participants) n, COUNT(participants) c FROM programs WHERE year = ?'),
    topProg: one('SELECT name, participants, organiser FROM programs WHERE year = ? AND participants IS NOT NULL ORDER BY participants DESC LIMIT 1'),
    byCat: q("SELECT category label, COUNT(*) n FROM programs WHERE year = ? AND category <> '' GROUP BY category ORDER BY n DESC"),
    byInv: q("SELECT involvement label, COUNT(*) n FROM programs WHERE year = ? AND involvement <> '' GROUP BY involvement ORDER BY n DESC"),
    led: one("SELECT COUNT(*) n FROM programs WHERE year = ? AND involvement IN ('Anjuran MBS', 'Anjuran Bersama')").n,
    byDistrict: q("SELECT district label, COUNT(*) n FROM programs WHERE year = ? AND district <> '' GROUP BY district ORDER BY n DESC"),
    rd: ret.find((r) => r.body_type === 'Daerah'),
    rb: ret.find((r) => r.body_type === 'Badan'),
    membership,
    badan: badanActivity(db, year),
    daerahAct: badanActivity(db, year, 'daerah'),
    pat: db.prepare('SELECT number, date FROM pats WHERE report_year = ?').get(year),
  };
}

// The story: a list of { id, label, theme, deco, body(t) } for one year.
function cards(db, year) {
  const s = stats(db, year);
  if (!s) return [];
  const out = [];
  const add = (id, label, theme, decoKind, body) => out.push({ id, label, theme, deco: decoKind, body });

  add('mula', `MBS Imbas Semula ${year}`, 'maroon', 'rings', (t) => `
${kicker(t, 'Majlis Belia Negeri Selangor', 560)}
${txt(80, 790, 'IMBAS', { size: 210, weight: 900, fill: t.fg, d: 1, ls: -4 })}
${txt(80, 980, 'SEMULA', { size: 210, weight: 900, fill: t.fg, d: 1.5, ls: -4 })}
${txt(70, 1260, String(year), { size: 330, weight: 900, fill: t.hi, d: 2, ls: -10 })}
${lines(80, 1380, wrap('Setahun bersama belia Selangor. Jom imbas apa yang kita capai bersama!', 46, 500, 900), 46, 60, { weight: 500, fill: t.fg, d: 3 })}`);

  const perWeek = s.total / 52;
  const fact = wrap(`Purata ${fmt1(perWeek)} program seminggu. Ada aktiviti dalam ${s.weeks} daripada 52 minggu.`, 44, 700, 820);
  add('jumlah', `${s.total} program dan aktiviti pada ${year}`, 'amber', 'dots', (t) => `
${kicker(t, 'Jumlah program')}
${lines(80, 560, wrap(`Sepanjang ${year}, MBS terlibat dalam`, 60, 700, 920), 60, 74, { weight: 700, fill: t.fg, d: 1 })}
${txt(60, 1010, fmtN(s.total), { size: 400, weight: 900, fill: t.hi, d: 2, n: s.total, ls: -16 })}
${txt(80, 1110, 'program & aktiviti', { size: 72, weight: 800, fill: t.fg, d: 3 })}
<rect x="80" y="1230" width="920" height="${84 + fact.length * 58}" rx="32" fill="${C.maroon}" class="a" style="--d:4"/>
${lines(130, 1312, fact, 44, 58, { weight: 700, fill: C.white, d: 4 })}`);

  const mi = s.months.indexOf(Math.max(...s.months));
  const di = s.days.indexOf(Math.max(...s.days));
  const maxM = Math.max(...s.months, 1);
  add('bulan', `Bulan paling sibuk: ${BULAN[mi]}, ${s.months[mi]} program`, 'brick', 'stripes', (t) => `
${kicker(t, 'Bulan paling sibuk', 560)}
${txt(70, 800, BULAN[mi], { size: BULAN[mi].length > 7 ? 190 : 250, weight: 900, fill: t.hi, d: 1, ls: -6 })}
${txt(80, 900, `${s.months[mi]} program dalam sebulan`, { size: 56, weight: 700, fill: t.fg, d: 2 })}
<g class="a" style="--d:3">${s.months.map((n, i) => {
    const h = Math.max(8, (n / maxM) * 330);
    const x = 80 + i * 77;
    return `<rect x="${x}" y="${1350 - h}" width="56" height="${h}" rx="12" fill="${i === mi ? t.hi : t.fg}" opacity="${i === mi ? 1 : 0.35}" class="bar" style="--i:${i}"/>
<text x="${x + 28}" y="1400" font-family="${FAMILY}" font-size="28" font-weight="700" fill="${t.fg}" text-anchor="middle">${BULAN[i][0]}</text>`;
  }).join('')}</g>
${txt(80, 1510, `Hari paling kerap: ${HARI[di]} (${s.days[di]} program)`, { size: 44, weight: 700, fill: t.fg, d: 4 })}`);

  if (s.byCat.length) {
    const c0 = s.byCat[0];
    const big = fit(c0.label, 150, 900, 920, 2, 90);
    add('kategori', `Kategori teratas: ${c0.label}`, 'white', 'blobs', (t) => `
${kicker(t, 'Kategori teratas', 640)}
${lines(76, 640 + 40 + big.size * 0.95, big.lines, big.size, big.size * 0.98, { weight: 900, fill: t.hi, d: 1, ls: -3 })}
${ranking(t, s.byCat, 700 + 60 + big.size * big.lines.length + 40)}`);
  }

  if (s.byInv.length) {
    add('penglibatan', `Penglibatan MBS: ${s.led} program anjuran MBS dan anjuran bersama`, 'maroon', 'dots', (t) => `
${kicker(t, 'Penglibatan MBS')}
${txt(60, 690, fmtN(s.led), { size: 300, weight: 900, fill: t.hi, d: 1, n: s.led, ls: -10 })}
${lines(80, 790, wrap('program dianjurkan MBS sendiri atau bersama rakan strategik', 52, 700, 900), 52, 66, { weight: 700, fill: t.fg, d: 2 })}
${ranking(t, s.byInv, 1010, { step: 100 })}`);
  }

  if (s.topProg) {
    const nm = fit(s.topProg.name, 76, 800, 920, 4, 48);
    add('peserta', `Program paling ramai: ${s.topProg.name}, ${s.topProg.participants} peserta`, 'amber', 'sun', (t) => `
${kicker(t, 'Program paling meriah')}
${lines(80, 470, nm.lines, nm.size, nm.size * 1.15, { weight: 800, fill: t.fg, d: 1 })}
${txt(60, 560 + nm.lines.length * nm.size * 1.15 + 200, fmtN(s.topProg.participants), { size: 300, weight: 900, fill: t.hi, d: 2, n: s.topProg.participants, ls: -10 })}
${txt(80, 560 + nm.lines.length * nm.size * 1.15 + 290, 'peserta', { size: 72, weight: 800, fill: t.fg, d: 3 })}
${s.peserta.c > 1 ? lines(80, 560 + nm.lines.length * nm.size * 1.15 + 400, wrap(`Jumlah ${fmtN(s.peserta.n)} peserta direkod dalam ${s.peserta.c} program yang melaporkan kehadiran.`, 40, 600, 900), 40, 54, { weight: 600, fill: t.fg, d: 4 }) : ''}`);
  }

  if (s.daerahAct) {
    const a0 = s.daerahAct.rows[0];
    const big = fit(a0.body, 130, 900, 920, 2, 80);
    const y0 = 400 + big.size * big.lines.length;
    const rows = s.daerahAct.rows.map((r) => ({ label: r.body, n: r.n }));
    add('daerah', `MBS Daerah paling aktif: ${rows.map((r, i) => `${i + 1}. ${r.label} (${r.n})`).join(', ')}`, 'brick', 'sun', (t) => `
${kicker(t, 'MBS Daerah paling aktif')}
${lines(76, 400 + big.size * 0.8, big.lines, big.size, big.size * 0.98, { weight: 900, fill: t.hi, d: 1, ls: -3 })}
${txt(80, y0 + 40, `${fmtN(a0.n)} ${s.daerahAct.unit}`, { size: 46, weight: 700, fill: t.fg, d: 2 })}
${ranking(t, rows, y0 + 150, { step: Math.min(92, Math.floor((1570 - (y0 + 150)) / Math.max(1, rows.length - 1))), max: 9, size: 40 })}`);
  }
  const d0 = s.byDistrict[0];
  if (!s.daerahAct && d0 && d0.n >= 5) {
    const big = fit(d0.label, 160, 900, 920, 2, 90);
    add('daerah', `Daerah paling aktif: ${d0.label}, ${d0.n} program`, 'brick', 'rings', (t) => `
${kicker(t, 'Daerah paling aktif', 640)}
${lines(76, 640 + 40 + big.size * 0.95, big.lines, big.size, big.size * 0.98, { weight: 900, fill: t.hi, d: 1, ls: -3 })}
${ranking(t, s.byDistrict, 700 + 60 + big.size * big.lines.length + 40)}`);
  }

  if (s.rd || s.rb) {
    add('laporan', 'Laporan diterima daripada MBS Daerah dan badan gabungan', 'white', 'dots', (t) => `
${kicker(t, 'Laporan diterima', 620)}
${lines(80, 740, wrap('Terima kasih kepada yang menghantar laporan tahunan!', 56, 700, 900), 56, 70, { weight: 700, fill: t.fg, d: 1 })}
${s.rd ? `${txt(60, 1120, `${s.rd.s}/${s.rd.n}`, { size: 240, weight: 900, fill: t.hi, d: 2, ls: -8 })}${txt(80, 1200, 'MBS Daerah', { size: 56, weight: 800, fill: t.fg, d: 2 })}` : ''}
${s.rb ? `${txt(60, 1470, `${s.rb.s}/${s.rb.n}`, { size: 240, weight: 900, fill: t.hi, d: 3, ls: -8 })}${txt(80, 1550, 'badan gabungan & bersekutu', { size: 56, weight: 800, fill: t.fg, d: 3 })}` : ''}`);
  }

  if (s.badan) {
    const b0 = s.badan.rows[0];
    const big = fit(b0.body, 130, 900, 640, 2, 70);
    const rows = s.badan.rows.slice(0, 10).map((b) => ({ label: b.body, n: b.n, logo: b.logo }));
    const y0 = 400 + big.size * big.lines.length;
    const unit = wrap(`${fmtN(b0.n)} ${s.badan.unit}`, 46, 700, 680);
    const y1 = y0 + (unit.length - 1) * 58;
    add('badan', `${s.badan.title}: ${rows.map((r, i) => `${i + 1}. ${r.label} (${r.n})`).join(', ')}`, 'white', 'sun', (t) => `
${kicker(t, s.badan.title.length > 30 ? 'Badan gabungan teratas' : s.badan.title)}
<g class="a" style="--d:1">${roundLogo(badanHref(b0.logo, t.inline), 880, 470, 110, t.hi)}</g>
${lines(76, 400 + big.size * 0.8, big.lines, big.size, big.size * 0.98, { weight: 900, fill: t.hi, d: 1, ls: -3 })}
${lines(80, y0 + 40, unit, 46, 58, { weight: 700, fill: t.fg, d: 2 })}
${txt(80, y1 + 140, `TOP ${rows.length}`, { size: 34, weight: 900, fill: t.fg, d: 2.5, ls: 4 })}
${ranking(t, rows, y1 + 230, { step: Math.min(88, Math.floor((1570 - (y1 + 230)) / Math.max(1, rows.length - 1))), max: 10, size: 38, logo: (k) => badanHref(k, t.inline) })}`);
  }

  const memTotal = s.membership ? Object.values(s.membership).reduce((a, b) => a + Number(b || 0), 0) : 0;
  if (memTotal) {
    const rows = Object.entries(s.membership).map(([label, n]) => ({ label, n: Number(n) })).sort((a, b) => b.n - a.n);
    add('keluarga', `Keluarga MBS: ${memTotal} organisasi ahli`, 'maroon', 'blobs', (t) => `
${kicker(t, 'Keluarga MBS', 640)}
${txt(60, 980, fmtN(memTotal), { size: 340, weight: 900, fill: t.hi, d: 1, n: memTotal, ls: -12 })}
${lines(80, 1090, wrap('organisasi ahli bergerak bersama', 60, 700, 920), 60, 74, { weight: 700, fill: t.fg, d: 2 })}
${ranking(t, rows, 1280, { step: 105, max: 3 })}`);
  }

  // Last card: the one people post. Four tiles + thanks.
  const tiles = [
    ['Program', fmtN(s.total)],
    ['Bulan tersibuk', BULAN[mi]],
    ['Kategori teratas', s.byCat[0]?.label || '-'],
    memTotal ? ['Organisasi ahli', fmtN(memTotal)] : s.led ? ['Anjuran MBS', fmtN(s.led)] : ['Hari kegemaran', HARI[di]],
  ];
  add('ringkasan', `Ringkasan MBS ${year}`, 'amber', 'stripes', (t) => `
${txt(80, 420, `MBS ${year}`, { size: 150, weight: 900, fill: t.hi, d: 0, ls: -4 })}
${txt(80, 500, 'IMBAS SEMULA', { size: 56, weight: 800, fill: t.fg, d: 0, ls: 6 })}
${tiles.map(([k, v], i) => {
    const x = 80 + (i % 2) * 470, y = 580 + Math.floor(i / 2) * 400;
    const big = fit(v, 110, 900, 370, 2, 44);
    return `<g class="a" style="--d:${1 + i * 0.5}"><rect x="${x}" y="${y}" width="450" height="370" rx="36" fill="${C.maroon}"/>
${txt(x + 40, y + 76, k.toUpperCase(), { size: 30, weight: 800, fill: C.white, ls: 2 })}
${big.lines.map((l, j) => txt(x + 38, y + 150 + big.size * 0.8 + j * big.size, l, { size: big.size, weight: 900, fill: C.amber, ls: -2 })).join('')}</g>`;
  }).join('')}
${txt(80, 1460, 'Terima kasih, belia Selangor!', { size: 64, weight: 900, fill: t.fg, d: 3 })}
${txt(80, 1530, 'Belia Selangor Teguh & Mara Bersama', { size: 44, weight: 700, fill: t.fg, d: 3.5 })}`);

  return out.map((c, i) => ({ ...c, n: i + 1 }));
}

const LOGO_FILE = path.join(__dirname, '..', 'public', 'logo-mbs.png');
let logoData;
const logoUri = () => (logoData ??= `data:image/png;base64,${fs.readFileSync(LOGO_FILE).toString('base64')}`);

function svg(card, year, { logo = '/logo-mbs.png' } = {}) {
  const t = { ...THEMES[card.theme], inline: logo !== '/logo-mbs.png' };
  return svgDoc(t, deco(card.deco, t) + card.body(t), { year, logo, label: card.label });
}

// PNGs are cached by their SVG text, so a data change makes a new image.
const pngCache = new Map();
async function png(card, year) {
  const s = svg(card, year, { logo: logoUri() });
  const key = crypto.createHash('sha1').update(s).digest('hex');
  if (pngCache.has(key)) return pngCache.get(key);
  const img = await loadImage(Buffer.from(s));
  const c = createCanvas(W, H);
  c.getContext('2d').drawImage(img, 0, 0, W, H);
  const buf = c.toBuffer('image/png');
  if (pngCache.size > 60) pngCache.clear();
  pngCache.set(key, buf);
  return buf;
}

const PAGE_CSS = `
@font-face{font-family:Figtree;src:url(/fonts/Figtree.ttf) format("truetype");font-weight:300 900;font-display:block}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:#2b0a09;color:${C.white};font:16px/1.4 Figtree,system-ui,sans-serif;overscroll-behavior:none}
.story{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:12px}
.stage{position:relative;height:min(calc(100dvh - 104px),calc((100vw - 24px)*16/9));aspect-ratio:9/16;border-radius:18px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.5);user-select:none;-webkit-user-select:none;touch-action:manipulation}
.stage svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.card{display:none}.card.on{display:block}
.bars{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:4px;z-index:3}
.bars{filter:drop-shadow(0 0 2px rgba(43,10,9,.6))}
.bars i{flex:1;height:4px;border-radius:2px;background:rgba(255,248,239,.45);overflow:hidden}
.bars i b{display:block;height:100%;width:0;background:${C.white}}
.bars i.done b{width:100%}
.top{position:absolute;top:22px;right:8px;z-index:3;display:flex;gap:4px}
.top a,.top button{width:44px;height:44px;border-radius:50%;border:0;background:rgba(43,10,9,.45);color:${C.white};font:700 22px/44px Figtree,sans-serif;text-align:center;text-decoration:none;cursor:pointer;padding:0}
.tap{position:absolute;top:0;bottom:0;z-index:2;border:0;background:transparent;cursor:pointer;padding:0}
.tap.prev{left:0;width:33%}.tap.next{right:0;width:67%}
.actions{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;width:min(100%,560px)}
.actions button{flex:1;min-width:150px;min-height:48px;border-radius:14px;border:0;font:700 16px Figtree,sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 16px}
.actions .share{background:${C.amber};color:${C.maroon}}
.actions .dl{background:transparent;color:${C.white};border:2px solid ${C.white}}
.actions button:focus-visible,.top a:focus-visible,.top button:focus-visible{outline:3px solid ${C.amber};outline-offset:2px}
.toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:${C.white};color:${C.maroon};padding:12px 18px;border-radius:12px;font-weight:700;max-width:90vw;z-index:9;text-align:center}
.side{position:absolute;top:50%;transform:translateY(-50%);width:48px;height:48px;border-radius:50%;border:0;background:rgba(255,248,239,.14);color:${C.white};font:700 24px Figtree,sans-serif;cursor:pointer}
@media(min-width:900px){.side.l{left:calc(50% - var(--half) - 72px)}.side.r{right:calc(50% - var(--half) - 72px)}}
@media(max-width:899px){.side{display:none}}
.admin{position:absolute;top:24px;left:14px;z-index:3;background:${C.amber};color:${C.maroon};font-weight:800;font-size:14px;padding:6px 10px;border-radius:8px}
/* entrance animation; the PNG has no CSS, so it shows the end state */
.card.on .a{animation:up .7s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--d,0)*140ms + 120ms)}
.card.on .deco{transform-box:fill-box;transform-origin:center;animation:pop 1s cubic-bezier(.2,.8,.2,1) both}
.card.on .deco-rings,.card.on .deco-dots{animation:pop 1s cubic-bezier(.2,.8,.2,1) both,spin 40s linear 1s infinite}
.card.on .bar{transform-box:fill-box;transform-origin:bottom;animation:rise .8s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i)*50ms + 500ms)}
.card.on .grow{transform-box:fill-box;transform-origin:left;animation:grow 1s cubic-bezier(.2,.8,.2,1) both;animation-delay:.9s}
@keyframes up{from{opacity:0;transform:translateY(40px)}}
@keyframes pop{from{opacity:0;transform:scale(.6)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes rise{from{transform:scaleY(0)}}
@keyframes grow{from{transform:scaleX(0)}}
@media(prefers-reduced-motion:reduce){.card.on .a,.card.on .deco,.card.on .bar,.card.on .grow{animation:none!important}}
`;

// Story player: tap right = next, tap left = back, hold = pause, arrows on desktop.
// The PNG for the current card is fetched ahead, so the share sheet opens
// straight from the tap (iOS refuses navigator.share after an await).
const PAGE_JS = `
(() => {
  const cards = [...document.querySelectorAll('.card')];
  const bars = [...document.querySelectorAll('.bars i')];
  const year = document.body.dataset.year;
  const DUR = 7000;
  let i = 0, t0 = 0, held = false, pausedAt = 0, raf;
  const files = {};
  const name = (k) => 'MBS-Imbas-Semula-' + year + '-' + String(k + 1).padStart(2, '0') + '.png';
  const getFile = (k) => files[k] || (files[k] = fetch(cards[k].dataset.png).then((r) => r.blob()).then((b) => new File([b], name(k), { type: 'image/png' })));
  const fmt = (n) => Number(n).toLocaleString('ms-MY');
  function count(card) {
    card.querySelectorAll('[data-n]').forEach((el) => {
      const end = +el.dataset.n, s = performance.now(), d = 1200;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(end); return; }
      const step = (now) => { const p = Math.min(1, (now - s) / d); el.textContent = fmt(Math.round(end * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); };
      el.textContent = '0'; setTimeout(() => requestAnimationFrame(step), 300);
    });
  }
  function show(k) {
    i = Math.max(0, Math.min(cards.length - 1, k));
    cards.forEach((c, j) => { c.classList.toggle('on', j === i); });
    bars.forEach((b, j) => { b.classList.toggle('done', j < i); b.firstChild.style.width = j < i ? '100%' : '0'; });
    count(cards[i]); getFile(i).catch(() => {});
    history.replaceState(null, '', '#' + (i + 1));
    t0 = performance.now(); pausedAt = 0;
  }
  function tick(now) {
    if (!held) {
      const p = Math.min(1, (now - t0) / DUR);
      bars[i].firstChild.style.width = p * 100 + '%';
      if (p >= 1 && i < cards.length - 1) show(i + 1);
    }
    raf = requestAnimationFrame(tick);
  }
  function hold(on) { if (on && !held) { held = true; pausedAt = performance.now(); } else if (!on && held) { held = false; t0 += performance.now() - pausedAt; } }
  const stage = document.querySelector('.stage');
  let downAt = 0;
  stage.addEventListener('pointerdown', () => { downAt = Date.now(); hold(true); });
  stage.addEventListener('pointerup', () => hold(false));
  stage.addEventListener('pointerleave', () => hold(false));
  document.querySelector('.tap.prev').onclick = () => { if (Date.now() - downAt < 400) show(i - 1); };
  document.querySelector('.tap.next').onclick = () => { if (Date.now() - downAt < 400) show(i + 1); };
  document.querySelectorAll('.side').forEach((b) => b.onclick = () => show(i + (b.classList.contains('l') ? -1 : 1)));
  document.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(i + 1); if (e.key === 'ArrowLeft') show(i - 1); if (e.key === ' ') { e.preventDefault(); hold(!held); } });
  document.addEventListener('visibilitychange', () => hold(document.hidden));
  const toast = (msg) => { const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg; document.body.append(el); setTimeout(() => el.remove(), 4500); };
  function download(file) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  let ready = {};
  const remember = (k) => getFile(k).then((f) => (ready[k] = f));
  document.querySelector('.dl').onclick = async () => { hold(true); download(ready[i] || await remember(i)); toast('Gambar dimuat turun.'); hold(false); };
  document.querySelector('.share').onclick = async () => {
    hold(true);
    const file = ready[i];
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') { download(file); toast('Gambar dimuat turun. Buka Instagram, tekan + > Story, dan pilih gambar ini.'); } }
    } else {
      download(file || await remember(i));
      toast('Gambar dimuat turun. Buka Instagram, tekan + > Story, dan pilih gambar ini.');
    }
    hold(false);
  };
  addEventListener('hashchange', () => { const k = (parseInt(location.hash.slice(1), 10) || 1) - 1; if (k !== i) show(k); });
  const resize = () => document.documentElement.style.setProperty('--half', stage.getBoundingClientRect().width / 2 + 'px');
  addEventListener('resize', resize);
  const start = Math.max(0, (parseInt(location.hash.slice(1), 10) || 1) - 1);
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    resize(); show(start); cards.forEach((_, k) => setTimeout(() => remember(k).catch(() => {}), 600 + k * 250)); raf = requestAnimationFrame(tick);
  });
})();
`;

function page(db, year, { hidden = false } = {}) {
  const list = cards(db, year);
  const svgs = list.map((c) => `<div class="card" data-png="/imbas/${year}/${c.n}.png">${svg(c, year)}</div>`).join('');
  return `<!doctype html><html lang="ms"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#2b0a09">
<title>Imbas Semula ${year} | Portal Laporan PAT MBS</title>
<link rel="icon" href="/favicon.png"><link rel="preload" href="/fonts/Figtree.ttf" as="font" type="font/ttf" crossorigin>
<style>${PAGE_CSS}</style></head>
<body data-year="${year}"><main class="story">
<div class="stage" aria-roledescription="cerita" aria-label="Imbas Semula MBS ${year}">
<div class="bars" aria-hidden="true">${list.map(() => '<i><b></b></i>').join('')}</div>
${hidden ? '<span class="admin">Admin sahaja</span>' : ''}
<div class="top"><a href="/dashboard?tahun=${year}" aria-label="Tutup, kembali ke Dashboard">✕</a></div>
${svgs}
<button class="tap prev" aria-label="Kad sebelum"></button><button class="tap next" aria-label="Kad seterusnya"></button>
</div>
<button class="side l" aria-label="Kad sebelum">‹</button><button class="side r" aria-label="Kad seterusnya">›</button>
<div class="actions"><button class="share">Kongsi ke IG Story</button><button class="dl">Muat turun kad ini</button></div>
</main><script>${PAGE_JS}</script></body></html>`;
}

module.exports = { cards, svg, png, page, stats };
