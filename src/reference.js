// Reference lists seeded into the database on start. Codes are stable keys;
// names can be corrected later without breaking member records.
//
// Source for districts and bodies: Penyata Tahunan MBS 2024 (pp. 1-3), with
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
  ['mayc', 'MAYC', 'gabungan'],
  ['4b', 'Gerakan Belia 4B', 'gabungan'],
  ['gpms', 'Gabungan Pelajar Melayu Semenanjung (GPMS)', 'gabungan'],
  ['abim', 'Angkatan Belia Islam Malaysia (ABIM)', 'gabungan'],
  ['pepias', 'PEPIAS', 'gabungan'],
  ['gbbm', 'GBBM', 'gabungan'],
  ['hyo', 'Majlis Belia Hindu (HYO)', 'gabungan'],
  ['ymm', 'Persatuan Pemuda Malaysia (YMM)', 'gabungan'],
  ['xiang-lian', 'Persatuan Belia Xiang Lian', 'gabungan'],
  ['buddhist', 'Persatuan Belia Buddhist', 'gabungan'],
  ['mkbbt', 'MKBBT', 'gabungan'],
  ['miyc', 'MIYC', 'gabungan'],
  ['st-john', 'St. John Ambulans', 'bersekutu'],
  ['pengakap', 'Majlis Pengakap Negeri Selangor', 'bersekutu'],
  ['pandu-puteri', 'Persatuan Pandu Puteri', 'bersekutu'],
  ['briged-putera', 'Briged Putera', 'bersekutu'],
  ['briged-puteri', 'Briged Puteri', 'bersekutu'],
  ['kppms', 'KPPMS', 'bersekutu'],
  ['wi', 'Perkumpulan Wanita (WI)', 'bersekutu'],
  ['jci-petaling', 'JCI Petaling', 'bersekutu'],
  ['ppim', 'Puteri Islam Malaysia (PPIM)', 'bersekutu'],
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

// GUESS: starting forum categories. MBS can rename or add more.
const FORUM_CATEGORIES = [
  ['umum', 'Sembang umum', 'Perbincangan bebas sesama belia Selangor.'],
  ['idea', 'Idea & cadangan', 'Cadangan program dan penambahbaikan untuk MBS.'],
  ['program', 'Program & aktiviti', 'Pengalaman, soalan dan gambar program MBS.'],
  ['kerjaya', 'Kerjaya & pendidikan', 'Peluang kerja, biasiswa, latihan dan tips belajar.'],
  ['keusahawanan', 'Keusahawanan', 'Bina perniagaan, cari rakan kongsi, kongsi pengalaman.'],
  ['sukarelawan', 'Kesukarelawanan', 'Cari dan tawar sukarelawan untuk aktiviti komuniti.'],
];

module.exports = { DISTRICTS, AFFILIATES, INTERESTS, EDUCATION_LEVELS, GENDERS, FORUM_CATEGORIES };
