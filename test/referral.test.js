const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const svc = require('../src/programs');
const referral = require('../src/referral');
const { currentToken } = require('../src/checkin');

const PROFILE = { gender: 'L', district: 'gombak', consent: '1' };
let icN = 0;
const ic = () => `0203151${String(++icN).padStart(5, '0')}`;

function signup(db, email, extra = {}) {
  const p = members.parseProfile(db, { ...PROFILE, ic: ic(), ...extra }, { requireConsent: true });
  return auth.createMember(db, { name: email.split('@')[0], email, password: 'password1' }, p);
}
const balance = (db, id) => svc.pointsBalance(db, id);
function introducer(db) {
  const id = signup(db, 'aiman@x.my', { referral_source: 'media-sosial', referral_detail: 'TikTok' });
  db.prepare("UPDATE members SET username = 'aiman.mbs', created_at = datetime('now','-1 day') WHERE id = ?").run(id);
  return id;
}

test('sign-up must answer; non-member sources store the detail and pay nobody', () => {
  const db = openDb(':memory:');
  assert.throws(() => signup(db, 'a@x.my', { referral_source: '' }), /Sila pilih siapa/);
  assert.throws(() => signup(db, 'a@x.my', { referral_source: 'lain' }), /Sila nyatakan/);
  assert.throws(() => signup(db, 'a@x.my', { referral_source: 'radio' }), /tidak sah/);
  const id = signup(db, 'a@x.my', { referral_source: 'sekolah', referral_detail: 'SMK Gombak' });
  const p = members.getProfile(db, id);
  assert.equal(p.referral_source, 'sekolah');
  assert.equal(p.referral_detail, 'SMK Gombak');
  assert.equal(p.referrer_id, null);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM points_ledger WHERE source_type LIKE 'referral%'").get().n, 0);
});

test('introducer by username earns 2 points per new member, once; attendance pays nothing extra', () => {
  const db = openDb(':memory:');
  const a = introducer(db);
  assert.throws(() => signup(db, 'b@x.my', { referral_source: 'ahli', referral_username: 'tiada' }), /Tiada ahli/);
  assert.throws(() => signup(db, 'b@x.my', { referral_source: 'ahli', referral_username: '' }), /nama pengguna ahli/);
  const b = signup(db, 'b@x.my', { referral_source: 'ahli', referral_username: '@Aiman.MBS' });
  assert.equal(members.getProfile(db, b).introducer.username, 'aiman.mbs');
  assert.equal(balance(db, a), referral.RATES.youth);
  assert.equal(balance(db, b), 0);

  const now = Date.now();
  const mk = (slug) => svc.createProgram(db, { slug, title: slug, starts_at: new Date(now - 6e5).toISOString(), ends_at: new Date(now + 36e5).toISOString(), points: 50 });
  const p1 = mk('p1'), p2 = mk('p2');
  for (const pid of [p1, p2]) {
    svc.register(db, pid, b);
    svc.checkIn(db, pid, b, { token: currentToken(svc.getProgram(db, pid), now) }, now);
  }
  assert.equal(balance(db, a), 5);
  assert.equal(balance(db, b), 100);
  assert.deepEqual({ ...referral.myReferrals(db, a) }, { joined: 1, points: 5 });
  assert.equal(referral.stats(db).top[0].attended, 1);
  assert.equal(members.listMembers(db).find((m) => m.id === a).referred_count, 1);
  assert.equal(referral.stats(db).top[0].joined, 1);
});

test('introducer is locked once saved; self, mutual and newer-member referrals refused', () => {
  const db = openDb(':memory:');
  const a = introducer(db);
  const c = signup(db, 'c@x.my', { referral_source: 'keluarga' });
  db.prepare("UPDATE members SET username = 'cikgu' WHERE id = ?").run(c);
  const base = { name: 'x', gender: 'L', district: 'gombak' };
  // A existing member names an introducer later, within the window.
  assert.throws(() => members.updateProfile(db, c, { ...base, username: 'cikgu', referral_source: 'ahli', referral_username: 'cikgu' }), /diri sendiri/);
  members.updateProfile(db, c, { ...base, username: 'cikgu', referral_source: 'ahli', referral_username: 'aiman.mbs' });
  assert.equal(balance(db, a), referral.RATES.youth);
  // Locked: a new answer is ignored.
  members.updateProfile(db, c, { ...base, username: 'cikgu', referral_source: 'laman-web' });
  assert.equal(members.getProfile(db, c).referrer_id, a);
  // Mutual: A can't name C (C named A), and C joined after A anyway.
  assert.throws(() => members.updateProfile(db, a, { ...base, username: 'aiman.mbs', referral_source: 'ahli', referral_username: 'cikgu' }), /menamakan anda/);
  // Members who joined long before the question can still name an introducer who joined earlier.
  const d = signup(db, 'd@x.my', { referral_source: 'universiti' });
  db.prepare("UPDATE members SET referral_source = NULL, created_at = datetime('now','-90 days') WHERE id = ?").run(d);
  assert.throws(() => members.updateProfile(db, d, { ...base, referral_source: 'ahli', referral_username: 'aiman.mbs' }), /lebih awal/);
  members.updateProfile(db, d, { ...base, referral_source: 'media-sosial', referral_detail: 'Instagram' });
  assert.equal(members.getProfile(db, d).referral_detail, 'Instagram');
  // Blank on edit leaves the stored answer alone.
  members.updateProfile(db, d, { ...base, referral_source: '' });
  assert.equal(members.getProfile(db, d).referral_source, 'media-sosial');
});

test('sign-up award is capped per month; deleting the new member keeps the ledger', () => {
  const db = openDb(':memory:');
  const a = introducer(db);
  for (let i = 0; i < referral.RATES.signupMonthlyCap + 2; i++) signup(db, `n${i}@x.my`, { referral_source: 'ahli', referral_username: 'aiman.mbs' });
  assert.equal(balance(db, a), referral.RATES.youth * referral.RATES.signupMonthlyCap);
  const n0 = db.prepare("SELECT id FROM members WHERE email = 'n0@x.my'").get().id;
  members.deleteAccount(db, n0);
  assert.equal(balance(db, a), referral.RATES.youth * referral.RATES.signupMonthlyCap);
  assert.equal(members.exportData(db, a).akaun.diperkenalkan_oleh.sumber, 'Media sosial');
});

test('5 points when the new member is below 30, 2 points from 30 up', () => {
  const db = openDb(':memory:');
  const a = introducer(db);
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  // Born exactly 30 years ago today: 30, not below 30.
  const y30 = now.getUTCFullYear() - 30;
  const ic30 = `${pad(y30 % 100)}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}105551`;
  const thirty = signup(db, 'tiga.puluh@x.my', { ic: ic30, referral_source: 'ahli', referral_username: 'aiman.mbs' });
  assert.equal(require('../src/pii').ageOn(members.getProfile(db, thirty).birth_date), 30);
  assert.equal(balance(db, a), referral.RATES.signup);
  signup(db, 'veteran@x.my', { ic: '880101105552', referral_source: 'ahli', referral_username: 'aiman.mbs' });
  assert.equal(balance(db, a), referral.RATES.signup * 2);
  signup(db, 'muda@x.my', { ic: '050505105553', referral_source: 'ahli', referral_username: 'aiman.mbs' });
  assert.equal(balance(db, a), referral.RATES.signup * 2 + referral.RATES.youth);
  assert.match(svc.pointsHistory(db, a)[0].reason, /bawah 30 tahun/);
});
