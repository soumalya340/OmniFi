import test from 'node:test';
import assert from 'node:assert/strict';
import { paperRequest } from './paperSync.js';

test('background paper requests never open a wallet signature prompt', async () => {
  let prompts = 0;
  const publicKey = { toBase58: () => 'test-wallet' };
  const signMessage = async () => { prompts++; return new Uint8Array(64); };
  await assert.rejects(paperRequest('GET', publicKey, signMessage, undefined, { interactive: false }), /wallet approval/i);
  assert.equal(prompts, 0);
});

test('one explicit approval serves concurrent requests, and expiry does not prompt in the background', async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  let now = 1_700_000_000_000;
  let prompts = 0;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ state: null }) });
  Date.now = () => now;
  const publicKey = { toBase58: () => 'another-wallet' };
  const signMessage = async () => { prompts++; return new Uint8Array(64); };
  try {
    await Promise.all([
      paperRequest('GET', publicKey, signMessage, undefined, { interactive: true }),
      paperRequest('GET', publicKey, signMessage, undefined, { interactive: true }),
    ]);
    assert.equal(prompts, 1);
    await paperRequest('PUT', publicKey, signMessage, { balance: 100, calls: [] });
    assert.equal(prompts, 1);
    now += 9 * 60_000;
    await assert.rejects(paperRequest('PUT', publicKey, signMessage, { balance: 100, calls: [] }), /wallet approval/i);
    assert.equal(prompts, 1);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
  }
});
