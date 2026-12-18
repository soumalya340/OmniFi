import test from 'node:test';
import assert from 'node:assert/strict';
import { paperRequest } from './paperSync.ts';

function jsonResponse(ok: boolean, body: unknown) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { ok, text: async () => text, json: async () => JSON.parse(text) };
}

test('background paper requests never open a wallet signature prompt', async () => {
  let prompts = 0;
  const publicKey = 'test-wallet';
  const signMessage = async () => { prompts++; return new Uint8Array(64); };
  await assert.rejects(paperRequest('GET', publicKey, signMessage, undefined, { interactive: false }), /wallet approval/i);
  assert.equal(prompts, 0);
});

test('one explicit approval serves concurrent requests, and expiry does not prompt in the background', async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  let now = 1_700_000_000_000;
  let prompts = 0;
  globalThis.fetch = (async () => jsonResponse(true, { state: null })) as unknown as typeof fetch;
  Date.now = () => now;
  const publicKey = 'another-wallet';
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

test('paper sync reports a save error when the server returns a crash page', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => jsonResponse(false, 'A server error has occurred\n\nFUNCTION_INVOCATION_FAILED')) as unknown as typeof fetch;
  const publicKey = 'crash-wallet';
  const signMessage = async () => new Uint8Array(64);
  try {
    await assert.rejects(
      paperRequest('GET', publicKey, signMessage, undefined, { interactive: true }),
      { message: 'Could not save paper trades. Try again shortly.' },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('paper sync uses the JSON error from the server when one is present', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => jsonResponse(false, { error: 'Paper trade storage is not configured.' })) as unknown as typeof fetch;
  const publicKey = 'json-error-wallet';
  const signMessage = async () => new Uint8Array(64);
  try {
    await assert.rejects(
      paperRequest('GET', publicKey, signMessage, undefined, { interactive: true }),
      { message: 'Paper trade storage is not configured.' },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
