// Ruang Calon: confirmed candidates write a manifesto, the JK reviews it, and
// the approved copy is shown on the Kempen page. Editing after approval keeps
// the approved copy public until the JK approves the new one.
const { UserError } = require('./errors');
const { tx } = require('./db');
const files = require('./files');
const { audit } = require('./nominations');

const EMPTY = { vision: '', focus: ['', '', ''], body: '', video_url: '', social_url: '', pdf_doc_id: null, photo_doc_id: null };
const LIMITS = { vision: 150, focus: 120, words: 800 };
const STATUS_LABEL = { draft: 'Draf', pending: 'Menunggu semakan JK', approved: 'Diluluskan dan dipaparkan', changes: 'Perlu pindaan' };

const wordCount = (t) => (String(t).trim().match(/\S+/g) || []).length;

function cleanUrl(u, label) {
  u = String(u || '').trim();
  if (!u) return '';
  let url;
  try { url = new URL(u); } catch { throw new UserError(`${label}: pautan tidak sah.`); }
  if (url.protocol !== 'https:') throw new UserError(`${label}: pautan mesti bermula dengan https://`);
  return url.toString().slice(0, 300);
}

function get(db, nominationId) {
  const m = db.prepare('SELECT * FROM manifestos WHERE nomination_id = ?').get(nominationId);
  if (!m) return { nomination_id: nominationId, status: null, draft: { ...EMPTY }, published: null };
  return { ...m, draft: { ...EMPTY, ...JSON.parse(m.draft_json) }, published: m.published_json ? JSON.parse(m.published_json) : null };
}

// uploads: { pdf?, gambar? } multer files. action: 'save' | 'submit'.
function save(db, nomination, body, uploads, action, now = new Date()) {
  if (nomination.status !== 'accepted') throw new UserError('Manifesto hanya boleh ditulis selepas pencalonan anda diterima.');
  const cur = get(db, nomination.id);
  // Saving a pending manifesto as a draft pulls it back from the JK queue,
  // so the JK never reviews a text that is still changing.
  const d = {
    vision: String(body.vision || '').trim().slice(0, 400),
    focus: [body.focus1, body.focus2, body.focus3].map((f) => String(f || '').trim().slice(0, 400)),
    body: String(body.body || '').trim().slice(0, 20000),
    video_url: cleanUrl(body.video_url, 'Pautan video'),
    social_url: cleanUrl(body.social_url, 'Pautan media sosial'),
    pdf_doc_id: cur.draft.pdf_doc_id,
    photo_doc_id: cur.draft.photo_doc_id,
  };
  if (d.vision.length > LIMITS.vision) throw new UserError(`Visi: maksimum ${LIMITS.vision} aksara.`);
  if (d.focus.some((f) => f.length > LIMITS.focus)) throw new UserError(`Setiap fokus utama: maksimum ${LIMITS.focus} aksara.`);
  if (wordCount(d.body) > LIMITS.words) throw new UserError(`Manifesto penuh: maksimum ${LIMITS.words} patah perkataan (kini ${wordCount(d.body)}).`);
  if (body.remove_pdf === 'on') d.pdf_doc_id = null;
  if (action === 'submit') {
    if (!d.vision) throw new UserError('Sila isi visi anda.');
    if (!d.focus[0]) throw new UserError('Sila isi sekurang-kurangnya satu fokus utama.');
    if (wordCount(d.body) < 30) throw new UserError('Manifesto penuh terlalu pendek (sekurang-kurangnya 30 patah perkataan).');
    if (body.ethics !== 'on') throw new UserError('Sila akui bahawa manifesto anda mematuhi etika kempen.');
  }
  return tx(db, () => {
    if (uploads.pdf) {
      const mime = files.check(uploads.pdf, 'Dokumen manifesto', ['application/pdf']);
      d.pdf_doc_id = files.store(db, { nominationId: nomination.id, kind: 'manifesto_pdf', title: 'Manifesto', file: uploads.pdf, mime });
    }
    if (uploads.gambar) {
      const mime = files.check(uploads.gambar, 'Gambar profil', files.IMAGES);
      d.photo_doc_id = files.store(db, { nominationId: nomination.id, kind: 'gambar_cadangan', title: 'Gambar profil (baharu)', file: uploads.gambar, mime });
    }
    const status = action === 'submit' ? 'pending' : 'draft';
    const at = now.toISOString();
    db.prepare(`INSERT INTO manifestos (nomination_id, draft_json, status, submitted_at, updated_at) VALUES (?,?,?,?,?)
      ON CONFLICT(nomination_id) DO UPDATE SET draft_json = excluded.draft_json, status = excluded.status,
        submitted_at = COALESCE(excluded.submitted_at, manifestos.submitted_at), updated_at = excluded.updated_at`)
      .run(nomination.id, JSON.stringify(d), status, action === 'submit' ? at : null, at);
    return status;
  });
}

function approve(db, nominationId, admin, now = new Date()) {
  const m = get(db, nominationId);
  if (m.status !== 'pending') throw new UserError('Manifesto ini tidak menunggu semakan.');
  tx(db, () => {
    const d = m.draft;
    // A new photo becomes the public one only once the JK approves it.
    if (d.photo_doc_id) {
      db.prepare("UPDATE documents SET kind = 'gambar_lama' WHERE nomination_id = ? AND kind = 'gambar'").run(nominationId);
      db.prepare("UPDATE documents SET kind = 'gambar' WHERE id = ? AND nomination_id = ?").run(d.photo_doc_id, nominationId);
      d.photo_doc_id = null;
    }
    const json = JSON.stringify(d);
    db.prepare(`UPDATE manifestos SET status = 'approved', review_note = NULL, reviewed_by = ?, reviewed_at = ?,
      draft_json = ?, published_json = ?, published_at = ? WHERE nomination_id = ?`)
      .run(admin.id, now.toISOString(), json, json, now.toISOString(), nominationId);
    audit(db, admin.id, 'lulus-manifesto', String(nominationId));
  });
}

function requestChanges(db, nominationId, admin, note, now = new Date()) {
  note = String(note || '').trim().slice(0, 2000);
  if (note.length < 5) throw new UserError('Sila nyatakan pindaan yang diperlukan.');
  const m = get(db, nominationId);
  if (m.status !== 'pending') throw new UserError('Manifesto ini tidak menunggu semakan.');
  db.prepare("UPDATE manifestos SET status = 'changes', review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE nomination_id = ?")
    .run(note, admin.id, now.toISOString(), nominationId);
  audit(db, admin.id, 'pinda-manifesto', String(nominationId));
}

module.exports = { get, save, approve, requestChanges, wordCount, LIMITS, STATUS_LABEL };
