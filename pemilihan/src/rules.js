// Election rules for Pemilihan MBS Sesi 2027-2028.
//
// Sources (in project files): SYARAT-SYARAT PENCALONAN, TATACARA PEMILIHAN,
// BORANG PENCALONAN (2024 versions) and Perlembagaan MBS (2020, pindaan 2023),
// with changes the Setiausaha Agung confirmed on 2026-12-09:
// - born in 1997 or later (setting min_birth_year), no permanent job needed;
// - Badan Bersekutu cannot stand or be pencadang, but may be penyokong;
// - nominations are confirmed by the JK before the AGM under a Majlis
//   Tertinggi ruling (Fasal 24.1); voting happens at the AGM.

// Posts contested (Perlembagaan 13.1-13.2, 11.8(g), 22.1). Order = seniority:
// a candidate may stand for one post only.
const POSITIONS = [
  { code: 'pengerusi-tetap', name: 'Pengerusi Tetap', seats: 1 },
  { code: 'timbalan-pengerusi-tetap', name: 'Timbalan Pengerusi Tetap', seats: 1 },
  { code: 'presiden', name: 'Presiden', seats: 1 },
  { code: 'timbalan-presiden', name: 'Timbalan Presiden', seats: 1 },
  { code: 'naib-presiden', name: 'Naib Presiden', seats: 3 },
  { code: 'ahli-majlis', name: 'Ahli Majlis Biasa', seats: 6 },
  { code: 'juru-audit', name: 'Juru Audit (Pemeriksa Kira-Kira)', seats: 2 },
];
const POSITION = Object.fromEntries(POSITIONS.map((p) => [p.code, p]));

// Organisations, from Penyata Tahunan MBS 2024. Same codes as the member app
// (src/reference.js there) so records can be matched later.
const DISTRICTS = [
  ['gombak', 'Gombak'], ['hulu-langat', 'Hulu Langat'], ['hulu-selangor', 'Hulu Selangor'],
  ['kuala-langat', 'Kuala Langat'], ['kuala-selangor', 'Kuala Selangor'], ['klang', 'Klang'],
  ['petaling', 'Petaling'], ['sabak-bernam', 'Sabak Bernam'], ['sepang', 'Sepang'],
];
const GABUNGAN = [
  ['mayc', 'MAYC'], ['4b', 'Gerakan Belia 4B'], ['gpms', 'Gabungan Pelajar Melayu Semenanjung (GPMS)'],
  ['abim', 'Angkatan Belia Islam Malaysia (ABIM)'], ['pepias', 'Persatuan Pelajar Islam Selangor Darul Ehsan (PEPIAS)'],
  ['gbbm', 'Gerakan Belia Bersatu Malaysia (GBBM)'], ['hyo', 'Majlis Belia Hindu (HYO)'],
  ['ymm', 'Persatuan Pemuda Malaysia (YMM)'], ['xiang-lian', 'Persatuan Belia Xiang Lian'],
  ['buddhist', 'Persatuan Belia Buddhist'], ['mkbbt', 'Majlis Kelab Bell Belia Tamil (MKBBT)'], ['miyc', 'MIYC'],
];
const BERSEKUTU = [
  ['st-john', 'St. John Ambulans'], ['pengakap', 'Majlis Pengakap Negeri Selangor'],
  ['pandu-puteri', 'Persatuan Pandu Puteri'], ['briged-putera', 'Briged Putera'], ['briged-puteri', 'Briged Puteri'],
  ['kppms', 'KPPMS'], ['wi', 'Perkumpulan Wanita (WI)'], ['jci-petaling', 'JCI Petaling'],
  ['ppim', 'Puteri Islam (PPIM)'],
];
const ORGS = {};
for (const [c, n] of DISTRICTS) ORGS[`daerah:${c}`] = { code: `daerah:${c}`, name: `MBS Daerah ${n}`, kind: 'daerah' };
for (const [c, n] of GABUNGAN) ORGS[c] = { code: c, name: n, kind: 'gabungan' };
for (const [c, n] of BERSEKUTU) ORGS[c] = { code: c, name: n, kind: 'bersekutu' };

const orgName = (code) => ORGS[code]?.name || code || '';
// Who may stand / be pencadang: MBS Daerah and Ahli Gabungan (Perlembagaan 5.2, 8.1).
const canStand = (code) => ['daerah', 'gabungan'].includes(ORGS[code]?.kind);

const SYARAT = [
  'Warganegara Malaysia (Perlembagaan Fasal 20.1).',
  'Lahir pada tahun {minYear} atau selepasnya, dan berumur sekurang-kurangnya 18 tahun pada hari pemilihan.',
  'Tidak diisytiharkan bankrap (sertakan penyata status insolvensi terkini).',
  'Wakil MBS Daerah atau Ahli Gabungan MBS. Wakil Badan Bersekutu tidak boleh bertanding (Fasal 5.2 dan 8.1).',
  'Mendapat kebenaran pertubuhan: borang pencalonan ditandatangani dan dicop oleh pertubuhan.',
  'Yuran pertubuhan dijelaskan sekurang-kurangnya 7 hari sebelum Mesyuarat Agung (Fasal 7.5).',
  'Bertanding bagi SATU jawatan sahaja. Jika dicalonkan bagi lebih daripada satu jawatan, jawatan tertinggi diambil kira.',
  'Pencadang daripada pertubuhan yang sama dengan calon. Penyokong daripada pertubuhan lain (Badan Bersekutu dibenarkan menjadi penyokong).',
  'Setiap pencadang dan penyokong hanya boleh mencadang atau menyokong seorang calon bagi setiap jawatan.',
  'Calon Juru Audit bukan pegawai MBS (Fasal 22.1).',
  'Tidak perlu mempunyai pekerjaan tetap untuk layak bertanding.',
];

function birthYearOk(birthDate, minYear) {
  return Number(String(birthDate).slice(0, 4)) >= Number(minYear);
}

module.exports = { POSITIONS, POSITION, ORGS, DISTRICTS, GABUNGAN, BERSEKUTU, orgName, canStand, SYARAT, birthYearOk };
