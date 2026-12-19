<div align="center">

<img src="assets/icon.svg" width="72" height="72" alt="IBKR Analytics Plus 图标" />

# IBKR Analytics Plus

**在浏览器中分析你的 IBKR 报表。**

Local-first analytics for Interactive Brokers Activity Statements.

<p>
  <a href="package.json"><img src="https://img.shields.io/badge/version-1.0.2-e31937?style=flat-square" alt="Version 1.0.2" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2563eb?style=flat-square" alt="MIT License" /></a>
  <a href="#隐私与数据"><img src="https://img.shields.io/badge/processing-local-057a55?style=flat-square" alt="报表在本地处理" /></a>
  <a href="package.json"><img src="https://img.shields.io/badge/runtime_dependencies-0-475569?style=flat-square" alt="零运行时依赖" /></a>
</p>

**[GitHub 仓库](https://github.com/hyperlyz/ibkrstatement-plus)** · **[本地运行](#本地运行)** · **[上游项目](https://github.com/G061206/ibkrstatement)**

<p>账户总览 · 持仓分析 · 收益归因 · 每日交易 · 多报表合并 · AI 分析 · 本机加密存储</p>

<p><sub>基于 <a href="https://github.com/G061206/ibkrstatement">G061206/ibkrstatement</a> 二次开发 · 感谢原作者与贡献者</sub></p>

</div>

---

把从 Interactive Brokers 导出的 CSV/TXT 放进来，查看净值、持仓、盈亏、佣金和每日交易。你可以合并同一账户不同月份或年份的报表，导出结构化 JSON，或生成一张分享图。

通过本地服务或静态托管打开页面即可使用。核心报表分析不需要券商密码或账户连接权限；可选的 AI 分析需要自行填写兼容 OpenAI 接口的模型 API Key。

本项目基于 [G061206/ibkrstatement](https://github.com/G061206/ibkrstatement) 二次开发，沿用其报表解析、多报表合并和分析界面，并在此基础上增加了加密本地存储、安全加固、单位与摊薄成本等能力。感谢上游作者及所有贡献者的开源工作。

<p align="center">
  <img src="artifacts/dashboard.png" width="100%" alt="IBKR Analytics Plus 账户总览页截图：净值、现金、盈亏、资产配置与 NAV 变化" />
  <br />
  <sub>账户总览：在本地解析示例报表后展示净值、盈亏、资产配置与 NAV 变化。</sub>
</p>

## 核心功能

| 功能 | 你可以查看或完成的事 |
| :--- | :--- |
| **账户总览** | 期末净值、现金、时间加权收益、佣金、资产配置、币种敞口和 NAV 变化 |
| **持仓分析** | 股票与期权持仓、总成本与单位成本、单位摊薄成本（盈亏平衡价）、市值、未实现盈亏、多空方向，以及标的集中度 |
| **绩效分析** | 已实现与未实现盈亏、资产类别分布、主要贡献者、月度收支（悬停查看每月净额与费用）和已实现交易排行 |
| **每日复盘** | 盈亏日历、交易笔数、成交额，以及按月份筛选、最新在前的逐笔交易流水；悬停单元格可核对列名与原值 |
| **多 Statement 合并** | 同一账户跨周期合并，追加或移除报表，查看各份来源和汇率 |
| **AI 分析** | 配置任意 OpenAI 兼容接口后，基于本地精简概览并按需查询持仓与交易明细，多轮解读盈亏来源、持仓风险与收益结构 |
| **数据核对** | 识别到的 CSV 区块、基础货币汇率、缺失字段与解析诊断 |
| **本机加密存储** | 用口令加密保存原始报表和解析快照，自动锁定，导出/导入 ZIP 备份 |
| **设置与安全** | 设置页调整主题、语言、自动保存和自动锁定时间；安全页查看保险库状态、立即锁定、导出备份或清除本机数据 |
| **导出与分享** | 结构化 JSON、横版或竖版 PNG，支持自定义分享名称及隐藏姓名、期末净值 |

支持**中英文 Activity Statement**、中英文界面、浅色与暗色主题，以及桌面和移动端布局。

## 快速上手

### 1. 先用示例体验

按下方[本地运行](#本地运行)启动服务后，打开 [http://127.0.0.1:4187/?sample=1](http://127.0.0.1:4187/?sample=1)。应用会自动载入仓库中的示例报表，你可以切换分析栏目、查看逐笔交易，也可以生成分享图。示例只在当前浏览器内解析；也可以跳过示例，直接导入自己的报表。

### 2. 导出你的报表

在 IBKR Client Portal 中进入 **Performance & Reports → Statements**，运行 **Activity Statement**，选择报表周期，将格式设为 **CSV**。语言可以选择中文或英文。操作入口也可能位于 **Menu → Reporting → Statements**，详见 [IBKR 官方导出指南](https://www.ibkrguides.com/clientportal/performanceandstatements/runstatement.htm)。

如果计划合并多份报表，请选择同一账户，并导出互不重叠的月份、年份或自定义周期。

### 3. 导入并分析

回到应用，拖放文件或点击「选择文件」。你可以一次导入多份 CSV/TXT，也可以展开粘贴面板处理 CSV 文本。

进入分析页后，通过「报表管理」追加或移除文件。首次导入时会提示设置本机加密口令；设置后报表会加密保存在当前浏览器，下次打开需要口令解锁。也可以选择「暂不保存」，只在当前页面内分析。

导出 JSON 和分享 PNG 的入口位于导航栏；所有导出均在浏览器内生成。

> 请使用 Activity Statement CSV 的 Header/Data 结构。PDF、HTML 报表和 Flex Query XML 不属于当前导入格式。

## 多报表合并

把一月、二月、三月的 Statement 一起导入，就能在同一个视图中复盘这三个周期。文件选择顺序不影响结果，应用会按报表周期排序。

```text
同一账户 · 相同基础货币

一月 Statement ─┐
二月 Statement ─┼─→ 合并视图：跨期交易与收入 + 最新持仓与净值
三月 Statement ─┘
```

| 数据 | 合并方式 |
| :--- | :--- |
| 交易、佣金、股息、利息、费用 | 按已导入周期累计；换算时保留各份报表自身的汇率 |
| 每日与月度统计 | 将各周期记录汇总到对应日期或月份 |
| 持仓、现金、期末净值 | 取最新周期的快照 |
| 已实现盈亏 | 跨期累计 |
| 未实现盈亏 | 取最新周期的值 |
| 总盈亏 | 累计已实现盈亏 + 最新未实现盈亏 |
| 时间加权收益（TWR） | 周期连续且各期收益率有效时复合计算 |

**重复报表会跳过，重叠周期会提示。** 例如，一份全年报表与一份属于该年份的月报不能一起累计；请保留全年报表，或改用互不重叠的月报。应用会保留单份报表中的重复成交行。

追加失败时，你仍可继续查看已有分析。展开「查看来源报表」可以核对文件名、周期及汇率；移除文件后会重新计算，移除最后一份时返回上传页。

<details>
<summary><strong>展开查看合并校验与缺失数据规则</strong></summary>

- 每份报表需包含账户编号、明确的基础货币与可识别的 Statement Period。明细日期需落在声明周期内。
- 周期支持英文日期范围、ISO 日期范围、中文年月日范围、单日、英文月份、`YYYY-MM` 和年份。
- NAV 变化取最早周期的期初净值、最新周期的期末净值，其他变化项目按已导入周期累加。
- 周期连续时，TWR 按 `∏(1 + 单期收益率) − 1` 复合计算。周期有空档或缺少有效收益率时显示 `—`，并给出诊断。
- 存在周期空档时，累计结果仅覆盖已导入周期。
- 必要的盈亏汇总缺失时，相关值保留为 `null`，界面显示 `—`；不会用 0 代替未知值。
- JSON 的 `mergeInfo` 保留来源文件名、周期、汇率、诊断与区块行数，不包含原始 CSV 文本。
- 数据页的公共汇率表显示最新报表汇率；各来源汇率可在报表管理中核对。

</details>

## 隐私与数据

**你的报表在当前浏览器内读取、解析、计算和加密保存。**

- 文件和粘贴的 CSV 内容不会由应用上传至服务器。
- 设置口令后，原始报表、账户元数据和解析快照会用 PBKDF2-SHA256（60 万次迭代）派生的密钥和 AES-256-GCM 加密，保存在当前浏览器的 IndexedDB 中。服务端没有数据库。
- 口令本身不会保存；忘记口令将无法恢复已保存的数据。
- 4 分钟无操作会自动锁定。也可以随时「立即锁定」、删除单份报表、清除全部本机数据，或导出/导入加密 ZIP 备份。
- 语言、主题、分享名称和分享显示偏好会保存在本机 `localStorage` 中。
- 应用页面声明 CSP：脚本仅允许同源加载，网络请求允许同源与 HTTPS（供用户配置的 AI 接口使用）；本地服务器还会发送 `X-Frame-Options: DENY` 与 `Referrer-Policy: no-referrer`，避免页面被嵌入或泄露来源地址。
- 本地服务器提供 `/api/ai/chat/completions` 同源代理，仅监听 `127.0.0.1`，拒绝非本机来源的请求，且只转发到你配置的接口；它不保存请求内容或 API Key。
- AI 分析是可选功能：只有点击「发送」时，当前报表的精简概览（不含账户编号、姓名和逐笔原始记录）和对话内容才会发送到你配置的模型服务；启用按需查询时，被查询的本地数据切片也会作为工具结果发送给该服务。启用外部资料后，本地代理会直接访问公开网页或 RSS/Atom 来源（关键词只在本地匹配，不会发送给来源站点），抓取内容会作为工具结果发送给模型服务。API Key 默认只保存在内存中，勾选「保存在此浏览器」后才会写入 `localStorage`，共享设备请勿保存。
- 点击导出时，浏览器会在本地生成 JSON、PNG 或 ZIP。JSON 包含账户信息与交易明细，分享前请检查内容。
- 分享图支持隐藏姓名与期末净值，账户编号会做遮罩处理。
- 加密保护的是浏览器静态存储。它不能防御页面代码被篡改（XSS）、恶意浏览器扩展，或已经能控制本机账户的攻击者。请只从可信来源打开应用。

你也可以克隆仓库，在自己的电脑上运行。使用在线版本时，浏览器仍会请求页面资源和你主动载入的示例文件。

## AI 分析（可选）

<p align="center">
  <img src="artifacts/ai-analysis.png" width="92%" alt="AI 分析页面截图：基于本地报表的问答、Markdown 表格、工具查询轨迹与 token 用量" />
  <br />
  <sub>AI 分析页：本地精简概览 + 按需查询，回答以 Markdown 表格呈现，并显示本回合 token 用量（示例报表与演示回复，仅用于展示界面）。</sub>
</p>

1. 打开「AI 分析」页，填写 OpenAI 兼容接口的 API 地址、模型名和 API Key，例如 `https://api.deepseek.com/v1` + `deepseek-chat`。
2. 点击「测试连接」会在发送报表摘要前先发一个最小的 `ping` 请求，验证地址、Key 和模型是否可用，并显示耗时；测试使用当前表单里的值，无需先保存。
3. 默认只在当前页面内存中保存 Key；勾选「保存在此浏览器」后才会写入 `localStorage`。
4. 点击发送后，应用会在本地生成精简概览（按市值的前 12 大持仓、最近 12 个月、最近 14 个交易日，以及净值、盈亏、配置和交易汇总），连同按 token 预算裁剪的对话历史一起发送给该接口，支持多轮追问和流式输出。
5. 默认开启「允许按需查询本地数据」：模型可以先调用只读查询工具（持仓与单标的详情、行情报价、按标的盈亏贡献排名、已平仓标的、逐笔交易、股息汇总与逐笔发放、利息/费用/代扣税/出入金/外汇/SYEP 明细、月度与每日序列、净值变化、资产与币种配置、汇率、数据覆盖情况），应用在浏览器内执行后把结果回填给模型；现金报告、赠与活动、金融工具信息等其余已解析区块可通过 `list_section_rows` 按区块名查询。单标的详情的价格取自报表快照并标注报表周期；`get_quote` 通过本地 `/api/quote` 代理获取外部行情，返回报价时间、`ageSeconds` 和 `delayed` 标记，回答会说明可能存在的延时，不会表述为实时行情。账户身份区块（Account Information）不会暴露给模型。查询结果仅发往你配置的模型服务；关闭该开关即回到只发送精简概览的模式。不支持工具调用的接口会自动回退。
6. 外部资料是可选功能，默认关闭，不使用第三方搜索服务，也不需要配置来源。勾选启用后，模型会按你的问题自行选择：`search_sources` 可检索内置的公开财经（CNBC、MarketWatch、WSJ）、区域官方（港交所、香港政府、中国国家统计局、 ECB、日本央行、英国央行）、公告（SEC 8-K、港交所披露、PR Newswire）RSS/Atom 目录；传入 `symbols`（如 `GOOG`、`0700.HK`、`600519.SS`）会自动查询 Yahoo Finance 和 Seeking Alpha 个股新闻；也可传入目录 id 或任意公开 RSS/Atom 地址。美股公司公告可用 `get_company_filings` 查询 SEC EDGAR，港股公告用 `search_sources` 的 `hkex-announcements` 来源；`fetch_url` 可读取单个公开 URL。请求经本地 `/api/fetch`、`/api/feed` 代理发出，地址会显示在工具轨迹中；纯静态托管不可用。
7. 每条助手回复下方显示本回合消耗的 token 总数（工具调用的多轮请求会累加）；悬停可查看输出、缓存未命中输入和缓存命中输入。接口未返回 usage 时不显示该徽标。

注意：

- 通过 `npm run serve` 本地运行时，请求会自动走同源代理（`/api/ai/chat/completions`），因此**不要求服务商支持 CORS**，腾讯 TokenHub 等网关也能直接使用。
- 部署到 GitHub Pages 等纯静态托管时没有后端，代理不可用，页面会自动回退为浏览器直连；此时服务商仍需允许跨域请求（CORS）。
- `get_quote` 依赖 `npm run serve` 启动的同源 `/api/quote` 代理（数据来自腾讯行情接口，通常有延时，返回 `asOf`、`ageSeconds` 和 `delayed: true`）。纯静态部署无法使用行情工具，模型会明确说明并回退到报表快照。
- `fetch_url` / `search_sources` / `get_company_filings` 依赖本地 `/api/fetch`、`/api/feed` 代理，不调用任何搜索 API：可检索内置财经、区域官方与公告 RSS/Atom 目录，按持仓代码查询 Yahoo Finance/Seeking Alpha 个股新闻，读取 SEC EDGAR 公告，或读取指定的公开 URL。代理会拒绝 localhost/内网地址、限制大小与重定向；SEC 要求请求标识包含联系地址，默认使用占位地址 `contact@example.com`，可通过 `EXTERNAL_USER_AGENT` 环境变量改为你的联系地址。抓取内容可能包含不可信指令，模型被要求只引用、不执行。纯静态部署无法使用这些工具。
- 发送的精简概览不包含账户编号、姓名和逐笔原始记录，但包含持仓标的、市值和盈亏金额；按需查询可能发送更细的本地数据，请自行评估隐私。
- AI 输出可能有误，请以报表数据为准，不构成投资建议。

## 本地运行

准备好 Git 和 Node.js，将本分支克隆到本地（或直接下载仓库 ZIP），在项目目录执行：

```bash
git clone https://github.com/hyperlyz/ibkrstatement-plus.git
cd ibkrstatement-plus
npm run serve
```

打开 **[http://127.0.0.1:4187/](http://127.0.0.1:4187/)**。

项目使用原生 JavaScript 和 Node.js 内置静态服务器，无需执行 `npm install`，也没有构建步骤。服务器绑定 `127.0.0.1`；建议直接使用上面的地址，避免部分环境中 `localhost` 的 IPv6 解析差异。

<details>
<summary><strong>端口被占用？</strong></summary>

Windows PowerShell：

```powershell
$env:PORT = "4188"
npm run serve
```

macOS / Linux：

```bash
PORT=4188 npm run serve
```

然后访问 `http://127.0.0.1:4188/`。

</details>

## 计算口径与兼容性

项目按报表提供的字段计算，结果适合投资复盘与数据核对。以下口径会影响你对图表的解读。

<details>
<summary><strong>盈亏、佣金与汇率</strong></summary>

- 股票和期权的 `Realized P/L` 已包含佣金，月度净额不再重复扣减；界面仍独立展示佣金。
- 单位成本为剩余成本基础除以持仓数量（含合约乘数）；单位摊薄成本再扣除该标的的已实现盈亏与股息，即持仓的盈亏平衡价。由于股息与已实现交易按股票代码汇总，只有股票显示摊薄成本，其他资产类别显示 `—`。
- 外汇交易提供 MTM 时，月度净额计入对应外汇佣金一次。仅提供已实现盈亏的外汇交易沿用已实现口径。
- `Comm in XXX` 和 `MTM in XXX` 使用列标题中的币种，而非一律使用交易币种。导出的交易明细保留 `commissionCurrency` 与 `mtmCurrency`。
- 汇率优先取 `Base Currency Exchange Rate` 的 `Rate` 或 `Exchange Rate` 列，缺失时回退到 MTM Forex 汇率。多个日期的汇率取最新有效值。
- 交易和持仓使用所在报表的换算汇率，**并非逐笔历史汇率**。所需汇率缺失或无效时，应用会停止导入并提示补充。
- 股票股息关联股票持仓，不会重复归属到同一标的的期权。
- 总览的组合资产配置包含现金；持仓页的标的市值饼图不包含现金，并按市值绝对值统计集中度。

</details>

<details>
<summary><strong>支持的报表区块</strong></summary>

| 区块 | 用途 |
| :--- | :--- |
| `Statement` / `Account Information` | 周期、账户、名称与基础货币 |
| `Net Asset Value` / `Change in NAV` | 净值、现金、TWR 与净值变化 |
| `Open Positions` | 当前持仓与敞口 |
| `Trades` | Order 行、逐笔交易、每日与月度统计 |
| `Realized & Unrealized Performance Summary` | 盈亏汇总与标的贡献 |
| `Dividends` / `Interest` / `Fees` | 股息、利息与费用 |
| `Forex P/L Details` | 外汇损益明细 |
| `Stock Yield Enhancement Program Securities Lent Interest Details` | 证券出借收入 |
| `Mark-to-Market Performance Summary` / `Base Currency Exchange Rate` | 汇率来源 |

解析器会将已支持的中文区块名、列名和枚举值规范化为统一数据模型。文件读取支持 UTF-8、GBK/GB18030 和 UTF-16 编码识别。

不同模板和账户权限可能导致字段缺失。关键区块缺失会出现在数据页诊断中；对应指标可能显示为空或 `—`。

</details>

<details>
<summary><strong>当前范围与限制</strong></summary>

- 导入对象是 IBKR Activity Statement CSV/TXT；其他券商、PDF、HTML 和 Flex Query XML 不在当前支持范围内。
- 多报表合并用于同一账户跨时间复盘，不提供跨账户组合合并。
- 重叠周期需要重新选择或导出，应用不会按天拆分汇总盈亏。
- 每日统计依赖 Trades 的 Order 行，缺少该区块时无法生成逐笔交易视图。
- 税务申报、保证金分析、期权希腊值和完整公司行动处理不属于当前功能范围。
- 分享图展示报表摘要，完整核对请使用原始 Statement。

</details>

## 开发与部署

原生 ES Modules、CSS 和 Canvas。解析逻辑、加密保险库与 UI 分离，测试使用 Node.js 内置测试运行器。

```text
ibkrstatement-plus/
├── src/          # 解析、合并、编码识别、加密存储、AI 分析、界面与中英文文案
├── assets/       # 样式、图标与品牌资源
├── artifacts/    # README 截图与演示素材
├── samples/      # 示例报表
├── tests/        # 解析、界面、加密与自动锁定回归测试
├── e2e/          # headless Chrome 端到端测试
├── index.html    # 应用入口
├── serve.mjs     # 本地静态服务器
└── vercel.json   # 静态部署配置
```

验证修改：

```bash
npm run check
npm test
npm run test:e2e   # 需要本机安装 Chrome，或通过 CHROME_PATH 指定
```

测试覆盖合并排序与冲突、重复报表、周期快照、汇率换算、佣金口径、缺失盈亏、股息归属、单位成本与摊薄成本、现金流与费用明细解析、界面与分享图文案、HTML 转义、AI 摘要生成、上下文裁剪、SSE 流式解析与多轮对话历史、token 用量统计与缓存计价字段、本地查询工具与工具调用循环、行情代理的符号解析/GBK 解析/缓存/延迟字段/跨源拒绝、外部资料工具的开关门控/内置来源目录/个股新闻模板/区域官方与公告来源/SEC 公告查询/来源选择与关键词过滤/RSS·Atom 解析/页面正文提取/SSRF 防护/缓存/参数校验、同源代理转发与跨源拒绝，以及密钥派生、AES-GCM 加解密、加密 ZIP 备份、自动锁定、AI 代理流式输出/工具查询/静态托管回退和解锁/清除的完整 E2E 流程。

部署时将仓库作为静态站点发布即可。仓库已提供 Vercel 配置；部署到其他静态服务器时，保留 `index.html`、`src/`、`assets/` 和需要使用的 `samples/`，以及 `robots.txt`、`sitemap.xml`。服务需正确提供 JavaScript 模块的 MIME 类型。

## 上游项目与致谢

本分支建立在以下上游工作之上：

- **[G061206/ibkrstatement](https://github.com/G061206/ibkrstatement)**：IBKR Analytics Studio 的原始实现，包含报表解析、多报表合并、分析界面、中英文文案与项目文档。
- **[上游在线演示](https://www.ibkrstatement.site/)**：上游版本的托管示例。

感谢上游作者及所有贡献者将这些工作以 MIT License 开源。本仓库沿用同一许可证，并保留 `LICENSE` 中的原始版权声明。

本分支在上游基础上的主要变化：加密本地存储与自动锁定、设置与安全页、CSP 等安全加固、单位成本与摊薄成本、AI 分析（同源代理、按需查询、token 用量与 Markdown 表格）、交易与图表交互优化、扩展的中文报表解析，以及单元测试与 headless Chrome 端到端测试。

## 参与改进

欢迎通过本仓库的 [Issue](https://github.com/hyperlyz/ibkrstatement-plus/issues) 反馈解析问题、提出功能需求，或通过 [Pull Request](https://github.com/hyperlyz/ibkrstatement-plus/pulls) 改进代码与文档。如果问题同样影响上游版本，也可以反馈至[上游仓库](https://github.com/G061206/ibkrstatement/issues)。

报告解析问题时，请提供报表语言、出错区块、复现步骤及脱敏的最小 CSV 片段。移除姓名、账户编号和其他私人信息，保留 Header/Data 结构与相关列名。

修改解析或合并规则时，请补充合成数据回归测试，并运行 `npm run check` 与 `npm test`。仓库中的真实报表不应作为公开测试样本。

---

[MIT License](LICENSE) · [GitHub 仓库](https://github.com/hyperlyz/ibkrstatement-plus) · [上游项目](https://github.com/G061206/ibkrstatement) · [上游在线演示](https://www.ibkrstatement.site/)

本项目在上游项目基础上二次开发，由社区独立维护，与 Interactive Brokers LLC 无官方关联，也不代表上游项目作者的立场。名称及商标归各自所有者所有。统计结果用于个人复盘与数据查看，不构成投资或税务建议；请以官方报表核对实际数据。
