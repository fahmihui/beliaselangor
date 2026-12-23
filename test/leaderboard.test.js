const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const svc = require('../src/programs');
const board = require('../src/leaderboard');
const { createApp } = require('../src/app');

let ic = 700;
function member(db, name, { district = 'petaling', affiliate = '', role = 'member', avatar } = {}) {
  const p = members.parseProfile(db, { ic: `0101011${String(ic++).padStart(5, '0')}`, gender: 'P', district, affiliate, consent: '1' }, { requireConsent: true });
  const id = auth.createMember(db, { name, email: `${name.toLowerCase().replace(/\W/g, '')}@x.my`, password: 'password1', role }, p);
  if (avatar) db.prepare('UPDATE members SET avatar = ? WHERE id = ?').run(avatar, id);
  return id;
}
let src = 0;
const give = (db, id, delta, { type = 'adjustment', at } = {}) => {
  svc.awardPoints(db, id, delta, 'ujian', type, String(++src));
  if (at) db.prepare('UPDATE points_ledger SET created_at = ? WHERE source_type = ? AND source_id = ?').run(at, type, String(src));
};
const since = '2026-01-01 00:00:00';

test('year start: 1 January Malaysia time by default, or POINTS_YEAR_START', () => {
  assert.deepEqual(board.yearStart({ now: new Date('2026-12-31T17:00:00Z'), configured: '' }), { ymd: '2027-01-01', utc: '2026-12-31 16:00:00' });
  assert.deepEqual(board.yearStart({ now: new Date('2026-06-01T00:00:00Z'), configured: '2026-10-20' }), { ymd: '2026-10-20', utc: '2026-10-19 16:00:00' });
  assert.equal(board.yearStart({ now: new Date('2026-06-01T00:00:00Z'), configured: 'bukan-tarikh' }).ymd, '2026-01-01');
});

test('standings: this year only, redemptions ignored, ties share a rank, staff and deleted left out', () => {
  const db = openDb(':memory:');
  const a = member(db, 'Aisyah'), b = member(db, 'Haziq'), c = member(db, 'Mei Ling');
  const admin = member(db, 'Urus Setia', { role: 'admin' }), gone = member(db, 'Pergi');
  give(db, a, 300, { at: '2026-03-01 00:00:00' });
  give(db, a, 500, { at: '2025-12-31 15:00:00' }); // last year
  give(db, a, -200, { type: 'redemption', at: '2026-04-01 00:00:00' });
  give(db, b, 200, { at: '2026-02-01 00:00:00' });
  give(db, c, 200, { at: '2026-02-05 00:00:00' });
  give(db, c, -20, { at: '2026-02-06 00:00:00' }); // a penalty counts
  give(db, c, 120, { at: '2026-02-07 00:00:00' });
  give(db, admin, 900, { at: '2026-02-01 00:00:00' });
  give(db, gone, 900, { at: '2026-02-01 00:00:00' });
  members.deleteAccount(db, gone);
  const s = board.standings(db, { since });
  assert.deepEqual(s.map((r) => [r.name, r.points, r.rank]), [['Mei Ling', 300, 1], ['Aisyah', 300, 1], ['Haziq', 200, 3]], 'Mei Ling reached 300 first (7 Feb), so is listed first');
  assert.equal(svc.pointsBalance(db, a), 600, 'balance still counts last year and the redemption');
});

test('standings filter by district and badan; badan totals', () => {
  const db = openDb(':memory:');
  const a = member(db, 'A', { district: 'klang', affiliate: 'abim' });
  const b = member(db, 'B', { district: 'gombak', affiliate: 'abim' });
  const c = member(db, 'C', { district: 'klang', affiliate: 'gpms' });
  const d = member(db, 'D', { district: 'klang' });
  give(db, a, 100); give(db, b, 50); give(db, c, 120); give(db, d, 10);
  assert.deepEqual(board.standings(db, { since, district: 'klang' }).map((r) => r.name), ['C', 'A', 'D']);
  assert.deepEqual(board.standings(db, { since, affiliate: 'abim' }).map((r) => r.name), ['A', 'B']);
  const bodies = board.affiliateStandings(db, { since });
  assert.deepEqual(bodies.map((x) => [x.short, x.points, x.members]), [['ABIM', 150, 2], ['GPMS', 120, 1]]);
});

test('page: members only, shows top 20, own row below the cut, avatars and badan', async () => {
  const db = openDb(':memory:');
  const ids = [];
  for (let n = 1; n <= 22; n++) ids.push(member(db, `Ahli ${String(n).padStart(2, '0')}`, { affiliate: n % 2 ? 'abim' : 'gpms', avatar: 'melayu-pt' }));
  ids.forEach((id, n) => give(db, id, 1000 - n * 10));
  const server = createApp(db).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/papan-pendahulu`, { redirect: 'manual' });
    assert.equal(r.status, 302, 'signed-out visitors are sent to log in');
    r = await fetch(`${base}/log-masuk`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'ahli22@x.my', password: 'password1' }) });
    const cookie = r.headers.get('set-cookie').split(';')[0];
    r = await fetch(`${base}/papan-pendahulu`, { headers: { cookie } });
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.match(html, /Ahli 01/);
    assert.match(html, /Ahli 20/);
    assert.doesNotMatch(html, /Ahli 21/, 'rank 21 is not shown');
    assert.match(html, /class="me"[\s\S]*Ahli 22[\s\S]*Anda/, 'own row shown below the cut');
    assert.match(html, /Badan Gabungan paling aktif[\s\S]*ABIM[\s\S]*GPMS/);
    assert.match(html, /paling aktif[\s\S]*href="https:\/\/beliaselangor\.com\/berita\/cara-mata-belia-dikira\/"/);
    assert.match(html, /<svg[^>]*aria-label="Melayu, perempuan bertudung"/);
    r = await fetch(`${base}/papan-pendahulu?badan=gpms`, { headers: { cookie } });
    const gp = await r.text();
    assert.doesNotMatch(gp, /Ahli 01/, 'filter keeps only GPMS');
    assert.doesNotMatch(gp, /paling aktif/);
    r = await fetch(`${base}/akaun`, { headers: { cookie } });
    assert.match(await r.text(), /Kedudukan <b>ke-22<\/b> daripada 22 ahli/);
  } finally { server.close(); }
});
