// Rotating QR token for event check-in.
//
// How it works: an organiser opens the program's check-in screen on a laptop
// or tablet at the venue. It shows a QR code that changes every WINDOW_SECONDS.
// The QR is a link to /checkin/<programId>?t=<token>. A member scans it with
// their phone camera, signs in if needed, and is checked in. Because the token
// rotates, a photo of the QR shared on WhatsApp stops working within about a
// minute, so people cannot check in from home.
const crypto = require('node:crypto');

const WINDOW_SECONDS = 30;
const GRACE_WINDOWS = 2; // accept the current token plus the 2 before it (~60-90s)

function windowIndex(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / WINDOW_SECONDS);
}

function tokenFor(secret, programId, win) {
  return crypto.createHmac('sha256', secret)
    .update(`${programId}:${win}`)
    .digest('base64url')
    .slice(0, 16);
}

function currentToken(program, nowMs = Date.now()) {
  return tokenFor(program.checkin_secret, program.id, windowIndex(nowMs));
}

function verifyToken(program, token, nowMs = Date.now()) {
  if (typeof token !== 'string' || token.length !== 16) return false;
  const w = windowIndex(nowMs);
  for (let i = 0; i <= GRACE_WINDOWS; i++) {
    const expected = tokenFor(program.checkin_secret, program.id, w - i);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token))) return true;
  }
  return false;
}

// ASSUMPTION: check-in opens 60 minutes before the start and closes
// 60 minutes after the end. Easy to change here.
const OPEN_BEFORE_MIN = 60;
const CLOSE_AFTER_MIN = 60;

function checkinOpen(program, nowMs = Date.now()) {
  const start = Date.parse(program.starts_at) - OPEN_BEFORE_MIN * 60e3;
  const end = Date.parse(program.ends_at) + CLOSE_AFTER_MIN * 60e3;
  return nowMs >= start && nowMs <= end;
}

// A member who scans while signed out has to sign in or create an account
// first, which can take longer than the QR grace period. So when a valid QR is
// scanned we hand out a ticket that stays good for TICKET_MINUTES and carry it
// through the sign-in redirect.
const TICKET_MINUTES = 15;

function ticketSig(program, ts) {
  return crypto.createHmac('sha256', program.checkin_secret)
    .update(`ticket:${program.id}:${ts}`).digest('base64url').slice(0, 22);
}

function issueTicket(program, nowMs = Date.now()) {
  return `${nowMs}.${ticketSig(program, nowMs)}`;
}

function verifyTicket(program, ticket, nowMs = Date.now()) {
  const [tsStr, sig] = String(ticket || '').split('.');
  const ts = Number(tsStr);
  if (!Number.isFinite(ts) || !sig || sig.length !== 22) return false;
  if (nowMs - ts > TICKET_MINUTES * 60e3 || ts - nowMs > 60e3) return false;
  return crypto.timingSafeEqual(Buffer.from(ticketSig(program, ts)), Buffer.from(sig));
}

module.exports = {
  WINDOW_SECONDS, currentToken, verifyToken, checkinOpen, windowIndex, issueTicket, verifyTicket,
};
