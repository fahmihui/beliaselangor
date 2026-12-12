// Photo gallery per PAT. Photos come from public Google Drive file links or
// uploads; each is resized to a 1600px view image and a 480px thumbnail
// (WebP). Originals are not kept: Drive photos link back to Drive.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BIG = 1600;
const THUMB = 480;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY,
  pat_id INTEGER NOT NULL REFERENCES pats(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  taken TEXT NOT NULL DEFAULT '',
  w INTEGER NOT NULL DEFAULT 0,
  h INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'baru',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pat_id, source)
);`;

const photoDir = (cache, id) => path.join(cache, 'galeri', String(id));

// "20251219_020947230_iOS.jpg" (UTC, as iPhones export to Drive) -> ISO time.
function takenFromName(name) {
  const m = String(name).match(/(20\d{2})(\d{2})(\d{2})[_-](\d{2})(\d{2})(\d{2})/);
  if (!m) return '';
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
}

// Default image processor: buffer -> { w, h } after writing b.webp and t.webp into dir.
async function processImage(buf, dir) {
  const { createCanvas, loadImage } = require('@napi-rs/canvas');
  const img = await loadImage(buf); // applies the EXIF rotation itself
  const draw = (max) => {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = createCanvas(Math.round(img.width * s), Math.round(img.height * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  };
  fs.mkdirSync(dir, { recursive: true });
  const big = draw(BIG);
  fs.writeFileSync(path.join(dir, 'b.webp'), await big.encode('webp', 82));
  fs.writeFileSync(path.join(dir, 't.webp'), await draw(THUMB).encode('webp', 72));
  return { w: big.width, h: big.height };
}

const isImage = (buf) => (buf[0] === 0xff && buf[1] === 0xd8) // JPEG
  || buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) // PNG
  || (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP');

// Direct photo links we accept besides Drive: Facebook's image CDN and MBS's own site.
const IMAGE_HOSTS = [/(^|\.)fbcdn\.net$/i, /(^|\.)beliaselangor\.com$/i];
function imageUrlOf(line) {
  try {
    const u = new URL(String(line).trim());
    return u.protocol === 'https:' && IMAGE_HOSTS.some((re) => re.test(u.hostname)) ? u : null;
  } catch { return null; }
}

const driveIdOf = (link) => (String(link).match(/(?:\/d\/|[?&]id=)([\w-]{20,})/) || [])[1] || null;

function createGallery(db, { cache, fetchImpl = globalThis.fetch, process: proc = processImage, concurrency = 2 }) {
  db.exec(SCHEMA);
  const q = [];
  let running = 0;
  let idle = [];
  const done = () => { if (!running && !q.length) { idle.forEach((f) => f()); idle = []; } };

  const setOk = db.prepare("UPDATE photos SET status = 'sedia', error = '', w = ?, h = ?, file_name = CASE WHEN ? <> '' THEN ? ELSE file_name END, taken = CASE WHEN taken = '' THEN ? ELSE taken END WHERE id = ?");
  const setErr = db.prepare("UPDATE photos SET status = 'ralat', error = ? WHERE id = ?");

  async function work({ id, load }) {
    try {
      const { buf, name } = await load();
      if (!isImage(buf)) throw new Error('Bukan fail gambar (JPG, PNG atau WebP), atau fail tidak dikongsi "Sesiapa yang ada pautan".');
      const { w, h } = await proc(buf, photoDir(cache, id));
      setOk.run(w, h, name || '', name || '', takenFromName(name || ''), id);
    } catch (e) {
      setErr.run(String(e.message || e).slice(0, 300), id);
    }
  }
  const pump = () => {
    while (running < concurrency && q.length) {
      running++;
      work(q.shift()).finally(() => { running--; pump(); done(); });
    }
  };
  const push = (job) => { q.push(job); pump(); };

  const insert = db.prepare('INSERT OR IGNORE INTO photos (pat_id, source, file_name, taken) VALUES (?,?,?,?)');
  const bySource = db.prepare('SELECT * FROM photos WHERE pat_id = ? AND source = ?');

  const fromDrive = (id) => async () => {
    const r = await fetchImpl(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, { redirect: 'follow' });
    if (!r.ok) throw new Error(`Google Drive ${r.status}. Pastikan fail dikongsi "Sesiapa yang ada pautan".`);
    const cd = r.headers.get('content-disposition') || '';
    const name = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1] || (cd.match(/filename="([^"]+)"/i) || [])[1] || '');
    return { buf: Buffer.from(await r.arrayBuffer()), name };
  };

  const fromUrl = (href) => async () => {
    const r = await fetchImpl(href, { redirect: 'follow' });
    if (!r.ok) throw new Error(`Pautan gambar ${r.status}. Pautan Facebook luput selepas beberapa hari; salin semula.`);
    return { buf: Buffer.from(await r.arrayBuffer()), name: decodeURIComponent(new URL(href).pathname.split('/').pop() || '') };
  };

  return {
    // Text with one Drive link per line (other text ignored). Returns { added, skipped, bad }.
    addLinks(patId, text) {
      let added = 0; let skipped = 0; let bad = 0;
      for (const line of String(text).split(/\s+/).filter(Boolean)) {
        const id = driveIdOf(line);
        const url = id ? null : imageUrlOf(line);
        if (!id && !url) { bad++; continue; }
        // A Facebook image link changes its signature every time; its path names the photo.
        const src = id ? `drive:${id}` : `url:${url.hostname}${url.pathname}`;
        const prev = bySource.get(patId, src);
        if (prev && prev.status !== 'ralat') { skipped++; continue; }
        if (!prev) insert.run(patId, src, '', '');
        const row = bySource.get(patId, src);
        db.prepare("UPDATE photos SET status = 'baru', error = '' WHERE id = ?").run(row.id);
        push({ id: row.id, load: id ? fromDrive(id) : fromUrl(url.href) });
        added++;
      }
      return { added, skipped, bad };
    },
    // Uploaded files: [{ path, originalname }]. Files are removed after processing.
    addFiles(patId, files) {
      let added = 0;
      for (const f of files) {
        const buf = fs.readFileSync(f.path);
        fs.rmSync(f.path, { force: true });
        const src = `upload:${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32)}`;
        if (bySource.get(patId, src)) continue;
        insert.run(patId, src, f.originalname, takenFromName(f.originalname));
        const row = bySource.get(patId, src);
        push({ id: row.id, load: async () => ({ buf, name: f.originalname }) });
        added++;
      }
      return added;
    },
    // Re-queue photos left unfinished by a restart.
    resume() {
      for (const p of db.prepare("SELECT * FROM photos WHERE status = 'baru'").all()) {
        if (p.source.startsWith('drive:')) push({ id: p.id, load: fromDrive(p.source.slice(6)) });
        else if (p.source.startsWith('url:beliaselangor.com') || p.source.startsWith('url:www.beliaselangor.com')) push({ id: p.id, load: fromUrl(`https://${p.source.slice(4)}`) });
        else setErr.run('Muat naik terganggu. Sila muat naik semula.', p.id);
      }
    },
    remove(id) {
      db.prepare('DELETE FROM photos WHERE id = ?').run(id);
      fs.rmSync(photoDir(cache, id), { recursive: true, force: true });
    },
    list: (patId, all = false) => db.prepare(`SELECT * FROM photos WHERE pat_id = ?${all ? '' : " AND status = 'sedia'"}
      ORDER BY CASE WHEN taken = '' THEN 1 ELSE 0 END, taken, file_name, id`).all(patId),
    counts: () => Object.fromEntries(db.prepare("SELECT pat_id, COUNT(*) n FROM photos WHERE status = 'sedia' GROUP BY pat_id").all().map((r) => [r.pat_id, r.n])),
    stats: (patId) => db.prepare('SELECT status, COUNT(*) n FROM photos WHERE pat_id = ? GROUP BY status').all(patId)
      .reduce((o, r) => ({ ...o, [r.status]: r.n }), {}),
    file: (id, kind) => path.join(photoDir(cache, id), `${kind}.webp`),
    whenIdle: () => (running || q.length ? new Promise((r) => idle.push(r)) : Promise.resolve()),
  };
}

module.exports = { createGallery, takenFromName, driveIdOf, imageUrlOf, processImage };
