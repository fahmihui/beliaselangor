// Existing (already published) minutes uploaded as PDF or Word (.docx).
// The file itself is the official record. We also read it to suggest the
// meeting details (title, date, time, venue) and the action items from the
// Tindakan column, which Urus Setia review before anything is saved.
const { unzipSync, strFromU8 } = require('fflate');

const MAX_BYTES = 10 * 1024 * 1024;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// Detects the type from the file's bytes, not its name.
function kindOf(buf) {
  if (buf.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
    try {
      const files = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' });
      if (files['word/document.xml']) return 'docx';
    } catch { /* not a zip */ }
  }
  return null;
}
const mimeOf = (kind) => (kind === 'pdf' ? 'application/pdf' : DOCX);

const tidy = (s) => String(s || '').replace(/[\u200b\u200c\u200d\ufeff\u00a0]/g, ' ').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

// ---------- meeting details ----------
// By first three letters, so "Febuari", "Feb" and "Ogos" all work.
const MONTHS = { jan: 1, feb: 2, mac: 3, apr: 4, mei: 5, jun: 6, jul: 7, ogo: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dis: 12, dec: 12 };
function parseTarikh(s) {
  const t = tidy(s).toLowerCase();
  let m = t.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (m && MONTHS[m[2].slice(0, 3)]) return `${m[3]}-${String(MONTHS[m[2].slice(0, 3)]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
// "12:30 t/hari - 3:00 petang", "8.30 malam", "10.00 pagi - 1.00 tengah hari"
function parseMasa(s) {
  const t = tidy(s).toLowerCase();
  const re = /(\d{1,2})[:.](\d{2})\s*(pagi|t\/hari|tengah\s*hari|tgh\s*hari|petang|ptg|malam|am|pm|a\.m\.|p\.m\.)?/g;
  const out = [];
  let m;
  while ((m = re.exec(t)) && out.length < 2) {
    let h = Number(m[1]);
    const q = (m[3] || '').replace(/\s+/g, '');
    if (/^(petang|ptg|malam|pm|p\.m\.)$/.test(q) && h < 12) h += 12;
    if (/^(pagi|am|a\.m\.)$/.test(q) && h === 12) h = 0;
    if (/^(t\/hari|tengahhari|tghhari)$/.test(q) && h < 11) h += 12;
    if (h < 24 && Number(m[2]) < 60) out.push(`${String(h).padStart(2, '0')}:${m[2]}`);
  }
  // "12:30 - 3:00 petang": an end before the start is in the afternoon.
  if (out.length === 2 && out[1] <= out[0] && Number(out[1].slice(0, 2)) < 12) out[1] = `${String(Number(out[1].slice(0, 2)) + 12).padStart(2, '0')}${out[1].slice(2)}`;
  return out;
}
// "MINIT MESYUARAT AMT MBS BIL.01/2026" -> "AMT 01/2026"
function refFrom(title) {
  const t = tidy(title).toUpperCase();
  const bil = t.match(/BIL\.?\s*(\d{1,2})\s*[/-]\s*(\d{4}(?:\s*-\s*\d{4})?)/);
  if (!bil) return '';
  const body = t.replace(/^MINIT\s+(MESYUARAT\s+)?/, '').replace(/\bBIL\..*$/, '').replace(/\b(MBS|MAJLIS BELIA (NEGERI )?SELANGOR)\b/g, '').trim();
  const word = body.split(/\s+/).find((w) => /^[A-Z]{2,6}$/.test(w)) || '';
  return tidy(`${word} ${bil[1].padStart(2, '0')}/${bil[2].replace(/\s+/g, '')}`);
}
function detailsFrom(lines) {
  const d = { title: '', ref: '', date: '', start: '', end: '', venue: '', attendance: '' };
  for (const raw of lines.slice(0, 80)) {
    const l = tidy(raw);
    if (!d.title && /^MINIT\b/i.test(l)) d.title = l;
    let m;
    if (!d.date && (m = l.match(/^Tarikh\s*:?\s*(.+)/i))) d.date = parseTarikh(m[1]);
    else if (!d.venue && (m = l.match(/^Tempat\s*:?\s*(.+)/i))) d.venue = m[1].replace(/^:\s*/, '').slice(0, 160);
    else if (!d.start && (m = l.match(/^Masa\s*:?\s*(.+)/i))) [d.start = '', d.end = ''] = parseMasa(m[1]);
    if (!d.attendance && (m = l.match(/JUMLAH\s+KEHADIRAN\s*:?\s*(\d+\s*\/\s*\d+|\d+)/i))) d.attendance = m[1].replace(/\s+/g, '');
  }
  d.ref = refFrom(d.title);
  // "Minit Mesyuarat AMT ..." -> the meeting is "Mesyuarat AMT ..."
  d.title = d.title.replace(/^MINIT\s+/i, '').slice(0, 200);
  return d;
}

// ---------- action items ----------
const SKIP = /^(makluman|untuk makluman|maklum|perhatian|-|nil|tiada)\.?$/i;
// "1. UCAPAN ..." or "1.2 Perancangan ..." (a dot is required, so "31 Disember" is body text).
const HEAD = /^(\d{1,2})\.(?:(\d{1,2})\.?)?\s+(.{3,})$/;
function pushAction(list, sec, owner) {
  owner = tidy(owner);
  if (!owner || SKIP.test(owner) || !sec) return;
  const prev = list.find((a) => a.minit_ref === sec.ref);
  if (prev) { if (!prev.owner.split(', ').includes(owner)) prev.owner = `${prev.owner}, ${owner}`.slice(0, 120); return; }
  list.push({ minit_ref: sec.ref, task: sec.title.slice(0, 500), owner: owner.slice(0, 120) });
}

// PDF: rebuild lines from text positions. The Tindakan column is the text to
// the right of the "Tindakan" header; it belongs to the latest numbered item.
async function readPdf(buf) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(buf), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const lines = [];
  for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const rows = new Map();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = Math.round(it.transform[5]);
      const key = [...rows.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push({ x: it.transform[4], s: it.str });
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) lines.push({ page: p, y, parts: rows.get(y).sort((a, b) => a.x - b.x) });
  }
  await task.destroy();
  const text = lines.map((l) => l.parts.map((x) => x.s).join(' '));
  const details = detailsFrom(text);

  const actions = [];
  let col = null; let sec = null; let last = null;
  for (const l of lines) {
    const joined = tidy(l.parts.map((x) => x.s).join(' '));
    if (col === null) {
      const h = l.parts.find((x) => /^tindakan$/i.test(tidy(x.s)));
      if (h && l.parts.some((x) => /^perkara$/i.test(tidy(x.s)))) col = h.x - 25;
      continue;
    }
    if (/^(disediakan|disahkan)\s+oleh/i.test(joined)) break;
    if (/^no\.?\s+perkara\s+tindakan$/i.test(joined)) continue; // header repeated on a new page
    const left = tidy(l.parts.filter((x) => x.x < col).map((x) => x.s).join(' '));
    const right = tidy(l.parts.filter((x) => x.x >= col).map((x) => x.s).join(' '));
    const m = left.match(HEAD);
    if (m && left.length < 160) { sec = { ref: m[2] ? `${m[1]}.${m[2]}` : m[1], title: tidy(m[3]).replace(/:$/, '') }; if (last) pushAction(actions, last.sec, last.text); last = null; }
    if (right) {
      // Wrapped owner names ("Badan" / "Gabungan") sit on lines close together.
      if (last && last.sec === sec && last.page === l.page && last.y - l.y < 22) last.text += ` ${right}`;
      else { if (last) pushAction(actions, last.sec, last.text); last = { sec, page: l.page, y: l.y, text: right }; }
    }
  }
  if (last) pushAction(actions, last.sec, last.text);
  return { details, actions };
}

// Word: paragraphs for the details; the table whose header row is
// NO | PERKARA | TINDAKAN for the actions.
function paras(xml) {
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []).map((p) => tidy((p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')))
    .map((s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
}
function readDocx(buf) {
  const xml = strFromU8(unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' })['word/document.xml']);
  const details = detailsFrom(paras(xml).filter(Boolean));
  const actions = [];
  for (const tbl of xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) || []) {
    const rows = (tbl.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) || []).map((r) => (r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || []).map((c) => paras(c).filter(Boolean)));
    if (!rows.length || !/^no/i.test(rows[0][0]?.[0] || '') || !/tindakan/i.test((rows[0][2] || []).join(' '))) continue;
    for (const cells of rows.slice(1)) {
      if (cells.length < 3) continue;
      const no = (cells[0][0] || '').replace(/\.$/, '').trim();
      const perkara = cells[1];
      if (!/^\d{1,2}$/.test(no) || !perkara.length) continue;
      const owners = cells[2].filter((t) => !SKIP.test(t));
      if (!owners.length) continue;
      // A heading followed by "n.1 ..." lines: use the first sub-item if only
      // one owner is given, otherwise the item heading.
      const title = perkara[0].replace(HEAD, (_, a, b, rest) => rest);
      pushAction(actions, { ref: no, title }, owners.join(', '));
    }
  }
  return { details, actions };
}

async function read(buf, kind) {
  try {
    return kind === 'pdf' ? await readPdf(buf) : readDocx(buf);
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') console.error('minitfile:', e.message);
    return { details: {}, actions: [] };
  }
}

// A Google Drive file or Google Doc shared "Anyone with the link".
// Returns { buffer, name, url } or throws Error('drivelink' | 'drivefail' | 'filebesar').
function driveId(link) {
  let u;
  try { u = new URL(String(link || '').trim()); } catch { return null; }
  if (u.protocol !== 'https:' || !['drive.google.com', 'docs.google.com'].includes(u.hostname)) return null;
  const m = u.pathname.match(/\/d\/([\w-]{20,})/) || [null, u.searchParams.get('id')];
  if (!m[1] || !/^[\w-]{20,}$/.test(m[1])) return null;
  return { id: m[1], doc: u.hostname === 'docs.google.com' && u.pathname.startsWith('/document/'), url: u.toString().slice(0, 500) };
}
async function fetchDrive(link) {
  const d = driveId(link);
  if (!d) throw new Error('drivelink');
  const src = d.doc ? `https://docs.google.com/document/d/${d.id}/export?format=pdf`
    : `https://drive.usercontent.google.com/download?id=${d.id}&export=download&confirm=t`;
  let r;
  try { r = await module.exports.fetchImpl(src, { redirect: 'follow', signal: AbortSignal.timeout(30000) }); } catch { throw new Error('drivefail'); }
  if (!r.ok || !r.body) throw new Error('drivefail');
  if (Number(r.headers.get('content-length')) > MAX_BYTES) throw new Error('filebesar');
  const chunks = []; let size = 0;
  for await (const c of r.body) {
    size += c.length;
    if (size > MAX_BYTES) throw new Error('filebesar');
    chunks.push(Buffer.from(c));
  }
  const buffer = Buffer.concat(chunks);
  // A private file answers with Google's sign-in page (HTML), not the file.
  if (!kindOf(buffer)) throw new Error('drivefail');
  const cd = r.headers.get('content-disposition') || '';
  let name = (cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1];
  try { name = name ? decodeURIComponent(name) : (cd.match(/filename="([^"]+)"/i) || [])[1]; } catch { name = null; }
  return { buffer, name: name || `minit-${d.id.slice(0, 8)}.${kindOf(buffer) === 'pdf' ? 'pdf' : 'docx'}`, url: d.url };
}

module.exports = { fetchImpl: (...a) => globalThis.fetch(...a), driveId, fetchDrive, MAX_BYTES, kindOf, mimeOf, read, parseMasa, parseTarikh, refFrom, detailsFrom };
