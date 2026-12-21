// Phase 2 routes: meetings, Google Drive document links, invitations,
// attendance (independent QR + manual), quorum, minutes and action items.
const QRCode = require('qrcode');
const { can } = require('./roles');
const qr = require('./qr');
const mv = require('./mviews');
const v = require('./views');
const { fromLocal, ymd, todayYmd } = require('./time');
const minutes = require('./minutes');
const multer = require('multer');
const mf = require('./minitfile');

const PASS_COOKIE = 'ms_hadir';
const MODES = ['fizikal', 'dalam_talian', 'hibrid'];
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

// Google Drive / Docs links only (https).
function driveUrl(s) {
  let u;
  try { u = new URL(String(s).trim()); } catch { return null; }
  if (u.protocol !== 'https:' || !['drive.google.com', 'docs.google.com'].includes(u.hostname)) return null;
  return u.toString().slice(0, 500);
}
function meetUrl(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  let u;
  try { u = new URL(t); } catch { return null; }
  return u.protocol === 'https:' && u.hostname === 'meet.google.com' ? u.toString().slice(0, 300) : null;
}

function register(app, { q, render, signedIn, allow, audit, baseUrl, secure }) {
  // ---------- helpers ----------
  const getMeeting = async (id) => (await q('SELECT * FROM meetings WHERE id = ?', [Number(id) || 0]))[0];
  const isInvited = async (meetingId, userId) => !!(await q('SELECT 1 FROM meeting_invitees WHERE meeting_id = ? AND user_id = ?', [meetingId, userId]))[0];
  const canSee = async (user, m) => can(user, 'meeting.view_all') || isInvited(m.id, user.id);
  const notFound = (req, res) => render(req, res, 'Tiada', v.errorPage('Mesyuarat tidak dijumpai', 'Mesyuarat ini tidak wujud atau anda tidak dijemput.'), '', 404);
  // Loads req.meeting for /m/:id routes the user may see.
  const meeting = async (req, res, next) => {
    const m = await getMeeting(req.params.id);
    if (!m || !(await canSee(req.user, m))) return notFound(req, res);
    req.meeting = m;
    next();
  };
  const back = (res, m, path = '', flash = 'saved') => res.redirect(`/m/${m.id}${path}?m=${flash}`);

  const listMeetings = async (user, where, order, limit = 100) => {
    const all = can(user, 'meeting.view_all');
    return q(`SELECT m.*, mi.status AS min_status, mi.source AS min_source FROM meetings m LEFT JOIN minutes mi ON mi.meeting_id = m.id
      ${all ? '' : 'JOIN meeting_invitees iv ON iv.meeting_id = m.id AND iv.user_id = ?'}
      WHERE ${where} ORDER BY m.starts_at ${order} LIMIT ${limit}`, all ? [] : [user.id]);
  };

  async function quorumOf(m) {
    const [[c]] = [await q("SELECT COUNT(*) n FROM meeting_invitees WHERE meeting_id = ? AND category = 'ahli'", [m.id])];
    const [[p]] = [await q("SELECT COUNT(*) n FROM attendance WHERE meeting_id = ? AND category = 'ahli'", [m.id])];
    const invited = Number(c.n);
    return { quorum: m.quorum || Math.max(1, Math.floor(invited / 2) + 1), present: Number(p.n), invitedAhli: invited };
  }

  // Ordered attendance for minutes: invitees by list order, then manual entries.
  const attendanceList = (meetingId) => q(`SELECT a.* FROM attendance a
    LEFT JOIN meeting_invitees iv ON iv.meeting_id = a.meeting_id AND iv.user_id = a.user_id
    WHERE a.meeting_id = ? ORDER BY a.user_id IS NULL, iv.sort_order, a.id`, [meetingId]);

  // ---------- list pages ----------
  app.get('/', signedIn, async (req, res) => {
    const upcoming = await listMeetings(req.user, 'm.archived_at IS NULL AND m.starts_at >= UTC_TIMESTAMP() - INTERVAL 12 HOUR', 'ASC');
    const past = await listMeetings(req.user, 'm.archived_at IS NULL AND m.starts_at < UTC_TIMESTAMP() - INTERVAL 12 HOUR', 'DESC', 30);
    render(req, res, 'Mesyuarat', mv.homePage(req.user, upcoming, past), '/');
  });
  app.get('/arkib', signedIn, async (req, res) =>
    render(req, res, 'Arkib', mv.archivePage(await listMeetings(req.user, 'm.archived_at IS NOT NULL', 'DESC', 200)), '/arkib'));
  app.get('/minit', signedIn, async (req, res) => {
    const rows = await listMeetings(req.user, '1 = 1', 'DESC', 200);
    render(req, res, 'Minit', mv.minitIndex(req.user, rows.map((r) => ({ ...r, status: r.min_status, source: r.min_source }))), '/minit');
  });

  // ---------- create / edit / archive ----------
  function readForm(body) {
    const f = {
      ref: clean(body.ref, 40), title: clean(body.title, 200), venue: clean(body.venue, 160),
      mode: MODES.includes(body.mode) ? body.mode : 'fizikal', meet_url: meetUrl(body.meet_url),
      agenda: String(body.agenda || '').replace(/\r/g, '').slice(0, 5000),
      quorum: body.quorum ? Math.min(500, Math.max(1, parseInt(body.quorum, 10) || 0)) || null : null,
      starts_local: body.starts_at, ends_local: body.ends_at,
      starts_at: fromLocal(body.starts_at), ends_at: body.ends_at ? fromLocal(body.ends_at) : null,
    };
    let err = null;
    if (!f.ref || !f.title) err = 'Rujukan dan tajuk diperlukan.';
    else if (!f.starts_at) err = 'Tarikh dan masa mula tidak sah.';
    else if (body.ends_at && (!f.ends_at || f.ends_at <= f.starts_at)) err = 'Masa tamat mesti selepas masa mula.';
    else if (f.meet_url === null) err = 'Pautan Google Meet mesti bermula dengan https://meet.google.com/';
    return { f, err };
  }

  app.get('/m/baru', signedIn, allow('meeting.create'), (req, res) => render(req, res, 'Mesyuarat baru', mv.meetingForm(null), '/'));
  app.post('/m/baru', signedIn, allow('meeting.create'), async (req, res) => {
    const { f, err } = readForm(req.body);
    if (err) return render(req, res, 'Mesyuarat baru', mv.meetingForm(f, err), '/', 400);
    const r = await q(`INSERT INTO meetings (ref, title, starts_at, ends_at, venue, mode, meet_url, agenda, quorum, qr_secret, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [f.ref, f.title, f.starts_at, f.ends_at, f.venue, f.mode, f.meet_url, f.agenda, f.quorum, qr.newSecret(), req.user.id]);
    audit(req.user.id, 'meeting.create', f.ref, { id: r.insertId });
    res.redirect(`/m/${r.insertId}?m=created`);
  });

  app.get('/m/:id/sunting', signedIn, allow('meeting.edit'), meeting, (req, res) =>
    render(req, res, 'Sunting', mv.meetingForm(req.meeting), '/'));
  app.post('/m/:id/sunting', signedIn, allow('meeting.edit'), meeting, async (req, res) => {
    const { f, err } = readForm(req.body);
    if (err) return render(req, res, 'Sunting', mv.meetingForm({ ...f, id: req.meeting.id }, err), '/', 400);
    await q('UPDATE meetings SET ref=?, title=?, starts_at=?, ends_at=?, venue=?, mode=?, meet_url=?, agenda=?, quorum=? WHERE id=?',
      [f.ref, f.title, f.starts_at, f.ends_at, f.venue, f.mode, f.meet_url, f.agenda, f.quorum, req.meeting.id]);
    audit(req.user.id, 'meeting.edit', f.ref, { id: req.meeting.id });
    back(res, req.meeting);
  });
  app.post('/m/:id/arkib', signedIn, allow('meeting.archive'), meeting, async (req, res) => {
    await q('UPDATE meetings SET archived_at = UTC_TIMESTAMP() WHERE id = ?', [req.meeting.id]);
    audit(req.user.id, 'meeting.archive', req.meeting.ref);
    res.redirect('/arkib?m=archived');
  });
  app.post('/m/:id/nyaharkib', signedIn, allow('meeting.archive'), meeting, async (req, res) => {
    await q('UPDATE meetings SET archived_at = NULL WHERE id = ?', [req.meeting.id]);
    audit(req.user.id, 'meeting.unarchive', req.meeting.ref);
    back(res, req.meeting);
  });

  // ---------- meeting page ----------
  app.get('/m/:id', signedIn, meeting, async (req, res) => {
    const m = req.meeting;
    const docs = await q('SELECT * FROM meeting_documents WHERE meeting_id = ? ORDER BY sort_order, id', [m.id]);
    const [min] = await q('SELECT * FROM minutes WHERE meeting_id = ?', [m.id]);
    if (min) min.has_text = min.source === 'muat_naik' || minutes.parseItems(min.items).some((x) => x.points.length);
    const actions = await q('SELECT status FROM actions WHERE meeting_id = ?', [m.id]);
    const [[att]] = [await q('SELECT COUNT(*) n FROM attendance WHERE meeting_id = ?', [m.id])];
    const [[inv]] = [await q('SELECT COUNT(*) n FROM meeting_invitees WHERE meeting_id = ?', [m.id])];
    render(req, res, m.ref, mv.meetingPage(req.user, m, { docs, min, actions, attendCount: Number(att.n), invited: Number(inv.n) }), '/');
  });

  // ---------- documents ----------
  app.post('/m/:id/dokumen', signedIn, allow('documents.manage'), meeting, async (req, res) => {
    const url = driveUrl(req.body.url);
    const title = clean(req.body.title, 160);
    if (!url || !title) return back(res, req.meeting, '', 'baddoc');
    const [[mx]] = [await q('SELECT COALESCE(MAX(sort_order), 0) n FROM meeting_documents WHERE meeting_id = ?', [req.meeting.id])];
    await q('INSERT INTO meeting_documents (meeting_id, title, note, url, sort_order) VALUES (?,?,?,?,?)',
      [req.meeting.id, title, clean(req.body.note, 120), url, Number(mx.n) + 1]);
    audit(req.user.id, 'document.add', req.meeting.ref, { title });
    back(res, req.meeting, '', 'docadded');
  });
  app.post('/m/:id/dokumen/:doc/padam', signedIn, allow('documents.manage'), meeting, async (req, res) => {
    await q('DELETE FROM meeting_documents WHERE id = ? AND meeting_id = ?', [Number(req.params.doc) || 0, req.meeting.id]);
    audit(req.user.id, 'document.delete', req.meeting.ref, { id: req.params.doc });
    back(res, req.meeting, '', 'deleted');
  });

  // ---------- invitations ----------
  app.post('/m/:id/jemput', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    const category = req.body.category === 'turut_hadir' ? 'turut_hadir' : 'ahli';
    const lines = String(req.body.senarai || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 200);
    let bad = 0; let added = 0;
    let [[mx]] = [await q('SELECT COALESCE(MAX(sort_order), 0) n FROM meeting_invitees WHERE meeting_id = ?', [req.meeting.id])];
    let order = Number(mx.n);
    for (const line of lines) {
      const [rawEmail, ...rest] = line.split(/[,;\t]/);
      const email = String(rawEmail).trim().toLowerCase();
      if (!EMAIL.test(email) || email.length > 190) { bad++; continue; }
      const jawatan = clean(rest.join(','), 80);
      let [u] = await q('SELECT id, jawatan FROM users WHERE email = ?', [email]);
      if (!u) u = { id: (await q('INSERT INTO users (email) VALUES (?)', [email])).insertId, jawatan: '' };
      await q(`INSERT INTO meeting_invitees (meeting_id, user_id, category, jawatan, sort_order) VALUES (?,?,?,?,?)
        ON DUPLICATE KEY UPDATE category = VALUES(category), jawatan = IF(VALUES(jawatan) = '', jawatan, VALUES(jawatan))`,
      [req.meeting.id, u.id, category, jawatan || u.jawatan || '', ++order]);
      added++;
    }
    audit(req.user.id, 'invite', req.meeting.ref, { added, bad });
    back(res, req.meeting, '/kehadiran', bad ? 'invitebad' : 'invited');
  });
  app.post('/m/:id/jemputan/:user', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    const category = req.body.category === 'turut_hadir' ? 'turut_hadir' : 'ahli';
    const jawatan = clean(req.body.jawatan, 80);
    await q('UPDATE meeting_invitees SET category = ?, jawatan = ? WHERE meeting_id = ? AND user_id = ?', [category, jawatan, req.meeting.id, Number(req.params.user) || 0]);
    await q('UPDATE attendance SET category = ?, jawatan = ? WHERE meeting_id = ? AND user_id = ?', [category, jawatan, req.meeting.id, Number(req.params.user) || 0]);
    back(res, req.meeting, '/kehadiran');
  });
  app.post('/m/:id/jemputan/:user/padam', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    await q('DELETE FROM meeting_invitees WHERE meeting_id = ? AND user_id = ?', [req.meeting.id, Number(req.params.user) || 0]);
    await q('DELETE FROM attendance WHERE meeting_id = ? AND user_id = ?', [req.meeting.id, Number(req.params.user) || 0]);
    back(res, req.meeting, '/kehadiran', 'deleted');
  });

  // ---------- attendance ----------
  const invitees = (meetingId) => q(`SELECT iv.*, u.name, u.email, a.id att_id, a.checked_in_at, a.method FROM meeting_invitees iv
    JOIN users u ON u.id = iv.user_id LEFT JOIN attendance a ON a.meeting_id = iv.meeting_id AND a.user_id = iv.user_id
    WHERE iv.meeting_id = ? ORDER BY iv.category, iv.sort_order`, [meetingId]);

  app.get('/m/:id/kehadiran', signedIn, meeting, async (req, res) => {
    const m = req.meeting;
    const guests = await q('SELECT * FROM attendance WHERE meeting_id = ? AND user_id IS NULL ORDER BY id', [m.id]);
    const { quorum, present } = await quorumOf(m);
    render(req, res, 'Kehadiran', mv.attendancePage(req.user, m, { invitees: await invitees(m.id), guests, quorum, present }), '/');
  });

  async function record(user, m, method, by) {
    const [iv] = await q('SELECT * FROM meeting_invitees WHERE meeting_id = ? AND user_id = ?', [m.id, user.id]);
    if (!iv) return [false, 'Anda tiada dalam senarai jemputan mesyuarat ini. Sila maklumkan Urus Setia.'];
    const r = await q(`INSERT IGNORE INTO attendance (meeting_id, user_id, name, jawatan, category, method, recorded_by)
      VALUES (?,?,?,?,?,?,?)`, [m.id, user.id, user.name || user.email, iv.jawatan || user.jawatan || '', iv.category, method, by || user.id]);
    return [true, r.affectedRows ? 'Terima kasih. Kehadiran anda telah direkodkan.' : 'Kehadiran anda sudah direkodkan sebelum ini.'];
  }

  app.post('/m/:id/kehadiran/:user', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    const uid = Number(req.params.user) || 0;
    if (req.body.hadir === '1') {
      const [u] = await q('SELECT * FROM users WHERE id = ?', [uid]);
      if (u) await record(u, req.meeting, 'manual', req.user.id);
    } else {
      await q('DELETE FROM attendance WHERE meeting_id = ? AND user_id = ?', [req.meeting.id, uid]);
    }
    audit(req.user.id, 'attendance.manual', req.meeting.ref, { user: uid, hadir: req.body.hadir === '1' });
    back(res, req.meeting, '/kehadiran');
  });
  app.post('/m/:id/tetamu', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    const name = clean(req.body.name, 120);
    if (name) {
      await q("INSERT INTO attendance (meeting_id, name, jawatan, category, method, recorded_by) VALUES (?,?,?,?,'manual',?)",
        [req.meeting.id, name, clean(req.body.jawatan, 80), req.body.category === 'ahli' ? 'ahli' : 'turut_hadir', req.user.id]);
    }
    back(res, req.meeting, '/kehadiran');
  });
  app.post('/m/:id/tetamu/:att/padam', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    await q('DELETE FROM attendance WHERE id = ? AND meeting_id = ? AND user_id IS NULL', [Number(req.params.att) || 0, req.meeting.id]);
    back(res, req.meeting, '/kehadiran', 'deleted');
  });

  // ---------- QR ----------
  const scanUrl = (m) => `${baseUrl}/hadir/${m.id}/${qr.tokenFor(m.qr_secret)}`;
  app.get('/m/:id/qr', signedIn, allow('attendance.manage'), meeting, (req, res) => render(req, res, 'QR Kehadiran', mv.qrScreen(req.meeting), '/'));
  app.get('/m/:id/qr.svg', signedIn, allow('attendance.manage'), meeting, async (req, res) => {
    const out = await QRCode.toString(scanUrl(req.meeting), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1d1414', light: '#ffffff' } });
    res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' }).send(out);
  });

  // The window when a scan is accepted: 2 hours before start to 2 hours after the end (or 8 hours after start).
  const openNow = (m, now = Date.now()) => {
    const s = new Date(m.starts_at).getTime();
    const e = m.ends_at ? new Date(m.ends_at).getTime() : s + 6 * 3600e3;
    return now >= s - 2 * 3600e3 && now <= e + 2 * 3600e3;
  };
  const setPass = (res, value, maxAge) => res.append('Set-Cookie',
    `${PASS_COOKIE}=${value}; Path=/hadir; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
  const result = (req, res, m, ok, msg, code = 200) => render(req, res, 'Kehadiran', mv.checkinResult(m, ok, msg), '/', code);

  app.get('/hadir/:id/teruskan', signedIn, async (req, res) => {
    const m = await getMeeting(req.params.id);
    const pass = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${PASS_COOKIE}=`))?.slice(PASS_COOKIE.length + 1);
    setPass(res, '', 0);
    if (!m || !qr.checkPass(m.qr_secret, m.id, decodeURIComponent(pass || ''))) return result(req, res, null, false, 'Sesi imbasan telah tamat (15 minit). Sila imbas kod QR sekali lagi.', 400);
    const [ok, msg] = await record(req.user, m, 'qr');
    result(req, res, m, ok, msg);
  });

  app.get('/hadir/:id/:token', async (req, res) => {
    const m = await getMeeting(req.params.id);
    if (!m || m.archived_at || !qr.checkToken(m.qr_secret, req.params.token)) {
      return req.user ? result(req, res, null, false, 'Kod QR ini sudah tamat atau tidak sah. Sila imbas kod pada skrin sekali lagi.', 400)
        : res.status(400).send(v.page({ title: 'Kehadiran', body: mv.checkinResult(null, false, 'Kod QR ini sudah tamat atau tidak sah. Sila imbas kod pada skrin sekali lagi.') }));
    }
    if (!openNow(m)) return res.status(400).send(v.page({ title: 'Kehadiran', user: req.user, body: mv.checkinResult(null, false, 'Kehadiran hanya boleh direkodkan pada waktu mesyuarat.') }));
    if (!req.user) {
      setPass(res, qr.issuePass(m.qr_secret, m.id), 900);
      return res.redirect(`/log-masuk?next=${encodeURIComponent(`/hadir/${m.id}/teruskan`)}`);
    }
    const [ok, msg] = await record(req.user, m, 'qr');
    result(req, res, m, ok, msg);
  });
  // ---------- minutes ----------
  const person = async (id) => (id ? (await q('SELECT name, email, jawatan FROM users WHERE id = ?', [id]))[0] : null);
  const named = (u) => (u ? { name: u.name || u.email, jawatan: u.jawatan } : null);
  const history = (mid) => q(`SELECT h.action, h.created_at, u.name FROM minutes_history h LEFT JOIN users u ON u.id = h.user_id
    WHERE h.meeting_id = ? ORDER BY h.id DESC LIMIT 50`, [mid]);
  // Ahli Mesyuarat see minutes only once approved.
  const canReadMinutes = (user, min) => can(user, 'meeting.view_all') || min?.status === 'disahkan';

  async function minutesData(m) {
    const [min] = await q('SELECT * FROM minutes WHERE meeting_id = ?', [m.id]);
    const items = min ? minutes.parseItems(min.items) : minutes.itemsFromAgenda(m.agenda);
    return { min, items, preparedBy: named(await person(min?.prepared_by)), approvedBy: named(await person(min?.approved_by)) };
  }

  app.get('/m/:id/minit', signedIn, meeting, async (req, res) => {
    const d = await minutesData(req.meeting);
    if (!canReadMinutes(req.user, d.min)) return render(req, res, 'Minit', v.errorPage('Minit belum disahkan', 'Minit mesyuarat ini akan dipaparkan selepas disahkan oleh Presiden.'), '/minit');
    const [file] = await q('SELECT id, filename, mime, size, source_url, created_at FROM minutes_files WHERE meeting_id = ?', [req.meeting.id]);
    render(req, res, 'Minit', mv.minutesPage(req.user, req.meeting, { ...d, file, history: await history(req.meeting.id) }), '/minit');
  });

  app.post('/m/:id/minit', signedIn, allow('minutes.draft'), meeting, async (req, res) => {
    const m = req.meeting;
    const [min] = await q('SELECT status FROM minutes WHERE meeting_id = ?', [m.id]);
    if (min && (min.status !== 'draf' || min.source === 'muat_naik')) return back(res, m, '/minit', 'locked');
    const n = Math.min(40, parseInt(req.body.count, 10) || 0);
    const items = [];
    for (let i = 0; i < n; i++) {
      items.push({
        title: clean(req.body[`title_${i}`], 300),
        points: String(req.body[`points_${i}`] || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 60).map((s) => s.slice(0, 4000)),
        tindakan: clean(req.body[`tindakan_${i}`], 120),
      });
    }
    const json = JSON.stringify(items);
    await q(`INSERT INTO minutes (meeting_id, status, items, prepared_by) VALUES (?, 'draf', ?, ?)
      ON DUPLICATE KEY UPDATE items = VALUES(items), prepared_by = COALESCE(prepared_by, VALUES(prepared_by))`, [m.id, json, req.user.id]);
    await q('INSERT INTO minutes_history (meeting_id, user_id, action, items) VALUES (?,?,?,?)', [m.id, req.user.id, 'simpan', json]);
    back(res, m, '/minit');
  });

  const transition = (perm, from, to, action, extra = '') => async (req, res) => {
    const m = req.meeting;
    const r = await q(`UPDATE minutes SET status = ?${extra} WHERE meeting_id = ? AND status = ?`,
      [to, ...(extra ? [req.user.id] : []), m.id, from]);
    if (!r.affectedRows) return back(res, m, '/minit', 'locked');
    await q('INSERT INTO minutes_history (meeting_id, user_id, action) VALUES (?,?,?)', [m.id, req.user.id, action]);
    audit(req.user.id, `minutes.${action}`, m.ref);
    back(res, m, '/minit', action);
  };
  app.post('/m/:id/minit/hantar', signedIn, allow('minutes.review'), meeting, transition('minutes.review', 'draf', 'semakan', 'hantar', ', submitted_at = UTC_TIMESTAMP(), prepared_by = COALESCE(prepared_by, ?)'));
  app.post('/m/:id/minit/sahkan', signedIn, allow('minutes.approve'), meeting, transition('minutes.approve', 'semakan', 'disahkan', 'sahkan', ', approved_at = UTC_TIMESTAMP(), approved_by = ?'));
  app.post('/m/:id/minit/kembali', signedIn, (req, res, next) => (can(req.user, 'minutes.review') || can(req.user, 'minutes.approve') ? next() : allow('minutes.approve')(req, res, next)),
    meeting, transition('minutes.review', 'semakan', 'draf', 'kembali'));

  async function exportData(req, res) {
    const d = await minutesData(req.meeting);
    if (!d.min || !canReadMinutes(req.user, d.min)) { notFound(req, res); return null; }
    if (d.min.source === 'muat_naik') { res.redirect(`/m/${req.meeting.id}/minit/fail`); return null; }
    return { ...d, attendance: await attendanceList(req.meeting.id) };
  }
  app.get('/m/:id/minit.docx', signedIn, meeting, async (req, res) => {
    const d = await exportData(req, res);
    if (!d) return;
    const buf = await minutes.toDocx({ meeting: req.meeting, attendance: d.attendance, items: d.items, preparedBy: d.preparedBy, approvedBy: d.approvedBy, status: d.min.status });
    const name = `Minit ${req.meeting.ref}`.replace(/[^\w .-]+/g, '-');
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Content-Disposition': `attachment; filename="${name}.docx"` }).send(buf);
  });
  app.get('/m/:id/minit/cetak', signedIn, meeting, async (req, res) => {
    const d = await exportData(req, res);
    if (!d) return;
    res.send(mv.minutesPrint(req.meeting, { ...d, status: d.min.status, approvedAt: d.min.approved_at }));
  });

  // ---------- existing minutes uploaded as PDF / Word ----------
  const uploadOne = multer({ storage: multer.memoryStorage(), limits: { fileSize: mf.MAX_BYTES, files: 1, fields: 10 } }).single('fail');
  const receive = (req, res) => new Promise((resolve) => uploadOne(req, res, (err) => resolve(err)));
  const fileName = (s) => clean(String(s || '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-'), 200) || 'minit';
  const pending = async (req) => {
    const [f] = await q('SELECT id, filename, mime, size, source_url, parsed, target_meeting_id, uploaded_by, created_at FROM minutes_files WHERE id = ? AND meeting_id IS NULL', [Number(req.params.fid) || 0]);
    return f && (f.uploaded_by === req.user.id || can(req.user, 'roles.manage')) ? f : null;
  };
  const uploadForm = (req, res, err, status = 200) => render(req, res, 'Muat naik minit', mv.uploadStart(err), '/minit', status);

  // Saves the upload (a chosen file or a Google Drive link) as pending,
  // reads it, and opens the review page.
  async function takeUpload(req, res, target) {
    const err = await receive(req, res);
    const fail = (msg) => (target ? back(res, target, '/minit', msg) : uploadForm(req, res, mv.UPLOAD_ERR[msg], 400));
    if (err) return fail(err.code === 'LIMIT_FILE_SIZE' ? 'filebesar' : 'filebad');
    let got;
    if (req.file?.size) got = { buffer: req.file.buffer, name: req.file.originalname, url: null };
    else if (String(req.body?.pautan || '').trim()) {
      try { got = await mf.fetchDrive(req.body.pautan); } catch (e) { return fail(mv.UPLOAD_ERR[e.message] ? e.message : 'drivefail'); }
    } else return fail('filebad');
    const kind = mf.kindOf(got.buffer);
    if (!kind) return fail('filebad');
    const parsed = await mf.read(got.buffer, kind);
    await q('DELETE FROM minutes_files WHERE meeting_id IS NULL AND created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY');
    let r;
    try {
      r = await q('INSERT INTO minutes_files (meeting_id, target_meeting_id, filename, mime, size, source_url, data, parsed, uploaded_by) VALUES (NULL,?,?,?,?,?,?,?,?)',
        [target ? target.id : null, fileName(got.name), mf.mimeOf(kind), got.buffer.length, got.url, got.buffer, JSON.stringify(parsed), req.user.id]);
    } catch (e) {
      if (e.code === 'ER_NET_PACKET_TOO_LARGE') return fail('filebesar');
      throw e;
    }
    res.redirect(`/minit/fail/${r.insertId}`);
  }

  const mayUpload = allow('minutes.draft');
  app.get('/minit/muat-naik', signedIn, mayUpload, allow('meeting.create'), (req, res) => uploadForm(req, res));
  app.post('/minit/muat-naik', signedIn, mayUpload, allow('meeting.create'), (req, res) => takeUpload(req, res, null));
  app.post('/m/:id/minit/fail', signedIn, mayUpload, meeting, async (req, res) => {
    const [min] = await q('SELECT status, source FROM minutes WHERE meeting_id = ?', [req.meeting.id]);
    if (min && min.source !== 'muat_naik' && min.status !== 'draf') return back(res, req.meeting, '/minit', 'locked');
    return takeUpload(req, res, req.meeting);
  });

  const reviewData = async (f) => {
    const target = f.target_meeting_id ? await getMeeting(f.target_meeting_id) : null;
    let parsed = {};
    try { parsed = JSON.parse(f.parsed || '{}'); } catch { /* keep empty */ }
    return { target, details: parsed.details || {}, actions: parsed.actions || [] };
  };
  app.get('/minit/fail/:fid', signedIn, mayUpload, async (req, res) => {
    const f = await pending(req);
    if (!f) return uploadForm(req, res, 'Muat naik ini telah tamat atau sudah disimpan. Sila muat naik semula.', 404);
    render(req, res, 'Semak minit', mv.uploadReview(f, await reviewData(f)), '/minit');
  });
  app.post('/minit/fail/:fid/batal', signedIn, mayUpload, async (req, res) => {
    const f = await pending(req);
    if (f) await q('DELETE FROM minutes_files WHERE id = ? AND meeting_id IS NULL', [f.id]);
    res.redirect(f?.target_meeting_id ? `/m/${f.target_meeting_id}/minit` : '/minit');
  });
  app.post('/minit/fail/:fid', signedIn, mayUpload, async (req, res) => {
    const f = await pending(req);
    if (!f) return uploadForm(req, res, 'Muat naik ini telah tamat atau sudah disimpan. Sila muat naik semula.', 404);
    const data = await reviewData(f);
    let m = data.target;
    const n = Math.min(80, parseInt(req.body.count, 10) || 0);
    const acts = [];
    for (let i = 0; i < n; i++) {
      if (req.body[`ambil_${i}`] !== '1') continue;
      const task = clean(req.body[`task_${i}`], 500);
      if (!task) continue;
      acts.push([clean(req.body[`ref_${i}`], 20), task, clean(req.body[`owner_${i}`], 120),
        /^\d{4}-\d{2}-\d{2}$/.test(req.body[`due_${i}`] || '') ? req.body[`due_${i}`] : null, req.body[`selesai_${i}`] === '1' ? 'selesai' : 'belum']);
    }
    const approved = /^\d{4}-\d{2}-\d{2}$/.test(req.body.approved_on || '') ? fromLocal(`${req.body.approved_on}T12:00`) : null;
    if (!m) {
      if (!can(req.user, 'meeting.create')) return allow('meeting.create')(req, res);
      const { f: form, err } = readForm(req.body);
      if (err) return render(req, res, 'Semak minit', mv.uploadReview(f, { ...data, form, err, body: req.body }), '/minit', 400);
      const r = await q(`INSERT INTO meetings (ref, title, starts_at, ends_at, venue, mode, meet_url, agenda, quorum, qr_secret, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [form.ref, form.title, form.starts_at, form.ends_at, form.venue, form.mode, form.meet_url, form.agenda, form.quorum, qr.newSecret(), req.user.id]);
      m = await getMeeting(r.insertId);
      audit(req.user.id, 'meeting.create', m.ref, { id: m.id, from: 'muat_naik' });
    } else {
      const [min] = await q('SELECT status, source FROM minutes WHERE meeting_id = ?', [m.id]);
      if (min && min.source !== 'muat_naik' && min.status !== 'draf') return back(res, m, '/minit', 'locked');
    }
    await q('DELETE FROM minutes_files WHERE meeting_id = ?', [m.id]);
    await q('UPDATE minutes_files SET meeting_id = ?, target_meeting_id = NULL, parsed = NULL WHERE id = ?', [m.id, f.id]);
    await q(`INSERT INTO minutes (meeting_id, status, items, source, prepared_by, approved_at) VALUES (?, 'disahkan', '[]', 'muat_naik', ?, COALESCE(?, UTC_TIMESTAMP()))
      ON DUPLICATE KEY UPDATE status = 'disahkan', items = '[]', source = 'muat_naik', approved_by = NULL, approved_at = COALESCE(?, UTC_TIMESTAMP())`, [m.id, req.user.id, approved, approved]);
    await q('INSERT INTO minutes_history (meeting_id, user_id, action) VALUES (?,?,?)', [m.id, req.user.id, 'muat_naik']);
    for (const a of acts) await q('INSERT INTO actions (meeting_id, minit_ref, task, owner, due_date, status, updated_by) VALUES (?,?,?,?,?,?,?)', [m.id, ...a, req.user.id]);
    audit(req.user.id, 'minutes.upload', m.ref, { file: f.filename, actions: acts.length });
    back(res, m, '/minit', 'dimuatnaik');
  });

  app.get('/m/:id/minit/fail', signedIn, meeting, async (req, res) => {
    const [min] = await q('SELECT status FROM minutes WHERE meeting_id = ?', [req.meeting.id]);
    const [f] = await q('SELECT filename, mime, size, data FROM minutes_files WHERE meeting_id = ?', [req.meeting.id]);
    if (!f || !canReadMinutes(req.user, min)) return notFound(req, res);
    const inline = f.mime === 'application/pdf' && req.query.muat !== '1';
    res.set({
      'Content-Type': f.mime, 'Content-Length': String(f.data.length), 'Cache-Control': 'private, no-store',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.filename.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
    }).send(f.data);
  });
  app.post('/m/:id/minit/fail/padam', signedIn, mayUpload, meeting, async (req, res) => {
    const m = req.meeting;
    await q('DELETE FROM minutes_files WHERE meeting_id = ?', [m.id]);
    await q("DELETE FROM minutes WHERE meeting_id = ? AND source = 'muat_naik'", [m.id]);
    await q('INSERT INTO minutes_history (meeting_id, user_id, action) VALUES (?,?,?)', [m.id, req.user.id, 'buang_fail']);
    audit(req.user.id, 'minutes.file_delete', m.ref);
    back(res, m, '/minit', 'deleted');
  });

  // ---------- actions ----------
  const ACT = ['belum', 'dalam_tindakan', 'selesai'];
  app.get('/m/:id/tindakan', signedIn, meeting, async (req, res) => {
    const actions = await q(`SELECT a.*, u.name owner_name FROM actions a LEFT JOIN users u ON u.id = a.owner_user_id
      WHERE a.meeting_id = ? ORDER BY a.minit_ref = '', a.minit_ref, a.id`, [req.meeting.id]);
    render(req, res, 'Tindakan', mv.meetingActionsPage(req.user, req.meeting, { actions, invitees: await invitees(req.meeting.id) }), '/tindakan');
  });
  app.post('/m/:id/tindakan', signedIn, allow('actions.manage'), meeting, async (req, res) => {
    const task = clean(req.body.task, 500);
    if (!task) return back(res, req.meeting, '/tindakan', 'badaction');
    const due = /^\d{4}-\d{2}-\d{2}$/.test(req.body.due_date || '') ? req.body.due_date : null;
    const owner = Number(req.body.owner_user_id) || null;
    if (owner && !(await isInvited(req.meeting.id, owner))) return back(res, req.meeting, '/tindakan', 'badaction');
    await q('INSERT INTO actions (meeting_id, minit_ref, task, owner, owner_user_id, due_date, updated_by) VALUES (?,?,?,?,?,?,?)',
      [req.meeting.id, clean(req.body.minit_ref, 20), task, clean(req.body.owner, 120), owner, due, req.user.id]);
    audit(req.user.id, 'action.add', req.meeting.ref, { task: task.slice(0, 60) });
    back(res, req.meeting, '/tindakan', 'added');
  });
  app.post('/tindakan/:id', signedIn, async (req, res) => {
    const [a] = await q('SELECT * FROM actions WHERE id = ?', [Number(req.params.id) || 0]);
    if (!a || !(can(req.user, 'actions.manage') || a.owner_user_id === req.user.id)) return render(req, res, 'Tiada akses', v.errorPage('Tiada akses', 'Anda tidak boleh mengemaskini tindakan ini.'), '', 403);
    const status = ACT.includes(req.body.status) ? req.body.status : a.status;
    await q('UPDATE actions SET status = ?, progress = ?, updated_by = ? WHERE id = ?', [status, clean(req.body.progress, 500), req.user.id, a.id]);
    audit(req.user.id, 'action.update', String(a.id), { status });
    const ref = req.get('referer') || '';
    res.redirect(ref.startsWith(`${baseUrl}/`) ? `${ref.slice(baseUrl.length).split('?')[0]}?m=saved` : '/tindakan?m=saved');
  });
  app.post('/tindakan/:id/padam', signedIn, allow('actions.manage'), async (req, res) => {
    const [a] = await q('SELECT meeting_id FROM actions WHERE id = ?', [Number(req.params.id) || 0]);
    if (a) await q('DELETE FROM actions WHERE id = ?', [Number(req.params.id)]);
    res.redirect(a ? `/m/${a.meeting_id}/tindakan?m=deleted` : '/tindakan');
  });
  app.get('/tindakan', signedIn, async (req, res) => {
    const all = can(req.user, 'actions.view_all');
    const s = ['aktif', 'lewat', 'selesai', 'semua'].includes(req.query.s) ? req.query.s : 'aktif';
    const where = { aktif: "a.status <> 'selesai'", lewat: "a.status <> 'selesai' AND a.due_date < ?", selesai: "a.status = 'selesai'", semua: '1 = 1' }[s];
    const params = s === 'lewat' ? [todayYmd()] : [];
    const list = await q(`SELECT a.*, m.ref meeting_ref, u.name owner_name FROM actions a JOIN meetings m ON m.id = a.meeting_id
      LEFT JOIN users u ON u.id = a.owner_user_id WHERE ${where} ${all ? '' : 'AND a.owner_user_id = ?'}
      ORDER BY a.status = 'selesai', a.due_date IS NULL, a.due_date, a.id DESC LIMIT 300`, all ? params : [...params, req.user.id]);
    render(req, res, 'Tindakan', mv.actionsPage(req.user, list, s, all), '/tindakan');
  });
}

module.exports = { register, driveUrl, meetUrl, PASS_COOKIE, ymd };
