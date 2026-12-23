// Papan pendahulu: Mata Belia earned in the current points year.
//
// "Earned" counts every ledger row except redemptions, so spending points on
// rewards later never pulls a member down the table. Penalties (a removed
// forum topic, a no-show) do count, because they are negative earnings.
//
// The points year runs from POINTS_YEAR_START (YYYY-MM-DD, Malaysia time) or,
// when that is not set, from 1 January of the current year. MBS plans to run it
// from one AGM to the next; set POINTS_YEAR_START to the day after the AGM once
// the date is known.
//
// Ties share a rank (1, 2, 2, 4). Within a tie, whoever reached the total first
// is listed first.

const PAGE = 20;

// Midnight Malaysia time (UTC+8) on a YYYY-MM-DD date, as the ledger stores
// times: 'YYYY-MM-DD HH:MM:SS' in UTC.
function mytMidnightUtc(ymd) {
  const t = Date.parse(`${ymd}T00:00:00+08:00`);
  return new Date(t).toISOString().replace('T', ' ').slice(0, 19);
}

function yearStart({ now = new Date(), configured = process.env.POINTS_YEAR_START } = {}) {
  if (configured && /^\d{4}-\d{2}-\d{2}$/.test(configured) && !Number.isNaN(Date.parse(configured))) {
    return { ymd: configured, utc: mytMidnightUtc(configured) };
  }
  const year = new Date(now.getTime() + 8 * 3600e3).getUTCFullYear();
  const ymd = `${year}-01-01`;
  return { ymd, utc: mytMidnightUtc(ymd) };
}

// Short label for a badan: the abbreviation in brackets when the name has one.
const shortName = (name) => (name && /\(([^)]+)\)\s*$/.exec(name)?.[1]) || name || '';

function rank(rows) {
  let prev = null, r = 0;
  return rows.map((row, i) => {
    if (row.points !== prev) { r = i + 1; prev = row.points; }
    return { ...row, rank: r };
  });
}

// A finished calendar year (e.g. 2026), kept viewable after the new year starts.
// null when the year is not over yet or is not a year we can show.
function pastYear(y, now = new Date()) {
  const cur = Number(yearStart({ now }).ymd.slice(0, 4));
  if (!/^20\d\d$/.test(String(y ?? '')) || Number(y) < 2026 || Number(y) >= cur) return null;
  return { year: Number(y), since: mytMidnightUtc(`${y}-01-01`), until: mytMidnightUtc(`${Number(y) + 1}-01-01`) };
}
const FOREVER = '9999';

// Every member with points this year, ranked. Staff (role admin) and deleted
// accounts are left out. Optional filters by district or badan code.
function standings(db, { since, until = FOREVER, district, affiliate } = {}) {
  const where = ['m.deleted_at IS NULL', "m.role = 'member'"], args = [since, until];
  if (district) { where.push('d.code = ?'); args.push(district); }
  if (affiliate) { where.push('a.code = ?'); args.push(affiliate); }
  const rows = db.prepare(`SELECT m.id AS member_id, m.name, m.avatar, d.name AS district_name,
      a.name AS affiliate_name, m.affiliate_other, SUM(l.delta) AS points, MAX(l.created_at) AS last_at
    FROM points_ledger l JOIN members m ON m.id = l.member_id
    LEFT JOIN districts d ON d.id = m.district_id LEFT JOIN affiliates a ON a.id = m.affiliate_id
    WHERE l.source_type != 'redemption' AND l.created_at >= ? AND l.created_at < ? AND ${where.join(' AND ')}
    GROUP BY m.id HAVING SUM(l.delta) > 0
    ORDER BY points DESC, last_at ASC, m.name COLLATE NOCASE`).all(...args);
  return rank(rows.map((r) => ({ ...r, affiliate_short: shortName(r.affiliate_name) || r.affiliate_other || '' })));
}

// Badan ranked by the points their members earned this year, with how many of
// their members earned any. Members of no listed badan are not grouped.
function affiliateStandings(db, { since, until = FOREVER } = {}) {
  const rows = db.prepare(`SELECT a.code, a.name, a.kind, SUM(t.points) AS points, COUNT(*) AS members
    FROM (SELECT l.member_id, SUM(l.delta) AS points FROM points_ledger l
          WHERE l.source_type != 'redemption' AND l.created_at >= ? AND l.created_at < ? GROUP BY l.member_id HAVING SUM(l.delta) > 0) t
    JOIN members m ON m.id = t.member_id JOIN affiliates a ON a.id = m.affiliate_id
    WHERE m.role = 'member'
    GROUP BY a.id ORDER BY points DESC, a.name`).all(since, until);
  return rank(rows.map((r) => ({ ...r, short: shortName(r.name) })));
}

module.exports = { PAGE, yearStart, pastYear, standings, affiliateStandings, shortName, mytMidnightUtc };
