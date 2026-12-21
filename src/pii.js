// Handling of the MyKad number (No. IC), the most sensitive field we keep.
//
// PDPA 2010 approach:
// - The full IC is stored only encrypted (AES-256-GCM). Nothing in the UI or
//   CSV exports shows it; admins see the last 4 digits only.
// - A keyed HMAC of the IC (ic_hash) lets us stop duplicate accounts without
//   being able to read the number back.
// - Birth date is derived from the IC once at sign-up, so age checks never
//   need to decrypt.
// The key comes from PII_KEY (64 hex chars). In production the app refuses to
// start without it. Losing the key means losing the stored IC numbers, so it
// must be backed up outside the server.
const crypto = require('node:crypto');

const DEV_KEY = 'dev-only-key-do-not-use-in-production';
let warned = false;

function masterKey() {
  const k = process.env.PII_KEY;
  if (k) {
    if (!/^[0-9a-f]{64}$/i.test(k)) throw new Error('PII_KEY must be 64 hex characters (32 bytes).');
    return Buffer.from(k, 'hex');
  }
  if (process.env.NODE_ENV === 'production') throw new Error('PII_KEY is required in production.');
  if (!warned && process.env.NODE_ENV !== 'test') {
    warned = true;
    console.warn('[pii] PII_KEY not set: using a development key. Do not use real data.');
  }
  return crypto.createHash('sha256').update(DEV_KEY).digest();
}

const subKey = (label) => Buffer.from(crypto.hkdfSync('sha256', masterKey(), Buffer.alloc(0), label, 32));

// Malaysian MyKad: YYMMDD-PB-###G (12 digits). Returns digits only, or null.
function normalizeIc(raw) {
  const d = String(raw || '').replace(/[\s-]/g, '');
  return /^\d{12}$/.test(d) ? d : null;
}

// Birth date from the first 6 digits. The century is ambiguous: pick the one
// that makes the person 0-99 years old today.
function icBirthDate(ic, now = new Date()) {
  const yy = +ic.slice(0, 2), mm = +ic.slice(2, 4), dd = +ic.slice(4, 6);
  let year = 2000 + yy;
  if (year > now.getUTCFullYear()) year -= 100;
  const d = new Date(Date.UTC(year, mm - 1, dd));
  if (d.getUTCMonth() !== mm - 1 || d.getUTCDate() !== dd) return null;
  return d.toISOString().slice(0, 10);
}

// Last digit odd = male, even = female (National Registration Department rule).
const icGender = (ic) => (+ic[11] % 2 ? 'L' : 'P');

function ageOn(birthDate, now = new Date()) {
  const b = new Date(birthDate + 'T00:00:00Z');
  let a = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) a--;
  return a;
}

function encryptIc(ic) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', subKey('mbs-ic-enc-v1'), iv);
  const enc = Buffer.concat([c.update(ic, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${enc.toString('base64url')}.${c.getAuthTag().toString('base64url')}`;
}

function decryptIc(stored) {
  const [v, iv, enc, tag] = String(stored).split('.');
  if (v !== 'v1') throw new Error('Unknown IC ciphertext version');
  const d = crypto.createDecipheriv('aes-256-gcm', subKey('mbs-ic-enc-v1'), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64url')), d.final()]).toString('utf8');
}

const hashIc = (ic) => crypto.createHmac('sha256', subKey('mbs-ic-hash-v1')).update(ic).digest('hex');

const maskIc = (last4) => (last4 ? `••••••-••-${last4}` : '');

module.exports = { subKey, normalizeIc, icBirthDate, icGender, ageOn, encryptIc, decryptIc, hashIc, maskIc };
