// Perayaan (celebrations) for the Buletin Bulanan greeting.
// Fixed dates repeat every year. Dates that move (lunar calendars) are listed
// per year from the Selangor public holiday list; add the next year's dates
// when they are gazetted. Admin can edit the greeting text on each issue.
const FIXED = [
  ['01-01', 'Tahun Baharu', (y) => `Selamat Tahun Baharu ${y}! Semoga tahun ini membawa lebih banyak peluang untuk belia Selangor.`],
  ['05-01', 'Hari Pekerja', () => 'Selamat Hari Pekerja kepada semua belia yang bekerja keras membina masa depan.'],
  ['08-31', 'Hari Kebangsaan', () => 'Selamat Hari Kebangsaan! Merdeka! Merdeka! Merdeka!'],
  ['09-16', 'Hari Malaysia', () => 'Selamat Hari Malaysia. Bersatu kita teguh.'],
  ['12-11', 'Hari Keputeraan DYMM Sultan Selangor', () => 'Daulat Tuanku! Sempena Hari Keputeraan Duli Yang Maha Mulia Sultan Selangor.'],
  ['12-25', 'Hari Krismas', () => 'Selamat Hari Krismas kepada ahli yang meraikannya.'],
];

const BY_YEAR = {
  // Selangor public holidays 2027 (officeholidays.com, checked 2026-12-21). Ramadan start is an estimate.
  2027: [
    ['01-22', 'Thaipusam', 'Selamat Menyambut Thaipusam kepada ahli yang meraikannya.'],
    ['02-06', 'Tahun Baharu Cina', 'Gong Xi Fa Cai! Selamat Tahun Baharu Cina kepada ahli yang meraikannya.'],
    ['02-08', 'Ramadan', 'Salam Ramadan Al-Mubarak kepada ahli yang berpuasa.'],
    ['02-24', 'Nuzul Al-Quran', 'Salam Nuzul Al-Quran.'],
    ['03-10', 'Hari Raya Aidilfitri', 'Selamat Hari Raya Aidilfitri, Maaf Zahir dan Batin.'],
    ['05-17', 'Hari Raya Aidiladha', 'Selamat Hari Raya Aidiladha.'],
    ['05-20', 'Hari Wesak', 'Selamat Hari Wesak kepada ahli yang meraikannya.'],
    ['06-06', 'Awal Muharram', 'Salam Maal Hijrah 1449H.'],
    ['06-07', 'Hari Keputeraan Yang di-Pertuan Agong', 'Daulat Tuanku! Sempena Hari Keputeraan Seri Paduka Baginda Yang di-Pertuan Agong.'],
    ['08-15', 'Maulidur Rasul', 'Salam Maulidur Rasul.'],
    ['10-29', 'Hari Deepavali', 'Selamat Hari Deepavali kepada ahli yang meraikannya.'],
  ],
};

// Celebrations in a month (YYYY-MM), in date order: [{ date: 'YYYY-MM-DD', name, greeting }].
function forMonth(ym) {
  const [y, m] = ym.split('-');
  const all = [
    ...FIXED.map(([md, name, g]) => [md, name, g(y)]),
    ...(BY_YEAR[y] || []),
  ];
  return all.filter(([md]) => md.slice(0, 2) === m).sort(([a], [b]) => a.localeCompare(b))
    .map(([md, name, greeting]) => ({ date: `${y}-${md}`, name, greeting }));
}

// The default greeting paragraph for an issue: one line per celebration.
const greetingText = (ym) => forMonth(ym).map((c) => c.greeting).join('\n');

module.exports = { forMonth, greetingText, FIXED, BY_YEAR };
