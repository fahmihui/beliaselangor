// Reference lists seeded into the database on start. Codes are stable keys;
// names can be corrected later without breaking member records.
//
// Source for districts and bodies: Penyata Tahunan MBS 2024, "Wakil-Wakil Tetap"
// lists (pp. 2-3), checked against the PDF on 2026-12-10, with
// the Ahli Gabungan / Badan Bersekutu split confirmed by MBS on 2026-12-09.

const DISTRICTS = [
  ['gombak', 'Gombak'],
  ['hulu-langat', 'Hulu Langat'],
  ['hulu-selangor', 'Hulu Selangor'],
  ['kuala-langat', 'Kuala Langat'],
  ['kuala-selangor', 'Kuala Selangor'],
  ['klang', 'Klang'],
  ['petaling', 'Petaling'],
  ['sabak-bernam', 'Sabak Bernam'],
  ['sepang', 'Sepang'],
];

// kind: 'gabungan' (Ahli Gabungan, voting) or 'bersekutu' (Badan Bersekutu,
// cannot vote or stand for election: Perlembagaan 5.2, 8.1).
const AFFILIATES = [
  // Names and order exactly as "Senarai Wakil Tetap Badan Gabungan / Badan
  // Bersekutu", Penyata Tahunan MBS 2024 (pp. 2-3).
  // MAYC and MIYC are spelled out (full names from the same report) at MBS's
  // request on 2026-12-27.
  ['mayc', 'Persatuan Kelab-Kelab Belia Malaysia (MAYC)', 'gabungan'],
  ['4b', 'Gerakan Belia 4B', 'gabungan'],
  ['gpms', 'Gabungan Pelajar Melayu Semenanjung (GPMS)', 'gabungan'],
  ['abim', 'Angkatan Belia Islam Malaysia (ABIM)', 'gabungan'],
  ['pepias', 'Persatuan Pelajar Islam Selangor Darul Ehsan (PEPIAS)', 'gabungan'],
  ['gbbm', 'Gerakan Belia Bersatu Malaysia (GBBM)', 'gabungan'],
  ['hyo', 'Majlis Belia Hindu (HYO)', 'gabungan'],
  ['ymm', 'Persatuan Pemuda Malaysia (YMM)', 'gabungan'],
  ['xiang-lian', 'Persatuan Belia Xiang Lian', 'gabungan'],
  ['buddhist', 'Persatuan Belia Buddhist', 'gabungan'],
  ['mkbbt', 'Majlis Kelab Bell Belia Tamil (MKBBT)', 'gabungan'],
  ['st-john', 'St. John Ambulans', 'bersekutu'],
  ['ppim', 'Pergerakan Puteri Islam Malaysia (PPIM)', 'bersekutu'],
  ['miyc', 'Majlis Belia India Malaysia (MIYC)', 'gabungan'],
  ['pandu-puteri', 'Persatuan Pandu Puteri', 'bersekutu'],
  ['pengakap', 'Majlis Pengakap Negeri Selangor', 'bersekutu'],
  ['jci-petaling', 'JCI Petaling', 'bersekutu'],
  ['briged-putera', 'Briged Putera', 'bersekutu'],
  ['briged-puteri', 'Briged Puteri', 'bersekutu'],
  ['kppms', 'KPPMS', 'bersekutu'],
  ['wi', 'Perkumpulan Wanita (WI)', 'bersekutu'],
  // Not in the 2024 report; added at MBS's request on 2026-12-27.
  ['myha', 'Persatuan Asrama Belia Malaysia (MYHA) Negeri Selangor', 'bersekutu'],
];

// GUESS: interest categories for matching members to programs. MBS should
// review this list; codes stay stable if names change.
const INTERESTS = [
  ['kepimpinan', 'Kepimpinan'],
  ['keusahawanan', 'Keusahawanan'],
  ['sukan', 'Sukan & rekreasi'],
  ['kesihatan', 'Kesihatan & kecergasan'],
  ['sukarelawan', 'Kesukarelawanan & khidmat masyarakat'],
  ['seni-budaya', 'Seni & budaya'],
  ['digital', 'Teknologi & digital'],
  ['media', 'Media & komunikasi'],
  ['kerjaya', 'Kerjaya & kemahiran (TVET)'],
  ['agama', 'Agama & kerohanian'],
  ['alam-sekitar', 'Alam sekitar'],
  ['pertanian', 'Pertanian & agro'],
  ['antarabangsa', 'Hubungan antarabangsa'],
  ['politik-dasar', 'Dasar awam & advokasi'],
];

// GUESS: education levels, highest attained or current.
const EDUCATION_LEVELS = [
  ['sekolah', 'Masih bersekolah'],
  ['spm', 'SPM / setaraf'],
  ['stpm', 'STPM / Matrikulasi / Asasi'],
  ['sijil', 'Sijil kemahiran (SKM / TVET)'],
  ['diploma', 'Diploma'],
  ['ijazah', 'Ijazah Sarjana Muda'],
  ['sarjana', 'Sarjana'],
  ['phd', 'Doktor Falsafah (PhD)'],
  ['lain', 'Lain-lain'],
];

const GENDERS = [['L', 'Lelaki'], ['P', 'Perempuan']];

// Kaum: optional, answered by the member. Only totals are shown to admins.
const RACES = [['melayu', 'Melayu'], ['cina', 'Cina'], ['india', 'India'], ['lain', 'Lain-lain']];

// GUESS: starting forum categories. MBS can rename or add more.
const FORUM_CATEGORIES = [
  ['umum', 'Sembang umum', 'Perbincangan bebas sesama belia Selangor.'],
  ['idea', 'Idea & cadangan', 'Cadangan program dan penambahbaikan untuk MBS.'],
  ['program', 'Program & aktiviti', 'Pengalaman, soalan dan gambar program MBS.'],
  ['kerjaya', 'Kerjaya & pendidikan', 'Peluang kerja, biasiswa, latihan dan tips belajar.'],
  ['keusahawanan', 'Keusahawanan', 'Bina perniagaan, cari rakan kongsi, kongsi pengalaman.'],
  ['sukarelawan', 'Kesukarelawanan', 'Cari dan tawar sukarelawan untuk aktiviti komuniti.'],
];

// Jawatan a member can hold in a badan or MBS Daerah. A guess at the usual
// committee posts; 'lain' lets them type their own.
const POSITIONS = [
  ['presiden', 'Pengerusi / Presiden / YDP'],
  ['pengerusi-tetap', 'Pengerusi Tetap'],
  ['timbalan-pengerusi-tetap', 'Timbalan Pengerusi Tetap'],
  ['timbalan-presiden', 'Timbalan Presiden / Timbalan Pengerusi'],
  ['naib-presiden', 'Naib Presiden / Naib Pengerusi'],
  ['setiausaha', 'Setiausaha'],
  ['penolong-setiausaha', 'Penolong Setiausaha'],
  ['setiausaha-agung', 'Setiausaha Agung'],
  ['penolong-setiausaha-agung', 'Penolong Setiausaha Agung'],
  ['bendahari', 'Bendahari'],
  ['penolong-bendahari', 'Penolong Bendahari'],
  ['ketua-biro', 'Ketua Biro / Exco'],
  ['ketua-penerangan', 'Ketua Penerangan'],
  ['ajk', 'Ahli Jawatankuasa'],
  ['pemeriksa', 'Pemeriksa Kira-kira / Juru Audit'],
  ['lain', 'Lain-lain (nyatakan)'],
];
const MAX_POSITIONS = 3;

module.exports = { DISTRICTS, AFFILIATES, INTERESTS, EDUCATION_LEVELS, GENDERS, RACES, FORUM_CATEGORIES, POSITIONS, MAX_POSITIONS };
