import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseIbkrReport, parseIbkrReports } from '../src/parser.js';
import { isChineseIbkrReport } from '../src/reportLanguage.js';
import { decodeReportFile } from '../src/encoding.js';
import { translate } from '../src/i18n.js';
import { buildAnalysisSummary, buildChatMessages, estimateTokens, renderAssistantMarkdown, streamChatCompletion, stripToolCallMarkup } from '../src/ai.js';
import { computeHoldingsChanges, normalizeCik } from '../src/institutions.js';
import { etfAliasZh, institutionAliasZh, resolveInstitutionQuery, securityAliasZh } from '../src/aliases.js';
import { account, stockRoundTrip, rates, forex, completeReport, chineseReport } from './fixtures.js';
import { january, february } from './merge-fixtures.js';

// Exercise the actual render functions without adding a DOM dependency.
// Browser checks cover real event handling and layout separately.
function appHarness(language = 'en') {
  const root = { innerHTML: '' };
  const document = {
    documentElement: { dataset: {}, lang: '' },
    querySelector: selector => selector === '#app' ? root : null,
    querySelectorAll: () => []
  };
  const sandbox = vm.createContext({
    document, URLSearchParams, Intl,
    window: { location: { search: '' } },
    localStorage: { getItem: key => key === 'ibkr-analytics-language' ? language : null, setItem() {} },
    requestAnimationFrame() {},
    Image: class { set src(value) { this.onload(); } },
    parseIbkrReport, parseIbkrReports, isChineseIbkrReport, decodeReportFile, translate,
    buildAnalysisSummary, buildChatMessages, estimateTokens, renderAssistantMarkdown, streamChatCompletion, stripToolCallMarkup,
    computeHoldingsChanges, normalizeCik,
    etfAliasZh, institutionAliasZh, resolveInstitutionQuery, securityAliasZh
  });
  const source = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8').replace(/^import .+;\r?$/gm, '');
  vm.runInContext(source, sandbox);
  const api = vm.runInContext('({ state, render, parseText, importSources, readFiles, removeStatement, resetReport, applyLanguage, drawShareImage, formatMoney, formatPercent, signedMoney, safePercent, displayError, displayWarning, renderPositionsTable, renderDailyTradeTable, renderRealizedTrades, renderSettingsPage, renderSecurityPage })', sandbox);
  return { ...api, root };
}

function assertEnglish(html) {
  const withoutLanguageButton = html.replace(/<button[^>]*data-language="zh"[^>]*>中<\/button>/g, '');
  assert.doesNotMatch(withoutLanguageButton, /\p{Script=Han}/u);
}

test('multiple file import, append, removal and reset update the real dashboard state', async () => {
  const app = appHarness();
  assert.match(app.root.innerHTML, /type="file" multiple/);
  const file = (text, name) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer });
  await app.readFiles([file(february, 'feb.csv'), file(january, 'jan.csv')]);
  assert.equal(app.state.data.mergeInfo.statementCount, 2);
  assert.equal(app.state.data.nav.total, 3000);
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /Add statements/);
  app.removeStatement(app.state.sources.findIndex(source => source.name === 'feb.csv'));
  assert.equal(app.state.data.nav.total, 2000);
  assert.equal(app.state.sources.length, 1);
  await app.readFiles([file(february, 'feb.csv')], true);
  assert.equal(app.state.data.tradeSummary.orderCount, 2);
  await app.readFiles([file(january, 'same.csv')], true);
  assert.equal(app.state.sources.length, 2);
  assert.match(app.root.innerHTML, /Skipped duplicate statements/);
  app.resetReport();
  assert.equal(app.state.data, null);
  assert.equal(app.state.sources.length, 0);
});

test('failed append preserves existing data and displays localized merge errors', () => {
  const app = appHarness();
  app.parseText(january, 'jan.csv');
  const original = app.state.data;
  app.importSources([{ text: february.replace('Account,U123', 'Account,U456'), name: '<bad>.csv' }], true);
  assert.equal(app.state.data, original);
  assert.equal(app.state.sources.length, 1);
  assert.match(app.root.innerHTML, /same account/);
  assertEnglish(app.root.innerHTML);
  app.state.language = 'zh';
  app.render();
  assert.match(app.root.innerHTML, /只能合并同一账户/);
  for (const code of ['mergeMissingAccount', 'mergeCurrencyMismatch', 'mergeInvalidPeriod', 'mergeOverlappingPeriods', 'mergeDateOutsidePeriod']) {
    app.state.language = 'en';
    assert.doesNotMatch(app.displayError({ code }), /\p{Script=Han}/u);
  }
});

test('same filenames remain individually removable and source names are escaped', () => {
  const app = appHarness();
  app.importSources([{ text: january, name: '<img>.csv' }, { text: february, name: '<img>.csv' }]);
  assert.equal(app.state.sources[1].name, '<img>.csv (2)');
  assert.match(app.root.innerHTML, /&lt;img&gt;\.csv/);
  assert.doesNotMatch(app.root.innerHTML, /<img>\.csv/);
  app.removeStatement(1);
  assert.equal(app.state.data.nav.total, 2000);
});

test('merged reports render in all tabs and share controls with localized warnings', () => {
  const app = appHarness();
  app.importSources([{ text: january, name: 'jan.csv' }, { text: february, name: 'feb.csv' }]);
  for (const tab of ['overview', 'performance', 'positions', 'daily', 'data']) {
    app.state.activeTab = tab;
    app.render();
    assertEnglish(app.root.innerHTML);
    assert.match(app.root.innerHTML, /2026-01-01 - 2026-02-28/);
  }
  app.state.shareOpen = true;
  app.render();
  assertEnglish(app.root.innerHTML);
  app.state.shareOpen = false;
  app.importSources([{ text: january, name: 'jan.csv' }, {
    text: february.replace('February 2026', 'March 2026').replaceAll('2026-02-10', '2026-03-10'), name: 'mar.csv'
  }]);
  app.state.activeTab = 'data';
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /There are gaps/);
  assert.match(app.root.innerHTML, /time-weighted return is shown as —/);
});

test('reset cancels a pending import and a failed read leaves append data intact', async () => {
  const app = appHarness();
  let resolve;
  const pending = app.readFiles([{ name: 'jan.csv', arrayBuffer: () => new Promise(done => { resolve = done; }) }]);
  assert.equal(app.state.importing, true);
  app.resetReport();
  resolve(new TextEncoder().encode(january).buffer);
  await pending;
  assert.equal(app.state.data, null);
  app.parseText(january, 'jan.csv');
  const original = app.state.data;
  await app.readFiles([{ name: 'unreadable.csv', arrayBuffer: async () => { throw new Error('failed read'); } }], true);
  assert.equal(app.state.data, original);
  assert.match(app.root.innerHTML, /Unable to read/);
  assert.equal(app.state.importing, false);
});

test('institutions 13F tracker seeds a default watchlist of well-known institutions', () => {
  const app = appHarness('en');
  assert.equal(
    app.state.institutions.watchlist.map((item) => item.cik).join(','),
    '0001067983,0001350694,0001037389,0001423053,0001649339'
  );
});

test('institutions 13F tracker renders watchlist, search and holdings in both languages', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  const current = [
    { issuer: 'APPLE INC', titleOfClass: 'COM', cusip: '037833100', shares: 150, value: 1500, weightPct: 60, putCall: '' },
    { issuer: 'MICROSOFT CORP', titleOfClass: 'COM', cusip: '594918104', shares: 50, value: 1000, weightPct: 40, putCall: '' }
  ];
  const prior = [
    { issuer: 'APPLE INC', titleOfClass: 'COM', cusip: '037833100', shares: 100, value: 1200, weightPct: 75, putCall: '' },
    { issuer: 'NVIDIA CORP', titleOfClass: 'COM', cusip: '67066G104', shares: 20, value: 400, weightPct: 25, putCall: '' }
  ];
  const changes = computeHoldingsChanges(current, prior);
  app.state.activeTab = 'institutions';
  app.state.institutions = {
    subTab: 'holdings',
    query: 'bridgewater',
    searched: true,
    searching: false,
    results: [{ cik: '0001350694', name: 'BRIDGEWATER ASSOCIATES LP' }],
    watchlist: [{ cik: '0001350694', name: 'BRIDGEWATER ASSOCIATES LP' }],
    selectedCik: '0001350694',
    selectedName: 'BRIDGEWATER ASSOCIATES LP',
    filings: [
      { accessionNumber: '0001350694-26-000001', filingDate: '2026-02-10', reportDate: '2025-12-31' },
      { accessionNumber: '0001350694-25-000005', filingDate: '2025-11-10', reportDate: '2025-09-30' }
    ],
    accession: '0001350694-26-000001',
    loading: false,
    error: '',
    holdings: changes.holdings,
    exited: changes.exited,
    summary: { totalValue: 2500, holdingsCount: 2, top10Pct: 100 },
    priorReportDate: '2025-09-30',
    events: [
      {
        form: 'SC 13D',
        filingDate: '2026-02-20',
        accessionNumber: '0001350694-26-000002',
        description: 'SC 13D',
        url: 'https://www.sec.gov/Archives/edgar/data/1350694/000135069426000002/0001350694-26-000002-index.htm',
        detail: { issuer: 'APPLE INC', ticker: 'AAPL', owner: '', classOfSecurities: 'COM', eventDate: '', direction: 'stake', shares: 1234567, sharesAcquired: 0, sharesDisposed: 0, percent: 5.2, transactions: [] },
        detailLoading: false,
        detailError: ''
      },
      {
        form: '4',
        filingDate: '2026-02-15',
        accessionNumber: '0001350694-26-000004',
        description: 'FORM 4',
        url: 'https://www.sec.gov/Archives/edgar/data/1350694/000135069426000004/0001350694-26-000004-index.htm',
        detail: {
          issuer: 'NVIDIA CORP',
          ticker: 'NVDA',
          owner: 'DOE JANE',
          direction: 'mixed',
          shares: 1500,
          sharesAcquired: 500,
          sharesDisposed: 1000,
          transactions: [
            { securityTitle: 'Common Stock', date: '2026-02-14', code: 'P', direction: 'acquired', shares: 500, price: 120.5 },
            { securityTitle: 'Common Stock', date: '2026-02-14', code: 'S', direction: 'disposed', shares: 1000, price: 121 }
          ]
        },
        detailLoading: false,
        detailError: ''
      },
      {
        form: 'SC 13G/A',
        filingDate: '2026-02-12',
        accessionNumber: '0001350694-26-000003',
        description: 'SC 13G/A',
        url: 'https://www.sec.gov/Archives/edgar/data/1350694/000135069426000003/0001350694-26-000003-index.htm'
      }
    ],
    eventsLoading: false
  };
  app.state.etf = {
    fund: 'ARKK',
    loading: false,
    error: '',
    data: {
      fund: 'ARKK',
      name: 'ARK Innovation ETF',
      asOf: '03/27/2026',
      holdings: [
        { company: 'TESLA INC', ticker: 'TSLA', cusip: '88160R101', shares: 1000, value: 250000, weightPct: 83.33 }
      ],
      summary: { totalValue: 250000, holdingsCount: 1, top10Pct: 100 }
    }
  };
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /Institutional Holdings \(13F\)/);
  assert.match(app.root.innerHTML, /Institutional holdings/);
  assert.match(app.root.innerHTML, /Daily ETF holdings/);
  assert.match(app.root.innerHTML, /BRIDGEWATER ASSOCIATES LP/);
  assert.match(app.root.innerHTML, /QoQ shares/);
  assert.match(app.root.innerHTML, /New/);
  assert.match(app.root.innerHTML, /Exited positions/);
  assert.match(app.root.innerHTML, /NVIDIA CORP/);
  assert.match(app.root.innerHTML, /Recent disclosures/);
  assert.match(app.root.innerHTML, /SC 13D/);
  assert.match(app.root.innerHTML, /View filing/);
  assert.match(app.root.innerHTML, /All 3/);
  assert.match(app.root.innerHTML, /Form 4 1/);
  assert.match(app.root.innerHTML, /13D\/13G 2/);
  assert.match(app.root.innerHTML, /Parse all/);
  assert.match(app.root.innerHTML, /event-issuer">APPLE INC</);
  assert.match(app.root.innerHTML, /event-ticker">AAPL</);
  assert.match(app.root.innerHTML, /Stake disclosure/);
  assert.match(app.root.innerHTML, /<em>Owned shares<\/em><strong>1,234,567<\/strong>/);
  assert.match(app.root.innerHTML, /<em>Stake %<\/em><strong>5\.20%<\/strong>/);
  assert.match(app.root.innerHTML, /<em>Category<\/em><strong>COM<\/strong>/);
  assert.match(app.root.innerHTML, /event-direction warning">Mixed/);
  assert.match(app.root.innerHTML, /<em>Acquired<\/em><strong>500<\/strong>/);
  assert.match(app.root.innerHTML, /<em>Disposed<\/em><strong>1,000<\/strong>/);
  assert.match(app.root.innerHTML, /<em>Reporting owner<\/em><strong>DOE JANE<\/strong>/);
  assert.match(app.root.innerHTML, /class="event-item tone-warning"/);
  const nvdaStart = app.root.innerHTML.indexOf('NVIDIA CORP');
  const nvdaHead = app.root.innerHTML.slice(nvdaStart, app.root.innerHTML.indexOf('event-transactions', nvdaStart));
  assert.match(nvdaHead, /event-detail-fields/);
  assert.match(nvdaHead, /<em>Reporting owner<\/em><strong>DOE JANE<\/strong>/);
  assert.match(nvdaHead, /event-direction warning">Mixed/);
  assert.match(app.root.innerHTML, /Transactions/);
  assert.match(app.root.innerHTML, /event-tx-code">P</);
  assert.match(app.root.innerHTML, /event-tx-direction positive">Buy</);
  assert.match(app.root.innerHTML, /event-tx-direction negative">Sell</);
  assert.match(app.root.innerHTML, /<td class="numeric">120\.50<\/td>/);
  assert.match(app.root.innerHTML, /Parse details/);
  assert.doesNotMatch(app.root.innerHTML, /TESLA INC/);

  app.state.institutions.subTab = 'etf';
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /Daily ETF holdings/);
  assert.match(app.root.innerHTML, /ARK Innovation ETF/);
  assert.match(app.root.innerHTML, /TESLA INC/);
  assert.match(app.root.innerHTML, /Weight/);
  assert.doesNotMatch(app.root.innerHTML, /BRIDGEWATER ASSOCIATES LP/);

  app.state.institutions.subTab = 'holdings';
  app.state.language = 'zh';
  app.render();
  assert.match(app.root.innerHTML, /机构持仓追踪/);
  assert.match(app.root.innerHTML, /关注列表/);
  assert.match(app.root.innerHTML, /清仓标的/);
  assert.match(app.root.innerHTML, /近期披露事件/);
  assert.match(app.root.innerHTML, /桥水基金/);
  assert.match(app.root.innerHTML, /苹果/);
  assert.match(app.root.innerHTML, /微软/);
  assert.match(app.root.innerHTML, /英伟达/);
  assert.match(app.root.innerHTML, /全部 3/);
  assert.match(app.root.innerHTML, /解析全部/);
  assert.match(app.root.innerHTML, /event-issuer">APPLE INC</);
  assert.match(app.root.innerHTML, /event-alias">苹果</);
  assert.match(app.root.innerHTML, /持股披露/);
  assert.match(app.root.innerHTML, /<em>持股数<\/em><strong>1,234,567<\/strong>/);
  assert.match(app.root.innerHTML, /<em>持股占比<\/em><strong>5\.20%<\/strong>/);
  assert.match(app.root.innerHTML, /<em>类别<\/em><strong>COM<\/strong>/);
  assert.match(app.root.innerHTML, /买卖混合/);
  assert.match(app.root.innerHTML, /<em>买入股数<\/em><strong>500<\/strong>/);
  assert.match(app.root.innerHTML, /<em>卖出股数<\/em><strong>1,000<\/strong>/);
  assert.match(app.root.innerHTML, /<em>申报人<\/em><strong>DOE JANE<\/strong>/);
  assert.match(app.root.innerHTML, /交易明细/);
  assert.match(app.root.innerHTML, /event-tx-code">S</);
  assert.match(app.root.innerHTML, /event-tx-direction negative">卖出</);
  assert.match(app.root.innerHTML, /<th class="numeric">价格<\/th>/);
  assert.match(app.root.innerHTML, /解析明细/);

  app.state.institutions.subTab = 'etf';
  app.render();
  assert.match(app.root.innerHTML, /ETF 每日持仓/);
  assert.match(app.root.innerHTML, /特斯拉/);
  assert.match(app.root.innerHTML, /方舟创新ETF/);

  app.state.language = 'en';
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.doesNotMatch(app.root.innerHTML, /桥水基金|苹果|特斯拉/);
});

test('institution holdings, exited positions and ETF tables paginate ten rows per page', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  const makeRows = (prefix, count) => Array.from({ length: count }, (_, index) => ({
    issuer: `${prefix} ${index + 1}`,
    titleOfClass: 'COM',
    cusip: `C${String(index + 1).padStart(8, '0')}`,
    shares: 100,
    value: 1000 - index,
    weightPct: 1,
    putCall: '',
    changeStatus: 'unknown',
    changeShares: null
  }));
  app.state.activeTab = 'institutions';
  app.state.institutions = {
    subTab: 'holdings',
    query: '',
    searched: false,
    searching: false,
    results: [],
    watchlist: [],
    selectedCik: '0001350694',
    selectedName: 'BRIDGEWATER ASSOCIATES LP',
    filings: [{ accessionNumber: '0001350694-26-000001', filingDate: '2026-02-10', reportDate: '2025-12-31' }],
    accession: '0001350694-26-000001',
    loading: false,
    error: '',
    holdings: makeRows('HOLDING', 23),
    exited: makeRows('EXITED', 12),
    summary: { totalValue: 23000, holdingsCount: 23, top10Pct: 50 },
    priorReportDate: '',
    events: [],
    eventsLoading: false,
    holdingsPage: 1,
    exitedPage: 1
  };
  app.state.etf = {
    fund: 'ARKK',
    loading: false,
    error: '',
    page: 1,
    data: {
      fund: 'ARKK',
      name: 'ARK Innovation ETF',
      asOf: '03/27/2026',
      holdings: Array.from({ length: 14 }, (_, index) => ({
        company: `ETFCO ${index + 1}`,
        ticker: `T${index + 1}`,
        cusip: `E${String(index + 1).padStart(8, '0')}`,
        shares: 10,
        value: 100,
        weightPct: 1
      })),
      summary: { totalValue: 1400, holdingsCount: 14, top10Pct: 100 }
    }
  };

  app.render();
  assert.match(app.root.innerHTML, /HOLDING 1</);
  assert.match(app.root.innerHTML, /HOLDING 10</);
  assert.doesNotMatch(app.root.innerHTML, /HOLDING 11</);
  assert.match(app.root.innerHTML, /Page 1 of 3 · 23 rows/);
  assert.match(app.root.innerHTML, /EXITED 10</);
  assert.doesNotMatch(app.root.innerHTML, /EXITED 11</);
  assert.match(app.root.innerHTML, /Page 1 of 2 · 12 rows/);
  assert.match(app.root.innerHTML, /data-page-kind="holdings" data-page-to="0" disabled/);
  assert.match(app.root.innerHTML, /<select class="pager-select" data-page-select="holdings" aria-label="Select page">/);
  assert.match(app.root.innerHTML, /<option value="1" selected>Page 1<\/option><option value="2">Page 2<\/option><option value="3">Page 3<\/option>/);

  app.state.institutions.holdingsPage = 2;
  app.render();
  assert.match(app.root.innerHTML, /HOLDING 11</);
  assert.doesNotMatch(app.root.innerHTML, /HOLDING 10</);
  assert.match(app.root.innerHTML, /Page 2 of 3 · 23 rows/);
  assert.match(app.root.innerHTML, /<option value="2" selected>Page 2<\/option>/);

  app.state.institutions.holdingsPage = 3;
  app.render();
  assert.match(app.root.innerHTML, /HOLDING 23</);
  assert.match(app.root.innerHTML, /data-page-kind="holdings" data-page-to="4" disabled/);

  app.state.institutions.subTab = 'etf';
  app.render();
  assert.match(app.root.innerHTML, /ETFCO 1</);
  assert.match(app.root.innerHTML, /ETFCO 10</);
  assert.doesNotMatch(app.root.innerHTML, /ETFCO 11</);
  assert.match(app.root.innerHTML, /Page 1 of 2 · 14 rows/);

  app.state.etf.page = 2;
  app.state.language = 'zh';
  app.render();
  assert.match(app.root.innerHTML, /ETFCO 11</);
  assert.doesNotMatch(app.root.innerHTML, /ETFCO 10</);
  assert.match(app.root.innerHTML, /第 2 \/ 2 页 · 共 14 条/);
  assert.match(app.root.innerHTML, /上一页/);
  assert.match(app.root.innerHTML, /下一页/);
  assert.match(app.root.innerHTML, /<option value="2" selected>第 2 页<\/option>/);
});

test('institution events support type filters, pagination and parse-all controls', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  app.state.activeTab = 'institutions';
  const events = Array.from({ length: 13 }, (_, index) => ({
    form: index % 2 === 0 ? '4' : 'SC 13G',
    filingDate: `2026-02-${String(20 - index).padStart(2, '0')}`,
    accessionNumber: `0001350694-26-${String(index).padStart(6, '0')}`,
    description: index % 2 === 0 ? 'FORM 4' : 'SC 13G',
    url: 'https://www.sec.gov/Archives/edgar/data/1350694/index.htm'
  }));
  app.state.institutions = {
    subTab: 'holdings',
    query: '',
    searched: false,
    searching: false,
    results: [],
    watchlist: [],
    selectedCik: '0001350694',
    selectedName: 'BRIDGEWATER ASSOCIATES LP',
    filings: [],
    accession: '',
    loading: false,
    error: '',
    holdings: [],
    exited: [],
    summary: null,
    priorReportDate: '',
    events,
    eventsLoading: false,
    holdingsPage: 1,
    exitedPage: 1,
    eventsPage: 1,
    eventFilter: 'all'
  };

  app.render();
  assert.match(app.root.innerHTML, /All 13/);
  assert.match(app.root.innerHTML, /Form 4 7/);
  assert.match(app.root.innerHTML, /13D\/13G 6/);
  assert.match(app.root.innerHTML, /Page 1 of 2 · 13 rows/);
  assert.match(app.root.innerHTML, /data-event-detail="0001350694-26-000000"/);
  assert.match(app.root.innerHTML, /data-event-detail="0001350694-26-000009"/);
  assert.doesNotMatch(app.root.innerHTML, /data-event-detail="0001350694-26-000010"/);
  assert.doesNotMatch(app.root.innerHTML, /<span>FORM 4<\/span>|<span>SC 13G<\/span>/);

  app.state.institutions.eventsPage = 2;
  app.render();
  assert.match(app.root.innerHTML, /data-event-detail="0001350694-26-000010"/);
  assert.match(app.root.innerHTML, /data-event-detail="0001350694-26-000012"/);
  assert.match(app.root.innerHTML, /Page 2 of 2 · 13 rows/);

  app.state.institutions.eventFilter = 'form4';
  app.state.institutions.eventsPage = 1;
  app.render();
  assert.match(app.root.innerHTML, /Form 4 7/);
  assert.match(app.root.innerHTML, /data-event-detail="0001350694-26-000000"/);
  assert.doesNotMatch(app.root.innerHTML, /data-event-detail="0001350694-26-000001"/);
  assert.doesNotMatch(app.root.innerHTML, /Page 1 of/);

  app.state.institutions.eventFilter = 'schedule13';
  app.render();
  assert.match(app.root.innerHTML, /data-event-detail="0001350694-26-000001"/);
  assert.doesNotMatch(app.root.innerHTML, /data-event-detail="0001350694-26-000000"/);
  assert.doesNotMatch(app.root.innerHTML, /Page 1 of/);
});

test('institution events show parsing, retry and progress states', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  app.state.activeTab = 'institutions';
  const baseEvent = (index, overrides) => ({
    form: '4',
    filingDate: `2026-02-1${index}`,
    accessionNumber: `0001350694-26-00000${index}`,
    description: 'FORM 4',
    url: 'https://www.sec.gov/Archives/edgar/data/1350694/index.htm',
    ...overrides
  });
  app.state.institutions = {
    subTab: 'holdings',
    query: '',
    searched: false,
    searching: false,
    results: [],
    watchlist: [],
    selectedCik: '0001350694',
    selectedName: 'BRIDGEWATER ASSOCIATES LP',
    filings: [],
    accession: '',
    loading: false,
    error: '',
    holdings: [],
    exited: [],
    summary: null,
    priorReportDate: '',
    events: [
      baseEvent(1, { detailLoading: true, detail: null, detailError: '' }),
      baseEvent(2, { detailLoading: false, detail: null, detailError: 'Could not parse details from this filing.', form: 'SC 13G', description: 'SC 13G' }),
      baseEvent(3, { detailLoading: false, detail: { issuer: 'APPLE INC', ticker: 'AAPL', owner: '', direction: 'acquired', shares: 100, sharesAcquired: 100, sharesDisposed: 0, transactions: [] }, detailError: '' })
    ],
    eventsLoading: false,
    holdingsPage: 1,
    exitedPage: 1,
    eventsPage: 1,
    eventFilter: 'all',
    parsingAll: true
  };
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /Parsing filing details…/);
  assert.match(app.root.innerHTML, /role="progressbar"/);
  assert.match(app.root.innerHTML, /aria-valuenow="1"/);
  assert.match(app.root.innerHTML, /width:33%/);
  assert.match(app.root.innerHTML, /Parsing… 1\/3/);
  assert.match(app.root.innerHTML, /data-parse-all-events disabled/);
  assert.match(app.root.innerHTML, /event-detail-error" role="alert">Could not parse details from this filing\./);
  assert.match(app.root.innerHTML, />Retry</);
  assert.match(app.root.innerHTML, /event-item tone-positive/);
  assert.match(app.root.innerHTML, /Parsed 1\/3/);

  app.state.institutions.parsingAll = false;
  app.state.institutions.events[0].detailLoading = false;
  app.render();
  assert.doesNotMatch(app.root.innerHTML, /role="progressbar"/);
  assert.match(app.root.innerHTML, /Parse all \(2\)/);
  assert.doesNotMatch(app.root.innerHTML, /data-parse-all-events disabled/);

  app.state.language = 'zh';
  app.state.institutions.parsingAll = true;
  app.state.institutions.events[0].detailLoading = true;
  app.render();
  assert.match(app.root.innerHTML, /正在解析披露明细…/);
  assert.match(app.root.innerHTML, /重新解析/);
  assert.match(app.root.innerHTML, /解析进度/);
  assert.match(app.root.innerHTML, /已解析 1\/3/);
});

test('ETF daily holdings list SPDR funds and omit market value when the issuer does not publish it', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  app.state.activeTab = 'institutions';
  app.state.institutions.subTab = 'etf';
  app.state.etf = {
    fund: 'SPY',
    loading: false,
    error: '',
    page: 1,
    data: {
      fund: 'SPY',
      name: 'SPDR S&P 500 ETF Trust',
      asOf: '17-Dec-2026',
      holdings: [
        { company: 'APPLE INC', ticker: 'AAPL', cusip: '037833100', shares: 175090236, value: 0, weightPct: 7.710583 },
        { company: 'NVIDIA CORP', ticker: 'NVDA', cusip: '67066G104', shares: 290364801, value: 0, weightPct: 5.35901 }
      ],
      summary: { totalValue: 0, holdingsCount: 2, top10Pct: 13.07 }
    }
  };
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /SPDR \(State Street\)/);
  assert.match(app.root.innerHTML, /<option value="SPY" selected>SPY · SPDR S&amp;P 500 ETF Trust<\/option>/);
  assert.match(app.root.innerHTML, /<option value="DIA">DIA · SPDR Dow Jones Industrial Average ETF Trust<\/option>/);
  assert.match(app.root.innerHTML, /Not disclosed by issuer/);
  assert.match(app.root.innerHTML, /APPLE INC/);
  assert.match(app.root.innerHTML, /7\.71%/);
  assert.doesNotMatch(app.root.innerHTML, /<th[^>]*>Market value</);
  assert.doesNotMatch(app.root.innerHTML, /US\$0\.00/);

  app.state.language = 'zh';
  app.render();
  assert.match(app.root.innerHTML, /SPY · SPDR S&amp;P 500 ETF Trust · SPDR标普500ETF/);
  assert.match(app.root.innerHTML, /DIA · SPDR Dow Jones Industrial Average ETF Trust · SPDR道琼斯工业平均ETF/);
  assert.match(app.root.innerHTML, /发行商未披露/);
  assert.match(app.root.innerHTML, /苹果/);
});

test('all five dashboards, upload and share controls are fully English', () => {
  const app = appHarness();
  assertEnglish(app.root.innerHTML);
  app.parseText(completeReport, 'test.csv');
  for (const tab of ['overview', 'performance', 'positions', 'daily', 'data']) {
    app.state.activeTab = tab;
    app.render();
    assertEnglish(app.root.innerHTML);
  }
  app.state.shareOpen = true;
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /Share image preview/);
});

test('AI assistant tab renders localized conversation and configuration UI', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  app.state.activeTab = 'ai';
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.match(app.root.innerHTML, /AI Assistant/);
  assert.match(app.root.innerHTML, /Connection settings/);
  assert.match(app.root.innerHTML, /Preview the base summary \(excludes the conversation and query results\)/);
  assert.match(app.root.innerHTML, /&quot;symbol&quot;: &quot;ABC&quot;/);
  assert.match(app.root.innerHTML, /External data \(optional\)/);
  assert.match(app.root.innerHTML, /built-in catalog/);
  assert.doesNotMatch(app.root.innerHTML, /RSS\/Atom sources|aiSourceUrls|Results per source search/);
  assert.match(app.root.innerHTML, /id="aiExternalToggle" type="checkbox"/);
  app.state.language = 'zh';
  app.render();
  assert.match(app.root.innerHTML, /AI 助手/);
  assert.match(app.root.innerHTML, /连接设置/);
});

test('AI assistant messages show total tokens with a cache breakdown on hover', () => {
  const app = appHarness('en');
  app.parseText(completeReport, 'test.csv');
  app.state.ai.messages = [
    { role: 'user', content: '如何？' },
    {
      role: 'assistant',
      content: 'answer',
      usage: {
        totalTokens: 1234,
        outputTokens: 456,
        cacheMissInputTokens: 500,
        cacheHitInputTokens: 278
      }
    }
  ];
  app.state.activeTab = 'ai';
  app.render();
  const html = app.root.innerHTML;
  assert.match(html, />1,234 tokens</);
  assert.match(html, /This turn 1,234 tokens/);
  assert.match(html, /Output 456/);
  assert.match(html, /Cache-miss input 500/);
  assert.match(html, /Cache-hit input 278/);
});

test('empty pages and missing P/L diagnostics are English with unknown values', () => {
  const app = appHarness();
  app.parseText(account, 'empty.csv');
  for (const tab of ['overview', 'performance', 'positions', 'daily', 'data']) {
    app.state.activeTab = tab;
    app.render();
    assertEnglish(app.root.innerHTML);
  }
  app.state.activeTab = 'performance';
  app.render();
  assert.match(app.root.innerHTML, /P\/L summary data is missing/);
  assert.match(app.root.innerHTML, /—/);
  assert.doesNotMatch(app.root.innerHTML, /Return.*0\.00%/);
  assert.equal(app.formatMoney(null), '—');
  assert.equal(app.signedMoney(null), '—');
  assert.equal(app.formatPercent(app.safePercent(null, 100)), '—');
  assert.equal(app.formatMoney(0), '$0.00');
});

test('switching languages preserves report and filters; translates existing errors', () => {
  const app = appHarness();
  app.parseText(completeReport, 'report.csv');
  const report = app.state.data;
  app.state.search = 'ABC';
  app.state.dailyMonth = '2026-01';
  app.state.language = 'zh';
  app.applyLanguage();
  app.render();
  assert.match(app.root.innerHTML, /已实现盈亏/);
  app.state.language = 'en';
  app.applyLanguage();
  app.render();
  assertEnglish(app.root.innerHTML);
  assert.equal(app.state.data, report);
  assert.equal(app.state.search, 'ABC');
  assert.equal(app.state.dailyMonth, '2026-01');
  app.parseText('', '');
  assert.match(app.root.innerHTML, /There is no content to parse/);
  app.state.language = 'zh';
  app.applyLanguage();
  app.state.data = null;
  app.render();
  assert.match(app.root.innerHTML, /没有可解析的内容/);
});

test('Chinese Activity Statement uploads render the dashboard instead of an export-language error', () => {
  const app = appHarness('zh');
  app.parseText(chineseReport, '中文活动账单.csv');
  assert.ok(app.state.data);
  assert.equal(app.state.sourceName, '中文活动账单.csv');
  assert.equal(app.state.activeTab, 'performance');
  assert.equal(app.state.error, '');
  assert.match(app.root.innerHTML, /已实现盈亏/);
  assert.doesNotMatch(app.root.innerHTML, /请将 Language 设置为 English/);
});

test('invalid currency fails safely and leaves no injected HTML or stale report', () => {
  const app = appHarness();
  app.parseText(completeReport, 'valid.csv');
  app.parseText(account.replace(',USD', ',<img src=x onerror=alert(1)>'), 'bad.csv');
  assert.equal(app.state.data, null);
  assert.match(app.root.innerHTML, /invalid currency code/);
  assert.doesNotMatch(app.root.innerHTML, /onerror|<img src=x/);
});

test('missing exchange rate shows a localized actionable error', () => {
  const app = appHarness();
  app.parseText(account + forex, 'missing-rate.csv');
  assert.equal(app.state.data, null);
  assert.match(app.root.innerHTML, /Missing base currency exchange rate: HKD/);
  assertEnglish(app.root.innerHTML);
  app.state.language = 'zh';
  app.applyLanguage();
  app.render();
  assert.match(app.root.innerHTML, /缺少基础货币换算汇率：HKD/);
});

test('formatted report values remain escaped in HTML tables', () => {
  const app = appHarness();
  const data = parseIbkrReport(completeReport);
  const payload = '<img src=x onerror=alert(1)>';
  const position = { ...data.positions[0], currency: payload, symbol: payload };
  const trade = { ...data.tradeDetails[0], currency: payload, commissionCurrency: payload, baseSymbol: payload };
  for (const html of [app.renderPositionsTable([position], 'USD'), app.renderDailyTradeTable([trade], 'USD')]) {
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img/);
  }
});

test('Forex commission table labels the original USD amount correctly', () => {
  const app = appHarness();
  const data = parseIbkrReport(account + rates + forex);
  const html = app.renderDailyTradeTable(data.tradeDetails, 'USD');
  assert.match(html, /-\$0\.35/);
  assert.doesNotMatch(html, /HK\$0\.35/);
});

test('positions cells expose column-value tooltips for every column', () => {
  const app = appHarness();
  const html = app.renderPositionsTable([{
    symbol: 'ABC',
    assetCategory: 'Stocks',
    side: 'Long',
    quantity: 10,
    value: 1000,
    costBasis: 900,
    dilutedUnitCost: 88.5,
    dividends: 5,
    unrealizedPL: 100,
    currency: 'USD'
  }], 'USD');
  for (const title of [
    'Instrument: ABC',
    'Asset class: Stocks',
    'Side: Long',
    'Quantity: 10.0000',
    'Market value: $1,000.00',
    'Cost basis: $900.00',
    'Unit cost: $90.00',
    'Breakeven cost: $88.50',
    'Dividends: $5.00',
    'Unrealized: +$100.00',
    'Currency: USD'
  ]) {
    assert.ok(html.includes(`title="${title}"`), `missing tooltip ${title}`);
  }
});

test('unit cost divides option cost basis by the contract multiplier', () => {
  const app = appHarness();
  const html = app.renderPositionsTable([{
    symbol: 'ABC 19JUN26 100 C',
    assetCategory: 'Options',
    side: 'Long',
    quantity: 1,
    multiplier: 100,
    value: 5000,
    costBasis: 4500,
    dividends: 0,
    unrealizedPL: 500,
    currency: 'USD'
  }], 'USD');
  assert.ok(html.includes('title="Unit cost: $45.00"'));
  assert.ok(html.includes('title="Breakeven cost: -"'));
});

test('top realized trades display in descending date order after top-10 selection', () => {
  const app = appHarness();
  const rows = [
    { date: '2026-01-05', symbol: 'OLD', category: 'Stocks', currency: 'USD', realizedPL: 10 },
    { date: '2026-03-05', symbol: 'NEW', category: 'Stocks', currency: 'USD', realizedPL: 30 },
    { date: '2026-02-05', symbol: 'MID', category: 'Stocks', currency: 'USD', realizedPL: 20 }
  ];
  const html = app.renderRealizedTrades({ tradeSummary: { topRealizedTrades: rows } }, 'USD');
  assert.ok(html.indexOf('03/05/2026') < html.indexOf('02/05/2026'));
  assert.ok(html.indexOf('02/05/2026') < html.indexOf('01/05/2026'));
});

test('landscape and portrait share text use the selected language and preserve user names', async () => {
  const app = appHarness();
  const data = parseIbkrReport(completeReport);
  const texts = [];
  const ctx = new Proxy({
    fillText: text => texts.push(text),
    measureText: text => ({ width: String(text).length * 7 })
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const canvas = { getContext: () => ctx };
  for (const format of ['landscape', 'portrait']) {
    texts.length = 0;
    await app.drawShareImage(canvas, data, format);
    assert.doesNotMatch(texts.join('\n'), /\p{Script=Han}/u);
    assert.ok(texts.includes('Ending NAV'));
    assert.ok(texts.includes('Total P/L'));
    assert.ok(texts.includes('+5.90%'));
  }
  app.state.language = 'zh';
  app.applyLanguage();
  texts.length = 0;
  await app.drawShareImage(canvas, data, 'portrait');
  assert.ok(texts.includes('期末净值'));
  app.state.language = 'en';
  app.applyLanguage();
  app.state.shareName = '投资者 & <Alice>';
  texts.length = 0;
  await app.drawShareImage(canvas, data, 'landscape');
  assert.ok(texts.includes('投资者 & <Alice>'));
});

test('settings and security pages are fully English', () => {
  const app = appHarness();
  app.state.vaultStatus = 'unlocked';
  app.state.vaultSavedReports = [];
  assertEnglish(app.renderSettingsPage());
  assertEnglish(app.renderSecurityPage());
});
