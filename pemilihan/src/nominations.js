// Nominations: online Borang Pencalonan, JK review (Ulasan Jawatankuasa),
// appeal, withdrawal, ballot numbers and the public candidate list.
const { UserError } = require('./errors');
const { tx } = require('./db');
const pii = require('./pii');
const rules = require('./rules');
const auth = require('./auth');
const files = require('./files');
const { canWithdraw } = require('./settings');

const UPLOADS = [
  ['gambar', 'Gambar profil (berukuran pasport)', files.IMAGES],
  ['ic_calon', 'Salinan kad pengenalan calon', files.DOCS],
  ['ic_pencadang', 'Salinan kad pengenalan pencadang', files.DOCS],
  ['ic_penyokong', 'Salinan kad pengenalan penyokong', files.DOCS],
  ['insolvensi', 'Penyata status insolvensi (terkini)', files.DOCS],
  ['borang', 'Borang pencalonan bertandatangan dan bercop pertubuhan', files.DOCS],
  ['syarat', 'Syarat-syarat pencalonan yang ditandatangani', files.DOCS],
];
const UPLOAD_LABEL = Object.fromEntries(UPLOADS.map(([k, l]) => [k, l]));

const ACTIVE = "status IN ('submitted','accepted')";
const STATUS_LABEL = {
  submitted: 'Dalam semakan', accepted: 'Diterima (calon bertanding)', rejected: 'Ditolak',
  withdrawn: 'Menarik diri', disqualified: 'Dibatalkan oleh JK',
};

const refNo = (id) => `PMBS27-${String(id).padStart(4, '0')}`;
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const ticked = (v) => v === 'on' || v === '1' || v === 'true';

// Age on voting day if set, otherwise today.
function ageOnVote(birthDate, s, now = new Date()) {
  return pii.ageOn(birthDate, s.vote_at ? new Date(s.vote_at) : now);
}

// Checks the form. Returns the values to store (IC numbers already hashed).
function parse(db, body, s, now = new Date()) {
  const v = {};
  v.position = str(body.position, 40);
  if (!rules.POSITION[v.position]) throw new UserError('Sila pilih jawatan yang ditandingi.');
  v.name = str(body.name, 120);
  if (v.name.length < 3) throw new UserError('Sila isi nama penuh calon seperti dalam kad pengenalan.');
  const ic = pii.normalizeIc(body.ic);
  if (!ic) throw new UserError('No. kad pengenalan calon tidak sah (12 digit).');
  v.birth_date = pii.icBirthDate(ic, now);
  if (!v.birth_date) throw new UserError('No. kad pengenalan calon tidak sah (tarikh lahir).');
  if (!rules.birthYearOk(v.birth_date, s.min_birth_year)) {
    throw new UserError(`Tidak layak: calon mesti lahir pada tahun ${s.min_birth_year} atau selepasnya.`);
  }
  if (ageOnVote(v.birth_date, s, now) < 18) throw new UserError('Tidak layak: calon mesti berumur sekurang-kurangnya 18 tahun pada hari pemilihan.');
  v.gender = pii.icGender(ic);
  if (!ticked(body.citizen)) throw new UserError('Tidak layak: calon mesti warganegara Malaysia (Fasal 20.1).');
  if (body.insolvency !== 'tidak-bankrap') throw new UserError('Tidak layak: calon yang diisytiharkan bankrap tidak boleh bertanding.');
  v.org = str(body.org, 40);
  if (!rules.ORGS[v.org]) throw new UserError('Sila pilih pertubuhan yang diwakili.');
  if (!rules.canStand(v.org)) throw new UserError('Tidak layak: wakil Badan Bersekutu tidak boleh bertanding (Fasal 5.2 dan 8.1).');
  v.org_role = str(body.org_role, 120);
  if (!v.org_role) throw new UserError('Sila isi jawatan calon dalam pertubuhan.');
  v.occupation = str(body.occupation, 120);
  v.employer = str(body.employer, 160);
  v.address = str(body.address, 400);
  if (v.address.length < 10) throw new UserError('Sila isi alamat surat-menyurat yang lengkap.');
  v.phone = str(body.phone, 30);
  if (!/^\+?[\d\s-]{9,20}$/.test(v.phone)) throw new UserError('No. telefon tidak sah.');
  v.email = auth.normEmail(body.email);
  auth.checkEmail(v.email);
  auth.checkPassword(body.password);
  if (body.password !== body.password2) throw new UserError('Pengesahan kata laluan tidak sama.');
  v.password = body.password;
  v.not_mbs_officer = 0;
  if (v.position === 'juru-audit') {
    if (!ticked(body.not_mbs_officer)) throw new UserError('Calon Juru Audit mesti mengesahkan bahawa beliau bukan pegawai MBS (Fasal 22.1).');
    v.not_mbs_officer = 1;
  }

  const person = (role, label) => {
    const name = str(body[`${role}_name`], 120);
    if (name.length < 3) throw new UserError(`Sila isi nama ${label}.`);
    const pic = pii.normalizeIc(body[`${role}_ic`]);
    if (!pic || !pii.icBirthDate(pic, now)) throw new UserError(`No. kad pengenalan ${label} tidak sah (12 digit).`);
    const org = str(body[`${role}_org`], 40);
    if (!rules.ORGS[org]) throw new UserError(`Sila pilih pertubuhan ${label}.`);
    return { name, ic: pic, hash: pii.hashIc(pic), last4: pic.slice(-4), org };
  };
  const pc = person('pencadang', 'pencadang');
  const ps = person('penyokong', 'penyokong');
  if (pc.org !== v.org) throw new UserError('Pencadang mesti daripada pertubuhan yang sama dengan calon.');
  if (ps.org === v.org) throw new UserError('Penyokong mesti daripada pertubuhan lain (bukan pertubuhan calon).');
  if (new Set([ic, pc.ic, ps.ic]).size < 3) throw new UserError('Calon, pencadang dan penyokong mesti tiga orang yang berbeza.');

  if (!ticked(body.consent)) throw new UserError('Sila beri persetujuan paparan maklumat calon kepada umum.');
  if (!ticked(body.declare)) throw new UserError('Sila tandakan akuan calon.');

  v.ic_hash = pii.hashIc(ic);
  v.ic_last4 = ic.slice(-4);
  v.ic_enc = pii.encryptIc(ic);
  v.pc = pc; v.ps = ps;

  const dup = db.prepare(`SELECT ref_no FROM nominations WHERE ic_hash = ? AND ${ACTIVE}`).get(v.ic_hash);
  if (dup) {
    throw new UserError(`Pencalonan bagi no. kad pengenalan ini sudah wujud (${dup.ref_no}). Seorang calon hanya boleh bertanding bagi satu jawatan. Tarik diri dahulu di Ruang Calon jika ingin menukar jawatan.`);
  }
  if (db.prepare(`SELECT 1 FROM nominations WHERE email = ? AND ${ACTIVE}`).get(v.email)) {
    throw new UserError('E-mel ini sudah digunakan bagi pencalonan lain. Sila guna e-mel calon sendiri.');
  }
  const used = db.prepare(`SELECT 1 FROM nominations WHERE position = ? AND ${ACTIVE}
    AND (pencadang_ic_hash = ? OR penyokong_ic_hash = ?)`);
  if (used.get(v.position, pc.hash, pc.hash)) throw new UserError('Pencadang ini telah mencadang atau menyokong calon lain bagi jawatan yang sama.');
  if (used.get(v.position, ps.hash, ps.hash)) throw new UserError('Penyokong ini telah mencadang atau menyokong calon lain bagi jawatan yang sama.');
  return v;
}

// uploads: { field: multerFile }. Every file is required.
function checkUploads(uploads) {
  return UPLOADS.map(([key, label, allowed]) => ({ key, label, file: uploads[key], mime: files.check(uploads[key], label, allowed) }));
}

function submit(db, body, uploads, s, now = new Date()) {
  const v = parse(db, body, s, now);
  const checked = checkUploads(uploads);
  return tx(db, () => {
    const at = now.toISOString();
    const r = db.prepare(`INSERT INTO nominations (position, org, org_role, name, gender, ic_enc, ic_hash, ic_last4, birth_date,
      occupation, employer, address, phone, email, password_hash, insolvency_ok, not_mbs_officer,
      pencadang_name, pencadang_ic_hash, pencadang_ic_last4, pencadang_org,
      penyokong_name, penyokong_ic_hash, penyokong_ic_last4, penyokong_org, consent_public_at, declared_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      v.position, v.org, v.org_role, v.name, v.gender, v.ic_enc, v.ic_hash, v.ic_last4, v.birth_date,
      v.occupation, v.employer, v.address, v.phone, v.email, auth.hashPassword(v.password), v.not_mbs_officer,
      v.pc.name, v.pc.hash, v.pc.last4, v.pc.org, v.ps.name, v.ps.hash, v.ps.last4, v.ps.org, at, at, at);
    const id = Number(r.lastInsertRowid);
    db.prepare('UPDATE nominations SET ref_no = ? WHERE id = ?').run(refNo(id), id);
    for (const c of checked) files.store(db, { nominationId: id, kind: c.key, title: c.label, file: c.file, mime: c.mime });
    return { id, ref_no: refNo(id) };
  });
}

const get = (db, id) => db.prepare('SELECT * FROM nominations WHERE id = ?').get(id);
function mustGet(db, id) {
  const n = get(db, id);
  if (!n) throw new UserError('Pencalonan tidak dijumpai.');
  return n;
}

function audit(db, adminId, action, detail = '') {
  db.prepare('INSERT INTO audit_log (admin_id, action, detail) VALUES (?,?,?)').run(adminId ?? null, action, String(detail).slice(0, 500));
}

const approvals = (db, id) => db.prepare(`SELECT a.*, ad.name AS admin_name FROM approvals a JOIN admins ad ON ad.id = a.admin_id
  WHERE nomination_id = ? ORDER BY a.created_at`).all(id);

function approve(db, id, admin, note, s, now = new Date()) {
  return tx(db, () => {
    const n = mustGet(db, id);
    if (n.status !== 'submitted') throw new UserError('Pencalonan ini tidak lagi dalam semakan.');
    if (db.prepare('SELECT 1 FROM approvals WHERE nomination_id = ? AND admin_id = ?').get(id, admin.id)) {
      throw new UserError('Anda telah pun menerima pencalonan ini. Ia memerlukan pengesahan AJK lain.');
    }
    db.prepare('INSERT INTO approvals (nomination_id, admin_id, note, created_at) VALUES (?,?,?,?)').run(id, admin.id, str(note, 500), now.toISOString());
    const count = db.prepare('SELECT COUNT(*) AS c FROM approvals WHERE nomination_id = ?').get(id).c;
    audit(db, admin.id, 'terima', `${n.ref_no} (${count}/${s.approvals_required})`);
    if (count >= Number(s.approvals_required || 3)) {
      db.prepare("UPDATE nominations SET status = 'accepted', decided_at = ?, decision_reason = NULL WHERE id = ?").run(now.toISOString(), id);
      audit(db, admin.id, 'diterima', n.ref_no);
      return 'accepted';
    }
    return 'pending';
  });
}

function reject(db, id, admin, reason, now = new Date()) {
  reason = str(reason, 1000);
  if (reason.length < 5) throw new UserError('Sila nyatakan sebab pencalonan ditolak.');
  const n = mustGet(db, id);
  if (n.status !== 'submitted') throw new UserError('Pencalonan ini tidak lagi dalam semakan.');
  db.prepare("UPDATE nominations SET status = 'rejected', decided_at = ?, decision_reason = ? WHERE id = ?").run(now.toISOString(), reason, id);
  audit(db, admin.id, 'tolak', `${n.ref_no}: ${reason}`);
}

function appealDeadline(n, s) {
  return n.decided_at ? new Date(new Date(n.decided_at).getTime() + Number(s.appeal_hours || 24) * 3600e3) : null;
}

function appeal(db, id, text, s, now = new Date()) {
  text = str(text, 3000);
  const n = mustGet(db, id);
  if (n.status !== 'rejected') throw new UserError('Rayuan hanya boleh dibuat bagi pencalonan yang ditolak.');
  if (n.appeal_at) throw new UserError('Rayuan anda telah diterima dan sedang dipertimbangkan.');
  if (now > appealDeadline(n, s)) throw new UserError(`Tempoh rayuan (${s.appeal_hours} jam selepas keputusan) telah tamat.`);
  if (text.length < 20) throw new UserError('Sila terangkan alasan rayuan anda (sekurang-kurangnya 20 aksara).');
  db.prepare('UPDATE nominations SET appeal_text = ?, appeal_at = ? WHERE id = ?').run(text, now.toISOString(), id);
}

function resolveAppeal(db, id, admin, outcome) {
  const n = mustGet(db, id);
  if (n.status !== 'rejected' || !n.appeal_at || n.appeal_outcome) throw new UserError('Tiada rayuan untuk diputuskan.');
  if (outcome === 'reinstated') {
    tx(db, () => {
      db.prepare('DELETE FROM approvals WHERE nomination_id = ?').run(id);
      db.prepare("UPDATE nominations SET status = 'submitted', appeal_outcome = 'reinstated', decided_at = NULL WHERE id = ?").run(id);
    });
    audit(db, admin.id, 'rayuan-diterima', `${n.ref_no}: kembali ke semakan`);
  } else if (outcome === 'upheld') {
    db.prepare("UPDATE nominations SET appeal_outcome = 'upheld' WHERE id = ?").run(id);
    audit(db, admin.id, 'rayuan-ditolak', n.ref_no);
  } else throw new UserError('Keputusan rayuan tidak sah.');
}

function withdraw(db, id, reason, s, now = new Date()) {
  const n = mustGet(db, id);
  if (!['submitted', 'accepted'].includes(n.status)) throw new UserError('Pencalonan ini tidak boleh ditarik balik.');
  if (!canWithdraw(s, now)) throw new UserError('Tempoh menarik diri telah tamat.');
  db.prepare("UPDATE nominations SET status = 'withdrawn', withdrawn_at = ?, withdraw_reason = ?, ballot_no = NULL WHERE id = ?")
    .run(now.toISOString(), str(reason, 1000), id);
  audit(db, null, 'tarik-diri', n.ref_no);
}

// Tatacara: the JK may cancel a candidate who breaks the campaign rules.
function disqualify(db, id, admin, reason, now = new Date()) {
  reason = str(reason, 1000);
  if (reason.length < 5) throw new UserError('Sila nyatakan sebab pembatalan.');
  const n = mustGet(db, id);
  if (n.status !== 'accepted') throw new UserError('Hanya calon yang telah diterima boleh dibatalkan.');
  db.prepare("UPDATE nominations SET status = 'disqualified', decided_at = ?, decision_reason = ?, ballot_no = NULL WHERE id = ?")
    .run(now.toISOString(), reason, id);
  audit(db, admin.id, 'batal-calon', `${n.ref_no}: ${reason}`);
}

// Per-candidate approval to show on the public pages (privacy).
function setDisplay(db, id, admin, on, now = new Date()) {
  const n = mustGet(db, id);
  if (on && n.status !== 'accepted') throw new UserError('Hanya calon yang diterima boleh dipaparkan.');
  if (on && !n.consent_public_at) throw new UserError('Calon belum memberi persetujuan paparan.');
  db.prepare('UPDATE nominations SET display_approved_by = ?, display_approved_at = ? WHERE id = ?')
    .run(on ? admin.id : null, on ? now.toISOString() : null, id);
  audit(db, admin.id, on ? 'lulus-paparan' : 'tarik-paparan', n.ref_no);
}

// Ballot numbers: per post, in alphabetical order of name.
function assignNumbers(db, admin) {
  tx(db, () => {
    db.prepare("UPDATE nominations SET ballot_no = NULL WHERE status <> 'accepted'").run();
    for (const p of rules.POSITIONS) {
      const rows = db.prepare("SELECT id FROM nominations WHERE position = ? AND status = 'accepted' ORDER BY name COLLATE NOCASE, id").all(p.code);
      rows.forEach((r, i) => db.prepare('UPDATE nominations SET ballot_no = ? WHERE id = ?').run(i + 1, r.id));
    }
  });
  audit(db, admin.id, 'jana-nombor', '');
}

function publicCandidates(db) {
  const rows = db.prepare(`SELECT n.id, n.ref_no, n.name, n.position, n.org, n.ballot_no,
      (SELECT d.id FROM documents d WHERE d.nomination_id = n.id AND d.kind = 'gambar' ORDER BY d.id DESC LIMIT 1) AS photo_id,
      m.published_json
    FROM nominations n LEFT JOIN manifestos m ON m.nomination_id = n.id
    WHERE n.status = 'accepted' AND n.display_approved_at IS NOT NULL`).all();
  const order = Object.fromEntries(rules.POSITIONS.map((p, i) => [p.code, i]));
  return rows.sort((a, b) => order[a.position] - order[b.position] || (a.ballot_no ?? 999) - (b.ballot_no ?? 999) || a.name.localeCompare(b.name));
}

function autoChecks(n, s) {
  const age = ageOnVote(n.birth_date, s);
  return [
    [rules.birthYearOk(n.birth_date, s.min_birth_year), `Lahir ${n.birth_date.slice(0, 4)} (had: ${s.min_birth_year} atau selepas)`],
    [age >= 18, `Umur pada hari pemilihan: ${age} tahun`],
    [rules.canStand(n.org), `Pertubuhan: ${rules.orgName(n.org)}`],
    [n.pencadang_org === n.org, 'Pencadang daripada pertubuhan yang sama'],
    [n.penyokong_org !== n.org, 'Penyokong daripada pertubuhan lain'],
    ...(n.position === 'juru-audit' ? [[n.not_mbs_officer === 1, 'Juru Audit: bukan pegawai MBS (akuan)']] : []),
    [!!n.consent_public_at, 'Persetujuan paparan umum'],
  ];
}

module.exports = {
  UPLOADS, UPLOAD_LABEL, STATUS_LABEL, refNo, parse, submit, get, mustGet, approvals, approve, reject, appeal, appealDeadline,
  resolveAppeal, withdraw, disqualify, setDisplay, assignNumbers, publicCandidates, autoChecks, audit, ageOnVote,
};
