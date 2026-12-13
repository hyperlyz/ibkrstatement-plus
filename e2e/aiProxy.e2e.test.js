import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { completeReport } from "../tests/fixtures.js";
import { Cdp, delay, evaluate, findChrome, freePort, killTree, waitFor, waitForUrl } from "./helpers.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png"
};

function startStaticServer(directory) {
  const requests = [];
  const server = createServer((request, response) => {
    const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
    requests.push(pathname);
    const filePath = join(directory, pathname === "/" ? "/index.html" : pathname);
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "Content-Type": MIME_TYPES[extname(filePath)] || "application/octet-stream" });
    createReadStream(filePath).pipe(response);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, requests }));
  });
}

function startUpstream() {
  const requests = [];
  const server = createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      requests.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        body
      });
      if (body.stream === false) {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ choices: [{ message: { content: "pong" } }] }));
        return;
      }
      const hasToolResult = (body.messages || []).some((message) => message.role === "tool");
      if (Array.isArray(body.tools) && body.tools.length && !hasToolResult) {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.write(`data: ${JSON.stringify({
          choices: [{
            delta: {
              tool_calls: [{
                index: 0,
                id: "call_1",
                type: "function",
                function: { name: "list_positions", arguments: '{"limit":' }
              }]
            }
          }]
        })}\n\n`);
        response.write(`data: ${JSON.stringify({
          choices: [{
            delta: { tool_calls: [{ index: 0, function: { arguments: "5}" } }] }
          }]
        })}\n\n`);
        response.write(`data: ${JSON.stringify({
          choices: [],
          usage: {
            prompt_tokens: 100,
            completion_tokens: 5,
            total_tokens: 105,
            prompt_cache_hit_tokens: 40,
            prompt_cache_miss_tokens: 60
          }
        })}\n\n`);
        response.end("data: [DONE]\n\n");
        return;
      }
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write('data: {"choices":[{"delta":{"content":"AI-PROXY-"}}]}\n\n');
      setTimeout(() => {
        response.write('data: {"choices":[{"delta":{"content":"OK"}}]}\n\n');
        response.write(`data: ${JSON.stringify({
          choices: [],
          usage: {
            prompt_tokens: 120,
            completion_tokens: 15,
            total_tokens: 135,
            prompt_cache_hit_tokens: 80,
            prompt_cache_miss_tokens: 40
          }
        })}\n\n`);
        response.end("data: [DONE]\n\n");
      }, 800);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, requests }));
  });
}

function startChrome(chromePath, debugPort, profileDir) {
  return spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--no-first-run",
    "--no-default-browser-check",
    "--metrics-recording-only",
    "--mute-audio",
    "--remote-allow-origins=*",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    "--window-size=1440,1000",
    "about:blank"
  ], { stdio: ["ignore", "ignore", "pipe"] });
}

async function openPage(chromePath, url, profileDir, debugPort) {
  await waitForUrl(url);
  await waitForUrl(`http://127.0.0.1:${debugPort}/json/version`);
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const page = targets.find((target) => target.type === "page");
  assert.ok(page?.webSocketDebuggerUrl, "headless Chrome should expose a page target");
  const cdp = await Cdp.connect(page.webSocketDebuggerUrl);
  await cdp.send("Runtime.enable");
  await cdp.send("Page.enable");
  await cdp.send("Page.navigate", { url });
  await waitFor(cdp, "!!document.querySelector('#pasteInput')", "upload page", 45000);
  return cdp;
}

async function loadReport(cdp) {
  await evaluate(cdp, `
    (() => {
      document.querySelector("#pasteInput").value = ${JSON.stringify(completeReport)};
      document.querySelector("#parseTextButton").click();
      return true;
    })()
  `);
  await waitFor(cdp, "!!document.querySelector('#vaultSetupForm')", "vault setup dialog", 45000);
  await evaluate(cdp, "document.querySelector('[data-vault-setup-cancel]').click()");
  await waitFor(cdp, "!document.querySelector('#vaultSetupForm') && !!document.querySelector('[data-tab=\"ai\"]')", "dashboard tabs");
}

async function configureAi(cdp, { baseUrl, model, apiKey }) {
  await evaluate(cdp, "document.querySelector('[data-tab=\"ai\"]').click()");
  await waitFor(cdp, "!!document.querySelector('#aiBaseUrl')", "AI settings page");
  await evaluate(cdp, `
    (() => {
      document.querySelector("#aiBaseUrl").value = ${JSON.stringify(baseUrl)};
      document.querySelector("#aiModel").value = ${JSON.stringify(model)};
      document.querySelector("#aiKey").value = ${JSON.stringify(apiKey)};
      document.querySelector("#aiConfigForm").requestSubmit();
      return true;
    })()
  `);
  await waitFor(cdp, "!!document.querySelector('#aiForm')", "AI composer");
}

async function sendQuestion(cdp, text) {
  await evaluate(cdp, `
    (() => {
      document.querySelector("#aiInput").value = ${JSON.stringify(text)};
      document.querySelector("#aiForm").requestSubmit();
      return true;
    })()
  `);
}

async function cleanup({ cdp, chrome, server, profileDir, extraServers = [] }) {
  cdp?.close();
  if (chrome) killTree(chrome.pid);
  if (server) killTree(server.pid);
  for (const item of extraServers) {
    if (item) await new Promise((resolve) => item.close(resolve));
  }
  await delay(300);
  if (profileDir) {
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // A lingering headless process may hold the profile; the OS temp dir cleans it up.
    }
  }
}

test("AI chat streams through the same-origin proxy without upstream CORS", {
  skip: findChrome() ? false : "Chrome is not installed",
  timeout: 180000
}, async () => {
  const chromePath = findChrome();
  const serverPort = await freePort();
  const debugPort = await freePort();
  const profileDir = mkdtempSync(join(tmpdir(), "ibkr-e2e-ai-proxy-"));
  const upstream = await startUpstream();
  const server = spawn(process.execPath, ["serve.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(serverPort) },
    stdio: ["ignore", "ignore", "pipe"]
  });
  const chrome = startChrome(chromePath, debugPort, profileDir);
  let cdp = null;
  try {
    cdp = await openPage(chromePath, `http://127.0.0.1:${serverPort}/`, profileDir, debugPort);

    const health = await (await fetch(`http://127.0.0.1:${serverPort}/api/ai/health`)).json();
    assert.deepEqual(health, { ok: true, service: "ai-proxy", version: 1 });

    await loadReport(cdp);
    await configureAi(cdp, {
      baseUrl: `http://127.0.0.1:${upstream.port}/v1`,
      model: "test-model",
      apiKey: "test-key"
    });

    await evaluate(cdp, "document.querySelector('#aiTestButton').click()");
    await waitFor(
      cdp,
      "document.querySelector('#aiTestResult')?.textContent.includes('连接成功')",
      "connection test success"
    );
    assert.match(await evaluate(cdp, "document.querySelector('#aiTestResult').textContent"), /ms/);
    assert.equal(upstream.requests.length, 1);
    assert.equal(upstream.requests[0].body.stream, false);
    assert.equal(upstream.requests[0].authorization, "Bearer test-key");

    await sendQuestion(cdp, "总结本月盈亏");

    await waitFor(
      cdp,
      "document.querySelector('.ai-message.is-assistant .ai-bubble')?.textContent.includes('AI-PROXY-')",
      "first streamed chunk"
    );
    await waitFor(
      cdp,
      "document.querySelector('.ai-message.is-assistant .ai-bubble')?.textContent.includes('AI-PROXY-OK')",
      "full streamed answer"
    );
    assert.equal(await evaluate(cdp, "!!document.querySelector('.ai-chat-card .error-banner')"), false);

    assert.equal(upstream.requests.length, 3);
    const firstChat = upstream.requests[1];
    assert.equal(firstChat.method, "POST");
    assert.equal(firstChat.url, "/v1/chat/completions");
    assert.equal(firstChat.authorization, "Bearer test-key");
    assert.equal(firstChat.body.model, "test-model");
    assert.equal(firstChat.body.stream, true);
    assert.equal(firstChat.body.tool_choice, "auto");
    assert.deepEqual(firstChat.body.stream_options, { include_usage: true });
    assert.equal(firstChat.body.tools.length, 16);
    assert.equal(firstChat.body.messages[0].role, "system");
    assert.match(firstChat.body.messages[0].content, /报表摘要/);
    assert.equal(firstChat.body.messages.at(-1).content, "总结本月盈亏");

    const toolRound = upstream.requests[2];
    const toolMessage = toolRound.body.messages.find((message) => message.role === "tool");
    assert.ok(toolMessage, "the tool result should be replayed to the model");
    assert.equal(toolMessage.tool_call_id, "call_1");
    assert.match(toolMessage.content, /ABC/);
    assert.equal(
      await evaluate(cdp, "document.querySelector('.ai-message.is-assistant .ai-tool-trace')?.textContent"),
      "list_positions(1)"
    );

    assert.equal(
      await evaluate(cdp, "document.querySelector('.ai-token-usage')?.textContent"),
      "240 tokens"
    );
    const usageLabel = await evaluate(
      cdp,
      "document.querySelector('.ai-usage')?.getAttribute('aria-label')"
    );
    assert.match(usageLabel, /本回合消耗 240 tokens/);
    assert.match(usageLabel, /输出 20/);
    assert.match(usageLabel, /缓存未命中输入 100/);
    assert.match(usageLabel, /缓存命中输入 120/);

    const usageBox = await evaluate(cdp, `(() => {
      const rect = document.querySelector('.ai-usage').getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: usageBox.x, y: usageBox.y });
    await delay(250);
    assert.equal(
      await evaluate(cdp, "getComputedStyle(document.querySelector('.ai-usage-tip')).visibility"),
      "visible"
    );
    const usageTip = await evaluate(cdp, "document.querySelector('.ai-usage-tip').textContent");
    assert.match(usageTip, /输出 20/);
    assert.match(usageTip, /缓存未命中输入 100/);
    assert.match(usageTip, /缓存命中输入 120/);

    await delay(300);
    const probes = await evaluate(cdp, `
      performance.getEntriesByType("resource")
        .filter((entry) => entry.name.includes("/api/ai/"))
        .map((entry) => new URL(entry.name).pathname)
    `);
    assert.deepEqual([...new Set(probes)].sort(), ["/api/ai/chat/completions", "/api/ai/health"]);
  } finally {
    await cleanup({ cdp, chrome, server, profileDir, extraServers: [upstream.server] });
  }
});

test("static hosting falls back to direct requests without breaking the page", {
  skip: findChrome() ? false : "Chrome is not installed",
  timeout: 180000
}, async () => {
  const chromePath = findChrome();
  const debugPort = await freePort();
  const profileDir = mkdtempSync(join(tmpdir(), "ibkr-e2e-ai-static-"));
  const staticServer = await startStaticServer(root);
  const unreachablePort = await freePort();
  const chrome = startChrome(chromePath, debugPort, profileDir);
  let cdp = null;
  try {
    cdp = await openPage(chromePath, `http://127.0.0.1:${staticServer.port}/`, profileDir, debugPort);

    const health = await fetch(`http://127.0.0.1:${staticServer.port}/api/ai/health`);
    assert.equal(health.status, 404);

    await loadReport(cdp);
    await configureAi(cdp, {
      baseUrl: `http://127.0.0.1:${unreachablePort}/v1`,
      model: "test-model",
      apiKey: "test-key"
    });

    await evaluate(cdp, "document.querySelector('#aiTestButton').click()");
    await waitFor(
      cdp,
      "document.querySelector('#aiTestResult')?.textContent.includes('连接失败') && document.querySelector('#aiTestResult')?.textContent.includes('无法连接模型服务')",
      "connection test failure feedback"
    );

    await sendQuestion(cdp, "总结本月盈亏");

    await waitFor(
      cdp,
      "document.querySelector('.ai-chat-card .error-banner')?.textContent.includes('无法连接模型服务')",
      "actionable network error instead of a raw fetch failure"
    );
    assert.ok(staticServer.requests.includes("/api/ai/health"), "the health probe should be attempted");
  } finally {
    await cleanup({ cdp, chrome, server: null, profileDir, extraServers: [staticServer.server] });
  }
});
