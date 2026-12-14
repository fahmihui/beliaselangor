const test = require('node:test');
const assert = require('node:assert');
const { linkify } = require('../src/views');

test('linkify turns http(s) and www addresses into new-tab links', () => {
  assert.strictEqual(linkify('Daftar: https://forms.gle/abc123.'),
    'Daftar: <a href="https://forms.gle/abc123" target="_blank" rel="noopener noreferrer">https://forms.gle/abc123</a>.');
  assert.match(linkify('Lihat www.beliaselangor.com'), /href="https:\/\/www\.beliaselangor\.com"/);
  assert.match(linkify('(https://example.com/a_(b))'), /href="https:\/\/example\.com\/a_\(b\)"/);
  assert.match(linkify('(https://example.com/x)'), />https:\/\/example\.com\/x<\/a>\)$/);
});

test('linkify escapes HTML and keeps line breaks', () => {
  const out = linkify('<script>alert(1)</script>\nhttps://a.com/?q=1&x="y"');
  assert.ok(!out.includes('<script>'));
  assert.ok(out.includes('&lt;script&gt;'));
  assert.ok(out.includes('\n'));
  assert.ok(out.includes('href="https://a.com/?q=1&amp;x='));
  assert.ok(out.includes('&quot;y&quot;'));
  assert.strictEqual(linkify('javascript:alert(1)'), 'javascript:alert(1)');
  assert.strictEqual(linkify(null), '');
});

test('program page shows description links as clickable', async () => {
  const { openDb } = require('../src/db');
  const svc = require('../src/programs');
  const { createApp } = require('../src/app');
  const db = openDb(':memory:');
  const id = svc.createProgram(db, { title: 'Bengkel', description: 'Borang: https://forms.gle/xyz\n<b>tebal</b>', status: 'published',
    starts_at: '2027-01-20T01:00:00Z', ends_at: '2027-01-20T05:00:00Z', points: 10 });
  const server = createApp(db).listen(0);
  try {
    const html = await (await fetch(`http://127.0.0.1:${server.address().port}/program/${svc.getProgram(db, id).slug}`)).text();
    assert.ok(html.includes('<a href="https://forms.gle/xyz" target="_blank" rel="noopener noreferrer">https://forms.gle/xyz</a>\n&lt;b&gt;tebal&lt;/b&gt;'));
  } finally { server.close(); }
});
