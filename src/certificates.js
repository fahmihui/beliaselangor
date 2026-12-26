// E-sijil: a certificate of attendance for each member marked present at a
// program that gives one (programs.certificate = 1, set on the program form).
//
// Rules:
// - Only programs starting from 1 January 2027 (Malaysia time), and only after
//   the program has ended. Earlier attendance lists may be incomplete.
// - A certificate is issued the first time someone looks for it (issueDue), so
//   members added to the attendance list later still get theirs.
// - The Presiden's name and signature come from certificate_signers: the entry
//   in force on the day the program starts. Issued certificates keep theirs.
// - The member's name is frozen at issue, so changing a profile name can't turn
//   a certificate into somebody else's. Staff can refresh it after a correction.
// - The serial number is random, not a running number: the public check page
//   shows a name, so serials must not be guessable.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const QRCode = require('qrcode');
const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = require('pdf-lib');
const fontkit = require('@pdf-lib/fontkit');
const UPNG = require('@pdf-lib/upng').default;
const jpeg = require('jpeg-js');
const { tx } = require('./db');
const { UserError } = require('./errors');
const { ALPHABET } = require('./shortcode');
const { START_2027 } = require('./points-rules');

const START_ISO = new Date(START_2027).toISOString();
const available = (startsAt) => new Date(startsAt).getTime() >= START_2027;
const mytDay = (t = Date.now()) => new Date(new Date(t).getTime() + 8 * 3600e3).toISOString().slice(0, 10);

// ---------- Serial numbers: MBS-2027-K7M2Q9XA ----------
const CODE_LENGTH = 8;
const SERIAL_RE = new RegExp(`^MBS(\\d{4})([${ALPHABET}]{${CODE_LENGTH}})$`);
function newSerial(db, startsAt) {
  for (;;) {
    let code = '';
    for (const b of crypto.randomBytes(CODE_LENGTH)) code += ALPHABET[b % ALPHABET.length];
    const serial = `MBS-${mytDay(startsAt).slice(0, 4)}-${code}`;
    if (!db.prepare('SELECT 1 FROM certificates WHERE serial = ?').get(serial)) return serial;
  }
}
// Accepts lower case, and missing or extra spaces and dashes. Null = not a serial.
function normaliseSerial(raw) {
  const m = SERIAL_RE.exec(String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, ''));
  return m && `MBS-${m[1]}-${m[2]}`;
}

// ---------- Presiden's name and signature ----------
const SIGNATURE_MAX = 2 * 1024 * 1024;
const SIGNER_COLUMNS = 'id, name, effective_from, created_at';

const signerFor = (db, startsAt) => db.prepare(`SELECT ${SIGNER_COLUMNS} FROM certificate_signers
  WHERE effective_from <= ? ORDER BY effective_from DESC, id DESC LIMIT 1`).get(mytDay(startsAt)) || null;
const listSigners = (db) => db.prepare(`SELECT ${SIGNER_COLUMNS},
    (SELECT COUNT(*) FROM certificates c WHERE c.signer_id = s.id) AS used
  FROM certificate_signers s ORDER BY effective_from DESC, id DESC`).all();
const getSigner = (db, id) => db.prepare('SELECT * FROM certificate_signers WHERE id = ?').get(id) || null;

// Type and pixel size, or null if the file is not a complete PNG or JPG.
// pdf-lib's PNG reader loops forever on a cut-off file, so every PNG chunk is
// checked here before the image goes anywhere near it.
function imageInfo(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg' };
  if (buf.length < 45 || !buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return null;
  for (let at = 8, first = true; at + 12 <= buf.length; first = false) {
    const end = at + 12 + buf.readUInt32BE(at), type = buf.toString('latin1', at + 4, at + 8);
    if (end > buf.length || first !== (type === 'IHDR')) return null;
    if (zlib.crc32(buf.subarray(at + 4, end - 4)) !== buf.readUInt32BE(end - 4)) return null;
    if (type === 'IEND') return { mime: 'image/png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    at = end;
  }
  return null;
}

// Where the pen strokes are in a signature picture: { x, y, w, h } in pixels from
// the top left. Uploads often have wide blank margins, which would make the
// signature print small and float above the line. Null = could not tell.
function findInk(image, mime) {
  let w, h, px;
  try {
    if (mime === 'image/png') {
      const png = UPNG.decode(image);
      ({ width: w, height: h } = png);
      px = new Uint8Array(UPNG.toRGBA8(png)[0]);
    } else ({ width: w, height: h, data: px } = jpeg.decode(image, { useTArray: true, maxResolutionInMP: 20, maxMemoryUsageInMB: 256 }));
  } catch { return null; }
  // Darkness of each pixel as printed on white paper, 0 to 255.
  const dark = new Uint8Array(w * h), histogram = new Uint32Array(256);
  for (let i = 0; i < dark.length; i++) {
    const light = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    histogram[dark[i] = Math.round((255 - light) * px[i * 4 + 3] / 255)]++;
  }
  // The paper is the most common shade; ink is clearly darker than it.
  const paper = histogram.indexOf(Math.max(...histogram)), least = paper + 50;

  // Group the ink on a coarse grid, then ignore specks of dust far smaller than the signature.
  const cell = Math.max(1, Math.ceil(Math.max(w, h) / 400)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const grid = new Uint8Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (dark[y * w + x] >= least) grid[Math.floor(y / cell) * gw + Math.floor(x / cell)] = 1;
  const groups = [];
  for (let start = 0; start < grid.length; start++) {
    if (grid[start] !== 1) continue;
    const g = { n: 0, x0: gw, y0: gh, x1: 0, y1: 0 }, todo = [start];
    grid[start] = 2;
    while (todo.length) {
      const at = todo.pop(), x = at % gw, y = (at - x) / gw;
      g.n++;
      g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.y0 = Math.min(g.y0, y); g.y1 = Math.max(g.y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(gh - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(gw - 1, x + 1); nx++) {
          if (grid[ny * gw + nx] === 1) { grid[ny * gw + nx] = 2; todo.push(ny * gw + nx); }
        }
      }
    }
    groups.push(g);
  }
  if (!groups.length) return null;
  const biggest = Math.max(...groups.map((g) => g.n)), kept = groups.filter((g) => g.n >= biggest * 0.03);
  const x = Math.min(...kept.map((g) => g.x0)) * cell, y = Math.min(...kept.map((g) => g.y0)) * cell;
  return { x, y, w: Math.min(w, (Math.max(...kept.map((g) => g.x1)) + 1) * cell) - x, h: Math.min(h, (Math.max(...kept.map((g) => g.y1)) + 1) * cell) - y };
}
// Same picture on every certificate, so remember the last few answers.
const inkCache = new Map();
function inkBox(image, mime) {
  const key = crypto.createHash('sha256').update(image).digest('hex');
  if (!inkCache.has(key)) {
    if (inkCache.size >= 10) inkCache.clear();
    inkCache.set(key, findInk(image, mime));
  }
  return inkCache.get(key);
}

async function addSigner(db, { name, effective_from: from, image }, createdBy = null) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new UserError('Sila isi nama penuh Presiden.');
  if (clean.length > 100) throw new UserError('Nama terlalu panjang (had 100 aksara).');
  const day = String(from || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) throw new UserError('Tarikh berkuat kuasa tidak sah.');
  if (!image?.length) throw new UserError('Sila muat naik gambar tandatangan.');
  if (image.length > SIGNATURE_MAX) throw new UserError('Gambar tandatangan terlalu besar (had 2 MB).');
  const info = imageInfo(image);
  if (!info) throw new UserError('Tandatangan mesti gambar PNG atau JPG yang lengkap.');
  if (info.w > 4000 || info.h > 4000) throw new UserError('Gambar tandatangan terlalu besar (had 4000 x 4000 piksel).');
  // Every certificate depends on this image, so prove it works before saving it.
  try { await renderPdf({ ...SAMPLE, signer: { name: clean, mime: info.mime, image } }); } catch {
    throw new UserError('Gambar tandatangan tidak dapat dibaca. Sila simpan semula sebagai PNG atau JPG dan cuba lagi.');
  }
  return Number(db.prepare('INSERT INTO certificate_signers (name, mime, image, effective_from, created_by) VALUES (?,?,?,?,?)')
    .run(clean, info.mime, image, day, createdBy).lastInsertRowid);
}

// Only an entry no certificate uses yet: a planned change, or one added by mistake.
function removeSigner(db, id) {
  const r = db.prepare('DELETE FROM certificate_signers WHERE id = ? AND NOT EXISTS (SELECT 1 FROM certificates WHERE signer_id = ?)').run(id, id);
  if (!r.changes) throw new UserError('Tandatangan ini sudah digunakan pada e-sijil dan tidak boleh dipadam.');
}

// ---------- Issuing ----------
// Issue every certificate that is due, for one program or one member.
// Safe to call on every page view. Returns how many were issued.
function issueDue(db, { programId = null, memberId = null, now = Date.now() } = {}) {
  const due = db.prepare(`SELECT r.id, r.member_id, r.program_id, m.name, p.starts_at
    FROM registrations r JOIN programs p ON p.id = r.program_id JOIN members m ON m.id = r.member_id
    WHERE r.status = 'attended' AND p.certificate = 1 AND p.status NOT IN ('draft','cancelled')
      AND p.starts_at >= ? AND p.ends_at < ? AND m.deleted_at IS NULL
      AND (? IS NULL OR r.program_id = ?) AND (? IS NULL OR r.member_id = ?)
      AND NOT EXISTS (SELECT 1 FROM certificates c WHERE c.registration_id = r.id)`)
    .all(START_ISO, new Date(now).toISOString(), programId, programId, memberId, memberId);
  if (!due.length) return 0;
  const ins = db.prepare('INSERT INTO certificates (registration_id, program_id, member_id, serial, name, signer_id, issued_at) VALUES (?,?,?,?,?,?,?)');
  let n = 0;
  tx(db, () => {
    for (const r of due) {
      const signer = signerFor(db, r.starts_at);
      if (!signer) continue; // waits until Admin has added the Presiden's signature
      ins.run(r.id, r.program_id, r.member_id, newSerial(db, r.starts_at), r.name, signer.id, new Date(now).toISOString());
      n++;
    }
  });
  return n;
}

const CERT_SQL = `SELECT c.*, p.title, p.slug, p.starts_at, p.ends_at, p.district_id, m.name AS current_name
  FROM certificates c JOIN programs p ON p.id = c.program_id JOIN members m ON m.id = c.member_id`;
const getBySerial = (db, raw) => {
  const serial = normaliseSerial(raw);
  return (serial && db.prepare(`${CERT_SQL} WHERE c.serial = ?`).get(serial)) || null;
};
const forMember = (db, memberId) => db.prepare(`${CERT_SQL} WHERE c.member_id = ? AND c.cancelled_at IS NULL ORDER BY p.starts_at DESC`).all(memberId);
const forProgram = (db, programId) => db.prepare(`${CERT_SQL} WHERE c.program_id = ?`).all(programId);

// Staff corrections, on one certificate of a program. The serial number never changes.
const ACTIONS = {
  batal: `UPDATE certificates SET cancelled_at = datetime('now') WHERE id = ? AND program_id = ?`,
  pulih: 'UPDATE certificates SET cancelled_at = NULL WHERE id = ? AND program_id = ?',
  nama: 'UPDATE certificates SET name = (SELECT name FROM members WHERE id = certificates.member_id) WHERE id = ? AND program_id = ?',
};
function change(db, programId, id, action) {
  if (!Object.hasOwn(ACTIONS, action) || !db.prepare(ACTIONS[action]).run(id, programId).changes) throw new UserError('E-sijil tidak dijumpai.');
}

// "17 April 2027", "17 hingga 18 April 2027", "30 April hingga 2 Mei 2027"
function dateText(startsAt, endsAt) {
  const part = (iso, opts) => new Date(iso).toLocaleDateString('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', ...opts });
  const full = { day: 'numeric', month: 'long', year: 'numeric' };
  const a = mytDay(startsAt), b = mytDay(endsAt);
  if (a === b) return part(startsAt, full);
  const from = a.slice(0, 7) === b.slice(0, 7) ? { day: 'numeric' } : a.slice(0, 4) === b.slice(0, 4) ? { day: 'numeric', month: 'long' } : full;
  return `${part(startsAt, from)} hingga ${part(endsAt, full)}`;
}

// ---------- PDF (A4 landscape) ----------
const asset = (...p) => fs.readFileSync(path.join(__dirname, ...p));
let assets;
const loadAssets = () => (assets ??= {
  regular: asset('fonts', 'Lexend-Regular.ttf'), semi: asset('fonts', 'Lexend-SemiBold.ttf'), bold: asset('fonts', 'Lexend-Bold.ttf'),
  logo: asset('..', 'public', 'logo-mbs.png'),
});
const hex = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
const RED = hex('#ea272e'), DEEP = hex('#b3161c'), ORANGE = hex('#ef990d'), YELLOW = hex('#fbec05'), INK = hex('#1a1414'), MUTED = hex('#6b5f5a');
const SAMPLE = { name: 'Nama Ahli', title: 'Nama Program', date: 'Tarikh program', serial: 'CONTOH', url: 'https://ahli.beliaselangor.com/semak-sijil' };

// Largest size (down to min) at which the text fits in maxLines lines.
function fit(font, text, { size, min, width, maxLines }) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  for (let s = size; ; s -= 1) {
    const lines = [];
    for (const w of words) {
      const joined = lines.length ? `${lines.at(-1)} ${w}` : w;
      if (lines.length && font.widthOfTextAtSize(joined, s) <= width) lines[lines.length - 1] = joined;
      else lines.push(w);
    }
    const fits = lines.length <= maxLines && lines.every((l) => font.widthOfTextAtSize(l, s) <= width);
    if (fits) return { size: s, lines };
    if (s <= min) {
      const cut = lines.slice(0, maxLines).map((l) => {
        while (l.length > 1 && font.widthOfTextAtSize(l, s) > width) l = l.slice(0, -1);
        return l;
      });
      return { size: s, lines: cut };
    }
  }
}

// c: { name, title, date, serial, url, signer: { name, mime, image } }
async function renderPdf(c) {
  const a = loadAssets();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [regular, semi, bold] = await Promise.all([a.regular, a.semi, a.bold].map((f) => doc.embedFont(f, { subset: true })));
  const logo = await doc.embedPng(a.logo);
  const image = Buffer.from(c.signer.image);
  const signature = c.signer.mime === 'image/png' ? await doc.embedPng(image) : await doc.embedJpg(image);
  doc.setTitle(`Sijil Penyertaan: ${c.title}`);
  doc.setAuthor('Majlis Belia Negeri Selangor');
  doc.setSubject(`No. siri ${c.serial}`);
  doc.setLanguage('ms-MY');

  const W = 841.89, H = 595.28, M = 24;
  const page = doc.addPage([W, H]);
  const centre = (text, y, font, size, color) => page.drawText(text, { x: (W - font.widthOfTextAtSize(text, size)) / 2, y, font, size, color });

  // Track lanes in the top right corner, cut off by the frame.
  page.pushOperators(pushGraphicsState(), rectangle(M, M, W - 2 * M, H - 2 * M), clip(), endPath());
  for (const [r, color] of [[128, YELLOW], [100, ORANGE], [72, RED]]) {
    page.drawCircle({ x: W - M - 46, y: H - M - 40, size: r, borderWidth: 18, borderColor: color });
  }
  page.pushOperators(popGraphicsState());
  page.drawRectangle({ x: M, y: M, width: W - 2 * M, height: H - 2 * M, borderWidth: 5, borderColor: RED });

  page.drawImage(logo, { x: (W - 88) / 2, y: 460, width: 88, height: 88 });
  centre('Sijil Penyertaan', 408, bold, 40, DEEP);
  centre('Dengan ini disahkan bahawa', 377, regular, 14, MUTED);

  // Name, "telah menyertai", program and date share the space between y = 370 and 185.
  const name = fit(semi, c.name, { size: 32, min: 18, width: 640, maxLines: 2 });
  const title = fit(semi, c.title, { size: 24, min: 13, width: 640, maxLines: 3 });
  const lead = 1.2, gap = 25;
  const height = (name.lines.length * name.size + title.lines.length * title.size) * lead + 2 * gap;
  let y = 370 - Math.max(0, (185 - height) / 2);
  for (const l of name.lines) { y -= name.size * lead; centre(l, y, semi, name.size, INK); }
  y -= gap; centre('telah menyertai', y, regular, 14, MUTED); y -= 4;
  for (const l of title.lines) { y -= title.size * lead; centre(l, y, semi, title.size, INK); }
  y -= gap; centre(c.date, y, regular, 15, MUTED);

  // Presiden, bottom left.
  const L = 64, lineY = 102, lineW = 270;
  const who = fit(semi, c.signer.name, { size: 14, min: 9, width: lineW, maxLines: 1 });
  // Sized by its pen strokes, not by the picture; centred over the name and resting on the line.
  // The clip keeps the picture's blank margins off the rest of the page.
  const ink = inkBox(image, c.signer.mime) || { x: 0, y: 0, w: signature.width, h: signature.height };
  const k = Math.min(240 / ink.w, 74 / ink.h), inkX = L + Math.max(0, (semi.widthOfTextAtSize(who.lines[0], who.size) - ink.w * k) / 2), inkY = lineY - 3;
  page.pushOperators(pushGraphicsState(), rectangle(inkX - 1, inkY - 1, ink.w * k + 2, ink.h * k + 2), clip(), endPath());
  page.drawImage(signature, { x: inkX - ink.x * k, y: inkY - (signature.height - ink.y - ink.h) * k, width: signature.width * k, height: signature.height * k });
  page.pushOperators(popGraphicsState());
  page.drawLine({ start: { x: L, y: lineY }, end: { x: L + lineW, y: lineY }, thickness: 1, color: INK });
  page.drawText(who.lines[0], { x: L, y: 84, font: semi, size: who.size, color: INK });
  page.drawText('Presiden', { x: L, y: 67, font: regular, size: 11.5, color: MUTED });
  page.drawText('Majlis Belia Negeri Selangor', { x: L, y: 52, font: regular, size: 11.5, color: MUTED });

  // QR code and serial number, bottom right.
  const { modules } = QRCode.create(c.url, { errorCorrectionLevel: 'M' });
  const Q = 92, u = Q / modules.size, qx = W - 64 - Q, qy = 84;
  let d = '';
  for (let r = 0; r < modules.size; r++) for (let q = 0; q < modules.size; q++) if (modules.get(r, q)) d += `M${q} ${r}h1v1h-1z`;
  page.drawSvgPath(d, { x: qx, y: qy + Q, scale: u, color: INK });
  const right = (text, ty, font, size, color) => page.drawText(text, { x: W - 64 - font.widthOfTextAtSize(text, size), y: ty, font, size, color });
  right('Imbas untuk semak', 67, regular, 10.5, MUTED);
  right(`No. siri ${c.serial}`, 52, semi, 10.5, INK);
  return Buffer.from(await doc.save());
}

const pdfFor = (db, cert, base) => renderPdf({
  name: cert.name, title: cert.title, date: dateText(cert.starts_at, cert.ends_at), serial: cert.serial,
  url: `${base}/semak-sijil/${cert.serial}`, signer: getSigner(db, cert.signer_id),
});
const samplePdf = (signer, base) => renderPdf({ ...SAMPLE, url: `${base}/semak-sijil`, signer });

module.exports = {
  available, mytDay, normaliseSerial, SIGNATURE_MAX, signerFor, listSigners, getSigner, addSigner, removeSigner,
  issueDue, getBySerial, forMember, forProgram, change, dateText, renderPdf, pdfFor, samplePdf, inkBox,
};
