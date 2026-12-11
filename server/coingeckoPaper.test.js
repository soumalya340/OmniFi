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
