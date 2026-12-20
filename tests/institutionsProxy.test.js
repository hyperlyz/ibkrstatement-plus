import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../serve.mjs';
import { createZip } from '../src/vaultZip.js';

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

const atom = `<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>BRIDGEWATER ASSOCIATES LP (0001350694)</title>
    <link rel="alternate" href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001350694&amp;type=13F-HR"/>
  </entry>
</feed>`;

const submissions = {
  cik: '1350694',
  name: 'BRIDGEWATER ASSOCIATES LP',
  filings: {
    recent: {
      form: ['13F-HR', '13F-HR', 'SC 13G/A', '4', '10-K'],
      accessionNumber: ['0001350694-26-000001', '0001350694-25-000005', '0001350694-26-000003', '0001350694-26-000004', '0001350694-26-000005'],
      filingDate: ['2026-02-10', '2025-11-10', '2026-02-12', '2026-02-15', '2026-02-21'],
      reportDate: ['2025-12-31', '2025-09-30', '', '', ''],
      primaryDocDescription: ['', '', 'SC 13G/A', 'FORM 4', '10-K']
    }
  }
};

const indexJson = {
  directory: {
    item: [
      { name: 'primary_doc.xml' },
      { name: 'form13fInfoTable.xml' }
    ]
  }
};

const infoTable = `<informationTable>
  <infoTable>
    <nameOfIssuer>APPLE INC</nameOfIssuer>
    <titleOfClass>COM</titleOfClass>
    <cusip>037833100</cusip>
    <value>1000</value>
    <shrsOrPrnAmt><sshPrnamt>100</sshPrnamt></shrsOrPrnAmt>
  </infoTable>
  <infoTable>
    <nameOfIssuer>MICROSOFT CORP</nameOfIssuer>
    <titleOfClass>COM</titleOfClass>
    <cusip>594918104</cusip>
    <value>3000</value>
    <shrsOrPrnAmt><sshPrnamt>300</sshPrnamt></shrsOrPrnAmt>
  </infoTable>
</informationTable>`;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function xmlResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/xml' }
  });
}

function createSecFetch(calls) {
  return async (url) => {
    calls.push(url);
    if (url.startsWith('https://www.sec.gov/cgi-bin/browse-edgar')) return xmlResponse(atom);
    if (url.endsWith('/submissions/CIK0001350694.json')) return jsonResponse(submissions);
    if (url.endsWith('/Archives/edgar/data/1350694/000135069426000001/index.json')) return jsonResponse(indexJson);
    if (url.endsWith('/Archives/edgar/data/1350694/000135069426000001/form13fInfoTable.xml')) return xmlResponse(infoTable);
    if (url.endsWith('/Archives/edgar/data/1350694/000135069425000005/index.json')) return jsonResponse(indexJson);
    if (url.endsWith('/Archives/edgar/data/1350694/000135069425000005/form13fInfoTable.xml')) {
      return xmlResponse(`<informationTable><infoTable>
        <nameOfIssuer>APPLE INC</nameOfIssuer><titleOfClass>COM</titleOfClass>
        <cusip>037833100</cusip><value>900</value>
        <shrsOrPrnAmt><sshPrnamt>80</sshPrnamt></shrsOrPrnAmt>
      </infoTable></informationTable>`);
    }
    if (url.endsWith('/Archives/edgar/data/1350694/000135069426000004/index.json')) {
      return jsonResponse({ directory: { item: [{ name: 'primary_doc.xml' }] } });
    }
    if (url.endsWith('/Archives/edgar/data/1350694/000135069426000004/primary_doc.xml')) {
      return xmlResponse(`<ownershipDocument>
        <issuer><issuerName>APPLE INC</issuerName><issuerTradingSymbol>AAPL</issuerTradingSymbol></issuer>
        <reportingOwner><reportingOwnerId><rptOwnerName>DOE JANE</rptOwnerName></reportingOwnerId></reportingOwner>
        <nonDerivativeTable><nonDerivativeTransaction>
          <securityTitle><value>Common Stock</value></securityTitle>
          <transactionCoding><transactionCode>S</transactionCode></transactionCoding>
          <transactionAmounts>
            <transactionShares><value>1000</value></transactionShares>
            <transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode>
          </transactionAmounts>
        </nonDerivativeTransaction></nonDerivativeTable>
      </ownershipDocument>`);
    }
    if (url.endsWith('/Archives/edgar/data/1350694/000135069426000003/index.json')) {
      return jsonResponse({ directory: { item: [{ name: 'primary_doc.xml' }] } });
    }
    if (url.endsWith('/Archives/edgar/data/1350694/000135069426000003/primary_doc.xml')) {
      return xmlResponse(`<edgarSubmission><formData><schedule13g>
        <issuerName>MICROSOFT CORP</issuerName>
        <aggregateAmountOwned>9876543</aggregateAmountOwned>
        <percentOfClass>7.5</percentOfClass>
      </schedule13g></formData></edgarSubmission>`);
    }
    return new Response('not found', { status: 404 });
  };
}

test('13F search and filings endpoints return normalized EDGAR data and cache responses', async () => {
  const calls = [];
  const app = createAppServer({ secFetch: createSecFetch(calls) });
  const port = await listen(app);
  try {
    const search = await fetch(`http://127.0.0.1:${port}/api/13f/search?q=bridgewater`);
    assert.equal(search.status, 200);
    const searchPayload = await search.json();
    assert.equal(searchPayload.ok, true);
    assert.deepEqual(searchPayload.managers, [{ cik: '0001350694', name: 'BRIDGEWATER ASSOCIATES LP' }]);
    const secondSearch = await fetch(`http://127.0.0.1:${port}/api/13f/search?q=bridgewater`);
    assert.equal(secondSearch.status, 200);
    assert.equal(calls.filter((url) => url.includes('browse-edgar')).length, 1);

    const filings = await fetch(`http://127.0.0.1:${port}/api/13f/filings?cik=1350694`);
    assert.equal(filings.status, 200);
    const filingsPayload = await filings.json();
    assert.equal(filingsPayload.name, 'BRIDGEWATER ASSOCIATES LP');
    assert.equal(filingsPayload.filings.length, 2);
    assert.equal(filingsPayload.filings[0].accessionNumber, '0001350694-26-000001');
  } finally {
    await close(app);
  }
});

test('13F holdings endpoint resolves the information table and summarizes weights', async () => {
  const calls = [];
  const app = createAppServer({ secFetch: createSecFetch(calls) });
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/13f/holdings?cik=1350694&accession=0001350694-26-000001`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.reportDate, '2025-12-31');
    assert.equal(payload.filingDate, '2026-02-10');
    assert.equal(payload.summary.totalValue, 4000);
    assert.equal(payload.summary.holdingsCount, 2);
    assert.deepEqual(payload.holdings.map((row) => [row.issuer, row.weightPct]), [
      ['MICROSOFT CORP', 75],
      ['APPLE INC', 25]
    ]);
    assert.ok(calls.some((url) => url.endsWith('/form13fInfoTable.xml')));
  } finally {
    await close(app);
  }
});

test('13F holdings endpoint accepts large SEC information tables above 4 MB', async () => {
  const smallSubmissions = {
    cik: '1423053',
    name: 'CITADEL ADVISORS LLC',
    filings: {
      recent: {
        form: ['13F-HR'],
        accessionNumber: ['0001104659-26-128228'],
        filingDate: ['2026-11-16'],
        reportDate: ['2026-09-30'],
        primaryDocDescription: ['']
      }
    }
  };
  const largeTable = `<informationTable><infoTable>
    <nameOfIssuer>APPLE INC</nameOfIssuer><titleOfClass>COM</titleOfClass>
    <cusip>037833100</cusip><value>1000</value>
    <shrsOrPrnAmt><sshPrnamt>100</sshPrnamt></shrsOrPrnAmt>
  </infoTable></informationTable>`;
  const app = createAppServer({
    secFetch: async (url) => {
      if (url.endsWith('/submissions/CIK0001423053.json')) return jsonResponse(smallSubmissions);
      if (url.endsWith('/Archives/edgar/data/1423053/000110465926128228/index.json')) {
        return jsonResponse({ directory: { item: [{ name: 'infotable.xml' }] } });
      }
      if (url.endsWith('/Archives/edgar/data/1423053/000110465926128228/infotable.xml')) {
        return new Response(largeTable, {
          status: 200,
          headers: { 'Content-Type': 'application/xml', 'Content-Length': '8334588' }
        });
      }
      return new Response('not found', { status: 404 });
    }
  });
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/13f/holdings?cik=1423053&accession=0001104659-26-128228`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.name, 'CITADEL ADVISORS LLC');
    assert.equal(payload.holdings.length, 1);
    assert.equal(payload.holdings[0].issuer, 'APPLE INC');
  } finally {
    await close(app);
  }
});

test('13F endpoints validate CIK, accession, query and HTTP method', async () => {
  const app = createAppServer({ secFetch: createSecFetch([]) });
  const port = await listen(app);
  try {
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/13f/search?q=`)).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/13f/filings?cik=abc`)).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/13f/holdings?cik=1350694&accession=bad`)).status, 400);
    const post = await fetch(`http://127.0.0.1:${port}/api/13f/search?q=bridgewater`, { method: 'POST' });
    assert.equal(post.status, 405);
  } finally {
    await close(app);
  }
});

test('SEC events endpoint returns 13D/13G and Form 4 filings for a manager', async () => {
  const app = createAppServer({ secFetch: createSecFetch([]) });
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/sec/events?cik=1350694&limit=10`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.name, 'BRIDGEWATER ASSOCIATES LP');
    assert.deepEqual(payload.events.map((event) => [event.form, event.filingDate]), [
      ['4', '2026-02-15'],
      ['SC 13G/A', '2026-02-12']
    ]);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/sec/events?cik=bad`)).status, 400);
  } finally {
    await close(app);
  }
});

test('SEC event detail endpoint parses Form 4 and SC 13G filings and caches documents', async () => {
  const calls = [];
  const app = createAppServer({ secFetch: createSecFetch(calls) });
  const port = await listen(app);
  try {
    const form4 = await fetch(`http://127.0.0.1:${port}/api/sec/event-detail?cik=1350694&accession=0001350694-26-000004&form=4`);
    assert.equal(form4.status, 200);
    const form4Payload = await form4.json();
    assert.equal(form4Payload.ok, true);
    assert.equal(form4Payload.detail.issuer, 'APPLE INC');
    assert.equal(form4Payload.detail.ticker, 'AAPL');
    assert.equal(form4Payload.detail.owner, 'DOE JANE');
    assert.equal(form4Payload.detail.direction, 'disposed');
    assert.equal(form4Payload.detail.sharesDisposed, 1000);
    assert.equal(form4Payload.detail.shares, 1000);

    const before = calls.length;
    const cached = await fetch(`http://127.0.0.1:${port}/api/sec/event-detail?cik=1350694&accession=0001350694-26-000004&form=4`);
    assert.equal(cached.status, 200);
    assert.equal(calls.length, before);

    const schedule = await fetch(`http://127.0.0.1:${port}/api/sec/event-detail?cik=1350694&accession=0001350694-26-000003&form=SC%2013G%2FA`);
    assert.equal(schedule.status, 200);
    const schedulePayload = await schedule.json();
    assert.equal(schedulePayload.detail.issuer, 'MICROSOFT CORP');
    assert.equal(schedulePayload.detail.direction, 'stake');
    assert.equal(schedulePayload.detail.shares, 9876543);
    assert.equal(schedulePayload.detail.percent, 7.5);

    assert.equal((await fetch(`http://127.0.0.1:${port}/api/sec/event-detail?cik=1350694&accession=bad&form=4`)).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/sec/event-detail?cik=1350694&accession=0001350694-26-000004&form=10-K`)).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/sec/event-detail?cik=1350694&accession=0001350694-26-000004&form=4`, { method: 'POST' })).status, 405);
  } finally {
    await close(app);
  }
});

async function makeSpdrXlsx() {
  const shared = [
    'Fund Name:',
    'SPDR Test Trust',
    'Holdings:',
    'As of 17-Dec-2026',
    'Name',
    'Ticker',
    'Identifier',
    'Weight',
    'Shares Held',
    'APPLE INC',
    'AAPL',
    '037833100',
    'Note: holdings subject to change.'
  ];
  const str = (ref, index) => `<c r="${ref}" t="s"><v>${index}</v></c>`;
  const sheet = `<worksheet><sheetData>
    <row r="1">${str('A1', 0)}${str('B1', 1)}</row>
    <row r="3">${str('A3', 2)}${str('B3', 3)}</row>
    <row r="5">${str('A5', 4)}${str('B5', 5)}${str('C5', 6)}${str('D5', 7)}${str('E5', 8)}</row>
    <row r="6">${str('A6', 9)}${str('B6', 10)}${str('C6', 11)}<c r="D6" t="n"><v>7.5</v></c><c r="E6" t="n"><v>1.75090236E8</v></c></row>
    <row r="7">${str('A7', 12)}</row>
  </sheetData></worksheet>`;
  const sharedXml = `<sst>${shared.map((value) => `<si><t>${value}</t></si>`).join('')}</sst>`;
  return createZip([
    { name: 'xl/sharedStrings.xml', data: sharedXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet }
  ]);
}

test('ETF holdings endpoint parses SPDR XLSX funds, caches them and sends spreadsheet Accept header', async () => {
  const calls = [];
  const xlsx = await makeSpdrXlsx();
  const app = createAppServer({
    etfFetch: async (url, options = {}) => {
      calls.push({ url, accept: options.headers?.Accept || '' });
      if (/holdings-daily-us-en-(spy|dia)\.xlsx$/.test(url)) {
        return new Response(xlsx, {
          status: 200,
          headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
        });
      }
      return new Response('not found', { status: 404 });
    }
  });
  const port = await listen(app);
  try {
    const spy = await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=spy`);
    assert.equal(spy.status, 200);
    const spyPayload = await spy.json();
    assert.equal(spyPayload.ok, true);
    assert.equal(spyPayload.fund, 'SPY');
    assert.equal(spyPayload.name, 'SPDR S&P 500 ETF Trust');
    assert.equal(spyPayload.asOf, '17-Dec-2026');
    assert.equal(spyPayload.summary.totalValue, 0);
    assert.equal(spyPayload.summary.holdingsCount, 1);
    assert.equal(spyPayload.summary.top10Pct, 7.5);
    assert.equal(spyPayload.holdings[0].company, 'APPLE INC');
    assert.equal(spyPayload.holdings[0].shares, 175090236);
    assert.equal(spyPayload.holdings[0].weightPct, 7.5);
    assert.match(calls[0].url, /holdings-daily-us-en-spy\.xlsx$/);
    assert.match(calls[0].accept, /spreadsheetml\.sheet/);

    await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=SPY`);
    assert.equal(calls.length, 1);

    const dia = await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=DIA`);
    assert.equal(dia.status, 200);
    const diaPayload = await dia.json();
    assert.equal(diaPayload.fund, 'DIA');
    assert.equal(diaPayload.name, 'SPDR Dow Jones Industrial Average ETF Trust');
    assert.match(calls[1].url, /holdings-daily-us-en-dia\.xlsx$/);
  } finally {
    await close(app);
  }
});

test('ETF holdings endpoint parses daily issuer CSV, caches it and rejects unknown funds', async () => {
  const calls = [];
  const csv = `date,fund,company,ticker,cusip,shares,market value ($),weight (%)
03/27/2026,ARKK,TESLA INC,TSLA,88160R101,"1,000",$250000.00,5.00%
03/27/2026,ARKK,COINBASE GLOBAL INC,COIN,19260Q107,500,$50000.00,1.00%
`;
  const app = createAppServer({
    etfFetch: async (url) => {
      calls.push(url);
      return new Response(csv, { status: 200, headers: { 'Content-Type': 'text/csv' } });
    }
  });
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=arkk`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.fund, 'ARKK');
    assert.equal(payload.name, 'ARK Innovation ETF');
    assert.equal(payload.asOf, '03/27/2026');
    assert.equal(payload.summary.totalValue, 300000);
    assert.equal(payload.holdings[0].ticker, 'TSLA');
    assert.ok(Math.abs(payload.holdings[0].weightPct - 250000 / 300000 * 100) < 1e-9);

    await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=ARKK`);
    assert.equal(calls.length, 1);

    assert.equal((await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=QQQ`)).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/etf/holdings?fund=ARKK`, { method: 'POST' })).status, 405);
  } finally {
    await close(app);
  }
});
