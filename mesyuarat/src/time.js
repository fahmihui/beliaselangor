// Malaysia time (UTC+8, no daylight saving) helpers. Dates are stored in UTC.
const OFFSET = 8 * 3600e3;
const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];

// '2026-12-18T20:30' (MYT, from <input type=datetime-local>) -> Date (UTC)
function fromLocal(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - OFFSET);
  return Number.isNaN(d.getTime()) ? null : d;
}
const myt = (d) => new Date(new Date(d).getTime() + OFFSET);
// Date -> '2026-12-18T20:30' for <input type=datetime-local>
const toLocal = (d) => (d ? myt(d).toISOString().slice(0, 16) : '');

// 'Jumaat, 18 Disember 2026'
function fmtDay(d) {
  if (!d) return '';
  const x = myt(d);
  return `${HARI[x.getUTCDay()]}, ${x.getUTCDate()} ${BULAN[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
}
// '18 Disember 2026'
function fmtDate(d) {
  if (!d) return '';
  const x = myt(d);
  return `${x.getUTCDate()} ${BULAN[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
}
// '8.30 malam', '9.30 pagi', '12.00 tengah hari', '3.00 petang'
function fmtClock(d) {
  if (!d) return '';
  const x = myt(d);
  const h = x.getUTCHours(); const mm = String(x.getUTCMinutes()).padStart(2, '0');
  const part = h < 12 ? 'pagi' : h < 14 ? 'tengah hari' : h < 19 ? 'petang' : 'malam';
  return `${h % 12 || 12}.${mm} ${part}`;
}
// DATE column ('2027-02-15' or Date) -> '15 Februari 2027'
function fmtYmd(v) {
  if (!v) return '';
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${+m[3]} ${BULAN[+m[2] - 1]} ${m[1]}` : '';
}
const ymd = (v) => (!v ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const todayYmd = (now = Date.now()) => new Date(now + OFFSET).toISOString().slice(0, 10);

module.exports = { myt, fromLocal, toLocal, fmtDay, fmtDate, fmtClock, fmtYmd, ymd, todayYmd };
