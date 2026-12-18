import test from 'node:test';
import assert from 'node:assert/strict';
import { MAINNET_RPC, resetSlotCache, solanaSlotResponse } from './solana.ts';

test('the slot comes from mainnet, or the configured server RPC', async () => {
  resetSlotCache();
  const calls: { url: string; body: { method: string } }[] = [];
  const fetchImpl = async (url: URL, init?: RequestInit) => { calls.push({ url: String(url), body: JSON.parse(String(init?.body)) }); return Response.json({ jsonrpc: '2.0', id: 1, result: 412345678 }); };
  const body = await (await solanaSlotResponse('/api/solana-slot', {}, fetchImpl)).json();
  assert.equal(body.slot, 412345678);
  assert.equal(body.network, 'mainnet');
  assert.equal(calls[0].url, new URL(MAINNET_RPC).href);
  assert.equal(calls[0].body.method, 'getSlot');
  resetSlotCache();
  await solanaSlotResponse('/api/solana-slot', { SOLANA_MAINNET_RPC_URL: 'https://rpc.example/key' }, fetchImpl);
  assert.equal(calls[1].url, 'https://rpc.example/key');
});

test('an RPC error becomes a 502 without leaking details', async () => {
  resetSlotCache();
  const response = await solanaSlotResponse('/api/solana-slot', {}, async () => Response.json({ error: { code: 403, message: 'Access forbidden' } }, { status: 403 }));
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /forbidden/i);
});
