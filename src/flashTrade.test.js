import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlashState, flashPositionPnl, flashReducer, flashSettlementPnl, isFlashQuoteFresh } from './flashTrade.js';
import { fetchFlashCandles, fetchFlashQuotes, parseFlashCandles, parseFlashQuotes } from './flashMarket.js';

const start = 1_700_000_000_000;
const quote = (state, price, at = start) => flashReducer(state, { type: 'quote', token: 'SOL', price, at });

test('Paper calls require a recent quote and settle at a later quote', () => {
  let state = flashReducer(createFlashState(), { type: 'enter' });
  assert.equal(flashReducer(state, { type: 'open', direction: 'up', now: start }).positions.length, 0);
  state = quote(state, 100);
  assert.equal(isFlashQuoteFresh(state, 'SOL', start + 30_001), false);
  assert.equal(flashReducer(state, { type: 'open', direction: 'up', now: start + 30_001 }).positions.length, 0);
  state = flashReducer(state, { type: 'open', direction: 'up', now: start });
  assert.equal(state.positions[0].entryPrice, 100);
  assert.equal(state.balance, 9_950);
  state = quote(state, 110, start + 31_000);
  state = flashReducer(state, { type: 'settle', id: 1, now: start + 31_000 });
  assert.equal(state.positions[0].result, 4.5);
  assert.equal(state.balance, 10_004.5);
});

test('Expiry waits for a live quote and stop loss uses the quoted price', () => {
  let state = flashReducer(quote(flashReducer(createFlashState(), { type: 'enter' }), 100), { type: 'open', direction: 'up', now: start });
  state = { ...state, positions: [{ ...state.positions[0], seconds: 1 }] };
  state = flashReducer(state, { type: 'tick', now: start + 31_000 });
  assert.equal(state.positions[0].seconds, 0);
  assert.equal(state.positions[0].settled, false);
  state = quote(state, 101, start + 32_000);
  assert.equal(state.positions[0].reason, 'time');
  assert.ok(Math.abs(state.positions[0].result - .45) < 1e-10);

  let stopped = flashReducer(quote(flashReducer(createFlashState(), { type: 'enter' }), 100), { type: 'open', direction: 'up', now: start });
  stopped = quote(stopped, 50, start + 5_000);
  assert.equal(stopped.positions[0].reason, 'stop');
  assert.equal(flashPositionPnl(stopped.positions[0], 50), -7.5);
  assert.equal(stopped.balance, 9_992.5);
});

test('History contains exchange candles and live quotes without generated prices', () => {
  let state = createFlashState();
  assert.equal(state.prices.SOL, null);
  assert.deepEqual(state.history.SOL, []);
  const bucket = Math.floor(start / 60_000) * 60_000;
  state = flashReducer(state, { type: 'seed-history', token: 'SOL', candles: [{ time: bucket - 60_000, price: 98 }, { time: bucket, price: 99 }] });
  state = quote(state, 100);
  assert.deepEqual(state.history.SOL, [98, 100]);
  state = quote(state, 101, start + 61_000);
  assert.deepEqual(state.history.SOL, [98, 100, 101]);
  assert.equal(flashReducer(state, { type: 'quote', token: 'SOL', price: 102, at: start }).prices.SOL, 101);
});

test('Market adapters validate Binance quotes and candle responses', async () => {
  const symbols = ['SOL', 'JUP', 'BONK', 'WIF', 'PYTH', 'RAY'];
  const payload = symbols.map((symbol, index) => ({ symbol: `${symbol}USDT`, price: String(index + 1) }));
  assert.equal(parseFlashQuotes(payload).length, 6);
  assert.throws(() => parseFlashQuotes(payload.slice(1)));
  assert.deepEqual(parseFlashCandles([[start, '1', '2', '3', '4'], [start + 60_000, '2', '3', '4', '5']]), [{ time: start, price: 4 }, { time: start + 60_000, price: 5 }]);
  let requested = '';
  const fakeFetch = async url => { requested = url; return { ok: true, json: async () => url.includes('klines') ? [[start, '', '', '', '1'], [start + 60_000, '', '', '', '2']] : payload }; };
  assert.equal((await fetchFlashQuotes(fakeFetch)).length, 6);
  assert.match(requested, /ticker\/price\?symbols=/);
  assert.equal((await fetchFlashCandles('SOL', fakeFetch)).length, 2);
  assert.match(requested, /symbol=SOLUSDT&interval=1m/);
  await assert.rejects(fetchFlashCandles('UNKNOWN', fakeFetch), /Unknown market/);
});

test('Positive settlement P&L pays a fee and negative P&L does not', () => {
  const position = { amount: 100, direction: 'up', entryPrice: 100, stop: 15 };
  assert.ok(Math.abs(flashSettlementPnl(position, 110) - 9) < 1e-10);
  assert.ok(Math.abs(flashSettlementPnl(position, 90) + 10) < 1e-10);
});
