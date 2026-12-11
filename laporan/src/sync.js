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
      db.prepare(`UPDATE documents SET file_name = ?, section = ?, title = ?, sort_key = ? ${doc.overridden ? '' : ', restricted = ?, downloadable = ?'} WHERE id = ?`)
        .run(...[f.name, meta.section, meta.title, meta.sortKey, ...(doc.overridden ? [] : [meta.restricted ? 1 : 0, meta.downloadable ? 1 : 0]), doc.id]);
    }
    if (doc.version === f.version && doc.status !== 'baru') continue;
    if (!canRender(f.mimeType)) {
      db.prepare("UPDATE documents SET status = 'tidak_disokong', version = ?, mime = ?, error = ? WHERE id = ?")
        .run(f.version, f.mimeType, 'Sila muat naik sebagai PDF.', doc.id);
      continue;
    }
    try {
      fs.rmSync(docDir(cache, doc), { recursive: true, force: true });
      fs.mkdirSync(docDir(cache, doc), { recursive: true });
      await drive.download(f, pdfPath(cache, doc));
      const tmp = `${pagesDir(cache, doc)}.tmp`;
      fs.rmSync(tmp, { recursive: true, force: true });
      await render(pdfPath(cache, doc), tmp);
      fs.renameSync(tmp, pagesDir(cache, doc));
      const { pages } = JSON.parse(fs.readFileSync(path.join(pagesDir(cache, doc), 'meta.json'), 'utf8'));
      db.prepare("UPDATE documents SET status = 'sedia', error = NULL, version = ?, mime = ?, size = ?, pages = ?, updated_at = ? WHERE id = ?")
        .run(f.version, f.mimeType, fs.statSync(pdfPath(cache, doc)).size, pages, new Date().toISOString(), doc.id);
      changed++;
    } catch (e) {
      log.error?.(`[sync] ${f.name}: ${e.message}`);
      db.prepare("UPDATE documents SET status = 'ralat', error = ?, version = ? WHERE id = ?").run(String(e.message).slice(0, 500), f.version, doc.id);
    }
  }
  for (const d of db.prepare('SELECT id, drive_id FROM documents WHERE pat_id = ?').all(pat.id)) {
    if (!seen.has(d.drive_id)) {
      db.prepare('DELETE FROM documents WHERE id = ?').run(d.id);
      fs.rmSync(docDir(cache, d), { recursive: true, force: true });
    }
  }
  db.prepare('UPDATE pats SET sync_error = NULL, synced_at = ? WHERE id = ?').run(new Date().toISOString(), pat.id);
  return { pat: pat.number, files: files.length, changed };
}

module.exports = { syncAll, syncPat, renderPdf, cacheDir, pdfPath, pagesDir };
