// Sign-in with the ahli.beliaselangor.com account.
// ahli. signs a short ticket with SSO_SECRET (same value on both sites) and
// sends the browser back here with ?ticket=. The ticket carries only the
// member id, name, e-mail and role; passwords never reach this portal.
// Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256).
const crypto = require('node:crypto');

const b64 = (buf) => Buffer.from(buf).toString('base64url');

function sign(payload, secret) {
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(crypto.createHmac('sha256', secret).update(body).digest())}`;
}

// Returns the payload, or null when the ticket is forged, expired, for
// another site, or already used (markUsed returns false).
function verify(ticket, secret, { audience, now = Date.now(), markUsed = () => true } = {}) {
  if (!secret || typeof ticket !== 'string' || ticket.length > 4096) return null;
  const [body, mac] = ticket.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(mac, 'base64url');
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (!p || typeof p !== 'object') return null;
  if (typeof p.exp !== 'number' || p.exp * 1000 < now) return null;
  if (audience && p.aud !== audience) return null;
  if (!p.sub || !p.email || !p.jti) return null;
  if (!markUsed(p.jti, p.exp)) return null;
  return p;
}

module.exports = { sign, verify };
