// Election settings and the four public stages.
// Dates are blank until the JK sets them; blank dates show "Akan dimaklumkan".

const DEFAULTS = {
  session_label: 'Sesi 2027-2028',
  agm_label: 'Disember 2027 (tarikh tepat akan dimaklumkan)',
  agm_no: 'ke-43',
  venue: '',
  taklimat_at: '',
  taklimat_mode: 'Dalam talian, 9.00 malam',
  taklimat_link: '',
  submit_open_at: '',      // borang hantar: 10.00 pagi
  submit_close_at: '',     // tutup: 5.00 petang
  announce_at: '',         // 7 hari sebelum hari mengundi
  withdraw_close_at: '',   // 5 hari sebelum, 5.00 petang
  campaign_start_at: '',
  campaign_end_at: '',     // malam sebelum hari mengundi
  vote_at: '',             // hari Mesyuarat Agung
  contact_name: 'Irmadiana Sahalan',
  contact_phone: '+60 19-336 0036',
  mt_ruling_ref: '[No. rujukan keputusan Majlis Tertinggi]',
  approvals_required: '3',
  min_birth_year: '1997',
  review_hours: '24',
  appeal_hours: '24',
  candidates_published: '0',
  candidates_published_by: '',
  candidates_published_at: '',
};

const DATE_KEYS = ['taklimat_at', 'submit_open_at', 'submit_close_at', 'announce_at', 'withdraw_close_at',
  'campaign_start_at', 'campaign_end_at', 'vote_at'];

function getSettings(db) {
  const s = { ...DEFAULTS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) s[r.key] = r.value;
  return s;
}

function setSettings(db, values) {
  const up = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(values)) {
    if (!(k in DEFAULTS)) continue;
    up.run(k, String(v ?? ''));
  }
}

const before = (iso, now) => !iso || now < new Date(iso);
const reached = (iso, now) => !!iso && now >= new Date(iso);

function windowStatus(start, end, now) {
  if (!start) return 'tba';
  if (now < new Date(start)) return 'upcoming';
  if (end && now >= new Date(end)) return 'done';
  return 'active';
}

function stages(s, now = new Date()) {
  return [
    { key: 'taklimat', no: 1, title: 'Taklimat dan Mengambil Borang Pencalonan', href: '/taklimat',
      start: s.taklimat_at, end: s.submit_close_at, status: windowStatus(s.taklimat_at, s.submit_close_at, now) },
    { key: 'hantar', no: 2, title: 'Menghantar Borang Pencalonan', href: '/hantar',
      start: s.submit_open_at, end: s.submit_close_at, status: windowStatus(s.submit_open_at, s.submit_close_at, now) },
    { key: 'calon', no: 3, title: 'Pengumuman Calon Bertanding', href: '/calon',
      start: s.announce_at, end: s.vote_at, status: windowStatus(s.announce_at, s.vote_at, now) },
    { key: 'kempen', no: 4, title: 'Tempoh Berkempen', href: '/kempen',
      start: s.campaign_start_at, end: s.campaign_end_at, status: windowStatus(s.campaign_start_at, s.campaign_end_at, now) },
  ];
}

const submissionOpen = (s, now = new Date()) =>
  reached(s.submit_open_at, now) && !!s.submit_close_at && now < new Date(s.submit_close_at);
const canWithdraw = (s, now = new Date()) => before(s.withdraw_close_at, now);
const campaignOver = (s, now = new Date()) => reached(s.campaign_end_at, now);

module.exports = { DEFAULTS, DATE_KEYS, getSettings, setSettings, stages, submissionOpen, canWithdraw, campaignOver };
