const INSTITUTION_ALIASES = [
  { cik: "0001067983", names: ["BERKSHIRE HATHAWAY"], search: "BERKSHIRE HATHAWAY", zh: "伯克希尔·哈撒韦" },
  { cik: "0001350694", names: ["BRIDGEWATER"], search: "BRIDGEWATER", zh: "桥水基金" },
  { cik: "0001037389", names: ["RENAISSANCE TECHNOLOGIES"], search: "RENAISSANCE TECHNOLOGIES", zh: "文艺复兴科技" },
  { cik: "0001423053", names: ["CITADEL ADVISORS"], search: "CITADEL ADVISORS", zh: "城堡投资" },
  { cik: "0001649339", names: ["SCION ASSET"], search: "SCION ASSET MANAGEMENT", zh: "赛恩资本" },
  { cik: "0001364742", names: ["BLACKROCK"], search: "BLACKROCK", zh: "贝莱德" },
  { cik: "0000102909", names: ["VANGUARD GROUP"], search: "VANGUARD GROUP", zh: "先锋集团" },
  { cik: "0000093751", names: ["STATE STREET"], search: "STATE STREET", zh: "道富集团" },
  { cik: "0000019617", names: ["JPMORGAN"], search: "JPMORGAN CHASE", zh: "摩根大通" },
  { cik: "0000886982", names: ["GOLDMAN SACHS"], search: "GOLDMAN SACHS", zh: "高盛" },
  { cik: "0000895421", names: ["MORGAN STANLEY"], search: "MORGAN STANLEY", zh: "摩根士丹利" },
  { cik: "0000070858", names: ["BANK OF AMERICA"], search: "BANK OF AMERICA", zh: "美国银行" },
  { cik: "0000072971", names: ["WELLS FARGO"], search: "WELLS FARGO", zh: "富国银行" },
  { cik: "0000831001", names: ["CITIGROUP"], search: "CITIGROUP", zh: "花旗集团" },
  { cik: "0001336528", names: ["PERSHING SQUARE"], search: "PERSHING SQUARE", zh: "潘兴广场资本" },
  { names: ["UBS GROUP"], search: "UBS GROUP", zh: "瑞银集团" },
  { names: ["MILLENNIUM MANAGEMENT"], search: "MILLENNIUM MANAGEMENT", zh: "千禧管理" },
  { names: ["POINT72"], search: "POINT72", zh: "Point72" },
  { names: ["TWO SIGMA"], search: "TWO SIGMA", zh: "双西格玛" },
  { names: ["D E SHAW"], search: "D.E. SHAW", zh: "德劭集团" },
  { names: ["AQR CAPITAL"], search: "AQR CAPITAL", zh: "AQR资本" },
  { names: ["ELLIOTT INVESTMENT", "ELLIOTT ASSOCIATES"], search: "ELLIOTT INVESTMENT", zh: "艾略特投资" },
  { names: ["GREENLIGHT CAPITAL"], search: "GREENLIGHT CAPITAL", zh: "绿光资本" },
  { names: ["THIRD POINT"], search: "THIRD POINT", zh: "第三点" },
  { names: ["BAUPOST"], search: "BAUPOST", zh: "鲍波斯特集团" },
  { names: ["SOROS FUND"], search: "SOROS FUND", zh: "索罗斯基金" },
  { names: ["ICAHN"], search: "ICAHN", zh: "伊坎资本" },
  { names: ["TCI FUND"], search: "TCI FUND", zh: "TCI基金" },
  { names: ["NORGES BANK"], search: "NORGES BANK", zh: "挪威央行" },
  { names: ["ARK INVESTMENT"], search: "ARK INVESTMENT", zh: "方舟投资" },
  { names: ["FMR LLC", "FIDELITY MANAGEMENT"], search: "FMR LLC", zh: "富达投资" },
  { names: ["WELLINGTON MANAGEMENT"], search: "WELLINGTON MANAGEMENT", zh: "威灵顿管理" },
  { names: ["CAPITAL RESEARCH", "CAPITAL GROUP", "CAPITAL WORLD INVESTORS"], search: "CAPITAL WORLD INVESTORS", zh: "资本集团" },
  { names: ["TIGER GLOBAL"], search: "TIGER GLOBAL", zh: "老虎环球" },
  { names: ["COATUE"], search: "COATUE", zh: "蔻图资本" },
  { names: ["VIKING GLOBAL"], search: "VIKING GLOBAL", zh: "维京全球" },
  { names: ["LONE PINE"], search: "LONE PINE", zh: "孤松资本" },
  { names: ["DRAGONEER"], search: "DRAGONEER", zh: "德龙资本" },
  { names: ["SUSQUEHANNA"], search: "SUSQUEHANNA", zh: "萨斯奎哈纳" },
  { names: ["JANE STREET"], search: "JANE STREET", zh: "简街资本" },
  { names: ["BLACKSTONE"], search: "BLACKSTONE", zh: "黑石集团" },
  { names: ["KKR"], search: "KKR", zh: "KKR集团" },
  { names: ["APOLLO MANAGEMENT", "APOLLO GLOBAL"], search: "APOLLO MANAGEMENT", zh: "阿波罗全球" },
  { names: ["GQG PARTNERS"], search: "GQG PARTNERS", zh: "GQG合伙" },
  { names: ["APPALOOSA"], search: "APPALOOSA", zh: "阿帕卢萨管理" },
  { names: ["MAVERICK CAPITAL"], search: "MAVERICK CAPITAL", zh: "独行侠资本" },
  { names: ["DUQUESNE"], search: "DUQUESNE", zh: "杜肯家族办公室" },
  { names: ["HIMALAYA CAPITAL"], search: "HIMALAYA CAPITAL", zh: "喜马拉雅资本" },
  { names: ["HHLR", "HILLHOUSE"], search: "HHLR ADVISORS", zh: "高瓴资本" },
  { names: ["ALTI M ETER", "ALTIMETER"], search: "ALTIMETER CAPITAL", zh: "高度计资本" },
  { names: ["LANSDOWNE"], search: "LANSDOWNE", zh: "兰斯当合伙" },
  { names: ["BREVAN HOWARD"], search: "BREVAN HOWARD", zh: "布雷文·霍华德" },
  { names: ["MAN GROUP"], search: "MAN GROUP", zh: "英仕曼集团" },
  { names: ["MARSHALL WACE"], search: "MARSHALL WACE", zh: "马歇尔·韦斯" },
  { names: ["BALYASNY"], search: "BALYASNY", zh: "巴利亚斯尼" },
  { names: ["TRIAN FUND", "TRIAN"], search: "TRIAN FUND", zh: "特里安资本" }
];

const SECURITY_ALIASES = [
  { zh: "苹果", cusips: ["037833100"], tickers: ["AAPL"], names: ["APPLE"] },
  { zh: "微软", cusips: ["594918104"], tickers: ["MSFT"], names: ["MICROSOFT"] },
  { zh: "英伟达", cusips: ["67066G104"], tickers: ["NVDA"], names: ["NVIDIA"] },
  { zh: "亚马逊", cusips: ["023135106"], tickers: ["AMZN"], names: ["AMAZON COM", "AMAZON"] },
  { zh: "谷歌", cusips: ["02079K305", "02079K107", "02079K204"], tickers: ["GOOGL", "GOOG"], names: ["ALPHABET"] },
  { zh: "Meta", cusips: ["30303M102"], tickers: ["META"], names: ["META PLATFORMS"] },
  { zh: "特斯拉", cusips: ["88160R101"], tickers: ["TSLA"], names: ["TESLA"] },
  { zh: "伯克希尔·哈撒韦", cusips: ["084670702", "084670108"], tickers: ["BRK.B", "BRK.A", "BRK"], names: ["BERKSHIRE HATHAWAY"] },
  { zh: "摩根大通", cusips: ["46647B108"], tickers: ["JPM"], names: ["JPMORGAN CHASE"] },
  { zh: "高盛", cusips: ["38141G104"], tickers: ["GS"], names: ["GOLDMAN SACHS"] },
  { zh: "摩根士丹利", cusips: ["617446448"], tickers: ["MS"], names: ["MORGAN STANLEY"] },
  { zh: "美国银行", cusips: ["060505104"], tickers: ["BAC"], names: ["BANK OF AMERICA"] },
  { zh: "富国银行", cusips: ["949746101"], tickers: ["WFC"], names: ["WELLS FARGO"] },
  { zh: "花旗集团", cusips: ["172967424"], tickers: ["C"], names: ["CITIGROUP"] },
  { zh: "贝莱德", cusips: ["09247X101"], tickers: ["BLK"], names: ["BLACKROCK"] },
  { zh: "黑石集团", cusips: ["09260D107"], tickers: ["BX"], names: ["BLACKSTONE"] },
  { zh: "KKR集团", tickers: ["KKR"], names: ["KKR"] },
  { zh: "阿波罗全球", tickers: ["APO"], names: ["APOLLO GLOBAL", "APOLLO MANAGEMENT"] },
  { zh: "维萨", cusips: ["92826C839"], tickers: ["V"], names: ["VISA"] },
  { zh: "万事达", cusips: ["57636Q104"], tickers: ["MA"], names: ["MASTERCARD"] },
  { zh: "美国运通", cusips: ["025816109"], tickers: ["AXP"], names: ["AMERICAN EXPRESS"] },
  { zh: "嘉信理财", cusips: ["808513105"], tickers: ["SCHW"], names: ["CHARLES SCHWAB"] },
  { zh: "强生", cusips: ["478160104"], tickers: ["JNJ"], names: ["JOHNSON JOHNSON"] },
  { zh: "联合健康", cusips: ["91324P102"], tickers: ["UNH"], names: ["UNITEDHEALTH"] },
  { zh: "礼来", cusips: ["532457108"], tickers: ["LLY"], names: ["ELI LILLY"] },
  { zh: "辉瑞", cusips: ["717081103"], tickers: ["PFE"], names: ["PFIZER"] },
  { zh: "默沙东", cusips: ["58933Y105"], tickers: ["MRK"], names: ["MERCK"] },
  { zh: "艾伯维", cusips: ["00287Y109"], tickers: ["ABBV"], names: ["ABBVIE"] },
  { zh: "诺和诺德", cusips: ["670100205"], tickers: ["NVO"], names: ["NOVO NORDISK"] },
  { zh: "阿斯利康", cusips: ["046353108"], tickers: ["AZN"], names: ["ASTRAZENECA"] },
  { zh: "埃克森美孚", cusips: ["30231G102"], tickers: ["XOM"], names: ["EXXON MOBIL"] },
  { zh: "雪佛龙", cusips: ["166764100"], tickers: ["CVX"], names: ["CHEVRON"] },
  { zh: "西方石油", cusips: ["674599105"], tickers: ["OXY"], names: ["OCCIDENTAL PETROLEUM"] },
  { zh: "可口可乐", cusips: ["191216100"], tickers: ["KO"], names: ["COCA COLA"] },
  { zh: "百事", cusips: ["713448108"], tickers: ["PEP"], names: ["PEPSICO"] },
  { zh: "宝洁", cusips: ["742718109"], tickers: ["PG"], names: ["PROCTER GAMBLE"] },
  { zh: "沃尔玛", cusips: ["931142103"], tickers: ["WMT"], names: ["WALMART"] },
  { zh: "好市多", cusips: ["22160K105"], tickers: ["COST"], names: ["COSTCO WHOLESALE"] },
  { zh: "家得宝", cusips: ["437076102"], tickers: ["HD"], names: ["HOME DEPOT"] },
  { zh: "卡夫亨氏", cusips: ["500754106"], tickers: ["KHC"], names: ["KRAFT HEINZ"] },
  { zh: "菲利普莫里斯", cusips: ["718172109"], tickers: ["PM"], names: ["PHILIP MORRIS"] },
  { zh: "奥驰亚", cusips: ["02209S103"], tickers: ["MO"], names: ["ALTRIA"] },
  { zh: "亿滋", cusips: ["609207105"], tickers: ["MDLZ"], names: ["MONDELEZ"] },
  { zh: "迪士尼", cusips: ["254687106"], tickers: ["DIS"], names: ["WALT DISNEY"] },
  { zh: "奈飞", cusips: ["64110L106"], tickers: ["NFLX"], names: ["NETFLIX"] },
  { zh: "康卡斯特", cusips: ["20030N101"], tickers: ["CMCSA"], names: ["COMCAST"] },
  { zh: "美国电话电报", cusips: ["00206R102"], tickers: ["T"], names: ["AT T"] },
  { zh: "威瑞森", cusips: ["92343V104"], tickers: ["VZ"], names: ["VERIZON"] },
  { zh: "T-Mobile", cusips: ["872590104"], tickers: ["TMUS"], names: ["T MOBILE"] },
  { zh: "英特尔", cusips: ["458140100"], tickers: ["INTC"], names: ["INTEL"] },
  { zh: "超威半导体", cusips: ["007903107"], tickers: ["AMD"], names: ["ADVANCED MICRO DEVICES"] },
  { zh: "博通", cusips: ["11135F101"], tickers: ["AVGO"], names: ["BROADCOM"] },
  { zh: "台积电", cusips: ["874039100"], tickers: ["TSM"], names: ["TAIWAN SEMICONDUCTOR"] },
  { zh: "阿斯麦", cusips: ["N07059210"], tickers: ["ASML"], names: ["ASML HOLDING"] },
  { zh: "安谋", cusips: ["042068205"], tickers: ["ARM"], names: ["ARM HOLDINGS"] },
  { zh: "高通", cusips: ["747525103"], tickers: ["QCOM"], names: ["QUALCOMM"] },
  { zh: "思科", cusips: ["17275R102"], tickers: ["CSCO"], names: ["CISCO SYSTEMS", "CISCO"] },
  { zh: "甲骨文", cusips: ["68389X105"], tickers: ["ORCL"], names: ["ORACLE"] },
  { zh: "赛富时", cusips: ["79466L302"], tickers: ["CRM"], names: ["SALESFORCE"] },
  { zh: "奥多比", cusips: ["00724F101"], tickers: ["ADBE"], names: ["ADOBE"] },
  { zh: "财捷", cusips: ["461202103"], tickers: ["INTU"], names: ["INTUIT"] },
  { zh: "德州仪器", cusips: ["882508104"], tickers: ["TXN"], names: ["TEXAS INSTRUMENTS"] },
  { zh: "应用材料", cusips: ["038222105"], tickers: ["AMAT"], names: ["APPLIED MATERIALS"] },
  { zh: "泛林集团", cusips: ["512807108"], tickers: ["LRCX"], names: ["LAM RESEARCH"] },
  { zh: "美光", cusips: ["595112103"], tickers: ["MU"], names: ["MICRON TECHNOLOGY", "MICRON"] },
  { zh: "戴尔", cusips: ["24703L202"], tickers: ["DELL"], names: ["DELL TECHNOLOGIES"] },
  { zh: "惠普", tickers: ["HPQ"], names: ["HP"] },
  { zh: "慧与", tickers: ["HPE"], names: ["HEWLETT PACKARD ENTERPRISE"] },
  { zh: "IBM", cusips: ["459200101"], tickers: ["IBM"], names: ["INTERNATIONAL BUSINESS MACHINES"] },
  { zh: "埃森哲", cusips: ["G1151C101"], tickers: ["ACN"], names: ["ACCENTURE"] },
  { zh: "ServiceNow", cusips: ["81762P102"], tickers: ["NOW"], names: ["SERVICENOW"] },
  { zh: "Palantir", cusips: ["69608A108"], tickers: ["PLTR"], names: ["PALANTIR"] },
  { zh: "Coinbase", cusips: ["19260Q107"], tickers: ["COIN"], names: ["COINBASE GLOBAL"] },
  { zh: "微策略", cusips: ["594972408"], tickers: ["MSTR"], names: ["MICROSTRATEGY", "STRATEGY"] },
  { zh: "超微电脑", tickers: ["SMCI"], names: ["SUPER MICRO COMPUTER"] },
  { zh: "雪花公司", cusips: ["833445109"], tickers: ["SNOW"], names: ["SNOWFLAKE"] },
  { zh: "CrowdStrike", cusips: ["22788C105"], tickers: ["CRWD"], names: ["CROWDSTRIKE"] },
  { zh: "Shopify", cusips: ["82509L107"], tickers: ["SHOP"], names: ["SHOPIFY"] },
  { zh: "优步", cusips: ["90353T100"], tickers: ["UBER"], names: ["UBER TECHNOLOGIES"] },
  { zh: "爱彼迎", cusips: ["009066101"], tickers: ["ABNB"], names: ["AIRBNB"] },
  { zh: "DoorDash", tickers: ["DASH"], names: ["DOORDASH"] },
  { zh: "罗宾汉", tickers: ["HOOD"], names: ["ROBINHOOD MARKETS"] },
  { zh: "贝宝", cusips: ["70450Y103"], tickers: ["PYPL"], names: ["PAYPAL"] },
  { zh: "Block", tickers: ["XYZ", "SQ"], names: ["BLOCK"] },
  { zh: "SoFi", tickers: ["SOFI"], names: ["SOFI TECHNOLOGIES"] },
  { zh: "Affirm", tickers: ["AFRM"], names: ["AFFIRM HOLDINGS"] },
  { zh: "Toast", tickers: ["TOST"], names: ["TOAST"] },
  { zh: "Datadog", tickers: ["DDOG"], names: ["DATADOG"] },
  { zh: "Zscaler", tickers: ["ZS"], names: ["ZSCALER"] },
  { zh: "Cloudflare", tickers: ["NET"], names: ["CLOUDFLARE"] },
  { zh: "MongoDB", tickers: ["MDB"], names: ["MONGODB"] },
  { zh: "Okta", tickers: ["OKTA"], names: ["OKTA"] },
  { zh: "Workday", tickers: ["WDAY"], names: ["WORKDAY"] },
  { zh: "Atlassian", tickers: ["TEAM"], names: ["ATLASSIAN"] },
  { zh: "UiPath", tickers: ["PATH"], names: ["UIPATH"] },
  { zh: "Twilio", tickers: ["TWLO"], names: ["TWILIO"] },
  { zh: "Zoom", tickers: ["ZM"], names: ["ZOOM VIDEO COMMUNICATIONS", "ZOOM"] },
  { zh: "Roku", tickers: ["ROKU"], names: ["ROKU"] },
  { zh: "Roblox", tickers: ["RBLX"], names: ["ROBLOX"] },
  { zh: "Unity", tickers: ["U"], names: ["UNITY SOFTWARE"] },
  { zh: "DraftKings", tickers: ["DKNG"], names: ["DRAFTKINGS"] },
  { zh: "Spotify", tickers: ["SPOT"], names: ["SPOTIFY"] },
  { zh: "露露乐蒙", tickers: ["LULU"], names: ["LULULEMON ATHLETICA"] },
  { zh: "耐克", cusips: ["654106103"], tickers: ["NKE"], names: ["NIKE"] },
  { zh: "麦当劳", cusips: ["580135101"], tickers: ["MCD"], names: ["MCDONALD S"] },
  { zh: "星巴克", cusips: ["855244109"], tickers: ["SBUX"], names: ["STARBUCKS"] },
  { zh: "波音", cusips: ["097023105"], tickers: ["BA"], names: ["BOEING"] },
  { zh: "卡特彼勒", cusips: ["149123101"], tickers: ["CAT"], names: ["CATERPILLAR"] },
  { zh: "通用电气", cusips: ["369604301"], tickers: ["GE"], names: ["GENERAL ELECTRIC"] },
  { zh: "通用汽车", cusips: ["37045V100"], tickers: ["GM"], names: ["GENERAL MOTORS"] },
  { zh: "福特", cusips: ["345370860"], tickers: ["F"], names: ["FORD MOTOR"] },
  { zh: "丰田", cusips: ["892331307"], tickers: ["TM"], names: ["TOYOTA MOTOR"] },
  { zh: "洛克希德·马丁", cusips: ["539830109"], tickers: ["LMT"], names: ["LOCKHEED MARTIN"] },
  { zh: "雷神技术", cusips: ["75513E101"], tickers: ["RTX"], names: ["RTX", "RAYTHEON"] },
  { zh: "诺斯罗普·格鲁曼", cusips: ["666807102"], tickers: ["NOC"], names: ["NORTHROP GRUMMAN"] },
  { zh: "联合太平洋", cusips: ["907818108"], tickers: ["UNP"], names: ["UNION PACIFIC"] },
  { zh: "迪尔", cusips: ["244199105"], tickers: ["DE"], names: ["DEERE"] },
  { zh: "霍尼韦尔", cusips: ["438516106"], tickers: ["HON"], names: ["HONEYWELL"] },
  { zh: "3M", cusips: ["88579Y101"], tickers: ["MMM"], names: ["3M"] },
  { zh: "林德", cusips: ["G54950103"], tickers: ["LIN"], names: ["LINDE"] },
  { zh: "壳牌", cusips: ["780259305"], tickers: ["SHEL"], names: ["SHELL"] },
  { zh: "英国石油", cusips: ["055622104"], tickers: ["BP"], names: ["BP"] },
  { zh: "标普全球", cusips: ["78409V104"], tickers: ["SPGI"], names: ["S P GLOBAL"] },
  { zh: "穆迪", cusips: ["615369105"], tickers: ["MCO"], names: ["MOODY S"] },
  { zh: "明晟", cusips: ["55354G100"], tickers: ["MSCI"], names: ["MSCI"] },
  { zh: "雅诗兰黛", cusips: ["518439104"], tickers: ["EL"], names: ["ESTEE LAUDER"] },
  { zh: "美客多", cusips: ["58733R102"], tickers: ["MELI"], names: ["MERCADOLIBRE"] },
  { zh: "冬海集团", tickers: ["SE"], names: ["SEA"] },
  { zh: "Grab", tickers: ["GRAB"], names: ["GRAB HOLDINGS"] },
  { zh: "Nu Holdings", tickers: ["NU"], names: ["NU HOLDINGS"] },
  { zh: "阿里巴巴", cusips: ["01609W102"], tickers: ["BABA"], names: ["ALIBABA"] },
  { zh: "京东", cusips: ["47215P106"], tickers: ["JD"], names: ["JD COM", "JD"] },
  { zh: "拼多多", cusips: ["722304102"], tickers: ["PDD"], names: ["PDD HOLDINGS", "PINDUODUO"] },
  { zh: "百度", cusips: ["056752108"], tickers: ["BIDU"], names: ["BAIDU"] },
  { zh: "蔚来", cusips: ["62914V106"], tickers: ["NIO"], names: ["NIO"] },
  { zh: "小鹏汽车", cusips: ["98422D105"], tickers: ["XPEV"], names: ["XPENG"] },
  { zh: "理想汽车", cusips: ["50202M102"], tickers: ["LI"], names: ["LI AUTO"] },
  { zh: "腾讯音乐", tickers: ["TME"], names: ["TENCENT MUSIC"] },
  { zh: "哔哩哔哩", tickers: ["BILI"], names: ["BILIBILI"] },
  { zh: "富途", tickers: ["FUTU"], names: ["FUTU HOLDINGS"] },
  { zh: "莫德纳", tickers: ["MRNA"], names: ["MODERNA"] },
  { zh: "BioNTech", tickers: ["BNTX"], names: ["BIONTECH"] },
  { zh: "Rivian", cusips: ["76954A103"], tickers: ["RIVN"], names: ["RIVIAN AUTOMOTIVE"] },
  { zh: "Lucid", tickers: ["LCID"], names: ["LUCID GROUP"] },
  { zh: "Rocket Lab", tickers: ["RKLB"], names: ["ROCKET LAB"] },
  { zh: "AST SpaceMobile", tickers: ["ASTS"], names: ["AST SPACEMOBILE"] },
  { zh: "Archer Aviation", tickers: ["ACHR"], names: ["ARCHER AVIATION"] },
  { zh: "Joby Aviation", tickers: ["JOBY"], names: ["JOBY AVIATION"] },
  { zh: "标普500 ETF", cusips: ["78462F103"], tickers: ["SPY"], names: ["SPDR S P 500 ETF TRUST"] },
  { zh: "纳斯达克100 ETF", cusips: ["46090E103"], tickers: ["QQQ"], names: ["INVESCO QQQ TRUST"] },
  { zh: "先锋标普500 ETF", cusips: ["922908363"], tickers: ["VOO"], names: ["VANGUARD S P 500 ETF"] },
  { zh: "安硕核心标普500 ETF", cusips: ["464287200"], tickers: ["IVV"], names: ["ISHARES CORE S P 500 ETF"] },
  { zh: "黄金ETF", cusips: ["78463V107"], tickers: ["GLD"], names: ["SPDR GOLD TRUST"] }
];

const ETF_ALIASES = {
  SPY: "SPDR标普500ETF",
  DIA: "SPDR道琼斯工业平均ETF",
  ARKK: "方舟创新ETF",
  ARKQ: "方舟自主科技与机器人ETF",
  ARKW: "方舟下一代互联网ETF",
  ARKG: "方舟基因组革命ETF",
  ARKF: "方舟金融科技创新ETF",
  ARKX: "方舟太空探索与创新ETF"
};

const SECURITY_SUFFIXES = new Set([
  "INC", "CORP", "CORPORATION", "CO", "COMPANY", "LTD", "LIMITED", "PLC", "LLC", "LP",
  "SA", "NV", "AG", "SE", "HOLDINGS", "HOLDING", "GROUP", "CLASS", "CL", "COM",
  "COMMON", "STOCK", "ADR", "ADS", "SPONSORED", "THE", "A", "B", "C"
]);

function normalizedText(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function normalizedSecurityName(value) {
  const tokens = normalizedText(value).split(" ").filter(Boolean);
  while (tokens.length > 1 && SECURITY_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(" ");
}

function normalizedCik(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? digits.slice(0, 10).padStart(10, "0") : "";
}

const institutionByCik = new Map();
for (const entry of INSTITUTION_ALIASES) {
  if (entry.cik) institutionByCik.set(entry.cik, entry.zh);
  entry.keys = entry.names.map(normalizedText).filter(Boolean);
}

const securityByCusip = new Map();
const securityByTicker = new Map();
const securityByName = new Map();
for (const entry of SECURITY_ALIASES) {
  for (const cusip of entry.cusips || []) securityByCusip.set(cusip.toUpperCase(), entry.zh);
  for (const ticker of entry.tickers || []) securityByTicker.set(ticker.toUpperCase(), entry.zh);
  for (const name of entry.names || []) securityByName.set(normalizedSecurityName(name), entry.zh);
}

export function institutionAliasZh(cik, name = "") {
  const byCik = institutionByCik.get(normalizedCik(cik));
  if (byCik) return byCik;
  const normalizedName = normalizedText(name);
  if (!normalizedName) return "";
  for (const entry of INSTITUTION_ALIASES) {
    if (entry.keys.some((key) => normalizedName.includes(key))) return entry.zh;
  }
  return "";
}

export function securityAliasZh({ cusip, ticker, name } = {}) {
  const cusipKey = String(cusip || "").trim().toUpperCase();
  if (cusipKey && securityByCusip.has(cusipKey)) return securityByCusip.get(cusipKey);
  const tickerKey = String(ticker || "").trim().toUpperCase();
  if (tickerKey && securityByTicker.has(tickerKey)) return securityByTicker.get(tickerKey);
  const nameKey = normalizedSecurityName(name);
  if (nameKey && securityByName.has(nameKey)) return securityByName.get(nameKey);
  return "";
}

export function etfAliasZh(code) {
  return ETF_ALIASES[String(code || "").trim().toUpperCase()] || "";
}

export function resolveInstitutionQuery(query) {
  const raw = String(query || "").trim();
  if (!raw || !/\p{Script=Han}/u.test(raw)) return raw;
  const compact = raw.replace(/\s+/g, "");
  for (const entry of INSTITUTION_ALIASES) {
    if (!entry.zh) continue;
    const zh = entry.zh.replace(/\s+/g, "");
    if (zh.includes(compact) || compact.includes(zh)) return entry.search || entry.names[0];
  }
  return raw;
}
