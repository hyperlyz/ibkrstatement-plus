import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Readable } from "node:stream";
import { lookup as lookupDns } from "node:dns/promises";
import {
  EVENT_FORMS,
  normalizeAccession,
  normalizeCik,
  parse13fInformationTable,
  parseEtfHoldingsCsv,
  parseEventFilings,
  parseSpdrHoldingsXlsx,
  parseForm4Xml,
  parseManagerSearch,
  parseSchedule13Document,
  parseSubmissions,
  selectEventDocument,
  selectInformationTable,
  summarizeHoldings
} from "./src/institutions.js";

const root = dirname(fileURLToPath(import.meta.url));
const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
const port = Number(process.env.PORT || 4187);
const host = "127.0.0.1";

const AI_BODY_LIMIT = 1024 * 1024;
const AI_TIMEOUT_MS = 120_000;
const LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const QUOTE_TIMEOUT_MS = 8_000;
const QUOTE_CACHE_MS = 45_000;
const QUOTE_SYMBOL_PATTERN = /^[A-Z0-9.^=-]{1,24}$/;
const QUOTE_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const QUOTE_CURRENCIES = { US: "USD", HK: "HKD", SH: "CNY", SZ: "CNY", BJ: "CNY" };
const QUOTE_TIME_ZONES = { US: "America/New_York", HK: "Asia/Hong_Kong", SH: "Asia/Shanghai", SZ: "Asia/Shanghai", BJ: "Asia/Shanghai" };
const QUOTE_DELAY_NOTE = "Quote data may be delayed (US and HK feeds are commonly delayed by about 15 minutes). Report asOf and ageSeconds, and never present the quote as real-time.";
const FETCH_TIMEOUT_MS = 15_000;
const FETCH_MAX_BYTES = 2 * 1024 * 1024;
const FEED_MAX_BYTES = 8 * 1024 * 1024;
const FETCH_MAX_REDIRECTS = 3;
const FETCH_MAX_TEXT = 8000;
const FEED_CACHE_MS = 5 * 60_000;
const FEED_MAX_ITEMS = 100;
// SEC EDGAR rejects requests whose User-Agent has no contact address.
const FETCH_USER_AGENT = process.env.EXTERNAL_USER_AGENT
  || "IBKR-Analytics-Plus/1.0 (local analysis; contact: contact@example.com)";
const SEC_TIMEOUT_MS = 30_000;
const SEC_CACHE_MS = 10 * 60_000;
const SEC_MAX_BYTES = 32 * 1024 * 1024;
const ETF_TIMEOUT_MS = 15_000;
const ETF_CACHE_MS = 10 * 60_000;
const ETF_MAX_BYTES = 4 * 1024 * 1024;
const ETF_FUNDS = {
  SPY: {
    name: "SPDR S&P 500 ETF Trust",
    url: "https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx",
    format: "xlsx"
  },
  DIA: {
    name: "SPDR Dow Jones Industrial Average ETF Trust",
    url: "https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-dia.xlsx",
    format: "xlsx"
  },
  ARKK: {
    name: "ARK Innovation ETF",
    url: "https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_INNOVATION_ETF_ARKK_HOLDINGS.csv"
  },
  ARKQ: {
    name: "ARK Autonomous Technology & Robotics ETF",
    url: "https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_AUTONOMOUS_TECH._%26_ROBOTICS_ETF_ARKQ_HOLDINGS.csv"
  },
  ARKW: {
    name: "ARK Next Generation Internet ETF",
    url: "https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_NEXT_GENERATION_INTERNET_ETF_ARKW_HOLDINGS.csv"
  },
  ARKG: {
    name: "ARK Genomic Revolution ETF",
    url: "https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_GENOMIC_REVOLUTION_ETF_ARKG_HOLDINGS.csv"
  },
  ARKF: {
    name: "ARK Fintech Innovation ETF",
    url: "https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_FINTECH_INNOVATION_ETF_ARKF_HOLDINGS.csv"
  },
  ARKX: {
    name: "ARK Space Exploration & Innovation ETF",
    url: "https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_SPACE_EXPLORATION_%26_INNOVATION_ETF_ARKX_HOLDINGS.csv"
  }
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(body);
}

function isAllowedOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host === request.headers.host && LOCAL_HOSTNAMES.has(parsed.hostname);
  } catch {
    return false;
  }
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > AI_BODY_LIMIT) throw new HttpError(413, "Request body too large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text.trim()) throw new HttpError(400, "Request body is empty");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
}

function parseUpstreamBaseUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new HttpError(400, "baseUrl is required");
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new HttpError(400, "baseUrl is not a valid URL");
  }
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && LOCAL_HOSTNAMES.has(url.hostname)) return url;
  throw new HttpError(400, "baseUrl must use https (http is only allowed for localhost)");
}

function normalizeAiRequest(payload) {
  const baseUrl = parseUpstreamBaseUrl(payload?.baseUrl);
  const apiKey = typeof payload?.apiKey === "string" ? payload.apiKey.trim() : "";
  const model = typeof payload?.model === "string" ? payload.model.trim() : "";
  if (!apiKey) throw new HttpError(400, "apiKey is required");
  if (!model) throw new HttpError(400, "model is required");
  if (!Array.isArray(payload?.messages) || payload.messages.length === 0) {
    throw new HttpError(400, "messages must be a non-empty array");
  }
  const tools = Array.isArray(payload.tools) && payload.tools.length ? payload.tools : null;
  const toolChoice = payload.tool_choice === "none" || payload.tool_choice === "auto" ? payload.tool_choice : undefined;
  const streamOptions = payload.stream_options?.include_usage === true ? { include_usage: true } : null;
  return {
    baseUrl,
    apiKey,
    model,
    messages: payload.messages,
    stream: payload.stream !== false,
    tools,
    toolChoice,
    streamOptions
  };
}

export function buildUpstreamEndpoint(baseUrl) {
  return `${baseUrl.toString().replace(/\/+$/, "")}/chat/completions`;
}

async function handleAiChat(request, response) {
  if (!isAllowedOrigin(request)) {
    sendJson(response, 403, { error: { message: "Cross-origin requests are not allowed" } });
    return;
  }
  if (!String(request.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
    sendJson(response, 415, { error: { message: "Content-Type must be application/json" } });
    return;
  }

  let config;
  try {
    config = normalizeAiRequest(await readJsonBody(request));
  } catch (error) {
    sendJson(response, error.status || 400, { error: { message: error.message } });
    return;
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AI_TIMEOUT_MS);
  const finish = () => {
    clearTimeout(timer);
    response.off("close", onClose);
  };
  const onClose = () => {
    if (!response.writableEnded) controller.abort();
    finish();
  };
  response.on("close", onClose);

  try {
    const upstream = await fetch(buildUpstreamEndpoint(config.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        messages: config.messages,
        stream: config.stream,
        temperature: 0.3,
        ...(config.streamOptions ? { stream_options: config.streamOptions } : {}),
        ...(config.tools ? { tools: config.tools, tool_choice: config.toolChoice || "auto" } : {})
      }),
      signal: controller.signal
    });

    response.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    if (!upstream.body) {
      response.end();
      return;
    }
    Readable.fromWeb(upstream.body)
      .on("error", (error) => response.destroy(error))
      .pipe(response);
  } catch (error) {
    if (response.headersSent || response.destroyed || response.writableEnded) {
      response.destroy();
      return;
    }
    const message = error?.message ? `Upstream request failed: ${error.message}` : "Upstream request failed";
    sendJson(response, timedOut ? 504 : 502, { error: { message } });
  }
}

export function resolveQuoteRequest(raw) {
  const input = String(raw || "").trim().toUpperCase();
  if (!input || !QUOTE_SYMBOL_PATTERN.test(input)) {
    throw new HttpError(400, "symbol must be 1-24 letters, digits, or . ^ = -");
  }
  let symbol = input;
  let market;
  let match = input.match(/^(\d{1,5})\.HK$/);
  if (match) {
    market = "HK";
    symbol = match[1];
  } else if ((match = input.match(/^([A-Z0-9.^=-]+)\.US$/))) {
    market = "US";
    symbol = match[1];
  } else if (/^\d{1,5}$/.test(input)) {
    market = "HK";
  } else if (/^\d{6}$/.test(input)) {
    market = /^[569]/.test(input) ? "SH" : /^[48]/.test(input) ? "BJ" : "SZ";
  } else {
    market = "US";
  }
  const code = market === "HK"
    ? `hk${symbol.padStart(5, "0")}`
    : `${market.toLowerCase()}${symbol}`;
  return { symbol, market, code };
}

function parseProviderTime(value, market) {
  let match = /^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(value || "");
  if (!match) match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(value || "");
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const fields = {};
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: QUOTE_TIME_ZONES[market],
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  for (const part of formatter.formatToParts(new Date(utcGuess))) {
    if (part.type !== "literal") fields[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second);
  const epoch = utcGuess - (asUtc - utcGuess);
  return { iso: new Date(epoch).toISOString(), epoch };
}

function quoteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function parseTencentQuote(text, request) {
  const escaped = request.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`v_${escaped}="([^"]*)"`, "i").exec(String(text || ""));
  if (!match || !match[1]) return null;
  const parts = match[1].split("~");
  const price = quoteNumber(parts[3]);
  if (price === null || price <= 0) return null;
  const time = parseProviderTime(parts[30], request.market);
  return {
    ok: true,
    symbol: request.symbol,
    name: parts[1] || "",
    market: request.market,
    currency: QUOTE_CURRENCIES[request.market],
    price,
    previousClose: quoteNumber(parts[4]),
    open: quoteNumber(parts[5]),
    high: quoteNumber(parts[33]),
    low: quoteNumber(parts[34]),
    change: quoteNumber(parts[31]),
    changePct: quoteNumber(parts[32]),
    providerCode: parts[2] || request.code,
    asOf: parts[30] || "",
    asOfIso: time ? time.iso : null,
    source: "tencent",
    delayed: true,
    delayNote: QUOTE_DELAY_NOTE
  };
}

function decodeProviderText(bytes) {
  try {
    return new TextDecoder("gbk").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

async function handleQuote(request, response, url, { quoteFetch, cache }) {
  if (!isAllowedOrigin(request)) {
    sendJson(response, 403, { error: { message: "Cross-origin requests are not allowed" } });
    return;
  }
  let quoteRequest;
  try {
    quoteRequest = resolveQuoteRequest(url.searchParams.get("symbol"));
  } catch (error) {
    sendJson(response, error.status || 400, { error: { message: error.message } });
    return;
  }

  const decorate = (quote) => {
    const asOfMs = quote.asOfIso ? Date.parse(quote.asOfIso) : NaN;
    return {
      ...quote,
      symbol: quoteRequest.symbol,
      servedAt: new Date().toISOString(),
      ageSeconds: Number.isFinite(asOfMs) ? Math.max(0, Math.round((Date.now() - asOfMs) / 1000)) : null
    };
  };

  const cached = cache.get(quoteRequest.code);
  if (cached && cached.expires > Date.now()) {
    sendJson(response, 200, decorate(cached.quote));
    return;
  }

  try {
    const upstream = await quoteFetch(`https://qt.gtimg.cn/q=${encodeURIComponent(quoteRequest.code)}`, {
      headers: { "User-Agent": QUOTE_USER_AGENT, Accept: "*/*" },
      signal: AbortSignal.timeout(QUOTE_TIMEOUT_MS)
    });
    if (!upstream.ok) throw new HttpError(502, `Quote provider returned HTTP ${upstream.status}`);
    const bytes = await upstream.arrayBuffer();
    const quote = parseTencentQuote(decodeProviderText(bytes), quoteRequest);
    if (!quote) {
      sendJson(response, 404, { error: { message: `Unknown symbol: ${quoteRequest.symbol}` } });
      return;
    }
    cache.set(quoteRequest.code, { expires: Date.now() + QUOTE_CACHE_MS, quote });
    sendJson(response, 200, decorate(quote));
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { error: { message: error.message } });
      return;
    }
    const message = error?.message ? `Quote request failed: ${error.message}` : "Quote request failed";
    sendJson(response, 502, { error: { message } });
  }
}

async function readSec(url, { fetchImpl, cache }) {
  const cached = cache.get(url);
  if (cached && cached.expires > Date.now()) return cached.text;
  const upstream = await fetchImpl(url, {
    headers: { "User-Agent": FETCH_USER_AGENT, Accept: "application/json,application/xml,text/xml,*/*" },
    signal: AbortSignal.timeout(SEC_TIMEOUT_MS)
  });
  if (!upstream.ok) throw new HttpError(502, `SEC EDGAR returned HTTP ${upstream.status}`);
  const contentType = String(upstream.headers.get("content-type") || "");
  const text = decodeExternalText(await readLimitedBody(upstream, SEC_MAX_BYTES), contentType);
  cache.set(url, { expires: Date.now() + SEC_CACHE_MS, text });
  return text;
}

function parseCikParam(url) {
  const raw = String(url.searchParams.get("cik") || "").trim();
  if (!/^\d{1,10}$/.test(raw)) throw new HttpError(400, "cik must be 1-10 digits");
  return normalizeCik(raw);
}

async function handleEtfHoldings(request, response, url, { fetchImpl, cache }) {
  if (!isAllowedOrigin(request)) {
    sendJson(response, 403, { error: { message: "Cross-origin requests are not allowed" } });
    return;
  }
  const fund = String(url.searchParams.get("fund") || "").trim().toUpperCase();
  const config = ETF_FUNDS[fund];
  if (!config) {
    sendJson(response, 400, { error: { message: `Unsupported ETF: ${fund || "(empty)"}` } });
    return;
  }

  const cached = cache.get(config.url);
  if (cached && cached.expires > Date.now()) {
    sendJson(response, 200, cached.payload);
    return;
  }

  try {
    const upstream = await fetchImpl(config.url, {
      headers: {
        "User-Agent": FETCH_USER_AGENT,
        Accept: config.format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*;q=0.1"
          : "text/csv,*/*;q=0.1"
      },
      signal: AbortSignal.timeout(ETF_TIMEOUT_MS)
    });
    if (!upstream.ok) throw new HttpError(502, `ETF provider returned HTTP ${upstream.status}`);
    const bytes = await readLimitedBody(upstream, ETF_MAX_BYTES);
    const parsed = config.format === "xlsx"
      ? await parseSpdrHoldingsXlsx(bytes)
      : parseEtfHoldingsCsv(decodeExternalText(bytes, String(upstream.headers.get("content-type") || "")));
    const payload = {
      ok: true,
      fund,
      name: config.name,
      asOf: parsed.asOf,
      holdings: parsed.holdings,
      summary: parsed.summary,
      source: config.url
    };
    cache.set(config.url, { expires: Date.now() + ETF_CACHE_MS, payload });
    sendJson(response, 200, payload);
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { error: { message: error.message } });
      return;
    }
    const message = error?.message ? `ETF request failed: ${error.message}` : "ETF request failed";
    sendJson(response, 502, { error: { message } });
  }
}

async function handle13f(request, response, url, { fetchImpl, cache }) {
  if (!isAllowedOrigin(request)) {
    sendJson(response, 403, { error: { message: "Cross-origin requests are not allowed" } });
    return;
  }

  try {
    if (url.pathname === "/api/13f/search") {
      const query = String(url.searchParams.get("q") || "").trim();
      if (!query || query.length > 80) throw new HttpError(400, "q must be 1-80 characters");
      const target = `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&company=${encodeURIComponent(query)}&type=13F-HR&dateb=&owner=include&count=40&output=atom`;
      const xml = await readSec(target, { fetchImpl, cache });
      sendJson(response, 200, { ok: true, query, managers: parseManagerSearch(xml) });
      return;
    }

    if (url.pathname === "/api/13f/filings") {
      const cik = parseCikParam(url);
      const text = await readSec(`https://data.sec.gov/submissions/CIK${cik}.json`, { fetchImpl, cache });
      const parsed = parseSubmissions(JSON.parse(text));
      sendJson(response, 200, { ok: true, cik, name: parsed.name, filings: parsed.filings });
      return;
    }

    if (url.pathname === "/api/sec/events") {
      const cik = parseCikParam(url);
      const limit = Math.max(1, Math.min(50, Number(url.searchParams.get("limit")) || 20));
      const text = await readSec(`https://data.sec.gov/submissions/CIK${cik}.json`, { fetchImpl, cache });
      const json = JSON.parse(text);
      sendJson(response, 200, {
        ok: true,
        cik,
        name: String(json?.name || "").trim(),
        events: parseEventFilings(json, limit)
      });
      return;
    }

    if (url.pathname === "/api/sec/event-detail") {
      const cik = parseCikParam(url);
      const accessionNumber = normalizeAccession(url.searchParams.get("accession"));
      const form = String(url.searchParams.get("form") || "").trim().toUpperCase();
      if (!accessionNumber) throw new HttpError(400, "accession must be a valid filing accession number");
      if (!EVENT_FORMS.has(form)) throw new HttpError(400, "form must be a supported event form");
      const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replace(/\D/g, "")}`;
      const indexText = await readSec(`${folder}/index.json`, { fetchImpl, cache });
      const documentName = selectEventDocument(JSON.parse(indexText), form);
      if (!documentName) throw new HttpError(404, "No document found for this filing");
      const content = await readSec(`${folder}/${encodeURIComponent(documentName)}`, { fetchImpl, cache });
      const detail = form.startsWith("4") ? parseForm4Xml(content) : parseSchedule13Document(content);
      if (!detail) throw new HttpError(422, "Unable to parse filing details");
      sendJson(response, 200, { ok: true, cik, accessionNumber, form, document: documentName, detail });
      return;
    }

    if (url.pathname === "/api/13f/holdings") {
      const cik = parseCikParam(url);
      const accessionNumber = normalizeAccession(url.searchParams.get("accession"));
      if (!accessionNumber) throw new HttpError(400, "accession must be a valid 13F accession number");

      const submissionsText = await readSec(`https://data.sec.gov/submissions/CIK${cik}.json`, { fetchImpl, cache });
      const submissions = parseSubmissions(JSON.parse(submissionsText));
      const filing = submissions.filings.find((item) => item.accessionNumber === accessionNumber) || {};
      const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNumber.replace(/\D/g, "")}`;
      const indexText = await readSec(`${folder}/index.json`, { fetchImpl, cache });
      const tableFile = selectInformationTable(JSON.parse(indexText));
      if (!tableFile) throw new HttpError(404, "No 13F information table found for this filing");
      const tableXml = await readSec(`${folder}/${encodeURIComponent(tableFile)}`, { fetchImpl, cache });
      const { holdings, summary } = summarizeHoldings(parse13fInformationTable(tableXml));
      sendJson(response, 200, {
        ok: true,
        cik,
        name: submissions.name,
        accessionNumber,
        filingDate: filing.filingDate || "",
        reportDate: filing.reportDate || "",
        holdings,
        summary
      });
      return;
    }

    throw new HttpError(404, "Unknown 13F endpoint");
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { error: { message: error.message } });
      return;
    }
    const message = error?.message ? `SEC request failed: ${error.message}` : "SEC request failed";
    sendJson(response, 502, { error: { message } });
  }
}

function isPrivateIp(address) {
  const ip = String(address || "").toLowerCase();
  if (!ip) return false;
  if (ip.includes(":")) {
    if (ip === "::1" || ip === "::") return true;
    if (/^fe80:/i.test(ip) || /^fc/i.test(ip) || /^fd/i.test(ip)) return true;
    if (/^::ffff:/i.test(ip)) return isPrivateIp(ip.replace(/^::ffff:/i, ""));
    return false;
  }
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const parts = ip.split(".").map(Number);
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [first, second] = parts;
  return first === 0
    || first === 10
    || first === 127
    || (first === 169 && second === 254)
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 100 && second >= 64 && second <= 127);
}

function isPrivateHostname(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  return isPrivateIp(host);
}

function parseExternalUrl(value) {
  if (typeof value !== "string" || !value.trim()) throw new HttpError(400, "url is required");
  if (value.length > 2048) throw new HttpError(400, "url is too long");
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new HttpError(400, "url is not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HttpError(400, "url must use http or https");
  }
  if (url.username || url.password) {
    throw new HttpError(400, "url must not contain credentials");
  }
  if (isPrivateHostname(url.hostname)) {
    throw new HttpError(400, "url must point to a public host");
  }
  return url;
}

async function assertPublicHost(url, lookupImpl) {
  if (isPrivateHostname(url.hostname)) {
    throw new HttpError(400, "url must point to a public host");
  }
  let records;
  try {
    records = await lookupImpl(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new HttpError(502, "url host could not be resolved");
  }
  if (!Array.isArray(records) || !records.length) {
    throw new HttpError(502, "url host could not be resolved");
  }
  if (records.some((record) => isPrivateIp(record.address))) {
    throw new HttpError(400, "url must point to a public host");
  }
}

async function fetchExternal(urlValue, { fetchImpl, lookupImpl, accept }) {
  let current = parseExternalUrl(urlValue);
  for (let redirects = 0; redirects <= FETCH_MAX_REDIRECTS; redirects += 1) {
    await assertPublicHost(current, lookupImpl);
    const response = await fetchImpl(current.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": FETCH_USER_AGENT, Accept: accept },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new HttpError(502, "Redirect response is missing Location");
      current = parseExternalUrl(new URL(location, current).toString());
      continue;
    }
    if (!response.ok) throw new HttpError(502, `Request returned HTTP ${response.status}`);
    return { response, url: current };
  }
  throw new HttpError(502, "Too many redirects");
}

async function readLimitedBody(response, limit) {
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > limit) throw new HttpError(413, "Response is too large");
  const reader = response.body?.getReader?.();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new HttpError(413, "Response is too large");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

function decodeExternalText(bytes, contentType) {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType || "")?.[1];
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

const HTML_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”"
};

function codePointText(code) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => codePointText(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (match, decimal) => codePointText(parseInt(decimal, 10)))
    .replace(/&([a-z]+);/gi, (match, name) => HTML_ENTITIES[name.toLowerCase()] ?? match);
}

function stripHtml(value) {
  return decodeEntities(String(value || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function cdataText(value) {
  return String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

export function extractReadableHtml(html) {
  const source = String(html || "");
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(source);
  const title = stripHtml(cdataText(titleMatch?.[1] || "")).slice(0, 200);
  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(source)?.[1]
    || /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(source)?.[1]
    || /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(source)?.[1]
    || source;
  const cleaned = article
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(nav|header|footer|aside|form|svg)\b[\s\S]*?<\/\1>/gi, " ");
  return { title, text: stripHtml(cleaned) };
}

function firstTag(block, names) {
  for (const name of names) {
    const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, "i").exec(block);
    if (match) return cdataText(match[1]);
  }
  return "";
}

function feedLink(block) {
  const attrs = [...block.matchAll(/<link\b([^>]*?)\/?>(?:<\/link>)?/gi)].map((match) => match[1]);
  const preferred = attrs.find((value) => /rel\s*=\s*["']?alternate/i.test(value)) || attrs[0] || "";
  const href = /href\s*=\s*["']([^"']+)["']/i.exec(preferred)?.[1];
  if (href) return href;
  return firstTag(block, ["link"]).trim();
}

function feedDate(block) {
  const raw = firstTag(block, ["pubDate", "published", "updated", "dc:date"]).trim();
  if (!raw) return "";
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw.slice(0, 40) : date.toISOString();
}

export function parseFeed(xml, feedUrl) {
  const source = stripHtml(firstTag(xml, ["title"])).slice(0, 200);
  const base = feedUrl ? new URL(feedUrl) : null;
  const items = [];
  for (const match of String(xml || "").matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    if (items.length >= FEED_MAX_ITEMS) break;
    const block = match[0];
    const title = stripHtml(firstTag(block, ["title"])).slice(0, 200);
    const rawLink = decodeEntities(feedLink(block)).trim();
    let url = "";
    if (rawLink) {
      try {
        url = new URL(rawLink, base || undefined).toString();
      } catch {
        url = "";
      }
    }
    const summary = stripHtml(firstTag(block, ["description", "summary", "content", "content:encoded"])).slice(0, 400);
    const publishedAt = feedDate(block);
    if (url && (title || summary)) items.push({ title, url, summary, publishedAt, source });
  }
  return { title: source, items };
}

function requirePostJson(request, response) {
  if (!isAllowedOrigin(request)) {
    sendJson(response, 403, { error: { message: "Cross-origin requests are not allowed" } });
    return false;
  }
  if (!String(request.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
    sendJson(response, 415, { error: { message: "Content-Type must be application/json" } });
    return false;
  }
  return true;
}

async function handleFetchUrl(request, response, { fetchImpl, lookupImpl }) {
  if (!requirePostJson(request, response)) return;
  let target;
  try {
    target = parseExternalUrl((await readJsonBody(request))?.url);
  } catch (error) {
    sendJson(response, error.status || 400, { error: { message: error.message } });
    return;
  }

  try {
    const { response: upstream, url: finalUrl } = await fetchExternal(target.toString(), {
      fetchImpl,
      lookupImpl,
      accept: "text/html,application/xhtml+xml,text/plain,application/json,application/xml;q=0.9,*/*;q=0.1"
    });
    const contentType = String(upstream.headers.get("content-type") || "").toLowerCase();
    const text = decodeExternalText(await readLimitedBody(upstream, FETCH_MAX_BYTES), contentType);
    let title = "";
    let body = "";
    if (contentType.includes("text/html") || (!contentType && /<html\b/i.test(text))) {
      const extracted = extractReadableHtml(text);
      title = extracted.title;
      body = extracted.text;
    } else if (contentType.includes("text/plain") || contentType.includes("application/json") || contentType.includes("xml")) {
      body = text.replace(/\s+/g, " ").trim();
    } else {
      throw new HttpError(415, `Unsupported content type: ${contentType || "unknown"}`);
    }
    const truncated = body.length > FETCH_MAX_TEXT;
    sendJson(response, 200, {
      ok: true,
      url: finalUrl.toString(),
      title,
      text: body.slice(0, FETCH_MAX_TEXT),
      truncated,
      contentType,
      fetchedAt: new Date().toISOString()
    });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { error: { message: error.message } });
      return;
    }
    const message = error?.message ? `Fetch failed: ${error.message}` : "Fetch failed";
    sendJson(response, 502, { error: { message } });
  }
}

async function handleFeed(request, response, { fetchImpl, lookupImpl, cache }) {
  if (!requirePostJson(request, response)) return;
  let target;
  try {
    target = parseExternalUrl((await readJsonBody(request))?.url);
  } catch (error) {
    sendJson(response, error.status || 400, { error: { message: error.message } });
    return;
  }

  const cacheKey = target.toString();
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    sendJson(response, 200, cached.payload);
    return;
  }

  try {
    const { response: upstream, url: finalUrl } = await fetchExternal(target.toString(), {
      fetchImpl,
      lookupImpl,
      accept: "application/rss+xml,application/atom+xml,application/xml,text/xml,*/*;q=0.1"
    });
    const contentType = String(upstream.headers.get("content-type") || "").toLowerCase();
    const xml = decodeExternalText(await readLimitedBody(upstream, FEED_MAX_BYTES), contentType);
    if (!/<(rss|feed|rdf:RDF)\b/i.test(xml)) {
      throw new HttpError(415, "URL did not return an RSS or Atom feed");
    }
    const parsed = parseFeed(xml, finalUrl.toString());
    const payload = { ok: true, url: finalUrl.toString(), title: parsed.title, items: parsed.items };
    cache.set(cacheKey, { expires: Date.now() + FEED_CACHE_MS, payload });
    sendJson(response, 200, payload);
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(response, error.status, { error: { message: error.message } });
      return;
    }
    const message = error?.message ? `Feed request failed: ${error.message}` : "Feed request failed";
    sendJson(response, 502, { error: { message } });
  }
}

function serveStatic(request, response, pathname) {
  const requestedPath = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
  const filePath = normalize(join(root, requestedPath));

  if (!filePath.startsWith(rootPrefix) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
    "Cache-Control": "no-cache",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
  });
  createReadStream(filePath).pipe(response);
}

export function createAppServer(options = {}) {
  const quoteFetch = options.quoteFetch || globalThis.fetch;
  const quoteCache = new Map();
  const externalFetch = options.externalFetch || globalThis.fetch;
  const secFetch = options.secFetch || globalThis.fetch;
  const secCache = new Map();
  const etfFetch = options.etfFetch || globalThis.fetch;
  const etfCache = new Map();
  const lookupImpl = options.lookupImpl || lookupDns;
  const feedCache = new Map();
  return createServer((request, response) => {
    const url = new URL(request.url || "/", `http://${host}:${port}`);

    if (url.pathname === "/api/etf/holdings") {
      if (request.method !== "GET") {
        response.writeHead(405, { Allow: "GET" });
        response.end();
        return;
      }
      handleEtfHoldings(request, response, url, { fetchImpl: etfFetch, cache: etfCache }).catch(() => {
        if (response.headersSent) response.destroy();
        else sendJson(response, 500, { error: { message: "Internal ETF proxy error" } });
      });
      return;
    }

    if (url.pathname === "/api/13f/search" || url.pathname === "/api/13f/filings" || url.pathname === "/api/13f/holdings" || url.pathname === "/api/sec/events" || url.pathname === "/api/sec/event-detail") {
      if (request.method !== "GET") {
        response.writeHead(405, { Allow: "GET" });
        response.end();
        return;
      }
      handle13f(request, response, url, { fetchImpl: secFetch, cache: secCache }).catch(() => {
        if (response.headersSent) response.destroy();
        else sendJson(response, 500, { error: { message: "Internal 13F proxy error" } });
      });
      return;
    }

    if (url.pathname === "/api/fetch" || url.pathname === "/api/feed") {
      if (request.method !== "POST") {
        response.writeHead(405, { Allow: "POST" });
        response.end();
        return;
      }
      const handler = url.pathname === "/api/fetch" ? handleFetchUrl : handleFeed;
      handler(request, response, { fetchImpl: externalFetch, lookupImpl, cache: feedCache }).catch(() => {
        if (response.headersSent) response.destroy();
        else sendJson(response, 500, { error: { message: "Internal external data proxy error" } });
      });
      return;
    }

    if (url.pathname === "/api/quote") {
      if (request.method !== "GET") {
        response.writeHead(405, { Allow: "GET" });
        response.end();
        return;
      }
      handleQuote(request, response, url, { quoteFetch, cache: quoteCache }).catch(() => {
        if (response.headersSent) response.destroy();
        else sendJson(response, 500, { error: { message: "Internal quote proxy error" } });
      });
      return;
    }

    if (url.pathname === "/api/ai/health") {
      if (request.method !== "GET") {
        response.writeHead(405, { Allow: "GET" });
        response.end();
        return;
      }
      sendJson(response, 200, { ok: true, service: "ai-proxy", version: 1 });
      return;
    }

    if (url.pathname === "/api/ai/chat/completions") {
      if (request.method !== "POST") {
        response.writeHead(405, { Allow: "POST" });
        response.end();
        return;
      }
      handleAiChat(request, response).catch(() => {
        if (response.headersSent) response.destroy();
        else sendJson(response, 500, { error: { message: "Internal proxy error" } });
      });
      return;
    }

    serveStatic(request, response, url.pathname);
  });
}

const isMain = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  createAppServer().listen(port, host, () => {
    console.log(`IBKR Analytics Plus: http://${host}:${port}/`);
  });
}
