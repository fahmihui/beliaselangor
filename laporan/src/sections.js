// Document sections, from the Kandungan of Penyata Tahunan 2024. A file in a
// PAT folder picks its section by the number at the start of its name:
// "06 Notis PAT.pdf" -> section 6, title "Notis PAT".
const SECTIONS = {
  0: 'Penyata Tahunan Penuh',
  1: "Prakata Dato' Presiden",
  2: 'Dari Meja Setiausaha Agung',
  3: 'Ikrar Belia Malaysia',
  4: 'Lirik Lagu Belia Tonggak Negeri',
  5: 'Senarai Ahli Jawatankuasa',
  6: 'Notis Perhimpunan Agung Tahunan',
  7: 'Aturcara Majlis Perasmian',
  8: 'Aturan Urusan Mesyuarat',
  9: 'Peringatan PAT Terdahulu',
  10: 'Laporan Program & Aktiviti',
  11: 'Laporan Kewangan',
  12: 'Laporan Daerah & Badan Gabungan',
  13: 'Usul-Usul',
  14: 'Resolusi',
  15: 'Dokumen Lain',
};

// Sections for registered PAT participants only (2026-12-12, access rule changed 2026-12-14):
// Laporan Kewangan and the minutes. Kewangan also can't be downloaded.
const RESTRICTED = new Set([9, 11]);
const NO_DOWNLOAD = new Set([11]);

function parseFileName(name) {
  const base = String(name).replace(/\.[a-z0-9]{2,5}$/i, '').trim();
  const m = base.match(/^(\d{1,2})(?:[.\-_)\s]+)(.*)$/);
  let section = 15;
  let title = base;
  if (m && Number(m[1]) in SECTIONS) {
    section = Number(m[1]);
    title = m[2].trim() || SECTIONS[section];
  }
  // A file named with "kewangan" anywhere is treated as the financial report.
  if (/kewangan/i.test(base) && section === 15) section = 11;
  return {
    section,
    title: title.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim(),
    sortKey: `${String(section).padStart(2, '0')} ${base.toLowerCase()}`,
    restricted: RESTRICTED.has(section) || /kewangan/i.test(base),
    downloadable: !(NO_DOWNLOAD.has(section) || /kewangan/i.test(base)),
  };
}

// Section and label typed by the Urusetia. Access follows the section rules
// (and a label mentioning "kewangan" is treated as financial, to be safe).
function labelMeta(section, title) {
  const t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 150) || SECTIONS[section];
  const kew = /kewangan/i.test(t);
  return {
    section, title: t,
    sortKey: `${String(section).padStart(2, '0')} ${t.toLowerCase()}`,
    restricted: RESTRICTED.has(section) || kew,
    downloadable: !(NO_DOWNLOAD.has(section) || kew),
  };
}

module.exports = { SECTIONS, RESTRICTED, NO_DOWNLOAD, parseFileName, labelMeta };
