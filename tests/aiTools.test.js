import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseIbkrReport } from '../src/parser.js';
import { AI_TOOL_DEFINITIONS, executeAiTool } from '../src/aiTools.js';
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
