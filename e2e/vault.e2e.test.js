import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { completeReport } from "../tests/fixtures.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const PASSPHRASE = "local-passphrase-1";

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser"
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForUrl(url, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // Chrome or the static server is still starting.
    }
    await delay(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class Cdp {
  static async connect(url) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try {
        const socket = new WebSocket(url);
        await new Promise((resolve, reject) => {
          socket.addEventListener("open", resolve, { once: true });
          socket.addEventListener("error", reject, { once: true });
        });
        return new Cdp(socket);
      } catch (error) {
        if (attempt === 49) throw error;
        await delay(100);
      }
    }
    throw new Error("Unable to connect to Chrome DevTools");
  }

  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.method === "Runtime.exceptionThrown") {
        this.events.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
      }
      if (message.method === "Runtime.consoleAPICalled") {
        this.events.push(message.params.args.map((arg) => arg.value ?? arg.description).join(" "));
      }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${message.error.message} (${pending.method})`));
      else pending.resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket.close();
  }
}

async function evaluate(cdp, expression) {
  const response = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
  }
  return response.result.value;
}

async function waitFor(cdp, expression, label, timeout = 30000) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await evaluate(cdp, expression);
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await delay(100);
  }
  let pageText = "";
  try {
    pageText = String(await evaluate(cdp, "document.body.innerText")).slice(0, 1500);
  } catch {
    // The page may be navigating.
  }
  throw new Error(`Timed out waiting for ${label}. Last result: ${String(last)}\nPage text: ${pageText}\nBrowser events: ${cdp.events.slice(-5).join("\n")}`);
}

async function submitPassphrase(cdp, confirmValue = PASSPHRASE) {
  const expression = `
    (() => {
      document.querySelector("#vaultSetupPassphrase").value = ${JSON.stringify(PASSPHRASE)};
      document.querySelector("#vaultSetupConfirm").value = ${JSON.stringify(confirmValue)};
      document.querySelector("#vaultSetupForm").requestSubmit();
      return true;
    })()
  `;
  await evaluate(cdp, expression);
}

async function unlock(cdp, passphrase) {
  await evaluate(cdp, `
    (() => {
      document.querySelector("#unlockPassphrase").value = ${JSON.stringify(passphrase)};
      document.querySelector("#unlockForm").requestSubmit();
      return true;
    })()
  `);
}

async function waitForZip(downloadDir, timeout = 15000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const files = readdirSync(downloadDir);
    const name = files.find((file) => file.endsWith(".zip") && !files.includes(`${file}.crdownload`));
    if (name) {
      const path = join(downloadDir, name);
      const bytes = readFileSync(path);
      if (bytes.length > 22 && bytes[0] === 0x50 && bytes[1] === 0x4b) return path;
    }
    await delay(100);
  }
  throw new Error("Timed out waiting for the encrypted ZIP download");
}

async function loadSelectedReport(cdp) {
  await waitFor(cdp, "!!document.querySelector('[data-report-id]')", "saved report list");
  await evaluate(cdp, `
    (() => {
      const checkbox = document.querySelector('[data-report-id]');
      if (!checkbox.checked) checkbox.click();
      return true;
    })()
  `);
  await waitFor(cdp, "document.querySelector('#loadSavedButton') && !document.querySelector('#loadSavedButton').disabled", "enabled load button");
  await evaluate(cdp, "document.querySelector('#loadSavedButton').click()");
  await waitFor(cdp, "!!document.querySelector('#globalSearch')", "dashboard after loading saved report", 45000);
  await evaluate(cdp, "(() => { const details = document.querySelector('#statementDropzone details'); if (details) details.open = true; return true; })()");
  await waitFor(cdp, "document.body.innerText.includes('pasted-report.csv')", "source statement name");
}

test("vault persists encrypted statements across lock, reload and ZIP restore", {
  skip: findChrome() ? false : "Chrome is not installed",
  timeout: 180000
}, async () => {
  const chromePath = findChrome();
  const serverPort = await freePort();
  const debugPort = await freePort();
  const profileDir = mkdtempSync(join(tmpdir(), "ibkr-e2e-profile-"));
  const server = spawn(process.execPath, ["serve.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(serverPort) },
    stdio: ["ignore", "ignore", "pipe"]
  });
  const chrome = spawn(chromePath, [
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

  let cdp = null;
  let downloadDir = null;
  try {
    await waitForUrl(`http://127.0.0.1:${serverPort}/`);
    await waitForUrl(`http://127.0.0.1:${debugPort}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const page = targets.find((target) => target.type === "page");
    assert.ok(page?.webSocketDebuggerUrl, "headless Chrome should expose a page target");
    cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");

    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/` });
    await waitFor(cdp, "!!document.querySelector('#fileInput')", "upload page");
    await waitFor(cdp, "!!document.querySelector('#vaultAutoSaveToggle')", "initialized empty vault");

    await evaluate(cdp, "document.querySelector('[data-language=\"en\"]')?.click()");
    await waitFor(cdp, "document.documentElement.lang === 'en'", "English UI");

    const reportLiteral = JSON.stringify(completeReport);
    await evaluate(cdp, `
      (() => {
        document.querySelector("#pasteInput").value = ${reportLiteral};
        document.querySelector("#parseTextButton").click();
        return true;
      })()
    `);
    await waitFor(cdp, "!!document.querySelector('#vaultSetupForm')", "passphrase setup dialog", 45000);
    assert.match(await evaluate(cdp, "document.querySelector('#vaultSetupTitle').textContent"), /Set a local encryption passphrase/);

    await submitPassphrase(cdp, "local-passphrase-2");
    await waitFor(cdp, "document.querySelector('.share-panel .error-banner')?.textContent.includes('do not match')", "passphrase mismatch error");

    await submitPassphrase(cdp);
    await waitFor(
      cdp,
      "!document.querySelector('#vaultSetupForm') && !!document.querySelector('#lockVaultButton')",
      "encrypted save to finish",
      60000
    );

    const storedCount = await evaluate(cdp, `
      new Promise((resolve, reject) => {
        const request = indexedDB.open("ibkr-vault");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const count = database.transaction("reports", "readonly").objectStore("reports").count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => reject(count.error);
        };
      })
    `);
    assert.equal(storedCount, 1);

    await evaluate(cdp, "document.querySelector('#lockVaultButton').click()");
    await waitFor(cdp, "!!document.querySelector('#unlockForm')", "lock screen");

    await unlock(cdp, "wrong-passphrase");
    await waitFor(cdp, "document.querySelector('.lock-card .error-banner')?.textContent.includes('Incorrect passphrase')", "wrong passphrase error");
    await waitFor(cdp, "!!document.querySelector('#unlockForm')", "lock screen after failed unlock");

    await unlock(cdp, PASSPHRASE);
    await waitFor(cdp, "!!document.querySelector('[data-report-id]')", "saved statements after unlock", 60000);
    assert.match(await evaluate(cdp, "document.body.innerText"), /1 statements/);

    await loadSelectedReport(cdp);

    await cdp.send("Page.reload");
    await waitFor(cdp, "!!document.querySelector('#unlockForm')", "lock screen after reload");
    await unlock(cdp, PASSPHRASE);
    await waitFor(cdp, "!!document.querySelector('[data-report-id]')", "persisted statements after reload", 60000);
    await loadSelectedReport(cdp);

    await evaluate(cdp, "document.querySelector('#resetButton').click()");
    await waitFor(
      cdp,
      "!!document.querySelector('#vaultAutoSaveToggle') && !!document.querySelector('[data-report-id]')",
      "upload page with saved statements"
    );

    downloadDir = mkdtempSync(join(tmpdir(), "ibkr-e2e-download-"));
    try {
      await cdp.send("Browser.setDownloadBehavior", {
        behavior: "allow",
        downloadPath: downloadDir,
        eventsEnabled: true
      });
    } catch {
      await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloadDir });
    }
    await evaluate(cdp, "document.querySelector('#exportVaultButton').click()");
    const zipPath = await waitForZip(downloadDir);

    await evaluate(cdp, `
      (() => {
        const checkbox = document.querySelector('[data-report-id]');
        if (checkbox && !checkbox.checked) checkbox.click();
        return true;
      })()
    `);
    await waitFor(cdp, "document.querySelector('#deleteSavedButton') && !document.querySelector('#deleteSavedButton').disabled", "enabled delete button");
    await evaluate(cdp, "document.querySelector('#deleteSavedButton').click()");
    await waitFor(cdp, "!!document.querySelector('#confirmDeleteSaved')", "delete confirmation");
    await evaluate(cdp, "document.querySelector('#confirmDeleteSaved').click()");
    await waitFor(cdp, "!document.querySelector('[data-report-id]')", "deleted saved statement");

    await cdp.send("DOM.enable");
    const documentNode = await cdp.send("DOM.getDocument");
    const importInput = await cdp.send("DOM.querySelector", {
      nodeId: documentNode.root.nodeId,
      selector: "#vaultImportInput"
    });
    assert.ok(importInput.nodeId, "backup file input should exist");
    await cdp.send("DOM.setFileInputFiles", { nodeId: importInput.nodeId, files: [zipPath] });
    await evaluate(cdp, "document.querySelector('#vaultImportInput')?.dispatchEvent(new Event('change', { bubbles: true }))");
    await waitFor(cdp, "!!document.querySelector('#vaultBackupForm')", "backup passphrase dialog", 30000);
    await evaluate(cdp, `
      (() => {
        document.querySelector("#vaultBackupPassphrase").value = ${JSON.stringify(PASSPHRASE)};
        document.querySelector("#vaultMergeImport").click();
        return true;
      })()
    `);
    await waitFor(
      cdp,
      "!document.querySelector('#vaultBackupForm') && !!document.querySelector('[data-report-id]')",
      "restored backup statement",
      45000
    );
    await loadSelectedReport(cdp);
  } finally {
    cdp?.close();
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(chrome.pid), "/T", "/F"], { stdio: "ignore" });
      spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      chrome.kill("SIGKILL");
      server.kill("SIGKILL");
    }
    await delay(300);
    for (const directory of [profileDir, downloadDir].filter(Boolean)) {
      try {
        rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // A lingering headless process may hold the profile; the OS temp dir cleans it up.
      }
    }
  }
});
