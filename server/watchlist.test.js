import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePool, parsePoolList, watchlistResponse } from './watchlist.js';

const SOL = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
const ETH = '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640';
const NEAR = 'nep141:eth-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.omft.near___nep141:sol.omft.near';

const poolItem = (network, address, extra = {}) => ({
  id: `${network}_${address}`,
  attributes: {
    address, name: 'SOL / USDC', reserve_in_usd: '13801619.33', pool_fee_percentage: '0.04',
    volume_usd: { h1: '1971175.35', h6: '12914886.85', h24: '69462018.32' },
    transactions: { h24: { buys: 34212, sells: 39150, unique_traders: 7853 } },
    price_change_percentage: { h24: '-3.093' }, pool_created_at: '2026-05-01T00:00:06Z', ...extra,
  },
  relationships: { dex: { data: { id: 'orca', type: 'dex' } } },
});

test('pool lists need network:address pairs, at most four, without duplicates', () => {
  assert.deepEqual(parsePoolList(`solana:${SOL}, eth:${ETH},solana:${SOL}`), [{ network: 'solana', address: SOL }, { network: 'eth', address: ETH }]);
  assert.equal(parsePoolList(''), null);
  assert.equal(parsePoolList(SOL), null);
  assert.deepEqual(parsePoolList(`near:${NEAR}`), [{ network: 'near', address: NEAR }]);
  assert.equal(parsePoolList(`:${SOL}`), null);
  assert.equal(parsePoolList(`solana:bad!address${SOL}`), null);
  assert.equal(parsePoolList(Array.from({ length: 5 }, (_, i) => `solana:${SOL.slice(0, -1)}${i}`).join(',')), null);
});

test('a GeckoTerminal pool maps to TVL, volumes, trades, fee and DEX name', () => {
  const pool = parsePool(poolItem('solana', SOL), new Map([['orca', 'Orca']]), 'solana');
  assert.equal(pool.network, 'solana');
  assert.equal(pool.dex, 'Orca');
  assert.equal(pool.tvl, 13801619.33);
  assert.deepEqual(pool.volume, { h1: 1971175.35, h6: 12914886.85, h24: 69462018.32 });
  assert.equal(pool.trades24h, 73362);
  assert.equal(pool.fee, 0.04);
  assert.equal(pool.priceChange24h, -3.093);
  assert.equal(parsePool(poolItem('solana', SOL, { reserve_in_usd: null, pool_fee_percentage: '' }), new Map(), 'solana').tvl, null);
});

test('the response keeps the requested order, flags missing pools and survives a history failure', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    const path = new URL(url).pathname;
    if (path.includes('/ohlcv/')) {
      if (path.includes(ETH)) return new Response('busy', { status: 500 });
      return Response.json({ data: { attributes: { ohlcv_list: [[1797292800, 1, 1, 1, 1, 21620443], [1797206400, 1, 1, 1, 1, 76470326]] } } });
    }
    if (path.includes('/networks/eth/')) return Response.json({ data: [poolItem('eth', ETH)], included: [{ id: 'uniswap_v3', type: 'dex', attributes: { name: 'Uniswap V3' } }] });
    return Response.json({ data: [poolItem('solana', SOL)], included: [{ id: 'orca', type: 'dex', attributes: { name: 'Orca' } }] });
  };
  const missing = 'MissingPoo1AddressXXXXXXXXXXXXXXXXXXXXXXXX';
  const response = await watchlistResponse(`/api/watchlist?pools=eth:${ETH},solana:${SOL},solana:${missing}`, {}, fetchImpl);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.pools.map(pool => pool.address), [ETH, SOL, missing]);
  assert.equal(body.pools[2].missing, true);
  assert.equal(body.pools[0].history, null);
  assert.deepEqual(body.pools[1].history.map(day => day.volume), [76470326, 21620443]);
  assert.ok(calls.some(url => url.includes(`/networks/solana/pools/multi/${SOL},${missing}`)));
  assert.ok(calls.filter(url => !url.startsWith('https://api.orca.so/')).every(url => url.startsWith('https://api.geckoterminal.com/api/v2/')));
});

test('a bad pool list is rejected before any request', async () => {
  let called = false;
  const response = await watchlistResponse('/api/watchlist?pools=nope', {}, async () => { called = true; });
  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test('Near pool ids with colons and dots are encoded in requests and kept in the response', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    if (new URL(url).pathname.includes('/ohlcv/')) return Response.json({ data: { attributes: { ohlcv_list: [[1797292800, 1, 1, 1, 1, 3010000]] } } });
    return Response.json({ data: [poolItem('near', NEAR, { name: 'USDC / SOL' })], included: [] });
  };
  const body = await (await watchlistResponse(`/api/watchlist?pools=${encodeURIComponent(`near:${NEAR}`)}`, {}, fetchImpl)).json();
  assert.equal(body.pools.length, 1);
  assert.equal(body.pools[0].address, NEAR);
  assert.equal(body.pools[0].network, 'near');
  assert.ok(!body.pools[0].missing);
  assert.ok(calls[0].includes(`/pools/multi/${encodeURIComponent(NEAR)}`));
  assert.ok(calls[1].includes(`/pools/${encodeURIComponent(NEAR)}/ohlcv/day`));
});

test('Orca and Raydium pools without a GeckoTerminal fee get it from the protocol API, minus the protocol cut', async () => {
  const RAY = '3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv';
  const fetchImpl = async url => {
    const u = new URL(url);
    if (u.host === 'api.orca.so') return Response.json({ data: { feeRate: 400, protocolFeeRate: 1300 } });
    if (u.host === 'api-v3.raydium.io') return Response.json({ data: [{ feeRate: 0.0004, config: { protocolFeeRate: 120000, fundFeeRate: 40000 } }] });
    if (u.pathname.includes('/ohlcv/')) return Response.json({ data: { attributes: { ohlcv_list: [] } } });
    const item = (address, dex) => ({ ...poolItem('solana', address, { pool_fee_percentage: null }), relationships: { dex: { data: { id: dex } } } });
    return Response.json({ data: [item(SOL, 'orca'), item(RAY, 'raydium-clmm')], included: [] });
  };
  const body = await (await watchlistResponse(`/api/watchlist?pools=solana:${SOL},solana:${RAY}`, {}, fetchImpl)).json();
  const [orca, ray] = body.pools;
  assert.equal(orca.fee, 0.04); assert.equal(orca.feeSource, 'Orca API'); assert.ok(Math.abs(orca.lpShare - 0.87) < 1e-12);
  assert.ok(Math.abs(ray.fee - 0.04) < 1e-12); assert.equal(ray.feeSource, 'Raydium API'); assert.ok(Math.abs(ray.lpShare - 0.84) < 1e-12);
});
