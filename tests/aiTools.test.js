import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIbkrReport } from '../src/parser.js';
import {
  AI_TOOL_DEFINITIONS,
  COMPANY_FILINGS_TOOL,
  DEFAULT_SOURCES,
  FETCH_URL_TOOL,
  FILING_SOURCES,
  REGIONAL_SOURCES,
  SEARCH_SOURCES_TOOL,
  SOURCE_CATALOG,
  buildAiToolDefinitions,
  executeAiTool
} from '../src/aiTools.js';
import { chineseReport, completeReport } from './fixtures.js';

const report = parseIbkrReport(completeReport);
const chinese = parseIbkrReport(chineseReport);
const sample = parseIbkrReport(readFileSync(new URL('../samples/ibkr-sample-demo.csv', import.meta.url), 'utf8'));

const dividends = 'Dividends,Header,Currency,Date,Description,Amount\n'
  + 'Dividends,Data,USD,2026-01-05,ABC(US0000000000) Cash Dividend USD 1 per Share,10\n';
const reportWithDividends = parseIbkrReport(completeReport + dividends);

test('tool definitions cover the read-only query surface', () => {
  const names = AI_TOOL_DEFINITIONS.map((tool) => tool.function.name);
  assert.deepEqual(names, [
    'list_positions',
    'get_position',
    'get_instrument',
    'get_quote',
    'rank_pl_by_symbol',
    'list_closed_positions',
    'list_trades',
    'get_monthly',
    'get_daily',
    'list_dividends',
    'list_cash_items',
    'get_nav_change',
    'get_allocation',
    'get_exchange_rates',
    'list_section_rows',
    'get_data_coverage'
  ]);
  for (const tool of AI_TOOL_DEFINITIONS) {
    assert.equal(tool.type, 'function');
    assert.ok(tool.function.description);
    assert.equal(tool.function.parameters.type, 'object');
  }
});

test('positions can be filtered, sorted and weighted', () => {
  const { result, summary } = executeAiTool('list_positions', {}, report);
  assert.equal(result.total, 1);
  assert.equal(result.returned, 1);
  assert.equal(result.hasMore, false);
  assert.equal(result.positions[0].symbol, 'ABC');
  assert.equal(result.positions[0].valueBase, 1100);
  assert.equal(result.positions[0].weightPct, 55);
  assert.match(summary, /list_positions\(1\)/);

  const empty = executeAiTool('list_positions', { symbol: 'NOPE' }, report);
  assert.equal(empty.result.total, 0);
  const options = executeAiTool('list_positions', { assetCategory: 'Options' }, report);
  assert.equal(options.result.total, 0);
});

test('single position lookup reports missing symbols explicitly', () => {
  const found = executeAiTool('get_position', { symbol: 'abc' }, report);
  assert.equal(found.result.found, true);
  assert.equal(found.result.position.symbol, 'ABC');
  assert.equal(found.result.position.dilutedUnitCost, 98.2);

  const missing = executeAiTool('get_position', { symbol: 'NOPE' }, report);
  assert.equal(missing.result.found, false);
  assert.match(missing.summary, /not found/);
});

test('instrument detail aggregates metadata, position, trades and a delayed statement price', () => {
  const { result, summary } = executeAiTool('get_instrument', { symbol: 'nvda' }, sample);
  assert.equal(result.found, true);
  assert.equal(result.symbol, 'NVDA');
  assert.equal(result.instrument.description, 'NVIDIA CORP');
  assert.equal(result.instrument.exchange, 'NASDAQ');
  assert.equal(result.instrument.multiplier, 1);
  assert.equal(result.position.symbol, 'NVDA');
  assert.equal(result.position.valueBase, 24435);
  assert.equal(result.trades.count, 2);
  assert.equal(result.trades.buys + result.trades.sells, result.trades.count);
  assert.equal(result.price.value, 135.75);
  assert.equal(result.price.currency, 'USD');
  assert.equal(result.price.source, 'statement');
  assert.equal(result.price.delayed, true);
  assert.match(result.price.note, /not a live quote/i);
  assert.match(result.price.asOf, /2026/);
  assert.deepEqual(result.warnings, []);
  assert.match(summary, /get_instrument\(NVDA\)/);
});

test('instrument detail falls back to the mark-to-market price for closed symbols', () => {
  const { result } = executeAiTool('get_instrument', { symbol: 'AVGO' }, sample);
  assert.equal(result.found, true);
  assert.equal(result.position, null);
  assert.equal(result.realized.count, 1);
  assert.equal(result.realized.realizedPLBase, 420.3);
  assert.equal(result.price.value, 252.4);
  assert.equal(result.price.delayed, true);
});

test('instrument detail reports missing symbols and merges dividends', () => {
  const missing = executeAiTool('get_instrument', { symbol: 'NOPE' }, sample);
  assert.equal(missing.result.found, false);

  const fi = 'Financial Instrument Information,Header,Asset Category,Symbol,Description,Underlying,Listing Exch,Multiplier,Type\n'
    + 'Financial Instrument Information,Data,Stocks,ABC,ABC CORP,ABC,NASDAQ,1,COMMON\n';
  const withDividend = parseIbkrReport(completeReport + fi
    + 'Dividends,Header,Currency,Date,Description,Amount\n'
    + 'Dividends,Data,USD,2026-01-05,ABC(US0000000000) Cash Dividend USD 1 per Share,10\n');
  const { result } = executeAiTool('get_instrument', { symbol: 'abc' }, withDividend);
  assert.equal(result.instrument.description, 'ABC CORP');
  assert.equal(result.dividends.totalBase, 10);
  assert.equal(result.dividends.paymentCount, 1);
  assert.equal(result.dividends.lastDate, '2026-01-05');
});

test('quote tool returns the provider timestamp and delay disclosure', async () => {
  let requested = null;
  const { result, summary } = await executeAiTool('get_quote', { symbol: 'AAPL' }, sample, {
    fetchQuote: async (symbol) => {
      requested = symbol;
      return {
        ok: true,
        symbol: 'AAPL',
        name: 'Apple Inc.',
        market: 'US',
        currency: 'USD',
        price: 338.65,
        asOf: '2026-12-11 16:00:02',
        asOfIso: '2026-12-11T21:00:02.000Z',
        delayed: true,
        delayNote: 'Quote data may be delayed.',
        source: 'tencent'
      };
    }
  });
  assert.equal(requested, 'AAPL');
  assert.equal(result.available, true);
  assert.equal(result.price, 338.65);
  assert.equal(result.currency, 'USD');
  assert.equal(result.asOf, '2026-12-11 16:00:02');
  assert.equal(result.delayed, true);
  assert.match(result.delayNote, /delayed/i);
  assert.match(summary, /338\.65 USD/);
  assert.match(summary, /delayed/);
});

test('quote tool explains when the local quote proxy is unavailable', async () => {
  const unavailable = await executeAiTool('get_quote', { symbol: 'AAPL' }, sample);
  assert.equal(unavailable.result.available, false);
  assert.equal(unavailable.result.reason, 'quoteProxyUnavailable');
  assert.match(unavailable.result.note, /npm run serve/);

  const forwarded = await executeAiTool('get_quote', { symbol: 'NOPE' }, sample, {
    fetchQuote: async () => {
      const error = new Error('Unknown symbol: NOPE');
      error.code = 'symbolNotFound';
      throw error;
    }
  });
  assert.equal(forwarded.result.available, false);
  assert.equal(forwarded.result.reason, 'symbolNotFound');
  assert.match(forwarded.summary, /unavailable/);
});

test('external tools stay opt-in and are only advertised when enabled', () => {
  assert.equal(buildAiToolDefinitions().length, AI_TOOL_DEFINITIONS.length);
  assert.ok(!AI_TOOL_DEFINITIONS.some((tool) => tool.function.name === 'fetch_url'));
  const withFetch = buildAiToolDefinitions({ fetchUrl: true });
  assert.equal(withFetch.length, AI_TOOL_DEFINITIONS.length + 1);
  assert.equal(withFetch.at(-1), FETCH_URL_TOOL);

  const withSources = buildAiToolDefinitions({ fetchUrl: true, searchSources: true });
  assert.equal(withSources.length, AI_TOOL_DEFINITIONS.length + 2);
  assert.deepEqual(withSources.slice(-2), [FETCH_URL_TOOL, SEARCH_SOURCES_TOOL]);
  assert.equal(FETCH_URL_TOOL.function.name, 'fetch_url');
  assert.equal(SEARCH_SOURCES_TOOL.function.name, 'search_sources');
  assert.deepEqual(FETCH_URL_TOOL.function.parameters.required, ['url']);
  assert.equal(SEARCH_SOURCES_TOOL.function.parameters.required, undefined);

  const full = buildAiToolDefinitions({ fetchUrl: true, searchSources: true, companyFilings: true });
  assert.equal(full.length, AI_TOOL_DEFINITIONS.length + 3);
  assert.deepEqual(full.slice(-3), [FETCH_URL_TOOL, SEARCH_SOURCES_TOOL, COMPANY_FILINGS_TOOL]);
  assert.equal(COMPANY_FILINGS_TOOL.function.name, 'get_company_filings');
  assert.deepEqual(COMPANY_FILINGS_TOOL.function.parameters.required, ['symbol']);
  assert.equal(SOURCE_CATALOG.length, DEFAULT_SOURCES.length + REGIONAL_SOURCES.length + FILING_SOURCES.length);
  assert.ok(REGIONAL_SOURCES.some((source) => source.id === 'hkex-news'));
  assert.ok(REGIONAL_SOURCES.some((source) => source.id === 'china-nbs'));
  assert.ok(FILING_SOURCES.some((source) => source.id === 'hkex-announcements'));
  assert.ok(FILING_SOURCES.some((source) => source.id === 'sec-8k'));
});

test('fetch_url returns readable text and explains disabled or failed fetches', async () => {
  let requested = null;
  const fetched = await executeAiTool('fetch_url', { url: 'https://example.com/article' }, sample, {
    externalEnabled: true,
    fetchUrl: async (url) => {
      requested = url;
      return { ok: true, url, title: 'Article', text: 'Body text', truncated: false };
    }
  });
  assert.equal(requested, 'https://example.com/article');
  assert.equal(fetched.result.available, true);
  assert.equal(fetched.result.text, 'Body text');
  assert.match(fetched.summary, /fetch_url\(example\.com: 9 chars\)/);

  const disabled = await executeAiTool('fetch_url', { url: 'https://example.com' }, sample);
  assert.equal(disabled.result.available, false);
  assert.equal(disabled.result.reason, 'externalToolsUnavailable');

  const rejected = await executeAiTool('fetch_url', { url: 'https://example.com' }, sample, {
    externalEnabled: true,
    fetchUrl: async () => {
      const error = new Error('url must point to a public host');
      error.code = 'fetchRejected';
      throw error;
    }
  });
  assert.equal(rejected.result.available, false);
  assert.equal(rejected.result.reason, 'fetchRejected');
  await assert.rejects(() => executeAiTool('fetch_url', { url: 'file:///etc/passwd' }, sample), /http or https/);
});

test('search_sources filters selected feeds by keywords, recency and limits', async () => {
  const now = new Date();
  const recent = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const calls = [];
  const executed = await executeAiTool('search_sources', {
    query: 'NVIDIA earnings',
    maxResults: 99,
    recency: 'week',
    sources: ['https://a.example/feed', 'https://b.example/feed', 'https://c.example/feed']
  }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      calls.push(url);
      if (url.includes('b.example')) {
        return {
          ok: true,
          items: [
            { title: 'NVIDIA earnings beat', summary: 'Strong results', url: 'https://news.example/1', publishedAt: recent, source: 'B' },
            { title: 'NVIDIA earnings beat', summary: 'Duplicate', url: 'https://news.example/1', publishedAt: recent, source: 'B' }
          ]
        };
      }
      if (url.includes('c.example')) throw new Error('source offline');
      return {
        ok: true,
        items: [
          { title: 'NVIDIA earnings', summary: 'Old story', url: 'https://news.example/old', publishedAt: '2020-01-01T00:00:00Z', source: 'A' },
          { title: 'Other news', summary: 'Unrelated text', url: 'https://news.example/2', publishedAt: recent, source: 'A' }
        ]
      };
    }
  });

  assert.equal(calls.length, 3);
  assert.equal(executed.result.available, true);
  assert.equal(executed.result.results.length, 1);
  assert.equal(executed.result.results[0].url, 'https://news.example/1');
  assert.equal(executed.result.warnings.length, 1);
  assert.match(executed.result.warnings[0].error, /offline/);
  assert.match(executed.summary, /search_sources\(NVIDIA earnings: 1\)/);
});

test('search_sources defaults to the built-in catalog and accepts ids or public URLs', async () => {
  const catalogCalls = [];
  const byDefault = await executeAiTool('search_sources', { query: 'rates' }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      catalogCalls.push(url);
      return { ok: true, items: [] };
    }
  });
  assert.equal(byDefault.result.available, true);
  assert.deepEqual(catalogCalls, DEFAULT_SOURCES.map((source) => source.url));
  assert.deepEqual(byDefault.result.sources, DEFAULT_SOURCES.map((source) => source.url));

  const selectedCalls = [];
  const selected = await executeAiTool('search_sources', {
    query: 'rates',
    sources: ['cnbc-top', 'https://custom.example/feed.xml', 'not-a-source']
  }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      selectedCalls.push(url);
      return { ok: true, items: [] };
    }
  });
  assert.equal(selected.result.available, true);
  assert.deepEqual(selectedCalls, [DEFAULT_SOURCES[0].url, 'https://custom.example/feed.xml']);
  assert.deepEqual(selected.result.sources, [DEFAULT_SOURCES[0].url, 'https://custom.example/feed.xml']);

  const disabled = await executeAiTool('search_sources', { query: 'news' }, sample);
  assert.equal(disabled.result.available, false);
  assert.equal(disabled.result.reason, 'externalSourcesUnavailable');

  const invalid = await executeAiTool('search_sources', { query: 'news', sources: ['nope'] }, sample, {
    externalEnabled: true,
    fetchFeed: async () => ({ ok: true, items: [] })
  });
  assert.equal(invalid.result.available, false);
  assert.equal(invalid.result.reason, 'invalidSources');

  const failed = await executeAiTool('search_sources', { query: 'news' }, sample, {
    externalEnabled: true,
    fetchFeed: async () => {
      throw new Error('feed timeout');
    }
  });
  assert.equal(failed.result.available, false);
  assert.equal(failed.result.reason, 'sourcesUnavailable');
  assert.match(failed.result.note, /feed timeout/);

  const latest = await executeAiTool('search_sources', {}, sample, {
    externalEnabled: true,
    fetchFeed: async () => ({ ok: true, items: [] })
  });
  assert.equal(latest.result.available, true);
  assert.deepEqual(latest.result.sources, DEFAULT_SOURCES.map((source) => source.url));

  const regionalCalls = [];
  const regional = await executeAiTool('search_sources', {
    sources: ['hkex-news', 'china-nbs', 'hkex-announcements']
  }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      regionalCalls.push(url);
      return { ok: true, items: [] };
    }
  });
  assert.equal(regional.result.available, true);
  assert.deepEqual(regionalCalls, [
    REGIONAL_SOURCES.find((source) => source.id === 'hkex-news').url,
    REGIONAL_SOURCES.find((source) => source.id === 'china-nbs').url,
    FILING_SOURCES.find((source) => source.id === 'hkex-announcements').url
  ]);
});

test('search_sources builds per-symbol news feeds for US, HK and A-share tickers', async () => {
  const calls = [];
  const executed = await executeAiTool('search_sources', {
    symbols: ['GOOG', '3690.HK', '0700.HK', '600519.SS']
  }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      calls.push(url);
      return { ok: true, items: [] };
    }
  });

  assert.equal(executed.result.available, true);
  assert.deepEqual(executed.result.symbols, ['GOOG', '3690.HK', '0700.HK', '600519.SS']);
  assert.deepEqual(calls, [
    'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GOOG&region=US&lang=en-US',
    'https://seekingalpha.com/api/sa/combined/GOOG.xml',
    'https://feeds.finance.yahoo.com/rss/2.0/headline?s=3690.HK&region=US&lang=en-US',
    'https://feeds.finance.yahoo.com/rss/2.0/headline?s=0700.HK&region=US&lang=en-US',
    'https://feeds.finance.yahoo.com/rss/2.0/headline?s=600519.SS&region=US&lang=en-US'
  ]);
  assert.match(executed.summary, /search_sources\(GOOG, 3690\.HK, 0700\.HK, 600519\.SS: 0\)/);

  const combined = await executeAiTool('search_sources', {
    symbols: ['GOOG'],
    sources: ['fed-monetary']
  }, sample, {
    externalEnabled: true,
    fetchFeed: async () => ({ ok: true, items: [] })
  });
  assert.deepEqual(combined.result.sources, [
    'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GOOG&region=US&lang=en-US',
    'https://seekingalpha.com/api/sa/combined/GOOG.xml',
    DEFAULT_SOURCES.find((source) => source.id === 'fed-monetary').url
  ]);

  const invalid = await executeAiTool('search_sources', { symbols: ['<<<'] }, sample, {
    externalEnabled: true,
    fetchFeed: async () => ({ ok: true, items: [] })
  });
  assert.equal(invalid.result.available, false);
  assert.equal(invalid.result.reason, 'invalidSources');
});

test('get_company_filings queries SEC EDGAR and rejects non-US tickers', async () => {
  const calls = [];
  const executed = await executeAiTool('get_company_filings', {
    symbol: 'tsm',
    form: '6-K',
    limit: 33
  }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      calls.push(url);
      return {
        ok: true,
        title: 'EDGAR',
        items: [
          { title: '6-K filing', url: 'https://sec.example/1', publishedAt: '2026-12-01', summary: 'Filing text' },
          { title: '6-K filing 2', url: 'https://sec.example/2', publishedAt: '2026-11-01', summary: 'Filing text' }
        ]
      };
    }
  });

  assert.equal(executed.result.available, true);
  assert.equal(executed.result.symbol, 'TSM');
  assert.equal(executed.result.form, '6-K');
  assert.equal(executed.result.filings.length, 2);
  assert.match(calls[0], /browse-edgar\?action=getcompany&CIK=TSM&type=6-K/);
  assert.match(calls[0], /count=20&output=atom$/);
  assert.match(executed.summary, /get_company_filings\(TSM: 2\)/);

  const smallCalls = [];
  await executeAiTool('get_company_filings', { symbol: 'AAPL', limit: 3 }, sample, {
    externalEnabled: true,
    fetchFeed: async (url) => {
      smallCalls.push(url);
      return { ok: true, items: [] };
    }
  });
  assert.match(smallCalls[0], /count=10&output=atom$/);

  const hk = await executeAiTool('get_company_filings', { symbol: '0700.HK' }, sample, {
    externalEnabled: true,
    fetchFeed: async () => {
      throw new Error('should not be called');
    }
  });
  assert.equal(hk.result.available, false);
  assert.equal(hk.result.reason, 'filingsNotSupported');

  const disabled = await executeAiTool('get_company_filings', { symbol: 'AAPL' }, sample);
  assert.equal(disabled.result.available, false);
  assert.equal(disabled.result.reason, 'externalToolsUnavailable');

  const failed = await executeAiTool('get_company_filings', { symbol: 'AAPL' }, sample, {
    externalEnabled: true,
    fetchFeed: async () => {
      const error = new Error('SEC unavailable');
      error.code = 'feedFailed';
      throw error;
    }
  });
  assert.equal(failed.result.available, false);
  assert.equal(failed.result.reason, 'feedFailed');
  await assert.rejects(() => executeAiTool('get_company_filings', {}, sample), /symbol is required/);
});

test('P/L contributions can be ranked by symbol in one call', () => {
  const { result, summary } = executeAiTool('rank_pl_by_symbol', {}, report);
  assert.equal(result.metric, 'total');
  assert.equal(result.total, 1);
  assert.deepEqual(result.symbols[0], {
    symbol: 'ABC',
    realizedPLBase: 18,
    unrealizedPLBase: 100,
    totalPLBase: 118
  });
  assert.match(summary, /rank_pl_by_symbol\(1\)/);

  const realized = executeAiTool('rank_pl_by_symbol', { metric: 'realized', limit: 5 }, report);
  assert.equal(realized.result.symbols[0].realizedPLBase, 18);

  const limited = executeAiTool('rank_pl_by_symbol', { limit: 1 }, report);
  assert.equal(limited.result.returned, 1);
  assert.equal(limited.result.hasMore, false);
});

test('trades support symbol, side and date filters with totals over all matches', () => {
  const all = executeAiTool('list_trades', {}, report);
  assert.equal(all.result.total, 3);
  assert.equal(all.result.totals.realizedPLBase, 18);

  const sold = executeAiTool('list_trades', { symbol: 'ABC', side: 'Sell' }, report);
  assert.equal(sold.result.total, 1);
  assert.equal(sold.result.trades[0].side, 'Sell');
  assert.equal(sold.result.trades[0].realizedPLBase, 18);

  const jan3 = executeAiTool('list_trades', { from: '2026-01-03', to: '2026-01-03' }, report);
  assert.equal(jan3.result.total, 2);

  const limited = executeAiTool('list_trades', { limit: 1 }, report);
  assert.equal(limited.result.returned, 1);
  assert.equal(limited.result.hasMore, true);
  assert.equal(limited.result.totals.realizedPLBase, 18);
});

test('monthly and daily series honour date ranges', () => {
  const monthly = executeAiTool('get_monthly', {}, report);
  assert.equal(monthly.result.total, 1);
  assert.equal(monthly.result.months[0].month, '2026-01');
  assert.equal(monthly.result.months[0].stocksPL, 18);

  const february = executeAiTool('get_monthly', { from: '2026-02' }, report);
  assert.equal(february.result.total, 0);

  const daily = executeAiTool('get_daily', {}, report);
  assert.equal(daily.result.total, 2);
  assert.equal(daily.result.days[0].date, '2026-01-02');

  const limited = executeAiTool('get_daily', { limit: 1 }, report);
  assert.equal(limited.result.returned, 1);
  assert.equal(limited.result.hasMore, true);
});

test('dividend income is aggregated by symbol', () => {
  const empty = executeAiTool('list_dividends', {}, report);
  assert.equal(empty.result.count, 0);
  assert.equal(empty.result.totalBase, 0);

  const { result, summary } = executeAiTool('list_dividends', {}, reportWithDividends);
  assert.equal(result.totalBase, 10);
  assert.deepEqual(result.symbols, [{ symbol: 'ABC', amountBase: 10 }]);
  assert.match(summary, /list_dividends\(1\)/);
});

test('closed positions expose realized P/L and close dates', () => {
  const { result, summary } = executeAiTool('list_closed_positions', {}, report);
  assert.equal(result.total, 1);
  assert.equal(result.realizedPLTotal, 18);
  assert.equal(result.closedPositions[0].symbol, 'ABC');
  assert.equal(result.closedPositions[0].realizedPL, 18);
  assert.match(summary, /list_closed_positions\(1\)/);
});

test('dividends include individual payment rows', () => {
  const { result } = executeAiTool('list_dividends', {}, reportWithDividends);
  assert.equal(result.symbols[0].amountBase, 10);
  assert.equal(result.paymentCount, 1);
  assert.deepEqual(result.payments[0], {
    date: '2026-01-05',
    month: '2026-01',
    symbol: 'ABC',
    currency: 'USD',
    description: 'ABC(US0000000000) Cash Dividend USD 1 per Share',
    amount: 10,
    amountBase: 10
  });

  const february = executeAiTool('list_dividends', { from: '2026-02' }, reportWithDividends);
  assert.equal(february.result.paymentCount, 0);
});

test('cash items expose interest, fees, tax, deposits and SYEP rows', () => {
  const all = executeAiTool('list_cash_items', {}, chinese);
  assert.ok(all.result.total >= 3);
  const categories = new Set(all.result.items.map((item) => item.category));
  assert.ok(categories.has('fees'));
  assert.ok(categories.has('interest'));
  assert.ok(categories.has('syep'));

  const fees = executeAiTool('list_cash_items', { category: 'fees' }, chinese);
  assert.equal(fees.result.total, 1);
  assert.equal(fees.result.items[0].amountBase, -0.04);
  assert.equal(fees.result.totalsByCategoryBase.fees, -0.04);

  assert.throws(() => executeAiTool('list_cash_items', { category: 'unknown' }, chinese), /category must be one of/);
});

test('NAV change, allocation and exchange rates are queryable', () => {
  const navChange = executeAiTool('get_nav_change', {}, chinese).result;
  assert.equal(navChange.currency, 'USD');
  assert.equal(navChange.changes.find((row) => row.key === 'startingValue').value, 1000);
  assert.equal(navChange.changes.find((row) => row.key === 'endingValue').value, 2000);

  const allocation = executeAiTool('get_allocation', {}, report).result;
  assert.equal(allocation.assetAllocation[0].name, 'Stocks');
  assert.equal(allocation.assetAllocation[0].weightPct, 100);
  assert.equal(allocation.currencyExposure[0].currency, 'USD');

  const rates = executeAiTool('get_exchange_rates', {}, report).result;
  assert.deepEqual(rates.rates, [{ currency: 'HKD', rate: 0.128 }]);
});

test('unstructured sections are queryable by name', () => {
  const { result, summary } = executeAiTool('list_section_rows', { section: 'Mark-to-Market Performance Summary' }, chinese);
  assert.equal(result.total, 1);
  assert.ok(Object.values(result.rows[0]).includes('HKD'));
  assert.match(summary, /list_section_rows/);

  const unknown = (() => {
    try {
      return executeAiTool('list_section_rows', { section: 'Nope' }, chinese);
    } catch (error) {
      return error.message;
    }
  })();
  assert.match(unknown, /Unknown section/);
  assert.match(unknown, /Mark-to-Market Performance Summary/);
});

test('coverage exposes parsed sections and data counts', () => {
  const { result } = executeAiTool('get_data_coverage', {}, report);
  assert.equal(result.counts.positions, 1);
  assert.equal(result.counts.trades, 3);
  assert.equal(result.counts.monthlyRows, 1);
  assert.ok(result.sections.some((section) => section.name === 'Open Positions'));
});

test('invalid tools, missing data and malformed arguments are rejected', () => {
  assert.throws(() => executeAiTool('drop_table', {}, report), /Unknown tool/);
  assert.throws(() => executeAiTool('list_positions', {}, null), /No report is loaded/);
  assert.throws(() => executeAiTool('list_trades', { from: 'last week' }, report), /YYYY-MM/);
  assert.throws(() => executeAiTool('list_positions', { symbol: 42 }, report), /symbol must be a string/);
});

test('limits are clamped to a bounded row count', () => {
  const { result } = executeAiTool('list_trades', { limit: 99999 }, report);
  assert.equal(result.returned, 3);
});

test('oversized results are truncated to a bounded payload', () => {
  const tradeDetails = Array.from({ length: 200 }, (_, index) => ({
    date: '2026-01-02',
    dateTime: `2026-01-02T00:00:${String(index).padStart(2, '0')}.000Z`,
    month: '2026-01',
    symbol: `VERYLONGSYMBOL${index}`,
    assetCategory: 'Stocks',
    side: 'Buy',
    quantity: 1,
    price: 100,
    currency: 'USD',
    proceeds: -100,
    commission: -1,
    realizedPL: 0,
    baseRealizedPL: 0,
    baseCommission: -1,
    baseGrossValue: 100
  }));
  const { result } = executeAiTool('list_trades', { limit: 200 }, { baseCurrency: 'USD', tradeDetails });
  assert.equal(result.truncated, true);
  assert.equal(result.hasMore, true);
  assert.ok(result.returned < 200);
  assert.ok(JSON.stringify(result).length <= 24000);
});
