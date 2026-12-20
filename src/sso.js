// Single sign-on for the other MBS portals (laporan. and mesyuarat.beliaselangor.com).
// A signed-in member visiting /sso?return=<url> is sent back to <url> with a
// ticket signed with SSO_SECRET (the same secret is set on the other site).
// The ticket is valid for 2 minutes, can be used once, and carries only the
// member id, name, e-mail, role and the slugs of programs the member is
// registered for (laporan opens a PAT's documents to its registrants):
// no password, IC or other profile data.
const crypto = require('node:crypto');

const TICKET_SECONDS = 120;
const DEFAULT_ORIGINS = 'https://laporan.beliaselangor.com,https://mesyuarat.beliaselangor.com';

function allowedOrigins(env = process.env) {
  return String(env.SSO_RETURN_ORIGINS || DEFAULT_ORIGINS).split(',').map((s) => s.trim()).filter(Boolean);
}

// The return URL must be on one of the allowed sites (no open redirect).
function checkReturn(url, origins = allowedOrigins()) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  return origins.includes(u.origin) ? u : null;
}

function issueTicket(member, secret, audience, now = Date.now(), progs = []) {
  const payload = {
    sub: member.id, name: member.name, email: member.email, role: member.role, progs: progs.slice(0, 50),
    aud: audience, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + TICKET_SECONDS,
    jti: crypto.randomBytes(12).toString('base64url'),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}

module.exports = { allowedOrigins, checkReturn, issueTicket, TICKET_SECONDS };
