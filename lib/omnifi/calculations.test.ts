import test from 'node:test';
import assert from 'node:assert/strict';
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { TradeInputs } from './calculations.ts';
import { calculateTrade, compareLeverages, DEFAULTS, MAX_LEVERAGE, normalizeLeverageInput, withBasicScenario } from './calculations.ts';

// The trade is null for invalid input and its optional levels can be null; these tests assert on both, so read it loosely.
const calc = (raw: TradeInputs): { errors: any; trade: any } => calculateTrade(raw);

const approx = (actual: number, expected: number, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);

test('position, gross P&L, fees, and ROE are internally consistent', () => {
  const { trade, errors } = calc(DEFAULTS);
  assert.deepEqual(errors, {});
  approx(trade.notional, 4900);
  approx(trade.quantity, 4900 / 72.44);
  approx(trade.target.gross, (72.44 - 70) * trade.quantity);
  approx(trade.target.net, trade.target.gross - trade.target.openingFee - trade.target.closingFee - trade.target.fundingCost);
  approx(trade.target.roe, trade.target.net / 490 * 100);
  approx(trade.atPrice(trade.breakEven, true).net, 0);
});

test('funding changes sign across long and short positions', () => {
  const long = calc({ ...DEFAULTS, side: 'long' }).trade;
  const short = calc(DEFAULTS).trade;
  approx(long.fundingCost, -short.fundingCost);
  assert.ok(long.fundingCost > 0);
  assert.ok(short.fundingCost < 0);
});

test('liquidation estimate satisfies the maintenance and close fee condition', () => {
  for (const side of ['long', 'short']) {
    const trade = calc({ ...DEFAULTS, side }).trade;
    const equity = trade.margin - trade.openingFee + trade.direction * (trade.liquidation - trade.entry) * trade.quantity;
    const required = trade.liquidation * trade.quantity * (trade.maintenance + trade.closeRate);
    approx(equity, required);
  }
});

test('reverse liquidation calculator returns the leverage that generated the price', () => {
  for (const side of ['long', 'short']) {
    const base = calc({ ...DEFAULTS, side }).trade;
    const result = calc({ ...DEFAULTS, side, desiredLiquidation: String(base.liquidation) }).trade;
    approx(result.requiredLeverage, 10);
  }
});

test('invalid inputs do not produce a trade; invalid optional levels remain editable', () => {
  const invalid = calc({ ...DEFAULTS, leverage: '0' });
  assert.equal(invalid.trade, null);
  assert.ok(invalid.errors.leverage);
  const optional = calc({ ...DEFAULTS, target: '-1' });
  assert.ok(optional.trade);
  assert.equal(optional.trade.target, null);
  assert.ok(optional.errors.target);
  assert.equal(calc({ ...DEFAULTS, margin: '1e308', leverage: '200' }).trade, null);
});

test('leverage accepts whole numbers from 1x through 250x only', () => {
  assert.equal(MAX_LEVERAGE, 250);
  assert.ok(calc({ ...DEFAULTS, leverage: '250' }).trade);
  for (const value of ['0', '10.5', '251', '-2']) {
    const result = calc({ ...DEFAULTS, leverage: value });
    assert.equal(result.trade, null);
    assert.ok(result.errors.leverage);
  }
  assert.equal(normalizeLeverageInput('25'), '25');
  assert.equal(normalizeLeverageInput('250'), '250');
  assert.equal(normalizeLeverageInput('251'), '250');
  assert.equal(normalizeLeverageInput('10.5'), null);
  assert.equal(normalizeLeverageInput('1e2'), null);
});

test('comparison flags stops past liquidation for higher leverage', () => {
  const rows = compareLeverages(DEFAULTS);
  const high = rows.find(row => row.level === 50);
  assert.ok(high?.stopBeyondLiquidation);
  assert.ok(rows.find(row => row.level === 10));
});

test('disabled advanced controls cannot change the active slider P&L', () => {
  const raw = { ...DEFAULTS, target: '60', stop: '90', openFee: '10', closeFee: '10', fundingRate: '20', fundingIntervals: '100', slippage: '50', maintenance: '20' };
  const { trade } = calc(withBasicScenario(raw));
  assert.equal(trade.target, null);
  assert.equal(trade.stop, null);
  approx(trade.atPrice(70).gross, trade.atPrice(70).net);
  approx(trade.maintenance, 0.005);
});

test('scenario P&L scales with committed USDC margin and leverage', () => {
  const long = calc(withBasicScenario({ ...DEFAULTS, side: 'long', margin: '100', leverage: '10', entry: '100', mark: '100' })).trade;
  const short = calc(withBasicScenario({ ...DEFAULTS, side: 'short', margin: '100', leverage: '10', entry: '100', mark: '100' })).trade;
  approx(long.notional, 1000);
  approx(long.atPrice(110).gross, 100);
  approx(long.atPrice(110).roe, 100);
  approx(short.atPrice(110).gross, -100);
  assert.equal(long.atPrice(Infinity), null);
});
