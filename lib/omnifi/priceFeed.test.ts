import test from 'node:test';
import assert from 'node:assert/strict';
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { FeedConfig } from './priceFeed.ts';
import { feedConfig, normalizeAsset, parsePriceMessage as parse, resolveTradePrices } from './priceFeed.ts';

// A message is either an error or a quote; the tests read both shapes.
const parsePriceMessage = (config: FeedConfig | null, raw: unknown): any => parse(config, raw);

test('builds public Binance and Coinbase feeds for an asset', () => {
  assert.equal(normalizeAsset(' sol-usd '), 'SOLUSD');
  const binance = feedConfig('binance', 'SOL');
  assert.equal(binance?.url, 'wss://data-stream.binance.vision/ws/solusdc@ticker');
  const coinbase = feedConfig('coinbase', 'SOL');
  assert.equal(coinbase?.url, 'wss://ws-feed.exchange.coinbase.com');
  assert.deepEqual(coinbase?.subscribe, { type: 'subscribe', product_ids: ['SOL-USD'], channels: ['ticker', 'heartbeat'] });
  assert.equal(feedConfig('binance', 'X'), null);
});

test('accepts only valid ticker prices for the selected market', () => {
  const binance = feedConfig('binance', 'BTC');
  assert.equal(parsePriceMessage(binance, JSON.stringify({ e: '24hrTicker', s: 'BTCUSDC', c: '43210.50', E: 1700000000000 })).price, 43210.5);
  assert.equal(parsePriceMessage(binance, JSON.stringify({ e: '24hrTicker', s: 'ETHUSDC', c: '43210.50' })), null);
  assert.equal(parsePriceMessage(binance, '{broken'), null);
  const coinbase = feedConfig('coinbase', 'BTC');
  const quote = parsePriceMessage(coinbase, JSON.stringify({ type: 'ticker', product_id: 'BTC-USD', price: '43210.50', sequence: 42, time: '2026-12-04T04:20:00Z' }));
  assert.equal(quote.price, 43210.5);
  assert.equal(quote.sequence, 42);
  assert.equal(parsePriceMessage(coinbase, JSON.stringify({ type: 'heartbeat', product_id: 'BTC-USD' })), null);
  assert.deepEqual(parsePriceMessage(coinbase, JSON.stringify({ type: 'error', message: 'Unknown product' })), { error: 'Unknown product' });
});

test('live and manual entry/current prices are independent', () => {
  const input = { entry: '100', mark: '120', entryMode: 'live', priceMode: 'manual' };
  assert.deepEqual(resolveTradePrices(input, '110'), { ...input, entry: '110', mark: '120' });
  assert.deepEqual(resolveTradePrices({ ...input, entryMode: 'manual', priceMode: 'live' }, '110'), { ...input, entryMode: 'manual', priceMode: 'live', entry: '100', mark: '110' });
});
