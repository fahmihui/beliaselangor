// Minit mesyuarat in the layout of the official MBS template (Minit Mesyuarat
// AMT MBS, e.g. Bil.02/2024-2027): title, Tarikh/Tempat/Masa, KEHADIRAN
// (BIL | NAMA | JAWATAN), Turut Hadir, Agenda, the NO. | PERKARA | TINDAKAN
// table with points numbered 1.1, 1.2 ..., and Disediakan / Disahkan Oleh.
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle,
} = require('docx');
const { fmtDate, fmtClock, myt } = require('./time');

// Agenda text: one item per line; lines starting with "-" are sub-points of
// the item above (shown as bullets, e.g. programmes under "Program akan datang").
function parseAgenda(text) {
  const items = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const sub = line.match(/^[-•*]\s*(.+)$/);
    if (sub && items.length) items[items.length - 1].subs.push(sub[1].trim());
    else items.push({ title: line.replace(/^\d+[.)]\s*/, ''), subs: [] });
  }
  return items.slice(0, 40);
}

// Minutes items start from the agenda: [{ title, points: [..], tindakan }]
const itemsFromAgenda = (agenda) => parseAgenda(agenda).map((a) => ({ title: a.title, points: [], tindakan: '' }));

function parseItems(json) {
  try {
    const v = JSON.parse(json || '[]');
    return Array.isArray(v) ? v.map((x) => ({
      title: String(x.title || '').slice(0, 300),
      points: Array.isArray(x.points) ? x.points.map((p) => String(p).slice(0, 4000)).filter(Boolean).slice(0, 60) : [],
      tindakan: String(x.tindakan || '').slice(0, 120),
    })) : [];
  } catch { return []; }
}

const dayName = (d) => ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'][myt(d).getUTCDay()];
const masa = (m) => `${fmtClock(m.starts_at)}${m.ends_at ? ` - ${fmtClock(m.ends_at)}` : ''}`;

// ---------- Word (.docx) ----------
const FONT = 'Arial';
const t = (text, o = {}) => new TextRun({ text: String(text ?? ''), font: FONT, size: o.size || 22, bold: o.bold, italics: o.italics });
const p = (runs, o = {}) => new Paragraph({ children: Array.isArray(runs) ? runs : [runs], alignment: o.align, spacing: { after: o.after ?? 80, before: o.before ?? 0 } });
const cell = (children, w, o = {}) => new TableCell({
  children: Array.isArray(children) ? children : [children],
  width: { size: w, type: WidthType.PERCENTAGE },
  shading: o.head ? { fill: 'F2F2F2' } : undefined,
});
const grid = (rows) => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows });
const NO_BORDERS = { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE }, insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE } };

function attendanceTable(rows, start = 1, head = true) {
  const out = [];
  if (head) out.push(new TableRow({ tableHeader: true, children: [cell(p(t('BIL.', { bold: true })), 8, { head: true }), cell(p(t('NAMA', { bold: true })), 55, { head: true }), cell(p(t('JAWATAN', { bold: true })), 37, { head: true })] }));
  rows.forEach((r, i) => out.push(new TableRow({ children: [cell(p(t(start + i)), 8), cell(p(t(String(r.name).toUpperCase())), 55), cell(p(t(String(r.jawatan || '').toUpperCase())), 37)] })));
  return grid(out);
}

async function toDocx({ meeting, attendance, items, preparedBy, approvedBy, status }) {
  const ahli = attendance.filter((a) => a.category === 'ahli');
  const turut = attendance.filter((a) => a.category === 'turut_hadir');
  const agenda = parseAgenda(meeting.agenda);
  const body = [];
  if (status !== 'disahkan') body.push(p(t('DRAF: belum disahkan', { bold: true, italics: true, size: 18 }), { align: AlignmentType.RIGHT }));
  body.push(p(t(`MINIT ${meeting.title}`.toUpperCase(), { bold: true, size: 26 }), { align: AlignmentType.CENTER, after: 240 }));
  body.push(p([t('Tarikh\t: ', { bold: true }), t(`${fmtDate(meeting.starts_at)}, ${dayName(meeting.starts_at)}`)]));
  body.push(p([t('Tempat\t: ', { bold: true }), t(meeting.venue || '-')]));
  body.push(p([t('Masa\t: ', { bold: true }), t(masa(meeting))], { after: 240 }));
  body.push(p(t('KEHADIRAN', { bold: true }), { after: 120 }));
  body.push(ahli.length ? attendanceTable(ahli) : p(t('(Tiada rekod kehadiran)', { italics: true })));
  if (turut.length) {
    body.push(p(t('Turut Hadir', { bold: true }), { before: 240, after: 120 }));
    body.push(attendanceTable(turut, ahli.length + 1, false));
  }
  body.push(p(t('MINIT MESYUARAT', { bold: true }), { before: 360, after: 120 }));
  body.push(p(t('Agenda:', { bold: true })));
  agenda.forEach((a, i) => {
    body.push(p(t(`${i + 1}.  ${a.title}`), { after: 40 }));
    a.subs.forEach((s) => body.push(p(t(`      •  ${s}`), { after: 40 })));
  });
  const rows = [new TableRow({ tableHeader: true, children: [cell(p(t('NO.', { bold: true })), 8, { head: true }), cell(p(t('PERKARA', { bold: true })), 74, { head: true }), cell(p(t('TINDAKAN', { bold: true })), 18, { head: true })] })];
  items.forEach((it, i) => {
    const n = i + 1;
    rows.push(new TableRow({ children: [
      cell(p(t(`${n}.`, { bold: true })), 8),
      cell([p(t(it.title.toUpperCase(), { bold: true }), { after: 120 }),
        ...it.points.map((pt, j) => p([t(`${n}.${j + 1}  `, { bold: true }), t(pt)], { after: 120 }))], 74),
      cell(p(t(it.tindakan, { bold: true })), 18),
    ] }));
  });
  body.push(new Paragraph({ spacing: { after: 200 } }));
  body.push(grid(rows));
  const sign = (label, who) => [p(t(label, { bold: true }), { after: 600 }), p(t('_____________________________')),
    ...(who ? [p(t(String(who.name).toUpperCase(), { bold: true }), { after: 0 }), p(t(who.jawatan || ''), { after: 0 })] : []),
    p(t('Majlis Belia Negeri Selangor'))];
  body.push(new Paragraph({ spacing: { after: 400 } }));
  body.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: NO_BORDERS, rows: [new TableRow({ children: [
    cell(sign('Disediakan Oleh:', preparedBy), 50), cell(sign('Disahkan Oleh:', status === 'disahkan' ? approvedBy : null), 50),
  ] })] }));
  const doc = new Document({ creator: 'eMesyuarat MBS', title: `Minit ${meeting.title}`, sections: [{ children: body }] });
  return Packer.toBuffer(doc);
}

module.exports = { parseAgenda, itemsFromAgenda, parseItems, toDocx, masa, dayName };
