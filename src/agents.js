// What AI agents and search engines read: robots.txt, sitemap.xml, llms.txt,
// Markdown pages, JSON-LD, and a small read-only MCP server (/mcp) whose tools
// the Program page also offers to in-browser agents (WebMCP).
// Everything here is built from Kategori Program "Umum" only, as a signed-out
// visitor sees it: never member data, never Pimpinan or Jemputan programs.
const svc = require('./programs');
const home = require('./home');
const { version } = require('../package.json');

const DEFAULT_URL = 'https://ahli.beliaselangor.com';
const ORG = 'Majlis Belia Negeri Selangor';
const EMAIL = 'majlisbeliaselangor@gmail.com';
const PHONE = '+60199004732';
const PHONE_TEXT = '+60 19-900 4732';
const STREET = 'Aras 4 & 5, Kompleks Belia dan Kebudayaan Negeri Selangor, Lot 4, Jalan 7/52, Seksyen 7';
const ADDRESS = `${STREET}, 40000 Shah Alam, Selangor`;
// Same profiles as the Organization data on beliaselangor.com (keep in step).
const SAME_AS = [
  'https://www.facebook.com/majlisbeliaselangor', 'https://www.instagram.com/mbs.selangor',
  'https://www.tiktok.com/@beliaselangor', 'https://www.youtube.com/@beliaselangor',
  'https://x.com/mbs_selangor', 'https://linktr.ee/beliaselangor',
];
const LINKS = { about: `${home.SITE}/about/`, contact: `${home.SITE}/contact/`, privacy: `${home.SITE}/privacy-policy/` };
const DESCRIPTION = 'Portal ahli rasmi Majlis Belia Negeri Selangor (MBS): cari dan daftar program belia di Selangor, rekod kehadiran dengan kod QR, dan kumpul mata ganjaran.';

// ---------- Public programs ----------
const openPrograms = (db) => svc.listPrograms(db, { memberId: null });
const pastPrograms = (db, limit = 10) => home.recentPrograms(db, null, { limit });
function publicProgram(db, slug) {
  const p = svc.getProgram(db, String(slug));
  return p && p.status !== 'draft' && svc.canView(db, p, null) ? p : null;
}
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const mdText = (s) => oneLine(s).replace(/[\\[\]*_`<>]/g, '\\$&');
const when = (iso) => new Date(iso).toLocaleString('ms-MY', {
  timeZone: 'Asia/Kuala_Lumpur', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const programUrl = (site, p) => `${site}/program/${p.slug}`;
const programDescription = (p) => clip(oneLine(`${p.title}. ${when(p.starts_at)}${p.location ? `, ${p.location}` : ''}. ${p.description}`), 160);

// ---------- robots.txt, sitemap.xml, llms.txt ----------
// Content-Signal: same terms as beliaselangor.com/robots.txt.
const robotsTxt = (site) => `User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Disallow: /admin
Disallow: /akaun
Disallow: /profil
Disallow: /checkin/
Disallow: /sso
Disallow: /buletin/berhenti/

Sitemap: ${site}/sitemap.xml
`;

function sitemapXml(db, site) {
  const programs = db.prepare("SELECT slug, created_at FROM programs WHERE status != 'draft' AND audience = 'umum' ORDER BY starts_at DESC").all();
  const day = (s) => String(s).slice(0, 10);
  // The Program page last changed, at the latest, when the newest program was added.
  const newest = programs.map((p) => day(p.created_at)).sort().at(-1);
  const url = (path, lastmod) => `<url><loc>${site}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[url('/program', newest), url('/forum'), url('/inisiatif'), url('/daftar-akaun'), url('/privasi'),
    ...programs.map((p) => url(`/program/${encodeURIComponent(p.slug)}`, day(p.created_at)))].join('\n')}
</urlset>
`;
}

const mdProgram = (site, p) => `- [${mdText(p.title)}](${programUrl(site, p)}): ${when(p.starts_at)}${p.location ? `, ${mdText(p.location)}` : ''}`;
const pagesMd = (site) => `- [Program](${site}/program): program belia yang dibuka dan yang telah berlangsung
- [Forum Belia](${site}/forum): perbincangan ahli
- [Inisiatif belia](${site}/inisiatif): idea forum yang sedang dilaksanakan
- [Daftar ahli](${site}/daftar-akaun): cipta akaun ahli MBS
- [Notis Privasi](${site}/privasi): cara data ahli dikumpul dan dilindungi`;
const aboutMd = `- [Tentang MBS](${LINKS.about}): latar belakang organisasi
- [Hubungi MBS](${LINKS.contact}): saluran rasmi
- E-mel: ${EMAIL}
- Telefon: ${PHONE_TEXT}
- Alamat: ${ADDRESS}`;

const llmsTxt = (db, site) => `# Portal Ahli ${ORG}

> ${DESCRIPTION}

Kandungan dalam Bahasa Melayu. Halaman Program boleh dibaca dalam Markdown dengan header \`Accept: text/markdown\`. Pendaftaran program memerlukan akaun ahli.

## Halaman

${pagesMd(site)}

## Program dibuka

${openPrograms(db).map((p) => mdProgram(site, p)).join('\n') || 'Tiada program dibuka buat masa ini.'}

## Untuk ejen AI

- [Pelayan MCP](${site}/.well-known/mcp/server-card.json): baca senarai dan butiran program (baca sahaja), endpoint ${site}/mcp

## Tentang MBS

${aboutMd}
`;

// ---------- Markdown versions of the Program pages ----------
const homeMd = (db, site) => `# Program MBS

${DESCRIPTION}

## Program dibuka

${openPrograms(db).map((p) => mdProgram(site, p)).join('\n') || 'Tiada program dibuka buat masa ini.'}

## Program terkini (telah berlangsung)

${pastPrograms(db).map((p) => mdProgram(site, p)).join('\n') || 'Tiada.'}

## Halaman lain

${pagesMd(site)}

## Tentang MBS

${aboutMd}
`;

const programMd = (site, p) => `# ${mdText(p.title)}

- Mula: ${when(p.starts_at)}
- Tamat: ${when(p.ends_at)}
- Tempat: ${mdText(p.location) || '-'}
- Mata bila hadir: ${p.points}
- Status: ${statusOf(p)}
- Pautan: ${programUrl(site, p)}

${p.description}
`;

// ---------- JSON-LD ----------
const orgId = `${home.SITE}/#organization`;
const EVENT_STATUS = { cancelled: 'https://schema.org/EventCancelled' };
const eventLd = (site, p) => ({
  '@type': 'Event', '@id': `${programUrl(site, p)}#event`, name: p.title, url: programUrl(site, p),
  startDate: p.starts_at, endDate: p.ends_at, eventStatus: EVENT_STATUS[p.status] || 'https://schema.org/EventScheduled',
  ...(p.location && { location: { '@type': 'Place', name: p.location, address: p.location } }),
  ...(oneLine(p.description) && { description: clip(oneLine(p.description), 500) }),
  ...(p.poster_at && { image: `${site}/program/${p.id}/poster` }),
  organizer: { '@id': orgId },
});
const orgLd = () => ({
  '@type': ['Organization', 'NGO'], '@id': orgId, name: ORG, alternateName: ['MBS', 'Majlis Belia Selangor'],
  url: `${home.SITE}/`, logo: `${home.SITE}/wp-content/uploads/2026/01/LOGO-MBNS.png`, email: EMAIL, telephone: PHONE,
  address: { '@type': 'PostalAddress', streetAddress: STREET, postalCode: '40000', addressLocality: 'Shah Alam', addressRegion: 'Selangor', addressCountry: 'MY' },
  areaServed: { '@type': 'State', name: 'Selangor' },
  contactPoint: { '@type': 'ContactPoint', contactType: 'general enquiries', email: EMAIL, telephone: PHONE, url: LINKS.contact },
  sameAs: SAME_AS,
});
const homeLd = (db, site) => ({
  '@context': 'https://schema.org',
  '@graph': [
    orgLd(),
    { '@type': 'WebSite', '@id': `${site}/#website`, name: `Portal Ahli ${ORG}`, url: `${site}/`, inLanguage: 'ms-MY', publisher: { '@id': orgId } },
    { '@type': 'CollectionPage', '@id': `${site}/program#webpage`, name: 'Program MBS', url: `${site}/program`, description: DESCRIPTION, inLanguage: 'ms-MY', isPartOf: { '@id': `${site}/#website` }, about: { '@id': orgId } },
    ...openPrograms(db).map((p) => eventLd(site, p)),
  ],
});
const programLd = (site, p) => ({ '@context': 'https://schema.org', '@graph': [orgLd(), eventLd(site, p)] });

// ---------- MCP server (Streamable HTTP, stateless, read-only) ----------
function statusOf(p) {
  if (p.status === 'cancelled') return 'dibatalkan';
  if (Date.parse(p.ends_at) < Date.now()) return 'telah berlangsung';
  if (p.status !== 'published') return 'pendaftaran ditutup';
  return svc.isFull(p) ? 'penuh' : 'dibuka';
}
const asData = (site, p) => ({
  slug: p.slug, title: p.title, starts_at: p.starts_at, ends_at: p.ends_at, location: p.location,
  points: p.points, status: statusOf(p), url: programUrl(site, p),
});
const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
const TOOLS = [
  {
    name: 'list_programs',
    description: 'List public youth programs (program belia) run by Majlis Belia Negeri Selangor: title, start and end time, location, points and link. Times are ISO 8601 in UTC.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        when: { type: 'string', enum: ['upcoming', 'past'], default: 'upcoming', description: 'upcoming: open or still running; past: the 10 most recent that have ended.' },
        query: { type: 'string', maxLength: 100, description: 'Only programs whose title, location or description contains this text.' },
      },
    },
    annotations: READ_ONLY,
  },
  {
    name: 'get_program',
    description: 'Get the full details of one public program, by the slug that list_programs returns. Registering needs a member account on the program page.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['slug'],
      properties: { slug: { type: 'string', maxLength: 100, description: 'Program slug, the last part of its link.' } },
    },
    annotations: READ_ONLY,
  },
];

function callTool(db, site, name, args) {
  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
  const fail = (text) => ({ content: [{ type: 'text', text }], isError: true });
  if (name === 'list_programs') {
    if (args.when !== undefined && !['upcoming', 'past'].includes(args.when)) return fail('when must be "upcoming" or "past".');
    if (args.query !== undefined && typeof args.query !== 'string') return fail('query must be text.');
    const q = (args.query || '').trim().toLowerCase();
    const rows = args.when === 'past' ? pastPrograms(db) : openPrograms(db);
    return ok({ programs: rows.filter((p) => !q || `${p.title} ${p.location} ${p.description}`.toLowerCase().includes(q)).map((p) => asData(site, p)) });
  }
  if (typeof args.slug !== 'string' || !args.slug) return fail('slug is required.');
  const p = publicProgram(db, args.slug);
  return p ? ok({ ...asData(site, p), description: p.description }) : fail('Program not found.');
}

const PROTOCOLS = ['2025-11-25', '2025-06-18'];
const SERVER_INFO = { name: 'mbs-portal-ahli', title: `Portal Ahli ${ORG}`, version };

// One JSON-RPC message in; the response out, or null for a notification.
function rpc(db, site, msg) {
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const error = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
  if (!isObj(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return error(-32600, 'Invalid Request');
  if (msg.id === undefined) return null;
  const params = isObj(msg.params) ? msg.params : {};
  const result = (r) => ({ jsonrpc: '2.0', id: msg.id, result: r });
  switch (msg.method) {
    case 'initialize': return result({
      protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} }, serverInfo: SERVER_INFO,
    });
    case 'ping': return result({});
    case 'tools/list': return result({ tools: TOOLS });
    case 'tools/call':
      if (!TOOLS.some((t) => t.name === params.name)) return error(-32602, 'Unknown tool');
      return result(callTool(db, site, params.name, isObj(params.arguments) ? params.arguments : {}));
    default: return error(-32601, 'Method not found');
  }
}

const serverCard = (site) => ({
  ...SERVER_INFO,
  description: 'Read-only access to the public youth programs of Majlis Belia Negeri Selangor.',
  serverInfo: SERVER_INFO,
  protocolVersion: PROTOCOLS[0],
  url: `${site}/mcp`,
  transport: { type: 'streamable-http', endpoint: '/mcp' },
  authentication: { required: false },
  capabilities: { tools: {} },
  tools: TOOLS,
});

// WebMCP: offers the same tools to an agent inside the browser. Each call goes
// to /mcp without cookies, so it can only return what the public sees.
const inScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
const webMcpScript = `<script>
(function(){var mc=navigator.modelContext;if(!mc||!mc.registerTool)return;
${inScript(TOOLS)}.forEach(function(t){
t.execute=function(args){return fetch('/mcp',{method:'POST',credentials:'omit',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},
body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args||{}}})}).then(function(r){return r.json()}).then(function(r){if(r.error)throw new Error(r.error.message);return r.result})};
try{mc.registerTool(t)}catch(e){console.warn('[webmcp]',e)}});})();
</script>`;

// ---------- Routes ----------
function mount(app, db, { site, express }) {
  app.get('/robots.txt', (req, res) => res.type('text/plain').send(robotsTxt(site)));
  app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(sitemapXml(db, site)));
  app.get('/llms.txt', (req, res) => res.type('text/plain').send(llmsTxt(db, site)));
  app.get('/.well-known/mcp/server-card.json', (req, res) => res.set('Access-Control-Allow-Origin', '*').json(serverCard(site)));

  app.post('/mcp', (req, res, next) => {
    // The MCP spec asks servers to refuse browser calls from other sites.
    const from = req.get('origin');
    if (from && from !== new URL(site).origin && from !== `${req.protocol}://${req.get('host')}`) return res.sendStatus(403);
    next();
  }, express.json({ limit: '16kb' }), (req, res) => {
    const out = rpc(db, site, req.body);
    if (!out) return res.sendStatus(202);
    res.set('Cache-Control', 'no-store').status(out.error?.code === -32600 ? 400 : 200).json(out);
  }, (e, req, res, next) => (e.status >= 400 && e.status < 500
    ? res.status(e.status).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) : next(e)));
  app.all('/mcp', (req, res) => res.set('Allow', 'POST').sendStatus(405));
}

const wantsMarkdown = (req) => req.accepts(['text/html', 'text/markdown']) === 'text/markdown';
const sendMarkdown = (res, text) => res.type('text/markdown').send(text);
// RFC 8288: where the machine-readable versions of this page are.
const linkHeader = (path) => `</llms.txt>; rel="describedby"; type="text/plain", <${path}>; rel="alternate"; type="text/markdown", </sitemap.xml>; rel="sitemap"; type="application/xml"`;

module.exports = {
  DEFAULT_URL, DESCRIPTION, EMAIL, PHONE, PHONE_TEXT, ADDRESS, LINKS, mount, wantsMarkdown, sendMarkdown, linkHeader, inScript, webMcpScript,
  homeMd, programMd, homeLd, programLd, programDescription, publicProgram,
};
