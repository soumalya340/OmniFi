import test from 'node:test';
import assert from 'node:assert/strict';
import { paperRequest } from './paperSync.js';

test('paper requests carry the Privy access token and never touch the network without one', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({ state: null }) }; };
  try {
    await assert.rejects(paperRequest('GET', async () => null), /sign in/i);
    assert.equal(calls.length, 0);
    await paperRequest('GET', async () => 'token-1');
    assert.equal(calls[0].url, '/api/paper-trades');
    assert.equal(calls[0].options.headers.authorization, 'Bearer token-1');
    await paperRequest('PUT', async () => 'token-2', { balance: 100, calls: [] });
    assert.equal(calls[1].options.method, 'PUT');
    assert.equal(calls[1].options.headers['content-type'], 'application/json');
    assert.deepEqual(JSON.parse(calls[1].options.body), { state: { balance: 100, calls: [] } });
  } finally { globalThis.fetch = originalFetch; }
});

test('a server error message reaches the caller', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: 'Paper trade storage is not configured.' }) });
  try { await assert.rejects(paperRequest('GET', async () => 'token'), /not configured/); }
  finally { globalThis.fetch = originalFetch; }
});
