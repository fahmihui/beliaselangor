// Mata Belia rates by points year (person's rules, 2026-12-23).
//
// From 1 January 2027 (Malaysia time) a program's points come from its
// Kategori Mata, and the forum and initiative rates are lower. Everything
// earned in 2026 stays in the ledger exactly as it was paid. Introducer
// points (src/referral.js) are the same in both years.
//
// Which rate applies:
//   program: the year the program STARTS, so a December program recorded late
//            still pays its own points;
//   forum and initiatives: the day the step is approved.
const START_2027 = Date.parse('2027-01-01T00:00:00+08:00');

// [code, label, points]
// Jemputan Luar is only for representing MBS at small programs and meetings; a big one such
// as HBN goes under its own level, e.g. Kebangsaan (person, 2026-12-23).
const PROGRAM_LEVELS = [
  ['antarabangsa', 'Antarabangsa', 30],
  ['kebangsaan', 'Kebangsaan', 20],
  ['negeri', 'Negeri', 10],
  ['daerah', 'Daerah', 5],
  ['jemputan-luar', 'Jemputan Luar, menjadi Wakil MBS', 3],
  ['dalaman', 'Program Dalaman MBS, anjuran MBS', 10],
];
const levelOf = (code) => PROGRAM_LEVELS.find(([c]) => c === code) || null;
const levelLabel = (code) => levelOf(code)?.[1] || '';
const usesLevels = (startsAt) => new Date(startsAt).getTime() >= START_2027;

const SHARED = {
  topicMonthlyCap: 3,
  activeRepliers: 5,
  completedMinAttendees: 10, // programme must have at least this many QR check-ins
  teamMax: 10,
};
const FORUM_2026 = { ...SHARED, topic: 10, active: 40, shortlisted: 100,
  approvedFounder: 300, approvedTeam: 50, completedFounder: 500, completedTeam: 150 };
const FORUM_2027 = { ...SHARED, topic: 1, active: 5, shortlisted: 10,
  approvedFounder: 30, approvedTeam: 5, completedFounder: 50, completedTeam: 15 };
const forumRates = (now = Date.now()) => (now >= START_2027 ? FORUM_2027 : FORUM_2026);

module.exports = { START_2027, PROGRAM_LEVELS, levelOf, levelLabel, usesLevels, forumRates };
