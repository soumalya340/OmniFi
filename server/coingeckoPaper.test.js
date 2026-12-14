import test from 'node:test';
import assert from 'node:assert/strict';
import { getPaperHistory, getPaperQuotes, paperMarketResponse } from './coingeckoPaper.js';

const coinIds = ['solana', 'sui', 'ethereum', 'bitcoin', 'hyperliquid', 'zcash'];

test('Paper quote proxy maps CoinGecko IDs and keeps the Pro key in a server header', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => Object.fromEntries(coinIds.map((id, index) => [id, { usd: index + 1, last_updated_at: 1_700_000_000 }])) };
  };
  const quotes = await getPaperQuotes({ COINGECKO_API_KEY: 'test-private-key' }, fetchImpl);
  assert.deepEqual(quotes.map(quote => quote.token), ['SOL', 'SUI', 'ETH', 'BTC', 'HYPE', 'ZEC']);
  assert.equal(quotes[0].at, 1_700_000_000_000);
  assert.equal(request.url.hostname, 'pro-api.coingecko.com');
  assert.equal(request.options.headers['x-cg-pro-api-key'], 'test-private-key');
  assert.equal(request.url.toString().includes('test-private-key'), false);
});

test('Paper history proxy uses keyless CoinGecko and rejects unknown markets', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ prices: [[1_700_000_000_000, 10], [1_700_000_300_000, 11]] }) };
  };
  assert.deepEqual(await getPaperHistory('HYPE', {}, fetchImpl), [{ time: 1_700_000_000_000, price: 10 }, { time: 1_700_000_300_000, price: 11 }]);
  assert.equal(request.url.hostname, 'api.coingecko.com');
  assert.equal(request.url.pathname, '/api/v3/coins/hyperliquid/market_chart');
  assert.equal(request.options.headers['x-cg-pro-api-key'], undefined);
  const invalid = await paperMarketResponse('/api/paper-market?type=history&token=UNKNOWN', {}, fetchImpl);
  assert.equal(invalid.status, 400);
});

test('strategy history uses the asset allowlist and preserves candle highs and lows', async () => {
  const fetchImpl = async url => {
    assert.equal(url.pathname, '/api/v3/coins/bitcoin/ohlc');
    assert.equal(url.searchParams.get('days'), '30');
    assert.equal(url.searchParams.get('vs_currency'), 'usd');
    return Response.json([[1700000000000, 9, 13, 8, 10]]);
  };
  const endpoint = '/api/paper-market?type=strategy&token=';
  const response = await paperMarketResponse(endpoint + 'BTC', {}, fetchImpl);
  assert.deepEqual(await response.json(), { candles: [{ time: 1700000000000, high: 13, low: 8, close: 10 }] });
  assert.equal((await paperMarketResponse(endpoint + 'unknown', {}, fetchImpl)).status, 400);
});
