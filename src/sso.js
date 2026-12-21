// Single sign-on for the other MBS portals (laporan. and mesyuarat.beliaselangor.com,
// and the Hab Digitalisasi MBS page on beliaselangor.com).
// A signed-in member visiting /sso?return=<url> is sent back to <url> with a
// ticket signed with SSO_SECRET (the same secret is set on the other site).
// The ticket is valid for 2 minutes, can be used once, and carries only the
// member id, name, e-mail, role and the slugs of programs the member is
// registered for (laporan opens a PAT's documents to its registrants):
// no password, IC or other profile data. It also carries the member's access
// tier (ahli < pimpinan < pentadbir < admin), which the Hab page uses.
const crypto = require('node:crypto');

const TICKET_SECONDS = 120;
// The WordPress main site cannot hold SSO_SECRET safely, so it does not check
// tickets itself: it posts them back to /sso/semak (server to server).
const HUB_ORIGINS = ['https://beliaselangor.com', 'https://www.beliaselangor.com'];
const DEFAULT_ORIGINS = ['https://laporan.beliaselangor.com', 'https://mesyuarat.beliaselangor.com', ...HUB_ORIGINS];

// The built-in sites are always allowed; SSO_RETURN_ORIGINS adds more.
function allowedOrigins(env = process.env) {
  const extra = String(env.SSO_RETURN_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return [...new Set([...DEFAULT_ORIGINS, ...extra])];
}

// The return URL must be on one of the allowed sites (no open redirect).
function checkReturn(url, origins = allowedOrigins()) {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  return origins.includes(u.origin) ? u : null;
}

// Access tier for the Hab page: admin (Urus Setia), pentadbir (Mediator MBS
// Daerah or Pentadbir Negeri), pimpinan (jawatan in MBS negeri or an MBS
// Daerah, as for "Pimpinan Sahaja" programs), otherwise ahli.
function tierFor(member, hasMbsPosition) {
  if (member.role === 'admin') return 'admin';
  if (member.mediator) return 'pentadbir';
  return hasMbsPosition ? 'pimpinan' : 'ahli';
}

function issueTicket(member, secret, audience, now = Date.now(), progs = [], tier = undefined) {
  const payload = {
    sub: member.id, name: member.name, email: member.email, role: member.role, progs: progs.slice(0, 50), tier,
    aud: audience, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + TICKET_SECONDS,
    jti: crypto.randomBytes(12).toString('base64url'),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}

// Checks a ticket that ahli issued for one of the Hab sites. One use only:
// `used` remembers ticket ids until they expire.
function verifyHubTicket(ticket, secret, used, now = Date.now()) {
  if (!secret || typeof ticket !== 'string' || ticket.length > 4096) return null;
  const [body, mac] = ticket.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(mac, 'base64url');
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (!p || typeof p.exp !== 'number' || p.exp * 1000 < now || !HUB_ORIGINS.includes(p.aud) || !p.jti) return null;
  for (const [jti, exp] of used) if (exp * 1000 < now) used.delete(jti);
  if (used.has(p.jti)) return null;
  used.set(p.jti, p.exp);
  return p;
}

module.exports = { allowedOrigins, checkReturn, issueTicket, tierFor, verifyHubTicket, HUB_ORIGINS, TICKET_SECONDS };
