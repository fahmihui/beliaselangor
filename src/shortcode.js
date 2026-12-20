const crypto = require('node:crypto');

// Short program links: /p/K7M2Q. No 0/O, 1/I/L, so a code read aloud or
// copied from a poster can't be mistyped. 31^5 = 28 million codes.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LENGTH = 5;

function newShortCode(db) {
  for (;;) {
    let code = '';
    for (const b of crypto.randomBytes(LENGTH)) code += ALPHABET[b % ALPHABET.length];
    if (!db.prepare('SELECT 1 FROM programs WHERE short_code = ?').get(code)) return code;
  }
}
// Accept lower case.
const normalise = (s) => String(s || '').trim().toUpperCase();
const valid = (s) => new RegExp(`^[${ALPHABET}]{${LENGTH}}$`).test(s);

module.exports = { newShortCode, normalise, valid, ALPHABET };
