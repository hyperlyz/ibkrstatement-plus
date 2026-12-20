import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_FORMS,
  computeHoldingsChanges,
  normalizeAccession,
  normalizeCik,
  parse13fInformationTable,
  parseEtfHoldingsCsv,
  parseEventFilings,
  parseForm4Xml,
  parseManagerSearch,
  parseSchedule13Document,
  parseSpdrHoldingsXlsx,
  parseSubmissions,
  selectEventDocument,
  selectInformationTable,
  summarizeHoldings
} from '../src/institutions.js';
import { createZip } from '../src/vaultZip.js';

test('normalizes CIK and accession identifiers', () => {
  assert.equal(normalizeCik('1350694'), '0001350694');
  assert.equal(normalizeCik('CIK0001350694'), '0001350694');
  assert.equal(normalizeAccession('0001350694-26-000001'), '0001350694-26-000001');
  assert.equal(normalizeAccession('000135069426000001'), '0001350694-26-000001');
  assert.equal(normalizeAccession('bad'), '');
});

test('parses EDGAR manager search Atom entries and deduplicates CIKs', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>BRIDGEWATER ASSOCIATES LP (0001350694)</title>
      <link rel="alternate" href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001350694&amp;type=13F-HR"/>
    </entry>
    <entry>
      <title>BRIDGEWATER ASSOCIATES LP &amp; CO (1350694)</title>
      <cik>0001350694</cik>
    </entry>
    <entry>
      <title>SCION ASSET MANAGEMENT LLC</title>
      <link rel="alternate" href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001649339"/>
    </entry>
  </feed>`;
  assert.deepEqual(parseManagerSearch(xml), [
    { cik: '0001350694', name: 'BRIDGEWATER ASSOCIATES LP' },
    { cik: '0001649339', name: 'SCION ASSET MANAGEMENT LLC' }
  ]);
});

test('extracts recent 13F-HR filings and keeps the latest filing per report date', () => {
  const json = {
    cik: '1350694',
    name: 'BRIDGEWATER ASSOCIATES LP',
    filings: {
      recent: {
        form: ['13F-HR', '13F-HR/A', '13F-HR', '10-K'],
        accessionNumber: ['0001350694-26-000001', '0001350694-26-000002', '0001350694-25-000005', '0000000000-25-000001'],
        filingDate: ['2026-02-10', '2026-02-12', '2025-11-10', '2025-11-01'],
        reportDate: ['2025-12-31', '2025-12-31', '2025-09-30', '2025-09-30']
      }
    }
  };
  const parsed = parseSubmissions(json);
  assert.equal(parsed.cik, '0001350694');
  assert.equal(parsed.name, 'BRIDGEWATER ASSOCIATES LP');
  assert.deepEqual(parsed.filings, [
    { accessionNumber: '0001350694-26-000001', filingDate: '2026-02-10', reportDate: '2025-12-31' },
    { accessionNumber: '0001350694-25-000005', filingDate: '2025-11-10', reportDate: '2025-09-30' }
  ]);
});

test('selects the 13F information table XML from an EDGAR index', () => {
  const index = {
    directory: {
      item: [
        { name: 'primary_doc.xml' },
        { name: 'R1.htm' },
        { name: 'form13fInfoTable.xml' },
        { name: 'index.json' }
      ]
    }
  };
  assert.equal(selectInformationTable(index), 'form13fInfoTable.xml');
  assert.equal(selectInformationTable({ directory: { item: [{ name: 'primary_doc.xml' }] } }), '');
  assert.equal(selectInformationTable({ directory: { item: [{ name: 'other.xml' }] } }), 'other.xml');
});

test('parses 13F information tables with namespace prefixes and options', () => {
  const xml = `<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">
    <infoTable>
      <nameOfIssuer>APPLE INC</nameOfIssuer>
      <titleOfClass>COM</titleOfClass>
      <cusip>037833100</cusip>
      <value>1250000</value>
      <shrsOrPrnAmt><sshPrnamt>5000</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt>
      <investmentDiscretion>SOLE</investmentDiscretion>
    </infoTable>
    <ns1:infoTable>
      <ns1:nameOfIssuer>SPDR S&amp;P 500 ETF</ns1:nameOfIssuer>
      <ns1:titleOfClass>OPT</ns1:titleOfClass>
      <ns1:cusip>78462F103</ns1:cusip>
      <ns1:value>250000</ns1:value>
      <ns1:shrsOrPrnAmt><ns1:sshPrnamt>1000</ns1:sshPrnamt></ns1:shrsOrPrnAmt>
      <ns1:putCall>CALL</ns1:putCall>
    </ns1:infoTable>
  </informationTable>`;
  assert.deepEqual(parse13fInformationTable(xml), [
    { issuer: 'APPLE INC', titleOfClass: 'COM', cusip: '037833100', value: 1250000, shares: 5000, putCall: '', discretion: 'SOLE' },
    { issuer: 'SPDR S&P 500 ETF', titleOfClass: 'OPT', cusip: '78462F103', value: 250000, shares: 1000, putCall: 'CALL', discretion: '' }
  ]);
});

test('summarizes holdings weights and top-ten concentration', () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    issuer: `ISSUER ${index + 1}`,
    cusip: `C${String(index + 1).padStart(8, '0')}`,
    value: (12 - index) * 100,
    shares: (12 - index) * 10
  }));
  const { holdings, summary } = summarizeHoldings(rows);
  assert.equal(holdings[0].issuer, 'ISSUER 1');
  assert.equal(summary.holdingsCount, 12);
  assert.equal(summary.totalValue, 7800);
  assert.equal(summary.totalShares, 780);
  assert.ok(Math.abs(summary.top10Pct - (7500 / 7800 * 100)) < 1e-9);
  assert.ok(Math.abs(holdings[0].weightPct - (1200 / 7800 * 100)) < 1e-9);
});

test('computes quarter-over-quarter changes including new and exited positions', () => {
  const current = [
    { issuer: 'APPLE INC', cusip: '037833100', shares: 150, value: 300 },
    { issuer: 'MICROSOFT CORP', cusip: '594918104', shares: 50, value: 100 },
    { issuer: 'NVIDIA CORP', cusip: '67066G104', shares: 40, value: 80 }
  ];
  const prior = [
    { issuer: 'APPLE INC', cusip: '037833100', shares: 100, value: 250 },
    { issuer: 'MICROSOFT CORP', cusip: '594918104', shares: 50, value: 100 },
    { issuer: 'COCA COLA CO', cusip: '191216100', shares: 20, value: 30 }
  ];
  const { holdings, exited } = computeHoldingsChanges(current, prior);
  assert.deepEqual(holdings.map((row) => [row.cusip, row.changeStatus, row.changeShares]), [
    ['037833100', 'increased', 50],
    ['594918104', 'unchanged', 0],
    ['67066G104', 'new', 40]
  ]);
  assert.deepEqual(exited.map((row) => [row.cusip, row.changeStatus, row.changeShares]), [
    ['191216100', 'exited', -20]
  ]);

  const withoutPrior = computeHoldingsChanges(current, null);
  assert.equal(withoutPrior.holdings[0].changeStatus, 'unknown');
  assert.equal(withoutPrior.holdings[0].changeShares, null);
  assert.deepEqual(withoutPrior.exited, []);
});

test('extracts faster-moving SEC event filings and builds archive links', () => {
  const json = {
    cik: '1350694',
    name: 'BRIDGEWATER ASSOCIATES LP',
    filings: {
      recent: {
        form: ['13F-HR', 'SC 13G/A', '4', 'SC 13D', '10-K', '4/A'],
        accessionNumber: [
          '0001350694-26-000001',
          '0001350694-26-000003',
          '0001350694-26-000004',
          '0001350694-26-000002',
          '0001350694-26-000005',
          '0001350694-26-000006'
        ],
        filingDate: ['2026-02-10', '2026-02-12', '2026-02-15', '2026-02-20', '2026-02-21', '2026-02-18'],
        primaryDocDescription: ['', 'SC 13G/A', 'FORM 4', 'SC 13D', '10-K', 'FORM 4/A']
      }
    }
  };
  const events = parseEventFilings(json);
  assert.deepEqual(events.map((event) => [event.form, event.filingDate]), [
    ['SC 13D', '2026-02-20'],
    ['4/A', '2026-02-18'],
    ['4', '2026-02-15'],
    ['SC 13G/A', '2026-02-12']
  ]);
  assert.equal(events[0].url, 'https://www.sec.gov/Archives/edgar/data/1350694/000135069426000002/0001350694-26-000002-index.htm');
  assert.equal(parseEventFilings(json, 2).length, 2);
});

test('parses Form 4 ownership XML for issuer, direction, shares and owner', () => {
  const form4 = `<ownershipDocument>
    <issuer>
      <issuerCik>0000320193</issuerCik>
      <issuerName>APPLE INC</issuerName>
      <issuerTradingSymbol>AAPL</issuerTradingSymbol>
    </issuer>
    <reportingOwner>
      <reportingOwnerId><rptOwnerName>DOE JANE</rptOwnerName></reportingOwnerId>
    </reportingOwner>
    <nonDerivativeTable>
      <nonDerivativeTransaction>
        <securityTitle><value>Common Stock</value></securityTitle>
        <transactionDate><value>2026-02-10</value></transactionDate>
        <transactionCoding><transactionCode>S</transactionCode></transactionCoding>
        <transactionAmounts>
          <transactionShares><value>1,000</value></transactionShares>
          <transactionPricePerShare><value>200.5</value></transactionPricePerShare>
          <transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode>
        </transactionAmounts>
      </nonDerivativeTransaction>
      <nonDerivativeTransaction>
        <securityTitle><value>Common Stock</value></securityTitle>
        <transactionCoding><transactionCode>P</transactionCode></transactionCoding>
        <transactionAmounts>
          <transactionShares><value>400</value></transactionShares>
          <transactionAcquiredDisposedCode><value>A</value></transactionAcquiredDisposedCode>
        </transactionAmounts>
      </nonDerivativeTransaction>
    </nonDerivativeTable>
  </ownershipDocument>`;
  const parsed = parseForm4Xml(form4);
  assert.equal(parsed.issuer, 'APPLE INC');
  assert.equal(parsed.ticker, 'AAPL');
  assert.equal(parsed.owner, 'DOE JANE');
  assert.equal(parsed.direction, 'mixed');
  assert.equal(parsed.sharesAcquired, 400);
  assert.equal(parsed.sharesDisposed, 1000);
  assert.equal(parsed.shares, 1400);
  assert.equal(parsed.transactions.length, 2);
  assert.equal(parsed.transactions[0].code, 'S');
  assert.equal(parsed.transactions[0].price, 200.5);
  assert.equal(parseForm4Xml('<html>not a form 4</html>'), null);
});

test('parses SC 13D/13G details from XML and HTML cover pages', () => {
  const xml = `<edgarSubmission><formData><schedule13g>
    <issuerName>APPLE INC</issuerName>
    <classOfSecurities>Common Stock</classOfSecurities>
    <aggregateAmountOwned>1234567</aggregateAmountOwned>
    <percentOfClass>5.2</percentOfClass>
    <eventDateRequiresFilingThisStatement>02/14/2026</eventDateRequiresFilingThisStatement>
  </schedule13g></formData></edgarSubmission>`;
  const parsedXml = parseSchedule13Document(xml);
  assert.equal(parsedXml.issuer, 'APPLE INC');
  assert.equal(parsedXml.classOfSecurities, 'Common Stock');
  assert.equal(parsedXml.shares, 1234567);
  assert.equal(parsedXml.percent, 5.2);
  assert.equal(parsedXml.direction, 'stake');
  assert.equal(parsedXml.eventDate, '02/14/2026');

  const html = `<html><body>
    <table>
      <tr><td>MICROSOFT CORP</td></tr>
      <tr><td>(Name of Issuer)</td></tr>
      <tr><td>COMMON STOCK</td></tr>
      <tr><td>(Title of Class of Securities)</td></tr>
      <tr><td>AGGREGATE AMOUNT BENEFICIALLY OWNED BY EACH REPORTING PERSON</td><td>9,876,543</td></tr>
      <tr><td>PERCENT OF CLASS REPRESENTED BY AMOUNT IN ROW 9</td><td>7.5%</td></tr>
    </table>
  </body></html>`;
  const parsedHtml = parseSchedule13Document(html);
  assert.equal(parsedHtml.issuer, 'MICROSOFT CORP');
  assert.equal(parsedHtml.classOfSecurities, 'COMMON STOCK');
  assert.equal(parsedHtml.shares, 9876543);
  assert.equal(parsedHtml.percent, 7.5);
  assert.equal(parseSchedule13Document('<html><body>nothing here</body></html>'), null);
});

test('selects the primary event document and exposes supported event forms', () => {
  const form4Index = { directory: { item: [
    { name: 'FilingSummary.xml' },
    { name: 'xslF345X05/primary_doc.xml' },
    { name: 'primary_doc.xml' },
    { name: 'form4.htm' }
  ] } };
  assert.equal(selectEventDocument(form4Index, '4'), 'primary_doc.xml');
  const scheduleIndex = { directory: { item: [
    { name: 'primary_doc.html' },
    { name: 'ex99-1.htm' }
  ] } };
  assert.equal(selectEventDocument(scheduleIndex, 'SC 13G/A'), 'primary_doc.html');
  const scheduleXmlIndex = { directory: { item: [
    { name: 'primary_doc.xml' },
    { name: 'sc13g.htm' }
  ] } };
  assert.equal(selectEventDocument(scheduleXmlIndex, 'SC 13G'), 'primary_doc.xml');
  assert.equal(selectEventDocument({}, '4'), '');
  assert.ok(EVENT_FORMS.has('SC 13D') && EVENT_FORMS.has('4/A'));
});

test('parses daily ETF holdings CSV with quotes and calculates weights', () => {
  const csv = `﻿date,fund,company,ticker,cusip,shares,market value ($),weight (%)
03/27/2026,ARKK,TESLA INC,TSLA,88160R101,"1,200",$300000.00,6.00%
03/27/2026,ARKK,"COINBASE GLOBAL, INC",COIN,19260Q107,500,"$100,000.50",2.00%
`;
  const parsed = parseEtfHoldingsCsv(csv);
  assert.equal(parsed.fund, 'ARKK');
  assert.equal(parsed.asOf, '03/27/2026');
  assert.equal(parsed.holdings.length, 2);
  assert.equal(parsed.holdings[0].company, 'TESLA INC');
  assert.equal(parsed.holdings[0].ticker, 'TSLA');
  assert.equal(parsed.holdings[0].shares, 1200);
  assert.equal(parsed.holdings[0].value, 300000);
  assert.ok(Math.abs(parsed.holdings[0].weightPct - (300000 / 400000.5 * 100)) < 1e-9);
  assert.equal(parsed.holdings[1].company, 'COINBASE GLOBAL, INC');
  assert.equal(parsed.summary.totalValue, 400000.5);
  assert.equal(parsed.summary.holdingsCount, 2);
  assert.equal(parseEtfHoldingsCsv('not a csv').holdings.length, 0);
});

test('parses SPDR daily holdings XLSX with published weights and ignores footer notes', async () => {
  const shared = [
    'Fund Name:',
    'SPY Test Trust',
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
    'NVIDIA CORP',
    'NVDA',
    '67066G104',
    'Portfolio holdings are subject to change.'
  ];
  const str = (ref, index) => `<c r="${ref}" t="s"><v>${index}</v></c>`;
  const num = (ref, value) => `<c r="${ref}" t="n"><v>${value}</v></c>`;
  const sheet = `<worksheet><sheetData>
    <row r="1">${str('A1', 0)}${str('B1', 1)}</row>
    <row r="3">${str('A3', 2)}${str('B3', 3)}</row>
    <row r="5">${str('A5', 4)}${str('B5', 5)}${str('C5', 6)}${str('D5', 7)}${str('E5', 8)}</row>
    <row r="6">${str('A6', 9)}${str('B6', 10)}${str('C6', 11)}${num('D6', 7.5)}${num('E6', '1.75090236E8')}</row>
    <row r="7">${str('A7', 12)}${str('B7', 13)}${str('C7', 14)}${num('D7', 2.5)}${num('E7', 290364801)}</row>
    <row r="8">${str('A8', 15)}</row>
  </sheetData></worksheet>`;
  const sharedXml = `<sst>${shared.map((value) => `<si><t>${value}</t></si>`).join('')}</sst>`;
  const xlsx = await createZip([
    { name: 'xl/sharedStrings.xml', data: sharedXml },
    { name: 'xl/worksheets/sheet1.xml', data: sheet }
  ]);

  const parsed = await parseSpdrHoldingsXlsx(xlsx);
  assert.equal(parsed.fund, 'SPY Test Trust');
  assert.equal(parsed.asOf, '17-Dec-2026');
  assert.equal(parsed.holdings.length, 2);
  assert.deepEqual(parsed.holdings[0], {
    company: 'APPLE INC',
    ticker: 'AAPL',
    cusip: '037833100',
    shares: 175090236,
    value: 0,
    weightPct: 7.5
  });
  assert.equal(parsed.holdings[1].company, 'NVIDIA CORP');
  assert.equal(parsed.holdings[1].weightPct, 2.5);
  assert.equal(parsed.summary.totalValue, 0);
  assert.equal(parsed.summary.totalShares, 175090236 + 290364801);
  assert.equal(parsed.summary.holdingsCount, 2);
  assert.equal(parsed.summary.top10Pct, 10);

  const empty = await parseSpdrHoldingsXlsx(await createZip([{ name: 'readme.txt', data: 'no sheet' }]));
  assert.equal(empty.holdings.length, 0);
});
