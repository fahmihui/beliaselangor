// Uploaded files: checked by content (not by the name or the browser's claim),
// saved with random names in UPLOAD_DIR, outside public/.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { UserError } = require('./errors');

const MAX_BYTES = 5 * 1024 * 1024;

function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

const IMAGES = ['image/jpeg', 'image/png'];
const DOCS = ['image/jpeg', 'image/png', 'application/pdf'];

function check(file, label, allowed) {
  if (!file) throw new UserError(`Sila muat naik ${label}.`);
  if (file.size > MAX_BYTES) throw new UserError(`${label}: saiz fail melebihi 5MB.`);
  const mime = sniff(file.buffer);
  if (!mime || !allowed.includes(mime)) {
    throw new UserError(`${label}: format tidak diterima (${allowed === IMAGES ? 'JPG atau PNG' : 'PDF, JPG atau PNG'} sahaja).`);
  }
  return mime;
}

function uploadDir() {
  return process.env.UPLOAD_DIR || path.join(__dirname, '..', 'data', 'uploads');
}

// Saves and records one file; returns the documents row id.
function store(db, { nominationId = null, kind, title = '', file, mime }) {
  const dir = uploadDir();
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(16).toString('hex') + ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' }[mime]);
  fs.writeFileSync(path.join(dir, name), file.buffer, { mode: 0o600 });
  return Number(db.prepare(`INSERT INTO documents (nomination_id, kind, title, file, mime, size, original_name)
    VALUES (?,?,?,?,?,?,?)`).run(nominationId, kind, title, name, mime, file.size,
    String(file.originalname || '').slice(0, 200)).lastInsertRowid);
}

function send(res, doc, { download = true } = {}) {
  res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').type(doc.mime);
  if (download) {
    const ext = path.extname(doc.file);
    const base = (doc.title || doc.kind).replace(/[^\w.-]+/g, '_').slice(0, 80);
    res.attachment(base.endsWith(ext) ? base : base + ext);
  }
  res.sendFile(path.join(uploadDir(), doc.file));
}

module.exports = { sniff, check, store, send, IMAGES, DOCS, MAX_BYTES };
