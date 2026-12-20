import { readZip, readZipText } from "./vaultZip.js?v=1.0.3";

const XML_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " "
};

function decodeXmlEntities(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return match;
      }
    })
    .replace(/&#(\d+);/g, (match, decimal) => {
      try {
        return String.fromCodePoint(parseInt(decimal, 10));
      } catch {
        return match;
      }
    })
    .replace(/&([a-z]+);/gi, (match, name) => XML_ENTITIES[name.toLowerCase()] ?? match);
}

function plainText(value) {
  return decodeXmlEntities(String(value || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function xmlTag(block, tag) {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tag}>`, "i");
  const match = pattern.exec(String(block || ""));
  return match ? plainText(match[1]) : "";
}

function toNumber(value) {
  const cleaned = String(value ?? "").replace(/[,$\s]/g, "");
  if (!cleaned) return 0;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : 0;
}

export function normalizeCik(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.slice(0, 10).padStart(10, "0");
}

export function normalizeAccession(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length !== 18) return "";
  return `${digits.slice(0, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`;
}

export function parseManagerSearch(xml) {
  const managers = [];
  const seen = new Set();
  for (const match of String(xml || "").matchAll(/<(?:[\w.-]+:)?entry\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?entry>/gi)) {
    const block = match[1];
    const rawTitle = xmlTag(block, "title");
    const hrefMatch = /href\s*=\s*["']([^"']+)["']/i.exec(block);
    const href = decodeXmlEntities(hrefMatch?.[1] || "");
    const cikFromHref = /[?&]CIK=(\d{1,10})/i.exec(href)?.[1] || /\/data\/(\d{1,10})\//.exec(href)?.[1];
    const cikFromTag = xmlTag(block, "cik");
    const cikFromTitle = /\((\d{1,10})\)\s*$/.exec(rawTitle)?.[1];
    const cik = normalizeCik(cikFromTag || cikFromHref || cikFromTitle);
    const name = rawTitle.replace(/\s*\(\d{1,10}\)\s*$/, "").trim();
    if (!name || seen.has(cik)) continue;
    seen.add(cik);
    managers.push({ cik, name });
    if (managers.length >= 20) break;
  }
  return managers;
}

export function parseSubmissions(json) {
  const source = json && typeof json === "object" ? json : {};
  const recent = source.filings?.recent || {};
  const forms = Array.isArray(recent.form) ? recent.form : [];
  const accessions = Array.isArray(recent.accessionNumber) ? recent.accessionNumber : [];
  const filingDates = Array.isArray(recent.filingDate) ? recent.filingDate : [];
  const reportDates = Array.isArray(recent.reportDate) ? recent.reportDate : [];
  const byReportDate = new Map();

  for (let index = 0; index < forms.length; index += 1) {
    if (forms[index] !== "13F-HR") continue;
    const accessionNumber = normalizeAccession(accessions[index]);
    if (!accessionNumber) continue;
    const filingDate = String(filingDates[index] || "");
    const reportDate = String(reportDates[index] || "");
    const filing = { accessionNumber, filingDate, reportDate };
    const key = reportDate || accessionNumber;
    const existing = byReportDate.get(key);
    if (!existing || filingDate > existing.filingDate) byReportDate.set(key, filing);
  }

  const filings = [...byReportDate.values()].sort((a, b) =>
    b.filingDate.localeCompare(a.filingDate) || b.reportDate.localeCompare(a.reportDate)
  );

  return {
    cik: normalizeCik(source.cik),
    name: String(source.name || "").trim(),
    filings
  };
}

export function selectInformationTable(indexJson) {
  const items = indexJson?.directory?.item;
  const names = (Array.isArray(items) ? items : [])
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter((name) => typeof name === "string" && name);
  const xmlFiles = names.filter((name) =>
    /\.xml$/i.test(name)
    && !/^primary_doc/i.test(name)
    && !/^r\d+\./i.test(name)
    && !/^-?index/i.test(name)
  );
  const preferred = xmlFiles.find((name) => /info.?table|form13f|informationtable/i.test(name));
  return preferred || xmlFiles[0] || "";
}

export function parse13fInformationTable(xml) {
  const rows = [];
  const blocks = String(xml || "").matchAll(
    /<(?:[\w.-]+:)?infoTable\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?infoTable>/gi
  );
  for (const match of blocks) {
    const block = match[1];
    const issuer = xmlTag(block, "nameOfIssuer");
    const titleOfClass = xmlTag(block, "titleOfClass");
    const cusip = xmlTag(block, "cusip").toUpperCase();
    const value = toNumber(xmlTag(block, "value"));
    const shares = toNumber(xmlTag(block, "sshPrnamt"));
    const putCall = xmlTag(block, "putCall").toUpperCase();
    if (!issuer && !cusip) continue;
    rows.push({
      issuer,
      titleOfClass,
      cusip,
      value,
      shares,
      putCall: putCall === "PUT" || putCall === "CALL" ? putCall : "",
      discretion: xmlTag(block, "investmentDiscretion")
    });
  }
  return rows;
}

export function summarizeHoldings(rows) {
  const sorted = [...(rows || [])].sort((a, b) => (b.value || 0) - (a.value || 0));
  const totalValue = sorted.reduce((sum, row) => sum + (row.value || 0), 0);
  const totalShares = sorted.reduce((sum, row) => sum + (row.shares || 0), 0);
  const top10Value = sorted.slice(0, 10).reduce((sum, row) => sum + (row.value || 0), 0);
  const holdings = sorted.map((row) => ({
    ...row,
    weightPct: totalValue > 0 ? (row.value || 0) / totalValue * 100 : 0
  }));
  return {
    holdings,
    summary: {
      totalValue,
      totalShares,
      holdingsCount: holdings.length,
      top10Pct: totalValue > 0 ? top10Value / totalValue * 100 : 0
    }
  };
}

function holdingKey(row) {
  return `${String(row.cusip || row.issuer || "").toUpperCase()}|${String(row.putCall || "").toUpperCase()}`;
}

export function computeHoldingsChanges(currentRows, priorRows) {
  const hasPrior = Array.isArray(priorRows);
  const priorMap = new Map();
  if (hasPrior) {
    for (const row of priorRows) priorMap.set(holdingKey(row), row);
  }
  const currentKeys = new Set();
  const holdings = (currentRows || []).map((row) => {
    const key = holdingKey(row);
    currentKeys.add(key);
    const prior = priorMap.get(key);
    if (!hasPrior) {
      return { ...row, changeStatus: "unknown", changeShares: null, changeValue: null };
    }
    if (!prior) {
      return { ...row, changeStatus: "new", changeShares: row.shares || 0, changeValue: row.value || 0 };
    }
    const changeShares = (row.shares || 0) - (prior.shares || 0);
    return {
      ...row,
      changeStatus: changeShares > 0 ? "increased" : changeShares < 0 ? "decreased" : "unchanged",
      changeShares,
      changeValue: (row.value || 0) - (prior.value || 0)
    };
  });
  const exited = hasPrior
    ? (priorRows || [])
      .filter((row) => !currentKeys.has(holdingKey(row)))
      .map((row) => ({
        ...row,
        changeStatus: "exited",
        changeShares: -(row.shares || 0),
        changeValue: -(row.value || 0)
      }))
    : [];
  return { holdings, exited };
}

export const EVENT_FORMS = new Set(["SC 13D", "SC 13D/A", "SC 13G", "SC 13G/A", "4", "4/A"]);

export function parseEventFilings(json, limit = 20) {
  const source = json && typeof json === "object" ? json : {};
  const recent = source.filings?.recent || {};
  const forms = Array.isArray(recent.form) ? recent.form : [];
  const accessions = Array.isArray(recent.accessionNumber) ? recent.accessionNumber : [];
  const filingDates = Array.isArray(recent.filingDate) ? recent.filingDate : [];
  const descriptions = Array.isArray(recent.primaryDocDescription) ? recent.primaryDocDescription : [];
  const cik = normalizeCik(source.cik);
  const events = [];
  const seen = new Set();

  for (let index = 0; index < forms.length; index += 1) {
    const form = String(forms[index] || "").trim().toUpperCase();
    if (!EVENT_FORMS.has(form)) continue;
    const accessionNumber = normalizeAccession(accessions[index]);
    if (!accessionNumber || seen.has(accessionNumber)) continue;
    seen.add(accessionNumber);
    events.push({
      form,
      filingDate: String(filingDates[index] || ""),
      accessionNumber,
      description: String(descriptions[index] || "").trim(),
      url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replace(/\D/g, "")}/${accessionNumber}-index.htm`
    });
  }

  events.sort((a, b) => b.filingDate.localeCompare(a.filingDate));
  const bounded = Math.max(1, Math.min(50, Number(limit) || 20));
  return events.slice(0, bounded);
}

function xmlBlocks(block, tag) {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tag}>`, "gi");
  return [...String(block || "").matchAll(pattern)].map((match) => match[1]);
}

export function parseForm4Xml(xml) {
  const source = String(xml || "");
  if (!/<(?:[\w.-]+:)?ownershipDocument\b/i.test(source)) return null;
  const issuerBlock = xmlBlocks(source, "issuer")[0] || "";
  const ownerBlock = xmlBlocks(source, "reportingOwner")[0] || "";
  const issuer = xmlTag(issuerBlock, "issuerName");
  const ticker = xmlTag(issuerBlock, "issuerTradingSymbol").toUpperCase();
  const owner = xmlTag(ownerBlock, "rptOwnerName");
  const transactions = [];

  for (const tag of ["nonDerivativeTransaction", "derivativeTransaction"]) {
    for (const block of xmlBlocks(source, tag)) {
      const shares = toNumber(xmlTag(block, "transactionShares"));
      const code = xmlTag(block, "transactionCode").toUpperCase();
      const side = xmlTag(block, "transactionAcquiredDisposedCode").toUpperCase();
      const direction = side === "A" ? "acquired" : side === "D" ? "disposed" : "";
      if (!shares && !code && !direction) continue;
      transactions.push({
        securityTitle: xmlTag(block, "securityTitle"),
        date: xmlTag(block, "transactionDate"),
        code,
        direction,
        shares,
        price: toNumber(xmlTag(block, "transactionPricePerShare"))
      });
    }
  }

  if (!issuer && !ticker && !transactions.length) return null;
  let sharesAcquired = 0;
  let sharesDisposed = 0;
  for (const transaction of transactions) {
    if (transaction.direction === "acquired") sharesAcquired += transaction.shares;
    else if (transaction.direction === "disposed") sharesDisposed += transaction.shares;
  }
  const direction = sharesAcquired > 0 && sharesDisposed > 0
    ? "mixed"
    : sharesAcquired > 0 ? "acquired" : sharesDisposed > 0 ? "disposed" : "unknown";
  return {
    issuer,
    ticker,
    owner,
    direction,
    shares: sharesAcquired + sharesDisposed,
    sharesAcquired,
    sharesDisposed,
    transactions
  };
}

export function parseSchedule13Document(content) {
  const source = String(content || "");
  const hasXmlFields = /<(?:[\w.-]+:)?(?:edgarSubmission|schedule13[gd]|issuerName|percentOfClass)\b/i.test(source);
  let issuer = "";
  let classOfSecurities = "";
  let sharesRaw = "";
  let percentRaw = "";
  let eventDate = "";

  if (hasXmlFields) {
    issuer = xmlTag(source, "issuerName");
    classOfSecurities = xmlTag(source, "classOfSecurities");
    sharesRaw = xmlTag(source, "aggregateAmountOwned")
      || xmlTag(source, "aggregateAmountBeneficiallyOwned")
      || xmlTag(source, "sharesBeneficiallyOwned");
    percentRaw = xmlTag(source, "percentOfClass");
    eventDate = xmlTag(source, "dateOfEvent") || xmlTag(source, "eventDateRequiresFilingThisStatement");
  }

  const plain = plainText(source);
  if (!issuer) {
    const match = /([A-Z0-9][A-Z0-9 &.,'/-]{1,80}?)\s*\(\s*NAME OF ISSUER\s*\)/i.exec(plain);
    if (match) issuer = match[1].trim();
  }
  if (!classOfSecurities) {
    const match = /([A-Z0-9][A-Z0-9 &.,'/-]{1,50}?)\s*\(\s*TITLE OF CLASS OF SECURITIES\s*\)/i.exec(plain);
    if (match) classOfSecurities = match[1].trim();
  }
  if (!sharesRaw) {
    const match = /(?:AGGREGATE\s+AMOUNT\s+BENEFICIALLY\s+OWNED(?:\s+BY\s+EACH\s+REPORTING\s+PERSON)?|AMOUNT\s+BENEFICIALLY\s+OWNED)[^0-9]{0,80}([0-9][0-9,]*)/i.exec(plain);
    if (match) sharesRaw = match[1];
  }
  if (!percentRaw) {
    const match = /(?:PERCENT\s+OF\s+CLASS|PERCENTAGE\s+OF\s+CLASS)[^%]{0,120}?([0-9]+(?:\.[0-9]+)?)\s*%/i.exec(plain);
    if (match) percentRaw = match[1];
  }
  if (!eventDate) {
    const match = /(?:DATE\s+OF\s+EVENT|EVENT\s+DATE)[^0-9]{0,30}([0-9]{1,4}[/-][0-9]{1,2}[/-][0-9]{1,4})/i.exec(plain);
    if (match) eventDate = match[1];
  }

  const shares = toNumber(sharesRaw);
  const percent = toNumber(percentRaw);
  if (!issuer && !shares && !percent) return null;
  return {
    issuer,
    ticker: "",
    owner: "",
    classOfSecurities,
    eventDate,
    direction: "stake",
    shares,
    sharesAcquired: 0,
    sharesDisposed: 0,
    percent,
    transactions: []
  };
}

export function selectEventDocument(indexJson, form) {
  const items = indexJson?.directory?.item;
  const names = (Array.isArray(items) ? items : [])
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter((name) => typeof name === "string" && name && !name.includes("/"));
  const xmls = names.filter((name) =>
    /\.xml$/i.test(name)
    && !/^R\d+\./i.test(name)
    && !/filing ?summary|metalinks|xbrl/i.test(name)
  );
  if (String(form || "").trim().toUpperCase().startsWith("4")) {
    return xmls.find((name) => /ownership|form4|primary_doc/i.test(name)) || xmls[0] || "";
  }
  const primaryXml = xmls.find((name) => /schedule13|sc13|primary_doc|13[gd]/i.test(name));
  if (primaryXml) return primaryXml;
  const docs = names.filter((name) =>
    /\.(?:html?|txt)$/i.test(name)
    && !/^R\d+\./i.test(name)
    && !/index/i.test(name)
  );
  return docs.find((name) => /primary|schedule13|sc13|13[gd]/i.test(name)) || docs[0] || xmls[0] || "";
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const source = String(text || "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

function findColumn(headers, candidates) {
  for (const candidate of candidates) {
    const index = headers.findIndex((header) => header === candidate);
    if (index !== -1) return index;
  }
  return headers.findIndex((header) => candidates.some((candidate) => header.includes(candidate)));
}

function decodeXlsxString(xml) {
  return decodeXmlEntities([...String(xml || "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((match) => match[1]).join(""));
}

function parseXlsxSharedStrings(xml) {
  return [...String(xml || "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((match) => decodeXlsxString(match[1]));
}

function xlsxColumnIndex(ref) {
  const letters = /^([A-Z]+)/i.exec(String(ref || ""))?.[1]?.toUpperCase() || "";
  let index = 0;
  for (const char of letters) index = index * 26 + char.charCodeAt(0) - 64;
  return index - 1;
}

function parseXlsxRows(sheetXml, sharedStrings) {
  const rows = [];
  for (const rowMatch of String(sheetXml || "").matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    let nextColumn = 0;
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] || "";
      const ref = /\br\s*=\s*"([^"]+)"/i.exec(attrs)?.[1] || "";
      const type = /\bt\s*=\s*"([^"]+)"/i.exec(attrs)?.[1] || "";
      const column = ref ? xlsxColumnIndex(ref) : nextColumn;
      nextColumn = column + 1;
      let value = "";
      if (type === "s") {
        const index = Number(/<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body)?.[1]);
        value = Number.isInteger(index) ? sharedStrings[index] || "" : "";
      } else if (type === "inlineStr") {
        value = decodeXlsxString(body);
      } else {
        const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body)?.[1] ?? "";
        value = decodeXmlEntities(raw);
      }
      cells[column] = value;
    }
    rows.push(Array.from(cells, (cell) => String(cell ?? "").trim()));
  }
  return rows;
}

export async function parseSpdrHoldingsXlsx(input) {
  const empty = { fund: "", asOf: "", holdings: [], summary: { totalValue: 0, totalShares: 0, holdingsCount: 0, top10Pct: 0 } };
  const entries = await readZip(input);
  const sharedEntry = entries.find((entry) => /^xl\/sharedStrings\.xml$/i.test(entry.name));
  const sharedStrings = sharedEntry ? parseXlsxSharedStrings(readZipText(sharedEntry)) : [];
  const sheetEntry = entries.find((entry) => /^xl\/worksheets\/sheet1\.xml$/i.test(entry.name))
    || entries.find((entry) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(entry.name));
  if (!sheetEntry) return empty;
  const rows = parseXlsxRows(readZipText(sheetEntry), sharedStrings);

  let fund = "";
  let asOf = "";
  let headerIndex = -1;
  for (let index = 0; index < Math.min(rows.length, 20); index += 1) {
    const row = rows[index];
    const label = String(row[0] || "").replace(/:$/, "").trim().toLowerCase();
    if (label === "fund name") fund = String(row[1] || "").trim();
    else if (label === "holdings") asOf = String(row[1] || "").replace(/^as of\s+/i, "").trim();
    if (label === "name" && row.some((cell) => /^weight$/i.test(cell))) {
      headerIndex = index;
      break;
    }
  }
  if (headerIndex === -1) return empty;

  const headers = rows[headerIndex].map((cell) => cell.toLowerCase());
  const column = (...names) => headers.findIndex((cell) => names.includes(cell));
  const nameCol = column("name", "company", "issuer");
  const tickerCol = column("ticker", "ticker symbol");
  const cusipCol = column("identifier", "cusip");
  const sharesCol = column("shares held", "shares");
  const weightCol = column("weight", "weight (%)");

  const parsed = [];
  for (const row of rows.slice(headerIndex + 1)) {
    if (!row.some((cell) => cell)) continue;
    const company = String(row[nameCol] || "").trim();
    const ticker = String(row[tickerCol] || "").trim().toUpperCase();
    const cusip = String(row[cusipCol] || "").trim().toUpperCase();
    const sharesRaw = String(row[sharesCol] || "").trim().replace(/,/g, "");
    const shares = Number(sharesRaw);
    if (!company || !ticker || !cusip || !sharesRaw || !Number.isFinite(shares)) {
      if (parsed.length) break;
      continue;
    }
    parsed.push({
      company,
      ticker,
      cusip,
      shares,
      value: 0,
      weightPct: toNumber(row[weightCol])
    });
  }

  parsed.sort((a, b) => b.weightPct - a.weightPct);
  const top10Pct = parsed.slice(0, 10).reduce((sum, row) => sum + row.weightPct, 0);
  return {
    fund,
    asOf,
    holdings: parsed,
    summary: {
      totalValue: 0,
      totalShares: parsed.reduce((sum, row) => sum + row.shares, 0),
      holdingsCount: parsed.length,
      top10Pct
    }
  };
}

export function parseEtfHoldingsCsv(text) {
  const rows = parseCsvRows(String(text || "").replace(/^﻿/, ""));
  if (!rows.length) return { fund: "", asOf: "", holdings: [], summary: { totalValue: 0, totalShares: 0, holdingsCount: 0, top10Pct: 0 } };

  const headerIndex = rows.slice(0, 5).findIndex((row) => {
    const normalized = row.map((cell) => cell.trim().toLowerCase());
    return normalized.some((cell) => cell === "company" || cell === "ticker" || cell === "shares");
  });
  if (headerIndex === -1) return { fund: "", asOf: "", holdings: [], summary: { totalValue: 0, totalShares: 0, holdingsCount: 0, top10Pct: 0 } };

  const headers = rows[headerIndex].map((cell) => cell.trim().toLowerCase());
  const cols = {
    date: findColumn(headers, ["date"]),
    fund: findColumn(headers, ["fund"]),
    company: findColumn(headers, ["company"]),
    ticker: findColumn(headers, ["ticker"]),
    cusip: findColumn(headers, ["cusip"]),
    shares: findColumn(headers, ["shares"]),
    value: findColumn(headers, ["market value ($)", "market value", "value"]),
    weight: findColumn(headers, ["weight (%)", "weight"])
  };
  const cellAt = (row, index) => (index >= 0 ? String(row[index] ?? "").trim() : "");
  const parsed = [];
  let fund = "";
  let asOf = "";

  for (const row of rows.slice(headerIndex + 1)) {
    const company = cellAt(row, cols.company);
    const ticker = cellAt(row, cols.ticker);
    if (!company && !ticker) continue;
    const value = toNumber(cellAt(row, cols.value));
    const shares = toNumber(cellAt(row, cols.shares));
    if (!fund) fund = cellAt(row, cols.fund);
    if (!asOf) asOf = cellAt(row, cols.date);
    parsed.push({
      company,
      ticker: ticker.toUpperCase(),
      cusip: cellAt(row, cols.cusip).toUpperCase(),
      shares,
      value,
      weightPct: toNumber(cellAt(row, cols.weight))
    });
  }

  const normalized = parsed.map((row) => ({ ...row, issuer: row.company }));
  const { holdings, summary } = summarizeHoldings(normalized);
  return {
    fund,
    asOf,
    holdings: holdings.map((row) => ({
      company: row.company,
      ticker: row.ticker,
      cusip: row.cusip,
      shares: row.shares,
      value: row.value,
      weightPct: row.weightPct
    })),
    summary
  };
}
