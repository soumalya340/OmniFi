import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perpsResponse } from './perps.ts';
import { rankMarkets } from '../omnifi/perpRanking.ts';

test('only matching perps reach the panel, with missing rates preserved and requests shared', async () => {
  let calls = 0;
  const fetchImpl = async (url: URL, options?: RequestInit) => {
    calls++;
    assert.equal(url.searchParams.get('coin_ids'), 'solana');
    assert.equal((options?.headers as Record<string, string>)['x-cg-pro-api-key'], 'test-key');
    const ticker = { market: 'Hyperliquid', exchange_id: 'hyperliquid', symbol: 'SOLUSD', coin_id: 'solana', contract_type: 'perpetual', funding_rate: null, basis: '-0.025' };
    const ids = String(url.searchParams.get('exchange_ids')).split(',');
    assert.ok(ids.includes('hyperliquid'));
    assert.ok(!ids.includes('binance_futures'));
    const excluded = ['binance_futures', 'mxc_futures', 'gate_futures', 'unknown', undefined]
      .map(exchange_id => ({ ...ticker, exchange_id, market: 'Hyperliquid', funding_rate: 10 }));
    return Response.json([ticker, ...excluded, { ...ticker, symbol: 'SOLDEC', contract_type: 'futures' },
      { ...ticker, coin_id: 'bitcoin', symbol: 'BTCUSD' }]);
  };
  const load = () => perpsResponse('/api/perps?asset=SOL', { COINGECKO_PRO_API_KEY: 'test-key' }, fetchImpl);
  const [response] = await Promise.all([load(), load()]);
  const { rows } = await response.json();
  assert.equal(calls, 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].funding, null);
  assert.equal(rows[0].basis, -0.025);
});

test('invalid assets are rejected and upstream errors are sanitized', async () => {
  assert.equal((await perpsResponse('/api/perps?asset=SOL,BTC')).status, 400);
  const failed = await perpsResponse('/api/perps?asset=BTC', {}, async () => { throw Error('private details'); });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /private details/);
});

test('ranking follows funding direction and prioritizes recent trades over stale outliers', () => {
  const rows = [
    { funding: -0.02, basis: 0.12, traded: 2000 },
    { funding: 0.01, basis: -0.01, traded: 2000 },
    { funding: null, basis: null, traded: 2000 },
    { funding: 1, basis: 0, traded: 1000 },
  ];
  const longs = rankMarkets(rows, 'long', 'funding', 2000000);
  assert.deepEqual(longs.map(row => row.cashFlow), [0.02, -0.01, null, -1]);
  assert.equal(rankMarkets(rows, 'short', 'funding', 2000000)[0].cashFlow, 0.01);
  assert.equal(rankMarkets(rows, 'long', 'basis', 2000000)[0].basis, -0.01);
});

test('CEX-only results stay empty and hybrid venues remain eligible on later pages', async () => {
  const ticker = { market: 'Binance', exchange_id: 'binance_futures', symbol: 'ETHUSDT', coin_id: 'ethereum', contract_type: 'perpetual' };
  const empty = await perpsResponse('/api/perps?asset=ETH', {}, async () => Response.json([ticker]));
  assert.deepEqual((await empty.json()).rows, []);
  const result = await perpsResponse('/api/perps?asset=SUI', {}, async (url: URL) =>
    Response.json(url.searchParams.get('page') === '1' ? Array(250).fill({ ...ticker, coin_id: 'sui' }) :
      [{ ...ticker, coin_id: 'sui', market: 'GRVT', exchange_id: 'grvt_futures', symbol: 'SUIUSD' }]));
  assert.deepEqual((await result.json()).rows.map((row: { venue: string }) => row.venue), ['GRVT']);
});
