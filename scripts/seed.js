// Demo data for local testing: one admin, two members with profiles, three programs.
// Usage: npm run seed   (writes to data/mbs.db, or DB_FILE)
// The IC numbers below are made up for testing.
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const members = require('../src/members');
const svc = require('../src/programs');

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
console.log('Seeded. Admin: admin@beliaselangor.com / katalaluan123 · Member: ahli@contoh.my / katalaluan123');
