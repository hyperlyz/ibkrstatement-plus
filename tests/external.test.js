import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer, extractReadableHtml, parseFeed } from '../serve.mjs';

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

function responseFor(body, status = 200, contentType = 'text/html; charset=utf-8') {
  return new Response(body, { status, headers: { 'Content-Type': contentType } });
}

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

async function post(port, path, payload, headers = {}) {
  return fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload)
  });
}

test('readable HTML extraction drops chrome, scripts and entities', () => {
  const html = `<html><head><title>Title &amp; More</title><script>bad()</script></head>
    <body><nav>menu</nav><article><h1>Hello</h1><p>World &lt;3</p><nav>inside menu</nav></article>
    <footer>footer</footer></body></html>`;
  const extracted = extractReadableHtml(html);
  assert.equal(extracted.title, 'Title & More');
  assert.equal(extracted.text, 'Hello World <3');
  assert.doesNotMatch(extracted.text, /menu|footer|bad\(\)/);
});

test('RSS and Atom feeds normalize items, links and dates', () => {
  const rss = `<rss version="2.0"><channel><title>News &amp; Views</title>
    <item><title>Item &amp; One</title><link>https://example.com/a</link>
      <pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate>
      <description><![CDATA[<p>Hello <b>world</b> &amp; more</p>]]></description></item>
    <item><title>Relative</title><link>/b</link><description>Second</description></item>
  </channel></rss>`;
  const parsed = parseFeed(rss, 'https://example.com/feed.xml');
  assert.equal(parsed.title, 'News & Views');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].title, 'Item & One');
  assert.equal(parsed.items[0].url, 'https://example.com/a');
  assert.equal(parsed.items[0].summary, 'Hello world & more');
  assert.equal(parsed.items[0].publishedAt, '2026-12-11T10:00:00.000Z');
  assert.equal(parsed.items[0].source, 'News & Views');
  assert.equal(parsed.items[1].url, 'https://example.com/b');

  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Feed</title>
    <entry><title>Entry</title><link rel="alternate" href="https://example.com/x"/>
      <updated>2026-12-10T00:00:00Z</updated><summary>Summary text</summary></entry></feed>`;
  const atomParsed = parseFeed(atom, 'https://example.com/atom.xml');
  assert.equal(atomParsed.title, 'Atom Feed');
  assert.deepEqual(atomParsed.items[0], {
    title: 'Entry',
    url: 'https://example.com/x',
    summary: 'Summary text',
    publishedAt: '2026-12-10T00:00:00.000Z',
    source: 'Atom Feed'
  });
});

test('fetch endpoint returns readable text through the public URL guard', async () => {
  const calls = [];
  const app = createAppServer({
    lookupImpl: publicLookup,
    externalFetch: async (url) => {
      calls.push(url);
      return responseFor('<html><head><title>Article</title></head><body><article><p>Readable body text.</p></article></body></html>');
    }
  });
  const port = await listen(app);
  try {
    const response = await post(port, '/api/fetch', { url: 'https://example.com/article' });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.url, 'https://example.com/article');
    assert.equal(body.title, 'Article');
    assert.equal(body.text, 'Readable body text.');
    assert.equal(body.truncated, false);
    assert.equal(calls.length, 1);
  } finally {
    await close(app);
  }
});

test('fetch endpoint validates URLs, content types and redirects', async () => {
  let calls = 0;
  const app = createAppServer({
    lookupImpl: async (hostname) => hostname === 'private.example'
      ? [{ address: '10.0.0.5', family: 4 }]
      : [{ address: '93.184.216.34', family: 4 }],
    externalFetch: async (url) => {
      calls += 1;
      if (url === 'https://example.com/redirect') {
        return new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/secret' } });
      }
      if (url === 'https://example.com/binary') {
        return responseFor('%PDF-1.7', 200, 'application/pdf');
      }
      return responseFor('<html><body>ok</body></html>');
    }
  });
  const port = await listen(app);
  try {
    const privateUrl = await post(port, '/api/fetch', { url: 'http://127.0.0.1/secret' });
    assert.equal(privateUrl.status, 400);
    assert.match((await privateUrl.json()).error.message, /public host/);

    const privateDns = await post(port, '/api/fetch', { url: 'http://private.example/x' });
    assert.equal(privateDns.status, 400);

    const credentials = await post(port, '/api/fetch', { url: 'https://user:pass@example.com/x' });
    assert.equal(credentials.status, 400);

    const scheme = await post(port, '/api/fetch', { url: 'file:///etc/passwd' });
    assert.equal(scheme.status, 400);

    const redirect = await post(port, '/api/fetch', { url: 'https://example.com/redirect' });
    assert.equal(redirect.status, 400);
    assert.match((await redirect.json()).error.message, /public host/);

    const binary = await post(port, '/api/fetch', { url: 'https://example.com/binary' });
    assert.equal(binary.status, 415);

    const crossOrigin = await post(port, '/api/fetch', { url: 'https://example.com/x' }, { Origin: 'https://evil.example' });
    assert.equal(crossOrigin.status, 403);

    const get = await fetch(`http://127.0.0.1:${port}/api/fetch`);
    assert.equal(get.status, 405);

    assert.equal(calls, 2);
  } finally {
    await close(app);
  }
});

test('feed endpoint parses configured sources and caches repeats', async () => {
  let calls = 0;
  const app = createAppServer({
    lookupImpl: publicLookup,
    externalFetch: async () => {
      calls += 1;
      return responseFor('<rss><channel><title>Feed</title><item><title>Story</title><link>https://example.com/story</link><description>Text</description></item></channel></rss>', 200, 'application/rss+xml');
    }
  });
  const port = await listen(app);
  try {
    const first = await post(port, '/api/feed', { url: 'https://example.com/feed.xml' });
    assert.equal(first.status, 200);
    const body = await first.json();
    assert.equal(body.title, 'Feed');
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].url, 'https://example.com/story');

    const second = await post(port, '/api/feed', { url: 'https://example.com/feed.xml' });
    assert.equal(second.status, 200);
    assert.equal(calls, 1);
  } finally {
    await close(app);
  }
});

test('feed endpoint accepts large feeds and sends a contact user agent', async () => {
  let userAgent = '';
  const largeFeed = `<rss><channel><title>Large</title><item><title>Story</title><link>https://example.com/large</link><description>${'x'.repeat(2_500_000)}</description></item></channel></rss>`;
  const app = createAppServer({
    lookupImpl: publicLookup,
    externalFetch: async (url, init) => {
      userAgent = init.headers['User-Agent'];
      return responseFor(largeFeed, 200, 'application/rss+xml');
    }
  });
  const port = await listen(app);
  try {
    const response = await post(port, '/api/feed', { url: 'https://example.com/large.xml' });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].url, 'https://example.com/large');
    assert.match(userAgent, /contact:\s*\S+@\S+/);
  } finally {
    await close(app);
  }
});

test('feed endpoint rejects non-feed content and upstream failures', async () => {
  const app = createAppServer({
    lookupImpl: publicLookup,
    externalFetch: async (url) => url.includes('broken')
      ? responseFor('nope', 500)
      : responseFor('<html><body>not a feed</body></html>')
  });
  const port = await listen(app);
  try {
    const html = await post(port, '/api/feed', { url: 'https://example.com/page' });
    assert.equal(html.status, 415);
    assert.match((await html.json()).error.message, /RSS or Atom/);

    const broken = await post(port, '/api/feed', { url: 'https://example.com/broken' });
    assert.equal(broken.status, 502);
    assert.match((await broken.json()).error.message, /HTTP 500/);
  } finally {
    await close(app);
  }
});
