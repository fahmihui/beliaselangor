// Keeps the portal in step with the PAT folders on Google Drive:
// new or changed files are downloaded, rendered to flipbook pages and listed;
// files removed from the folder disappear from the portal.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { parseFileName } = require('./sections');
const { canRender } = require('./drive');

function cacheDir(env = process.env) {
  return env.CACHE_DIR || path.join(__dirname, '..', 'data', 'cache');
}

const docDir = (cache, doc) => path.join(cache, 'docs', String(doc.id));
const pdfPath = (cache, doc) => path.join(docDir(cache, doc), 'asal.pdf');
const pagesDir = (cache, doc) => path.join(docDir(cache, doc), 'halaman');

function renderPdf(file, outDir, timeoutMs = 30 * 60e3) {
  const worker = path.join(__dirname, 'render-worker.mjs');
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['--max-old-space-size=1024', worker, file, outDir], { timeout: timeoutMs },
      (err, _stdout, stderr) => (err ? reject(new Error((stderr || err.message).slice(-500))) : resolve()));
  });
}

// Copies a PDF into the cache for doc and renders its flipbook pages.
async function ingest(db, doc, srcPath, { cache = cacheDir(), render = renderPdf, version = '', mime = 'application/pdf' } = {}) {
  try {
    const head = Buffer.alloc(5);
    const fd = fs.openSync(srcPath, 'r'); fs.readSync(fd, head, 0, 5, 0); fs.closeSync(fd);
    if (head.toString('latin1') !== '%PDF-') throw new Error('Fail ini bukan PDF.');
    fs.rmSync(docDir(cache, doc), { recursive: true, force: true });
    fs.mkdirSync(docDir(cache, doc), { recursive: true });
    fs.copyFileSync(srcPath, pdfPath(cache, doc));
    const tmp = `${pagesDir(cache, doc)}.tmp`;
    fs.rmSync(tmp, { recursive: true, force: true });
    await render(pdfPath(cache, doc), tmp);
    fs.renameSync(tmp, pagesDir(cache, doc));
    const { pages } = JSON.parse(fs.readFileSync(path.join(pagesDir(cache, doc), 'meta.json'), 'utf8'));
    db.prepare("UPDATE documents SET status = 'sedia', error = NULL, version = ?, mime = ?, size = ?, pages = ?, updated_at = ? WHERE id = ?")
      .run(version, mime, fs.statSync(pdfPath(cache, doc)).size, pages, new Date().toISOString(), doc.id);
    return true;
  } catch (e) {
    db.prepare("UPDATE documents SET status = 'ralat', error = ?, version = ? WHERE id = ?").run(String(e.message).slice(0, 500), version, doc.id);
    return false;
  }
}

// Documents added by hand (upload or Drive link) are kept by folder syncs.
const isManual = (driveId) => /^(upload|link):/.test(driveId);

// Adds a document to a PAT from a local file (admin upload or Drive link).
// section + title: the Urusetia's own label; without them both come from the file name.
function addManual(db, patId, { key, fileName, section, title }) {
  const { parseFileName, labelMeta } = require('./sections');
  const meta = section != null ? labelMeta(section, title) : parseFileName(fileName);
  const r = db.prepare(`INSERT INTO documents (pat_id, drive_id, file_name, section, title, sort_key, mime, version, restricted, downloadable)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(patId, key, fileName, meta.section, meta.title, meta.sortKey, 'application/pdf', '',
    meta.restricted ? 1 : 0, meta.downloadable ? 1 : 0);
  if (section != null) db.prepare('UPDATE documents SET overridden = 1 WHERE id = ?').run(Number(r.lastInsertRowid));
  return db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(r.lastInsertRowid));
}

let running = null;

// Syncs every PAT that has a folder. Only one sync runs at a time.
function syncAll(db, drive, opts = {}) {
  if (!drive) return Promise.resolve({ skipped: 'Tiada kunci Google Drive.' });
  if (running) return running;
  running = (async () => {
    const out = [];
    for (const pat of db.prepare("SELECT * FROM pats WHERE folder_id <> '' ORDER BY number DESC").all()) {
      out.push(await syncPat(db, drive, pat, opts));
    }
    return out;
  })().finally(() => { running = null; });
  return running;
}

async function syncPat(db, drive, pat, { cache = cacheDir(), render = renderPdf, log = console } = {}) {
  let files;
  try {
    files = await drive.list(pat.folder_id);
  } catch (e) {
    db.prepare('UPDATE pats SET sync_error = ?, synced_at = ? WHERE id = ?').run(String(e.message).slice(0, 500), new Date().toISOString(), pat.id);
    log.error?.(`[sync] PAT ${pat.number}: ${e.message}`);
    return { pat: pat.number, error: e.message };
  }
  files = files.filter((f) => f.mimeType !== 'application/vnd.google-apps.folder');
  const seen = new Set();
  let changed = 0;
  for (const f of files) {
    seen.add(f.id);
    const meta = parseFileName(f.name);
    const existing = db.prepare('SELECT * FROM documents WHERE pat_id = ? AND drive_id = ?').get(pat.id, f.id);
    let doc = existing;
    if (!doc) {
      const r = db.prepare(`INSERT INTO documents (pat_id, drive_id, file_name, section, title, sort_key, mime, version, size, restricted, downloadable)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(pat.id, f.id, f.name, meta.section, meta.title, meta.sortKey, f.mimeType, '', f.size,
        meta.restricted ? 1 : 0, meta.downloadable ? 1 : 0);
      doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(r.lastInsertRowid));
    } else if (doc.file_name !== f.name) {
      // A document the Urusetia labelled by hand keeps its section, label and access.
      if (doc.overridden) db.prepare('UPDATE documents SET file_name = ? WHERE id = ?').run(f.name, doc.id);
      else db.prepare('UPDATE documents SET file_name = ?, section = ?, title = ?, sort_key = ?, restricted = ?, downloadable = ? WHERE id = ?')
        .run(f.name, meta.section, meta.title, meta.sortKey, meta.restricted ? 1 : 0, meta.downloadable ? 1 : 0, doc.id);
    }
    if (doc.version === f.version && doc.status !== 'baru') continue;
    if (!canRender(f.mimeType)) {
      db.prepare("UPDATE documents SET status = 'tidak_disokong', version = ?, mime = ?, error = ? WHERE id = ?")
        .run(f.version, f.mimeType, 'Sila muat naik sebagai PDF.', doc.id);
      continue;
    }
    const tmpFile = path.join(cache, `dl-${doc.id}.pdf`);
    try {
      fs.mkdirSync(cache, { recursive: true });
      await drive.download(f, tmpFile);
      if (await ingest(db, doc, tmpFile, { cache, render, version: f.version, mime: f.mimeType })) changed++;
    } catch (e) {
      log.error?.(`[sync] ${f.name}: ${e.message}`);
      db.prepare("UPDATE documents SET status = 'ralat', error = ?, version = ? WHERE id = ?").run(String(e.message).slice(0, 500), f.version, doc.id);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  }
  for (const d of db.prepare('SELECT id, drive_id FROM documents WHERE pat_id = ?').all(pat.id)) {
    if (!seen.has(d.drive_id) && !isManual(d.drive_id)) {
      db.prepare('DELETE FROM documents WHERE id = ?').run(d.id);
      fs.rmSync(docDir(cache, d), { recursive: true, force: true });
    }
  }
  db.prepare('UPDATE pats SET sync_error = NULL, synced_at = ? WHERE id = ?').run(new Date().toISOString(), pat.id);
  return { pat: pat.number, files: files.length, changed };
}

// Bump when render-worker output changes, so documents already in the cache
// are drawn again once at startup (v2: bundled fonts for non-embedded text).
const RENDER_VERSION = '2';

// Re-renders every ready document from its cached PDF, one at a time.
// Old pages stay visible until the new ones are swapped in.
async function rerenderAll(db, { cache = cacheDir(), render = renderPdf, log = console } = {}) {
  const { getSetting, setSetting } = require('./db');
  if (getSetting(db, 'render-version') === RENDER_VERSION) return 0;
  let n = 0;
  for (const doc of db.prepare("SELECT * FROM documents WHERE status = 'sedia' ORDER BY id").all()) {
    const pdf = pdfPath(cache, doc);
    if (!fs.existsSync(pdf)) continue;
    const tmp = `${pagesDir(cache, doc)}.tmp`, old = `${pagesDir(cache, doc)}.lama`;
    try {
      fs.rmSync(tmp, { recursive: true, force: true });
      await render(pdf, tmp);
      fs.rmSync(old, { recursive: true, force: true });
      if (fs.existsSync(pagesDir(cache, doc))) fs.renameSync(pagesDir(cache, doc), old);
      fs.renameSync(tmp, pagesDir(cache, doc));
      fs.rmSync(old, { recursive: true, force: true });
      const { pages } = JSON.parse(fs.readFileSync(path.join(pagesDir(cache, doc), 'meta.json'), 'utf8'));
      db.prepare('UPDATE documents SET pages = ?, updated_at = ? WHERE id = ?').run(pages, new Date().toISOString(), doc.id);
      n++;
    } catch (e) {
      log.error?.(`[laporan] re-render doc ${doc.id} failed: ${e.message}`);
    }
  }
  setSetting(db, 'render-version', RENDER_VERSION);
  log.log?.(`[laporan] re-rendered ${n} documents (render v${RENDER_VERSION})`);
  return n;
}

module.exports = { syncAll, rerenderAll, syncPat, renderPdf, cacheDir, pdfPath, pagesDir, ingest, addManual, docDir };
