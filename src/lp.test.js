import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateFees, LP_PAIRS, openPosition, parseCloses, parsePools, scenario, timeInRange } from './lp.js';

const close = (a, b, digits = 6) => assert.equal(a.toFixed(digits), b.toFixed(digits));
const [sol] = LP_PAIRS;

test('a centered range splits the deposit near 50/50 and concentrates liquidity', () => {
  const position = openPosition(1000, 100, 90, 110);
  close(position.base * 100 + position.quote, 1000);
  assert.ok(Math.abs(position.baseShare - 0.5) < 0.03);
  assert.ok(position.efficiency > 15 && position.efficiency < 25);
  assert.equal(position.inRange, true);
});

test('value matches holding at entry, trails it on moves and caps outside the range', () => {
  const position = openPosition(1000, 100, 90, 110);
  close(position.valueAt(100), 1000);
  for (const move of [-5, 5]) assert.ok(scenario(position, move).loss < 0);
  assert.equal(scenario(openPosition(1000, 100, 94.99999, 105.00001), -5).inRange, true);
  assert.equal(scenario(position, 11).inRange, false);
  // Above the range the position is all quote, so its value stops rising.
  close(position.valueAt(120), position.valueAt(150));
  // Below the range it is all base and moves one for one with price.
  close(position.valueAt(40) / position.valueAt(80), 0.5);
});

test('a position outside the range holds a single token and earns no fees', () => {
  const below = openPosition(1000, 100, 110, 120);
  close(below.base, 10);
  close(below.quote, 0);
  assert.equal(estimateFees(below, { liquidity: 1, fees: 1000 }).daily, 0);
  const above = openPosition(1000, 100, 80, 90);
  close(above.quote, 1000);
  assert.equal(openPosition(1000, 100, 110, 100), null);
});

test('fee estimate is the position share of 24h pool fees', () => {
  const position = openPosition(1000, 100, 90, 110);
  const fees = estimateFees(position, { liquidity: position.liquidity * 9, fees: 500 });
  close(fees.share, 0.1);
  close(fees.daily, 50);
  close(fees.apr, 1825);
});

test('Orca pools convert fee rates, flip reversed pairs and drop thin pools', () => {
  const pool = (over = {}) => ({ address: 'A', tokenMintA: sol.baseMint, tokenMintB: sol.quoteMint, feeRate: 400, price: '50',
    tvlUsdc: '20000', liquidity: '1000000000000', tokenA: { decimals: 9 }, tokenB: { decimals: 6 },
    stats: { '24h': { volume: '100000', fees: '40' } }, ...over });
  const [row] = parsePools({ data: [pool()] }, sol);
  assert.equal(row.fee, 0.0004);
  close(row.liquidity, 1e12 / 10 ** 7.5);
  close(row.feeApr, 40 * 365 / 20000 * 100);
  const [flipped] = parsePools({ data: [pool({ tokenMintA: sol.quoteMint, tokenMintB: sol.baseMint, price: '0.02' })] }, sol);
  close(flipped.price, 50);
  assert.deepEqual(parsePools({ data: [pool({ tvlUsdc: '500' }), pool({ tokenMintB: 'other' })] }, sol), []);
  assert.throws(() => parsePools({}, sol));
});

test('time in range counts closed candles inside the bounds', () => {
  const rows = [[0, 0, 0, 0, '95', 0, 1], [0, 0, 0, 0, '105', 0, 2], [0, 0, 0, 0, '120', 0, 3], [0, 0, 0, 0, '100', 0, 99]];
  const closes = parseCloses(rows, 10);
  assert.deepEqual(closes, [95, 105, 120]);
  close(timeInRange(closes, 90, 110), 2 / 3);
  assert.equal(timeInRange([], 1, 2), null);
});
