// Dashboard: Ringkasan Program Tahunan MBS (public page).
const fs = require('node:fs');
const path = require('node:path');
const { esc, fmtDay, BULAN } = require('./views');
const { tx, getSetting, setSetting } = require('./db');

// Loads seed/program-<year>.json once per year (2024 comes from the
// Penyata Tahunan 2024; 2025 from the Laporan Tahunan 2025 for PAT ke-42).
// Later years come from the admin import.
function seed(db, dir = path.join(__dirname, '..', 'seed')) {
  // A seed file that changed since it was loaded (e.g. 2026, kept up to date
  // during the year) is loaded again; a year imported only by CSV is left alone.
  for (const f of fs.readdirSync(dir).filter((n) => /^program-\d{4}\.json$/.test(n))) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    const data = JSON.parse(text);
    const hash = require('node:crypto').createHash('sha256').update(text).digest('hex');
    const seen = getSetting(db, `seed-hash:${f}`);
    const has = db.prepare('SELECT 1 FROM programs WHERE year = ? LIMIT 1').get(data.year);
    // The badan ranking lives only in the seed, so it is kept up to date even
    // when the year's programmes are left alone (years loaded before seed-hash
    // existed have no hash and are never re-imported).
    if (data.badan_activity) setSetting(db, `badan_${data.year}`, JSON.stringify(data.badan_activity));
    if (data.daerah_activity) setSetting(db, `daerah_${data.year}`, JSON.stringify(data.daerah_activity));
    if (data.report_returns?.length) {
      tx(db, () => {
        db.prepare('DELETE FROM report_returns WHERE year = ?').run(data.year);
        const rr = db.prepare('INSERT INTO report_returns (year, body_type, body, submitted) VALUES (?,?,?,?)');
        for (const x of data.report_returns) rr.run(data.year, x.body_type, x.body, x.submitted ? 1 : 0);
      });
    }
    if (has && (!seen || seen === hash)) continue;
    importYear(db, data);
    setSetting(db, `seed-hash:${f}`, hash);
  }
}

function importYear(db, { year, programs = [], report_returns = [], membership = null, note, hidden, badan_activity, daerah_activity }) {
  tx(db, () => {
    db.prepare('DELETE FROM programs WHERE year = ?').run(year);
    const ins = db.prepare(`INSERT INTO programs (year, date, name, organiser, organiser_type, district, biro, category, participants, source, involvement)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    for (const p of programs) {
      ins.run(year, p.date, p.name, p.organiser || '', p.organiser_type || 'Negeri', p.district || '', p.biro || '',
        p.category || '', p.participants == null || p.participants === '' ? null : Number(p.participants), p.source || '', p.involvement || '');
    }
    if (report_returns.length) {
      db.prepare('DELETE FROM report_returns WHERE year = ?').run(year);
      const rr = db.prepare('INSERT INTO report_returns (year, body_type, body, submitted) VALUES (?,?,?,?)');
      for (const r of report_returns) rr.run(year, r.body_type, r.body, r.submitted ? 1 : 0);
    }
    if (membership) setSetting(db, `membership_${year}`, JSON.stringify(membership));
    if (badan_activity) setSetting(db, `badan_${year}`, JSON.stringify(badan_activity));
    if (daerah_activity) setSetting(db, `daerah_${year}`, JSON.stringify(daerah_activity));
    if (note !== undefined) setSetting(db, `note_${year}`, note || '');
    // A seed's "hidden" is only the starting state; the admin switch wins after that.
    if (hidden !== undefined && getSetting(db, `hidden_${year}`) === '') setSetting(db, `hidden_${year}`, hidden ? '1' : '0');
  });
}

// CSV from the "Data Program Tahunan" sheet. Header row names the columns:
// Tarikh, Nama Program, Penganjur, Jenis Penganjur, Daerah, Biro, Kategori, Bilangan Peserta, Penglibatan
function parseCsv(text) {
  const rows = [];
  let row = [''], q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') q = false; else row[row.length - 1] += c;
    } else if (c === '"') q = true;
    else if (c === ',') row.push('');
    else if (c === '\n') { rows.push(row); row = ['']; } else if (c !== '\r') row[row.length - 1] += c;
  }
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

const COLS = {
  date: ['tarikh'], name: ['nama program', 'program', 'perkara'], organiser: ['penganjur'],
  organiser_type: ['jenis penganjur', 'jenis'], district: ['daerah'], biro: ['biro'], category: ['kategori'],
  participants: ['bilangan peserta', 'peserta', 'jumlah peserta'], involvement: ['penglibatan', 'penglibatan mbs'],
};

// '18/05/2024', '2024-05-18' -> '2024-05-18'
function normDate(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

function programsFromCsv(text) {
  const [head, ...rows] = parseCsv(text);
  if (!head) throw new Error('CSV kosong.');
  const idx = {};
  head.forEach((h, i) => {
    const k = h.trim().toLowerCase();
    for (const [key, names] of Object.entries(COLS)) if (names.includes(k) && !(key in idx)) idx[key] = i;
  });
  if (!('date' in idx) || !('name' in idx)) throw new Error('CSV mesti ada lajur "Tarikh" dan "Nama Program".');
  const out = [];
  const bad = [];
  rows.forEach((r, n) => {
    const get = (k) => (k in idx ? String(r[idx[k]] ?? '').trim() : '');
    if (!get('name')) return;
    const date = normDate(get('date'));
    if (!date) { bad.push(n + 2); return; }
    const p = get('participants').replace(/[^\d]/g, '');
    out.push({
      date, name: get('name'), organiser: get('organiser'), organiser_type: get('organiser_type') || 'Negeri',
      district: get('district'), biro: get('biro'), category: get('category'), participants: p ? Number(p) : null, involvement: get('involvement'),
      source: 'Import CSV',
    });
  });
  return { programs: out, badRows: bad };
}

// Badan gabungan ranking for a year: { title, unit, note, rows: [{ body, n }] } or null.
function badanActivity(db, year, kind = 'badan') {
  try {
    const b = JSON.parse(getSetting(db, `${kind}_${year}`, 'null'));
    return b && Array.isArray(b.rows) && b.rows.length ? { ...b, rows: [...b.rows].sort((x, y) => y.n - x.n) } : null;
  } catch { return null; }
}

function years(db, { admin = true } = {}) {
  const all = db.prepare('SELECT DISTINCT year FROM programs ORDER BY year DESC').all().map((r) => r.year);
  return admin ? all : all.filter((y) => !isHidden(db, y));
}
// Hidden years show on the public dashboard only to admins (settings hidden_<year>).
const isHidden = (db, year) => getSetting(db, `hidden_${year}`) === '1';
const setHidden = (db, year, on) => setSetting(db, `hidden_${year}`, on ? '1' : '0');

const fmtN = (n) => Number(n || 0).toLocaleString('ms-MY');

function bars(rows, { alt = false } = {}) {
  if (!rows.length) return '<p class="muted">Tiada data.</p>';
  const max = Math.max(...rows.map((r) => r.n));
  return `<div class="bars${rows.some((r) => r.logo) ? ' logos' : ''}">${rows.map((r) => `<div class="bar"><span>${r.logo && /^[a-z0-9-]+$/.test(r.logo) ? `<img class="blogo" src="/badan/${r.logo}.jpg" alt="" width="32" height="32" loading="lazy">` : ''}${esc(r.label)}</span>
<div class="track" role="img" aria-label="${esc(r.label)}: ${r.n}"><div class="fill${alt ? ' alt' : ''}" style="width:${(r.n / max) * 100}%"></div></div><b>${fmtN(r.n)}</b></div>`).join('')}</div>`;
}

function render(db, year, { admin = false } = {}) {
  const all = years(db, { admin });
  if (!all.length) return '<h1>Dashboard</h1><p>Data program belum dimasukkan.</p>';
  if (!all.includes(year)) year = all[0];
  const q = (sql, ...a) => db.prepare(sql).all(year, ...a);
  const one = (sql) => db.prepare(sql).get(year);
  const total = one('SELECT COUNT(*) n FROM programs WHERE year = ?').n;
  const peserta = one('SELECT SUM(participants) n, COUNT(participants) c FROM programs WHERE year = ?');
  const districts = one("SELECT COUNT(DISTINCT district) n FROM programs WHERE year = ? AND district <> ''").n;
  const ret = q('SELECT body_type, SUM(submitted) s, COUNT(*) n FROM report_returns WHERE year = ? GROUP BY body_type');
  const rd = ret.find((r) => r.body_type === 'Daerah');
  const rb = ret.find((r) => r.body_type === 'Badan');
  let membership = null;
  try { membership = JSON.parse(getSetting(db, `membership_${year}`, 'null')); } catch { /* none */ }

  const months = Array(12).fill(0);
  for (const r of q("SELECT CAST(substr(date,6,2) AS INTEGER) m, COUNT(*) n FROM programs WHERE year = ? GROUP BY m")) months[r.m - 1] = r.n;
  const maxM = Math.max(1, ...months);
  const busiest = months.indexOf(Math.max(...months));
  const byCat = q("SELECT category label, COUNT(*) n FROM programs WHERE year = ? AND category <> '' GROUP BY category ORDER BY n DESC");
  const byType = q('SELECT organiser_type label, COUNT(*) n FROM programs WHERE year = ? GROUP BY organiser_type ORDER BY n DESC');
  const byDistrict = q("SELECT district label, COUNT(*) n FROM programs WHERE year = ? AND district <> '' GROUP BY district ORDER BY n DESC");
  const byInv = q("SELECT involvement label, COUNT(*) n FROM programs WHERE year = ? AND involvement <> '' GROUP BY involvement ORDER BY n DESC");
  const led = one("SELECT COUNT(*) n FROM programs WHERE year = ? AND involvement IN ('Anjuran MBS', 'Anjuran Bersama')").n;
  const byBiro = q("SELECT biro label, COUNT(*) n FROM programs WHERE year = ? AND biro <> '' GROUP BY biro ORDER BY n DESC");
  const top = q('SELECT * FROM programs WHERE year = ? AND participants IS NOT NULL ORDER BY participants DESC LIMIT 10');
  const list = q('SELECT * FROM programs WHERE year = ? ORDER BY date, id');
  const missing = q("SELECT body_type, body FROM report_returns WHERE year = ? AND submitted = 0 ORDER BY body_type DESC, body");

  const badan = badanActivity(db, year);
  const daerahAct = badanActivity(db, year, 'daerah');
  const yearNav = all.length > 1 ? `<div class="row" style="margin-bottom:16px">${all.map((y) =>
    `<a class="btn sm${y === year ? '' : ' ghost'}" href="/dashboard?tahun=${y}">${y}</a>`).join('')}</div>` : '';

  const note = getSetting(db, `note_${year}`);
  const hiddenNote = isHidden(db, year) ? '<p class="dashnote"><b>Admin sahaja:</b> dashboard tahun ini disembunyikan daripada orang awam.</p> ' : '';
  return `<p class="eyebrow">Ringkasan Program Tahunan</p><h1>Dashboard Program MBS ${year}</h1>
${hiddenNote}${note ? `<p class="dashnote"><b>Nota:</b> ${esc(note)}</p>` : ''}
<p class="muted">Sumber: ${esc(list[0]?.source.split(',')[0] || 'Data Program Tahunan')}. Angka peserta hanya bagi program yang melaporkannya.</p>
${yearNav}
<section class="imbas"><div><p class="eyebrow">Baharu</p><h2>Imbas Semula ${year}</h2><p>Tahun ${year} dalam bentuk cerita. Muat turun setiap kad atau kongsi terus ke Instagram Story.</p></div>
<a class="btn" href="/imbas/${year}">Tonton Imbas Semula</a></section>
<div class="kpis">
<div class="kpi"><span class="num">${fmtN(total)}</span><span>program &amp; aktiviti</span></div>
${peserta.c ? `<div class="kpi"><span class="num">${fmtN(peserta.n)}</span><span>peserta direkod (${peserta.c} program)</span></div>` : ''}
<div class="kpi"><span class="num">${BULAN[busiest]}</span><span>bulan paling aktif (${months[busiest]} program)</span></div>
${led ? `<div class="kpi"><span class="num">${fmtN(led)}</span><span>program anjuran MBS &amp; anjuran bersama</span></div>` : ''}
${districts ? `<div class="kpi"><span class="num">${districts} / 9</span><span>daerah dengan program</span></div>` : ''}
${rd ? `<div class="kpi"><span class="num">${rd.s} / ${rd.n}</span><span>MBS Daerah hantar laporan</span></div>` : ''}
${rb ? `<div class="kpi"><span class="num">${rb.s} / ${rb.n}</span><span>badan gabungan &amp; bersekutu hantar laporan</span></div>` : ''}
${membership ? Object.entries(membership).map(([k, v]) => `<div class="kpi"><span class="num">${fmtN(v)}</span><span>${esc(k)}</span></div>`).join('') : ''}
</div>
<section class="panel"><h2>Program mengikut bulan</h2>
<div class="months" role="img" aria-label="Bilangan program setiap bulan">${months.map((n, i) => `<div><b>${n}</b><i style="height:${(n / maxM) * 150}px"></i><span>${BULAN[i].slice(0, 3)}</span></div>`).join('')}</div></section>
<div class="two">
<section class="panel"><h2>Mengikut kategori</h2>${bars(byCat)}</section>
${byInv.length ? `<section class="panel"><h2>Penglibatan MBS</h2>${bars(byInv, { alt: true })}</section>`
    : `<section class="panel"><h2>Mengikut penganjur</h2>${bars(byType, { alt: true })}</section>`}
</div>
<div class="two">
${byDistrict.length ? `<section class="panel"><h2>Mengikut daerah</h2>${bars(byDistrict)}<p class="legend" style="margin-top:10px">Program yang menyebut nama daerah sahaja.</p></section>` : ''}
${byBiro.length ? `<section class="panel"><h2>Mengikut biro</h2>${bars(byBiro, { alt: true })}</section>` : ''}
${missing.length ? `<section class="panel"><h2>Laporan belum diterima</h2><ul>${missing.map((m) => `<li>${esc(m.body)}${m.body_type === 'Daerah' ? ' (MBS Daerah)' : ''}</li>`).join('')}</ul></section>` : ''}
</div>
${badan ? `<section class="panel"><h2>${esc(badan.title)} (Top ${Math.min(10, badan.rows.length)})</h2>${bars(badan.rows.slice(0, 10).map((b) => ({ label: b.body, n: b.n, logo: b.logo })))}
<p class="legend" style="margin-top:10px">${esc(badan.note || '')}</p></section>` : ''}
${daerahAct ? `<section class="panel"><h2>${esc(daerahAct.title)}</h2>${bars(daerahAct.rows.map((b) => ({ label: b.body, n: b.n })), { alt: true })}
<p class="legend" style="margin-top:10px">${esc(daerahAct.note || '')}</p></section>` : ''}
${top.length ? `<section class="panel"><h2>Program terbesar (peserta)</h2><table><thead><tr><th>Tarikh</th><th>Program</th><th>Penganjur</th><th>Peserta</th></tr></thead><tbody>
${top.map((p) => `<tr><td>${esc(fmtDay(p.date))}</td><td>${esc(p.name)}</td><td>${esc(p.organiser)}</td><td><b>${fmtN(p.participants)}</b></td></tr>`).join('')}</tbody></table></section>` : ''}
<section class="panel"><details><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center"><h2 style="margin:0">Senarai penuh program (${total})</h2></summary>
<div style="overflow-x:auto;margin-top:12px"><table><thead><tr><th>Tarikh</th><th>Program</th><th>Kategori</th>${byInv.length ? '<th>Penglibatan</th>' : ''}<th>Daerah</th></tr></thead><tbody>
${list.map((p) => `<tr><td style="white-space:nowrap">${esc(p.date.split('-').reverse().join('/'))}</td><td>${esc(p.name)}</td><td>${esc(p.category)}</td>${byInv.length ? `<td>${esc(p.involvement)}</td>` : ''}<td>${esc(p.district)}</td></tr>`).join('')}
</tbody></table></div></details></section>`;
}

module.exports = { badanActivity, seed, importYear, programsFromCsv, parseCsv, render, years, isHidden, setHidden };
