// Buletin Bulanan MBS: a monthly e-mail to every member, sent from the
// Setiausaha Agung's mailbox (sua@beliaselangor.com).
//
// An issue is written by Admin at /admin/buletin. Its content is put together
// from the portal (programs this month, last month in numbers) and the latest
// Berita on beliaselangor.com, plus a note from the Setiausaha Agung. When Admin
// sends it, the e-mail is frozen and every member is queued; a background
// worker sends the queue one by one within the mailbox's daily limit
// (Hostinger Free Business Email: 100 e-mails a day per mailbox), so a long
// list is spread over several days.
//
// Each e-mail is personalised (name, Mata Belia balance) and carries a
// one-click unsubscribe link (RFC 8058 List-Unsubscribe header too).
const crypto = require('node:crypto');
const { esc, fmtDate } = require('./views');
const pii = require('./pii');
const { pointsThisYear } = require('./programs');
const pointRules = require('./points-rules');
const referral = require('./referral');
const perayaan = require('./perayaan');
const { pollOf } = require('./newsletter-poll');

const MONTHS = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const validMonth = (ym) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym || ''));
// A special issue (Buletin khas) is keyed YYYY-MM-kN: the month it goes out in,
// then its number in that month. It sits beside the monthly issue for that month.
const isSpecial = (key) => /^\d{4}-(0[1-9]|1[0-2])-k\d{1,3}$/.test(String(key || ''));
const validKey = (key) => validMonth(key) || isSpecial(key);
const baseMonth = (key) => String(key).slice(0, 7);
const issueLabel = (issue) => isSpecial(issue.month) ? `Edisi khas · ${monthLabel(baseMonth(issue.month))}` : `Edisi ${monthLabel(issue.month)}`;
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
// Start of a month in Malaysia time, as an ISO string in UTC.
const monthStartIso = (ym) => new Date(Date.parse(`${ym}-01T00:00:00+08:00`)).toISOString();
// The SQLite datetime('now') format used by members.created_at and others.
const sqlTime = (iso) => iso.replace('T', ' ').slice(0, 19);
// The issue to suggest: this month in its first half, next month after the 15th.
function suggestedMonth(now = new Date()) {
  const myt = new Date(now.getTime() + 8 * 3600e3);
  const ym = myt.toISOString().slice(0, 7);
  return myt.getUTCDate() > 15 ? addMonths(ym, 1) : ym;
}

const DEFAULT_SIGNOFF = 'Ts. Ahmad Fahmi Adzha bin Mohd Nasarudin\nSetiausaha Agung\nMajlis Belia Negeri Selangor';
const defaultIntro = (ym) => `Apa khabar? Buletin MBS edisi ${monthLabel(ym)} dah sampai!\n\nKali ini kami kongsikan program yang dibuka untuk ahli, berita terkini dan ringkasan aktiviti bulan lalu. Jom kita baca bersama-sama.`;
const defaultOutro = () => `Kami menggalakkan anda membaca buletin ini untuk mengikuti perkembangan aktiviti, program dan peluang terkini MBS. Bersama-sama, kita terus memupuk kerjasama bermakna yang membuka pintu baharu kepada inovasi dan kecemerlangan belia Selangor.\n\nTerima kasih atas sokongan dan penglibatan berterusan anda.\n\nBelia Selangor Teguh & Mara Bersama`;

// ---------- Data ----------

function getIssue(db, id) {
  const n = db.prepare('SELECT * FROM newsletters WHERE id = ?').get(Number(id));
  if (n) n.opts = JSON.parse(n.sections || '{}');
  return n || null;
}

function listIssues(db) {
  return db.prepare(`SELECT n.*,
      (SELECT COUNT(*) FROM newsletter_sends s WHERE s.newsletter_id = n.id AND s.member_id IS NOT NULL) AS total,
      (SELECT COUNT(*) FROM newsletter_sends s WHERE s.newsletter_id = n.id AND s.member_id IS NOT NULL AND s.status = 'sent') AS sent,
      (SELECT COUNT(*) FROM newsletter_sends s WHERE s.newsletter_id = n.id AND s.member_id IS NOT NULL AND s.status = 'failed') AS failed
    FROM newsletters n ORDER BY n.month DESC`).all();
}

function progress(db, id) {
  return db.prepare(`SELECT COUNT(*) AS total, SUM(status='sent') AS sent, SUM(status='failed') AS failed, SUM(status='queued') AS queued
    FROM newsletter_sends WHERE newsletter_id = ? AND member_id IS NOT NULL`).get(Number(id));
}

// Who gets it: every live member with a confirmed e-mail (or one from before
// confirmation existed) who hasn't unsubscribed.
const RECIPIENTS_SQL = `FROM members WHERE deleted_at IS NULL AND COALESCE(newsletter_opt_out, 0) = 0 AND email_pending IS NULL AND email LIKE '%@%'`;
// An issue can be limited to one jantina and/or members who hold a jawatan
// (same test as the "Ada jawatan" filter in /admin/ahli). opts.audience = { gender: 'L'|'P'|'', position: bool }.
function audienceOf(opts) {
  const a = (opts && opts.audience) || {};
  return { gender: a.gender === 'L' || a.gender === 'P' ? a.gender : '', position: !!a.position };
}
function audienceSql(opts) {
  const a = audienceOf(opts);
  let sql = RECIPIENTS_SQL;
  if (a.gender) sql += ` AND gender = '${a.gender}'`;   // only 'L' or 'P', checked above
  if (a.position) sql += ' AND EXISTS (SELECT 1 FROM member_positions mp WHERE mp.member_id = members.id)';
  return sql;
}
function audienceLabel(opts) {
  const a = audienceOf(opts);
  if (!a.gender && !a.position) return 'Semua ahli';
  return [a.gender === 'P' ? 'Ahli perempuan' : a.gender === 'L' ? 'Ahli lelaki' : 'Semua ahli', a.position ? 'yang ada jawatan' : ''].filter(Boolean).join(' ');
}
const recipientCount = (db, opts = {}) => db.prepare(`SELECT COUNT(*) AS n ${audienceSql(opts)}`).get().n;

function createIssue(db, { month, createdBy, berita = [] }) {
  const r = db.prepare(`INSERT INTO newsletters (month, subject, intro, signoff, sections, created_by) VALUES (?,?,?,?,?,?)`)
    .run(month, `Buletin MBS · ${monthLabel(month)}`, defaultIntro(month), DEFAULT_SIGNOFF,
      JSON.stringify({ outro: defaultOutro(), rules2027: month === '2027-01', programs: true, recap: true, berita: true, points: true, birthday: true, festive: perayaan.forMonth(month).length > 0, festiveText: perayaan.greetingText(month), beritaItems: berita }), createdBy ?? null);
  return Number(r.lastInsertRowid);
}

// A Buletin khas: no automatic sections, just the note, the Pengumuman box and
// whoever the audience names. Keyed to the current Malaysia month.
function createSpecial(db, { subject, createdBy, audience = {}, now = new Date() }) {
  const ym = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 7);
  const taken = db.prepare(`SELECT month FROM newsletters WHERE month LIKE ?`).all(`${ym}-k%`).map((r) => Number(r.month.split('-k')[1]) || 0);
  const key = `${ym}-k${Math.max(0, ...taken) + 1}`;
  const r = db.prepare(`INSERT INTO newsletters (month, subject, intro, signoff, sections, created_by) VALUES (?,?,?,?,?,?)`)
    .run(key, String(subject || '').trim().slice(0, 150) || 'Buletin Khas MBS', '', DEFAULT_SIGNOFF,
      JSON.stringify({ outro: 'Terima kasih atas sokongan dan penglibatan berterusan anda.\n\nBelia Selangor Teguh & Mara Bersama', audience: audienceOf({ audience }), beritaItems: [] }), createdBy ?? null);
  return Number(r.lastInsertRowid);
}

function updateIssue(db, id, { subject, intro, signoff, opts }) {
  db.prepare(`UPDATE newsletters SET subject = ?, intro = ?, signoff = ?, sections = ?, updated_at = datetime('now') WHERE id = ? AND status = 'draft'`)
    .run(String(subject || '').trim().slice(0, 150) || 'Buletin MBS', String(intro || '').slice(0, 5000), String(signoff || '').slice(0, 300), JSON.stringify(opts), Number(id));
}

// Programs open to every member (Kategori Umum, published) starting from the
// issue month (or now, if later) up to the end of the following month.
function issuePrograms(db, month, now = new Date()) {
  const from = new Date(Math.max(Date.parse(monthStartIso(month)), now.getTime())).toISOString();
  const to = monthStartIso(addMonths(month, 2));
  return db.prepare(`SELECT p.*, d.name AS district_name,
      (SELECT updated_at FROM program_posters pp WHERE pp.program_id = p.id) AS poster_at
    FROM programs p LEFT JOIN districts d ON d.id = p.district_id
    WHERE p.status = 'published' AND p.audience = 'umum' AND p.ends_at >= ? AND p.starts_at < ?
    ORDER BY p.starts_at LIMIT 8`).all(from, to);
}

// The month before the issue, in numbers.
function recap(db, month, sameMonth = false) {
  const prev = sameMonth ? month : addMonths(month, -1);
  const a = monthStartIso(prev), b = monthStartIso(addMonths(prev, 1));
  const held = db.prepare(`SELECT p.id, p.title, p.audience,
      (SELECT COUNT(*) FROM registrations r WHERE r.program_id = p.id AND r.status = 'attended') AS attended
    FROM programs p WHERE p.status IN ('published','closed') AND p.starts_at >= ? AND p.starts_at < ? ORDER BY p.starts_at`).all(a, b);
  const newMembers = db.prepare(`SELECT COUNT(*) AS n FROM members WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?`).get(sqlTime(a), sqlTime(b)).n;
  const totalMembers = db.prepare('SELECT COUNT(*) AS n FROM members WHERE deleted_at IS NULL').get().n;
  return {
    label: monthLabel(prev), programs: held.length, attended: held.reduce((s, p) => s + p.attended, 0),
    newMembers, totalMembers, highlights: held.filter((p) => p.audience === 'umum').slice(0, 5),
  };
}

// Many posts open by repeating their title; drop it from the excerpt.
// Compares letters and digits only, so "MEDIAMAJLIS" still matches "MEDIA MAJLIS".
function dropTitle(excerpt, title) {
  const key = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const t = key(title);
  if (t.length < 12 || !key(excerpt).startsWith(t)) return excerpt;
  let seen = 0, i = 0;
  for (; i < excerpt.length && seen < t.length; i++) if (/[\p{L}\p{N}]/u.test(excerpt[i])) seen++;
  return excerpt.slice(i).replace(/^[\s"”'’:–-]+/, '').trim();
}

// Latest posts from beliaselangor.com (WordPress REST API). Kept as a snapshot
// on the issue so the e-mail doesn't change between preview and send.
async function fetchBerita({ wpUrl = process.env.WP_URL || 'https://beliaselangor.com', limit = 4, fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`${wpUrl.replace(/\/$/, '')}/wp-json/wp/v2/posts?per_page=${limit}&_embed=wp:featuredmedia&_fields=id,date,link,title,excerpt,_links,_embedded`,
    { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`WordPress ${r.status}`);
  const text = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
    .replace(/&hellip;/g, '…').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
  return (await r.json()).map((p) => {
    const media = p._embedded?.['wp:featuredmedia']?.[0];
    const img = media?.media_details?.sizes?.medium_large?.source_url || media?.media_details?.sizes?.large?.source_url || media?.source_url || null;
    let excerpt = dropTitle(text(p.excerpt?.rendered).replace(/\s*\[…\]$/, ''), text(p.title?.rendered));
    if (excerpt.length > 180) excerpt = excerpt.slice(0, 180).replace(/\s+\S*$/, '') + '…';
    return { title: text(p.title?.rendered), link: p.link, date: p.date, excerpt, img: /^https:\/\//.test(img || '') ? img : null };
  }).filter((p) => /^https:\/\//.test(p.link || ''));
}

// ---------- The e-mail ----------

const C = { red: '#ea272e', deep: '#b3161c', orange: '#ef990d', yellow: '#fbec05', ink: '#1a1414', muted: '#6b5f5a', soft: '#fff7e6', line: '#f4dcd2' };
const para = (s) => String(s || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  .map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const heading = (t) => `<tr><td class="px" style="padding:26px 32px 8px"><div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.red}">${esc(t[0])}</div><div style="font-size:21px;font-weight:900;color:${C.ink};letter-spacing:-.3px">${esc(t[1])}</div></td></tr>`;
const button = (href, label) => `<a href="${esc(href)}" style="display:inline-block;background:${C.red};color:#fff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:999px">${esc(label)}</a>`;
const malayDate = (iso) => new Date(iso).toLocaleDateString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'long', year: 'numeric' });

// The issue as HTML and plain text, with {{NAMA}}, {{MATA}}, {{BERHENTI}}, {{UNDI}}
// and {{WEB}} left for personalise(). base = the portal's public address.
function render(db, issue, { base, now = new Date() }) {
  const o = issue.opts || {};
  const ym = baseMonth(issue.month), special = isSpecial(issue.month);
  const label = monthLabel(ym);
  const programs = o.programs ? issuePrograms(db, ym, now) : [];
  const extraLines = String(o.recapExtra || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8);
  const rc = o.recap ? recap(db, ym, !!o.recapSame) : null;
  const noticeBtn = /^https:\/\/[^\s"<>]+$/.test(String(o.noticeUrl || '').trim()) ? { url: String(o.noticeUrl).trim(), label: String(o.noticeBtn || '').trim() || 'Buka pautan' } : null;
  const berita = o.berita ? (o.beritaItems || []).filter((b) => !b.hidden) : [];
  const link = (p) => `${base}${p.short_code ? `/p/${p.short_code}` : `/program/${p.slug}`}`;
  const rows = [];

  rows.push(`<tr><td style="padding:28px 32px 6px;font-size:16px;line-height:1.6;color:${C.ink}">
<p style="margin:0 0 14px;font-weight:700">Assalamualaikum &amp; Salam Sejahtera {{NAMA}},</p>${para(issue.intro)}</td></tr>`);

  // Birthday wish: kept only in e-mails to members born in the issue month (see personalise()).
  if (o.birthday) rows.push(`<!--lahir--><tr><td class="px" style="padding:18px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.yellow};border-radius:14px"><tr>
<td style="padding:16px 20px;font-size:15px;color:${C.deep}"><div style="font-size:22px;font-weight:900">🎂 Selamat Hari Lahir, {{NAMA}}!</div>
<div style="color:${C.ink}">Seluruh warga Majlis Belia Negeri Selangor mendoakan anda sihat, gembira dan terus maju. Semoga tahun ini penuh kejayaan!</div></td></tr></table></td></tr><!--/lahir-->`);
  if (o.festive && String(o.festiveText || '').trim()) rows.push(`<tr><td class="px" style="padding:18px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.deep};border-radius:14px"><tr>
<td style="padding:16px 20px;font-size:15px;line-height:1.6;color:#fff"><div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.yellow}">Salam perayaan</div>
${String(o.festiveText).split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => `<div style="font-weight:700;margin-top:4px">${esc(l)}</div>`).join('')}</td></tr></table></td></tr>`);
  const poster = /^[\w.-]+\.(jpe?g|png)$/i.test(String(o.poster || '')) ? o.poster : '';
  if (poster) rows.push(`<tr><td class="px" style="padding:18px 32px 0"><img src="${esc(base)}/img-buletin/${esc(poster)}" width="536" alt="${esc(o.posterAlt || 'Poster MBS')}" style="display:block;width:100%;max-width:536px;height:auto;border-radius:14px;border:0"></td></tr>`);
  if (String(o.noticeTitle || '').trim() && String(o.noticeText || '').trim()) rows.push(`<tr><td class="px" style="padding:18px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.yellow};border-radius:14px"><tr>
<td style="padding:18px 22px;font-size:15px;line-height:1.6;color:${C.ink}"><div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.deep}">Pengumuman</div><div style="font-size:21px;font-weight:900;color:${C.deep};margin:2px 0 8px">${esc(o.noticeTitle)}</div>${para(o.noticeText)}${noticeBtn ? `${button(noticeBtn.url, noticeBtn.label)}<div style="font-size:12px;color:${C.muted};margin-top:8px;word-break:break-all">${esc(noticeBtn.url)}</div>` : ''}</td></tr></table></td></tr>`);
  // {{UNDI}} is the member's own signed link. It opens a page with the answer picked;
  // the vote counts only when they press the button there, because mail scanners open links.
  const poll = pollOf(o);
  if (poll) rows.push(`<tr><td class="px" style="padding:18px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.soft};border:2px solid ${C.orange};border-radius:14px"><tr>
<td style="padding:18px 22px;font-size:15px;line-height:1.6;color:${C.ink}"><div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Tinjauan ahli</div><div style="font-size:21px;font-weight:900;color:${C.deep};line-height:1.3;margin:2px 0 8px">${esc(poll.question)}</div>${para(poll.text)}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${poll.options.map((l, i) => `<tr><td style="padding:0 0 8px"><a href="{{UNDI}}?pilih=${i + 1}" style="display:block;background:#fff;border:2px solid ${C.red};color:${C.deep};text-decoration:none;font-weight:800;text-align:center;padding:11px 16px;border-radius:999px">${esc(l)}</a></td></tr>`).join('')}</table>
<div style="font-size:13px;color:${C.muted}">Tekan jawapan anda, kemudian sahkan di halaman yang dibuka.</div></td></tr></table></td></tr>`);
  const profileText = String(o.profileText || '').trim();
  if (profileText) rows.push(`<tr><td class="px" style="padding:18px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.soft};border:1px solid ${C.line};border-radius:14px"><tr>
<td style="padding:18px 22px;font-size:15px;line-height:1.6;color:${C.ink}"><div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Peringatan</div><div style="font-size:21px;font-weight:900;color:${C.deep};margin:2px 0 8px">Kemas kini profil anda</div>${para(profileText)}${button(`${base}/profil`, 'Kemas kini profil')}</td></tr></table></td></tr>`);
  if (o.points) rows.push(`<!--mata--><tr><td style="padding:18px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.soft};border:1px solid ${C.line};border-radius:14px"><tr>
<td class="sb" style="padding:16px 20px"><div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${C.red}">Mata Belia anda</div><div style="font-size:30px;font-weight:900;color:${C.deep}">{{MATA}} mata</div><div style="font-size:13px;color:${C.muted}">Ganjaran ditebus setiap tahun semasa Perhimpunan Agung Tahunan.</div></td>
<td class="sb" style="padding:16px 20px;white-space:nowrap" align="right">${button(`${base}/akaun`, 'Akaun saya')}</td></tr></table></td></tr><!--/mata-->`);

  if (o.rules2027) {
    const R = pointRules.forumRates(pointRules.START_2027);
    const row = (a, b) => `<tr><td style="padding:6px 0;border-top:1px solid ${C.line};font-size:15px;color:${C.ink}">${esc(a)}</td><td align="right" style="padding:6px 0 6px 12px;border-top:1px solid ${C.line};font-size:15px;font-weight:800;color:${C.deep};white-space:nowrap">${esc(b)}</td></tr>`;
    const tbl = (title, rowsHtml) => `<div style="font-size:13px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:${C.red};margin:16px 0 4px">${esc(title)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rowsHtml}</table>`;
    rows.push(heading(['Ganjaran ahli', 'Sistem Mata Belia 2027']));
    rows.push(`<tr><td class="px" style="padding:6px 32px 0;font-size:15px;line-height:1.6;color:${C.ink}"><p style="margin:0">Mulai 1 Januari 2027, kiraan Mata Belia dimulakan semula. Mata yang anda kumpul pada 2026 kekal seperti sedia ada, dan mata baharu dikira mengikut kadar di bawah.</p>
${tbl('Program mengikut kategori', pointRules.PROGRAM_LEVELS.map(([, label, pts]) => row(label, `${pts} mata`)).join(''))}
<p style="margin:6px 0 0;font-size:13px;color:${C.muted}">Jemputan Luar hanya untuk wakil MBS ke program kecil dan mesyuarat. Program besar seperti HBN dikira mengikut tahapnya sendiri.</p>
${tbl('Forum dan inisiatif', [
      row(`Mulakan topik yang diluluskan (maksimum ${R.topicMonthlyCap} topik sebulan)`, `+${R.topic}`),
      row(`Topik aktif: ${R.activeRepliers} ahli lain membalas`, `+${R.active}`),
      row('Dijadikan cadangan inisiatif dan disenarai pendek oleh MBS', `+${R.shortlisted}`),
      row('Inisiatif diluluskan MBS', `+${R.approvedFounder} (+${R.approvedTeam} setiap ahli pasukan)`),
      row('Inisiatif dilaksanakan sebagai program', `+${R.completedFounder} (+${R.completedTeam} setiap ahli pasukan)`)].join(''))}
${tbl('Perkenalkan ahli baharu', `${referral.AGE_BANDS.map(([lo, hi, pts]) => row(hi === Infinity ? `${lo} tahun ke atas` : `${lo}-${hi} tahun`, `${pts} mata`)).join('')}`)}
<p style="margin:6px 0 0;font-size:13px;color:${C.muted}">Mata ikut umur ahli baharu yang anda perkenalkan. Kadar ini tidak berubah.</p></td></tr>`);
  }

  if (o.programs) {
    rows.push(heading(['Program untuk ahli', `Program ${label}`]));
    rows.push(programs.length ? programs.map((p) => `<tr><td class="px" style="padding:8px 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid ${C.line};border-radius:14px"><tr>
${p.poster_at ? `<td class="st" width="120" valign="top" style="padding:12px 0 12px 12px"><a href="${esc(link(p))}"><img src="${esc(`${base}/program/${p.id}/poster?v=${encodeURIComponent(p.poster_at)}`)}" width="108" alt="" style="display:block;width:108px;border-radius:10px;border:0"></a></td>` : ''}
<td class="sb" valign="top" style="padding:14px 16px;font-size:14px;color:${C.ink}"><div style="font-size:12px;font-weight:700;color:${C.orange}">${esc(fmtDate(p.starts_at))}</div>
<div style="font-size:17px;font-weight:800;margin:2px 0 4px"><a href="${esc(link(p))}" style="color:${C.ink};text-decoration:none">${esc(p.title)}</a></div>
<div style="color:${C.muted}">${esc([p.location, p.district_name ? `MBS Daerah ${p.district_name}` : 'Peringkat negeri'].filter(Boolean).join(' · '))}</div>
<div style="margin-top:8px">${p.points ? `<span style="display:inline-block;background:${C.yellow};color:${C.deep};font-weight:800;font-size:12px;padding:3px 10px;border-radius:999px">+${p.points} mata</span> ` : ''}<a href="${esc(link(p))}" style="color:${C.red};font-weight:700">Daftar &rarr;</a></div></td></tr></table></td></tr>`).join('')
      : `<tr><td style="padding:4px 32px;font-size:15px;color:${C.muted}">Program bulan ini akan diumumkan di Portal Ahli. Semak dari semasa ke semasa.</td></tr>`);
    rows.push(`<tr><td style="padding:10px 32px 0">${button(`${base}/program`, 'Lihat semua program')}</td></tr>`);
  }

  if (berita.length) {
    rows.push(heading(['Dari laman web MBS', 'Berita terkini']));
    rows.push(berita.map((b) => `<tr><td class="px" style="padding:8px 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
${b.img ? `<td class="st" width="150" valign="top" style="padding:0 14px 0 0"><a href="${esc(b.link)}"><img src="${esc(b.img)}" width="150" alt="" style="display:block;width:150px;border-radius:10px;border:0"></a></td>` : ''}
<td class="sb" valign="top" style="font-size:14px;color:${C.ink}"><div style="font-size:12px;color:${C.muted}">${esc(malayDate(b.date))}</div>
<div style="font-size:16px;font-weight:800;margin:2px 0 4px;line-height:1.3"><a href="${esc(b.link)}" style="color:${C.ink};text-decoration:none">${esc(b.title)}</a></div>
<div style="color:${C.muted};line-height:1.5">${esc(b.excerpt)}</div><a href="${esc(b.link)}" style="color:${C.red};font-weight:700;font-size:14px">Baca lagi &rarr;</a></td></tr></table></td></tr>`).join(''));
  }

  // Always invite members to follow the MBS Facebook page (person 2026-12-21: no posts, keep the button).
  rows.push(`<tr><td class="px" style="padding:26px 32px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${C.soft};border:1px solid ${C.line};border-radius:14px"><tr>
<td class="sb" style="padding:16px 20px;font-size:15px;color:${C.ink}"><b>Jom ikuti perkembangan MBS</b><div style="font-size:13px;color:${C.muted}">Berita, gambar dan pengumuman program terkini.</div></td>
<td class="sb" style="padding:16px 20px;white-space:nowrap" align="right">${button('https://www.facebook.com/majlisbeliaselangor', 'Ikuti MBS di Facebook')}</td></tr></table></td></tr>`);

  if (rc) {
    const stat = (n, t) => `<td align="center" style="padding:14px 6px;background:${C.soft};border-radius:12px" width="33%"><div style="font-size:26px;font-weight:900;color:${C.deep}">${n}</div><div style="font-size:12px;color:${C.muted}">${t}</div></td>`;
    rows.push(heading(['Imbas kembali', `Sepanjang ${rc.label}`]));
    rows.push(`<tr><td style="padding:6px 32px"><table role="presentation" width="100%" cellspacing="6" cellpadding="0"><tr>
${stat(rc.programs, 'program')}${stat(rc.attended, 'kehadiran')}${stat(`+${rc.newMembers}`, 'ahli baru')}</tr></table>
<p style="font-size:14px;color:${C.muted};margin:8px 0 0">Kini ${rc.totalMembers} ahli berdaftar di Portal Ahli MBS.${rc.highlights.length ? ` Antara program: ${esc(rc.highlights.map((p) => p.title).join(', '))}.` : ''}</p>${extraLines.length ? `<p style="font-size:14px;font-weight:700;color:${C.ink};margin:14px 0 4px">Sorotan lain</p><ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.6;color:${C.ink}">${extraLines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</td></tr>`);
  }

  // Closing note and signature after the last section.
  rows.push(`<tr><td class="px" style="padding:26px 32px 0;font-size:16px;line-height:1.6;color:${C.ink}">${para(o.outro)}
<p style="margin:18px 0 0;font-weight:700">${esc(issue.signoff || '').replace(/\n/g, '<br>')}</p></td></tr>`);

  const html = `<!DOCTYPE html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(issue.subject)}</title>
<style>@media only screen and (max-width:520px){.st{display:block!important;width:100%!important;padding:12px 12px 0!important}.st img{width:100%!important;max-width:320px!important;height:auto!important}.sb{display:block!important;width:auto!important}.px{padding-left:18px!important;padding-right:18px!important}}</style></head>
<body style="margin:0;padding:0;background:#f6efe9;font-family:Figtree,Segoe UI,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${special ? esc(issue.subject) : `Program, berita dan mata ganjaran untuk ${esc(label)}.`}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f6efe9"><tr><td align="center" style="padding:20px 10px">
<p style="margin:0 0 10px;font-size:12px;color:${C.muted}">Tidak dapat melihat e-mel ini dengan baik? <a href="{{WEB}}" style="color:${C.red}">Buka dalam pelayar</a></p>
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="height:6px;line-height:6px;font-size:0;background:linear-gradient(90deg,#ea272e 0 25%,#e93721 25% 50%,#ef990d 50% 75%,#fbec05 75%);background-color:${C.red}">&nbsp;</td></tr>
<tr><td style="padding:22px 32px 18px;background:${C.deep};color:#fff"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
<td width="64"><img src="${esc(base)}/logo-mbs.png" width="56" height="56" alt="MBS" style="display:block;border-radius:50%;background:#fff;border:0"></td>
<td style="padding-left:12px"><div style="font-size:11px;font-weight:700;letter-spacing:2.4px;text-transform:uppercase;color:${C.yellow}">${special ? 'Buletin Khas' : 'Buletin Bulanan'}</div>
<div style="font-size:24px;font-weight:900;letter-spacing:-.4px;line-height:1.15">Majlis Belia Negeri Selangor</div>
<div style="font-size:14px;color:#ffe3df">${esc(issueLabel(issue))} · Belia Selangor Teguh &amp; Mara Bersama</div></td></tr></table></td></tr>
${rows.join('\n')}
<tr><td style="padding:28px 32px 26px"><div style="border-top:1px solid ${C.line};padding-top:18px;font-size:12px;line-height:1.6;color:${C.muted}">
Anda menerima e-mel ini kerana anda ahli berdaftar Portal Ahli MBS. Balas e-mel ini untuk menghubungi Setiausaha Agung MBS.<br>
Majlis Belia Negeri Selangor · <a href="https://beliaselangor.com" style="color:${C.red}">beliaselangor.com</a> · <a href="${esc(base)}" style="color:${C.red}">Portal Ahli</a><br>
<a href="{{BERHENTI}}" style="color:${C.muted}">Berhenti melanggan buletin</a></div></td></tr>
</table></td></tr></table></body></html>`;

  const t = [`Assalamualaikum & Salam Sejahtera {{NAMA}},`, '', String(issue.intro || '').trim(), ''];
  if (o.birthday) t.push('<!--lahir-->SELAMAT HARI LAHIR, {{NAMA}}! Seluruh warga MBS mendoakan anda sihat, gembira dan terus maju.<!--/lahir-->');
  if (o.festive && String(o.festiveText || '').trim()) t.push('SALAM PERAYAAN', String(o.festiveText).trim(), '');
  if (String(o.noticeTitle || '').trim() && String(o.noticeText || '').trim()) t.push(`PENGUMUMAN: ${String(o.noticeTitle).trim()}`, String(o.noticeText).trim(), ...(noticeBtn ? [`${noticeBtn.label}: ${noticeBtn.url}`] : []), '');
  if (poster) t.push(`${o.posterAlt || 'Poster MBS'}: ${base}/img-buletin/${poster}`, '');
  if (poll) t.push(`TINJAUAN AHLI: ${poll.question}`, ...(poll.text ? [poll.text] : []), ...poll.options.map((l, i) => `- ${l}: {{UNDI}}?pilih=${i + 1}`), '');
  if (profileText) t.push('KEMAS KINI PROFIL ANDA', profileText, `${base}/profil`, '');
  if (o.points) t.push('MATA BELIA ANDA: {{MATA}} mata', `${base}/akaun`, '');
  if (o.rules2027) {
    const R = pointRules.forumRates(pointRules.START_2027);
    t.push('SISTEM MATA BELIA 2027', 'Mulai 1 Januari 2027 kiraan dimulakan semula; mata 2026 kekal.', 'Program:', ...pointRules.PROGRAM_LEVELS.map(([, l, p]) => `- ${l}: ${p} mata`),
      'Forum dan inisiatif:', `- Topik diluluskan: +${R.topic} (maks ${R.topicMonthlyCap}/bulan)`, `- Topik aktif (${R.activeRepliers} balasan): +${R.active}`, `- Disenarai pendek: +${R.shortlisted}`,
      `- Inisiatif diluluskan: +${R.approvedFounder} (+${R.approvedTeam} ahli pasukan)`, `- Inisiatif dilaksanakan: +${R.completedFounder} (+${R.completedTeam} ahli pasukan)`, '');
  }
  if (o.programs) {
    t.push(`PROGRAM ${label.toUpperCase()}`);
    if (programs.length) programs.forEach((p) => t.push(`- ${p.title} (${fmtDate(p.starts_at)}${p.location ? `, ${p.location}` : ''}) ${link(p)}`));
    else t.push('Program bulan ini akan diumumkan di Portal Ahli.');
    t.push(`Semua program: ${base}/program`, '');
  }
  if (berita.length) { t.push('BERITA TERKINI'); berita.forEach((b) => t.push(`- ${b.title} ${b.link}`)); t.push(''); }
  t.push('Ikuti MBS di Facebook: https://www.facebook.com/majlisbeliaselangor', '');
  if (rc) t.push(`SEPANJANG ${rc.label.toUpperCase()}: ${rc.programs} program, ${rc.attended} kehadiran, ${rc.newMembers} ahli baru. Kini ${rc.totalMembers} ahli berdaftar.`, '');
  if (rc && extraLines.length) t.push('Sorotan lain:', ...extraLines.map((l) => `- ${l}`), '');
  t.push(String(o.outro || '').trim(), '', String(issue.signoff || '').trim(), '');
  t.push('--', 'Majlis Belia Negeri Selangor · https://beliaselangor.com', 'Versi web: {{WEB}}', 'Berhenti melanggan: {{BERHENTI}}');
  return { html, text: t.join('\n') };
}

// Unsubscribe link token: member id + HMAC, so the link works without signing in.
const tokenKey = () => pii.subKey('mbs-buletin-unsub-v1');
const unsubToken = (memberId) => `${memberId}.${crypto.createHmac('sha256', tokenKey()).update(`unsub:${memberId}`).digest('base64url').slice(0, 22)}`;
function memberFromToken(token) {
  const m = /^(\d+)\.([\w-]{22})$/.exec(String(token || ''));
  if (!m) return null;
  const a = Buffer.from(unsubToken(Number(m[1]))), b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? Number(m[1]) : null;
}

// Poll link token: issue id + member id + HMAC. Good for that one issue's poll only.
const pollKey = () => pii.subKey('mbs-buletin-undi-v1');
const pollToken = (issueId, memberId) => `${issueId}.${memberId}.${crypto.createHmac('sha256', pollKey()).update(`undi:${issueId}:${memberId}`).digest('base64url').slice(0, 22)}`;
function voterFromToken(db, token) {
  const m = /^(\d+)\.(\d+)\.([\w-]{22})$/.exec(String(token || ''));
  if (!m) return null;
  const a = Buffer.from(pollToken(Number(m[1]), Number(m[2]))), b = Buffer.from(String(token));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const issue = getIssue(db, m[1]);
  const member = db.prepare('SELECT id FROM members WHERE id = ? AND deleted_at IS NULL').get(Number(m[2]));
  return issue && member && pollOf(issue.opts) ? { issue, memberId: member.id } : null;
}

const getVote = (db, issueId, memberId) => db.prepare('SELECT choice FROM newsletter_votes WHERE newsletter_id = ? AND member_id = ?').get(issueId, memberId)?.choice ?? null;

// Save or change a member's answer. Drafts take no votes. Returns true when saved.
function vote(db, issue, memberId, choice) {
  const c = Number(choice), poll = pollOf(issue.opts);
  if (issue.status === 'draft' || !poll || !Number.isInteger(c) || c < 1 || c > poll.options.length) return false;
  db.prepare(`INSERT INTO newsletter_votes (newsletter_id, member_id, choice) VALUES (?,?,?)
    ON CONFLICT (newsletter_id, member_id) DO UPDATE SET choice = excluded.choice, voted_at = datetime('now')`).run(issue.id, memberId, c);
  return true;
}

// Totals only: who answered what is never listed.
function pollResults(db, issue) {
  const poll = pollOf(issue.opts);
  if (!poll) return null;
  const counts = new Map(db.prepare('SELECT choice, COUNT(*) AS n FROM newsletter_votes WHERE newsletter_id = ? GROUP BY choice').all(issue.id).map((r) => [r.choice, r.n]));
  const options = poll.options.map((label, i) => ({ label, votes: counts.get(i + 1) || 0 }));
  return { question: poll.question, options, total: options.reduce((s, r) => s + r.votes, 0) };
}

const webUrl = (base, issue) => `${base}/buletin/${issue.month}`;
function personalise(tpl, { name, points, unsubUrl, pollUrl, web, birthday = false }, html = true) {
  const e = html ? esc : (s) => String(s);
  tpl = birthday ? tpl.replace(/<!--\/?lahir-->/g, '') : tpl.replace(/<!--lahir-->[\s\S]*?<!--\/lahir-->\n?/g, '');
  return tpl.replaceAll('{{NAMA}}', e(name)).replaceAll('{{MATA}}', e(points)).replaceAll('{{BERHENTI}}', e(unsubUrl)).replaceAll('{{UNDI}}', e(pollUrl)).replaceAll('{{WEB}}', e(web));
}

// Born in the issue month? birth_date is YYYY-MM-DD (from the MyKad number).
const bornIn = (member, ym) => !!member.birth_date && member.birth_date.slice(5, 7) === ym.slice(5, 7);
const birthdayCount = (db, ym, opts = {}) => db.prepare(`SELECT COUNT(*) AS n ${audienceSql(opts)} AND substr(birth_date, 6, 2) = ?`).get(ym.slice(5, 7)).n;

function messageFor(db, issue, member, { base, html, text, showBirthday = null }) {
  const points = pointsThisYear(db, member.id);
  const unsubUrl = `${base}/buletin/berhenti/${unsubToken(member.id)}`;
  const vars = { name: member.name, points, unsubUrl, pollUrl: `${base}/buletin/undi/${pollToken(issue.id, member.id)}`, web: webUrl(base, issue), birthday: showBirthday ?? bornIn(member, issue.month) };
  return {
    to: member.email, subject: issue.subject,
    html: personalise(html, vars), text: personalise(text, vars, false),
    headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// ---------- Sending ----------

// Freeze the e-mail and queue every recipient. Returns how many were queued.
function queueIssue(db, id, { base, now = new Date() }) {
  const issue = getIssue(db, id);
  if (!issue || issue.status !== 'draft') return 0;
  const { html, text } = render(db, issue, { base, now });
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`UPDATE newsletters SET status = 'sending', html = ?, text = ?, queued_at = datetime('now') WHERE id = ?`).run(html, text, issue.id);
    const n = db.prepare(`INSERT INTO newsletter_sends (newsletter_id, member_id, email) SELECT ?, id, email ${audienceSql(issue.opts)} ORDER BY id`).run(issue.id).changes;
    db.exec('COMMIT');
    return Number(n);
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// E-mails sent from the mailbox in the last 24 hours (tests included).
const sentLastDay = (db) => db.prepare(`SELECT COUNT(*) AS n FROM newsletter_sends WHERE sent_at >= datetime('now','-1 day')`).get().n;

function logTest(db, issueId, email) {
  db.prepare(`INSERT INTO newsletter_sends (newsletter_id, member_id, email, status, sent_at, attempts) VALUES (?, NULL, ?, 'sent', datetime('now'), 1)`).run(issueId, email);
}

// One pass of the worker: send what today's allowance permits, oldest issue first.
// Failed addresses are retried up to 3 times on later passes.
let running = false;   // one pass at a time, so no address is sent twice
async function sendBatch(db, opts) {
  if (running) return 0;
  running = true;
  try { return await sendPass(db, opts); } finally { running = false; }
}
async function sendPass(db, { send, base, dailyLimit = 90, batch = 20, gapMs = 2000 }) {
  let budget = Math.min(batch, dailyLimit - sentLastDay(db));
  let done = 0;
  while (budget > 0) {
    const row = db.prepare(`SELECT s.id, s.newsletter_id, s.member_id, s.attempts FROM newsletter_sends s JOIN newsletters n ON n.id = s.newsletter_id
      WHERE n.status = 'sending' AND s.status IN ('queued','retry') ORDER BY s.newsletter_id, s.id LIMIT 1`).get();
    if (!row) break;
    const issue = getIssue(db, row.newsletter_id);
    const member = db.prepare(`SELECT id, name, email, birth_date ${RECIPIENTS_SQL} AND id = ?`).get(row.member_id);
    if (!member) {   // unsubscribed or deleted since it was queued
      db.prepare(`UPDATE newsletter_sends SET status = 'skipped' WHERE id = ?`).run(row.id);
      continue;
    }
    try {
      await send(messageFor(db, issue, member, { base, html: issue.html, text: issue.text }));
      db.prepare(`UPDATE newsletter_sends SET status = 'sent', sent_at = datetime('now'), attempts = attempts + 1, error = NULL WHERE id = ?`).run(row.id);
      done++;
    } catch (e) {
      const attempts = row.attempts + 1;
      db.prepare(`UPDATE newsletter_sends SET status = ?, attempts = ?, error = ? WHERE id = ?`)
        .run(attempts >= 3 ? 'failed' : 'retry', attempts, String(e.message || e).slice(0, 300), row.id);
      console.error(`[buletin] send to member ${row.member_id} failed (${attempts}/3): ${e.message}`);
      budget--;
      // A rejected login or a daily cap from the server: stop until the next pass.
      if (/auth|limit|quota|too many|rate/i.test(String(e.message))) break;
      continue;
    }
    budget--;
    if (budget > 0 && gapMs) await new Promise((r) => setTimeout(r, gapMs));
  }
  // Issues with nothing left to send are finished. Retries wait for the next pass.
  db.prepare(`UPDATE newsletters SET status = 'sent', finished_at = datetime('now') WHERE status = 'sending'
    AND NOT EXISTS (SELECT 1 FROM newsletter_sends s WHERE s.newsletter_id = newsletters.id AND s.status IN ('queued','retry'))`).run();
  if (done) console.log(`[buletin] sent ${done} e-mail(s); ${sentLastDay(db)} in the last 24 hours`);
  return done;
}

function startWorker(db, opts, everyMs = 10 * 60e3) {
  let busy = false;
  const tick = () => {
    if (busy) return;
    busy = true;
    sendBatch(db, opts).catch((e) => console.error('[buletin] worker failed', e)).finally(() => { busy = false; });
  };
  setTimeout(tick, 30e3).unref();
  return setInterval(tick, everyMs).unref();
}

function setOptOut(db, memberId, out) {
  db.prepare('UPDATE members SET newsletter_opt_out = ? WHERE id = ?').run(out ? 1 : 0, memberId);
}

module.exports = {
  dropTitle, bornIn, birthdayCount, MONTHS, monthLabel, validMonth, validKey, isSpecial, baseMonth, issueLabel, addMonths,
  audienceOf, audienceLabel, createSpecial, suggestedMonth, getIssue, listIssues, progress, recipientCount,
  createIssue, updateIssue, issuePrograms, recap, fetchBerita, render, personalise, messageFor, webUrl,
  pollOf, pollToken, voterFromToken, getVote, vote, pollResults,
  unsubToken, memberFromToken, queueIssue, sendBatch, startWorker, sentLastDay, logTest, setOptOut,
};
