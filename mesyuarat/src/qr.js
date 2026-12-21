// Attendance QR for a meeting, independent of Portal Ahli program check-in.
// The venue screen shows a code that changes every 30 seconds:
// HMAC(meeting.qr_secret, window). A scan is accepted for the current and the
// two previous windows (about 60-90 s), so a photo of the code shared later
// does not work. A member who must sign in first gets a 15-minute signed pass.
const crypto = require('node:crypto');

const WINDOW_MS = 30e3;
const PASS_MS = 15 * 60e3;

const mac = (secret, text, len = 16) => crypto.createHmac('sha256', secret).update(text).digest('base64url').slice(0, len);
const tokenFor = (secret, now = Date.now()) => mac(secret, `w:${Math.floor(now / WINDOW_MS)}`);

function checkToken(secret, token, now = Date.now()) {
  if (typeof token !== 'string' || token.length !== 16) return false;
  const w = Math.floor(now / WINDOW_MS);
  for (let i = 0; i <= 2; i++) {
    const t = mac(secret, `w:${w - i}`);
    if (crypto.timingSafeEqual(Buffer.from(t), Buffer.from(token.padEnd(16).slice(0, 16)))) return true;
  }
  return false;
}

// Pass carried through sign-in: "<meetingId>.<expiry>.<mac>"
function issuePass(secret, meetingId, now = Date.now()) {
  const body = `${meetingId}.${now + PASS_MS}`;
  return `${body}.${mac(secret, `p:${body}`, 22)}`;
}
function checkPass(secret, meetingId, pass, now = Date.now()) {
  const [id, exp, sig] = String(pass || '').split('.');
  if (Number(id) !== Number(meetingId) || !(Number(exp) > now) || !sig) return false;
  const want = mac(secret, `p:${id}.${exp}`, 22);
  return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}

const newSecret = () => crypto.randomBytes(32).toString('base64url');

module.exports = { tokenFor, checkToken, issuePass, checkPass, newSecret, WINDOW_MS };
