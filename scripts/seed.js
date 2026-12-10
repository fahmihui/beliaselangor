// Demo data for local testing: one admin, two members with profiles, three programs.
// Usage: npm run seed   (writes to data/mbs.db, or DB_FILE)
// The IC numbers below are made up for testing.
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const svc = require('../src/programs');
const forum = require('../src/forum');
const rewards = require('../src/rewards');

const db = openDb();
const ensure = (email, name, role, profile) => {
  const found = db.prepare('SELECT id FROM members WHERE email=?').get(email);
  if (found) return found.id;
  const p = members.parseProfile(db, profile, { requireConsent: true });
  return auth.createMember(db, { name, email, password: 'katalaluan123', role }, p);
};

ensure('admin@beliaselangor.com', 'Admin MBS', 'admin',
  { ic: '900101-10-5011', gender: 'L', district: 'petaling', consent: 1 });
ensure('ahli@contoh.my', 'Nur Aisyah binti Ahmad', 'member',
  { ic: '020315-10-5124', gender: 'P', district: 'gombak', affiliate: 'st-john', education_level: 'ijazah',
    institution: 'UiTM Shah Alam', field_of_study: 'Sains Komputer', interests: ['digital', 'sukarelawan', 'kepimpinan'], consent: 1 });
ensure('amir@contoh.my', 'Amir Hakimi bin Razak', 'member',
  { ic: '000822-10-6335', gender: 'L', district: 'klang', affiliate: 'abim', education_level: 'diploma',
    interests: ['sukan', 'keusahawanan'], consent: 1 });

const h = 3600e3, now = Date.now();
if (!db.prepare('SELECT 1 FROM programs').get()) {
  svc.createProgram(db, { title: 'Bengkel Keusahawanan Belia', description: 'Bengkel sehari untuk usahawan muda.',
    location: 'Kompleks Belia Shah Alam', starts_at: new Date(now + 0.5 * h).toISOString(),
    ends_at: new Date(now + 4 * h).toISOString(), capacity: 50, points: 20, interests: ['keusahawanan', 'kerjaya'] });
  svc.createProgram(db, { title: 'Larian Amal Belia Selangor', description: 'Larian 5km terbuka kepada semua.',
    location: 'Tasik Shah Alam', starts_at: new Date(now + 7 * 24 * h).toISOString(),
    ends_at: new Date(now + 7 * 24 * h + 3 * h).toISOString(), points: 30, allow_walk_in: true, interests: ['sukan', 'kesihatan', 'sukarelawan'] });
  svc.createProgram(db, { title: 'Kem Digital Belia Gombak', description: 'Dua hari belajar asas pembangunan web dan AI.',
    location: 'Dewan MPS Selayang', district: 'gombak', starts_at: new Date(now + 14 * 24 * h).toISOString(),
    ends_at: new Date(now + 15 * 24 * h).toISOString(), capacity: 40, points: 40, interests: ['digital', 'kepimpinan'] });
}
// Demo forum posts. Seeding skips the AI check (stub verdicts) so it works offline.
(async () => {
  if (!db.prepare('SELECT 1 FROM forum_threads').get()) {
    const id = (e) => db.prepare('SELECT id FROM members WHERE email=?').get(e).id;
    const ok = async () => ({ decision: 'approve', labels: [], reason: 'OK', model: 'seed' });
    const t = await forum.createThread(db, id('ahli@contoh.my'), { category: 'idea', title: 'Cadangan: kem coding untuk belia luar bandar',
      body: 'Ramai kawan di Sabak Bernam minat belajar coding tapi tiada akses. Boleh MBS anjurkan kem hujung minggu dengan laptop pinjaman?' }, ok);
    await forum.reply(db, id('amir@contoh.my'), t.threadId, 'Setuju! Saya boleh jadi sukarelawan fasilitator untuk bahagian asas web.', ok);
    await forum.createThread(db, id('amir@contoh.my'), { category: 'sukarelawan', title: 'Cari 10 sukarelawan Larian Amal minggu depan',
      body: 'Kami perlukan sukarelawan untuk kaunter air dan pendaftaran. Sila balas jika berminat.' }, ok);
    const ini = rewards.propose(db, id('ahli@contoh.my'), t.threadId, { title: 'Kem Coding Belia Luar Bandar',
      objective: 'Kem hujung minggu 2 hari di Sabak Bernam untuk 40 belia: asas web, AI dan projek kecil. Laptop dipinjam daripada rakan korporat.',
      target_group: 'Belia 15-25 tahun di kawasan luar bandar', district: 'sabak-bernam', budget: 3500, help_needed: 'Dewan, 6 fasilitator sukarela, 40 laptop pinjaman' });
    rewards.join(db, ini, id('amir@contoh.my'));
    rewards.advance(db, ini, id('admin@beliaselangor.com'), 'shortlist', { note: 'Idea yang baik. Sila sediakan senarai fasilitator.' });
    await forum.createThread(db, id('amir@contoh.my'), { category: 'kerjaya', title: 'Kerja dari rumah RM300 sehari!!!',
      body: 'Daftar sekarang, bayar yuran RM50 sahaja. WhatsApp 012-3456789.' },
    async () => ({ decision: 'flag', labels: ['scam'], reason: 'Tawaran kerja yang meminta yuran pendaftaran, ciri biasa penipuan.', model: 'seed' }));
  }
  console.log('Seeded. Admin: admin@beliaselangor.com / katalaluan123 · Member: ahli@contoh.my / katalaluan123');
})();
