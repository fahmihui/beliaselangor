const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const auth = require('../src/auth');
const svc = require('../src/programs');
const home = require('../src/home');
const { createApp } = require('../src/app');

const SITE = 'https://ahli.beliaselangor.com';
const at = (h) => new Date(Date.now() + h * 3600e3).toISOString();

async function withApp(fn) {
  const db = openDb(':memory:');
  const admin = auth.createMember(db, { name: 'Urus Setia', email: 'u@contoh.com', password: 'admin1234', role: 'admin' });
  const add = (title, o = {}) => svc.createProgram(db, { title, starts_at: at(24), ends_at: at(27), location: 'Shah Alam', points: 5, ...o }, admin);
  add('Larian </script> Belia', { description: 'Terbuka kepada semua.' });
  add('Bengkel Lepas', { starts_at: at(-50), ends_at: at(-48) });
  add('Rahsia Pimpinan', { audience: 'berjawatan' });
  add('Rahsia Jemputan', { audience: 'jemputan' });
  add('Rahsia Draf', { status: 'draft' });
  home._setNews([{ title: 'Berita', link: `${home.SITE}/berita/`, date: '2026-12-20', image: null }]);
  const server = createApp(db, { baseUrl: SITE }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookie = `mbs_sid=${auth.createSession(db, admin)}`;
  const get = async (path, headers = {}) => {
    const r = await fetch(base + path, { headers, redirect: 'manual' });
    return { status: r.status, type: r.headers.get('content-type'), headers: r.headers, text: await r.text() };
  };
  const mcp = async (body, headers = {}) => {
    const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, json: text.startsWith('{') ? JSON.parse(text) : null };
  };
  const call = async (name, args) => (await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { cookie })).json.result;
  try { await fn({ get, mcp, call, cookie }); } finally { server.close(); home._setNews(null); }
}
const ld = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);

test('robots, sitemap, llms.txt and Markdown list public programs only, even for an admin', () => withApp(async ({ get, cookie }) => {
  const robots = await get('/robots.txt');
  assert.match(robots.type, /text\/plain/);
  assert.match(robots.text, /^Content-Signal: search=yes, ai-input=yes, ai-train=no$/m);
  assert.match(robots.text, new RegExp(`^Sitemap: ${SITE}/sitemap.xml$`, 'm'));
  assert.doesNotMatch(robots.text, /^Disallow: \/$/m);

  const map = await get('/sitemap.xml', { cookie });
  assert.match(map.type, /application\/xml/);
  assert.match(map.text, /<loc>https:\/\/ahli\.beliaselangor\.com\/program\/bengkel-lepas<\/loc><lastmod>\d{4}-\d\d-\d\d<\/lastmod>/);
  const llms = await get('/llms.txt', { cookie });
  assert.match(llms.text, /^# Portal Ahli/);
  const md = await get('/program', { cookie, accept: 'text/markdown, text/plain;q=0.5' });
  assert.match(md.type, /text\/markdown/);
  assert.match(md.headers.get('vary'), /Accept/);
  for (const r of [map, llms, md]) assert.doesNotMatch(r.text, /rahsia/i);
  assert.match(md.text, /Bengkel Lepas/);
}));

test('Program page: browsers still get HTML, with head tags, valid JSON-LD, links and WebMCP', () => withApp(async ({ get, cookie }) => {
  const root = await get('/');
  assert.equal(root.status, 302);
  assert.ok(root.headers.get('link'));
  const r = await get('/program', { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' });
  assert.match(r.type, /text\/html/);
  assert.match((await get('/program')).type, /text\/html/, 'Accept: */*');
  assert.match(r.headers.get('link'), /<\/llms\.txt>/);
  assert.match(r.text, /<meta name="description" content="[^"]{50,160}">/);
  assert.match(r.text, new RegExp(`<link rel="canonical" href="${SITE}/program">`));
  const g = ld(r.text)['@graph'];
  assert.ok(g[0].sameAs.length && g[0].email);
  assert.equal(g[0].telephone, '+60199004732');
  assert.equal(g[0].address.postalCode, '40000');
  assert.match(r.text, /href="tel:\+60199004732"/);
  assert.deepEqual(g.filter((n) => n['@type'] === 'Event').map((n) => n.name), ['Larian </script> Belia']);
  assert.match(r.text, /href="https:\/\/beliaselangor\.com\/about\/"/);
  assert.match(r.text, /href="https:\/\/beliaselangor\.com\/contact\/"/);
  assert.match(r.text, /registerTool/);
  // An admin sees more programs on the page, but not in the structured data.
  assert.doesNotMatch(JSON.stringify(ld((await get('/program', { cookie })).text)), /rahsia/i);
}));

test('program detail: public ones get Markdown and JSON-LD, restricted ones never', () => withApp(async ({ get, cookie }) => {
  assert.equal(ld((await get('/program/bengkel-lepas')).text)['@graph'][1]['@type'], 'Event');
  assert.match((await get('/program/bengkel-lepas', { accept: 'text/markdown' })).text, /^# Bengkel Lepas/);
  const hidden = await get('/program/rahsia-pimpinan', { accept: 'text/markdown' });
  assert.equal(hidden.status, 302);
  assert.doesNotMatch((await get('/program/rahsia-pimpinan', { cookie })).text, /ld\+json|rel="canonical"/);
  assert.doesNotMatch((await get('/tiada')).text, /rel="canonical"/);
}));

test('MCP server: card, handshake, tools, and only public data', () => withApp(async ({ get, mcp, call }) => {
  const card = JSON.parse((await get('/.well-known/mcp/server-card.json')).text);
  assert.equal(card.url, `${SITE}/mcp`);
  assert.ok(card.name && card.version && card.capabilities.tools);

  const init = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(init.json.result.protocolVersion, '2025-06-18');
  assert.equal((await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.deepEqual((await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json.result.tools.map((t) => t.name), ['list_programs', 'get_program']);

  assert.deepEqual((await call('list_programs', {})).structuredContent.programs.map((p) => p.title), ['Larian </script> Belia']);
  assert.deepEqual((await call('list_programs', { when: 'past', query: 'bengkel' })).structuredContent.programs.map((p) => p.slug), ['bengkel-lepas']);
  assert.equal((await call('get_program', { slug: 'bengkel-lepas' })).structuredContent.location, 'Shah Alam');
  for (const slug of ['rahsia-pimpinan', 'rahsia-jemputan', 'rahsia-draf', '3', 'tiada']) assert.equal((await call('get_program', { slug })).isError, true, slug);
  assert.equal((await call('list_programs', { when: 'x' })).isError, true);

  assert.equal((await mcp({ jsonrpc: '2.0', id: 3, method: 'tiada' })).json.error.code, -32601);
  assert.equal((await mcp('{bad')).json.error.code, -32700);
  assert.equal((await mcp([])).status, 400);
  assert.equal((await mcp({ jsonrpc: '2.0', id: 4, method: 'ping' }, { origin: 'https://lain.example' })).status, 403);
  assert.equal((await get('/mcp')).status, 405);
}));
