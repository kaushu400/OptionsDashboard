import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../proxy/cloudflare-worker.js';

function withFetch(fn) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('[]', { headers: { 'Content-Type': 'application/json' } }); };
  return fn(calls).finally(() => { globalThis.fetch = orig; });
}

test('proxy forwards flow-alerts with server token and CORS', () => withFetch(async (calls) => {
  const res = await worker.fetch(new Request('https://p.dev/api/option-trades/flow-alerts?key=k&is_call=true'), { UW_API_TOKEN: 'T', ACCESS_KEY: 'k' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(calls[0].url, 'https://api.unusualwhales.com/api/option-trades/flow-alerts?is_call=true');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer T');
}));

test('proxy rejects wrong key, other paths, and missing token', () => withFetch(async (calls) => {
  assert.equal((await worker.fetch(new Request('https://p.dev/api/option-trades/flow-alerts?key=bad'), { ACCESS_KEY: 'k', UW_API_TOKEN: 'T' })).status, 403);
  assert.equal((await worker.fetch(new Request('https://p.dev/api/stock/AAPL/info'), {})).status, 404);
  assert.equal((await worker.fetch(new Request('https://p.dev/api/option-trades/flow-alerts'), {})).status, 401);
  assert.equal((await worker.fetch(new Request('https://p.dev/x', { method: 'OPTIONS' }), {})).status, 204);
  assert.equal(calls.length, 0);
}));

test('proxy passes through the browser token when it has none', () => withFetch(async (calls) => {
  await worker.fetch(new Request('https://p.dev/api/option-trades/flow-alerts', { headers: { Authorization: 'Bearer U' } }), {});
  assert.equal(calls[0].init.headers.Authorization, 'Bearer U');
}));
