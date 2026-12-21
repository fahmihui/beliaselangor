// Laman Utama Portal Ahli (/program): the sections shown around the program
// list so the page is never empty: the member's own summary card, recent MBS
// programs, Inisiatif KBS (kept by Admin at /admin/kbs), Ajak kawan, Berita MBS
// (pulled from beliaselangor.com) and the Badan Gabungan directory.
const svc = require('./programs');
const board = require('./leaderboard');
const { UserError } = require('./errors');

const SITE = (process.env.MAIN_SITE_URL || 'https://beliaselangor.com').replace(/\/+$/, '');

// ---------- Program terkini (already held) ----------
// Published programs that have ended, newest first, that memberId may see.
function recentPrograms(db, memberId, { limit = 3, nowIso = new Date().toISOString() } = {}) {
  return db.prepare(`SELECT p.*, (SELECT updated_at FROM program_posters pp WHERE pp.program_id = p.id) AS poster_at,
      (SELECT COUNT(*) FROM registrations r WHERE r.program_id = p.id AND r.status = 'attended') AS attended
    FROM programs p WHERE p.status = 'published' AND p.ends_at < ? AND ${svc.VISIBLE_SQL}
    ORDER BY p.ends_at DESC LIMIT ?`).all(nowIso, ...svc.visibleArgs(memberId), limit);
}

// ---------- Inisiatif KBS ----------
// Admin keeps a short list of Kementerian Belia dan Sukan initiatives with a
// link to the source. The first two are seeded once when the table is made.
const KBS_SEED = [
  ['Geran SejaTi MADANI untuk persatuan belia',
    'Geran Program Sejahtera Komuniti MADANI sehingga RM100,000 bagi setiap persatuan belia berdaftar dengan Pejabat Pendaftar Pertubuhan Belia (ROY). Peruntukan keseluruhan RM250 juta.',
    'https://berita.rtm.gov.my/?p=427948', '2026-02-08'],
  ['Pelan Tindakan Pembangunan Belia 2035',
    'Pelan tujuh teras termasuk kepimpinan digital, AI, pendidikan dan pekerjaan, dilancarkan sempena Hari Belia Negara 2026.',
    'https://www.utusan.com.my/nasional/2026/05/kerajaan-lancar-pelan-tindakan-pembangunan-belia-2035/', '2026-05-15'],
];

function ensureKbs(db) {
  const had = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kbs_items'`).get();
  db.exec(`CREATE TABLE IF NOT EXISTS kbs_items (
    id         INTEGER PRIMARY KEY,
    title      TEXT NOT NULL,
    summary    TEXT,
    url        TEXT,
    dated      TEXT,                    -- YYYY-MM-DD, shown on the card
    created_by INTEGER REFERENCES members(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  if (!had) {
    const ins = db.prepare('INSERT INTO kbs_items (title, summary, url, dated) VALUES (?, ?, ?, ?)');
    for (const r of KBS_SEED) ins.run(...r);
  }
}

const listKbs = (db, limit = 50) => db.prepare('SELECT * FROM kbs_items ORDER BY dated DESC, id DESC LIMIT ?').all(limit);

function parseKbs(body) {
  const clip = (v, n) => String(v ?? '').trim().slice(0, n);
  const title = clip(body.title, 160);
  if (!title) throw new UserError('Tajuk diperlukan.');
  const url = clip(body.url, 500);
  const dated = clip(body.dated, 10);
  return {
    title,
    summary: clip(body.summary, 400) || null,
    url: /^https:\/\/[^\s"'<>]+$/i.test(url) ? url : null,
    dated: /^\d{4}-\d{2}-\d{2}$/.test(dated) ? dated : new Date().toISOString().slice(0, 10),
  };
}

const addKbs = (db, v, by) => db.prepare('INSERT INTO kbs_items (title, summary, url, dated, created_by) VALUES (?, ?, ?, ?, ?)')
  .run(v.title, v.summary, v.url, v.dated, by).lastInsertRowid;
const deleteKbs = (db, id) => db.prepare('DELETE FROM kbs_items WHERE id = ?').run(id);

// ---------- Berita MBS (WordPress REST on the main site) ----------
// Cached in memory for 30 minutes. A failed fetch keeps the last good list;
// with nothing cached the section is simply left out.
const NEWS_TTL = 30 * 60 * 1000;
let news = { at: 0, items: [], pending: null };

const decode = (s) => String(s || '').replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();

async function fetchNews(fetchImpl = fetch) {
  const url = `${SITE}/wp-json/wp/v2/posts?categories=4&per_page=3&_embed=wp:featuredmedia&_fields=id,date,link,title,_links,_embedded`;
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`berita ${r.status}`);
  const rows = await r.json();
  return rows.map((p) => {
    const media = p._embedded?.['wp:featuredmedia']?.[0];
    const sizes = media?.media_details?.sizes || {};
    return {
      title: decode(p.title?.rendered),
      link: String(p.link || '').startsWith(SITE) ? p.link : `${SITE}/category/berita/`,
      date: String(p.date || '').slice(0, 10),
      image: (sizes.medium_large || sizes.large || sizes.medium || {}).source_url || media?.source_url || null,
    };
  });
}

function refreshNews(fetchImpl) {
  if (!news.pending) {
    news.pending = fetchNews(fetchImpl)
      .then((items) => { news = { at: Date.now(), items, pending: null }; })
      .catch((e) => { console.warn('[berita]', e.message); news = { ...news, at: Date.now() - NEWS_TTL + 5 * 60 * 1000, pending: null }; });
  }
  return news.pending;
}

// Waits at most waitMs on the very first load; after that serves the cache
// and refreshes in the background.
async function latestNews({ waitMs = 2500, fetchImpl } = {}) {
  if (Date.now() - news.at > NEWS_TTL) {
    const p = refreshNews(fetchImpl);
    if (!news.items.length) await Promise.race([p, new Promise((r) => setTimeout(r, waitMs))]);
  }
  return news.items;
}
const _setNews = (items) => { news = { at: items ? Date.now() : 0, items: items || [], pending: null }; };

// ---------- Badan Gabungan & Bersekutu ----------
// [reference code, short name, logo abbreviation on the main site, link]
// Links and logos as in wordpress/mbs-hub/views/data.php.
const ORGS = [
  ['abim', 'ABIM', 'abim', 'https://linktr.ee/abimselangor'],
  ['4b', 'Belia 4B', '4b', 'https://www.tiktok.com/@belia_4b_selangor'],
  ['gbbm', 'GBBM', 'gbbm', 'https://www.facebook.com/gbbmselangor'],
  ['gpms', 'GPMS', 'gpms', 'https://www.instagram.com/gpms.selangor'],
  ['hyo', 'HYO', 'hyo', 'https://www.facebook.com/profile.php?id=100084703862337'],
  ['mkbbt', 'MKBBT', 'mkbbt', 'https://www.instagram.com/kbbtpj_official/'],
  ['miyc', 'MIYC', 'miyc', 'https://www.instagram.com/miycselangor'],
  ['mayc', 'MAYC', 'mayc', 'https://www.facebook.com/maycselangor'],
  ['pepias', 'PEPIAS', 'pepias', 'https://linktr.ee/PEPIASOfficial'],
  ['ymm', 'YMM', 'ymm', 'https://www.facebook.com/YMM.Selangor'],
  ['xiang-lian', 'Xiang Lian', 'xl', 'https://www.facebook.com/zxqsel'],
  ['buddhist', 'Belia Buddhist', 'pbb', 'https://www.facebook.com/YBAMKLSELSLC'],
  ['ppim', 'PPIM', 'ppim', 'https://www.facebook.com/ppim.pnselangor'],
  ['pengakap', 'Pengakap', 'ppm', 'https://www.instagram.com/ppmnegeriselangor'],
  ['st-john', 'St John', 'sjam', 'https://www.facebook.com/sjamsde'],
  ['jci-petaling', 'JCI PJ', 'jci', 'https://www.facebook.com/jcipetalingjaya'],
  ['pandu-puteri', 'Pandu Puteri', 'ppp', 'https://www.facebook.com/panduputerimalaysia'],
  ['briged-putera', 'Briged Putera', 'bp', 'https://www.facebook.com/bbmalaysia'],
  ['briged-puteri', 'Briged Puteri', 'bpi', 'https://www.facebook.com/gbmalaysia'],
  ['kppms', 'KPPMS', 'kppms', 'https://www.facebook.com/kppms'],
  ['wi', 'WI', 'wi', 'https://www.facebook.com/profile.php?id=100080038800751'],
];

function orgs(db) {
  const rows = db.prepare(`SELECT a.code, a.name, a.kind, COUNT(m.id) AS members FROM affiliates a
    LEFT JOIN members m ON m.affiliate_id = a.id AND m.deleted_at IS NULL GROUP BY a.id`).all();
  const by = new Map(rows.map((r) => [r.code, r]));
  return ORGS.filter(([code]) => by.has(code)).map(([code, short, abbr, link]) => ({
    code, short, link, name: by.get(code).name, kind: by.get(code).kind, members: by.get(code).members,
    logo: `${SITE}/wp-content/uploads/2026/12/logo-bg-${abbr}.jpg`,
  }));
}
const directoryUrl = `${SITE}/badan-gabungan/`;

// ---------- Kad ringkas ahli (only ever shown to that member) ----------
function memberSummary(db, profile) {
  const ranked = board.standings(db, { since: board.yearStart().utc });
  const mine = ranked.find((r) => r.member_id === profile.id);
  const checks = [
    ['Maklumat asas & IC', !!(profile.ic_hash && profile.gender && profile.district_id && profile.consent_at)],
    ['Nama pengguna', !!profile.username],
    ['Avatar', !!profile.avatar],
    ['No. telefon', !!profile.phone],
    ['Pendidikan', !!profile.education_level],
    ['Minat', profile.interests?.length > 0],
    ['Jawatan', profile.has_position != null],
    ['Siapa perkenalkan MBS', !!profile.referral_source],
  ];
  const done = checks.filter(([, ok]) => ok).length;
  const attended = db.prepare(`SELECT COUNT(*) AS n FROM registrations WHERE member_id = ? AND status = 'attended'`).get(profile.id).n;
  const referred = db.prepare('SELECT COUNT(*) AS n FROM members WHERE referrer_id = ? AND deleted_at IS NULL').get(profile.id).n;
  return {
    balance: svc.pointsBalance(db, profile.id),
    rank: mine?.rank || null,
    rankedCount: ranked.length,
    profilePct: Math.round((done / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([k]) => k),
    attended,
    referred,
  };
}

module.exports = {
  SITE, recentPrograms, ensureKbs, listKbs, parseKbs, addKbs, deleteKbs, KBS_SEED,
  latestNews, fetchNews, _setNews, orgs, directoryUrl, memberSummary,
};
