import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createAppServer } from '../serve.mjs';

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

async function startUpstream(handler) {
  const server = createServer(handler);
  const port = await listen(server);
  return { server, port };
}

function collectBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

test('health endpoint identifies the local proxy', async () => {
  const app = createAppServer();
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/health`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await response.json(), { ok: true, service: 'ai-proxy', version: 1 });
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  } finally {
    await close(app);
  }
});

test('proxy streams upstream SSE to the browser and forwards credentials', async () => {
  let received = null;
  const upstream = await startUpstream(async (request, response) => {
    received = {
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization,
      accept: request.headers.accept,
      body: JSON.parse(await collectBody(request))
    };
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    response.write('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n');
    setTimeout(() => {
      response.write('data: {"choices":[{"delta":{"content":"，代理"}}]}\n\n');
      response.end('data: [DONE]\n\n');
    }, 20);
  });

  const app = createAppServer();
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: `http://127.0.0.1:${upstream.port}/v1/`,
        apiKey: 'secret-key',
        model: 'test-model',
        messages: [{ role: 'user', content: 'hi' }]
      })
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    const text = await response.text();
    assert.match(text, /"你好"/);
    assert.match(text, /\[DONE\]/);

    assert.deepEqual(received, {
      method: 'POST',
      url: '/v1/chat/completions',
      authorization: 'Bearer secret-key',
      accept: 'text/event-stream',
      body: {
        model: 'test-model',
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
        temperature: 0.3
      }
    });
  } finally {
    await close(app);
    await close(upstream.server);
  }
});

test('proxy forwards non-streaming connection-test requests', async () => {
  let received = null;
  const upstream = await startUpstream(async (request, response) => {
    received = JSON.parse(await collectBody(request));
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { content: 'pong' } }] }));
  });

  const app = createAppServer();
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: `http://127.0.0.1:${upstream.port}/v1`,
        apiKey: 'k',
        model: 'm',
        messages: [{ role: 'user', content: 'ping' }],
        stream: false
      })
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { choices: [{ message: { content: 'pong' } }] });
    assert.equal(received.stream, false);
    assert.equal(received.messages[0].content, 'ping');
  } finally {
    await close(app);
    await close(upstream.server);
  }
});

test('proxy forwards tool definitions and tool-role messages', async () => {
  let received = null;
  const upstream = await startUpstream(async (request, response) => {
    received = JSON.parse(await collectBody(request));
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
  });

  const app = createAppServer();
  const port = await listen(app);
  try {
    const tools = [{
      type: 'function',
      function: { name: 'list_positions', parameters: { type: 'object', properties: {} } }
    }];
    const messages = [
      { role: 'user', content: 'q' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'list_positions', arguments: '{}' } }]
      },
      { role: 'tool', tool_call_id: 'call_1', content: '{"total":1}' }
    ];
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: `http://127.0.0.1:${upstream.port}/v1`,
        apiKey: 'k',
        model: 'm',
        messages,
        tools,
        tool_choice: 'auto',
        stream_options: { include_usage: true, ignored: 'x' }
      })
    });
    assert.equal(response.status, 200);
    assert.deepEqual(received.tools, tools);
    assert.equal(received.tool_choice, 'auto');
    assert.deepEqual(received.stream_options, { include_usage: true });
    assert.deepEqual(received.messages, messages);
  } finally {
    await close(app);
    await close(upstream.server);
  }
});

test('proxy passes upstream error status and JSON through', async () => {
  const upstream = await startUpstream(async (request, response) => {
    await collectBody(request);
    response.writeHead(401, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'The API Key does not exist' } }));
  });

  const app = createAppServer();
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: `http://127.0.0.1:${upstream.port}/v1`,
        apiKey: 'bad',
        model: 'm',
        messages: [{ role: 'user', content: 'hi' }]
      })
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: { message: 'The API Key does not exist' } });
  } finally {
    await close(app);
    await close(upstream.server);
  }
});

test('proxy rejects cross-origin callers and unsafe upstream URLs', async () => {
  const app = createAppServer();
  const port = await listen(app);
  const upstreamUrl = `http://127.0.0.1:${port}`;
  const payload = (overrides = {}) => JSON.stringify({
    baseUrl: 'https://api.example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'hi' }],
    ...overrides
  });
  try {
    const crossOrigin = await fetch(`${upstreamUrl}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: payload()
    });
    assert.equal(crossOrigin.status, 403);
    assert.equal(crossOrigin.headers.get('access-control-allow-origin'), null);

    const plainHttp = await fetch(`${upstreamUrl}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload({ baseUrl: 'http://api.example.test/v1' })
    });
    assert.equal(plainHttp.status, 400);
    assert.match((await plainHttp.json()).error.message, /https/);

    const formPost = await fetch(`${upstreamUrl}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: payload()
    });
    assert.equal(formPost.status, 415);

    const missingKey = await fetch(`${upstreamUrl}/api/ai/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload({ apiKey: '' })
    });
    assert.equal(missingKey.status, 400);
  } finally {
    await close(app);
  }
});

test('static files are still served next to the proxy routes', async () => {
  const app = createAppServer();
  const port = await listen(app);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(await response.text(), /IBKR Analytics Plus/);
  } finally {
    await close(app);
  }
});
