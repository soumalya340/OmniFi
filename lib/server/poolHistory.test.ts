import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCandles, poolHistoryResponse } from './poolHistory.ts';

test('hourly USD and pool-price candles merge by time, oldest first, skipping unmatched hours', () => {
  const usd = [[7200, 0, 0, 0, 150, 1000], [3600, 0, 0, 0, 100, 500], [10800, 0, 0, 0, 99, 1]];
  const rel = [[3600, 49, 51, 48, 50, 0], [7200, 74, 76, 73, 75, 0]];
  const candles = mergeCandles(usd, rel);
  assert.deepEqual(candles.map(c => c.t), [3_600_000, 7_200_000]);
  assert.deepEqual(candles[0], { t: 3_600_000, open: 49, high: 51, low: 48, close: 50, baseUsd: 100, quoteUsd: 2, volumeUsd: 500 });
});

test('history fetches USD then token candles for one pool and keeps token metadata', async () => {
  const calls: URL[] = [];
  const meta = { base: { symbol: 'SOL', address: 'So111' }, quote: { symbol: 'USDC', address: 'EPj' } };
  const fetchImpl = async (url: URL) => {
    calls.push(new URL(url));
    const currency = new URL(url).searchParams.get('currency');
    return Response.json({ meta, data: { attributes: { ohlcv_list: [[3600, 1, 1, 1, currency === 'usd' ? 140 : 140, 10]] } } });
  };
  const body = await (await poolHistoryResponse('/api/pool-history?pool=solana:Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE', {}, fetchImpl)).json();
  assert.deepEqual(calls.map(u => u.searchParams.get('currency')), ['usd', 'token']);
  assert.ok(calls.every(u => u.pathname.endsWith('/ohlcv/hour') && u.searchParams.get('limit') === '720'));
  assert.equal(body.base.symbol, 'SOL');
  assert.equal(body.candles.length, 1);
  assert.equal((await poolHistoryResponse('/api/pool-history?pool=bad', {}, fetchImpl)).status, 400);
});
