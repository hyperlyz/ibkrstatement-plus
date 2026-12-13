const MAX_ROWS = 200;
const MAX_RESULT_CHARS = 24000;
const TRUNCATABLE_KEYS = [
  "trades",
  "positions",
  "closedPositions",
  "items",
  "payments",
  "days",
  "months",
  "symbols",
  "rates",
  "changes",
  "assetAllocation",
  "currencyExposure",
  "rows",
  "sections",
  "recentTrades"
];

function round(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
}

const money = (value) => round(value, 2);

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function readString(value, name, maxLength = 64) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string") throw new Error(`${name} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length > maxLength) throw new Error(`${name} is too long`);
  return trimmed;
}

function readDate(value, name) {
  const text = readString(value, name);
  if (!text) return "";
  if (!MONTH_PATTERN.test(text) && !DAY_PATTERN.test(text)) {
    throw new Error(`${name} must be YYYY-MM or YYYY-MM-DD`);
  }
  return text;
}

function readLimit(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(MAX_ROWS, Math.max(1, Math.floor(number)));
}

function dayBound(value, edge) {
  if (!value) return "";
  if (!MONTH_PATTERN.test(value)) return value;
  return `${value}-${edge === "start" ? "01" : "31"}`;
}

function normalize(value) {
  return String(value || "").toUpperCase();
}

function matchesSymbol(row, query) {
  if (!query) return true;
  const target = normalize(query);
  return normalize(row.symbol) === target || normalize(row.baseSymbol) === target;
}

function matchesCategory(row, query) {
  return !query || normalize(row.assetCategory) === normalize(query);
}

function inDayRange(value, from, to) {
  if (!value) return false;
  const day = String(value).slice(0, 10);
  const start = dayBound(from, "start");
  const end = dayBound(to, "end");
  if (start && day < start) return false;
  if (end && day > end) return false;
  return true;
}

function inMonthRange(value, from, to) {
  if (!value) return false;
  const month = String(value).slice(0, 7);
  const start = from ? from.slice(0, 7) : "";
  const end = to ? to.slice(0, 7) : "";
  if (start && month < start) return false;
  if (end && month > end) return false;
  return true;
}

function weightOf(position, navTotal) {
  const value = Math.abs(position.baseValue ?? position.value ?? 0);
  return navTotal ? round((value / navTotal) * 100) : null;
}

function compactPosition(position, navTotal) {
  return {
    symbol: position.symbol || "",
    assetCategory: position.assetCategory || "",
    side: position.side || "",
    quantity: round(position.quantity, 4),
    currency: position.currency || "",
    value: money(position.value),
    valueBase: money(position.baseValue),
    costBasisBase: money(position.baseCostBasis),
    unrealizedPLBase: money(position.baseUnrealizedPL),
    weightPct: weightOf(position, navTotal),
    multiplier: position.multiplier || 1,
    ...(position.isOption ? {
      optionType: position.optionType || "",
      strikePrice: position.strikePrice || null,
      expiry: position.expiry || ""
    } : {})
  };
}

function listPositions(data, args) {
  const symbol = readString(args.symbol, "symbol");
  const assetCategory = readString(args.assetCategory, "assetCategory", 32);
  const limit = readLimit(args.limit, 25);
  const sortBy = readString(args.sortBy, "sortBy", 24) || "value";
  const navTotal = Number(data.nav?.total) || 0;

  const matched = (data.positions || []).filter((position) =>
    matchesSymbol(position, symbol) && matchesCategory(position, assetCategory)
  );
  const sorters = {
    value: (a, b) => Math.abs(b.baseValue ?? b.value ?? 0) - Math.abs(a.baseValue ?? a.value ?? 0),
    pnl: (a, b) => Math.abs(b.baseUnrealizedPL ?? b.unrealizedPL ?? 0) - Math.abs(a.baseUnrealizedPL ?? a.unrealizedPL ?? 0),
    symbol: (a, b) => String(a.symbol).localeCompare(String(b.symbol))
  };
  const sorted = [...matched].sort(sorters[sortBy] || sorters.value);

  return {
    result: {
      currency: data.baseCurrency || "USD",
      total: matched.length,
      returned: Math.min(limit, matched.length),
      hasMore: matched.length > limit,
      positions: sorted.slice(0, limit).map((position) => compactPosition(position, navTotal))
    },
    summary: `list_positions(${matched.length})`
  };
}

function getPosition(data, args) {
  const symbol = readString(args.symbol, "symbol", 64);
  if (!symbol) throw new Error("symbol is required");
  const navTotal = Number(data.nav?.total) || 0;
  const position = (data.positions || []).find((item) => matchesSymbol(item, symbol));
  if (!position) {
    return {
      result: { found: false, symbol, currency: data.baseCurrency || "USD" },
      summary: `get_position(${symbol}: not found)`
    };
  }
  return {
    result: {
      found: true,
      currency: data.baseCurrency || "USD",
      position: {
        ...compactPosition(position, navTotal),
        baseSymbol: position.baseSymbol || "",
        closePrice: money(position.closePrice),
        exchangeRate: round(position.exchangeRate, 6),
        dividends: money(position.dividends),
        baseDividends: money(position.baseDividends),
        dilutedUnitCost: money(position.dilutedUnitCost)
      }
    },
    summary: `get_position(${symbol})`
  };
}

function readValue(row, keys) {
  if (!row) return "";
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return "";
}

function readNumberField(row, keys) {
  const value = readValue(row, keys);
  if (value === "") return null;
  const number = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(number) ? number : null;
}

function instrumentInfoRows(data) {
  const rows = [];
  for (const [name, list] of Object.entries(data.sectionRows || {})) {
    if (/financial instrument|金融工具/i.test(name) && Array.isArray(list)) rows.push(...list);
  }
  return rows;
}

function findInstrumentInfo(data, symbol) {
  const target = normalize(symbol);
  const rows = instrumentInfoRows(data);
  return rows.find((row) => normalize(readValue(row, ["Symbol", "代码", "股票代码"])) === target)
    || rows.find((row) => normalize(readValue(row, ["Underlying", "标的", "底层"])) === target)
    || null;
}

function findMtmPrice(data, symbol) {
  const target = normalize(symbol);
  for (const [name, rows] of Object.entries(data.sectionRows || {})) {
    if (!/mark-to-market|按市值/i.test(name) || !Array.isArray(rows)) continue;
    for (const row of rows) {
      if (normalize(readValue(row, ["Symbol", "代码"])) !== target) continue;
      const price = readNumberField(row, ["Current Price", "当前价格", "当前 价格", "Close Price", "收盘价格"]);
      if (price) return price;
    }
  }
  return null;
}

function exactOrUnderlying(rows, target) {
  const exact = rows.filter((row) => normalize(row.symbol) === target);
  return exact.length ? exact : rows.filter((row) => normalize(row.baseSymbol) === target);
}

function getInstrument(data, args) {
  const symbol = readString(args.symbol, "symbol", 64);
  if (!symbol) throw new Error("symbol is required");
  const target = normalize(symbol);
  const info = findInstrumentInfo(data, symbol);
  const navTotal = Number(data.nav?.total) || 0;
  const positions = data.positions || [];
  const position = positions.find((item) => normalize(item.symbol) === target)
    || positions.find((item) => normalize(item.baseSymbol) === target)
    || null;
  const closed = exactOrUnderlying(data.closedPositions || [], target);
  const trades = exactOrUnderlying(data.tradeDetails || [], target);
  const dividendKey = Object.keys(data.dividendIncome?.bySymbolBase || {})
    .find((key) => normalize(key) === target);
  const dividendRows = (data.dividendIncome?.rows || [])
    .filter((row) => normalize(row.symbol) === target);

  const instrument = info ? {
    description: String(readValue(info, ["Description", "描述", "名称"])),
    assetCategory: String(readValue(info, ["Asset Category", "资产分类", "资产类别"])) || position?.assetCategory || "",
    type: String(readValue(info, ["Type", "类型"])),
    exchange: String(readValue(info, ["Listing Exch", "上市交易所", "交易所"])),
    multiplier: readNumberField(info, ["Multiplier", "乘数", "合约乘数"]),
    underlying: String(readValue(info, ["Underlying", "标的", "底层"]))
  } : null;

  const closedBlock = closed.length ? {
    count: closed.length,
    realizedPLBase: money(closed.reduce((sum, row) => sum + (Number(row.realizedPL) || 0), 0)),
    lastCloseDate: closed
      .map((row) => String(row.closeDate || "").slice(0, 10))
      .filter(Boolean)
      .sort()
      .at(-1) || ""
  } : null;

  const sortedTrades = [...trades].sort((a, b) => String(b.dateTime).localeCompare(String(a.dateTime)));
  const tradeBlock = trades.length ? {
    count: trades.length,
    buys: trades.filter((trade) => normalize(trade.side) === "BUY").length,
    sells: trades.filter((trade) => normalize(trade.side) === "SELL").length,
    commissionsBase: money(trades.reduce((sum, trade) => sum + (Number(trade.baseCommission) || 0), 0)),
    grossValueBase: money(trades.reduce((sum, trade) => sum + (Number(trade.baseGrossValue) || 0), 0)),
    realizedPLBase: money(trades.reduce((sum, trade) => sum + (Number(trade.baseRealizedPL) || 0), 0)),
    firstDate: trades.map((trade) => String(trade.date || "").slice(0, 10)).filter(Boolean).sort()[0] || "",
    lastDate: trades.map((trade) => String(trade.date || "").slice(0, 10)).filter(Boolean).sort().at(-1) || "",
    recentTrades: sortedTrades.slice(0, 5).map((trade) => ({
      date: trade.date,
      side: trade.side,
      quantity: round(trade.quantity, 4),
      price: money(trade.price),
      currency: trade.currency,
      realizedPLBase: money(trade.baseRealizedPL)
    }))
  } : null;

  const dividendBlock = (dividendKey || dividendRows.length) ? {
    totalBase: money(dividendKey
      ? data.dividendIncome.bySymbolBase[dividendKey]
      : dividendRows.reduce((sum, row) => sum + (Number(row.baseAmount) || 0), 0)),
    paymentCount: dividendRows.length,
    lastDate: dividendRows.map((row) => row.date).sort().at(-1) || ""
  } : null;

  const positionPrice = Number(position?.closePrice);
  const priceValue = Number.isFinite(positionPrice) && positionPrice > 0
    ? positionPrice
    : findMtmPrice(data, symbol);
  const price = priceValue !== null ? {
    value: money(priceValue),
    currency: position?.currency || sortedTrades[0]?.currency || data.baseCurrency || "USD",
    source: "statement",
    asOf: data.accountInfo?.period || "",
    delayed: true,
    note: "Statement snapshot price; not a live quote."
  } : null;

  const found = Boolean(info || position || closedBlock || tradeBlock || dividendBlock);
  if (!found) {
    return {
      result: { found: false, symbol, currency: data.baseCurrency || "USD" },
      summary: `get_instrument(${symbol}: not found)`
    };
  }

  return {
    result: {
      found: true,
      symbol: String(readValue(info, ["Symbol", "代码", "股票代码"])) || position?.symbol || symbol,
      currency: data.baseCurrency || "USD",
      instrument,
      position: position ? compactPosition(position, navTotal) : null,
      realized: closedBlock,
      trades: tradeBlock,
      dividends: dividendBlock,
      price,
      warnings: [
        ...(info ? [] : ["instrumentInfoMissing"]),
        ...(price ? [] : ["priceUnavailable"])
      ]
    },
    summary: `get_instrument(${String(readValue(info, ["Symbol", "代码", "股票代码"])) || position?.symbol || symbol})`
  };
}

const QUOTE_UNAVAILABLE_NOTE = "Quotes require the local server (npm run serve) so the same-origin /api/quote proxy can reach the market data provider. Static hosting cannot fetch quotes.";

async function getQuote(data, args, context) {
  const symbol = readString(args.symbol, "symbol", 24);
  if (!symbol) throw new Error("symbol is required");
  if (typeof context?.fetchQuote !== "function") {
    return {
      result: { available: false, symbol, reason: "quoteProxyUnavailable", note: QUOTE_UNAVAILABLE_NOTE },
      summary: `get_quote(${symbol}: unavailable)`
    };
  }
  try {
    const quote = await context.fetchQuote(symbol);
    return {
      result: { available: true, ...quote },
      summary: `get_quote(${symbol}: ${quote.price} ${quote.currency || ""} @ ${quote.asOf || "unknown"}${quote.delayed ? ", delayed" : ""})`
    };
  } catch (error) {
    return {
      result: {
        available: false,
        symbol,
        reason: error?.code || "quoteUnavailable",
        note: error instanceof Error ? error.message : QUOTE_UNAVAILABLE_NOTE
      },
      summary: `get_quote(${symbol}: unavailable)`
    };
  }
}

function listClosedPositions(data, args) {
  const symbol = readString(args.symbol, "symbol");
  const limit = readLimit(args.limit, 100);
  const matched = (data.closedPositions || []).filter((row) => matchesSymbol(row, symbol));
  const sorted = [...matched].sort((a, b) =>
    Math.abs(Number(b.realizedPL) || 0) - Math.abs(Number(a.realizedPL) || 0)
  );
  const totalRealized = matched.reduce((sum, row) => sum + (Number(row.realizedPL) || 0), 0);
  return {
    result: {
      currency: data.baseCurrency || "USD",
      total: matched.length,
      returned: Math.min(limit, matched.length),
      hasMore: matched.length > limit,
      realizedPLTotal: money(totalRealized),
      closedPositions: sorted.slice(0, limit).map((row) => ({
        symbol: row.symbol || "",
        baseSymbol: row.baseSymbol || "",
        assetCategory: row.assetCategory || "",
        realizedPL: money(row.realizedPL),
        closeDate: String(row.closeDate || "").slice(0, 10)
      }))
    },
    summary: `list_closed_positions(${matched.length})`
  };
}

function listTrades(data, args) {
  const symbol = readString(args.symbol, "symbol");
  const assetCategory = readString(args.assetCategory, "assetCategory", 32);
  const side = readString(args.side, "side", 8);
  const from = readDate(args.from, "from");
  const to = readDate(args.to, "to");
  const limit = readLimit(args.limit, 50);
  const sortBy = readString(args.sortBy, "sortBy", 16) || "date_desc";

  const matched = (data.tradeDetails || []).filter((trade) =>
    matchesSymbol(trade, symbol) &&
    matchesCategory(trade, assetCategory) &&
    (!side || normalize(trade.side) === normalize(side)) &&
    (from || to ? inDayRange(trade.date, from, to) : true)
  );

  const sorted = [...matched].sort((a, b) => sortBy === "date_asc"
    ? String(a.dateTime).localeCompare(String(b.dateTime))
    : String(b.dateTime).localeCompare(String(a.dateTime)));

  const totals = matched.reduce((acc, trade) => ({
    baseRealizedPL: acc.baseRealizedPL + (Number(trade.baseRealizedPL) || 0),
    baseCommission: acc.baseCommission + (Number(trade.baseCommission) || 0),
    grossValueBase: acc.grossValueBase + (Number(trade.baseGrossValue) || 0)
  }), { baseRealizedPL: 0, baseCommission: 0, grossValueBase: 0 });

  return {
    result: {
      currency: data.baseCurrency || "USD",
      total: matched.length,
      returned: Math.min(limit, matched.length),
      hasMore: matched.length > limit,
      totals: {
        realizedPLBase: money(totals.baseRealizedPL),
        commissionBase: money(totals.baseCommission),
        grossValueBase: money(totals.grossValueBase)
      },
      trades: sorted.slice(0, limit).map((trade) => ({
        date: trade.date,
        month: trade.month,
        symbol: trade.symbol,
        assetCategory: trade.assetCategory,
        side: trade.side,
        quantity: round(trade.quantity, 4),
        price: money(trade.price),
        currency: trade.currency,
        proceeds: money(trade.proceeds),
        commission: money(trade.commission),
        realizedPL: money(trade.realizedPL),
        realizedPLBase: money(trade.baseRealizedPL)
      }))
    },
    summary: `list_trades(${matched.length})`
  };
}

function getMonthly(data, args) {
  const from = readDate(args.from, "from");
  const to = readDate(args.to, "to");
  const rows = (data.monthlySummary || []).filter((row) => inMonthRange(row.month, from, to));
  return {
    result: {
      currency: data.baseCurrency || "USD",
      total: rows.length,
      months: rows.map((row) => ({
        month: row.month,
        net: money(row.net),
        stocksPL: money(row.stocksPL),
        optionsPL: money(row.optionsPL),
        forexPL: money(row.forexPL),
        optionsPremium: money(row.optionsPremium),
        interest: money(row.interest),
        fees: money(row.fees),
        commissions: money(row.commissions),
        syepIncome: money(row.syepIncome)
      }))
    },
    summary: `get_monthly(${rows.length})`
  };
}

function getDaily(data, args) {
  const from = readDate(args.from, "from");
  const to = readDate(args.to, "to");
  const limit = readLimit(args.limit, 90);
  const rows = (data.dailyTradeStats || []).filter((row) => inDayRange(row.date, from, to));
  return {
    result: {
      currency: data.baseCurrency || "USD",
      total: rows.length,
      returned: Math.min(limit, rows.length),
      hasMore: rows.length > limit,
      days: rows.slice(-limit).map((row) => ({
        date: row.date,
        tradeCount: row.tradeCount,
        realizedPL: money(row.realizedPL),
        grossTradeValue: money(row.grossTradeValue),
        commissions: money(row.commissions),
        symbolCount: row.symbolCount ?? (row.symbols || []).length
      }))
    },
    summary: `get_daily(${rows.length})`
  };
}

function listDividends(data, args) {
  const symbol = readString(args.symbol, "symbol");
  const from = readDate(args.from, "from");
  const to = readDate(args.to, "to");
  const limit = readLimit(args.limit, 50);
  const bySymbol = data.dividendIncome?.bySymbolBase || {};
  const rows = Object.entries(bySymbol)
    .filter(([name]) => !symbol || normalize(name) === normalize(symbol))
    .map(([name, amount]) => ({ symbol: name, amountBase: money(amount) }))
    .sort((a, b) => Math.abs(b.amountBase) - Math.abs(a.amountBase));
  const payments = (data.dividendIncome?.rows || [])
    .filter((row) =>
      (!symbol || normalize(row.symbol) === normalize(symbol)) &&
      (from || to ? inDayRange(row.date, from, to) : true)
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    result: {
      currency: data.baseCurrency || "USD",
      totalBase: money(data.dividendIncome?.total),
      count: rows.length,
      returned: Math.min(limit, rows.length),
      hasMore: rows.length > limit,
      symbols: rows.slice(0, limit),
      paymentCount: payments.length,
      payments: payments.slice(0, limit).map((row) => ({
        date: row.date,
        month: row.month,
        symbol: row.symbol,
        currency: row.currency,
        description: row.description,
        amount: money(row.amount),
        amountBase: money(row.baseAmount)
      }))
    },
    summary: `list_dividends(${rows.length})`
  };
}

const CASH_CATEGORIES = ["interest", "fees", "withholdingTax", "deposits", "forex", "syep"];

function listCashItems(data, args) {
  const category = readString(args.category, "category", 24);
  if (category && !CASH_CATEGORIES.includes(category)) {
    throw new Error(`category must be one of: ${CASH_CATEGORIES.join(", ")}`);
  }
  const symbol = readString(args.symbol, "symbol");
  const from = readDate(args.from, "from");
  const to = readDate(args.to, "to");
  const limit = readLimit(args.limit, 100);
  const matched = (data.cashDetails || []).filter((row) =>
    (!category || row.category === category) &&
    (!symbol || normalize(row.symbol) === normalize(symbol)) &&
    (from || to ? inDayRange(row.date, from, to) : true)
  );
  const totalsByCategory = {};
  for (const row of matched) {
    totalsByCategory[row.category] = (totalsByCategory[row.category] || 0) + (Number(row.baseAmount) || 0);
  }
  const sorted = [...matched].sort((a, b) => b.date.localeCompare(a.date));
  return {
    result: {
      currency: data.baseCurrency || "USD",
      category: category || "all",
      total: matched.length,
      returned: Math.min(limit, matched.length),
      hasMore: matched.length > limit,
      totalsByCategoryBase: Object.fromEntries(
        Object.entries(totalsByCategory).map(([name, value]) => [name, money(value)])
      ),
      items: sorted.slice(0, limit).map((row) => ({
        category: row.category,
        date: row.date,
        month: row.month,
        symbol: row.symbol,
        currency: row.currency,
        description: row.description,
        amount: money(row.amount),
        amountBase: money(row.baseAmount)
      }))
    },
    summary: `list_cash_items(${matched.length})`
  };
}

function getNavChange(data) {
  return {
    result: {
      currency: data.baseCurrency || "USD",
      period: data.accountInfo?.period || "",
      changes: (data.navChange || []).map((row) => ({
        key: row.key,
        value: money(row.value)
      }))
    },
    summary: "get_nav_change"
  };
}

function getAllocation(data) {
  return {
    result: {
      currency: data.baseCurrency || "USD",
      assetAllocation: (data.assetAllocation || []).map((row) => ({
        name: row.name,
        valueBase: money(row.value),
        weightPct: round((row.weight || 0) * 100)
      })),
      currencyExposure: (data.currencyExposure || []).map((row) => ({
        currency: row.name,
        valueBase: money(row.value),
        weightPct: round((row.weight || 0) * 100)
      }))
    },
    summary: "get_allocation"
  };
}

function getExchangeRates(data) {
  const base = data.baseCurrency || "USD";
  return {
    result: {
      baseCurrency: base,
      rates: Object.entries(data.exchangeRates || {})
        .filter(([currency]) => currency !== base)
        .map(([currency, rate]) => ({ currency, rate: round(rate, 6) }))
        .sort((a, b) => a.currency.localeCompare(b.currency))
    },
    summary: "get_exchange_rates"
  };
}

function rankPlBySymbol(data, args) {
  const metric = readString(args.metric, "metric", 16) || "total";
  const limit = readLimit(args.limit, 10);
  const realized = new Map();
  const unrealized = new Map();

  for (const row of data.tickerPL || []) {
    const key = normalize(row.ticker);
    realized.set(key, (realized.get(key) || 0) + (Number(row.realizedPL) || 0));
  }
  for (const position of data.positions || []) {
    const key = normalize(position.baseSymbol || position.symbol);
    const value = Number(position.baseUnrealizedPL ?? position.unrealizedPL) || 0;
    unrealized.set(key, (unrealized.get(key) || 0) + value);
  }

  const field = metric === "realized" ? "realizedPLBase" : metric === "unrealized" ? "unrealizedPLBase" : "totalPLBase";
  const rows = [...new Set([...realized.keys(), ...unrealized.keys()])]
    .map((key) => {
      const realizedPLBase = money(realized.get(key) || 0);
      const unrealizedPLBase = money(unrealized.get(key) || 0);
      return {
        symbol: key,
        realizedPLBase,
        unrealizedPLBase,
        totalPLBase: money(realizedPLBase + unrealizedPLBase)
      };
    })
    .sort((a, b) => Math.abs(b[field] || 0) - Math.abs(a[field] || 0));

  return {
    result: {
      currency: data.baseCurrency || "USD",
      metric,
      rankedBy: "absolute contribution",
      total: rows.length,
      returned: Math.min(limit, rows.length),
      hasMore: rows.length > limit,
      symbols: rows.slice(0, limit)
    },
    summary: `rank_pl_by_symbol(${rows.length})`
  };
}

function sectionRowDate(row) {
  for (const key of ["Date", "Date/Time", "Settle Date", "Value Date", "Report Date"]) {
    const match = String(row[key] || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  }
  return "";
}

function listSectionRows(data, args) {
  const section = readString(args.section, "section", 80);
  if (!section) throw new Error("section is required");
  const from = readDate(args.from, "from");
  const to = readDate(args.to, "to");
  const limit = readLimit(args.limit, 50);
  const rows = data.sectionRows?.[section];
  if (!Array.isArray(rows)) {
    const available = Object.keys(data.sectionRows || {});
    throw new Error(`Unknown section: ${section}. Available: ${available.join(", ") || "none"}`);
  }
  const matched = rows.filter((row) => (from || to ? inDayRange(sectionRowDate(row), from, to) : true));
  return {
    result: {
      section,
      total: matched.length,
      returned: Math.min(limit, matched.length),
      hasMore: matched.length > limit,
      rows: matched.slice(0, limit)
    },
    summary: `list_section_rows(${section.slice(0, 24)}:${matched.length})`
  };
}

function getDataCoverage(data) {
  const sections = Object.entries(data.sectionStats || {})
    .map(([name, rows]) => ({ name, rows }))
    .sort((a, b) => b.rows - a.rows);
  return {
    result: {
      currency: data.baseCurrency || "USD",
      period: data.accountInfo?.period || "",
      statements: data.mergeInfo?.statementCount || 1,
      counts: {
        positions: (data.positions || []).length,
        closedPositions: (data.closedPositions || []).length,
        trades: (data.tradeDetails || []).length,
        cashItems: (data.cashDetails || []).length,
        dividendPayments: (data.dividendIncome?.rows || []).length,
        monthlyRows: (data.monthlySummary || []).length,
        dailyRows: (data.dailyTradeStats || []).length
      },
      sections,
      rowSections: Object.fromEntries(
        Object.entries(data.sectionRows || {}).map(([name, rows]) => [name, rows.length])
      ),
      warnings: data.warnings || []
    },
    summary: "get_data_coverage"
  };
}

const TOOL_HANDLERS = {
  list_positions: listPositions,
  get_position: getPosition,
  get_instrument: getInstrument,
  get_quote: getQuote,
  rank_pl_by_symbol: rankPlBySymbol,
  list_closed_positions: listClosedPositions,
  list_trades: listTrades,
  list_dividends: listDividends,
  list_cash_items: listCashItems,
  get_monthly: getMonthly,
  get_daily: getDaily,
  get_nav_change: getNavChange,
  get_allocation: getAllocation,
  get_exchange_rates: getExchangeRates,
  list_section_rows: listSectionRows,
  get_data_coverage: getDataCoverage
};

function capResult(result) {
  for (const key of TRUNCATABLE_KEYS) {
    if (JSON.stringify(result).length <= MAX_RESULT_CHARS) break;
    if (!Array.isArray(result[key])) continue;
    let removed = 0;
    while (result[key].length && JSON.stringify(result).length > MAX_RESULT_CHARS) {
      result[key].pop();
      removed += 1;
    }
    if (removed) {
      result.returned = result[key].length;
      result.hasMore = true;
      result.truncated = true;
    }
  }
  return result;
}

export function executeAiTool(name, args = {}, data, context = {}) {
  const handler = TOOL_HANDLERS[name];
  if (!handler) throw new Error(`Unknown tool: ${name}`);
  if (!data) throw new Error("No report is loaded");
  if (args !== null && typeof args !== "object") throw new Error("Tool arguments must be an object");
  const executed = handler(data, args || {}, context);
  if (executed && typeof executed.then === "function") {
    return executed.then((value) => ({ ...value, result: capResult(value.result) }));
  }
  return { ...executed, result: capResult(executed.result) };
}

export const AI_TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "list_positions",
      description: "Open positions with base-currency values. Use for filtered/sorted holdings; use rank_pl_by_symbol for P/L rankings.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Exact symbol; omit for all" },
          assetCategory: { type: "string", description: "Stocks, Options, Forex..." },
          sortBy: { type: "string", enum: ["value", "pnl", "symbol"], description: "Default: value" },
          limit: { type: "integer", description: "Default 25, max 200" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_position",
      description: "One position by exact symbol: cost basis, diluted unit cost, dividends, option fields.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Exact symbol, e.g. AAPL or an option symbol" }
        },
        required: ["symbol"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_instrument",
      description: "One instrument by symbol: name, exchange, position, realized P/L, trades, dividends and the statement price. The price is a report snapshot, not a live quote; state the report period.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Exact symbol or underlying, e.g. AAPL, 3690 or an option symbol" }
        },
        required: ["symbol"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_quote",
      description: "Near-real-time quote from the local quote proxy: price, currency, market, quote timestamp (asOf), ageSeconds and a delayed flag. Always state asOf and that the quote may be delayed; never present it as real-time. Unavailable on static hosting.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Symbol, e.g. AAPL, 3690, 600000 or 0700.HK. HK uses 1-5 digits; A-shares use 6 digits" }
        },
        required: ["symbol"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "rank_pl_by_symbol",
      description: "Rank symbols by P/L contribution (realized+unrealized, absolute, base currency). Use for top contributors and winners/losers.",
      parameters: {
        type: "object",
        properties: {
          metric: { type: "string", enum: ["total", "realized", "unrealized"], description: "Default: total" },
          limit: { type: "integer", description: "Default 10, max 200" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_closed_positions",
      description: "Closed positions with realized P/L and latest close date.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Exact symbol; omit for all" },
          limit: { type: "integer", description: "Default 100, max 200" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_trades",
      description: "Individual executed trades with base-currency P/L and totals. Prefer rank_pl_by_symbol for rankings.",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Exact symbol; omit for all" },
          assetCategory: { type: "string", description: "Stocks, Options, Forex..." },
          side: { type: "string", enum: ["Buy", "Sell"] },
          from: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          to: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          sortBy: { type: "string", enum: ["date_desc", "date_asc"], description: "Default: date_desc" },
          limit: { type: "integer", description: "Default 50, max 200; totals cover all matches" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_monthly",
      description: "Monthly P/L: stocks, options, forex, premium, interest, fees, commissions, net (base currency).",
      parameters: {
        type: "object",
        properties: {
          from: { type: "string", description: "YYYY-MM, inclusive" },
          to: { type: "string", description: "YYYY-MM, inclusive" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_daily",
      description: "Daily trade count, realized P/L and gross trade value (base currency).",
      parameters: {
        type: "object",
        properties: {
          from: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          to: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          limit: { type: "integer", description: "Default 90, max 200" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_dividends",
      description: "Dividend income by symbol plus individual payments (date, currency, description, base amount).",
      parameters: {
        type: "object",
        properties: {
          symbol: { type: "string", description: "Exact symbol; omit for all" },
          from: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          to: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          limit: { type: "integer", description: "Default 50, max 200" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_cash_items",
      description: "Cash items: interest, fees, withholding tax, deposits/withdrawals, forex P/L, SYEP income.",
      parameters: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: ["interest", "fees", "withholdingTax", "deposits", "forex", "syep"],
            description: "Omit for all categories"
          },
          symbol: { type: "string", description: "Exact symbol" },
          from: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          to: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          limit: { type: "integer", description: "Default 100, max 200" }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_nav_change",
      description: "NAV change: mark-to-market, deposits/withdrawals, dividends, tax, interest, fees, FX, ending value.",
      parameters: { type: "object", properties: {}, additionalProperties: false }
    }
  },
  {
    type: "function",
    function: {
      name: "get_allocation",
      description: "Asset-class allocation and currency exposure (base values, weights).",
      parameters: { type: "object", properties: {}, additionalProperties: false }
    }
  },
  {
    type: "function",
    function: {
      name: "get_exchange_rates",
      description: "Base-currency exchange rates used by the report.",
      parameters: { type: "object", properties: {}, additionalProperties: false }
    }
  },
  {
    type: "function",
    function: {
      name: "list_section_rows",
      description: "Rows of an uncovered raw section (Cash Report, MTM Performance Summary, Grant Activity, etc.). Names from get_data_coverage.",
      parameters: {
        type: "object",
        properties: {
          section: { type: "string", description: "Exact section name from get_data_coverage" },
          from: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          to: { type: "string", description: "YYYY-MM or YYYY-MM-DD, inclusive" },
          limit: { type: "integer", description: "Default 50, max 200" }
        },
        required: ["section"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_data_coverage",
      description: "What the report contains: period, section row counts, data counts, warnings.",
      parameters: { type: "object", properties: {}, additionalProperties: false }
    }
  }
];
