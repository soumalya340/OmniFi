import test from 'node:test';
import assert from 'node:assert/strict';
import { STRATEGIES, WARMUP, backtest, klinesUrl, parseKlines, parsePerps, validateCandles } from './strategies.js';

const candles = (price = () => 100) => Array.from({ length: 130 }, (_, i) => {
  const close = price(i);
  return { time: i + 1, close, low: close - 1, high: close + 1 };
});
const hold = { evaluate: bars => ({ signals: bars.map(() => true), lines: [] }) };

test('crossovers wait for a rising slow average and exit on a reversal', () => {
  const bars = candles(i => i < 111 ? 100 + i : 1);
  for (const strategy of STRATEGIES.slice(0, 3)) {
    const { signals } = strategy.evaluate(bars);
    assert.equal(signals[110], true);
    assert.equal(signals.at(-1), false);
    assert.equal(backtest(strategy, candles(), 'spot').trades.length, 0);
  }
});

test('Bollinger enters below its lower band and exits above the upper band', () => {
  const bars = candles(i => i === 110 ? 90 : i === 114 ? 115 : 100);
  const { trades } = backtest(STRATEGIES[3], bars, 'spot');
  assert.deepEqual(trades.map(t => [t.start, t.end]), [[110, 114]]);
});

test('CRT requires a sweep, recovery and gap before entering', () => {
  const bars = candles();
  bars[109].high = 110;
  bars[110].low = 98;
  Object.assign(bars[112], { low: 102, close: 104, high: 105 });
  Object.assign(bars[113], { low: 106, close: 110, high: 112 });
  const { trades } = backtest(STRATEGIES[4], bars, 'spot');
  assert.deepEqual(trades.map(t => [t.start, t.end]), [[112, 113]]);
});

test('Spot ignores leverage and Perps maintain a fixed quantity until settlement', () => {
  const bars = candles(i => i <= WARMUP ? 100 : i === 101 ? 120 : 110);
  const spot = backtest(hold, bars, 'spot', 5);
  const perp = backtest(hold, bars, 'perps', 5);
  assert.equal(spot.returnPct.toFixed(2), '10.00');
  assert.equal(perp.returnPct, 50);
  assert.equal(perp.drawdownPct, -25);
  assert.equal(perp.trades[0].end, bars.length - 1);
  assert.equal(perp.wins, 1);
});

test('only lows after entry can liquidate, even if the price recovers before close', () => {
  const bars = candles();
  bars[WARMUP].low = 70;
  assert.equal(backtest(hold, bars, 'perps', 5).returnPct, 0);
  bars[WARMUP + 1].low = 80;
  const result = backtest(hold, bars, 'perps', 5);
  assert.equal(result.trades[0].liquidated, true);
  assert.equal(result.trades.length, 1);
  assert.equal(result.returnPct, -100);
  assert.equal(backtest(hold, bars, 'spot').returnPct, 0);
});

test('rejects incomplete or unordered candles and invalid leverage', () => {
  assert.throws(() => validateCandles(candles().slice(0, 119)));
  assert.throws(() => validateCandles(candles().reverse()));
  assert.throws(() => backtest(hold, candles(), 'perps', 0));
});

test('Binance klines drop the unfinished candle and keep OHLC as numbers', () => {
  const rows = Array.from({ length: 122 }, (_, i) => [(i + 1) * 60, '10', '12', '9', '11', '0', (i + 1) * 60 + 59]);
  const bars = parseKlines(rows, 122 * 60);
  assert.equal(bars.length, 121);
  assert.deepEqual(bars[0], { time: 60, high: 12, low: 9, close: 11 });
  assert.throws(() => parseKlines(rows.slice(0, 50), Infinity));
  assert.equal(klinesUrl('SOL', '15m'), 'https://data-api.binance.vision/api/v3/klines?symbol=SOLUSDT&interval=15m&limit=500');
});

test('perps rows convert hourly funding to percent and open interest to dollars', () => {
  const payload = [{ universe: [{ name: 'SOL', maxLeverage: 20 }, { name: 'DOGE', maxLeverage: 10 }] },
    [{ markPx: '110', prevDayPx: '100', funding: '0.0000125', openInterest: '1000', dayNtlVlm: '7' }, { markPx: '1', prevDayPx: '1' }]];
  const { SOL, ...rest } = parsePerps(payload, ['SOL']);
  assert.deepEqual(rest, {});
  assert.equal(SOL.funding, 0.00125);
  assert.deepEqual([SOL.interest, SOL.volume, SOL.maxLeverage], [110_000, 7, 20]);
  assert.throws(() => parsePerps({}, ['SOL']));
});

test('the live signal is off after a liquidation', () => {
  const bars = candles();
  assert.equal(backtest(hold, bars, 'spot').live, true);
  bars[WARMUP + 1].low = 80;
  assert.equal(backtest(hold, bars, 'perps', 5).live, false);
});
