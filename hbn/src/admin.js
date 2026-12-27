// Organiser screen (/urus), BM only. Every public text has a BM and an EN box.
const { esc, pick, dateRange, clock, dayCount } = require('./views');

const page = (title, body, admin) => `<!DOCTYPE html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Urus HBN Selangor</title>
<link rel="icon" href="/img/hbn.png"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bowlby+One&family=Figtree:wght@400;600;700;800&display=swap"><link rel="stylesheet" href="/site.css"></head><body class="adm">
<header><div class="in"><a class="lg" href="/urus"><img src="/img/hbn.png" alt="" width="52" height="46"><span>Urus HBN<br>Selangor</span></a>${admin ? '<nav aria-label="Menu"><a href="/urus">Urus</a><a href="/">Lihat laman</a></nav><form method="post" action="/urus/keluar"><button class="lk2">Log keluar</button></form>' : ''}</div></header><main class="in" id="main">${body}</main></body></html>`;

const note = (n) => (n ? `<p class="msg${n.error ? ' er' : ''}" role="${n.error ? 'alert' : 'status'}">${esc(n.text)}</p>` : '');
const field = (label, name, value, attr = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attr}></label>`;
const area = (label, name, value) => `<label>${label}<textarea name="${name}" rows="3" maxlength="600">${esc(value)}</textarea></label>`;

const loginPage = (n) => page('Log masuk', `<section class="sec nar"><h1>Log masuk penganjur</h1>${note(n)}<form method="post" action="/urus/masuk">${field('E-mel', 'email', '', 'type="email" required autocomplete="username"')}${field('Kata laluan', 'password', '', 'type="password" required autocomplete="current-password"')}<button class="btn">Log masuk</button></form></section>`);

function dashboard({ editions, announcements, admin, msg }) {
  const a = editions.find((e) => e.status === 'active');
  return page('Urus', `<section class="sec"><h1>Edisi ${a.year}</h1><p class="lead">${esc([dateRange(a.data, 'ms'), pick(a.data.venue, 'ms')].filter(Boolean).join(', ') || 'Tarikh dan lokasi belum ditetapkan.')}</p>${note(msg)}<p><a class="btn n" href="/urus/${a.year}">Kemas kini edisi ${a.year}</a></p></section>
<section class="sec"><h2>Umumkan sekarang</h2><p class="mut">Muncul di bahagian atas laman utama serta-merta.</p><form method="post" action="/urus/pengumuman">${field('Mesej (BM)', 'ms', '', 'required maxlength="160"')}${field('Mesej (English, pilihan)', 'en', '', 'maxlength="160"')}<button class="btn">Siarkan</button></form>
${announcements.length ? `<ul class="rows">${announcements.map((x) => `<li><span>${esc(x.ms)}${x.en ? `<br><span class="mut">${esc(x.en)}</span>` : ''}</span><form method="post" action="/urus/pengumuman/${x.id}/padam"><button class="lk2">Turunkan</button></form></li>`).join('')}</ul>` : ''}</section>
<section class="sec"><h2>Arkib</h2><ul class="rows">${editions.filter((e) => e.status === 'archived').map((e) => `<li><span><b>${e.year}</b> ${esc(pick(e.data.venue, 'ms'))}</span><a href="/urus/${e.year}">Kemas kini</a></li>`).join('')}</ul></section>
<section class="sec"><h2>Tutup edisi ${a.year}</h2><p>Edisi ${a.year} dipindahkan ke arkib, pengumuman diturunkan, pautan pendaftaran dibuang, dan halaman kosong untuk ${a.year + 1} dibuka di laman utama.</p><form method="post" action="/urus/tutup">${field(`Taip ${a.year} untuk mengesahkan`, 'confirm', '', 'required inputmode="numeric" autocomplete="off"')}<button class="btn">Tutup edisi ${a.year}</button></form></section>`, admin);
}

function editPage({ edition, admin, msg }) {
  const d = edition.data, y = edition.year, n = Math.max(dayCount(d), 2);
  const opts = (sel) => Array.from({ length: n }, (_, i) => `<option value="${i + 1}"${sel === i + 1 ? ' selected' : ''}>Hari ${i + 1}</option>`).join('');
  const item = (p, i) => `<form method="post" action="/urus/${y}/atur-cara" class="prog"><input type="hidden" name="i" value="${p ? i : ''}"><label>Hari<select name="day">${opts(p?.[0])}</select></label>${field('Masa', 'time', p?.[1] || '', 'type="time" required')}${field('Acara (BM)', 'ms', p ? pick(p[2], 'ms') : '', 'required maxlength="140"')}${field('Acara (English, pilihan)', 'en', p && Array.isArray(p[2]) ? p[2][1] : '', 'maxlength="140"')}${field('Tempat', 'place', p ? pick(p[3], 'ms') : '', 'maxlength="100"')}<div class="row"><button class="btn n">${p ? 'Simpan' : 'Tambah'}</button>${p ? '<button class="lk2" name="del" value="1" formnovalidate>Padam</button>' : ''}</div></form>`;
  return page(`Edisi ${y}`, `<section class="sec"><a href="/urus"><b>Kembali</b></a><h1>Edisi ${y}</h1>${note(msg)}<form method="post" action="/urus/${y}/butiran"><div class="two">${field('Tarikh mula', 'start', d.start, 'type="date"')}${field('Tarikh tamat', 'end', d.end, 'type="date"')}</div>${field('Lokasi', 'venue', pick(d.venue, 'ms'), 'maxlength="140"')}${field('Tema', 'theme', pick(d.theme, 'ms'), 'maxlength="100"')}${area('Pengenalan (BM)', 'intro_ms', pick(d.intro, 'ms'))}${area('Pengenalan (English)', 'intro_en', d.intro[1] || '')}${edition.status === 'active' ? field('Pautan pendaftaran (pilihan)', 'register', d.register || '', 'type="url" placeholder="https://"') : ''}<button class="btn">Simpan butiran</button></form></section>
<section class="sec"><h2>Atur cara</h2>${d.programme.map((p, i) => `<details><summary>Hari ${p[0]}, ${clock(p[1], 'ms')}: ${esc(pick(p[2], 'ms'))}</summary>${item(p, i)}</details>`).join('')}<h3>Tambah acara</h3>${item()}</section>
<section class="sec"><h2>Gambar</h2><form method="post" action="/urus/${y}/gambar" enctype="multipart/form-data"><label>Pilih gambar (JPG, PNG atau WebP, 8 MB setiap satu, 20 sekali)<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple required></label>${field('Kredit gambar', 'credit', 'Majlis Belia Negeri Selangor', 'required maxlength="80"')}<button class="btn">Muat naik</button></form>
<ul class="gal ph">${d.photos.map((p, i) => `<li><img src="${esc(p.src)}" alt="Gambar ${i + 1}" loading="lazy"><form method="post" action="/urus/${y}/gambar/ubah" class="row"><input type="hidden" name="src" value="${esc(p.src)}">${i ? '<button class="lk2" name="act" value="cover">Jadikan muka depan</button>' : '<b>Muka depan</b>'}<button class="lk2" name="act" value="del">Buang</button></form></li>`).join('')}</ul></section>`, admin);
}

module.exports = { loginPage, dashboard, editPage };
