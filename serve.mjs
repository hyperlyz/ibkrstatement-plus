import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Readable } from "node:stream";

const root = dirname(fileURLToPath(import.meta.url));
const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
const port = Number(process.env.PORT || 4187);
const host = "127.0.0.1";

const AI_BODY_LIMIT = 1024 * 1024;
const AI_TIMEOUT_MS = 120_000;
const LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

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

export function createAppServer() {
  return createServer((request, response) => {
    const url = new URL(request.url || "/", `http://${host}:${port}`);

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
