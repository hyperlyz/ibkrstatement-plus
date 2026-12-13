import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIbkrReport } from '../src/parser.js';
import { DEFAULT_SOURCES } from '../src/aiTools.js';
import { completeReport, account } from './fixtures.js';
import {
  buildAnalysisSummary,
  buildChatMessages,
  buildSystemPrompt,
  buildUpstreamEndpoint,
  detectAiProxy,
  estimateTokens,
  normalizeUsage,
  parseSseEvent,
  parseSseLine,
  renderAssistantMarkdown,
  resetAiToolsCapability,
  resetAiTransport,
  resetAiUsageCapability,
  resolveAiTransport,
  runAnalysisTurn,
  streamChatCompletion,
  streamProxyChatCompletion,
  stripToolCallMarkup,
  testChatConnection,
  trimHistory,
  SSE_DONE
} from '../src/ai.js';

test('summary exposes analysis fields without account identity', () => {
  const data = parseIbkrReport(completeReport);
  const summary = buildAnalysisSummary(data);

  assert.equal(summary.currency, 'USD');
  assert.equal(summary.nav.ending, 2000);
  assert.equal(summary.nav.cash, 900);
  assert.equal(summary.positions.length, 1);
  assert.equal(summary.positions[0].symbol, 'ABC');
  assert.equal(summary.positions[0].weightPct, 55);
  assert.equal(summary.profitLoss.total.total, 118);
  assert.equal(summary.trades.orderCount, 3);
  assert.equal(summary.statements, 1);

  const serialized = JSON.stringify(summary);
  assert.doesNotMatch(serialized, /Account Information/);
  assert.doesNotMatch(serialized, /"account/i);
});

test('summary caps positions and truncates long histories', () => {
  const data = parseIbkrReport(completeReport);
  data.positions = Array.from({ length: 30 }, (_, index) => ({
    ...data.positions[0],
    symbol: `S${index}`,
    baseValue: 1000 - index,
    value: 1000 - index
  }));
  const summary = buildAnalysisSummary(data, { maxPositions: 5 });
  assert.equal(summary.positions.length, 5);
  assert.equal(summary.positionsTruncated, true);
});

test('summary stays compact without losing analysis anchors', () => {
  const data = parseIbkrReport(completeReport);
  data.positions = Array.from({ length: 20 }, (_, index) => ({
    ...data.positions[0],
    symbol: `S${index}`,
    baseValue: 1000 - index,
    value: 1000 - index
  }));
  data.dailyTradeStats = Array.from({ length: 40 }, (_, index) => ({
    date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    tradeCount: index,
    realizedPL: index,
    grossTradeValue: 100
  }));
  data.tradeSummary.topRealizedTrades = Array.from({ length: 20 }, (_, index) => ({
    date: '2026-01-02', symbol: `S${index}`, category: 'Stocks', baseRealizedPL: index
  }));
  data.dividendIncome.bySymbolBase = Object.fromEntries(
    Array.from({ length: 20 }, (_, index) => [`D${index}`, index + 1])
  );

  const summary = buildAnalysisSummary(data);
  assert.equal(summary.positions.length, 12);
  assert.equal(summary.positionsTruncated, true);
  assert.equal(summary.daily.length, 14);
  assert.equal(summary.trades.topRealized.length, 5);
  assert.equal(summary.dividends.topSymbols.length, 5);
  assert.equal(summary.tickerPL, undefined);

  const position = summary.positions[0];
  assert.ok('costBasisBase' in position);
  assert.ok('unrealizedPLBase' in position);
  assert.equal('unitCost' in position, false);
  assert.equal('dilutedUnitCost' in position, false);
  assert.equal('dividends' in position, false);

  const serialized = JSON.stringify(summary);
  assert.doesNotMatch(serialized, /""/);
  assert.doesNotMatch(serialized, /:null/);

  assert.equal(summary.nav.ending, 2000);
  assert.equal(summary.profitLoss.total.total, 118);
  assert.equal(summary.trades.orderCount, 3);
  assert.deepEqual(summary.warnings, []);
});

test('empty or partial reports produce null-safe summary values', () => {
  const data = parseIbkrReport(account);
  const summary = buildAnalysisSummary(data);
  assert.equal(summary.nav.ending, 0);
  assert.equal(summary.positions.length, 0);
  assert.equal(summary.trades.orderCount, 0);
  assert.deepEqual(summary.monthly, []);
});

test('history is trimmed to whole turns within the budget', () => {
  const history = [
    { role: 'assistant', content: 'orphan' },
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: 'a1' },
    { role: 'user', content: 'q2' },
    { role: 'assistant', content: 'a2' },
    { role: 'user', content: 'q3' },
    { role: 'assistant', content: '   ' }
  ];
  const trimmed = trimHistory(history, 4);
  assert.deepEqual(trimmed.map((message) => message.content), ['q2', 'a2', 'q3']);
});

test('history is trimmed by token budget while keeping whole turns', () => {
  const long = 'x'.repeat(4000);
  const history = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: long },
    { role: 'user', content: 'q2' },
    { role: 'assistant', content: long },
    { role: 'user', content: 'q3' },
    { role: 'assistant', content: long }
  ];
  const trimmed = trimHistory(history, 12, 1500);
  assert.deepEqual(trimmed.map((message) => message.role), ['user', 'assistant']);
  assert.equal(trimmed[0].content, 'q3');
  assert.equal(trimmed[1].content, long);
});

test('chat messages include system summary, trimmed history and the new question', () => {
  const data = parseIbkrReport(completeReport);
  const summary = buildAnalysisSummary(data);
  const messages = buildChatMessages({
    summary,
    history: [{ role: 'user', content: '先看净值' }, { role: 'assistant', content: '净值是 2000 USD。' }],
    userMessage: '风险集中在哪里？',
    language: 'zh'
  });
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /报表摘要/);
  assert.match(messages[0].content, /"ending":2000/);
  assert.deepEqual(messages.slice(1).map((message) => message.role), ['user', 'assistant', 'user']);
  assert.equal(messages.at(-1).content, '风险集中在哪里？');
});

test('English system prompt keeps the report summary intact', () => {
  const prompt = buildSystemPrompt('en', { nav: { ending: 1 } });
  assert.match(prompt, /local-first/);
  assert.match(prompt, /"nav":\{"ending":1\}/);
});

test('token estimation counts CJK characters individually', () => {
  assert.equal(estimateTokens(''), 0);
  assert.ok(estimateTokens('这是中文文本') > estimateTokens('text'));
  assert.ok(estimateTokens('hello world') >= 2);
});

test('usage normalizes DeepSeek, OpenAI and total-only reports', () => {
  assert.deepEqual(normalizeUsage({
    prompt_tokens: 100,
    completion_tokens: 20,
    total_tokens: 120,
    prompt_cache_hit_tokens: 70,
    prompt_cache_miss_tokens: 30
  }), {
    inputTokens: 100,
    outputTokens: 20,
    cacheHitInputTokens: 70,
    cacheMissInputTokens: 30,
    totalTokens: 120
  });
  assert.deepEqual(normalizeUsage({
    prompt_tokens: 100,
    completion_tokens: 20,
    prompt_tokens_details: { cached_tokens: 40 }
  }), {
    inputTokens: 100,
    outputTokens: 20,
    cacheHitInputTokens: 40,
    cacheMissInputTokens: 60,
    totalTokens: 120
  });
  assert.deepEqual(normalizeUsage({ total_tokens: 50 }), {
    inputTokens: null,
    outputTokens: null,
    cacheHitInputTokens: null,
    cacheMissInputTokens: null,
    totalTokens: 50
  });
  assert.equal(normalizeUsage({}), null);
  assert.equal(normalizeUsage(null), null);
});

test('SSE lines parse deltas and the done sentinel', () => {
  assert.equal(parseSseLine(''), null);
  assert.equal(parseSseLine(': keep-alive'), null);
  assert.equal(parseSseLine('event: ping'), null);
  assert.equal(parseSseLine('data: {"choices":[{"delta":{"content":"你好"}}]}'), '你好');
  assert.equal(parseSseLine('data: {"choices":[{"message":{"content":"fallback"}}]}'), 'fallback');
  assert.equal(parseSseLine('data: not-json'), null);
  assert.equal(parseSseLine('data: [DONE]'), SSE_DONE);
});

test('streaming merges chunked SSE data and reports deltas', async () => {
  const encoder = new TextEncoder();
  const chunks = [
    'data: {"choices":[{"delta":{"content":"净"}}]}\n\ndata: {"choi',
    'ces":[{"delta":{"content":"值"}}]}\n\ndata: {"choices":[{"delta":{"content":" 2000"}}]}\n',
    'data: [DONE]\n\n'
  ];
  let index = 0;
  const response = {
    ok: true,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () => index < chunks.length
          ? { done: false, value: encoder.encode(chunks[index++]) }
          : { done: true, value: undefined }
      })
    }
  };
  const deltas = [];
  const full = await streamChatCompletion({
    baseUrl: 'https://example.test/v1/',
    apiKey: 'test-key',
    model: 'test-model',
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl: async (url, init) => {
      assert.equal(url, 'https://example.test/v1/chat/completions');
      assert.equal(init.headers.Authorization, 'Bearer test-key');
      return response;
    },
    onDelta: (delta) => deltas.push(delta)
  });
  assert.equal(full, '净值 2000');
  assert.deepEqual(deltas, ['净', '值', ' 2000']);
});

test('non-streaming JSON responses are supported', async () => {
  const response = {
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => ({ choices: [{ message: { content: 'plain answer' } }] })
  };
  const deltas = [];
  const full = await streamChatCompletion({
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [],
    fetchImpl: async () => response,
    onDelta: (delta) => deltas.push(delta)
  });
  assert.equal(full, 'plain answer');
  assert.deepEqual(deltas, ['plain answer']);
});

test('HTTP errors surface the provider message', async () => {
  const response = {
    ok: false,
    status: 401,
    json: async () => ({ error: { message: 'Invalid API key' } })
  };
  await assert.rejects(
    streamChatCompletion({
      baseUrl: 'https://example.test/v1',
      apiKey: 'bad',
      model: 'm',
      messages: [],
      fetchImpl: async () => response
    }),
    /HTTP 401: Invalid API key/
  );
});

test('upstream endpoints are normalized without duplicate slashes', () => {
  assert.equal(buildUpstreamEndpoint('https://api.example.test/v1/'), 'https://api.example.test/v1/chat/completions');
  assert.equal(buildUpstreamEndpoint('https://api.example.test/v1'), 'https://api.example.test/v1/chat/completions');
});

test('proxy detection only accepts the health payload', async () => {
  const base = 'http://127.0.0.1:4187/';
  const seen = [];
  const ok = await detectAiProxy({
    base,
    fetchImpl: async (url) => {
      seen.push(url);
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy', version: 1 }) };
    }
  });
  assert.equal(ok, true);
  assert.deepEqual(seen, ['http://127.0.0.1:4187/api/ai/health']);

  assert.equal(await detectAiProxy({
    base,
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, service: 'other' }) })
  }), false);
  assert.equal(await detectAiProxy({
    base,
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) })
  }), false);
  assert.equal(await detectAiProxy({
    base,
    fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } })
  }), false);
  assert.equal(await detectAiProxy({
    base,
    fetchImpl: async () => { throw new TypeError('Failed to fetch'); }
  }), false);
});

test('proxy transport falls back to direct and caches the decision', async () => {
  resetAiTransport();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return { ok: false, status: 404, json: async () => ({}) };
  };
  assert.equal(await resolveAiTransport({ base: 'https://user.github.io/repo/', fetchImpl }), 'direct');
  assert.equal(await resolveAiTransport({ base: 'https://user.github.io/repo/', fetchImpl }), 'direct');
  assert.equal(calls, 1);

  resetAiTransport();
  const proxy = await resolveAiTransport({
    base: 'http://127.0.0.1:4187/index.html',
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) })
  });
  assert.equal(proxy, 'proxy');
  resetAiTransport();
});

test('proxy chat posts upstream config to the same-origin endpoint', async () => {
  const encoder = new TextEncoder();
  const chunks = [
    'data: {"choices":[{"delta":{"content":"ok"}}]}\n\n',
    'data: [DONE]\n\n'
  ];
  let index = 0;
  const response = {
    ok: true,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () => index < chunks.length
          ? { done: false, value: encoder.encode(chunks[index++]) }
          : { done: true, value: undefined }
      })
    }
  };
  const deltas = [];
  const full = await streamProxyChatCompletion({
    proxyBase: 'http://127.0.0.1:4187/index.html',
    baseUrl: 'https://tokenhub.example.test/v1',
    apiKey: 'secret',
    model: 'test-model',
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl: async (url, init) => {
      assert.equal(url, 'http://127.0.0.1:4187/api/ai/chat/completions');
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.Authorization, undefined);
      assert.deepEqual(JSON.parse(init.body), {
        baseUrl: 'https://tokenhub.example.test/v1',
        apiKey: 'secret',
        model: 'test-model',
        messages: [{ role: 'user', content: 'hi' }]
      });
      return response;
    },
    onDelta: (delta) => deltas.push(delta)
  });
  assert.equal(full, 'ok');
  assert.deepEqual(deltas, ['ok']);
});

test('proxy chat surfaces upstream HTTP errors', async () => {
  await assert.rejects(
    streamProxyChatCompletion({
      proxyBase: 'http://127.0.0.1:4187/',
      baseUrl: 'https://tokenhub.example.test/v1',
      apiKey: 'bad',
      model: 'm',
      messages: [],
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'The API Key does not exist' } })
      })
    }),
    /HTTP 401: The API Key does not exist/
  );
});

test('connection test uses the proxy transport when it is available', async () => {
  resetAiTransport();
  let chatInit = null;
  const content = await testChatConnection({
    proxyBase: 'http://127.0.0.1:4187/index.html',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    fetchImpl: async (url, init) => {
      if (url.endsWith('/api/ai/health')) {
        return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
      }
      assert.equal(url, 'http://127.0.0.1:4187/api/ai/chat/completions');
      chatInit = init;
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ choices: [{ message: { content: 'pong' } }] })
      };
    }
  });
  assert.equal(content, 'pong');
  assert.equal(chatInit.headers.Authorization, undefined);
  const payload = JSON.parse(chatInit.body);
  assert.equal(payload.stream, false);
  assert.equal(payload.apiKey, 'k');
  resetAiTransport();
});

test('connection test falls back to direct requests on static hosting', async () => {
  resetAiTransport();
  let chatInit = null;
  const content = await testChatConnection({
    proxyBase: 'https://user.github.io/repo/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    fetchImpl: async (url, init) => {
      if (url.includes('/api/ai/health')) {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      assert.equal(url, 'https://example.test/v1/chat/completions');
      chatInit = init;
      return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ choices: [{ message: { content: 'pong' } }] })
      };
    }
  });
  assert.equal(content, 'pong');
  assert.equal(chatInit.headers.Authorization, 'Bearer k');
  assert.equal(JSON.parse(chatInit.body).stream, false);
  resetAiTransport();
});

test('connection test surfaces authentication failures', async () => {
  resetAiTransport();
  await assert.rejects(
    testChatConnection({
      proxyBase: 'https://user.github.io/repo/',
      baseUrl: 'https://example.test/v1',
      apiKey: 'bad',
      model: 'm',
      fetchImpl: async (url) => {
        if (url.includes('/api/ai/health')) {
          return { ok: false, status: 404, json: async () => ({}) };
        }
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: { message: 'The API Key does not exist' } })
        };
      }
    }),
    /HTTP 401: The API Key does not exist/
  );
  resetAiTransport();
});

function sseResponse(payloads) {
  const encoder = new TextEncoder();
  const chunks = payloads.map((payload) => `data: ${JSON.stringify(payload)}\n\n`);
  chunks.push('data: [DONE]\n\n');
  let index = 0;
  return {
    ok: true,
    headers: { get: () => 'text/event-stream' },
    body: {
      getReader: () => ({
        read: async () => index < chunks.length
          ? { done: false, value: encoder.encode(chunks[index++]) }
          : { done: true, value: undefined }
      })
    }
  };
}

test('SSE events expose streamed tool call fragments', () => {
  const event = parseSseEvent('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"list_trades","arguments":"{\\"symbol\\":"}}]}}]}');
  assert.equal(event.content, null);
  assert.equal(event.toolCalls[0].id, 'c1');
  assert.equal(event.toolCalls[0].function.name, 'list_trades');

  const usageEvent = parseSseEvent('data: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12}}');
  assert.equal(usageEvent.content, null);
  assert.equal(usageEvent.usage.total_tokens, 12);

  assert.equal(parseSseEvent(': keep-alive'), null);
  assert.equal(parseSseEvent('data: [DONE]'), SSE_DONE);
});

test('analysis turns execute local tools and feed results back', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  resetAiUsageCapability();
  const data = parseIbkrReport(completeReport);
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([
        {
          choices: [{
            delta: {
              tool_calls: [{
                index: 0,
                id: 'call_1',
                type: 'function',
                function: { name: 'list_positions', arguments: '{"limit":' }
              }]
            }
          }]
        },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '5}' } }] } }] },
        {
          choices: [],
          usage: {
            prompt_tokens: 100,
            completion_tokens: 5,
            total_tokens: 105,
            prompt_cache_hit_tokens: 40,
            prompt_cache_miss_tokens: 60
          }
        }
      ]);
    }
    return sseResponse([
      { choices: [{ delta: { content: '持仓只有 ABC。' } }] },
      {
        choices: [],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 15,
          total_tokens: 135,
          prompt_cache_hit_tokens: 80,
          prompt_cache_miss_tokens: 40
        }
      }
    ]);
  };
  const deltas = [];
  const tools = [];
  const result = await runAnalysisTurn({
    data,
    proxyBase: 'http://127.0.0.1:4187/index.html',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'q' }],
    onDelta: (delta) => deltas.push(delta),
    onToolCall: (summary) => tools.push(summary),
    fetchImpl
  });

  assert.equal(result.content, '持仓只有 ABC。');
  assert.deepEqual(result.trace, ['list_positions(1)']);
  assert.deepEqual(tools, ['list_positions(1)']);
  assert.deepEqual(deltas, ['持仓只有 ABC。']);
  assert.equal(bodies.length, 2);
  assert.ok(Array.isArray(bodies[0].tools));
  assert.equal(bodies[0].tools.length, 16);
  assert.equal(bodies[0].tool_choice, 'auto');
  const toolMessage = bodies[1].messages.find((message) => message.role === 'tool');
  assert.equal(toolMessage.tool_call_id, 'call_1');
  assert.match(toolMessage.content, /ABC/);
  const assistantCall = bodies[1].messages.find((message) => message.role === 'assistant');
  assert.equal(assistantCall.tool_calls[0].function.name, 'list_positions');
  assert.equal(assistantCall.tool_calls[0].function.arguments, '{"limit":5}');
  assert.deepEqual(bodies[0].stream_options, { include_usage: true });
  assert.deepEqual(result.usage, {
    inputTokens: 220,
    outputTokens: 20,
    cacheHitInputTokens: 120,
    cacheMissInputTokens: 100,
    totalTokens: 240,
    requests: 2
  });

  resetAiToolsCapability();
  resetAiTransport();
  resetAiUsageCapability();
});

test('quote tool calls the same-origin proxy and feeds the delayed quote back', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  resetAiUsageCapability();
  const bodies = [];
  const quoteUrls = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    if (url.includes('/api/quote')) {
      quoteUrls.push(url);
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          ok: true,
          symbol: 'AAPL',
          price: 338.65,
          currency: 'USD',
          asOf: '2026-12-11 16:00:02',
          asOfIso: '2026-12-11T21:00:02.000Z',
          ageSeconds: 120,
          delayed: true,
          delayNote: 'Quote data may be delayed.'
        })
      };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([
        {
          choices: [{
            delta: {
              tool_calls: [{
                index: 0,
                id: 'call_q',
                type: 'function',
                function: { name: 'get_quote', arguments: '{"symbol":"AAPL"}' }
              }]
            }
          }]
        }
      ]);
    }
    return sseResponse([{ choices: [{ delta: { content: '报价 338.65 USD，时间 2026-12-11 16:00:02，可能延时。' } }] }]);
  };
  const tools = [];
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/index.html',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'AAPL 现在多少钱' }],
    onToolCall: (summary) => tools.push(summary),
    fetchImpl
  });

  assert.equal(quoteUrls.length, 1);
  assert.match(quoteUrls[0], /\/api\/quote\?symbol=AAPL$/);
  assert.equal(bodies.length, 2);
  const toolMessage = bodies[1].messages.find((message) => message.role === 'tool');
  assert.equal(toolMessage.tool_call_id, 'call_q');
  assert.match(toolMessage.content, /"delayed":true/);
  assert.match(toolMessage.content, /"asOf":"2026-12-11 16:00:02"/);
  assert.deepEqual(result.trace, ['get_quote(AAPL: 338.65 USD @ 2026-12-11 16:00:02, delayed)']);
  assert.deepEqual(tools, result.trace);
  assert.match(result.content, /可能延时/);

  resetAiToolsCapability();
  resetAiTransport();
  resetAiUsageCapability();
});

test('external tools are only advertised when enabled and use the local proxies', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  resetAiUsageCapability();
  const bodies = [];
  const feedBodies = [];
  const fetchBodies = [];
  const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    if (url.includes('/api/feed')) {
      feedBodies.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          ok: true,
          title: 'Configured feed',
          items: [
            { title: 'NVIDIA news', url: 'https://news.example/nvda', summary: 'External context', publishedAt: recent, source: 'Configured feed' },
            { title: 'Unrelated', url: 'https://news.example/other', summary: 'Nothing here', publishedAt: recent, source: 'Configured feed' }
          ]
        })
      };
    }
    if (url.includes('/api/fetch')) {
      fetchBodies.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          ok: true,
          url: 'https://example.com/article',
          title: 'Article',
          text: 'Fetched external body',
          truncated: false
        })
      };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1 && bodies[0].tools.some((tool) => tool.function.name === 'fetch_url')) {
      return sseResponse([
        {
          choices: [{
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: 'call_s',
                  type: 'function',
                  function: { name: 'search_sources', arguments: '{"query":"NVIDIA news","maxResults":3}' }
                },
                {
                  index: 1,
                  id: 'call_f',
                  type: 'function',
                  function: { name: 'fetch_url', arguments: '{"url":"https://example.com/article"}' }
                },
                {
                  index: 2,
                  id: 'call_filings',
                  type: 'function',
                  function: { name: 'get_company_filings', arguments: '{"symbol":"TSM","limit":5}' }
                }
              ]
            }
          }]
        }
      ]);
    }
    return sseResponse([{ choices: [{ delta: { content: '根据外部资料……' } }] }]);
  };

  const disabled = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/index.html',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: '最近有什么新闻' }],
    external: false,
    fetchImpl
  });
  assert.equal(disabled.content, '根据外部资料……');
  assert.equal(bodies[0].tools.length, 16);
  assert.ok(!bodies[0].tools.some((tool) => tool.function.name === 'fetch_url'));

  resetAiTransport();
  resetAiToolsCapability();
  resetAiUsageCapability();
  bodies.length = 0;
  const summary = buildAnalysisSummary(parseIbkrReport(completeReport));
  const messages = buildChatMessages({
    summary,
    userMessage: 'NVIDIA 最近有什么新闻',
    language: 'zh',
    external: true
  });
  assert.match(messages[0].content, /search_sources/);
  assert.match(messages[0].content, /fetch_url/);
  assert.match(messages[0].content, /get_company_filings/);

  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/index.html',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages,
    external: true,
    fetchImpl
  });

  assert.equal(bodies[0].tools.length, 19);
  assert.deepEqual(
    bodies[0].tools.slice(-3).map((tool) => tool.function.name),
    ['fetch_url', 'search_sources', 'get_company_filings']
  );
  assert.equal(feedBodies.length, DEFAULT_SOURCES.length + 1);
  assert.deepEqual(feedBodies[0], { url: DEFAULT_SOURCES[0].url });
  assert.match(feedBodies.at(-1).url, /browse-edgar\?action=getcompany&CIK=TSM/);
  assert.deepEqual(fetchBodies[0], { url: 'https://example.com/article' });
  const toolMessages = bodies[1].messages.filter((message) => message.role === 'tool');
  assert.equal(toolMessages.length, 3);
  assert.match(toolMessages[0].content, /news\.example\/nvda/);
  assert.match(toolMessages[1].content, /Fetched external body/);
  assert.match(toolMessages[2].content, /news\.example\/nvda/);
  assert.match(result.trace[0], /^search_sources\(NVIDIA news: 1\)$/);
  assert.match(result.trace[1], /^fetch_url\(example\.com: 21 chars\)$/);
  assert.match(result.trace[2], /^get_company_filings\(TSM: 2\)$/);
  assert.match(result.content, /外部资料/);

  resetAiToolsCapability();
  resetAiTransport();
  resetAiUsageCapability();
});

test('tool-incompatible endpoints fall back to summary-only requests', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  const notices = [];
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return { ok: false, status: 400, json: async () => ({ error: { message: 'tools are not supported' } }) };
    }
    return sseResponse([{ choices: [{ delta: { content: 'ok' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    onNotice: (code) => notices.push(code),
    fetchImpl
  });

  assert.equal(result.content, 'ok');
  assert.deepEqual(notices, ['tools-unsupported']);
  assert.ok(Array.isArray(bodies[0].tools));
  assert.equal(bodies[1].tools, undefined);

  resetAiToolsCapability();
  resetAiTransport();
});

test('stream usage options are dropped when the endpoint rejects them', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  resetAiUsageCapability();
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.includes('/api/ai/health')) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return {
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'Unknown field: stream_options' } })
      };
    }
    return sseResponse([{ choices: [{ delta: { content: 'ok' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'https://user.github.io/repo/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    fetchImpl
  });

  assert.equal(result.content, 'ok');
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0].stream_options, { include_usage: true });
  assert.equal(bodies[1].stream_options, undefined);
  assert.ok(Array.isArray(bodies[1].tools));

  resetAiToolsCapability();
  resetAiTransport();
  resetAiUsageCapability();
});

test('analysis turns stop requesting tools when the call budget is exhausted', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([
        {
          choices: [{
            delta: {
              tool_calls: [{
                index: 0,
                id: 'call_1',
                function: { name: 'get_monthly', arguments: '{}' }
              }]
            }
          }]
        }
      ]);
    }
    return sseResponse([{ choices: [{ delta: { content: 'done' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    maxCalls: 1,
    fetchImpl
  });
  assert.equal(result.content, 'done');
  assert.deepEqual(result.trace, ['get_monthly(1)']);
  assert.equal(bodies.length, 2);
  assert.equal(bodies[1].tools, undefined);

  resetAiToolsCapability();
  resetAiTransport();
});

test('repeated tool calls are cached and over-budget calls are declined', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([{
        choices: [{
          delta: {
            tool_calls: [
              { index: 0, id: 'c1', function: { name: 'get_monthly', arguments: '{}' } },
              { index: 1, id: 'c2', function: { name: 'get_monthly', arguments: '{}' } },
              { index: 2, id: 'c3', function: { name: 'get_daily', arguments: '{}' } }
            ]
          }
        }]
      }]);
    }
    return sseResponse([{ choices: [{ delta: { content: 'answered' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    maxCalls: 1,
    fetchImpl
  });
  assert.equal(result.content, 'answered');
  assert.deepEqual(result.trace, ['get_monthly(1)']);
  const toolMessages = bodies[1].messages.filter((message) => message.role === 'tool');
  assert.deepEqual(toolMessages.map((message) => message.tool_call_id), ['c1', 'c2', 'c3']);
  assert.match(toolMessages[2].content, /budget exhausted/);

  resetAiToolsCapability();
  resetAiTransport();
});

test('native DSML tool-call markup is stripped and never shown as an answer', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  const bodies = [];
  const markup = [
    '<｜｜DSML｜｜ calls>',
    '<｜｜DSML｜｜ invoke name="get_quote">',
    '<｜｜DSML｜｜ parameter name="symbol" string="false">GOOG</｜｜DSML｜｜ parameter>',
    '</｜｜DSML｜｜ invoke>',
    '</｜｜DSML｜｜ calls>'
  ].join('\n');
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([{
        choices: [{
          delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'get_monthly', arguments: '{}' } }] }
        }]
      }]);
    }
    if (bodies.length === 2) {
      return sseResponse([{ choices: [{ delta: { content: `${markup}\n\n基于已有数据的结论。` } }] }]);
    }
    return sseResponse([{ choices: [{ delta: { content: '基于已有数据的结论。' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    maxCalls: 1,
    fetchImpl
  });

  assert.equal(result.content, '基于已有数据的结论。');
  assert.doesNotMatch(result.content, /DSML/);
  assert.equal(bodies.length, 2);
  assert.ok(bodies[1].messages.some((message) => message.role === 'system' && /Do not write tool-call syntax/.test(message.content)));
  assert.equal(stripToolCallMarkup(`${markup}\n\n保留这段文字。`), '保留这段文字。');

  resetAiToolsCapability();
  resetAiTransport();
});

test('a DSML-only reply triggers the plain-text nudge instead of becoming the answer', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([{
        choices: [{
          delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'get_monthly', arguments: '{}' } }] }
        }]
      }]);
    }
    if (bodies.length === 2) {
      return sseResponse([{ choices: [{ delta: { content: '<｜｜DSML｜｜ calls>\n<｜｜DSML｜｜ invoke name="get_quote">\n</｜｜DSML｜｜ calls>' } }] }]);
    }
    return sseResponse([{ choices: [{ delta: { content: '直接回答。' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    maxCalls: 1,
    fetchImpl
  });

  assert.equal(result.content, '直接回答。');
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].messages.at(-1).role, 'user');

  resetAiToolsCapability();
  resetAiTransport();
});

test('empty answers after tool use are retried with a nudge', async () => {
  resetAiTransport();
  resetAiToolsCapability();
  const bodies = [];
  const fetchImpl = async (url, init) => {
    if (url.endsWith('/api/ai/health')) {
      return { ok: true, json: async () => ({ ok: true, service: 'ai-proxy' }) };
    }
    bodies.push(JSON.parse(init.body));
    if (bodies.length === 1) {
      return sseResponse([{
        choices: [{
          delta: {
            tool_calls: [{ index: 0, id: 'c1', function: { name: 'get_monthly', arguments: '{}' } }]
          }
        }]
      }]);
    }
    if (bodies.length === 2) return sseResponse([]);
    return sseResponse([{ choices: [{ delta: { content: 'retried answer' } }] }]);
  };
  const result = await runAnalysisTurn({
    data: parseIbkrReport(completeReport),
    proxyBase: 'http://127.0.0.1:4187/',
    baseUrl: 'https://example.test/v1',
    apiKey: 'k',
    model: 'm',
    messages: [{ role: 'user', content: 'q' }],
    fetchImpl
  });
  assert.equal(result.content, 'retried answer');
  assert.equal(bodies.length, 3);
  const nudge = bodies[2].messages.at(-1);
  assert.equal(nudge.role, 'user');
  assert.match(nudge.content, /answer the original question/i);

  resetAiToolsCapability();
  resetAiTransport();
});

test('assistant markdown escapes HTML before formatting', () => {
  const html = renderAssistantMarkdown('<script>alert(1)</script>\n**粗体** `code`');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<strong>粗体<\/strong>/);
  assert.match(html, /<code>code<\/code>/);
});

test('assistant markdown renders tables, lists and headings', () => {
  const html = renderAssistantMarkdown([
    '## 风险集中度',
    '',
    '| 持仓 | 市值 | 说明 |',
    '|---|---|---|',
    '| **GOOG** | 32,040.80 | 单一标的 |',
    '| 3690 | 5,509.41 | `<img src=x onerror=alert(1)>` |',
    '',
    '- 第一项',
    '- 第二项 **加粗**',
    '',
    '1. 甲',
    '2. 乙',
    '',
    '结尾段落'
  ].join('\n'));

  assert.match(html, /<strong class="ai-heading">风险集中度<\/strong>/);
  assert.match(html, /<div class="ai-table-wrap"><table class="ai-table">/);
  assert.match(html, /<thead><tr><th>持仓<\/th><th>市值<\/th><th>说明<\/th><\/tr><\/thead>/);
  assert.match(html, /<td><strong>GOOG<\/strong><\/td>/);
  assert.match(html, /<code>&lt;img src=x onerror=alert\(1\)&gt;<\/code>/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /<ul class="ai-list"><li>第一项<\/li><li>第二项 <strong>加粗<\/strong><\/li><\/ul>/);
  assert.match(html, /<ol class="ai-list"><li>甲<\/li><li>乙<\/li><\/ol>/);
  assert.match(html, /结尾段落/);
});

test('fenced code blocks are not parsed as tables or lists', () => {
  const html = renderAssistantMarkdown('```\n| a | b |\n|---|---|\n- item\n```');
  assert.match(html, /<pre class="ai-code">[\s\S]*\| a \| b \|[\s\S]*<\/pre>/);
  assert.doesNotMatch(html, /<table/);
  assert.doesNotMatch(html, /<ul/);
});
