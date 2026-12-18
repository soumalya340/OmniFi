import test from 'node:test';
import assert from 'node:assert/strict';
import { lpToolkitResponse, parsePair } from './lpToolkit.ts';

const token = (id: string, name: string, symbol: string) => ({ id, type: 'token', attributes: { name, symbol, address: id } });
const pool = (id: string, address: string, base: string, quote: string, dex: string, tvl: string, vol: string) => ({
  id: `solana_${address}`, attributes: { address, name: 'x', reserve_in_usd: tvl, volume_usd: { h24: vol } },
  relationships: { base_token: { data: { id: base } }, quote_token: { data: { id: quote } }, dex: { data: { id: dex } } },
});
const payload = {
  data: [
    pool('p1', 'p1', 'sol', 'usdc', 'orca', '100', '10'),
    pool('p2', 'p2', 'usdc', 'sol', 'raydium', '300', '20'),
    pool('p3', 'p3', 'sol', 'bonk', 'orca', '999', '1'),
  ],
  included: [token('sol', 'Wrapped SOL', 'SOL'), token('usdc', 'USD Coin', 'USDC'), token('bonk', 'Bonk', 'BONK'),
    { id: 'orca', type: 'dex', attributes: { name: 'Orca' } }, { id: 'raydium', type: 'dex', attributes: { name: 'Raydium' } }],
};

test('pair parsing needs exactly two tokens', () => {
  assert.deepEqual(parsePair(' SOL / USDC '), ['SOL', 'USDC']);
  assert.equal(parsePair('SOL'), null);
  assert.equal(parsePair('A/B/C'), null);
});

test('finds both directions, drops other pairs and groups by DEX', async () => {
  const response = await lpToolkitResponse('/api/lp-toolkit?pair=sol%20%2F%20USD%20Coin', {}, async () => Response.json(payload));
  const body = await response.json();
  assert.deepEqual(body.pools.map((p: { address: string }) => p.address), ['p2', 'p1']);
  assert.deepEqual(body.dexes.map((d: { dex: string; pools: number; tvl: number }) => [d.dex, d.pools, d.tvl]), [['Raydium', 1, 300], ['Orca', 1, 100]]);
});

test('rejects a bad pair and reports upstream failure', async () => {
  assert.equal((await lpToolkitResponse('/api/lp-toolkit?pair=SOL')).status, 400);
  const failing = await lpToolkitResponse('/api/lp-toolkit?pair=A/B', {}, async () => new Response('', { status: 429 }));
  assert.equal(failing.status, 502);
});
