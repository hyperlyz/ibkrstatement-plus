import { translate } from "./i18n.js?v=1.0.3";
import { decodeReportFile } from "./encoding.js?v=1.0.3";
import { parseIbkrReports } from "./parser.js?v=1.0.3";
import { createIdleTimer } from "./autoLock.js?v=1.0.3";
import { createVaultService } from "./vault.js?v=1.0.3";
import { buildAnalysisSummary, buildChatMessages, estimateTokens, renderAssistantMarkdown, resetAiToolsCapability, runAnalysisTurn, stripToolCallMarkup, testChatConnection } from "./ai.js?v=1.0.3";
import { createIndexedDbStore } from "./vaultStore.js?v=1.0.3";
import { computeHoldingsChanges, normalizeCik } from "./institutions.js?v=1.0.3";
import { etfAliasZh, institutionAliasZh, resolveInstitutionQuery, securityAliasZh } from "./aliases.js?v=1.0.3";

const app = document.querySelector("#app");

const tabs = [
  { id: "overview", labelKey: "tabOverview", titleKey: "overviewTitle", icon: "dashboard" },
  { id: "positions", labelKey: "tabPositions", titleKey: "positionsTitle", icon: "wallet" },
  { id: "performance", labelKey: "tabPerformance", titleKey: "performanceTitle", icon: "chart" },
  { id: "daily", labelKey: "tabDaily", titleKey: "dailyTitle", icon: "calendar" },
  { id: "institutions", labelKey: "tabInstitutions", titleKey: "institutionsTitle", icon: "institution" },
  { id: "ai", labelKey: "tabAi", titleKey: "aiTitle", icon: "chat" },
  { id: "data", labelKey: "tabData", titleKey: "dataTitle", icon: "database" }
];

const utilityTabs = [
  { id: "security", labelKey: "security", titleKey: "security", icon: "shield" },
  { id: "settings", labelKey: "settings", titleKey: "settings", icon: "settings" }
];

const copy = {
  zh: {
    activityStatement: "Activity Statement",
    tabOverview: "总览",
    tabPositions: "持仓",
    tabPerformance: "收益",
    tabDaily: "每日",
    tabInstitutions: "机构追踪",
    tabAi: "AI 分析",
    tabData: "数据",
    overviewTitle: "账户总览",
    positionsTitle: "持仓明细",
    performanceTitle: "绩效概览",
    dailyTitle: "每日统计",
    institutionsTitle: "机构持仓追踪",
    aiTitle: "AI 助手",
    dataTitle: "数据质量",
    switchTheme: "切换主题",
    mainNav: "主导航",
    uploadEyebrow: "IBKR Activity Statement",
    uploadTitle: "上传活动报表",
    uploadIntro: "拖放您的 Interactive Brokers CSV/TXT 报表，生成本地化账户、持仓与绩效分析。",
    privacyLabel: "隐私说明",
    localOnly: "仅限本地处理",
    privacyBody: "文件只在当前浏览器中读取、解析并加密保存，不上传服务器。加密数据仅保留在本机浏览器，可随时导出或删除。",
    dropTitle: "拖放一份或多份 CSV/TXT 报表",
    dropBody: "可一次选择同一账户的多个周期。支持中文和英文 Activity Statement。",
    chooseFile: "选择文件",
    loadSample: "载入示例",
    pasteCsv: "或者粘贴 CSV 文本",
    parseText: "处理文本",
    exportGuide: "如何从 IBKR 导出",
    guideStep1: "登录 IBKR Client Portal。",
    guideStep2: "进入 Performance & Reports → Statements。",
    guideStep3: "选择 Activity Statement 并点击 Run。",
    guideStep4: "语言可选择中文或 English，格式设为 CSV。",
    guideStep5: "下载文件后回到这里上传或粘贴内容。",
    supportedSections: "支持的数据板块",
    localReport: "本地报表",
    reportNav: "报表导航",
    mobileReportNav: "移动端报表导航",
    exportJson: "导出 JSON",
    shareImage: "生成分享图",
    security: "安全",
    settings: "设置",
    replaceFile: "更换文件",
    searchPlaceholder: "搜索代码或标签...",
    baseCurrency: "基础货币",
    account: "账户",
    unknownAccount: "未识别账户",
    unknownPeriod: "未识别周期",
    overviewHeading: "账户总览",
    overviewSubtitle: "从 NAV、现金、持仓与交易数量快速判断账户状态。",
    performanceHeading: "绩效概览",
    performanceSubtitle: "按报表实际周期汇总已实现、未实现、资产类别和月度净额。",
    dailyHeading: "每日统计",
    dailySubtitle: "按交易日期查看每日已实现盈亏、交易笔数和成交金额。",
    positionsHeading: "持仓明细",
    positionsSubtitle: "按标的、资产类别、方向和币种查看当前 Open Positions。",
    dataHeading: "数据质量",
    dataSubtitle: "核对解析区块、汇率和诊断信息，适合排查报表字段缺失。",
    shareDialogTitle: "生成社交分享图",
    shareSize: "分享图尺寸",
    shareName: "用户名",
    shareNamePlaceholder: "自定义用户名",
    hideShareName: "隐藏用户名",
    hideEndingNav: "隐藏期末净值",
    landscape: "横版",
    portrait: "竖版",
    downloadPng: "下载 PNG",
    close: "关闭",
    plDistribution: "盈亏分布",
    plDistributionKicker: "已实现与未实现盈亏",
    total: "合计",
    realized: "已实现",
    unrealized: "未实现",
    stocks: "股票",
    options: "期权",
    forex: "外汇",
    returnRate: "收益率"
  },
  en: {
    activityStatement: "Activity Statement",
    tabOverview: "Overview",
    tabPositions: "Positions",
    tabPerformance: "Performance",
    tabDaily: "Daily",
    tabInstitutions: "13F Tracker",
    tabAi: "AI Analysis",
    tabData: "Data",
    overviewTitle: "Account Overview",
    positionsTitle: "Positions",
    performanceTitle: "Performance",
    dailyTitle: "Daily Stats",
    institutionsTitle: "Institutional Holdings (13F)",
    aiTitle: "AI Assistant",
    dataTitle: "Data Quality",
    switchTheme: "Toggle theme",
    mainNav: "Primary navigation",
    uploadEyebrow: "IBKR Activity Statement",
    uploadTitle: "Upload Activity Statement",
    uploadIntro: "Drop an Interactive Brokers CSV/TXT statement to generate local account, position, and performance analytics.",
    privacyLabel: "Privacy note",
    localOnly: "Local processing only",
    privacyBody: "Files are read, parsed, and encrypted in this browser only. Nothing is uploaded. Encrypted data stays in this browser and can be exported or deleted at any time.",
    dropTitle: "Drop one or more CSV/TXT statements",
    dropBody: "Select multiple periods for the same account. Chinese and English Activity Statements are supported.",
    chooseFile: "Choose file",
    loadSample: "Load sample",
    pasteCsv: "Or paste CSV text",
    parseText: "Process text",
    exportGuide: "How to export from IBKR",
    guideStep1: "Log in to IBKR Client Portal.",
    guideStep2: "Go to Performance & Reports → Statements.",
    guideStep3: "Choose Activity Statement and click Run.",
    guideStep4: "Choose Chinese or English and set Format to CSV.",
    guideStep5: "Download the file, then upload or paste it here.",
    supportedSections: "Supported sections",
    localReport: "Local report",
    reportNav: "Report navigation",
    mobileReportNav: "Mobile report navigation",
    exportJson: "Export JSON",
    shareImage: "Share image",
    security: "Security",
    settings: "Settings",
    replaceFile: "Replace file",
    searchPlaceholder: "Search symbols or tags...",
    baseCurrency: "Base currency",
    account: "Account",
    unknownAccount: "Unknown account",
    unknownPeriod: "Unknown period",
    overviewHeading: "Account Overview",
    overviewSubtitle: "Quickly inspect NAV, cash, positions, and trading activity.",
    performanceHeading: "Performance Overview",
    performanceSubtitle: "Summarize realized, unrealized, asset class, and monthly net contribution for the statement period.",
    dailyHeading: "Daily Stats",
    dailySubtitle: "Review daily realized P/L, trade count, and gross trading value by trade date.",
    positionsHeading: "Positions",
    positionsSubtitle: "Review current Open Positions by symbol, asset class, direction, and currency.",
    dataHeading: "Data Quality",
    dataSubtitle: "Check parsed sections, rates, and diagnostics for missing statement fields.",
    shareDialogTitle: "Generate Social Share Image",
    shareSize: "Share image size",
    shareName: "Username",
    shareNamePlaceholder: "Custom username",
    hideShareName: "Hide username",
    hideEndingNav: "Hide ending NAV",
    landscape: "Landscape",
    portrait: "Portrait",
    downloadPng: "Download PNG",
    close: "Close",
    plDistribution: "P/L Distribution",
    plDistributionKicker: "Realized and unrealized P/L",
    total: "Total",
    realized: "Realized",
    unrealized: "Unrealized",
    stocks: "Stocks",
    options: "Options",
    forex: "Forex",
    returnRate: "Return"
  }
};

const icons = {
  analytics: '<path d="M4 19V5" /><path d="M4 19h16" /><path d="M8 15l3-4 3 2 4-7" /><path d="M17 6h1.8v1.8" />',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" />',
  upload: '<path d="M12 16V4" /><path d="M7 9l5-5 5 5" /><path d="M5 20h14" />',
  paste: '<path d="M9 4h6l1 2h3v14H5V6h3l1-2Z" /><path d="M9 11h6" /><path d="M9 15h6" />',
  help: '<circle cx="12" cy="12" r="9" /><path d="M9.8 9a2.4 2.4 0 0 1 4.6 1c0 2-2.4 2.1-2.4 4" /><path d="M12 17h.01" />',
  moon: '<path d="M20.3 15.2A8.5 8.5 0 0 1 8.8 3.7 8.5 8.5 0 1 0 20.3 15.2Z" />',
  sun: '<circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m4.9 4.9 1.4 1.4" /><path d="m17.7 17.7 1.4 1.4" /><path d="m19.1 4.9-1.4 1.4" /><path d="m6.3 17.7-1.4 1.4" />',
  language: '<path d="M4 5h9" /><path d="M9 3v2" /><path d="M6 10c2.6 0 4.6-1.7 5.6-5" /><path d="M4 15l5-5" /><path d="M14 21l4-10 4 10" /><path d="M15.5 17h5" />',
  dashboard: '<rect x="4" y="4" width="7" height="7" rx="1" /><rect x="13" y="4" width="7" height="7" rx="1" /><rect x="4" y="13" width="7" height="7" rx="1" /><rect x="13" y="13" width="7" height="7" rx="1" />',
  wallet: '<path d="M4 7h16v12H4z" /><path d="M4 9l3-4h10l3 4" /><path d="M16 13h4" />',
  chart: '<path d="M4 19V5" /><path d="M4 19h16" /><path d="M8 16v-4" /><path d="M12 16V8" /><path d="M16 16v-6" />',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4" /><path d="M16 3v4" /><path d="M4 10h16" /><path d="M8 14h.01" /><path d="M12 14h.01" /><path d="M16 14h.01" /><path d="M8 17h.01" /><path d="M12 17h.01" />',
  database: '<ellipse cx="12" cy="5" rx="7" ry="3" /><path d="M5 5v6c0 1.7 3.1 3 7 3s7-1.3 7-3V5" /><path d="M5 11v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />',
  chat: '<path d="M4 5h16v11H9l-5 4V5Z" /><path d="M8 9h8" /><path d="M8 12h5" />',
  search: '<circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" />',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.7" /><path d="M4 4v5h5" />',
  download: '<path d="M12 4v10" /><path d="m7 9 5 5 5-5" /><path d="M5 20h14" />',
  share: '<circle cx="7" cy="8" r="3" /><circle cx="17" cy="12" r="3" /><circle cx="7" cy="18" r="3" /><path d="m9.7 9.2 4.6 1.8" /><path d="m14.3 13.2-4.6 2.7" />',
  close: '<path d="M18 6 6 18" /><path d="m6 6 12 12" />',
  arrowUp: '<path d="M12 19V5" /><path d="m6 11 6-6 6 6" />',
  arrowDown: '<path d="M12 5v14" /><path d="m6 13 6 6 6-6" />',
  shield: '<path d="M12 3 5 6v5c0 4.5 2.9 8.5 7 10 4.1-1.5 7-5.5 7-10V6l-7-3Z" />',
  settings: '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" /><path d="M19.4 15a1.8 1.8 0 0 0 .4 2l.1.1-2 3.4-.2-.1a1.8 1.8 0 0 0-2 .4 1.8 1.8 0 0 0-.6 1.2H9a1.8 1.8 0 0 0-.6-1.2 1.8 1.8 0 0 0-2-.4l-.2.1-2-3.4.1-.1a1.8 1.8 0 0 0 .4-2 1.8 1.8 0 0 0-1.1-1V10a1.8 1.8 0 0 0 1.1-1 1.8 1.8 0 0 0-.4-2l-.1-.1 2-3.4.2.1a1.8 1.8 0 0 0 2-.4A1.8 1.8 0 0 0 9 2h6a1.8 1.8 0 0 0 .6 1.2 1.8 1.8 0 0 0 2 .4l.2-.1 2 3.4-.1.1a1.8 1.8 0 0 0-.4 2 1.8 1.8 0 0 0 1.1 1v4a1.8 1.8 0 0 0-1 1Z" />',
  institution: '<path d="m12 4 8 5H4l8-5Z" /><path d="M5 10v8" /><path d="M9 10v8" /><path d="M15 10v8" /><path d="M19 10v8" /><path d="M3 20h18" />'
};

const SHARE_IMAGE_SIZES = {
  landscape: { width: 1200, height: 630 },
  portrait: { width: 1080, height: 1728 }
};

const SHARE_LOGO_SRC = "./assets/ibkr-logo.svg?v=3";
const SHARE_IMAGE_COLORS = ["#e31937", "#5f6368", "#a41124", "#2b2f35", "#f15b61", "#878d96"];
const PIE_COLORS = ["#3186f6", "#0b6b5d", "#b57936", "#7c6ee6", "#d85d5d", "#2aa6a1"];
const POSITION_PIE_COLORS = ["#3186f6", "#0b6b5d", "#b57936", "#7c6ee6", "#d85d5d", "#2aa6a1", "#69a64d", "#bd6aa8"];
const SHARE_IMAGE_FONT = 'Inter, "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif';

let shareLogoImagePromise = null;
let vault = null;
let pendingSaveSources = null;
let idleTimer = null;
let idleTimeoutMs = null;
let idleEventsBound = false;
let aiController = null;

const AI_CONFIG_KEY = "ibkr-ai-config";
const AI_TOOLS_KEY = "ibkr-ai-tools";
const INSTITUTION_WATCHLIST_KEY = "ibkr-13f-watchlist";
const DEFAULT_INSTITUTION_WATCHLIST = [
  { cik: "0001067983", name: "Berkshire Hathaway" },
  { cik: "0001350694", name: "Bridgewater Associates" },
  { cik: "0001037389", name: "Renaissance Technologies" },
  { cik: "0001423053", name: "Citadel Advisors" },
  { cik: "0001649339", name: "Scion Asset Management" }
];

function loadInstitutionWatchlist() {
  try {
    const stored = localStorage.getItem(INSTITUTION_WATCHLIST_KEY);
    if (stored === null) return DEFAULT_INSTITUTION_WATCHLIST.map((item) => ({ ...item }));
    const parsed = JSON.parse(stored || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && /^\d{1,10}$/.test(String(item.cik || "")) && item.name)
      .map((item) => ({ cik: normalizeCik(item.cik), name: String(item.name) }));
  } catch {
    return DEFAULT_INSTITUTION_WATCHLIST.map((item) => ({ ...item }));
  }
}
const AI_SUGGESTIONS = [
  "总结本月盈亏的主要来源",
  "哪些持仓贡献了最大风险？",
  "对比已实现与未实现收益",
  "按标的列出盈亏贡献前五名"
];

const state = {
  data: null,
  activeTab: "performance",
  error: "",
  search: "",
  sourceName: "",
  sources: [],
  importing: false,
  importRevision: 0,
  dailyMonth: "",
  autoSampleStarted: false,
  shareOpen: false,
  shareFormat: "landscape",
  shareName: localStorage.getItem("ibkr-share-name") || "",
  shareHideName: localStorage.getItem("ibkr-share-hide-name") === "1",
  shareHideNav: localStorage.getItem("ibkr-share-hide-nav") === "1",
  language: localStorage.getItem("ibkr-analytics-language") === "en" ? "en" : "zh",
  theme: localStorage.getItem("ibkr-analytics-theme") === "dark" ? "dark" : "light",
  vaultStatus: "initializing",
  vaultError: "",
  vaultNotice: "",
  vaultBusy: false,
  vaultAutoSave: true,
  vaultAutoLockMinutes: 4,
  vaultSavedReports: [],
  vaultSelected: [],
  vaultRecordCount: 0,
  vaultConfirmClear: false,
  vaultConfirmDelete: false,
  vaultSetupOpen: false,
  vaultSetupError: "",
  vaultBackup: null,
  ai: {
    config: loadAiConfig(),
    messages: [],
    input: "",
    busy: false,
    error: "",
    toolsEnabled: localStorage.getItem(AI_TOOLS_KEY) !== "0"
  },
  institutions: {
    subTab: "holdings",
    query: "",
    searched: false,
    searching: false,
    results: [],
    watchlist: loadInstitutionWatchlist(),
    selectedCik: "",
    selectedName: "",
    filings: [],
    accession: "",
    loading: false,
    error: "",
    holdings: [],
    exited: [],
    summary: null,
    priorReportDate: "",
    events: [],
    eventsLoading: false,
    holdingsPage: 1,
    exitedPage: 1,
    eventsPage: 1,
    eventFilter: "all",
    parsingAll: false
  },
  etf: {
    fund: "ARKK",
    loading: false,
    error: "",
    data: null,
    page: 1
  }
};

const ETF_FUND_OPTIONS = [
  { code: "SPY", name: "SPDR S&P 500 ETF Trust", provider: "SPDR (State Street)" },
  { code: "DIA", name: "SPDR Dow Jones Industrial Average ETF Trust", provider: "SPDR (State Street)" },
  { code: "ARKK", name: "ARK Innovation ETF", provider: "ARK Invest" },
  { code: "ARKQ", name: "ARK Autonomous Technology & Robotics ETF", provider: "ARK Invest" },
  { code: "ARKW", name: "ARK Next Generation Internet ETF", provider: "ARK Invest" },
  { code: "ARKG", name: "ARK Genomic Revolution ETF", provider: "ARK Invest" },
  { code: "ARKF", name: "ARK Fintech Innovation ETF", provider: "ARK Invest" },
  { code: "ARKX", name: "ARK Space Exploration & Innovation ETF", provider: "ARK Invest" }
];

applyTheme();
applyLanguage();
render();
void initVaultState();

async function initVaultState() {
  if (typeof indexedDB === "undefined" || !globalThis.crypto?.subtle) {
    state.vaultStatus = "disabled";
    return;
  }
  try {
    vault = createVaultService({ store: createIndexedDbStore() });
    const status = await vault.init();
    if (!status.hasVault) {
      state.vaultStatus = "none";
      render();
      void flushPendingAutoSave();
      return;
    }
    const settings = await vault.getSettings();
    state.vaultAutoSave = settings.autoSave;
    state.vaultAutoLockMinutes = settings.autoLockMinutes;
    state.vaultRecordCount = await vault.getRecordCount();
    state.vaultStatus = "locked";
    render();
  } catch (error) {
    state.vaultStatus = "disabled";
    state.vaultError = tr("本机存储不可用，数据将只保留在当前页面。");
    pendingSaveSources = null;
    render();
  }
}

function render() {
  if (state.vaultStatus === "locked") {
    renderLockScreen();
    return;
  }
  if (!state.data) {
    renderUpload();
    return;
  }
  renderDashboard();
}

function renderLockScreen() {
  app.innerHTML = `
    <div class="app-shell lock-shell">
      <header class="top-nav">
        <div class="top-nav-inner">
          ${renderBrand("IBKR Analytics Plus", t("activityStatement"))}
          <div class="top-actions">
            ${renderLanguageSwitch()}
            <button class="icon-button" id="themeToggle" type="button" title="${t("switchTheme")}" aria-label="${t("switchTheme")}">${icon(state.theme === "dark" ? "sun" : "moon")}</button>
          </div>
        </div>
      </header>
      <main class="app-main lock-main">
        <section class="lock-card">
          <span class="lock-icon" aria-hidden="true">${icon("lock")}</span>
          <p class="eyebrow">IBKR Analytics Plus</p>
          <h1>${tr("解锁已保存报表")}</h1>
          <p class="lock-copy">${tr("输入口令以解密本机保存的报表。")}</p>
          <p class="lock-count">${tr("本机已保存")} ${formatNumber(state.vaultRecordCount)} ${tr("份加密报表")}</p>
          ${state.vaultError ? `<div class="error-banner" role="alert">${escapeHtml(state.vaultError)}</div>` : ""}
          <form id="unlockForm" class="vault-form">
            <label class="vault-field">
              <span>${tr("口令")}</span>
              <input id="unlockPassphrase" type="password" autocomplete="current-password" ${state.vaultBusy ? "disabled" : ""} autofocus />
            </label>
            <button class="primary-button" id="unlockButton" type="submit" ${state.vaultBusy ? "disabled" : ""}>${state.vaultBusy ? tr("正在解锁…") : tr("解锁")}</button>
          </form>
          ${state.vaultConfirmClear ? `
            <div class="vault-confirm">
              <p>${tr("确认清除本机数据？所有加密报表将被删除，且无法恢复。")}</p>
              <div class="button-row">
                <button class="danger-button" id="confirmClearVault" type="button">${tr("确认清除")}</button>
                <button class="secondary-button" id="cancelClearVault" type="button">${tr("取消")}</button>
              </div>
            </div>
          ` : `
            <button class="link-button" id="clearVaultButton" type="button" ${state.vaultBusy ? "disabled" : ""}>${tr("清除本机数据")}</button>
          `}
        </section>
      </main>
      ${renderFooter()}
    </div>
  `;

  bindThemeToggle();
  bindLanguageSwitch();
  document.querySelector("#unlockForm")?.addEventListener("submit", handleUnlock);
  document.querySelector("#clearVaultButton")?.addEventListener("click", () => {
    state.vaultConfirmClear = true;
    renderLockScreen();
  });
  document.querySelector("#cancelClearVault")?.addEventListener("click", () => {
    state.vaultConfirmClear = false;
    renderLockScreen();
  });
  document.querySelector("#confirmClearVault")?.addEventListener("click", handleClearVault);
  document.querySelector("#unlockPassphrase")?.focus();
}

function renderUpload() {
  app.innerHTML = `
    <div class="app-shell">
      <header class="top-nav">
        <div class="top-nav-inner">
          ${renderBrand("IBKR Analytics Plus", t("activityStatement"))}
          <div class="top-actions">
            ${renderLanguageSwitch()}
            <button class="icon-button" id="themeToggle" type="button" title="${t("switchTheme")}" aria-label="${t("switchTheme")}">${icon(state.theme === "dark" ? "sun" : "moon")}</button>
          </div>
        </div>
      </header>
      <main class="app-main upload-layout">
        <section class="upload-hero">
          <p class="eyebrow">${t("uploadEyebrow")}</p>
          <h1>${t("uploadTitle")}</h1>
          <p>${t("uploadIntro")}</p>
        </section>
        <section class="privacy-banner" aria-label="${t("privacyLabel")}">
          <span class="dropzone-icon" aria-hidden="true">${icon("lock")}</span>
          <div>
            <strong>${t("localOnly")}</strong>
            <p>${t("privacyBody")}</p>
          </div>
        </section>
        ${state.error ? `<div class="error-banner">${escapeHtml(displayError(state.error))}</div>` : ""}
        ${state.vaultStatus === "disabled" && state.vaultError ? `<div class="error-banner" role="alert">${escapeHtml(state.vaultError)}</div>` : ""}
        ${renderVaultPanel()}
        <section class="upload-grid">
          <div class="upload-stack">
            <label class="dropzone" id="dropzone" for="fileInput">
              <input class="file-input" id="fileInput" type="file" multiple accept=".csv,.txt,text/csv,text/plain" ${state.importing ? "disabled" : ""} />
              <span class="dropzone-icon" aria-hidden="true">${icon("upload")}</span>
              <span>
                <h2>${t("dropTitle")}</h2>
                <p>${t("dropBody")}</p>
                <span class="button-row">
                  <span class="primary-button" id="chooseFileButton">${icon("upload")}${state.importing ? tr("正在读取报表…") : t("chooseFile")}</span>
                  <button class="secondary-button" id="sampleButton" type="button" ${state.importing ? "disabled" : ""}>${icon("database")}${t("loadSample")}</button>
                </span>
              </span>
            </label>
            <details class="paste-panel">
              <summary>
                <span class="button-row">${icon("paste")} ${t("pasteCsv")}</span>
                <span aria-hidden="true">⌄</span>
              </summary>
              <div class="paste-body">
                <textarea id="pasteInput" placeholder="Statement,Header,..."></textarea>
                <div class="button-row">
                  <button class="secondary-button" id="parseTextButton" type="button" ${state.importing ? "disabled" : ""}>${icon("chart")}${t("parseText")}</button>
                </div>
              </div>
            </details>
          </div>
          <aside class="side-stack">
            <section class="info-card">
              <h3>${icon("database")}${tr("多报表合并")}</h3>
              <p>${tr("同一账户、相同基础货币、互不重叠的周期可合并；重复报表自动跳过。持仓和净值取最新报表，交易与收入按周期累计。")}</p>
            </section>
            <section class="info-card">
              <h3>${icon("help")}${t("exportGuide")}</h3>
              <ol>
                <li>${t("guideStep1")}</li>
                <li>${t("guideStep2")}</li>
                <li>${t("guideStep3")}</li>
                <li>${t("guideStep4")}</li>
                <li>${t("guideStep5")}</li>
              </ol>
            </section>
            <section class="info-card">
              <h3>${icon("database")}${t("supportedSections")}</h3>
              <div class="tag-list">
                ${["Net Asset Value", "Open Positions", "Trades", "P/L Summary", "Interest", "Fees", "Forex P/L", "SYEP", "MTM Performance"].map((label) => `<span class="tag">${label}</span>`).join("")}
              </div>
            </section>
          </aside>
        </section>
      </main>
      ${renderFooter()}
      ${renderVaultToast()}
      ${renderVaultOverlays()}
    </div>
  `;

  bindThemeToggle();
  bindLanguageSwitch();
  bindUploadEvents();
  bindVaultEvents();
  maybeAutoLoadSample();
}

function renderVaultPanel() {
  if (state.vaultStatus === "disabled" || state.vaultStatus === "locked" || state.vaultStatus === "initializing") return "";
  const unlocked = state.vaultStatus === "unlocked";
  const reports = state.vaultSavedReports;
  const selectedCount = state.vaultSelected.length;
  const selectable = reports.filter((record) => !record.corrupt);
  const allSelected = selectable.length > 0 && selectable.every((record) => state.vaultSelected.includes(record.id));
  return `
    <section class="vault-panel" aria-label="${escapeAttribute(tr("本机加密存储"))}">
      <div class="vault-panel-head">
        <div class="vault-panel-title">
          <span class="vault-panel-icon" aria-hidden="true">${icon("shield")}</span>
          <div>
            <h2>${tr("本机加密存储")}</h2>
            <p>${unlocked ? tr("报表已加密保存在当前浏览器。") : tr("首次导入并设置口令后会自动加密保存。")}</p>
          </div>
        </div>
        <label class="vault-auto-save">
          <input id="vaultAutoSaveToggle" type="checkbox"${state.vaultAutoSave ? " checked" : ""} />
          <span>${tr("自动保存")}</span>
        </label>
      </div>
      ${state.vaultError ? `<div class="error-banner" role="alert">${escapeHtml(state.vaultError)}</div>` : ""}
      ${unlocked && reports.length ? `
        <div class="vault-list-head">
          <label class="vault-select-all">
            <input id="selectAllReports" type="checkbox"${allSelected ? " checked" : ""} />
            <span>${tr("全选")}</span>
          </label>
          <span class="vault-count">${formatNumber(reports.length)} ${tr("份报表")}</span>
        </div>
        <ul class="vault-report-list">
          ${reports.map((record) => renderSavedReportRow(record)).join("")}
        </ul>
        ${state.vaultConfirmDelete ? `
          <div class="vault-confirm">
            <p>${tr("确认删除选中的报表？此操作无法恢复。")}</p>
            <div class="button-row">
              <button class="danger-button" id="confirmDeleteSaved" type="button">${tr("确认删除")}</button>
              <button class="secondary-button" id="cancelDeleteSaved" type="button">${tr("取消")}</button>
            </div>
          </div>
        ` : ""}
        <div class="button-row vault-list-actions">
          <button class="primary-button" id="loadSavedButton" type="button"${!selectedCount || state.importing ? " disabled" : ""}>${icon("upload")}${state.importing ? tr("正在加载…") : tr("加载选中")}</button>
          <button class="secondary-button" id="deleteSavedButton" type="button"${!selectedCount || state.importing ? " disabled" : ""}>${tr("删除选中")}</button>
        </div>
      ` : unlocked ? `<p class="vault-empty">${tr("还没有保存的报表。导入后会加密保存。")}</p>` : ""}
      <div class="button-row vault-actions">
        ${unlocked ? `<button class="secondary-button" id="lockVaultButton" type="button"${state.vaultBusy ? " disabled" : ""}>${icon("lock")}${tr("立即锁定")}</button>` : ""}
        ${unlocked ? `<button class="secondary-button" id="exportVaultButton" type="button"${state.vaultBusy ? " disabled" : ""}>${icon("download")}${tr("导出加密备份")}</button>` : ""}
        <button class="secondary-button" id="importVaultButton" type="button"${state.vaultBusy ? " disabled" : ""}>${icon("upload")}${tr("导入备份")}</button>
        <input class="file-input" id="vaultImportInput" type="file" accept=".zip,application/zip" />
      </div>
    </section>
  `;
}

function renderSavedReportRow(record) {
  const checked = state.vaultSelected.includes(record.id);
  const subtitle = [record.period, record.accountMasked, record.baseCurrency].filter(Boolean).join(" · ");
  return `
    <li class="vault-report${record.corrupt ? " is-corrupt" : ""}">
      <label>
        <input type="checkbox" data-report-id="${escapeAttribute(record.id)}"${checked ? " checked" : ""}${record.corrupt ? " disabled" : ""} />
        <span class="vault-report-main">
          <strong>${escapeHtml(record.corrupt ? tr("报表数据损坏") : record.name)}</strong>
          <span>${escapeHtml(subtitle || tr("未识别周期"))}</span>
        </span>
      </label>
      <span class="vault-report-date">${formatDate(record.createdAt)}</span>
    </li>
  `;
}

function renderVaultToast() {
  if (!state.vaultNotice) return "";
  return `<div class="vault-toast" id="vaultToast" role="status">${escapeHtml(state.vaultNotice)}</div>`;
}

function renderVaultOverlays() {
  return `${state.vaultSetupOpen ? renderVaultSetupDialog() : ""}${state.vaultBackup ? renderVaultBackupDialog() : ""}`;
}

function renderVaultSetupDialog() {
  return `
    <div class="share-modal" role="dialog" aria-modal="true" aria-labelledby="vaultSetupTitle">
      <button class="share-backdrop" type="button" data-vault-setup-cancel aria-label="${tr("暂不保存")}"></button>
      <section class="share-panel vault-dialog">
        <header class="share-header">
          <div>
            <p class="eyebrow">${tr("本机加密存储")}</p>
            <h2 id="vaultSetupTitle">${tr("设置本机加密口令")}</h2>
          </div>
        </header>
        <p class="vault-dialog-copy">${tr("报表将加密保存在当前浏览器。忘记口令将无法恢复。")}</p>
        ${state.vaultSetupError ? `<div class="error-banner" role="alert">${escapeHtml(state.vaultSetupError)}</div>` : ""}
        <form id="vaultSetupForm" class="vault-form">
          <label class="vault-field">
            <span>${tr("口令")}</span>
            <input id="vaultSetupPassphrase" type="password" autocomplete="new-password" minlength="8"${state.vaultBusy ? " disabled" : ""} />
          </label>
          <label class="vault-field">
            <span>${tr("确认口令")}</span>
            <input id="vaultSetupConfirm" type="password" autocomplete="new-password" minlength="8"${state.vaultBusy ? " disabled" : ""} />
          </label>
          <div class="button-row">
            <button class="primary-button" id="vaultSetupSubmit" type="submit"${state.vaultBusy ? " disabled" : ""}>${state.vaultBusy ? tr("正在保存…") : tr("保存并加密")}</button>
            <button class="secondary-button" type="button" data-vault-setup-cancel${state.vaultBusy ? " disabled" : ""}>${tr("暂不保存")}</button>
          </div>
        </form>
      </section>
    </div>
  `;
}

function renderVaultBackupDialog() {
  const backup = state.vaultBackup;
  const canMerge = state.vaultStatus === "unlocked";
  return `
    <div class="share-modal" role="dialog" aria-modal="true" aria-labelledby="vaultBackupTitle">
      <button class="share-backdrop" type="button" data-vault-backup-cancel aria-label="${tr("取消")}"></button>
      <section class="share-panel vault-dialog">
        <header class="share-header">
          <div>
            <p class="eyebrow">${tr("导入备份")}</p>
            <h2 id="vaultBackupTitle">${tr("恢复加密备份")}</h2>
          </div>
        </header>
        <p class="vault-dialog-copy">${tr("备份包含")} ${formatNumber(backup.recordCount)} ${tr("份报表")}。${canMerge ? tr("可以合并到当前数据，或替换本机数据。") : tr("将替换本机数据。")}</p>
        ${backup.error ? `<div class="error-banner" role="alert">${escapeHtml(backup.error)}</div>` : ""}
        <form id="vaultBackupForm" class="vault-form">
          <label class="vault-field">
            <span>${tr("备份口令")}</span>
            <input id="vaultBackupPassphrase" type="password" autocomplete="current-password"${state.vaultBusy ? " disabled" : ""} />
          </label>
          <div class="button-row">
            ${canMerge ? `<button class="primary-button" id="vaultMergeImport" type="button"${state.vaultBusy ? " disabled" : ""}>${tr("合并导入")}</button>` : ""}
            <button class="${canMerge ? "secondary-button" : "primary-button"}" id="vaultReplaceImport" type="button"${state.vaultBusy ? " disabled" : ""}>${tr("替换本机数据")}</button>
            <button class="secondary-button" type="button" data-vault-backup-cancel${state.vaultBusy ? " disabled" : ""}>${tr("取消")}</button>
          </div>
        </form>
      </section>
    </div>
  `;
}

function bindVaultEvents() {
  document.querySelector("#vaultAutoSaveToggle")?.addEventListener("change", (event) => {
    state.vaultAutoSave = event.currentTarget.checked;
    if (state.vaultStatus === "unlocked" && vault) {
      void vault.updateSettings({ autoSave: state.vaultAutoSave }).catch(() => {
        state.vaultError = tr("本机保存失败，请重试。");
        render();
      });
    }
  });
  document.querySelectorAll("[data-report-id]").forEach((input) => {
    input.addEventListener("change", () => {
      const id = input.dataset.reportId;
      state.vaultSelected = input.checked
        ? [...new Set([...state.vaultSelected, id])]
        : state.vaultSelected.filter((item) => item !== id);
      state.vaultConfirmDelete = false;
      render();
    });
  });
  document.querySelector("#selectAllReports")?.addEventListener("change", (event) => {
    state.vaultSelected = event.currentTarget.checked
      ? state.vaultSavedReports.filter((record) => !record.corrupt).map((record) => record.id)
      : [];
    state.vaultConfirmDelete = false;
    render();
  });
  document.querySelector("#loadSavedButton")?.addEventListener("click", handleLoadSaved);
  document.querySelector("#deleteSavedButton")?.addEventListener("click", () => {
    state.vaultConfirmDelete = true;
    render();
  });
  document.querySelector("#confirmDeleteSaved")?.addEventListener("click", handleDeleteSaved);
  document.querySelector("#cancelDeleteSaved")?.addEventListener("click", () => {
    state.vaultConfirmDelete = false;
    render();
  });
  document.querySelector("#exportVaultButton")?.addEventListener("click", handleExportVault);
  document.querySelector("#importVaultButton")?.addEventListener("click", () => {
    document.querySelector("#vaultImportInput")?.click();
  });
  document.querySelector("#vaultImportInput")?.addEventListener("change", (event) => {
    void handleImportFile(event.currentTarget.files?.[0]);
  });
  document.querySelectorAll("#lockVaultButton").forEach((button) => {
    button.addEventListener("click", lockVault);
  });
  document.querySelector("#vaultSetupForm")?.addEventListener("submit", handleSetupSubmit);
  document.querySelectorAll("[data-vault-setup-cancel]").forEach((button) => {
    button.addEventListener("click", cancelVaultSetup);
  });
  document.querySelectorAll("[data-vault-backup-cancel]").forEach((button) => {
    button.addEventListener("click", () => {
      if (state.vaultBusy) return;
      state.vaultBackup = null;
      render();
    });
  });
  document.querySelector("#vaultMergeImport")?.addEventListener("click", () => {
    void handleBackupImport("merge");
  });
  document.querySelector("#vaultReplaceImport")?.addEventListener("click", () => {
    void handleBackupImport("replace");
  });
  document.querySelector("#vaultBackupForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    void handleBackupImport("replace");
  });
}

async function handleUnlock(event) {
  event.preventDefault();
  if (!vault || state.vaultBusy) return;
  const passphrase = document.querySelector("#unlockPassphrase")?.value || "";
  state.vaultBusy = true;
  state.vaultError = "";
  renderLockScreen();
  try {
    const unlocked = await vault.unlock(passphrase);
    if (!unlocked) {
      state.vaultBusy = false;
      state.vaultError = tr("口令错误，请重试。");
      renderLockScreen();
      return;
    }
    const settings = await vault.getSettings();
    state.vaultAutoSave = settings.autoSave;
    state.vaultAutoLockMinutes = settings.autoLockMinutes;
    state.vaultSavedReports = await vault.listMetadata();
    const ids = new Set(state.vaultSavedReports.map((record) => record.id));
    state.vaultSelected = settings.lastSelection.filter((id) => ids.has(id));
    state.vaultRecordCount = state.vaultSavedReports.length;
    state.vaultStatus = "unlocked";
    state.vaultBusy = false;
    state.vaultError = "";
    state.vaultNotice = "";
    startIdleTimer();
    render();
    void flushPendingAutoSave();
  } catch (error) {
    state.vaultBusy = false;
    state.vaultError = translateVaultError(error);
    renderLockScreen();
  }
}

async function handleClearVault() {
  if (!vault || state.vaultBusy) return;
  state.vaultBusy = true;
  state.vaultError = "";
  render();
  try {
    await vault.clearAll();
    stopIdleTimer();
    state.vaultStatus = "none";
    state.vaultConfirmClear = false;
    state.vaultBusy = false;
    state.vaultRecordCount = 0;
    state.vaultSavedReports = [];
    state.vaultSelected = [];
    state.vaultNotice = tr("本机数据已清除。");
    render();
  } catch (error) {
    state.vaultBusy = false;
    state.vaultError = translateVaultError(error);
    render();
  }
}

async function handleSetupSubmit(event) {
  event.preventDefault();
  if (!vault || state.vaultBusy) return;
  const passphrase = document.querySelector("#vaultSetupPassphrase")?.value || "";
  const confirmation = document.querySelector("#vaultSetupConfirm")?.value || "";
  if (passphrase.length < 8) {
    state.vaultSetupError = tr("口令至少 8 位。");
    render();
    return;
  }
  if (passphrase !== confirmation) {
    state.vaultSetupError = tr("两次输入的口令不一致。");
    render();
    return;
  }
  state.vaultBusy = true;
  state.vaultSetupError = "";
  render();
  try {
    if (!vault.hasVault()) await vault.create(passphrase);
    state.vaultStatus = "unlocked";
    state.vaultAutoSave = true;
    startIdleTimer();
    const sources = pendingSaveSources || [];
    pendingSaveSources = null;
    let saveErrors = 0;
    try {
      const result = await vault.saveSources(sources);
      saveErrors = result.errors.length;
    } catch {
      saveErrors = sources.length;
    }
    await refreshVaultList();
    state.vaultRecordCount = state.vaultSavedReports.length;
    state.vaultSetupOpen = false;
    state.vaultBusy = false;
    state.vaultNotice = saveErrors ? tr("部分报表保存失败。") : tr("已加密保存报表。");
    render();
  } catch (error) {
    state.vaultBusy = false;
    state.vaultSetupError = translateVaultError(error);
    render();
  }
}

function cancelVaultSetup() {
  if (state.vaultBusy) return;
  state.vaultSetupOpen = false;
  state.vaultSetupError = "";
  state.vaultAutoSave = false;
  pendingSaveSources = null;
  state.vaultNotice = tr("本次导入未保存到本机。");
  render();
}

async function autoSaveSources(sources) {
  if (state.vaultStatus === "disabled" || !state.vaultAutoSave || !sources?.length) return;
  if (state.vaultStatus === "initializing") {
    pendingSaveSources = [...(pendingSaveSources || []), ...sources];
    return;
  }
  if (state.vaultStatus === "none") {
    pendingSaveSources = [...(pendingSaveSources || []), ...sources];
    state.vaultSetupOpen = true;
    state.vaultSetupError = "";
    render();
    return;
  }
  if (state.vaultStatus !== "unlocked" || !vault) return;
  try {
    const result = await vault.saveSources(sources);
    await refreshVaultList();
    state.vaultRecordCount = state.vaultSavedReports.length;
    if (result.saved.length) {
      state.vaultNotice = `${tr("已加密保存")} ${formatNumber(result.saved.length)} ${tr("份报表")}`;
    } else if (result.errors.length) {
      state.vaultNotice = tr("部分报表保存失败。");
    }
    render();
  } catch {
    state.vaultNotice = tr("本机保存失败，请重试。");
    render();
  }
}

async function flushPendingAutoSave() {
  if (!pendingSaveSources?.length) return;
  const sources = pendingSaveSources;
  pendingSaveSources = null;
  await autoSaveSources(sources);
}

async function refreshVaultList() {
  if (!vault || state.vaultStatus !== "unlocked") return;
  state.vaultSavedReports = await vault.listMetadata();
}

async function handleLoadSaved() {
  if (!vault || !state.vaultSelected.length || state.vaultBusy) return;
  const ids = [...state.vaultSelected];
  state.importing = true;
  state.vaultBusy = true;
  state.vaultError = "";
  state.error = "";
  render();
  try {
    const loaded = await vault.loadSources(ids);
    if (!vault.isUnlocked() || state.vaultStatus !== "unlocked") {
      state.importing = false;
      state.vaultBusy = false;
      state.data = null;
      state.sources = [];
      state.sourceName = "";
      render();
      return;
    }
    state.data = loaded.data;
    state.sources = loaded.sources;
    state.sourceName = loaded.sources.map((source) => source.name).join(", ");
    state.activeTab = "performance";
    state.search = "";
    state.dailyMonth = "";
    state.shareOpen = false;
    state.importing = false;
    state.vaultBusy = false;
    await vault.updateSettings({ lastSelection: ids });
    state.vaultNotice = tr("已加载保存的报表。");
    startIdleTimer();
    renderDashboard();
  } catch (error) {
    state.importing = false;
    state.vaultBusy = false;
    state.error = error?.code ? error : "";
    state.vaultError = error?.code ? "" : translateVaultError(error);
    render();
  }
}

async function handleDeleteSaved() {
  if (!vault || !state.vaultSelected.length || state.vaultBusy) return;
  const ids = [...state.vaultSelected];
  state.vaultBusy = true;
  state.vaultError = "";
  render();
  try {
    await vault.deleteReports(ids);
    state.vaultSelected = [];
    state.vaultConfirmDelete = false;
    await refreshVaultList();
    state.vaultRecordCount = state.vaultSavedReports.length;
    state.vaultBusy = false;
    state.vaultNotice = tr("已删除选中的报表。");
    render();
  } catch (error) {
    state.vaultBusy = false;
    state.vaultError = translateVaultError(error);
    render();
  }
}

async function handleExportVault() {
  if (!vault || state.vaultBusy) return;
  state.vaultBusy = true;
  state.vaultError = "";
  render();
  try {
    const bytes = await vault.exportZip();
    downloadBlob(new Blob([bytes], { type: "application/zip" }), `ibkr-vault-${new Date().toISOString().slice(0, 10)}.zip`);
    state.vaultBusy = false;
    state.vaultNotice = tr("加密备份已导出。");
    render();
  } catch (error) {
    state.vaultBusy = false;
    state.vaultError = translateVaultError(error);
    render();
  }
}

async function handleImportFile(file) {
  if (!file || !vault || state.vaultBusy) return;
  state.vaultBusy = true;
  state.vaultError = "";
  render();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const inspected = await vault.inspectZip(bytes);
    state.vaultBackup = {
      bytes,
      manifest: inspected.manifest,
      recordCount: inspected.records.length,
      error: ""
    };
    state.vaultBusy = false;
    render();
  } catch (error) {
    state.vaultBusy = false;
    state.vaultError = translateVaultError(error);
    render();
  }
}

async function handleBackupImport(mode) {
  const backup = state.vaultBackup;
  if (!backup || !vault || state.vaultBusy) return;
  if (mode === "merge" && state.vaultStatus !== "unlocked") return;
  const passphrase = document.querySelector("#vaultBackupPassphrase")?.value || "";
  if (!passphrase) {
    backup.error = tr("请输入备份口令。");
    render();
    return;
  }
  state.vaultBusy = true;
  backup.error = "";
  render();
  try {
    const result = await vault.importZip(backup.bytes, { mode, passphrase });
    if (mode === "replace") {
      stopIdleTimer();
      state.vaultStatus = "unlocked";
      state.data = null;
      state.sources = [];
      state.sourceName = "";
      state.error = "";
      state.vaultSelected = [];
      const settings = await vault.getSettings();
      state.vaultAutoSave = settings.autoSave;
      state.vaultAutoLockMinutes = settings.autoLockMinutes;
      startIdleTimer();
    }
    await refreshVaultList();
    state.vaultRecordCount = state.vaultSavedReports.length;
    state.vaultBackup = null;
    state.vaultBusy = false;
    state.vaultNotice = mode === "merge"
      ? `${tr("合并导入完成。")} ${tr("新增")} ${formatNumber(result.imported)} · ${tr("跳过")} ${formatNumber(result.skipped)}`
      : tr("备份已恢复。");
    render();
  } catch (error) {
    state.vaultBusy = false;
    backup.error = translateVaultError(error);
    render();
  }
}

function lockVault() {
  if (state.vaultStatus !== "unlocked") return;
  vault?.lock();
  stopIdleTimer();
  state.data = null;
  state.sources = [];
  state.sourceName = "";
  state.error = "";
  state.search = "";
  state.dailyMonth = "";
  state.shareOpen = false;
  state.importing = false;
  state.vaultRecordCount = state.vaultSavedReports.length;
  state.vaultSavedReports = [];
  state.vaultSelected = [];
  state.vaultConfirmDelete = false;
  state.vaultSetupOpen = false;
  state.vaultSetupError = "";
  state.vaultBackup = null;
  state.vaultBusy = false;
  state.vaultError = "";
  state.vaultNotice = "";
  state.vaultStatus = "locked";
  render();
}

function ensureIdleTimer() {
  const timeoutMs = Math.max(1, Number(state.vaultAutoLockMinutes) || 4) * 60 * 1000;
  if (!idleTimer || idleTimeoutMs !== timeoutMs) {
    idleTimer?.stop();
    idleTimeoutMs = timeoutMs;
    idleTimer = createIdleTimer({
      timeoutMs,
      onTimeout: () => {
        if (state.importing || state.vaultBusy) {
          idleTimer.touch();
          return;
        }
        lockVault();
      }
    });
  }
  return idleTimer;
}

function startIdleTimer() {
  ensureIdleTimer().start();
  bindIdleEvents();
}

function stopIdleTimer() {
  idleTimer?.stop();
}

function bindIdleEvents() {
  if (idleEventsBound) return;
  idleEventsBound = true;
  const touch = () => {
    if (state.vaultStatus === "unlocked") idleTimer?.touch();
  };
  for (const eventName of ["pointerdown", "keydown", "touchstart", "wheel"]) {
    window.addEventListener(eventName, touch, { passive: true });
  }
  window.addEventListener("scroll", touch, { passive: true, capture: true });
}

function translateVaultError(error) {
  const code = error?.code || error?.message || "";
  const labels = {
    vaultLocked: "本机数据已锁定，请重新解锁。",
    vaultPassphraseIncorrect: "备份口令错误。",
    vaultBackupIntegrityFailed: "备份完整性校验失败，文件可能已损坏或被篡改。",
    vaultBackupFormatUnsupported: "备份文件格式不受支持。",
    vaultBackupManifestMissing: "备份文件缺少清单。",
    vaultBackupManifestInvalid: "备份文件清单无效。",
    vaultBackupRecordInvalid: "备份文件内容无效。",
    vaultNoReportsSelected: "没有选中的报表。",
    vaultNotInitialized: "本机存储尚未就绪。",
    vaultAlreadyExists: "本机已存在加密存储。",
    zip64Unsupported: "暂不支持 ZIP64 备份文件。",
    zipCompressionUnsupported: "当前浏览器不支持解压该备份。",
    zipEndOfCentralDirectoryMissing: "读取备份失败，请确认文件格式。",
    zipCentralDirectoryInvalid: "备份文件结构无效。",
    zipEntryChecksumMismatch: "备份文件校验失败，可能已损坏。"
  };
  if (labels[code]) return tr(labels[code]);
  return tr("操作失败，请重试。") + (code ? ` (${code})` : "");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function renderDashboard() {
  const isUtility = utilityTabs.some((tab) => tab.id === state.activeTab);
  const isInstitutions = state.activeTab === "institutions";
  const active = [...tabs, ...utilityTabs].find((tab) => tab.id === state.activeTab) || tabs[0];
  app.innerHTML = `
    <div class="dashboard-shell">
      ${renderSideNav()}
      <main class="dashboard-main">
        ${renderMobileBar()}
        <header class="app-bar">
          <div class="app-bar-title">${t(active.titleKey)}</div>
          <div class="app-bar-actions">
            ${isUtility || isInstitutions ? "" : `<label class="search-wrap">
              ${icon("search")}
              <input class="search-input" id="globalSearch" type="search" value="${escapeAttribute(state.search)}" placeholder="${t("searchPlaceholder")}" />
            </label>`}
            ${renderLanguageSwitch()}
            <button class="icon-button" id="themeToggle" type="button" title="${t("switchTheme")}" aria-label="${t("switchTheme")}">${icon(state.theme === "dark" ? "sun" : "moon")}</button>
          </div>
        </header>
        <section class="dashboard-content">
          ${state.error ? `<div class="error-banner" role="alert">${escapeHtml(displayError(state.error))}</div>` : ""}
          ${isUtility || isInstitutions ? "" : renderStatementManager()}
          ${renderActiveTab()}
        </section>
        ${state.shareOpen ? renderShareDialog() : ""}
      </main>
      ${renderVaultToast()}
      ${renderVaultOverlays()}
    </div>
  `;

  bindDashboardEvents();
  if (state.activeTab === "ai") {
    scrollAiMessages();
  }
  if (state.shareOpen) {
    requestAnimationFrame(renderShareImagePreview);
  }
}

function renderStatementManager() {
  const info = state.data.mergeInfo;
  if (!info) return "";
  return `<section class="dashboard-card statement-manager" id="statementDropzone">
    <div class="card-header">
      <h2>${tr("报表管理")} <span class="pill">${formatNumber(info.statementCount)}</span></h2>
      <button class="secondary-button" id="addStatementsButton" type="button" ${state.importing ? "disabled" : ""}>${icon("upload")}${state.importing ? tr("正在读取报表…") : tr("追加报表")}</button>
      <input class="file-input" id="addStatementsInput" type="file" multiple accept=".csv,.txt,text/csv,text/plain" ${state.importing ? "disabled" : ""} />
    </div>
    <p class="statement-hint">${tr("可拖入更多报表。交易与收入累计，持仓及净值取最新周期；基础货币汇率表显示最新报表汇率。")}</p>
    <details><summary>${tr("查看来源报表")}</summary>
      <ul class="statement-list">${info.sources.map(source => `<li>
        <div><strong>${escapeHtml(source.name)}</strong><span>${escapeHtml(source.period || t("unknownPeriod"))}</span></div>
        <button class="secondary-button" type="button" data-remove-statement="${state.sources.findIndex(item => item.name === source.name)}" ${state.importing ? "disabled" : ""}>${tr("移除")}</button>
      </li>`).join("")}</ul>
      ${info.duplicates.length ? `<p class="statement-hint">${tr("已跳过重复报表：")}${escapeHtml(info.duplicates.join(", "))}</p>` : ""}
      ${info.sources.map(source => `<p class="statement-hint">${escapeHtml(source.name)} · ${tr("汇率")}：${escapeHtml(Object.entries(source.exchangeRates).map(([currency, rate]) => `${currency} ${rate}`).join(" / "))}</p>`).join("")}
    </details>
    ${info.hasGaps ? `<p class="statement-hint">${escapeHtml(displayWarning("mergePeriodGaps"))}</p>` : ""}
  </section>`;
}

function renderSideNav() {
  return `
    <aside class="side-nav">
      <div class="side-brand">
        ${renderBrand("IBKR Analytics Plus", "Version 1.0")}
      </div>
      <nav class="side-nav-list" aria-label="${t("reportNav")}">
        ${tabs.map((tab) => renderNavButton(tab)).join("")}
      </nav>
      <div class="side-spacer"></div>
      <div class="side-nav-list">
        <button class="primary-button" id="exportJsonButton" type="button">${icon("download")}${t("exportJson")}</button>
        <button class="secondary-button" id="shareImageButton" type="button">${icon("share")}${t("shareImage")}</button>
        ${state.vaultStatus === "unlocked" ? `<button class="secondary-button" id="lockVaultButton" type="button"${state.vaultBusy ? " disabled" : ""}>${icon("lock")}${tr("立即锁定")}</button>` : ""}
        ${utilityTabs.map((tab) => renderNavButton(tab)).join("")}
        <button class="secondary-button" id="resetButton" type="button">${icon("reset")}${t("replaceFile")}</button>
      </div>
    </aside>
  `;
}

function renderMobileBar() {
  return `
    <header class="mobile-bar">
      <div class="mobile-bar-main">
        ${renderBrand("IBKR Analytics Plus", t("localReport"))}
        <div class="top-actions">
          ${renderLanguageSwitch()}
          <button class="icon-button" id="mobileExportButton" type="button" title="${t("exportJson")}" aria-label="${t("exportJson")}">${icon("download")}</button>
          <button class="icon-button" id="mobileShareButton" type="button" title="${t("shareImage")}" aria-label="${t("shareImage")}">${icon("share")}</button>
          <button class="icon-button" id="mobileThemeToggle" type="button" title="${t("switchTheme")}" aria-label="${t("switchTheme")}">${icon(state.theme === "dark" ? "sun" : "moon")}</button>
        </div>
      </div>
      <nav class="mobile-tabs" aria-label="${t("mobileReportNav")}">
        ${tabs.map((tab) => renderNavButton(tab)).join("")}
      </nav>
    </header>
  `;
}

function renderBrand(title, subtitle) {
  return `
    <a class="brand" href="./index.html" aria-label="${escapeAttribute(title)}">
      <span class="brand-mark" aria-hidden="true">
        <img src="./assets/ibkr-logo.svg?v=3" alt="" />
      </span>
      <span class="brand-copy">
        <span class="brand-title">${escapeHtml(title)}</span>
        <span class="brand-subtitle">${escapeHtml(subtitle)}</span>
      </span>
    </a>
  `;
}

function renderNavButton(tab) {
  const isActive = state.activeTab === tab.id ? " is-active" : "";
  return `<button class="nav-button tab-button${isActive}" type="button" data-tab="${tab.id}">${icon(tab.icon)}${t(tab.labelKey)}</button>`;
}

function renderLanguageSwitch() {
  return `
    <div class="language-toggle" role="group" aria-label="Language">
      <button class="language-option${state.language === "zh" ? " is-active" : ""}" type="button" data-language="zh">中</button>
      <button class="language-option${state.language === "en" ? " is-active" : ""}" type="button" data-language="en">EN</button>
    </div>
  `;
}

function renderShareDialog() {
  const size = SHARE_IMAGE_SIZES[state.shareFormat] || SHARE_IMAGE_SIZES.landscape;
  return `
    <div class="share-modal" role="dialog" aria-modal="true" aria-labelledby="shareDialogTitle">
      <button class="share-backdrop" type="button" data-share-close aria-label="${t("close")}"></button>
      <section class="share-panel">
        <header class="share-header">
          <div>
            <p class="eyebrow">Share Export</p>
            <h2 id="shareDialogTitle">${t("shareDialogTitle")}</h2>
          </div>
          <button class="icon-button" type="button" data-share-close aria-label="${t("close")}">${icon("close")}</button>
        </header>
        <div class="share-toolbar">
          <div class="segmented" role="group" aria-label="${t("shareSize")}">
            <button class="segment share-format${state.shareFormat === "landscape" ? " is-active" : ""}" type="button" data-share-format="landscape">${t("landscape")}</button>
            <button class="segment share-format${state.shareFormat === "portrait" ? " is-active" : ""}" type="button" data-share-format="portrait">${t("portrait")}</button>
          </div>
          <div class="share-controls">
            <label class="share-name-field">
              <span>${t("shareName")}</span>
              <input id="shareNameInput" type="text" value="${escapeAttribute(state.shareName)}" placeholder="${t("shareNamePlaceholder")}" maxlength="32" />
            </label>
            <label class="share-check">
              <input id="shareHideNameInput" type="checkbox"${state.shareHideName ? " checked" : ""} />
              <span>${t("hideShareName")}</span>
            </label>
            <label class="share-check">
              <input id="shareHideNavInput" type="checkbox"${state.shareHideNav ? " checked" : ""} />
              <span>${t("hideEndingNav")}</span>
            </label>
          </div>
          <button class="primary-button" id="downloadShareImageButton" type="button">${icon("download")}${t("downloadPng")}</button>
        </div>
        <div class="share-preview">
          <canvas id="shareImageCanvas" width="${size.width}" height="${size.height}" aria-label="${tr("分享图预览")}"></canvas>
        </div>
      </section>
    </div>
  `;
}

function renderActiveTab() {
  if (state.activeTab === "security") return renderSecurityPage();
  if (state.activeTab === "settings") return renderSettingsPage();
  if (state.activeTab === "ai") return renderAiPage(state.data);
  if (state.activeTab === "positions") return renderPositions(state.data);
  if (state.activeTab === "daily") return renderDailyStats(state.data);
  if (state.activeTab === "institutions") return renderInstitutionsPage();
  if (state.activeTab === "data") return renderDataQuality(state.data);
  if (state.activeTab === "overview") return renderOverview(state.data);
  return renderPerformance(state.data);
}

function saveInstitutionWatchlist() {
  try {
    localStorage.setItem(INSTITUTION_WATCHLIST_KEY, JSON.stringify(state.institutions.watchlist));
  } catch {
    // Storage may be unavailable in private browsing; the in-memory list still works.
  }
}

function holdingChangeLabel(status) {
  const labels = {
    new: "新建",
    increased: "加仓",
    decreased: "减仓",
    unchanged: "不变",
    exited: "清仓"
  };
  return labels[status] ? tr(labels[status]) : "";
}

function renderHoldingChange(row) {
  if (row.changeStatus === "unknown" || row.changeShares == null) return "—";
  const change = Number(row.changeShares) || 0;
  const tone = change > 0 ? "positive" : change < 0 ? "negative" : "";
  const sign = change > 0 ? "+" : "";
  return `<span class="${tone}">${escapeHtml(sign + formatNumber(change))}</span> <span class="pill ${tone}">${escapeHtml(holdingChangeLabel(row.changeStatus))}</span>`;
}

function renderAliasName(name, alias) {
  const label = escapeHtml(name || "");
  if (state.language !== "zh" || !alias) return label;
  return `${label} <span class="alias-name">${escapeHtml(alias)}</span>`;
}

function renderInstitutionIdentity(name, cik, alias) {
  const aliasPart = state.language === "zh" && alias ? `${escapeHtml(alias)} · ` : "";
  return `<strong>${escapeHtml(name)}</strong><span>${aliasPart}CIK ${escapeHtml(cik)}</span>`;
}

const INSTITUTION_PAGE_SIZE = 10;

function paginateRows(rows, page, pageSize = INSTITUTION_PAGE_SIZE) {
  const list = Array.isArray(rows) ? rows : [];
  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (current - 1) * pageSize;
  return {
    rows: list.slice(start, start + pageSize),
    page: current,
    totalPages,
    total
  };
}

function renderTablePager(kind, paged) {
  if (paged.totalPages <= 1) return "";
  const summary = state.language === "en"
    ? `Page ${paged.page} of ${paged.totalPages} · ${formatNumber(paged.total)} rows`
    : `第 ${paged.page} / ${paged.totalPages} 页 · 共 ${formatNumber(paged.total)} 条`;
  const pageLabel = state.language === "en" ? (page) => `Page ${page}` : (page) => `第 ${page} 页`;
  const options = Array.from({ length: paged.totalPages }, (_, index) => {
    const page = index + 1;
    return `<option value="${page}"${page === paged.page ? " selected" : ""}>${escapeHtml(pageLabel(page))}</option>`;
  }).join("");
  return `
    <div class="table-pager">
      <span class="statement-hint">${escapeHtml(summary)}</span>
      <div class="pager-actions">
        <button class="secondary-button" type="button" data-page-kind="${escapeAttribute(kind)}" data-page-to="${paged.page - 1}"${paged.page <= 1 ? " disabled" : ""}>${tr("上一页")}</button>
        <select class="pager-select" data-page-select="${escapeAttribute(kind)}" aria-label="${escapeAttribute(tr("选择页码"))}">${options}</select>
        <button class="secondary-button" type="button" data-page-kind="${escapeAttribute(kind)}" data-page-to="${paged.page + 1}"${paged.page >= paged.totalPages ? " disabled" : ""}>${tr("下一页")}</button>
      </div>
    </div>
  `;
}

function renderInstitutionHoldingsTable(rows) {
  const tableRows = rows.map((row) => [
    `<strong>${renderAliasName(row.issuer || "-", securityAliasZh({ cusip: row.cusip, name: row.issuer }))}</strong>`,
    escapeHtml(row.titleOfClass || "-"),
    escapeHtml(row.cusip || "-"),
    escapeHtml(formatNumber(row.shares || 0)),
    escapeHtml(formatMoney(row.value || 0, "USD")),
    `${formatNumber(row.weightPct || 0, 2)}%`,
    renderHoldingChange(row)
  ]);
  return renderSimpleTable(
    [tr("发行人"), tr("类别"), "CUSIP", tr("股数"), tr("市值"), tr("占比"), tr("环比股数")],
    tableRows,
    [false, false, false, true, true, true, true],
    true
  );
}

function renderInstitutionHoldings(inst) {
  if (!inst.selectedCik) return "";
  const currentFiling = inst.filings.find((item) => item.accessionNumber === inst.accession);
  const summary = inst.summary;
  const holdingsPaged = paginateRows(inst.holdings, inst.holdingsPage);
  const exitedPaged = paginateRows(inst.exited, inst.exitedPage);
  return `
    <section class="table-card span-12">
      <div class="table-header">
        <h2>${renderAliasName(inst.selectedName || inst.selectedCik, institutionAliasZh(inst.selectedCik, inst.selectedName))}</h2>
        <span class="pill">${escapeHtml(currentFiling?.reportDate || inst.accession || "13F")}</span>
      </div>
      ${inst.loading ? renderEmpty(tr("正在加载…")) : `
        ${inst.filings.length ? `
          <div class="institution-card-body">
            <div class="institution-period-row">
              <label class="ai-field institution-period-field">
                <span>${tr("披露季度")}</span>
                <select id="institutionFilingSelect">
                  ${inst.filings.map((filing) => `<option value="${escapeAttribute(filing.accessionNumber)}"${filing.accessionNumber === inst.accession ? " selected" : ""}>${escapeHtml(`${filing.reportDate || tr("未知")} · ${tr("申报日期")} ${filing.filingDate || "—"}`)}</option>`).join("")}
                </select>
              </label>
              <span class="statement-hint">${inst.priorReportDate ? `${tr("环比对比上一披露期：")}${escapeHtml(inst.priorReportDate)}` : tr("暂无历史季度可对比。")}</span>
            </div>
            ${summary ? `
              <div class="grid-12 institution-summary">
                ${renderKpi(tr("总市值"), formatCompactMoney(summary.totalValue || 0, "USD"), "13F value / USD", "span-3")}
                ${renderKpi(tr("持仓数量"), formatNumber(summary.holdingsCount || 0), "13F info table rows", "span-3")}
                ${renderKpi(tr("前十大集中度"), formatPercent(summary.top10Pct || 0), "Top 10 / total", "span-3")}
                ${renderKpi(tr("报告期"), currentFiling?.reportDate || "—", `${tr("申报日期")} ${currentFiling?.filingDate || "—"}`, "span-3")}
              </div>
            ` : ""}
          </div>
          ${inst.holdings.length ? `${renderInstitutionHoldingsTable(holdingsPaged.rows)}${renderTablePager("holdings", holdingsPaged)}` : `<div class="institution-card-body">${renderEmpty(tr("无持仓数据。"))}</div>`}
          ${inst.exited.length ? `
            <div class="table-header"><h3>${tr("清仓标的")}</h3><span class="pill">${formatNumber(inst.exited.length)}</span></div>
            ${renderInstitutionHoldingsTable(exitedPaged.rows)}
            ${renderTablePager("exited", exitedPaged)}
          ` : ""}
        ` : renderEmpty(tr("暂无 13F 披露记录。"))}
      `}
    </section>
  `;
}

function eventDirectionLabel(direction) {
  const labels = {
    acquired: "买入",
    disposed: "卖出",
    mixed: "买卖混合",
    stake: "持股披露",
    unknown: "未知"
  };
  return tr(labels[direction] || "未知");
}

function buildEventDetail(event) {
  const detail = event?.detail;
  if (!detail) return null;
  const issuer = detail.issuer || "";
  const ticker = detail.ticker || "";
  const alias = state.language === "zh" ? securityAliasZh({ ticker, name: issuer }) : "";
  const tone = detail.direction === "acquired"
    ? "positive"
    : detail.direction === "disposed"
      ? "negative"
      : detail.direction === "mixed" ? "warning" : "";
  const fields = [];
  if (detail.direction === "mixed") {
    fields.push({ label: tr("买入股数"), value: formatNumber(detail.sharesAcquired || 0) });
    fields.push({ label: tr("卖出股数"), value: formatNumber(detail.sharesDisposed || 0) });
  } else if (detail.direction === "stake") {
    if ((detail.shares || 0) > 0) fields.push({ label: tr("持股数"), value: formatNumber(detail.shares) });
    if ((detail.percent || 0) > 0) fields.push({ label: tr("持股占比"), value: `${formatNumber(detail.percent, 2)}%` });
  } else if ((detail.shares || 0) > 0) {
    fields.push({ label: tr("股数"), value: formatNumber(detail.shares) });
  }
  if (detail.owner) fields.push({ label: tr("申报人"), value: detail.owner });
  if (detail.classOfSecurities) fields.push({ label: tr("类别"), value: detail.classOfSecurities });
  if (detail.eventDate) fields.push({ label: tr("事件日期"), value: detail.eventDate });
  const transactions = (detail.transactions || []).map((tx) => ({
    date: tx.date || detail.eventDate || "",
    code: tx.code || "",
    directionLabel: eventDirectionLabel(tx.direction),
    tone: tx.direction === "acquired" ? "positive" : tx.direction === "disposed" ? "negative" : "",
    shares: formatNumber(tx.shares || 0),
    price: (tx.price || 0) > 0 ? formatNumber(tx.price, 2) : "—"
  }));
  return {
    issuer: issuer || ticker || "—",
    ticker,
    alias,
    directionLabel: eventDirectionLabel(detail.direction),
    tone,
    fields,
    transactions
  };
}

function renderEventDetail(event) {
  const info = buildEventDetail(event);
  if (!info) return "";
  return `
    <div class="event-detail">
      <div class="event-detail-head">
        <div class="event-detail-identity">
          <strong class="event-issuer">${escapeHtml(info.issuer)}</strong>
          ${info.ticker ? `<div class="event-ticker">${escapeHtml(info.ticker)}</div>` : ""}
          ${info.alias ? `<div class="event-alias">${escapeHtml(info.alias)}</div>` : ""}
        </div>
        ${info.fields.length ? `<div class="event-detail-fields">${info.fields.map((field) => `
          <div class="event-field"><em>${escapeHtml(field.label)}</em><strong>${escapeHtml(field.value)}</strong></div>
        `).join("")}</div>` : ""}
        <div class="pill event-direction${info.tone ? ` ${info.tone}` : ""}">${escapeHtml(info.directionLabel)}</div>
      </div>
      ${info.transactions.length ? `
        <div class="event-transactions">
          <div class="event-transactions-title">${tr("交易明细")}</div>
          <div class="event-transactions-scroll">
            <table>
              <thead>
                <tr>
                  <th>${tr("日期")}</th>
                  <th>${tr("交易代码")}</th>
                  <th>${tr("方向")}</th>
                  <th class="numeric">${tr("股数")}</th>
                  <th class="numeric">${tr("价格")}</th>
                </tr>
              </thead>
              <tbody>
                ${info.transactions.map((tx) => `
                  <tr>
                    <td>${escapeHtml(tx.date || "—")}</td>
                    <td class="event-tx-code">${escapeHtml(tx.code || "—")}</td>
                    <td><span class="event-tx-direction${tx.tone ? ` ${tx.tone}` : ""}">${escapeHtml(tx.directionLabel)}</span></td>
                    <td class="numeric">${escapeHtml(tx.shares)}</td>
                    <td class="numeric">${escapeHtml(tx.price)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        </div>
      ` : ""}
    </div>
  `;
}

function isForm4Event(event) {
  return /^4(\/A)?$/i.test(String(event.form || "").trim());
}

function isSchedule13Event(event) {
  const form = String(event.form || "").toUpperCase();
  return form.includes("13D") || form.includes("13G");
}

function getFilteredInstitutionEvents(inst) {
  if (inst.eventFilter === "form4") return inst.events.filter(isForm4Event);
  if (inst.eventFilter === "schedule13") return inst.events.filter(isSchedule13Event);
  return inst.events;
}

function renderInstitutionEvents(inst) {
  if (!inst.selectedCik) return "";
  const filter = inst.eventFilter === "form4" || inst.eventFilter === "schedule13" ? inst.eventFilter : "all";
  const counts = {
    all: inst.events.length,
    form4: inst.events.filter(isForm4Event).length,
    schedule13: inst.events.filter(isSchedule13Event).length
  };
  const filtered = getFilteredInstitutionEvents(inst);
  const paged = paginateRows(filtered, inst.eventsPage);
  const totalCount = filtered.length;
  const parsedCount = filtered.filter((event) => event.detail).length;
  const pendingCount = totalCount - parsedCount;
  const anyLoading = filtered.some((event) => event.detailLoading);
  const parsingAll = Boolean(inst.parsingAll);
  const progressPct = totalCount ? Math.round((parsedCount / totalCount) * 100) : 0;
  const filterButton = (value, label) => `<button class="segment${filter === value ? " is-active" : ""}" type="button" aria-pressed="${filter === value}" data-event-filter="${value}">${escapeHtml(label)}</button>`;
  const parseAllLabel = parsingAll
    ? `${tr("解析中…")} ${parsedCount}/${totalCount}`
    : `${tr("解析全部")} (${pendingCount})`;
  return `
    <section class="table-card span-12">
      <div class="table-header">
        <h2>${tr("近期披露事件")}</h2>
        <span class="pill">${tr("13D/13G 与 Form 4（较 13F 更及时）")}</span>
      </div>
      <div class="institution-card-body">
        ${inst.eventsLoading
          ? renderEmpty(tr("正在加载…"))
          : inst.events.length
            ? `
              <div class="event-toolbar">
                <div class="segmented" role="group" aria-label="${escapeAttribute(tr("筛选披露事件"))}">
                  ${filterButton("all", `${tr("全部")} ${counts.all}`)}
                  ${filterButton("form4", `Form 4 ${counts.form4}`)}
                  ${filterButton("schedule13", `13D/13G ${counts.schedule13}`)}
                </div>
                <div class="event-toolbar-actions">
                  ${parsedCount ? `<span class="statement-hint event-parsed-count">${tr("已解析")} ${parsedCount}/${totalCount}</span>` : ""}
                  ${pendingCount ? `<button class="secondary-button" type="button" data-parse-all-events${anyLoading ? " disabled" : ""}>${parseAllLabel}</button>` : ""}
                </div>
              </div>
              ${parsingAll ? `<div class="event-progress" role="progressbar" aria-label="${escapeAttribute(tr("解析进度"))}" aria-valuemin="0" aria-valuemax="${totalCount}" aria-valuenow="${parsedCount}"><span style="width:${progressPct}%"></span></div>` : ""}
              ${paged.rows.length ? `<ul class="statement-list event-list" aria-label="${escapeAttribute(tr("披露事件列表"))}">${paged.rows.map((event) => {
                const description = String(event.description || "").trim();
                const normalizedDescription = description.toUpperCase().replace(/^FORM\s+/, "");
                const normalizedForm = String(event.form || "").trim().toUpperCase().replace(/^FORM\s+/, "");
                const showDescription = description && normalizedDescription !== normalizedForm;
                const info = event.detail ? buildEventDetail(event) : null;
                const toneClass = info?.tone ? ` tone-${info.tone}` : "";
                const parseLabel = event.detailLoading
                  ? tr("解析中…")
                  : event.detailError ? tr("重新解析") : tr("解析明细");
                return `
                  <li class="event-item${toneClass}">
                    <div class="event-item-head">
                      <div class="event-item-meta">
                        <strong><span class="pill event-form">${escapeHtml(event.form)}</span>${escapeHtml(event.filingDate || "—")}</strong>
                        ${showDescription ? `<span class="event-description">${escapeHtml(description)}</span>` : ""}
                      </div>
                      <div class="institution-actions">
                        ${event.detail ? "" : `<button class="secondary-button" type="button" data-event-detail="${escapeAttribute(event.accessionNumber)}"${event.detailLoading ? " disabled" : ""}>${parseLabel}</button>`}
                        <a class="secondary-button" href="${escapeAttribute(event.url)}" target="_blank" rel="noopener noreferrer">${tr("查看原文")}</a>
                      </div>
                    </div>
                    ${event.detail ? renderEventDetail(event) : ""}
                    ${!event.detail && event.detailLoading ? `<div class="event-detail-loading" role="status">${tr("正在解析披露明细…")}</div>` : ""}
                    ${event.detailError ? `<div class="event-detail-error" role="alert">${escapeHtml(event.detailError)}</div>` : ""}
                  </li>
                `;
              }).join("")}</ul>` : renderEmpty(tr("当前筛选下暂无披露事件。"))}
              ${renderTablePager("events", paged)}
            `
            : renderEmpty(tr("暂无近期披露事件。"))}
      </div>
    </section>
  `;
}

function renderEtfHoldingsCard() {
  const etf = state.etf;
  const data = etf.data;
  const holdings = data?.holdings || [];
  const etfPaged = paginateRows(holdings, etf.page);
  const selectedOption = ETF_FUND_OPTIONS.find((option) => option.code === etf.fund);
  const showValue = holdings.some((row) => (row.value || 0) > 0);
  const tableHeaders = [tr("公司"), tr("代码"), "CUSIP", tr("股数"), ...(showValue ? [tr("市值")] : []), tr("权重")];
  const numericFlags = [false, false, false, true, ...(showValue ? [true] : []), true];
  return `
    <section class="table-card span-12">
      <div class="table-header">
        <h2>${tr("ETF 每日持仓")}</h2>
        <span class="pill">${escapeHtml(selectedOption?.provider || "ETF")}</span>
      </div>
      <div class="institution-card-body">
        <p class="statement-hint">${tr("ETF 持仓来自发行商每日披露，更新频率高于 13F。")}</p>
        <div class="institution-period-row">
          <div class="institution-period-controls">
            <label class="ai-field institution-period-field">
              <span>${tr("选择基金")}</span>
              <select id="etfFundSelect">
                ${ETF_FUND_OPTIONS.map((option) => {
                  const alias = state.language === "zh" ? etfAliasZh(option.code) : "";
                  return `<option value="${escapeAttribute(option.code)}"${option.code === etf.fund ? " selected" : ""}>${escapeHtml(`${option.code} · ${option.name}${alias ? ` · ${alias}` : ""}`)}</option>`;
                }).join("")}
              </select>
            </label>
            <button class="primary-button" id="etfLoadButton" type="button"${etf.loading ? " disabled" : ""}>${etf.loading ? tr("加载中…") : tr("加载")}</button>
          </div>
          ${data?.asOf ? `<span class="statement-hint">${tr("截至日期")}：${escapeHtml(data.asOf)}</span>` : ""}
        </div>
        ${etf.error ? `<div class="error-banner" role="alert">${escapeHtml(etf.error)}</div>` : ""}
        ${etf.loading ? renderEmpty(tr("正在加载…")) : data ? `
          <div class="grid-12 institution-summary">
            ${renderKpi(tr("总市值"), showValue ? formatCompactMoney(data.summary?.totalValue || 0, "USD") : "—", showValue ? "ETF holdings / USD" : tr("发行商未披露"), "span-3")}
            ${renderKpi(tr("持仓数量"), formatNumber(data.summary?.holdingsCount || 0), "Daily holdings", "span-3")}
            ${renderKpi(tr("前十大集中度"), formatPercent(data.summary?.top10Pct || 0), "Top 10 / total", "span-3")}
            ${renderKpi(tr("截至日期"), data.asOf || "—", `${data.name || etf.fund}${state.language === "zh" && etfAliasZh(etf.fund) ? ` · ${etfAliasZh(etf.fund)}` : ""}`, "span-3")}
          </div>
        ` : renderEmpty(tr("暂无 ETF 持仓数据。"))}
      </div>
      ${!etf.loading && data && holdings.length ? `${renderSimpleTable(
        tableHeaders,
        etfPaged.rows.map((row) => [
          `<strong>${renderAliasName(row.company || "-", securityAliasZh({ cusip: row.cusip, ticker: row.ticker, name: row.company }))}</strong>`,
          escapeHtml(row.ticker || "-"),
          escapeHtml(row.cusip || "-"),
          escapeHtml(formatNumber(row.shares || 0)),
          ...(showValue ? [escapeHtml(formatMoney(row.value || 0, "USD"))] : []),
          `${formatNumber(row.weightPct || 0, 2)}%`
        ]),
        numericFlags,
        true
      )}${renderTablePager("etf", etfPaged)}` : ""}
    </section>
  `;
}

function renderInstitutionsPage() {
  const inst = state.institutions;
  const watchlist = inst.watchlist;
  const selected = inst.selectedCik;
  const subTab = inst.subTab === "etf" ? "etf" : "holdings";
  return `
    <div class="content-stack institutions-page">
      <div class="page-heading">
        <div class="page-title">
          <h1>${tr("机构持仓追踪")}</h1>
          <p>${tr("跟踪对冲基金和机构投资者的季度 13F 持仓，查看组合集中度与环比变化。数据来自 SEC EDGAR，季度披露、最多滞后约 45 天，仅含多头持仓，不构成投资建议。需要本地运行 npm run serve。")}</p>
        </div>
      </div>
      <div class="institution-tabs">
        <div class="segmented" role="tablist" aria-label="${escapeAttribute(tr("机构追踪"))}">
          <button class="segment${subTab === "holdings" ? " is-active" : ""}" type="button" role="tab" aria-selected="${subTab === "holdings"}" data-institution-tab="holdings">${tr("机构持仓")}</button>
          <button class="segment${subTab === "etf" ? " is-active" : ""}" type="button" role="tab" aria-selected="${subTab === "etf"}" data-institution-tab="etf">${tr("ETF 每日持仓")}</button>
        </div>
      </div>
      ${subTab === "etf" ? `
        <div class="grid-12">
          ${renderEtfHoldingsCard()}
        </div>
      ` : `
        <div class="grid-12">
          <section class="dashboard-card span-5">
            <div class="card-header"><h2>${tr("关注列表")}</h2><span class="pill">${formatNumber(watchlist.length)}</span></div>
            ${watchlist.length ? `
              <ul class="statement-list">
                ${watchlist.map((item) => `
                  <li>
                    <div>${renderInstitutionIdentity(item.name, item.cik, institutionAliasZh(item.cik, item.name))}</div>
                    <div class="institution-actions">
                      <button class="secondary-button" type="button" data-view-cik="${escapeAttribute(item.cik)}" data-view-name="${escapeAttribute(item.name)}"${item.cik === selected ? " disabled" : ""}>${tr("查看")}</button>
                      <button class="secondary-button" type="button" data-remove-cik="${escapeAttribute(item.cik)}">${tr("移除")}</button>
                    </div>
                  </li>
                `).join("")}
              </ul>
            ` : renderEmpty(tr("尚未关注的机构。"))}
          </section>
          <section class="dashboard-card span-7">
            <div class="card-header"><h2>${tr("搜索机构")}</h2><span class="pill">SEC EDGAR</span></div>
            <form class="institution-search-form" id="institutionSearchForm">
              <input id="institutionSearchInput" type="search" value="${escapeAttribute(inst.query)}" placeholder="${escapeAttribute(tr("输入机构名称、中文别名或 CIK，例如 Bridgewater / 桥水"))}" maxlength="80" />
              <button class="primary-button" type="submit"${inst.searching ? " disabled" : ""}>${inst.searching ? tr("搜索中…") : tr("搜索")}</button>
            </form>
            ${inst.error ? `<div class="error-banner" role="alert">${escapeHtml(inst.error)}</div>` : ""}
            ${inst.results.length ? `
              <ul class="statement-list">
                ${inst.results.map((manager) => {
                  const watched = watchlist.some((item) => item.cik === manager.cik);
                  return `
                    <li>
                      <div>${renderInstitutionIdentity(manager.name, manager.cik, institutionAliasZh(manager.cik, manager.name))}</div>
                      <div class="institution-actions">
                        <button class="secondary-button" type="button" data-add-cik="${escapeAttribute(manager.cik)}" data-add-name="${escapeAttribute(manager.name)}"${watched ? " disabled" : ""}>${watched ? tr("已关注") : tr("关注")}</button>
                        <button class="secondary-button" type="button" data-view-cik="${escapeAttribute(manager.cik)}" data-view-name="${escapeAttribute(manager.name)}">${tr("查看")}</button>
                      </div>
                    </li>
                  `;
                }).join("")}
              </ul>
            ` : inst.searched && !inst.searching ? renderEmpty(tr("未找到匹配的机构。")) : ""}
          </section>
        </div>
        <div class="grid-12">
          ${renderInstitutionHoldings(inst)}
          ${renderInstitutionEvents(inst)}
        </div>
      `}
    </div>
  `;
}

async function apiGetJson(path, messages = {}) {
  let response;
  try {
    response = await fetch(path, { headers: { Accept: "application/json" } });
  } catch {
    throw new Error(messages.unavailable || tr("机构追踪接口不可用：请使用 npm run serve 本地运行。"));
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok || !payload?.ok) {
    if (response.status === 404 && /13F information table/i.test(payload?.error?.message || "")) {
      throw new Error(tr("未找到该季度的 13F 信息表。"));
    }
    throw new Error(messages.failed || tr("SEC EDGAR 请求失败，请稍后重试。"));
  }
  return payload;
}

async function searchInstitutions(query) {
  const inst = state.institutions;
  const cleaned = String(query || "").trim();
  inst.query = cleaned;
  inst.error = "";
  if (!cleaned) {
    inst.results = [];
    inst.searched = false;
    inst.searching = false;
    render();
    return;
  }
  inst.searching = true;
  render();
  try {
    const payload = await apiGetJson(`/api/13f/search?q=${encodeURIComponent(resolveInstitutionQuery(cleaned))}`);
    inst.results = payload.managers || [];
    inst.searched = true;
  } catch (error) {
    inst.results = [];
    inst.searched = false;
    inst.error = error?.message || tr("搜索失败：");
  }
  inst.searching = false;
  render();
}

async function loadInstitutionFiling(accession, options = {}) {
  const inst = state.institutions;
  const cik = inst.selectedCik;
  const index = inst.filings.findIndex((item) => item.accessionNumber === accession);
  const filing = inst.filings[index] || inst.filings[0];
  if (!filing) return;
  inst.error = "";
  inst.loading = true;
  inst.accession = filing.accessionNumber;
  inst.holdings = [];
  inst.exited = [];
  inst.summary = null;
  inst.priorReportDate = "";
  inst.holdingsPage = 1;
  inst.exitedPage = 1;
  if (!options.silent) render();
  try {
    const current = await apiGetJson(`/api/13f/holdings?cik=${encodeURIComponent(cik)}&accession=${encodeURIComponent(filing.accessionNumber)}`);
    const priorFiling = inst.filings[index + 1];
    let prior = null;
    if (priorFiling) {
      try {
        prior = await apiGetJson(`/api/13f/holdings?cik=${encodeURIComponent(cik)}&accession=${encodeURIComponent(priorFiling.accessionNumber)}`);
      } catch {
        prior = null;
      }
    }
    const changes = computeHoldingsChanges(current.holdings || [], prior ? (prior.holdings || []) : null);
    inst.holdings = changes.holdings;
    inst.exited = changes.exited;
    inst.summary = current.summary || null;
    inst.priorReportDate = prior ? (prior.reportDate || priorFiling.reportDate || "") : "";
  } catch (error) {
    inst.error = error?.message || tr("加载失败：");
  }
  inst.loading = false;
  if (!options.silent) render();
}

async function openInstitution(cik, name = "") {
  const inst = state.institutions;
  inst.selectedCik = normalizeCik(cik);
  inst.selectedName = name;
  inst.error = "";
  inst.loading = true;
  inst.filings = [];
  inst.accession = "";
  inst.holdings = [];
  inst.exited = [];
  inst.summary = null;
  inst.priorReportDate = "";
  inst.events = [];
  inst.eventsLoading = true;
  inst.holdingsPage = 1;
  inst.exitedPage = 1;
  inst.eventsPage = 1;
  inst.eventFilter = "all";
  inst.parsingAll = false;
  render();
  try {
    const [payload, eventsPayload] = await Promise.all([
      apiGetJson(`/api/13f/filings?cik=${encodeURIComponent(inst.selectedCik)}`),
      apiGetJson(`/api/sec/events?cik=${encodeURIComponent(inst.selectedCik)}&limit=20`).catch(() => null)
    ]);
    inst.selectedName = payload.name || name || inst.selectedName;
    inst.filings = payload.filings || [];
    inst.events = (eventsPayload?.events || []).map((event) => ({
      ...event,
      detail: null,
      detailLoading: false,
      detailError: ""
    }));
    inst.eventsLoading = false;
    if (inst.filings.length) {
      await loadInstitutionFiling(inst.filings[0].accessionNumber, { silent: true });
    }
  } catch (error) {
    inst.eventsLoading = false;
    inst.error = error?.message || tr("加载失败：");
  }
  inst.loading = false;
  render();
  if (inst.events.length) {
    void loadInstitutionEventDetails(inst.events.slice(0, 2).map((event) => event.accessionNumber));
  }
}

async function loadEtfHoldings(fund) {
  const etf = state.etf;
  const nextFund = String(fund || etf.fund || "ARKK").toUpperCase();
  etf.fund = nextFund;
  etf.loading = true;
  etf.error = "";
  etf.page = 1;
  render();
  try {
    etf.data = await apiGetJson(`/api/etf/holdings?fund=${encodeURIComponent(nextFund)}`, {
      unavailable: tr("ETF 数据接口不可用：请使用 npm run serve 本地运行。"),
      failed: tr("ETF 数据请求失败，请稍后重试。")
    });
  } catch (error) {
    etf.data = null;
    etf.error = error?.message || tr("加载失败：");
  }
  etf.loading = false;
  render();
}

function addInstitutionToWatchlist(cik, name) {
  const inst = state.institutions;
  const normalized = normalizeCik(cik);
  if (!name || inst.watchlist.some((item) => item.cik === normalized)) return;
  inst.watchlist = [...inst.watchlist, { cik: normalized, name }];
  saveInstitutionWatchlist();
}

function removeInstitutionFromWatchlist(cik) {
  const inst = state.institutions;
  inst.watchlist = inst.watchlist.filter((item) => item.cik !== cik);
  saveInstitutionWatchlist();
  if (inst.selectedCik === cik) {
    inst.selectedCik = "";
    inst.selectedName = "";
    inst.filings = [];
    inst.accession = "";
    inst.holdings = [];
    inst.exited = [];
    inst.summary = null;
    inst.priorReportDate = "";
    inst.events = [];
    inst.holdingsPage = 1;
    inst.exitedPage = 1;
    inst.eventsPage = 1;
    inst.eventFilter = "all";
    inst.parsingAll = false;
  }
}

async function loadInstitutionEventDetail(accessionNumber) {
  const inst = state.institutions;
  const cik = inst.selectedCik;
  const event = inst.events.find((item) => item.accessionNumber === accessionNumber);
  if (!event || event.detail || event.detailLoading) return;
  event.detailLoading = true;
  event.detailError = "";
  render();
  try {
    const payload = await apiGetJson(
      `/api/sec/event-detail?cik=${encodeURIComponent(cik)}&accession=${encodeURIComponent(event.accessionNumber)}&form=${encodeURIComponent(event.form)}`,
      { failed: tr("明细解析失败，请稍后重试。") }
    );
    if (inst.selectedCik !== cik) return;
    if (payload.detail) event.detail = payload.detail;
    else event.detailError = tr("未能解析该披露的明细。");
  } catch (error) {
    if (inst.selectedCik !== cik) return;
    event.detailError = error?.message || tr("明细解析失败，请稍后重试。");
  }
  event.detailLoading = false;
  render();
}

async function loadInstitutionEventDetails(accessionNumbers) {
  const inst = state.institutions;
  const queue = (accessionNumbers || []).filter((accession) => {
    const event = inst.events.find((item) => item.accessionNumber === accession);
    return event && !event.detail && !event.detailLoading;
  });
  if (!queue.length) return;
  const cik = inst.selectedCik;
  inst.parsingAll = true;
  render();
  const worker = async () => {
    while (queue.length) {
      const accession = queue.shift();
      await loadInstitutionEventDetail(accession);
    }
  };
  try {
    await Promise.all([worker(), worker()]);
  } finally {
    if (inst.selectedCik === cik) {
      inst.parsingAll = false;
      render();
    }
  }
}

function switchInstitutionSubTab(tab) {
  const next = tab === "etf" ? "etf" : "holdings";
  if (state.institutions.subTab === next) return;
  state.institutions.subTab = next;
  render();
  if (next === "etf" && !state.etf.data && !state.etf.loading && !state.etf.error) {
    loadEtfHoldings(state.etf.fund);
  }
}

function setInstitutionPage(kind, target) {
  const page = Math.max(1, Number(target) || 1);
  if (kind === "holdings") state.institutions.holdingsPage = page;
  else if (kind === "exited") state.institutions.exitedPage = page;
  else if (kind === "events") state.institutions.eventsPage = page;
  else if (kind === "etf") state.etf.page = page;
  render();
}

function bindInstitutionEvents() {
  document.querySelectorAll("[data-institution-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      switchInstitutionSubTab(button.dataset.institutionTab);
    });
  });
  document.querySelectorAll("[data-page-kind]").forEach((button) => {
    button.addEventListener("click", () => {
      setInstitutionPage(button.dataset.pageKind, button.dataset.pageTo);
    });
  });
  document.querySelectorAll("[data-page-select]").forEach((select) => {
    select.addEventListener("change", () => {
      setInstitutionPage(select.dataset.pageSelect, select.value);
    });
  });
  document.querySelectorAll("[data-event-detail]").forEach((button) => {
    button.addEventListener("click", () => {
      loadInstitutionEventDetail(button.dataset.eventDetail);
    });
  });
  document.querySelectorAll("[data-event-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.institutions.eventFilter = button.dataset.eventFilter || "all";
      state.institutions.eventsPage = 1;
      render();
    });
  });
  document.querySelector("[data-parse-all-events]")?.addEventListener("click", () => {
    const inst = state.institutions;
    void loadInstitutionEventDetails(getFilteredInstitutionEvents(inst).map((event) => event.accessionNumber));
  });
  document.querySelector("#institutionSearchForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    searchInstitutions(document.querySelector("#institutionSearchInput")?.value || "");
  });
  document.querySelectorAll("[data-add-cik]").forEach((button) => {
    button.addEventListener("click", () => {
      addInstitutionToWatchlist(button.dataset.addCik, button.dataset.addName || "");
      render();
    });
  });
  document.querySelectorAll("[data-view-cik]").forEach((button) => {
    button.addEventListener("click", () => {
      openInstitution(button.dataset.viewCik, button.dataset.viewName || "");
    });
  });
  document.querySelectorAll("[data-remove-cik]").forEach((button) => {
    button.addEventListener("click", () => {
      removeInstitutionFromWatchlist(button.dataset.removeCik);
      render();
    });
  });
  document.querySelector("#institutionFilingSelect")?.addEventListener("change", (event) => {
    loadInstitutionFiling(event.currentTarget.value);
  });
  document.querySelector("#etfLoadButton")?.addEventListener("click", () => {
    loadEtfHoldings(document.querySelector("#etfFundSelect")?.value || state.etf.fund);
  });
  document.querySelector("#etfFundSelect")?.addEventListener("change", (event) => {
    state.etf.fund = event.currentTarget.value || "ARKK";
  });
}

function renderSettingsPage() {
  const storageReady = state.vaultStatus === "unlocked";
  const disabled = storageReady ? "" : " disabled";
  const storageHint = state.vaultStatus === "disabled"
    ? tr("本机存储不可用，这些设置不会保存。")
    : storageReady ? "" : tr("解锁本机存储后才能修改存储设置。");
  return `
    <div class="content-stack">
      <div class="page-heading">
        <div class="page-title">
          <h1>${t("settings")}</h1>
          <p>${tr("调整外观、语言与本机加密存储行为。")}</p>
        </div>
      </div>
      <div class="grid-12">
        <section class="dashboard-card span-6">
          <div class="card-header"><h2>${tr("外观与语言")}</h2></div>
          <div class="setting-row">
            <div class="setting-label"><strong>${tr("主题")}</strong><span>${tr("切换亮色或暗色界面。")}</span></div>
            <div class="segmented" role="group" aria-label="${tr("主题")}">
              <button class="segment${state.theme === "light" ? " is-active" : ""}" type="button" data-setting-theme="light">${tr("浅色")}</button>
              <button class="segment${state.theme === "dark" ? " is-active" : ""}" type="button" data-setting-theme="dark">${tr("深色")}</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="setting-label"><strong>${tr("语言")}</strong><span>${tr("切换界面显示语言。")}</span></div>
            <div class="segmented" role="group" aria-label="${tr("语言")}">
              <button class="segment${state.language === "zh" ? " is-active" : ""}" type="button" data-language="zh">${tr("中文")}</button>
              <button class="segment${state.language === "en" ? " is-active" : ""}" type="button" data-language="en">English</button>
            </div>
          </div>
        </section>
        <section class="dashboard-card span-6">
          <div class="card-header"><h2>${tr("本机加密存储")}</h2></div>
          <div class="setting-row">
            <div class="setting-label"><strong>${tr("自动保存导入的报表")}</strong><span>${tr("导入后自动加密保存到本机浏览器。")}</span></div>
            <label class="switch">
              <input id="autoSaveToggle" type="checkbox"${state.vaultAutoSave ? " checked" : ""}${disabled} />
              <span aria-hidden="true"></span>
            </label>
          </div>
          <div class="setting-row">
            <div class="setting-label"><strong>${tr("自动锁定时长")}</strong><span>${tr("无操作后自动锁定已解锁的本机报表。")}</span></div>
            <select class="setting-select" id="autoLockSelect"${disabled}>
              ${[1, 4, 5, 15, 30, 60].map((minutes) => `<option value="${minutes}"${state.vaultAutoLockMinutes === minutes ? " selected" : ""}>${formatNumber(minutes)} ${tr("分钟")}</option>`).join("")}
            </select>
          </div>
          ${storageHint ? `<p class="setting-hint">${escapeHtml(storageHint)}</p>` : ""}
        </section>
      </div>
    </div>
  `;
}

function renderSecurityPage() {
  const unlocked = state.vaultStatus === "unlocked";
  const statusText = unlocked ? tr("已解锁") : state.vaultStatus === "locked" ? tr("已锁定") : tr("本机存储未启用");
  return `
    <div class="content-stack">
      <div class="page-heading">
        <div class="page-title">
          <h1>${t("security")}</h1>
          <p>${tr("查看本机加密存储状态并管理敏感数据。")}</p>
        </div>
      </div>
      <div class="grid-12">
        <section class="dashboard-card span-6">
          <div class="card-header"><h2>${tr("加密状态")}</h2><span class="pill${unlocked ? " positive" : ""}">${statusText}</span></div>
          <div class="setting-row">
            <div class="setting-label"><strong>${tr("本机报表")}</strong><span>${tr("加密保存在当前浏览器，不上传服务器。")}</span></div>
            <span class="mono">${formatNumber(state.vaultSavedReports.length)}</span>
          </div>
          <div class="button-row security-actions">
            ${unlocked ? `<button class="secondary-button" id="lockNowButton" type="button">${icon("lock")}${tr("立即锁定")}</button>` : ""}
            <button class="secondary-button" id="securityExportButton" type="button"${unlocked ? "" : " disabled"}>${icon("download")}${tr("导出加密备份")}</button>
            ${unlocked ? `<button class="danger-button" id="securityClearButton" type="button"${state.vaultConfirmClear ? " disabled" : ""}>${tr("清除本机数据")}</button>` : ""}
          </div>
          ${state.vaultConfirmClear ? `
            <div class="vault-confirm">
              <p>${tr("确认清除本机数据？所有加密报表将被删除，且无法恢复。")}</p>
              <div class="button-row">
                <button class="danger-button" id="confirmSecurityClear" type="button"${state.vaultBusy ? " disabled" : ""}>${tr("确认清除")}</button>
                <button class="secondary-button" id="cancelSecurityClear" type="button">${tr("取消")}</button>
              </div>
            </div>` : ""}
          ${state.vaultError ? `<div class="error-banner" role="alert">${escapeHtml(state.vaultError)}</div>` : ""}
        </section>
        <section class="dashboard-card span-6">
          <div class="card-header"><h2>${tr("隐私说明")}</h2></div>
          <p class="security-copy">${tr("文件只在当前浏览器中读取、解析并加密保存，不上传服务器。加密数据仅保留在本机浏览器，可随时导出或删除。")}</p>
          <p class="security-copy">${tr("口令只用于本机解密，不会离开设备；忘记口令将无法恢复已保存的报表，请务必自行备份。")}</p>
          <p class="security-copy">${tr("启用 AI 分析时，只有你主动发送的聚合摘要、对话和按需查询结果会发往所配置的模型服务；摘要不包含账户编号、姓名和逐笔原始记录。")}</p>
        </section>
      </div>
    </div>
  `;
}

function renderAiPage(data) {
  const config = state.ai.config;
  const external = config.external || normalizeAiExternalConfig();
  const configured = Boolean(config.baseUrl && config.model && config.apiKey);
  const summary = buildAnalysisSummary(data);
  const summaryJson = JSON.stringify(summary, null, 2);
  const contextTokens = estimateTokens(summaryJson);
  return `
    <div class="content-stack ai-page">
      ${renderPageHeading(t("aiTitle"), data, tr("用自然语言分析当前报表的收益、持仓和交易数据。"))}
      <div class="grid-12">
        <section class="dashboard-card span-7 ai-chat-card">
          <div class="card-header">
            <h2>${tr("对话")}</h2>
            <button class="secondary-button" id="aiClearButton" type="button"${state.ai.busy || !state.ai.messages.length ? " disabled" : ""}>${tr("清空对话")}</button>
          </div>
          <div class="ai-messages" id="aiMessages">
            ${state.ai.messages.length ? state.ai.messages.map(renderAiMessage).join("") : `
              <div class="ai-empty">
                <p>${tr("暂无对话。可以先问一个问题。")}</p>
                <div class="ai-suggestions">
                  ${AI_SUGGESTIONS.map((prompt) => `<button class="ai-suggestion" type="button" data-ai-prompt="${escapeAttribute(tr(prompt))}">${escapeHtml(tr(prompt))}</button>`).join("")}
                </div>
              </div>`}
          </div>
          ${state.ai.error ? `<div class="error-banner" role="alert">${escapeHtml(state.ai.error)}</div>` : ""}
          <form class="ai-composer" id="aiForm">
            <textarea id="aiInput" rows="2" placeholder="${escapeAttribute(tr("输入问题，Enter 发送，Shift+Enter 换行"))}">${escapeHtml(state.ai.input)}</textarea>
            ${state.ai.busy
              ? `<button class="secondary-button" id="aiStopButton" type="button">${tr("停止")}</button>`
              : `<button class="primary-button" type="submit">${icon("arrowUp")}${tr("发送")}</button>`}
          </form>
          <p class="ai-meta">${tr("上下文约")} ${formatNumber(contextTokens)} tokens · ${tr("AI 生成内容可能有误，请以报表数据为准；不构成投资建议。")}</p>
        </section>
        <section class="dashboard-card span-5 ai-config-card" id="aiConfigCard">
          <div class="card-header">
            <h2>${tr("连接设置")}</h2>
            <span class="pill${configured ? " positive" : ""}">${configured ? tr("已配置") : tr("未配置")}</span>
          </div>
          <form class="ai-config-form" id="aiConfigForm" autocomplete="off">
            <label class="ai-field">
              <span>${tr("API 地址")}</span>
              <input id="aiBaseUrl" type="url" value="${escapeAttribute(config.baseUrl)}" placeholder="https://api.openai.com/v1" />
            </label>
            <label class="ai-field">
              <span>${tr("模型")}</span>
              <input id="aiModel" type="text" value="${escapeAttribute(config.model)}" placeholder="gpt-4o-mini" />
            </label>
            <label class="ai-field">
              <span>${tr("API Key")}</span>
              <input id="aiKey" type="password" value="${escapeAttribute(config.apiKey)}" placeholder="sk-..." autocomplete="new-password" />
            </label>
            <label class="share-check">
              <input id="aiRemember" type="checkbox"${config.remember ? " checked" : ""} />
              <span>${tr("保存在此浏览器")}</span>
            </label>
            <label class="share-check">
              <input id="aiToolsToggle" type="checkbox"${state.ai.toolsEnabled ? " checked" : ""} />
              <span>${tr("允许按需查询本地数据（工具调用）")}</span>
            </label>
            <fieldset class="ai-search-config">
              <legend>${tr("外部资料（可选）")}</legend>
              <label class="share-check">
                <input id="aiExternalToggle" type="checkbox"${external.enabled ? " checked" : ""} />
                <span>${tr("允许模型联网获取外部资料")}</span>
              </label>
              <p class="setting-hint">${escapeHtml(tr("外部资料工具默认关闭，不使用第三方搜索服务。启用后，模型会按问题自行选择内置的公开财经、区域官方与公告来源，按持仓代码查询个股新闻，也可检索其他公开 RSS/Atom 地址，或读取单个公开 URL；无需配置来源。请求经本地代理发出，纯静态托管不可用。请勿在 URL 或问题中提供账户号码或姓名。"))}</p>
            </fieldset>
            <p class="setting-hint">${escapeHtml(tr("支持 OpenAI 兼容接口（如 DeepSeek、OpenRouter）。API Key 只在勾选“保存在此浏览器”时写入 localStorage，共享设备请勿保存。"))}</p>
            <div class="ai-config-actions">
              <button class="primary-button" type="submit">${tr("保存设置")}</button>
              <button class="secondary-button" id="aiTestButton" type="button">${tr("测试连接")}</button>
            </div>
            <p class="ai-test-result" id="aiTestResult" role="status" aria-live="polite"></p>
          </form>
          <div class="ai-privacy">
            <p>${escapeHtml(tr("点击发送后，基础摘要、对话内容，以及模型按需查询返回的本地数据会发送到你配置的模型服务。基础摘要不含账户编号与姓名；按需查询可能包含逐笔交易、持仓和金额，具体查询什么取决于你的问题与设置。"))}</p>
            <p>${escapeHtml(tr("启用外部资料后，模型会通过本地代理请求内置来源、它选择的公开 RSS/Atom 地址或指定公开 URL；请求地址会显示在工具轨迹中。"))}</p>
            <details>
              <summary>${tr("查看基础摘要（不含对话与按需查询结果）")}</summary>
              <pre class="ai-preview">${escapeHtml(summaryJson)}</pre>
              <p class="setting-hint">${escapeHtml(tr("以上仅为固定发送的基础摘要；按需查询结果在发送时动态生成，不在此预览中。"))}</p>
            </details>
          </div>
        </section>
      </div>
    </div>
  `;
}

function formatUsageCount(value) {
  return Number.isFinite(value) ? formatNumber(value) : tr("未提供");
}

function renderAiUsage(usage) {
  if (!usage || !Number.isFinite(usage.totalTokens)) return "";
  const lines = [
    `${tr("输出")} ${formatUsageCount(usage.outputTokens)}`,
    `${tr("缓存未命中输入")} ${formatUsageCount(usage.cacheMissInputTokens)}`,
    `${tr("缓存命中输入")} ${formatUsageCount(usage.cacheHitInputTokens)}`
  ];
  const title = `${tr("本回合消耗")} ${formatNumber(usage.totalTokens)} tokens · ${lines.join(" · ")}`;
  const tip = lines.map((line) => `<span>${escapeHtml(line)}</span>`).join("");
  return `<span class="ai-usage" tabindex="0" role="note" aria-label="${escapeAttribute(title)}">
    <span class="ai-token-usage">${formatNumber(usage.totalTokens)} tokens</span>
    <span class="ai-usage-tip" role="tooltip">${tip}</span>
  </span>`;
}

function renderAiMessage(message) {
  const isUser = message.role === "user";
  const streaming = state.ai.busy && !isUser && message === state.ai.messages[state.ai.messages.length - 1];
  const body = isUser
    ? escapeHtml(message.content).replace(/\n/g, "<br />")
    : renderAssistantMarkdown(stripToolCallMarkup(message.content || ""));
  const trace = !isUser && message.tools?.length
    ? `<div class="ai-tool-trace">${message.tools.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>`
    : "";
  const usage = !isUser ? renderAiUsage(message.usage) : "";
  return `
    <div class="ai-message ${isUser ? "is-user" : "is-assistant"}"${streaming ? ' data-ai-stream="1"' : ""}>
      <span class="ai-role">${isUser ? tr("你") : tr("助手")}</span>
      <div class="ai-bubble">${!isUser && streaming && !message.content ? `<span class="ai-typing">${tr("思考中…")}</span>` : body}${trace}${usage}</div>
    </div>
  `;
}

function updateAiStream(content) {
  const bubble = document.querySelector('[data-ai-stream="1"] .ai-bubble');
  if (bubble) bubble.innerHTML = renderAssistantMarkdown(stripToolCallMarkup(content));
}

function updateAiToolStatus() {
  const bubble = document.querySelector('[data-ai-stream="1"] .ai-bubble');
  if (bubble) bubble.innerHTML = `<span class="ai-typing">${tr("正在查询本地数据…")}</span>`;
}

function scrollAiMessages() {
  requestAnimationFrame(() => {
    const list = document.querySelector("#aiMessages");
    if (list) list.scrollTop = list.scrollHeight;
  });
}

async function sendAiMessage(rawText) {
  if (state.ai.busy) return;
  const text = String(rawText || "").trim();
  if (!text) return;
  const config = state.ai.config;
  if (!config.baseUrl || !config.model || !config.apiKey) {
    state.ai.error = tr("请先填写 API 地址、模型和 API Key。");
    render();
    document.querySelector("#aiBaseUrl")?.focus();
    return;
  }
  state.ai.input = "";
  state.ai.error = "";
  state.ai.messages.push({ role: "user", content: text });
  const assistant = { role: "assistant", content: "" };
  state.ai.messages.push(assistant);
  state.ai.busy = true;
  render();
  scrollAiMessages();

  const summary = buildAnalysisSummary(state.data);
  const history = state.ai.messages.slice(0, -2);
  const external = state.ai.toolsEnabled && isAiExternalEnabled(config);
  const messages = buildChatMessages({ summary, history, userMessage: text, language: state.language, external });
  const controller = new AbortController();
  aiController = controller;
  const notices = [];
  try {
    const result = await runAnalysisTurn({
      data: state.data,
      proxyBase: document.baseURI,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      messages,
      toolsEnabled: state.ai.toolsEnabled,
      external,
      signal: controller.signal,
      onDelta: (delta) => {
        assistant.content += delta;
        updateAiStream(assistant.content);
      },
      onToolCall: () => {
        if (!assistant.content.trim()) updateAiToolStatus();
      },
      onNotice: (code) => {
        if (code === "tools-unsupported") notices.push(tr("该接口不支持工具调用，已回退为摘要模式。"));
      }
    });
    assistant.tools = [...result.trace, ...notices];
    assistant.usage = result.usage;
    if (!assistant.content.trim()) {
      assistant.content = result.trace.length
        ? tr("已达到本地查询上限，模型未能给出最终回答。请换个问法或缩小范围。")
        : tr("模型没有返回内容。");
    }
  } catch (error) {
    if (error?.name === "AbortError") {
      if (assistant.content.trim()) assistant.content += `\n\n${tr("（已停止生成）")}`;
      else state.ai.messages.pop();
    } else {
      state.ai.messages.pop();
      state.ai.error = tr("AI 请求失败：") + describeAiError(error);
    }
  } finally {
    aiController = null;
    state.ai.busy = false;
    render();
    scrollAiMessages();
  }
}

function describeAiError(error) {
  const message = error?.message || String(error);
  if (error instanceof TypeError && /fetch/i.test(message)) {
    return tr("无法连接模型服务：网络不可达，或该接口不允许浏览器跨域（CORS）。本地运行 npm run serve 时会自动使用同源代理。");
  }
  return message;
}

function stopAiMessage() {
  aiController?.abort();
}

function clearAiMessages() {
  if (state.ai.busy) return;
  state.ai.messages = [];
  state.ai.error = "";
  render();
}

function readAiConfigForm() {
  const external = normalizeAiExternalConfig({
    enabled: Boolean(document.querySelector("#aiExternalToggle")?.checked)
  });
  return {
    baseUrl: String(document.querySelector("#aiBaseUrl")?.value || "").trim().replace(/\/+$/, ""),
    model: String(document.querySelector("#aiModel")?.value || "").trim(),
    apiKey: String(document.querySelector("#aiKey")?.value || "").trim(),
    remember: Boolean(document.querySelector("#aiRemember")?.checked),
    external
  };
}

async function handleAiTestConnection() {
  const button = document.querySelector("#aiTestButton");
  const result = document.querySelector("#aiTestResult");
  const show = (status, message) => {
    if (!result) return;
    result.className = `ai-test-result is-${status}`;
    result.textContent = message;
  };
  const { baseUrl, model, apiKey } = readAiConfigForm();
  if (!baseUrl || !model || !apiKey) {
    show("error", tr("请先填写 API 地址、模型和 API Key。"));
    return;
  }
  if (button) button.disabled = true;
  show("pending", tr("正在测试连接…"));
  const started = performance.now();
  try {
    await testChatConnection({ baseUrl, model, apiKey, proxyBase: document.baseURI });
    const elapsed = Math.max(1, Math.round(performance.now() - started));
    show("ok", `${tr("连接成功")} · ${formatNumber(elapsed)} ms`);
  } catch (error) {
    show("error", tr("连接失败：") + describeAiError(error));
  } finally {
    if (button) button.disabled = false;
  }
}

function handleAiConfigSubmit(event) {
  event.preventDefault();
  const { baseUrl, model, apiKey, remember, external } = readAiConfigForm();
  state.ai.config = { baseUrl, model, apiKey, remember, external };
  resetAiToolsCapability();
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(remember
      ? { baseUrl, model, apiKey, remember: true, external }
      : { baseUrl, model, remember: false, external }));
  } catch {
    // Storage may be unavailable in private browsing; the in-memory config still works.
  }
  state.ai.error = "";
  render();
}

function normalizeAiExternalConfig(value = {}) {
  return { enabled: value?.enabled === true };
}

function isAiExternalEnabled(config) {
  return config?.external?.enabled === true;
}

function loadAiConfig() {
  try {
    const stored = JSON.parse(localStorage.getItem(AI_CONFIG_KEY) || "{}");
    return {
      baseUrl: String(stored.baseUrl || ""),
      model: String(stored.model || ""),
      apiKey: String(stored.apiKey || ""),
      remember: Boolean(stored.remember && stored.apiKey),
      external: normalizeAiExternalConfig(stored.external)
    };
  } catch {
    return { baseUrl: "", model: "", apiKey: "", remember: false, external: normalizeAiExternalConfig() };
  }
}

function renderOverview(data) {
  const currency = data.baseCurrency || "USD";
  const totalPL = data.plSummary.total.total;
  const portfolioAllocation = buildPortfolioAllocation(data);
  return `
    <div class="content-stack">
      ${renderPageHeading(t("overviewHeading"), data, t("overviewSubtitle"))}
      ${data.plSummary.total.total === null ? `<div class="error-banner">${tr("盈亏汇总数据缺失；相关指标显示为 —。")}</div>` : ""}
      <div class="grid-12">
        ${renderKpi(tr("期末净值"), formatMoney(data.nav.total, currency), renderDateRange(data), "span-3")}
        ${renderKpi(tr("现金"), formatMoney(data.nav.cash, currency), "Net Asset Value / Cash", "span-3")}
        ${renderKpi(tr("总盈亏"), formatMoney(totalPL, currency), tr("已实现 + 未实现"), "span-3", totalPL)}
        ${renderKpi(tr("时间加权收益"), formatPercent(data.nav.rateOfReturn), "IBKR TWR", "span-3", data.nav.rateOfReturn)}
        ${renderKpi(tr("交易订单"), formatNumber(data.tradeSummary.orderCount), `${formatNumber(data.tradeSummary.stockOrders)} ${t("stocks")} / ${formatNumber(data.tradeSummary.forexOrders)} ${t("forex")}`, "span-3")}
        ${renderKpi(tr("当前持仓"), formatNumber(data.positions.length), `${formatNumber(data.assetAllocation.length)} ${tr("个资产类别")}`, "span-3")}
        ${renderKpi(tr("识别区块"), formatNumber(Object.keys(data.sectionStats).length), "CSV sections", "span-3")}
        ${renderKpi(tr("佣金费用"), formatMoney(data.tradeSummary.totalCommissions, currency), "Trades summary", "span-3", -data.tradeSummary.totalCommissions)}
      </div>
      <div class="grid-12">
        <section class="dashboard-card span-6">
          <div class="card-header"><h2>${tr("资产配置")}</h2><span class="pill">${escapeHtml(currency)}</span></div>
          ${renderAllocation(portfolioAllocation, currency)}
        </section>
        <section class="dashboard-card span-6">
          <div class="card-header"><h2>${tr("币种敞口")}</h2><span class="pill">${escapeHtml(currency)}</span></div>
          ${renderAllocation(data.currencyExposure, currency)}
        </section>
        <section class="table-card span-7">
          <div class="table-header"><h2>${tr("NAV 变化")}</h2></div>
          ${renderSimpleTable([tr("项目"), tr("金额")], data.navChange.map((row) => [tr(row.label), signedMoney(row.value, currency)]), [false, true])}
        </section>
        <section class="dashboard-card span-5">
          <div class="card-header"><h2>${tr("资产配置占比")}</h2><span class="pill">${escapeHtml(currency)}</span></div>
          ${renderAllocationPie(portfolioAllocation, currency)}
        </section>
      </div>
    </div>
  `;
}

function renderPerformance(data) {
  const currency = data.baseCurrency || "USD";
  const pl = data.plSummary.total;

  return `
    <div class="content-stack">
      ${renderPageHeading(t("performanceHeading"), data, t("performanceSubtitle"))}
      ${data.plSummary.total.total === null ? `<div class="error-banner">${tr("盈亏汇总数据缺失；相关指标显示为 —。")}</div>` : ""}
      <div class="grid-12">
        ${renderKpi(tr("已实现盈亏"), formatMoney(pl.realized, currency), "Realized P/L", "span-4 performance-kpi", pl.realized, {
          label: t("returnRate"),
          value: `${formatSignedPercent(safePercent(pl.realized, data.nav.total))} / NAV`,
          toneValue: pl.realized
        })}
        ${renderKpi(tr("未实现盈亏"), formatMoney(pl.unrealized, currency), "Unrealized P/L", "span-4 performance-kpi", pl.unrealized, {
          label: t("returnRate"),
          value: `${formatSignedPercent(safePercent(pl.unrealized, data.nav.total))} / NAV`,
          toneValue: pl.unrealized
        })}
        ${renderKpi(tr("总盈亏"), formatMoney(pl.total, currency), "Total P/L", "span-4 is-featured performance-kpi", pl.total, {
          label: t("returnRate"),
          value: `${formatSignedPercent(safePercent(pl.total, data.nav.total))} / NAV`,
          toneValue: pl.total
        })}
        <section class="dashboard-card span-6">
          <div class="card-header">
            <div>
              <h2>${t("plDistribution")}</h2>
              <p class="card-kicker">${t("plDistributionKicker")}</p>
            </div>
            <span class="pill">${escapeHtml(currency)}</span>
          </div>
          ${renderPlDistribution(data)}
        </section>
        <section class="table-card span-6">
          <div class="table-header"><h2>${tr("主要贡献者")}</h2><span class="pill">${formatNumber(data.tickerPL.length)} tickers</span></div>
          ${renderTopContributors(data, currency)}
        </section>
        <section class="dashboard-card chart-card span-12">
          <div class="card-header">
            <h2>${tr("月度收入与支出")}</h2>
            <span class="tag-list"><span class="pill">${tr("净额")}</span><span class="pill">${tr("费用")}</span></span>
          </div>
          ${renderMonthlyChart(data.monthlySummary, currency)}
        </section>
        <section class="table-card span-12">
          <div class="table-header"><h2>${tr("已实现交易排行")}</h2></div>
          ${renderRealizedTrades(data, currency)}
        </section>
      </div>
    </div>
  `;
}

function renderDailyStats(data) {
  const currency = data.baseCurrency || "USD";
  const rows = data.dailyTradeStats || [];
  const months = Array.from(new Set(rows.map((row) => row.month))).sort();
  const selectedMonth = months.includes(state.dailyMonth) ? state.dailyMonth : months.at(-1) || "";
  const monthRows = selectedMonth ? rows.filter((row) => row.month === selectedMonth) : [];
  const tradeRows = selectedMonth ? (data.tradeDetails || []).filter((row) => row.month === selectedMonth) : [];
  const totalTrades = monthRows.reduce((sum, row) => sum + row.tradeCount, 0);
  const totalGross = monthRows.reduce((sum, row) => sum + row.grossTradeValue, 0);
  const totalRealized = monthRows.reduce((sum, row) => sum + row.realizedPL, 0);
  const daysInMonth = selectedMonth ? getDaysInMonth(selectedMonth) : 0;
  const averageTrades = daysInMonth ? totalTrades / daysInMonth : 0;

  return `
    <div class="content-stack">
      ${renderPageHeading(t("dailyHeading"), data, t("dailySubtitle"))}
      <div class="daily-toolbar">
        <label class="month-select-label">
          <span>${tr("月份")}</span>
          <select class="month-select" id="dailyMonthSelect" ${months.length ? "" : "disabled"}>
            ${months.map((month) => `<option value="${escapeAttribute(month)}"${month === selectedMonth ? " selected" : ""}>${escapeHtml(formatMonthLabel(month))}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="grid-12">
        <section class="dashboard-card span-7 daily-calendar-card">
          <div class="card-header"><h2>${tr("盈亏日历")}</h2><span class="pill">${escapeHtml(selectedMonth || "-")}</span></div>
          ${renderProfitCalendar(monthRows, selectedMonth, currency)}
        </section>
        <section class="dashboard-card span-5 daily-trades-card">
          <div class="card-header"><h2>${tr("每日交易统计")}</h2><span class="pill">${formatNumber(totalTrades)} trades</span></div>
          ${renderDailyTradeChart(monthRows, selectedMonth)}
          <div class="daily-stat-grid">
            ${renderDailyStat(tr("总交易笔数"), formatNumber(totalTrades))}
            ${renderDailyStat(tr("总成交额"), formatMoney(totalGross, currency))}
            ${renderDailyStat(tr("日均交易"), formatNumber(averageTrades, 1))}
            ${renderDailyStat(tr("已实现盈亏"), signedMoney(totalRealized, currency), totalRealized)}
          </div>
        </section>
        <section class="table-card span-12">
          <div class="table-header"><h2>${tr("交易流水")}</h2><span class="pill">${formatNumber(tradeRows.length)} rows</span></div>
          ${renderDailyTradeTable(tradeRows, currency)}
        </section>
      </div>
    </div>
  `;
}

function renderPositions(data) {
  const currency = data.baseCurrency || "USD";
  const rows = data.positions.filter((position) => searchMatch([
    position.symbol,
    position.baseSymbol,
    position.assetCategory,
    position.currency,
    position.side
  ]));
  return `
    <div class="content-stack">
      ${renderPageHeading(t("positionsHeading"), data, t("positionsSubtitle"))}
      <div class="grid-12">
        <section class="dashboard-card span-4">
          <div class="card-header"><h2>${tr("持仓资产分布")}</h2><span class="pill">${formatNumber(rows.length)} rows</span></div>
          ${renderAllocation(summarizeVisiblePositions(rows, "assetCategory"), currency)}
        </section>
        <section class="dashboard-card span-4">
          <div class="card-header"><h2>${tr("方向")}</h2></div>
          ${renderAllocation(summarizeVisiblePositions(rows, "side"), currency)}
        </section>
        <section class="dashboard-card span-4">
          <div class="card-header"><h2>${tr("币种")}</h2></div>
          ${renderAllocation(summarizeVisiblePositions(rows, "currency"), currency)}
        </section>
        <section class="table-card span-12">
          <div class="table-header"><h2>Open Positions</h2><span class="pill">${formatNumber(rows.length)} / ${formatNumber(data.positions.length)}</span></div>
          ${rows.length ? renderPositionsTable(rows, currency) : renderEmpty(tr("没有匹配的持仓。"))}
        </section>
        <section class="dashboard-card span-12 position-chart-card">
          <div class="card-header">
            <div>
              <h2>${tr("持仓资产分布")}</h2>
              <p class="card-kicker">${tr("按标的市值与现金统计")}</p>
            </div>
          </div>
          ${renderPositionAssetPie(rows, currency, data.nav.cash)}
        </section>
      </div>
    </div>
  `;
}

function renderDataQuality(data) {
  const sectionRows = Object.entries(data.sectionStats)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([section, count]) => [section, formatNumber(count)]);
  const rateRows = Object.entries(data.exchangeRates).map(([currency, rate]) => [currency, formatNumber(rate, 6)]);

  return `
    <div class="content-stack">
      ${renderPageHeading(t("dataHeading"), data, t("dataSubtitle"))}
      <div class="grid-12">
        <section class="table-card span-6">
          <div class="table-header"><h2>${tr("已解析 CSV 区块")}</h2><span class="pill">${formatNumber(sectionRows.length)}</span></div>
          ${renderSimpleTable([tr("区块"), tr("行数")], sectionRows, [false, true])}
        </section>
        <section class="table-card span-6">
          <div class="table-header"><h2>${tr("基础货币换算")}</h2><span class="pill">${escapeHtml(data.baseCurrency || "USD")}</span></div>
          ${renderSimpleTable([tr("币种"), tr("汇率")], rateRows, [false, true])}
        </section>
        <section class="dashboard-card span-12">
          <div class="card-header"><h2>${tr("解析诊断")}</h2></div>
          ${renderWarnings(data.warnings)}
        </section>
      </div>
    </div>
  `;
}

function renderPageHeading(title, data, subtitle) {
  return `
    <div class="page-heading">
      <div class="page-title">
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(renderDateRange(data))} · ${t("baseCurrency")}：${escapeHtml(data.baseCurrency || "USD")} · ${t("account")}：${escapeHtml(maskAccount(data.accountInfo.account))}</p>
        <p>${escapeHtml(subtitle)}</p>
      </div>
    </div>
  `;
}

function renderKpi(label, value, foot, className = "span-3", toneValue = null, sideMetric = null) {
  const toneClass = Number.isFinite(toneValue) && toneValue !== 0 ? (toneValue > 0 ? " positive" : " negative") : "";
  const sideToneClass = sideMetric && Number.isFinite(sideMetric.toneValue) && sideMetric.toneValue !== 0 ? ` ${valueClass(sideMetric.toneValue)}` : "";
  return `
    <section class="kpi-card ${className}">
      <div class="kpi-label">${escapeHtml(label)}</div>
      <div class="kpi-body">
        <div class="kpi-main">
          <div class="kpi-value${toneClass}">${escapeHtml(value)}</div>
          <div class="kpi-foot">${escapeHtml(foot || "")}</div>
        </div>
        ${sideMetric ? `
          <div class="kpi-side">
            <span>${escapeHtml(sideMetric.label || "")}</span>
            <strong class="${sideToneClass.trim()}">${escapeHtml(sideMetric.value || "")}</strong>
          </div>
        ` : ""}
      </div>
    </section>
  `;
}

function renderPlDistribution(data) {
  const rows = [
    [t("stocks"), data.plSummary.stocks],
    [t("options"), data.plSummary.options],
    [t("forex"), data.plSummary.forex]
  ];
  const total = data.plSummary.total;
  const maxAbs = Math.max(
    ...rows.flatMap(([, value]) => [Math.abs(value.realized), Math.abs(value.unrealized), Math.abs(value.total)]),
    Math.abs(total.realized),
    Math.abs(total.unrealized),
    Math.abs(total.total),
    1
  );

  return `
    <div class="pl-distribution">
      <div class="pl-total-panel">
        <div>
          <span>${t("total")}</span>
          <strong class="${valueClass(total.total)}">${escapeHtml(formatMoney(total.total, data.baseCurrency))}</strong>
        </div>
        <div class="pl-total-split">
          <span>${t("realized")} <b class="${valueClass(total.realized)}">${escapeHtml(formatMoney(total.realized, data.baseCurrency))}</b></span>
          <span>${t("unrealized")} <b class="${valueClass(total.unrealized)}">${escapeHtml(formatMoney(total.unrealized, data.baseCurrency))}</b></span>
        </div>
      </div>
      <div class="pl-category-grid">
        ${rows.map(([label, value]) => renderPlCategory(label, value, data.baseCurrency, maxAbs)).join("")}
      </div>
    </div>
  `;
}

function renderPlCategory(label, value, currency, maxAbs) {
  return `
    <div class="pl-category-card">
      <div class="pl-category-head">
        <span>${escapeHtml(label)}</span>
        <strong class="${valueClass(value.total)}">${escapeHtml(formatMoney(value.total, currency))}</strong>
      </div>
      ${renderPlMetric(t("realized"), value.realized, currency, maxAbs)}
      ${renderPlMetric(t("unrealized"), value.unrealized, currency, maxAbs)}
    </div>
  `;
}

function renderPlMetric(label, value, currency, maxAbs) {
  const width = Math.max(3, Math.min(100, (Math.abs(value) / maxAbs) * 100));

  return `
    <div class="pl-metric">
      <div class="pl-metric-top">
        <span>${escapeHtml(label)}</span>
        <strong class="${valueClass(value)}">${escapeHtml(formatMoney(value, currency))}</strong>
      </div>
      <div class="pl-metric-track" aria-hidden="true">
        <span class="pl-metric-fill ${value < 0 ? "is-negative" : "is-positive"}" style="width:${width}%"></span>
      </div>
    </div>
  `;
}

function renderTopContributors(data, currency) {
  const totalAbs = data.tickerPL.reduce((sum, row) => sum + Math.abs(row.realizedPL), 0) || 1;
  const rows = data.tickerPL
    .filter((row) => searchMatch([row.ticker]))
    .slice()
    .sort((a, b) => Math.abs(b.realizedPL) - Math.abs(a.realizedPL))
    .slice(0, 8)
    .map((row) => [
      `<strong>${escapeHtml(row.ticker)}</strong>`,
      `<span class="${valueClass(row.realizedPL)}">${escapeHtml(signedMoney(row.realizedPL, currency))}</span>`,
      `${formatPercent((Math.abs(row.realizedPL) / totalAbs) * 100)}`
    ]);

  return rows.length ? renderSimpleTable([tr("代码"), tr("总盈亏"), tr("贡献百分比")], rows, [false, true, true], true) : renderEmpty(tr("暂无 ticker 贡献数据。"));
}

function renderRealizedTrades(data, currency) {
  // Keep the top-10-by-P/L selection; only the display order is chronological.
  const rows = (data.tradeSummary.topRealizedTrades || [])
    .filter((row) => searchMatch([row.symbol, row.category, row.currency]))
    .slice(0, 10)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((row) => [
      formatDate(row.date),
      escapeHtml(row.symbol),
      escapeHtml(row.category),
      `<span class="${valueClass(row.realizedPL)}">${escapeHtml(signedMoney(row.realizedPL, row.currency || currency))}</span>`
    ]);
  return rows.length ? renderSimpleTable([tr("日期"), tr("代码"), tr("类别"), tr("已实现盈亏")], rows, [false, false, false, true], true) : renderEmpty(tr("暂无已实现交易。"));
}

function renderPositionsTable(rows, currency) {
  const tableRows = [];
  const tableTitles = [];
  for (const row of rows) {
    const rowCurrency = row.currency || currency;
    const sideText = row.side === "Long" ? tr("多头") : row.side === "Short" ? tr("空头") : row.side || "-";
    const multiplier = row.multiplier > 0 ? row.multiplier : 1;
    const unitCost = row.quantity ? Math.abs(row.costBasis) / (Math.abs(row.quantity) * multiplier) : null;
    const values = {
      symbol: row.symbol || "-",
      assetCategory: row.assetCategory || "-",
      side: sideText,
      quantity: formatNumber(row.quantity, 4),
      value: formatMoney(row.value, rowCurrency),
      costBasis: formatMoney(row.costBasis, rowCurrency),
      unitCost: Number.isFinite(unitCost) ? formatMoney(unitCost, rowCurrency) : "—",
      dilutedUnitCost: Number.isFinite(row.dilutedUnitCost) ? formatMoney(row.dilutedUnitCost, rowCurrency) : "-",
      dividends: formatMoney(row.dividends || 0, rowCurrency),
      unrealizedPL: signedMoney(row.unrealizedPL, rowCurrency),
      currency: row.currency || currency
    };
    tableRows.push([
      `<strong>${escapeHtml(values.symbol)}</strong>`,
      escapeHtml(values.assetCategory),
      sideLabel(row.side),
      values.quantity,
      escapeHtml(values.value),
      escapeHtml(values.costBasis),
      escapeHtml(values.unitCost),
      escapeHtml(values.dilutedUnitCost),
      `<span class="${valueClass(row.dividends)}">${escapeHtml(values.dividends)}</span>`,
      `<span class="${valueClass(row.unrealizedPL)}">${escapeHtml(values.unrealizedPL)}</span>`,
      escapeHtml(values.currency)
    ]);
    tableTitles.push([
      `${tr("标的")}: ${values.symbol}`,
      `${tr("资产")}: ${values.assetCategory}`,
      `${tr("方向")}: ${values.side}`,
      `${tr("数量")}: ${values.quantity}`,
      `${tr("市值")}: ${values.value}`,
      `${tr("成本")}: ${values.costBasis}`,
      `${tr("单位成本")}: ${values.unitCost}`,
      `${tr("单位摊薄成本")}: ${values.dilutedUnitCost}`,
      `${tr("股息")}: ${values.dividends}`,
      `${tr("未实现")}: ${values.unrealizedPL}`,
      `${tr("币种")}: ${values.currency}`
    ]);
  }
  return renderSimpleTable([tr("标的"), tr("资产"), tr("方向"), tr("数量"), tr("市值"), tr("成本"), tr("单位成本"), tr("单位摊薄成本"), tr("股息"), tr("未实现"), tr("币种")], tableRows, [false, false, false, true, true, true, true, true, true, true, false], true, tableTitles);
}

function buildPositionAssetAllocation(positions, cash = 0, currency = "USD") {
  const map = new Map();

  for (const position of positions) {
    const value = Math.abs(position.baseValue ?? position.value);
    if (!value) continue;

    const name = position.baseSymbol || position.symbol || "Other";
    map.set(name, (map.get(name) || 0) + value);
  }

  const cashValue = Number.isFinite(cash) && cash > 0 ? cash : 0;
  if (cashValue && searchMatch(["Cash", tr("现金"), currency])) {
    const cashLabel = tr("现金");
    map.set(cashLabel, (map.get(cashLabel) || 0) + cashValue);
  }

  const total = Array.from(map.values()).reduce((sum, value) => sum + value, 0);
  if (!total) return [];

  return Array.from(map.entries())
    .map(([name, value]) => ({
      name,
      value,
      weight: value / total
    }))
    .sort((a, b) => b.value - a.value);
}

function renderPositionAssetPie(positions, currency, cash = 0) {
  const rows = buildPositionAssetAllocation(positions, cash, currency);
  if (!rows.length) return renderEmpty(tr("暂无持仓市值数据。"));

  let cursor = 0;
  const gradient = rows
    .map((row, index) => {
      const start = cursor;
      const end = cursor + row.weight * 100;
      cursor = end;
      return `${POSITION_PIE_COLORS[index % POSITION_PIE_COLORS.length]} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
    })
    .join(", ");
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return `
    <div class="position-pie-layout">
      <div class="asset-pie" style="--position-pie-gradient:${gradient}" role="img" aria-label="${tr("持仓资产分布")}"></div>
      <div class="position-pie-legend">
        ${rows.map((row, index) => `
          <div class="position-pie-row">
            <span class="position-pie-label">
              <i style="background:${POSITION_PIE_COLORS[index % POSITION_PIE_COLORS.length]}"></i>
              ${escapeHtml(row.name)}
            </span>
            <span class="position-pie-value">
              <strong>${formatPercent(row.weight * 100)}</strong>
              <span>${escapeHtml(formatMoney(row.value, currency))}</span>
            </span>
          </div>
        `).join("")}
        <div class="pie-total">${escapeHtml(formatMoney(total, currency))}</div>
      </div>
    </div>
  `;
}

function renderProfitCalendar(rows, month, currency) {
  if (!month) return renderEmpty(tr("暂无逐日交易数据。"));

  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = getDaysInMonth(month);
  const firstDay = new Date(year, monthNumber - 1, 1).getDay();
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const maxAbs = Math.max(1, ...rows.map((row) => Math.abs(row.realizedPL)));
  const cells = [];

  for (let i = 0; i < firstDay; i += 1) {
    cells.push(`<div class="calendar-cell is-empty" aria-hidden="true"></div>`);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const row = byDay.get(day);
    const value = row?.realizedPL || 0;
    const intensity = row ? Math.min(0.78, 0.16 + Math.abs(value) / maxAbs * 0.52) : 0;
    const tone = value > 0 ? "is-positive" : value < 0 ? "is-negative" : "";
    cells.push(`
      <div class="calendar-cell ${tone}" style="--heat-alpha:${intensity.toFixed(2)}" title="${escapeAttribute(`${month}-${String(day).padStart(2, "0")}: ${escapeHtml(signedMoney(value, currency))} · ${formatNumber(row?.tradeCount || 0)} trades`)}">
        <span class="calendar-day">${day}</span>
        ${row ? `<strong class="${valueClass(value)}">${signedCalendarAmount(value)}</strong>` : ""}
      </div>
    `);
  }

  while (cells.length % 7 !== 0) {
    cells.push(`<div class="calendar-cell is-empty" aria-hidden="true"></div>`);
  }

  return `
    <div class="calendar-weekdays">
      ${(state.language === "en" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] : ["日", "一", "二", "三", "四", "五", "六"]).map((day) => `<span>${day}</span>`).join("")}
    </div>
    <div class="profit-calendar">
      ${cells.join("")}
    </div>
  `;
}

function renderDailyTradeChart(rows, month) {
  if (!month) return renderEmpty(tr("暂无逐日交易数据。"));
  const daysInMonth = getDaysInMonth(month);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const maxCount = Math.max(1, ...rows.map((row) => row.tradeCount));
  const bars = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const row = byDay.get(day);
    const count = row?.tradeCount || 0;
    bars.push(`
      <div class="daily-bar-column" title="${escapeAttribute(`${month}-${String(day).padStart(2, "0")}: ${formatNumber(count)} trades`)}">
        <div class="daily-bar" style="height:${Math.max(count ? 8 : 2, count / maxCount * 150)}px"></div>
        <span>${String(day).padStart(2, "0")}</span>
      </div>
    `);
  }

  return `<div class="daily-trade-chart">${bars.join("")}</div>`;
}

function renderDailyStat(label, value, tone = null) {
  const className = typeof tone === "number" ? valueClass(tone) : "";
  return `
    <div class="daily-stat">
      <span>${escapeHtml(label)}</span>
      <strong class="${className}">${escapeHtml(value)}</strong>
    </div>
  `;
}

function renderDailyTradeTable(rows, currency) {
  if (!rows.length) return renderEmpty(tr("当前月份没有交易记录。"));
  // Newest trades first; the parser keeps tradeDetails in ascending order.
  const sorted = [...rows].sort((a, b) => b.dateTime.localeCompare(a.dateTime));
  const tableRows = [];
  const tableTitles = [];
  for (const row of sorted) {
    const rowCurrency = row.currency || currency;
    const values = {
      time: formatDateTime(row.dateTime),
      symbol: row.baseSymbol || row.symbol || "-",
      side: row.side === "Sell" ? tr("卖出") : row.side === "Buy" ? tr("买入") : row.side || "-",
      asset: row.assetCategory || "-",
      quantity: formatNumber(Math.abs(row.quantity), 4),
      price: formatMoney(row.price, rowCurrency),
      grossValue: formatMoney(row.grossValue, rowCurrency),
      commission: formatMoney(row.commission, row.commissionCurrency || rowCurrency),
      realizedPL: signedMoney(row.realizedPL, rowCurrency)
    };
    tableRows.push([
      values.time,
      `<strong>${escapeHtml(values.symbol)}</strong>`,
      sideBadge(row.side),
      escapeHtml(values.asset),
      values.quantity,
      escapeHtml(values.price),
      escapeHtml(values.grossValue),
      escapeHtml(values.commission),
      `<span class="${valueClass(row.realizedPL)}">${escapeHtml(values.realizedPL)}</span>`
    ]);
    tableTitles.push([
      `${tr("成交时间")}: ${values.time}`,
      `${tr("股票代码")}: ${values.symbol}`,
      `${tr("方向")}: ${values.side}`,
      `${tr("资产")}: ${values.asset}`,
      `${tr("数量")}: ${values.quantity}`,
      `${tr("成交价")}: ${values.price}`,
      `${tr("成交金额")}: ${values.grossValue}`,
      `${tr("佣金")}: ${values.commission}`,
      `${tr("已实现盈亏")}: ${values.realizedPL}`
    ]);
  }
  return renderSimpleTable([tr("成交时间"), tr("股票代码"), tr("方向"), tr("资产"), tr("数量"), tr("成交价"), tr("成交金额"), tr("佣金"), tr("已实现盈亏")], tableRows, [false, false, false, false, true, true, true, true, true], true, tableTitles);
}

function renderSimpleTable(headers, rows, numericColumns = [], allowHtml = false, titleRows = []) {
  return `
    <div class="table-scroll">
      <table>
        <thead>
          <tr>${headers.map((header, index) => `<th class="${numericColumns[index] ? "numeric" : ""}">${escapeHtml(header)}</th>`).join("")}</tr>
        </thead>
        <tbody>
          ${rows.map((row, rowIndex) => `
            <tr>
              ${row.map((cell, index) => {
                const title = titleRows[rowIndex]?.[index];
                return `<td class="${numericColumns[index] ? "numeric mono" : ""}"${title ? ` title="${escapeAttribute(title)}"` : ""}>${allowHtml ? cell : escapeHtml(cell)}</td>`;
              }).join("")}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderAllocation(rows, currency) {
  if (!rows || !rows.length) return renderEmpty(tr("暂无可展示的数据。"));
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.value)));
  return `
    <div class="allocation-grid">
      ${rows.slice(0, 8).map((row) => `
        <div class="allocation-row">
          <strong>${escapeHtml(displayGroup(row.name))}</strong>
          <div class="mini-track"><div class="mini-fill" style="width:${Math.max(2, Math.abs(row.value) / max * 100)}%"></div></div>
          <span class="numeric mono">${escapeHtml(formatMoney(row.value, currency))} · ${formatPercent((row.weight || 0) * 100)}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function buildPortfolioAllocation(data) {
  const rows = data.assetAllocation.map((row) => ({ ...row }));
  const cash = Math.max(0, data.nav.cash || 0);

  if (cash > 0) {
    rows.push({
      name: "Cash",
      value: cash,
      weight: 0
    });
  }

  const total = rows.reduce((sum, row) => sum + Math.abs(row.value), 0);
  if (!total) return rows;

  return rows
    .map((row) => ({
      ...row,
      value: Math.abs(row.value),
      weight: Math.abs(row.value) / total
    }))
    .sort((a, b) => b.value - a.value);
}

function renderAllocationPie(rows, currency) {
  if (!rows || !rows.length) return renderEmpty(tr("暂无可展示的数据。"));
  const sourceRows = rows.filter((row) => Math.abs(row.value) > 0);
  if (!sourceRows.length) return renderEmpty(tr("暂无可展示的数据。"));

  const total = sourceRows.reduce((sum, row) => sum + Math.abs(row.value), 0) || 1;
  const topRows = sourceRows.slice(0, 5);
  const otherValue = sourceRows.slice(5).reduce((sum, row) => sum + Math.abs(row.value), 0);
  const pieRows = otherValue > 0 ? [...topRows, { name: tr("其他"), value: otherValue, weight: otherValue / total }] : topRows;
  let cursor = 0;
  const segments = pieRows.map((row, index) => {
    const percent = row.weight || Math.abs(row.value) / total;
    const start = cursor;
    const end = cursor + percent * 100;
    cursor = end;
    return `${PIE_COLORS[index % PIE_COLORS.length]} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
  });

  return `
    <div class="allocation-pie">
      <div class="pie-visual" style="--pie-gradient:${segments.join(", ")};" aria-label="${tr("资产配置")}">
        <span>${formatPercent(100)}</span>
      </div>
      <div class="pie-legend">
        ${pieRows.map((row, index) => {
          const percent = (row.weight || Math.abs(row.value) / total) * 100;
          return `
            <div class="pie-legend-row">
              <span class="pie-label">
                <i style="background:${PIE_COLORS[index % PIE_COLORS.length]}"></i>
                ${escapeHtml(displayGroup(row.name))}
              </span>
              <span class="numeric mono">${formatPercent(percent)}</span>
            </div>
          `;
        }).join("")}
        <div class="pie-total">${escapeHtml(formatMoney(total, currency))}</div>
      </div>
    </div>
  `;
}

function renderMonthlyChart(rows, currency) {
  if (!rows || !rows.length) return renderEmpty(tr("暂无月度数据。"));
  const max = Math.max(1, ...rows.map((row) => Math.max(Math.abs(row.net), row.commissions + row.fees)));
  return `
    <div class="monthly-chart" aria-label="${tr("月度净额图表")}">
      ${rows.slice(-12).map((row) => {
        const expense = Math.max(0, row.commissions + row.fees);
        const netText = formatMoney(row.net, currency);
        const expenseText = formatMoney(expense, currency);
        return `
          <div class="chart-column" tabindex="0" aria-label="${escapeAttribute(`${row.month}: ${tr("净额")} ${netText}, ${tr("费用")} ${expenseText}`)}">
            <div class="chart-tooltip" role="tooltip">
              <span class="chart-tooltip-month">${escapeHtml(row.month)}</span>
              <span class="chart-tooltip-row"><i class="chart-tooltip-dot net"></i>${tr("净额")}<b>${escapeHtml(netText)}</b></span>
              <span class="chart-tooltip-row"><i class="chart-tooltip-dot expense"></i>${tr("费用")}<b>${escapeHtml(expenseText)}</b></span>
            </div>
            <div class="chart-bar" style="height:${Math.max(3, Math.abs(row.net) / max * 150)}px"></div>
            <div class="chart-bar expense" style="height:${Math.max(3, expense / max * 80)}px"></div>
            <div class="chart-label">${escapeHtml(shortMonth(row.month))}</div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderWarnings(warnings) {
  if (!warnings || !warnings.length) {
    return `<div class="empty-state"><span><strong>${tr("数据结构正常")}</strong><br />${tr("未发现关键区块缺失。")}</span></div>`;
  }
  return `<div class="warning-list">${warnings.map((warning) => `<div class="warning-item">${escapeHtml(displayWarning(warning))}</div>`).join("")}</div>`;
}

function renderEmpty(message) {
  return `<div class="empty-state">${escapeHtml(message)}</div>`;
}

function renderFooter() {
  return `
    <footer class="footer">
      <div class="footer-inner">
        <span>${tr("Github地址")}</span>
        <a href="https://github.com/hyperlyz/ibkrstatement-plus" target="_blank" rel="noopener noreferrer">hyperlyz/ibkrstatement-plus</a>
      </div>
    </footer>
  `;
}

function bindUploadEvents() {
  const fileInput = document.querySelector("#fileInput");
  const dropzone = document.querySelector("#dropzone");
  const chooseButton = document.querySelector("#chooseFileButton");
  const parseTextButton = document.querySelector("#parseTextButton");
  const sampleButton = document.querySelector("#sampleButton");

  chooseButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    fileInput?.click();
  });

  fileInput?.addEventListener("change", () => {
    if (fileInput.files?.length) readFiles([...fileInput.files]);
  });

  dropzone?.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzone.classList.add("is-dragging");
  });

  dropzone?.addEventListener("dragleave", () => {
    dropzone.classList.remove("is-dragging");
  });

  dropzone?.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");
    if (event.dataTransfer?.files?.length) readFiles([...event.dataTransfer.files]);
  });

  parseTextButton?.addEventListener("click", () => {
    parseText(document.querySelector("#pasteInput")?.value || "", "pasted-report.csv");
  });

  sampleButton?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    loadSample();
  });
}

function bindDashboardEvents() {
  bindThemeToggle();
  bindLanguageSwitch();
  bindVaultEvents();
  bindAiEvents();
  bindInstitutionEvents();
  const addInput = document.querySelector("#addStatementsInput");
  document.querySelector("#addStatementsButton")?.addEventListener("click", () => addInput?.click());
  addInput?.addEventListener("change", () => {
    if (addInput.files?.length) readFiles([...addInput.files], true);
  });
  const dropzone = document.querySelector("#statementDropzone");
  dropzone?.addEventListener("dragover", event => {
    event.preventDefault();
    dropzone.classList.add("is-dragging");
  });
  dropzone?.addEventListener("dragleave", () => dropzone.classList.remove("is-dragging"));
  dropzone?.addEventListener("drop", event => {
    event.preventDefault();
    dropzone.classList.remove("is-dragging");
    if (event.dataTransfer?.files?.length) readFiles([...event.dataTransfer.files], true);
  });
  document.querySelectorAll("[data-remove-statement]").forEach(button => {
    button.addEventListener("click", () => removeStatement(Number(button.dataset.removeStatement)));
  });

  document.querySelectorAll(".tab-button").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeTab = button.dataset.tab || "overview";
      render();
    });
  });

  document.querySelector("#resetButton")?.addEventListener("click", resetReport);
  document.querySelectorAll("[data-setting-theme]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextTheme = button.dataset.settingTheme === "dark" ? "dark" : "light";
      if (state.theme === nextTheme) return;
      state.theme = nextTheme;
      localStorage.setItem("ibkr-analytics-theme", state.theme);
      applyTheme();
      render();
    });
  });
  document.querySelector("#autoSaveToggle")?.addEventListener("change", handleAutoSaveToggle);
  document.querySelector("#autoLockSelect")?.addEventListener("change", handleAutoLockChange);
  document.querySelector("#lockNowButton")?.addEventListener("click", lockVault);
  document.querySelector("#securityExportButton")?.addEventListener("click", handleExportVault);
  document.querySelector("#securityClearButton")?.addEventListener("click", () => {
    state.vaultConfirmClear = true;
    render();
  });
  document.querySelector("#confirmSecurityClear")?.addEventListener("click", handleClearVault);
  document.querySelector("#cancelSecurityClear")?.addEventListener("click", () => {
    state.vaultConfirmClear = false;
    render();
  });
  document.querySelector("#exportJsonButton")?.addEventListener("click", () => downloadJson(state.data));
  document.querySelector("#mobileExportButton")?.addEventListener("click", () => downloadJson(state.data));
  document.querySelector("#shareImageButton")?.addEventListener("click", openShareDialog);
  document.querySelector("#mobileShareButton")?.addEventListener("click", openShareDialog);
  document.querySelector("#mobileThemeToggle")?.addEventListener("click", toggleTheme);

  document.querySelectorAll("[data-share-close]").forEach((button) => {
    button.addEventListener("click", closeShareDialog);
  });

  document.querySelectorAll("[data-share-format]").forEach((button) => {
    button.addEventListener("click", () => {
      state.shareFormat = button.dataset.shareFormat || "landscape";
      renderDashboard();
    });
  });

  document.querySelector("#shareNameInput")?.addEventListener("input", (event) => {
    state.shareName = event.currentTarget.value || "";
    localStorage.setItem("ibkr-share-name", state.shareName);
    renderShareImagePreview();
  });

  document.querySelector("#shareHideNameInput")?.addEventListener("change", (event) => {
    state.shareHideName = event.currentTarget.checked;
    localStorage.setItem("ibkr-share-hide-name", state.shareHideName ? "1" : "0");
    renderShareImagePreview();
  });

  document.querySelector("#shareHideNavInput")?.addEventListener("change", (event) => {
    state.shareHideNav = event.currentTarget.checked;
    localStorage.setItem("ibkr-share-hide-nav", state.shareHideNav ? "1" : "0");
    renderShareImagePreview();
  });

  document.querySelector("#dailyMonthSelect")?.addEventListener("change", (event) => {
    state.dailyMonth = event.currentTarget.value || "";
    renderDashboard();
  });

  document.querySelector("#downloadShareImageButton")?.addEventListener("click", downloadShareImage);

  const searchInput = document.querySelector("#globalSearch");
  searchInput?.addEventListener("input", () => {
    state.search = searchInput.value;
    render();
    const nextSearch = document.querySelector("#globalSearch");
    nextSearch?.focus();
    nextSearch?.setSelectionRange(nextSearch.value.length, nextSearch.value.length);
  });
}

function bindThemeToggle() {
  document.querySelector("#themeToggle")?.addEventListener("click", toggleTheme);
}

function bindAiEvents() {
  document.querySelector("#aiForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    sendAiMessage(document.querySelector("#aiInput")?.value || "");
  });
  document.querySelector("#aiInput")?.addEventListener("input", (event) => {
    state.ai.input = event.currentTarget.value;
  });
  document.querySelector("#aiInput")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendAiMessage(event.currentTarget.value);
    }
  });
  document.querySelector("#aiStopButton")?.addEventListener("click", stopAiMessage);
  document.querySelector("#aiClearButton")?.addEventListener("click", clearAiMessages);
  document.querySelector("#aiConfigForm")?.addEventListener("submit", handleAiConfigSubmit);
  document.querySelector("#aiTestButton")?.addEventListener("click", handleAiTestConnection);
  document.querySelector("#aiToolsToggle")?.addEventListener("change", (event) => {
    state.ai.toolsEnabled = Boolean(event.currentTarget.checked);
    localStorage.setItem(AI_TOOLS_KEY, state.ai.toolsEnabled ? "1" : "0");
  });
  document.querySelectorAll("[data-ai-prompt]").forEach((button) => {
    button.addEventListener("click", () => sendAiMessage(button.dataset.aiPrompt || ""));
  });
}

function bindLanguageSwitch() {
  document.querySelectorAll("[data-language]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextLanguage = button.dataset.language === "en" ? "en" : "zh";
      if (state.language === nextLanguage) return;
      state.language = nextLanguage;
      localStorage.setItem("ibkr-analytics-language", state.language);
      applyLanguage();
      render();
    });
  });
}

async function handleAutoSaveToggle(event) {
  state.vaultAutoSave = Boolean(event.currentTarget.checked);
  if (vault && state.vaultStatus === "unlocked") {
    try {
      await vault.updateSettings({ autoSave: state.vaultAutoSave });
    } catch (error) {
      state.vaultError = translateVaultError(error);
    }
  }
  render();
}

async function handleAutoLockChange(event) {
  state.vaultAutoLockMinutes = Number(event.currentTarget.value) || 4;
  if (vault && state.vaultStatus === "unlocked") {
    try {
      await vault.updateSettings({ autoLockMinutes: state.vaultAutoLockMinutes });
    } catch (error) {
      state.vaultError = translateVaultError(error);
    }
    startIdleTimer();
  }
  render();
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  localStorage.setItem("ibkr-analytics-theme", state.theme);
  applyTheme();
  render();
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
}

function applyLanguage() {
  document.documentElement.lang = state.language === "en" ? "en" : "zh-CN";
}

function tr(text) {
  return translate(text, state.language);
}

function displayError(error) {
  if (error?.sourceName) return error.sourceName + ": " + displayError({ ...error, sourceName: "" });
  if (error?.code === "invalidCurrency") return tr("报表包含无效币种代码。请检查 Base Currency、Currency 和佣金/MTM 列标题。");
  if (error?.code === "missingExchangeRate") return tr("缺少基础货币换算汇率：") + error.currency + tr("。请在报表中包含 Base Currency Exchange Rate 或 MTM 外汇汇率后重新导入。");
  if (error?.code === "mergeInvalidPeriod") {
    const period = String(error.period || "").trim();
    return tr("无法识别报表周期，无法确定合并顺序。")
      + (period ? `${tr("检测到的 Period 为：")}${period}。` : tr("报表中没有 Period/Statement Period 字段。"));
  }
  const mergeErrors = {
    emptyStatements: "没有可解析的内容。",
    invalidStatement: "解析失败。请确认文件是 IBKR Activity Statement CSV/TXT，且包含 Header/Data 结构。",
    mergeMissingAccount: "合并需要每份报表包含账户编号。请补充 Account Information 后重试。",
    mergeAccountMismatch: "只能合并同一账户的报表。请选择账户编号一致的 Statement。",
    mergeCurrencyMismatch: "报表基础货币不一致，无法合并。请导出相同基础货币的报表。",
    mergeMissingBaseCurrency: "合并需要每份报表明确提供基础货币。请补充 Base Currency 后重试。",
    mergeOverlappingPeriods: "报表周期重叠，无法安全累计盈亏。请移除重叠报表，或重新导出互不重叠的周期。",
    mergeDateOutsidePeriod: "报表明细日期超出声明周期。请检查 Statement Period 和明细日期。"
  };
  if (mergeErrors[error?.code]) return tr(mergeErrors[error.code]);
  return tr(String(error || ""));
}

function t(key) {
  return copy[state.language]?.[key] || copy.zh[key] || key;
}

async function readFiles(files, append = false) {
  if (!files.length || state.importing) return;
  const revision = ++state.importRevision;
  state.importing = true;
  state.error = "";
  render();
  try {
    const sources = await Promise.all(files.map(async file => ({
      text: decodeReportFile(await file.arrayBuffer()).text, name: file.name
    })));
    if (revision !== state.importRevision) return;
    state.importing = false;
    importSources(sources, append);
  } catch (error) {
    if (revision !== state.importRevision) return;
    state.importing = false;
    state.error = "读取文件失败，请重新选择报表。";
    render();
  }
}

async function loadSample() {
  if (state.importing) return;
  const revision = ++state.importRevision;
  state.importing = true;
  render();
  try {
    const response = await fetch("./samples/ibkr-sample-demo.csv?v=1.0.3");
    if (!response.ok) throw new Error("sample unavailable");
    const text = await response.text();
    if (revision !== state.importRevision) return;
    state.importing = false;
    parseText(text, "ibkr-sample-demo.csv");
  } catch (error) {
    if (revision !== state.importRevision) return;
    state.importing = false;
    state.error = "示例文件读取失败，请确认通过本地服务打开项目。";
    renderUpload();
  }
}

function maybeAutoLoadSample() {
  if (state.autoSampleStarted || state.data) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get("sample") !== "1") return;
  state.autoSampleStarted = true;
  loadSample();
}

function parseText(text, sourceName) {
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    state.error = "没有可解析的内容。";
    renderUpload();
    return;
  }

  importSources([{ text: cleanText, name: sourceName || "pasted-report.csv" }]);
}

function importSources(sources, append = false) {
  try {
    const combined = append ? [...state.sources, ...sources] : sources;
    // Unique internal names keep removal unambiguous even for identical filenames.
    const names = new Set();
    const named = combined.map(source => {
      let name = source.name;
      let suffix = 2;
      while (names.has(name)) name = `${source.name} (${suffix++})`;
      names.add(name);
      return { ...source, name };
    });
    const parsed = parseIbkrReports(named);
    state.data = parsed;
    const retained = new Set(parsed.mergeInfo.sources.map(source => source.name));
    state.sources = named.filter(source => retained.has(source.name));
    state.sourceName = parsed.mergeInfo.sources.map(source => source.name).join(", ");
    state.search = "";
    state.error = "";
    state.dailyMonth = "";
    if (!append) state.activeTab = "performance";
    state.shareOpen = new URLSearchParams(window.location.search).get("share") === "1";
    renderDashboard();
    void autoSaveSources(state.sources);
  } catch (error) {
    if (!append) {
      state.data = null;
      state.sources = [];
      state.sourceName = "";
    }
    state.error = error.code ? { code: error.code, currency: error.currency, sourceName: error.sourceName } : "解析失败。请确认文件是 IBKR Activity Statement CSV/TXT，且包含 Header/Data 结构。";
    render();
  }
}

function removeStatement(index) {
  if (state.importing || !Number.isInteger(index) || index < 0 || index >= state.sources.length) return;
  const remaining = state.sources.filter((_, sourceIndex) => sourceIndex !== index);
  if (!remaining.length) resetReport();
  else importSources(remaining);
}

function resetReport() {
  state.importRevision += 1;
  state.importing = false;
  state.data = null;
  state.error = "";
  state.search = "";
  state.sourceName = "";
  state.sources = [];
  state.dailyMonth = "";
  state.shareOpen = false;
  renderUpload();
}

function downloadJson(data) {
  if (!data) return;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ibkr-analytics-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function openShareDialog() {
  state.shareOpen = true;
  renderDashboard();
}

function closeShareDialog() {
  state.shareOpen = false;
  renderDashboard();
}

async function renderShareImagePreview() {
  const canvas = document.querySelector("#shareImageCanvas");
  if (!canvas || !state.data) return;
  await drawShareImage(canvas, state.data, state.shareFormat);
}

async function downloadShareImage() {
  if (!state.data) return;
  const canvas = document.createElement("canvas");
  await drawShareImage(canvas, state.data, state.shareFormat);
  const account = (state.data.accountInfo.account || "account").replace(/[^\w-]+/g, "-");
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ibkr-share-${account}-${state.shareFormat}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, "image/png");
}

async function drawShareImage(canvas, data, format) {
  const size = SHARE_IMAGE_SIZES[format] || SHARE_IMAGE_SIZES.landscape;
  canvas.width = size.width;
  canvas.height = size.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const theme = legacyShareTheme();
  const model = buildLegacyShareModel(data);
  const logoImage = await loadShareLogoImage();

  drawLegacyShareBackground(ctx, canvas.width, canvas.height, theme);

  if (format === "portrait") {
    drawLegacyPortraitShareImage(ctx, model, theme, logoImage);
  } else {
    drawLegacyLandscapeShareImage(ctx, model, theme, logoImage);
  }
}

function loadShareLogoImage() {
  if (shareLogoImagePromise) return shareLogoImagePromise;

  shareLogoImagePromise = new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = SHARE_LOGO_SRC;
  });

  return shareLogoImagePromise;
}

function legacyShareTheme() {
  return {
    bg: "#08090b",
    panel: "#111317",
    panelSoft: "#181b20",
    ink: "#f7f7f4",
    muted: "#b7bcc4",
    faint: "#747b86",
    line: "#282c33",
    lineStrong: "#3d424c",
    brand: "#e31937",
    brandStrong: "#ff304b",
    brandSoft: "#2a0d14",
    positive: "#36d399",
    negative: "#ff7a83",
    shadow: "rgba(0,0,0,0.48)",
    grid: "rgba(255,255,255,0.045)"
  };
}

function buildLegacyShareModel(data) {
  const totalPl = data.plSummary.total;
  const customName = state.shareName.trim();
  return {
    name: state.shareHideName ? "*****" : (customName || data.accountInfo.name || tr("账户视图")),
    hideNav: state.shareHideNav,
    account: data.accountInfo.account ? maskAccount(data.accountInfo.account) : tr("未识别账户"),
    period: data.accountInfo.period || renderDateRange(data),
    currency: data.baseCurrency || "USD",
    generatedDate: new Intl.DateTimeFormat(numberLocale(), {
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date()),
    nav: data.nav.total,
    cash: data.nav.cash,
    totalPl: totalPl.total,
    realizedPl: totalPl.realized,
    unrealizedPl: totalPl.unrealized,
    returnRate: safePercent(totalPl.total, data.nav.total),
    positions: data.positions.length,
    sections: Object.keys(data.sectionStats).length,
    allocation: buildPortfolioAllocation(data),
    monthlyRows: data.monthlySummary.slice(-6),
    tickerRows: data.tickerPL.slice(0, 5)
  };
}

function drawLegacyLandscapeShareImage(ctx, model, theme, logoImage) {
  drawLegacyShareBrand(ctx, theme, logoImage, 60, 44, { logoSize: 64, logoY: 40, titleOffsetX: 84, titleOffsetY: 6 });
  drawLegacyShareTopReturn(ctx, model, theme, 650, 84, 330, { size: 82 });
  if (model.name) {
    drawLegacyShareText(ctx, model.name, 60, 124, {
      size: 44,
      weight: 820,
      color: theme.ink,
      maxWidth: 650
    });
  }

  let pillX = 60;
  pillX += drawLegacySharePill(ctx, model.account, pillX, 176, theme) + 10;
  pillX += drawLegacySharePill(ctx, model.period, pillX, 176, theme) + 10;
  drawLegacySharePill(ctx, `${model.currency} Base`, pillX, 176, theme, { tone: "brand" });

  drawLegacyShareHero(ctx, 60, 222, 440, 176, model, theme, { valueOffsetY: 62, valueScale: 0.92 });
  drawLegacyShareMetric(ctx, 520, 222, 230, 80, tr("总盈亏"), formatMoney(model.totalPl, model.currency), model.totalPl, theme);
  drawLegacyShareMetric(ctx, 520, 318, 230, 80, tr("持仓数"), formatNumber(model.positions), model.positions, theme);
  drawLegacyShareAllocation(ctx, 770, 222, 370, 176, model, theme, { compact: true });
  drawLegacyShareMonthlyTrend(ctx, 60, 422, 530, 146, model, theme, { compact: true });
  drawLegacyShareTickerList(ctx, 610, 422, 530, 146, model, theme, { rowHeight: 26 });
  drawLegacyShareFooter(ctx, model, 60, 590, 1080, theme);
}

function drawLegacyPortraitShareImage(ctx, model, theme, logoImage) {
  drawLegacyShareBrand(ctx, theme, logoImage, 70, 92);
  if (model.name) {
    drawLegacyShareText(ctx, model.name, 70, 174, {
      size: 74,
      weight: 830,
      color: theme.ink,
      maxWidth: 640
    });
  }
  drawLegacyShareTopReturn(ctx, model, theme, 505, 270, 490);

  drawLegacySharePill(ctx, model.account, 70, 288, theme, { scale: 1.18 });
  drawLegacySharePill(ctx, model.period, 70, 346, theme, { scale: 1.18 });

  drawLegacyShareHero(ctx, 70, 435, 940, 220, model, theme, { scale: 1.28 });
  drawLegacyShareMetric(ctx, 70, 685, 455, 112, tr("总盈亏"), formatMoney(model.totalPl, model.currency), model.totalPl, theme, { scale: 1.12 });
  drawLegacyShareMetric(ctx, 555, 685, 455, 112, tr("未实现盈亏"), formatMoney(model.unrealizedPl, model.currency), model.unrealizedPl, theme, { scale: 1.12 });
  drawLegacyShareMetric(ctx, 70, 820, 455, 112, tr("已实现盈亏"), formatMoney(model.realizedPl, model.currency), model.realizedPl, theme, { scale: 1.12 });
  drawLegacyShareMetric(ctx, 555, 820, 455, 112, tr("持仓数"), formatNumber(model.positions), model.positions, theme, { scale: 1.12 });
  drawLegacyShareAllocation(ctx, 70, 970, 940, 285, model, theme, { scale: 1.18 });
  drawLegacyShareTickerList(ctx, 70, 1295, 940, 350, model, theme, { rowHeight: 50, scale: 1.18 });
  drawLegacyShareFooter(ctx, model, 70, 1684, 940, theme, { scale: 1.12 });
}

function drawLegacyShareBackground(ctx, width, height, theme) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 72) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 72) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = theme.brandSoft;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(width - 300, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, 215);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = theme.brand;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.moveTo(width - 180, 0);
  ctx.lineTo(width - 118, 0);
  ctx.lineTo(width, 118);
  ctx.lineTo(width, 180);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLegacyShareBrand(ctx, theme, logoImage, x, y, options = {}) {
  const logoSize = options.logoSize || 82;
  const logoY = options.logoY ?? y - 16;
  const titleOffsetX = options.titleOffsetX || 102;
  const titleOffsetY = options.titleOffsetY ?? 8;
  drawLegacyShareLogoMark(ctx, logoImage, x, logoY, logoSize, theme);
  drawLegacyShareText(ctx, "IBKR Report Studio", x + titleOffsetX, y + titleOffsetY, {
    size: 24,
    weight: 820,
    color: theme.ink
  });
}

function drawLegacyShareHero(ctx, x, y, width, height, model, theme, options = {}) {
  const scale = options.scale || 1;
  drawLegacySharePanel(ctx, x, y, width, height, theme);
  drawLegacyShareText(ctx, tr("期末净值"), x + 28, y + 26, {
    size: 20 * scale,
    weight: 740,
    color: theme.muted,
    maxWidth: width - 56
  });
  const valueY = y + (options.valueOffsetY ?? 78);
  drawLegacyShareText(ctx, model.hideNav ? "*****" : formatMoney(model.nav, model.currency), x + 28, valueY, {
    size: 50 * scale * (options.valueScale || 1),
    weight: 850,
    color: model.hideNav ? theme.faint : theme.ink,
    maxWidth: width - 56
  });
  drawLegacyShareText(ctx, `${tr("现金")} ${model.hideNav ? "*****" : formatMoney(model.cash, model.currency)}`, x + 28, y + height - 54, {
    size: 18 * scale,
    weight: 700,
    color: theme.muted,
    maxWidth: width - 56
  });
  drawLegacyShareText(ctx, `sections ${formatNumber(model.sections)}`, x + width - 28, y + height - 54, {
    size: 18 * scale,
    weight: 700,
    color: theme.faint,
    align: "right"
  });
}

function drawLegacyShareTopReturn(ctx, model, theme, x, y, width, options = {}) {
  const size = options.size || 126;
  drawLegacyShareText(ctx, formatSignedPercent(model.returnRate), x + width, y + 8, {
    size,
    weight: 860,
    color: legacyShareValueColor(model.returnRate, theme),
    align: "right"
  });
}

function drawLegacyShareMetric(ctx, x, y, width, height, label, value, tone, theme, options = {}) {
  const scale = options.scale || 1;
  drawLegacySharePanel(ctx, x, y, width, height, theme, { soft: true });
  drawLegacyShareText(ctx, label, x + 22, y + 20, {
    size: 17 * scale,
    weight: 740,
    color: theme.muted,
    maxWidth: width - 44
  });
  drawLegacyShareText(ctx, value, x + 22, y + 50 * scale, {
    size: 26 * scale,
    weight: 840,
    color: legacyShareValueColor(tone, theme),
    maxWidth: width - 44
  });
}

function drawLegacyShareAllocation(ctx, x, y, width, height, model, theme, options = {}) {
  const scale = options.scale || 1;
  const rows = model.allocation.slice(0, width > 500 ? 5 : 4);
  drawLegacySharePanel(ctx, x, y, width, height, theme);
  drawLegacyShareText(ctx, tr("资产配置"), x + 24, y + 22, {
    size: 19 * scale,
    weight: 800,
    color: theme.ink,
    maxWidth: width - 48
  });

  if (!rows.length) {
    drawLegacyShareText(ctx, tr("暂无持仓市值"), x + 24, y + 70, {
      size: 18 * scale,
      weight: 650,
      color: theme.muted,
      maxWidth: width - 48
    });
    return;
  }

  const donutRadius = Math.min(width > 500 ? 94 : 58, height * 0.28);
  const donutX = x + (width > 500 ? 150 : 88);
  const donutY = y + height / 2 + 18;
  const lineWidth = Math.max(16, donutRadius * 0.34);
  let start = -Math.PI / 2;

  ctx.save();
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "butt";
  for (const [index, row] of rows.entries()) {
    const end = start + Math.PI * 2 * row.weight;
    ctx.beginPath();
    ctx.strokeStyle = SHARE_IMAGE_COLORS[index % SHARE_IMAGE_COLORS.length];
    ctx.arc(donutX, donutY, donutRadius, start, end);
    ctx.stroke();
    start = end;
  }
  ctx.restore();

  drawLegacyShareText(ctx, "100%", donutX, donutY - 14 * scale, {
    size: 24 * scale,
    weight: 850,
    color: theme.ink,
    align: "center"
  });

  const legendX = x + (width > 500 ? 300 : 160);
  const legendY = y + 66;
  const legendGap = width > 500 ? 42 : 31;
  rows.forEach((row, index) => {
    const rowY = legendY + index * legendGap;
    ctx.fillStyle = SHARE_IMAGE_COLORS[index % SHARE_IMAGE_COLORS.length];
    drawLegacyRoundedPath(ctx, legendX, rowY + 2, 14 * scale, 14 * scale, 4);
    ctx.fill();
    drawLegacyShareText(ctx, displayGroup(row.name), legendX + 24 * scale, rowY, {
      size: 16 * scale,
      weight: 740,
      color: theme.ink,
      maxWidth: width - (legendX - x) - 92
    });
    drawLegacyShareText(ctx, formatPercent(row.weight * 100), x + width - 24, rowY, {
      size: 16 * scale,
      weight: 780,
      color: theme.muted,
      align: "right"
    });
  });
}

function drawLegacyShareTickerList(ctx, x, y, width, height, model, theme, options = {}) {
  const scale = options.scale || 1;
  const rows = model.tickerRows.slice(0, Math.max(3, Math.floor((height - 58) / (28 * scale))));
  const maxAbs = Math.max(...rows.map((row) => Math.abs(row.realizedPL)), 1);

  drawLegacySharePanel(ctx, x, y, width, height, theme);
  drawLegacyShareText(ctx, tr("贡献排行"), x + 24, y + 22, {
    size: 19 * scale,
    weight: 800,
    color: theme.ink,
    maxWidth: width - 48
  });

  if (!rows.length) {
    drawLegacyShareText(ctx, tr("暂无已平仓贡献"), x + 24, y + 70, {
      size: 17 * scale,
      weight: 650,
      color: theme.muted,
      maxWidth: width - 48
    });
    return;
  }

  const rowHeight = options.rowHeight || 28 * scale;
  rows.forEach((row, index) => {
    const rowY = y + 62 + index * rowHeight;
    const amount = formatMoney(row.realizedPL, model.currency);
    drawLegacyShareText(ctx, String(index + 1).padStart(2, "0"), x + 24, rowY + 6 * scale, {
      size: 14 * scale,
      weight: 800,
      color: theme.faint
    });
    drawLegacyShareText(ctx, row.ticker, x + 58 * scale, rowY, {
      size: 17 * scale,
      weight: 820,
      color: theme.ink,
      maxWidth: width * 0.28
    });
    drawLegacyShareText(ctx, amount, x + width - 24, rowY, {
      size: 17 * scale,
      weight: 800,
      color: legacyShareValueColor(row.realizedPL, theme),
      align: "right",
      maxWidth: width * 0.36
    });

    const trackX = x + 58 * scale;
    const trackY = rowY + 20 * scale;
    const trackW = width - (trackX - x) - 24;
    ctx.fillStyle = theme.line;
    drawLegacyRoundedPath(ctx, trackX, trackY, trackW, 4 * scale, 6);
    ctx.fill();
    ctx.fillStyle = legacyShareValueColor(row.realizedPL, theme);
    drawLegacyRoundedPath(ctx, trackX, trackY, Math.max(6, trackW * (Math.abs(row.realizedPL) / maxAbs)), 4 * scale, 6);
    ctx.fill();
  });
}

function drawLegacyShareMonthlyTrend(ctx, x, y, width, height, model, theme, options = {}) {
  const scale = options.scale || 1;
  const rows = model.monthlyRows;
  drawLegacySharePanel(ctx, x, y, width, height, theme);
  drawLegacyShareText(ctx, tr("月度趋势"), x + 24, y + 20, {
    size: 19 * scale,
    weight: 800,
    color: theme.ink,
    maxWidth: width - 48
  });

  if (!rows.length) {
    drawLegacyShareText(ctx, tr("暂无月度数据"), x + 24, y + 66, {
      size: 17 * scale,
      weight: 650,
      color: theme.muted,
      maxWidth: width - 48
    });
    return;
  }

  const chartX = x + 30;
  const chartY = y + 58;
  const chartW = width - 60;
  const chartH = height - 88;
  const baseline = chartY + chartH / 2;
  const maxAbs = Math.max(...rows.map((row) => Math.abs(row.net)), 1);
  const slot = chartW / rows.length;

  ctx.strokeStyle = theme.lineStrong;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(chartX, baseline);
  ctx.lineTo(chartX + chartW, baseline);
  ctx.stroke();

  rows.forEach((row, index) => {
    const barW = Math.max(18, slot * 0.52);
    const barH = Math.max(3, (Math.abs(row.net) / maxAbs) * (chartH / 2 - 8));
    const barX = chartX + slot * index + (slot - barW) / 2;
    const barY = row.net >= 0 ? baseline - barH : baseline;
    ctx.fillStyle = legacyShareValueColor(row.net, theme);
    drawLegacyRoundedPath(ctx, barX, barY, barW, barH, 6);
    ctx.fill();
    drawLegacyShareText(ctx, row.month.slice(5), barX + barW / 2, chartY + chartH + 8, {
      size: 13 * scale,
      weight: 740,
      color: theme.faint,
      align: "center"
    });
  });
}

function drawLegacyShareFooter(ctx, model, x, y, width, theme, options = {}) {
  const scale = options.scale || 1;
  drawLegacyShareText(ctx, "IBKR Activity Statement", x, y, {
    size: 17 * scale,
    weight: 720,
    color: theme.faint,
    maxWidth: width * 0.6
  });
  drawLegacyShareText(ctx, `${tr("生成于")} ${model.generatedDate}`, x + width, y, {
    size: 17 * scale,
    weight: 720,
    color: theme.faint,
    align: "right"
  });
}

function drawLegacySharePanel(ctx, x, y, width, height, theme, options = {}) {
  ctx.save();
  if (options.shadow !== false) {
    ctx.shadowColor = theme.shadow;
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 14;
  }
  ctx.fillStyle = options.soft ? theme.panelSoft : theme.panel;
  drawLegacyRoundedPath(ctx, x, y, width, height, 20);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawLegacySharePill(ctx, text, x, y, theme, options = {}) {
  const scale = options.scale || 1;
  const size = 17 * scale;
  const isBrand = options.tone === "brand";
  ctx.save();
  ctx.font = `760 ${size}px ${SHARE_IMAGE_FONT}`;
  const width = Math.min(420 * scale, ctx.measureText(text).width + 30 * scale);
  ctx.fillStyle = isBrand ? theme.brandSoft : theme.panelSoft;
  drawLegacyRoundedPath(ctx, x, y, width, 34 * scale, 10);
  ctx.fill();
  ctx.strokeStyle = isBrand ? theme.brand : theme.lineStrong;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  drawLegacyShareText(ctx, text, x + 15 * scale, y + 8 * scale, {
    size,
    weight: 760,
    color: isBrand ? theme.brandStrong : theme.muted,
    maxWidth: width - 30 * scale
  });
  return width;
}

function drawLegacyShareLogoMark(ctx, logoImage, x, y, size, theme) {
  ctx.save();
  drawLegacyRoundedPath(ctx, x, y, size, size, size * 0.1);
  ctx.clip();

  if (logoImage) {
    ctx.drawImage(logoImage, x, y, size, size);
  } else {
    ctx.fillStyle = "#000000";
    ctx.fillRect(x, y, size, size);
    drawLegacyShareText(ctx, "IB", x + size * 0.25, y + size * 0.3, {
      size: size * 0.34,
      weight: 900,
      color: theme.ink
    });
  }

  ctx.restore();
}

function drawLegacyShareText(ctx, text, x, y, options = {}) {
  const size = options.size || 18;
  const weight = options.weight || 650;
  ctx.save();
  ctx.font = `${weight} ${size}px ${SHARE_IMAGE_FONT}`;
  ctx.fillStyle = options.color || "#000000";
  ctx.textAlign = options.align || "left";
  ctx.textBaseline = options.baseline || "top";
  const value = options.maxWidth ? legacyFitCanvasText(ctx, String(text ?? ""), options.maxWidth) : String(text ?? "");
  ctx.fillText(value, x, y);
  ctx.restore();
}

function legacyFitCanvasText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let output = text;
  while (output.length > 1 && ctx.measureText(`${output}...`).width > maxWidth) {
    output = output.slice(0, -1);
  }
  return `${output}...`;
}

function drawLegacyRoundedPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    return;
  }

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function legacyShareValueColor(value, theme) {
  if (value > 0) return theme.positive;
  if (value < 0) return theme.negative;
  return theme.ink;
}

function summarizeVisiblePositions(rows, key) {
  const total = rows.reduce((sum, row) => sum + Math.abs(row.baseValue ?? row.value), 0) || 1;
  const map = new Map();
  for (const row of rows) {
    const name = row[key] || "Unknown";
    map.set(name, (map.get(name) || 0) + Math.abs(row.baseValue ?? row.value));
  }
  return [...map.entries()]
    .map(([name, value]) => ({ name, value, weight: value / total }))
    .sort((a, b) => b.value - a.value);
}

function searchMatch(values) {
  const query = state.search.trim().toLowerCase();
  if (!query) return true;
  return values.some((value) => String(value || "").toLowerCase().includes(query));
}

function renderDateRange(data) {
  if (data.accountInfo.period) return data.accountInfo.period;
  const first = formatDate(data.tradeSummary.firstTradeDate);
  const last = formatDate(data.tradeSummary.lastTradeDate);
  return first && last ? `${first} - ${last}` : tr("未识别周期");
}

function displayGroup(name) {
  const labels = {
    Stocks: tr("股票"),
    "Equity and Index Options": tr("期权"),
    Options: tr("期权"),
    Other: tr("其他"),
    Forex: tr("外汇"),
    Cash: tr("现金"),
    Long: tr("多头"),
    Short: tr("空头")
  };
  return labels[name] || name || "Unknown";
}

function sideLabel(side) {
  if (side === "Long") return `<span class="pill positive">${tr("多头")}</span>`;
  if (side === "Short") return `<span class="pill negative">${tr("空头")}</span>`;
  return `<span class="pill">${escapeHtml(side || "-")}</span>`;
}

function sideBadge(side) {
  if (side === "Buy") return `<span class="pill positive">${tr("买入")}</span>`;
  if (side === "Sell") return `<span class="pill negative">${tr("卖出")}</span>`;
  return `<span class="pill">${escapeHtml(side || "-")}</span>`;
}

function displayWarning(warning) {
  const labels = {
    missingAccountInfo: tr("未找到 Account Information 区块。"),
    missingNetAssetValue: tr("未找到 Net Asset Value 区块。"),
    missingTrades: tr("未找到 Trades 区块。"),
    missingPositions: tr("未找到 Open Positions 区块。"),
    missingPlSummary: tr("未找到 Realized & Unrealized Performance Summary 区块。"),
    missingPlTotal: tr("缺少盈亏总计行。"),
    sparseReport: tr("文件结构不像标准 IBKR Activity Statement CSV。"),
    mergePeriodGaps: tr("报表周期之间存在空档，累计结果仅覆盖已导入周期。"),
    mergeReturnUnavailable: tr("周期不连续或缺少收益率，合并时间加权收益显示为 —。")
  };
  return labels[warning] || warning;
}

function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24">${icons[name] || icons.analytics}</svg>`;
}

function valueClass(value) {
  if (value > 0) return "positive";
  if (value < 0) return "negative";
  return "neutral";
}

function signedMoney(value, currency) {
  if (!Number.isFinite(value)) return "—";
  const amount = Number.isFinite(value) ? value : 0;
  const formatted = formatMoney(Math.abs(amount), currency);
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `-${formatted}`;
  return formatted;
}

function signedCalendarAmount(value) {
  const amount = Number.isFinite(value) ? value : 0;
  const formatted = formatNumber(Math.abs(amount), 2);
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `-${formatted}`;
  return formatted;
}

function safePercent(value, denominator) {
  if (!Number.isFinite(value) || !Number.isFinite(denominator) || denominator === 0) return null;
  return (value / Math.abs(denominator)) * 100;
}

function formatMoney(value, currency = "USD") {
  if (!Number.isFinite(value)) return "—";
  const amount = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat(numberLocale(), {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount);
  } catch (error) {
    return `${currency} ${formatNumber(amount, 2)}`;
  }
}

function formatCompactMoney(value, currency = "USD") {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1_000_000) return formatMoney(value, currency);
  try {
    return new Intl.NumberFormat(numberLocale(), {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 2
    }).format(value);
  } catch (error) {
    return formatMoney(value, currency);
  }
}

function formatNumber(value, digits = 0) {
  const amount = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(numberLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(amount);
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return "—";
  const amount = Number.isFinite(value) ? value : 0;
  return `${formatNumber(amount, 2)}%`;
}

function formatSignedPercent(value) {
  if (!Number.isFinite(value)) return "—";
  const amount = Number.isFinite(value) ? value : 0;
  return `${amount > 0 ? "+" : ""}${formatPercent(amount)}`;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(numberLocale(), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(numberLocale(), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function formatMonthLabel(month) {
  if (!month) return "-";
  const [year, monthNumber] = String(month).split("-").map(Number);
  if (!year || !monthNumber) return month;
  return new Intl.DateTimeFormat(numberLocale(), {
    year: "numeric",
    month: "long"
  }).format(new Date(year, monthNumber - 1, 1));
}

function getDaysInMonth(month) {
  const [year, monthNumber] = String(month).split("-").map(Number);
  if (!year || !monthNumber) return 0;
  return new Date(year, monthNumber, 0).getDate();
}

function shortMonth(value) {
  if (!value) return "";
  const parts = String(value).split("-");
  return parts.length > 1 ? new Intl.DateTimeFormat(numberLocale(), { month: "short" }).format(new Date(Number(parts[0]), Number(parts[1]) - 1, 1)) : value;
}

function numberLocale() {
  return document.documentElement.lang === "en" ? "en-US" : "zh-CN";
}

function maskAccount(account) {
  if (!account) return t("unknownAccount");
  const text = String(account);
  return text.length <= 4 ? text : `${text.slice(0, 2)}••${text.slice(-3)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}
