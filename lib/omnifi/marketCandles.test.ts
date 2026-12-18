import test from 'node:test';
import assert from 'node:assert/strict';
import { chartUrl, parseCandles } from './marketCandles.ts';

test('chart URLs follow the exchange, asset and timeframe', () => {
  assert.equal(chartUrl('binance', 'sol', '1h'), 'https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDC&interval=1h&limit=150');
  assert.equal(chartUrl('binance', 'btc', '1D'), 'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDC&interval=1d&limit=150');
  assert.equal(chartUrl('coinbase', 'eth', '30m'), 'https://api.exchange.coinbase.com/products/ETH-USD/candles?granularity=900');
});

test('Binance klines map to candles, oldest first', () => {
  const rows = [[1000, '1', '3', '0.5', '2', '10'], [2000, '2', '4', '1', '3', '20']];
  assert.deepEqual(parseCandles('binance', '1h', rows), [
    { t: 1000, o: 1, h: 3, l: 0.5, c: 2, v: 10 },
    { t: 2000, o: 2, h: 4, l: 1, c: 3, v: 20 },
  ]);
});

test('Coinbase rows arrive newest first with low/high before open/close, and are reversed', () => {
  // [time, low, high, open, close, volume]
  const rows = [[120, 1, 4, 2, 3, 5], [60, 0.5, 2, 1, 2, 7]];
  assert.deepEqual(parseCandles('coinbase', '1m', rows), [
    { t: 60_000, l: 0.5, h: 2, o: 1, c: 2, v: 7 },
    { t: 120_000, l: 1, h: 4, o: 2, c: 3, v: 5 },
  ]);
});

test('Coinbase 30m candles are built from pairs of 15m ones, dropping an odd leading bar', () => {
  // Four 15m bars newest first, plus one older leftover that cannot pair up.
  const rows = [[4500, 4, 8, 7, 8, 1], [3600, 3, 7, 4, 7, 1], [2700, 2, 5, 3, 5, 1], [1800, 1, 4, 2, 4, 1], [900, 0, 1, 1, 1, 9]];
  const out = parseCandles('coinbase', '30m', rows);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { t: 1_800_000, o: 2, c: 5, h: 5, l: 1, v: 2 });
  assert.deepEqual(out[1], { t: 3_600_000, o: 4, c: 8, h: 8, l: 3, v: 2 });
});

test('a non-array response is rejected', () => {
  assert.throws(() => parseCandles('binance', '1h', { code: -1121 }), /Invalid candle response/);
});
