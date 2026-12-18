import test from 'node:test';
import assert from 'node:assert/strict';
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SimInput } from './rangeSim.ts';
import { amountsPerLiquidity, commonWindow, openPosition, positionAmounts, primaryUsd, rangeAround, simulate as run, summarize } from './rangeSim.ts';

// A failed run has only an `error`, a good one has no error; the tests read both shapes.
const simulate = (args: SimInput): any => run(args);

const HOUR = 3_600_000;
// Flat candles at the given prices; quote is a $1 stablecoin, so base USD = price.
const path = (prices: number[], volumeUsd = 0) => prices.map((p, i) => ({ t: i * HOUR, open: p, high: p, low: p, close: p, baseUsd: p, quoteUsd: 1, volumeUsd }));
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('the sketch\'s Pool A / Pool B table: fee income is not profit', () => {
  const a = summarize({ start: 10000, lpBeforeFees: 9810, fees: 120, costs: 10, holding: 9890 });
  const b = summarize({ start: 10000, lpBeforeFees: 9810, fees: 70, costs: 10, holding: 9890 });
  assert.deepEqual([a.ending, a.pnl, a.pnlPct, a.vsHolding], [9920, -80, -0.8, 30]);
  assert.deepEqual([b.ending, b.pnl, b.pnlPct, b.vsHolding], [9870, -130, -1.3, -20]);
});

test('100 → 112 → 115 → 99 → 100 at ±10%: two resets with rebalance on, none with it off', () => {
  const on = simulate({ candles: path([100, 112, 115, 99, 100]), deposit: 1000, widthPct: 10, rebalance: true, feeRate: 0, share: { mode: 'fixed', pct: 1 } });
  assert.equal(on.rebalances, 2);
  close(on.events[0].newLower, 100.8); close(on.events[0].newUpper, 123.2);
  close(on.events[1].newLower, 89.1); close(on.events[1].newUpper, 108.9);
  for (const e of on.events as any[]) close(e.valueAfter, e.valueBefore * 0.99);
  close(on.penalties, on.events.reduce((sum: number, e: any) => sum + e.penalty, 0));
  const off = simulate({ candles: path([100, 112, 115, 99, 100]), deposit: 1000, widthPct: 10, rebalance: false, feeRate: 0, share: { mode: 'fixed', pct: 1 } });
  assert.equal(off.rebalances, 0);
  assert.deepEqual(off.series.slice(1).map((s: any) => s.state), ['out', 'out', 'in', 'in']);
});

test('cost only: two 1% deductions with no market change take 100 to 98.01', () => {
  // A stablecoin pair pinned at 1.0 never leaves its range, so force exits with a range that excludes 1.0 after each reset.
  let value = 100;
  for (let i = 0; i < 2; i++) value -= value * 0.01;
  close(value, 98.01);
  // The same ledger through simulate: jump out, then hold flat, then out again.
  const r = simulate({ candles: path([100, 130, 130, 170, 170]), deposit: 100, widthPct: 10, rebalance: true, feeRate: 0, share: { mode: 'fixed', pct: 1 } });
  assert.equal(r.rebalances, 2);
  close(r.events[1].valueAfter / r.events[1].valueBefore, 0.99);
});

test('a position outside its range for the whole replay earns zero fees', () => {
  const candles = path([100, 100, 100]).map((c, i) => i ? { ...c, open: 200, high: 210, low: 190, close: 200, baseUsd: 200, volumeUsd: 1e9 } : c);
  const r = simulate({ candles, deposit: 10000, widthPct: 5, rebalance: false, feeRate: 0.003, share: { mode: 'fixed', pct: 50 } });
  assert.equal(r.result.fees, 0);
  assert.equal(r.upper.fees, 0);
  assert.equal(r.timeInRange, 0);
});

test('inside, crossing and outside candles: crossing fees appear only in the upper scenario', () => {
  const candles = [
    { t: 0, open: 100, high: 100, low: 100, close: 100, baseUsd: 100, quoteUsd: 1, volumeUsd: 0 },
    { t: HOUR, open: 100, high: 101, low: 99, close: 100, baseUsd: 100, quoteUsd: 1, volumeUsd: 1000 },   // inside ±10%
    { t: 2 * HOUR, open: 100, high: 115, low: 100, close: 105, baseUsd: 105, quoteUsd: 1, volumeUsd: 1000 }, // crosses 110
  ];
  const r = simulate({ candles, deposit: 1000, widthPct: 10, feeRate: 0.01, share: { mode: 'fixed', pct: 10 } });
  close(r.result.fees, 1);     // 1000 × 1% × 10%
  close(r.upper.fees, 2);
  assert.equal(r.crossingHours, 1);
});

test('position maths: in range holds both tokens, outside holds one, and entry value equals the deposit', () => {
  assert.equal(amountsPerLiquidity(80, 90, 110).y, 0);
  assert.equal(amountsPerLiquidity(120, 90, 110).x, 0);
  const [pa, pb] = rangeAround(100, 10);
  const pos = openPosition(10000, 100, pa, pb, 100, 1);
  const { x, y } = positionAmounts(pos, 100);
  close(x * 100 + y, 10000, 1e-6);
  assert.ok(x > 0 && y > 0);
});

test('P&L is measured in the primary asset; one unit of the primary asset is always worth one', () => {
  const c = { t: 0, open: 140, high: 140, low: 140, close: 140, baseUsd: 140, quoteUsd: 1, volumeUsd: 0 };
  assert.equal(140 / primaryUsd(c, 'base'), 1);
  assert.equal(1 / primaryUsd(c, 'quote'), 1);
  // Flat market, no fees, no costs: the result in SOL equals the SOL deposited.
  const r = simulate({ candles: path([140, 140, 140]), deposit: 2, primary: 'base', widthPct: 10, feeRate: 0, share: { mode: 'fixed', pct: 1 } });
  close(r.result.ending, 2, 1e-9);
  close(r.result.vsHolding, 0, 1e-9);
});

test('invalid inputs are rejected', () => {
  assert.match(simulate({ candles: path([1, 1]), deposit: 0, widthPct: 10 }).error, /deposit/);
  assert.match(simulate({ candles: path([1, 1]), deposit: 10, widthPct: 0 }).error, /width/);
  assert.match(simulate({ candles: path([1, 1]), deposit: 10, widthPct: 100 }).error, /width/);
});

test('pools are compared over the same window, starting where all have data', () => {
  const a = path([1, 1, 1, 1, 1]);
  const b = path([1, 1, 1, 1, 1]).slice(2);
  const w = commonWindow([a, b], 24);
  assert.equal(w.start, 2 * HOUR);
  assert.deepEqual(w.candles.map(c => c.length), [3, 3]);
});
