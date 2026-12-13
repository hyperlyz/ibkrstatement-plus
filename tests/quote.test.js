import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer, parseTencentQuote, resolveQuoteRequest } from '../serve.mjs';

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

function providerBody(code, overrides = {}) {
  const parts = Array(40).fill('0');
  const fields = {
    0: '200',
    1: 'Apple Inc.',
    2: 'AAPL.OQ',
    3: '338.65',
    4: '341.43',
    5: '341.42',
    30: '2026-12-11 16:00:02',
    31: '-2.78',
    32: '-0.81',
    33: '342.35',
    34: '338.15',
    35: 'USD',
    ...overrides
  };
  for (const [index, value] of Object.entries(fields)) parts[Number(index)] = value;
  return `v_${code}="${parts.join('~')}";`;
}

function responseFor(text, status = 200) {
  return new Response(new TextEncoder().encode(text), {
    status,
    headers: { 'Content-Type': 'text/plain; charset=GBK' }
  });
}

test('quote symbols resolve to provider market codes', () => {
  assert.deepEqual(resolveQuoteRequest('aapl'), { symbol: 'AAPL', market: 'US', code: 'usAAPL' });
  assert.deepEqual(resolveQuoteRequest('BRK.B'), { symbol: 'BRK.B', market: 'US', code: 'usBRK.B' });
  assert.deepEqual(resolveQuoteRequest('3690'), { symbol: '3690', market: 'HK', code: 'hk03690' });
  assert.deepEqual(resolveQuoteRequest('0700.HK'), { symbol: '0700', market: 'HK', code: 'hk00700' });
  assert.deepEqual(resolveQuoteRequest('600000'), { symbol: '600000', market: 'SH', code: 'sh600000' });
  assert.deepEqual(resolveQuoteRequest('000001'), { symbol: '000001', market: 'SZ', code: 'sz000001' });
  assert.deepEqual(resolveQuoteRequest('830799'), { symbol: '830799', market: 'BJ', code: 'bj830799' });
  assert.deepEqual(resolveQuoteRequest('AAPL.US'), { symbol: 'AAPL', market: 'US', code: 'usAAPL' });
  assert.throws(() => resolveQuoteRequest('AAPL;DROP'), /symbol must be/);
  assert.throws(() => resolveQuoteRequest(''), /symbol must be/);
});

test('provider text is parsed with an explicit delayed quote timestamp', () => {
  const request = resolveQuoteRequest('AAPL');
  const quote = parseTencentQuote(providerBody('usAAPL'), request);
  assert.equal(quote.ok, true);
  assert.equal(quote.symbol, 'AAPL');
  assert.equal(quote.name, 'Apple Inc.');
  assert.equal(quote.market, 'US');
  assert.equal(quote.currency, 'USD');
  assert.equal(quote.price, 338.65);
  assert.equal(quote.previousClose, 341.43);
  assert.equal(quote.high, 342.35);
  assert.equal(quote.asOf, '2026-12-11 16:00:02');
  assert.equal(quote.asOfIso, '2026-12-11T21:00:02.000Z');
  assert.equal(quote.delayed, true);
  assert.match(quote.delayNote, /delayed/i);
  assert.equal(quote.source, 'tencent');
});

test('unknown or zero-price provider rows produce no quote', () => {
  const request = resolveQuoteRequest('NOPE');
  assert.equal(parseTencentQuote('v_pv_none_match="1";', request), null);
  assert.equal(parseTencentQuote(providerBody('usNOPE', { 3: '0.00' }), request), null);
});

test('quote endpoint returns parsed data and caches repeated symbols', async () => {
  const calls = [];
  const app = createAppServer({
    quoteFetch: async (url) => {
      calls.push(url);
      return responseFor(providerBody('usAAPL'));
    }
  });
  const port = await listen(app);
  try {
    const first = await fetch(`http://127.0.0.1:${port}/api/quote?symbol=aapl`);
    assert.equal(first.status, 200);
    const quote = await first.json();
    assert.equal(quote.ok, true);
    assert.equal(quote.symbol, 'AAPL');
    assert.equal(quote.price, 338.65);
    assert.equal(quote.delayed, true);
    assert.equal(quote.asOfIso, '2026-12-11T21:00:02.000Z');
    assert.ok(Number.isFinite(quote.ageSeconds));
    assert.ok(quote.ageSeconds >= 0);
    assert.ok(quote.servedAt);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /qt\.gtimg\.cn\/q=usAAPL/);

    const second = await fetch(`http://127.0.0.1:${port}/api/quote?symbol=AAPL`);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).price, 338.65);
    assert.equal(calls.length, 1);
  } finally {
    await close(app);
  }
});

test('quote endpoint rejects invalid, unknown, cross-origin and non-GET requests', async () => {
  const calls = [];
  const app = createAppServer({
    quoteFetch: async (url) => {
      calls.push(url);
      return responseFor('v_pv_none_match="1";');
    }
  });
  const port = await listen(app);
  const base = `http://127.0.0.1:${port}`;
  try {
    const invalid = await fetch(`${base}/api/quote?symbol=AAPL%3BDROP`);
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error.message, /symbol must be/);

    const missing = await fetch(`${base}/api/quote`);
    assert.equal(missing.status, 400);

    const unknown = await fetch(`${base}/api/quote?symbol=NOPE`);
    assert.equal(unknown.status, 404);
    assert.match((await unknown.json()).error.message, /Unknown symbol/);

    const crossOrigin = await fetch(`${base}/api/quote?symbol=AAPL`, {
      headers: { Origin: 'https://evil.example' }
    });
    assert.equal(crossOrigin.status, 403);
    assert.equal(calls.length, 1);

    const post = await fetch(`${base}/api/quote?symbol=AAPL`, { method: 'POST' });
    assert.equal(post.status, 405);
  } finally {
    await close(app);
  }
});

test('quote endpoint surfaces provider failures', async () => {
  const app = createAppServer({
    quoteFetch: async () => responseFor('upstream unavailable', 503)
  });
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/quote?symbol=AAPL`);
    assert.equal(response.status, 502);
    assert.match((await response.json()).error.message, /Quote provider returned HTTP 503/);
  } finally {
    await close(app);
  }
});
