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
  assert.equal(isFlashQuoteFresh(state, 'SOL', start + 120_001), false);
  assert.equal(flashReducer(state, { type: 'open', direction: 'up', now: start + 120_001 }).positions.length, 0);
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
  state = flashReducer(state, { type: 'tick', now: start + 121_000 });
  assert.equal(state.positions[0].seconds, 0);
  assert.equal(state.positions[0].settled, false);
  state = quote(state, 101, start + 122_000);
  assert.equal(state.positions[0].reason, 'time');
  assert.ok(Math.abs(state.positions[0].result - .45) < 1e-10);

  let stopped = flashReducer(quote(flashReducer(createFlashState(), { type: 'enter' }), 100), { type: 'open', direction: 'up', now: start });
  stopped = quote(stopped, 50, start + 5_000);
  assert.equal(stopped.positions[0].reason, 'stop');
  assert.equal(flashPositionPnl(stopped.positions[0], 50), -7.5);
  assert.equal(stopped.balance, 9_992.5);
});

test('Leverage scales exposure, take profit closes at its target, and profit fee is applied', () => {
  let state = quote(flashReducer(createFlashState(), { type: 'enter' }), 100);
  state = flashReducer(state, { type: 'set-leverage', leverage: 10 });
  state = flashReducer(state, { type: 'set-take-profit', takeProfit: 30 });
  state = flashReducer(state, { type: 'open', direction: 'up', now: start });
  assert.equal(state.positions[0].leverage, 10);
  assert.equal(flashPositionPnl(state.positions[0], 101), 5);
  state = quote(state, 105, start + 5_000);
  assert.equal(state.positions[0].reason, 'take-profit');
  assert.equal(state.positions[0].result, 13.5);
  assert.equal(state.balance, 10_013.5);
});

test('Paper leverage accepts each whole number from 1x through 30x only', () => {
  let state = createFlashState();
  for (let leverage = 1; leverage <= 30; leverage++) {
    state = flashReducer(state, { type: 'set-leverage', leverage });
    assert.equal(state.leverage, leverage);
  }
  for (const leverage of [0, 1.5, 29.5, 31, NaN]) {
    assert.equal(flashReducer(state, { type: 'set-leverage', leverage }).leverage, 30);
  }
  const invalid = { ...quote(flashReducer(state, { type: 'enter' }), 100), leverage: 2.5 };
  assert.equal(flashReducer(invalid, { type: 'open', direction: 'up', now: start }).positions.length, 0);
});

test('Leverage applies to down calls and margin is limited to $10,000', () => {
  let state = quote(flashReducer(createFlashState(), { type: 'enter' }), 100);
  state = flashReducer(state, { type: 'set-leverage', leverage: 5 });
  state = flashReducer(state, { type: 'open', direction: 'down', now: start });
  assert.equal(flashPositionPnl(state.positions[0], 99), 2.5);
  state = quote(state, 104, start + 5_000);
  assert.equal(state.positions[0].reason, 'stop');
  assert.equal(state.positions[0].result, -7.5);
  state = { ...state, balance: 20_000 };
  state = flashReducer(state, { type: 'set-amount', amount: 10_001 });
  assert.equal(flashReducer(state, { type: 'open', direction: 'up', now: start + 5_000 }).positions.length, 1);
  state = flashReducer(state, { type: 'set-amount', amount: 10_000 });
  assert.equal(flashReducer(state, { type: 'open', direction: 'up', now: start + 5_000 }).positions.length, 2);
});

test('History contains CoinGecko price points and live quotes without generated prices', () => {
  let state = createFlashState();
  assert.equal(state.prices.SOL, null);
  assert.deepEqual(state.history.SOL, []);
  const bucket = Math.floor(start / 300_000) * 300_000;
  state = flashReducer(state, { type: 'seed-history', token: 'SOL', candles: [{ time: bucket - 300_000, price: 98 }, { time: bucket, price: 99 }] });
  state = quote(state, 100);
  assert.deepEqual(state.history.SOL, [98, 100]);
  state = quote(state, 101, start + 301_000);
  assert.deepEqual(state.history.SOL, [98, 100, 101]);
  assert.equal(flashReducer(state, { type: 'quote', token: 'SOL', price: 102, at: start }).prices.SOL, 101);
});

test('Market adapters validate CoinGecko quotes and price history', async () => {
  const symbols = ['SOL', 'SUI', 'ETH', 'BTC', 'HYPE', 'ZEC'];
  const quotes = symbols.map((token, index) => ({ token, price: index + 1, at: start }));
  const candles = [{ time: start, price: 4 }, { time: start + 300_000, price: 5 }];
  assert.equal(parseFlashQuotes({ quotes }).length, 6);
  assert.equal(parseFlashQuotes({ quotes: quotes.slice(1) }).length, 5);
  assert.deepEqual(parseFlashCandles({ candles }), candles);
  let requested = '';
  const fakeFetch = async url => { requested = url; return { ok: true, json: async () => url.includes('history') ? { candles } : { quotes } }; };
  assert.equal((await fetchFlashQuotes(fakeFetch)).length, 6);
  assert.equal(requested, '/api/paper-market?type=quotes');
  assert.equal((await fetchFlashCandles('SOL', fakeFetch)).length, 2);
  assert.equal(requested, '/api/paper-market?type=history&token=SOL');
  await assert.rejects(fetchFlashCandles('UNKNOWN', fakeFetch), /Unknown paper market/);
});

test('Positive settlement P&L pays a fee and negative P&L does not', () => {
  const position = { amount: 100, direction: 'up', entryPrice: 100, stop: 15 };
  assert.ok(Math.abs(flashSettlementPnl(position, 110) - 9) < 1e-10);
  assert.ok(Math.abs(flashSettlementPnl(position, 90) + 10) < 1e-10);
});
