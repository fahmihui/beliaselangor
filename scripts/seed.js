// Demo data for local testing: one admin, one member, two programs.
// Usage: npm run seed   (writes to data/mbs.db, or DB_FILE)
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');

const db = openDb();
const ensure = (email, name, role) =>
  db.prepare('SELECT id FROM members WHERE email=?').get(email)?.id ??
  auth.createMember(db, { name, email, password: 'katalaluan123', role });

ensure('admin@beliaselangor.com', 'Admin MBS', 'admin');
ensure('ahli@contoh.my', 'Ahli Contoh', 'member');

const h = 3600e3, now = Date.now();
if (!db.prepare('SELECT 1 FROM programs').get()) {
  svc.createProgram(db, { title: 'Bengkel Keusahawanan Belia', description: 'Bengkel sehari untuk usahawan muda.',
    location: 'Kompleks Belia Shah Alam', starts_at: new Date(now + 0.5 * h).toISOString(),
    ends_at: new Date(now + 4 * h).toISOString(), capacity: 50, points: 20 });
  svc.createProgram(db, { title: 'Larian Amal Belia Selangor', description: 'Larian 5km terbuka kepada semua.',
    location: 'Tasik Shah Alam', starts_at: new Date(now + 7 * 24 * h).toISOString(),
    ends_at: new Date(now + 7 * 24 * h + 3 * h).toISOString(), points: 30, allow_walk_in: true });
}
console.log('Seeded. Admin: admin@beliaselangor.com / katalaluan123 · Member: ahli@contoh.my / katalaluan123');
