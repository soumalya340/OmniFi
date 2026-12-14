import test from 'node:test';
import assert from 'node:assert/strict';
import { openPosition, importedPosition } from './lp.js';
import { HOUR, hourlyTail, replay, compareActions, rollingActions, regret, underwrite, flowStats, RULES } from './lpReplay.js';

const position = openPosition(1000, 100, 90, 110);
const pool = { liquidity: 9 * position.liquidity, fee: .01, protocol: .1, fees: 240, tvl: 1e6 };
const config = { cost: .01, rule: 'fixed', interval: 2, trigger: .0001, compound: 0, factor: 1, days: 7, tolerance: .05, buffer: .01 };
const path = prices => prices.map((close, i) => ({ time: HOUR * i, close, volume: 1000 }));
const near = (a,b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b);

test('replay excludes the opening hour and out-of-range fees, including protocol deduction', () => {
  const run = replay(path([100, 100, 140, 100]), position, pool, config);
  near(run.fees, 1.8);
  near(run.pnl, 1.8);
  near(run.active, 2/3);
  near(run.divergence, 0);
  near(run.hold, 1000);
  assert.ok(run.drawdown < 0);
});

test('every rule reconciles to inventory, divergence, income and cost without future information', () => {
  const bars = path([100,110,130,85,75,115,95,84,81,99]);
  for (const rule of Object.keys(RULES)) {
    const settings = { ...config, rule, compound: 2 };
    const run = replay(bars, position, pool, settings);
    const prior = replay(bars.slice(0,-2), position, pool, settings);
    assert.deepEqual(prior.points.slice(0,-1), run.points.slice(0,-3));
    near(run.pnl, run.hold - position.deposit + run.divergence + run.fees - run.costs);
    assert.ok(run.value > 0);
    if (rule !== 'fixed') assert.ok(run.events.length);
  }
});

test('counterfactuals use the same starting value and withdrawal is flat', () => {
  const bars = path([125,125,125]).map(b => ({...b, volume:0}));
  const [wait, reset, widen, exit] = compareActions(bars, position, pool, config, 12);
  near(wait.pnl, 0);
  near(exit.pnl, 0);
  near(reset.pnl, -(position.valueAt(125)+12)*config.cost);
  near(widen.pnl, reset.pnl);
  const input = path([100,125,125]).map(b => ({...b, volume:0}));
  const run = replay(input, position, pool, {...config, rule:'immediate'});
  const [event] = regret(run, input, pool, config);
  near(event.delta, -event.paid);
  assert.equal(event.index, 1);
});

test('daily rolling samples and underwriting handle insufficient and low fee history', () => {
  const bars = path(Array(241).fill(100));
  const result = rollingActions(bars, position, pool, config, 7);
  assert.equal(result.count, 4);
  assert.equal(result.best, null);
  assert.equal(rollingActions(bars, position, pool, config, 14), null);
  assert.equal(rollingActions(bars, position, pool, config, 1).best.action, 'Wait');
  const dry = bars.map(b => ({ ...b, volume:0 }));
  const run = replay(dry, position, pool, config);
  assert.equal(underwrite(run, position, pool, dry, config).decision, 'Rejected');
  assert.equal(underwrite(run, position, pool, dry.slice(0,10), config).decision, 'Insufficient history');
});

test('completed contiguous hours only, missing or future prices never produce markouts', () => {
  const rows = path([91,92,93,94,95]);
  rows.splice(1,1);
  assert.deepEqual(hourlyTail(rows, 4*HOUR).map(r => r.close), [93,94]);
  const trades = [{time: 30000, buy:true, price:100, value:300}, {time:30000, buy:false, price:100, value:100}];
  const {marks} = flowStats(trades, [[60000,0,0,0,102]], .003);
  near(marks[0].bps, -100);
  near(marks[0].after, -70);
  assert.equal(marks[1].bps, null);
});

test('wallet position conversion handles reversed ticks and decimal scaling', () => {
  const account = { pool:'test', lower:-1000, upper:2000, liquidity:1e12 };
  const venue = { address:'test', price:100, scale:.01, flipped:true, decimals: 14 };
  const p = importedPosition(account,venue);
  near(p.liquidity, 1e5);
  near(p.upper, 100*1.0001**1000);
  near(p.lower, 100/1.0001**2000);
  assert.equal(importedPosition(account,{...venue,address:'different'}), null);
});

test('recorded intervals compare actual results with waiting only at contiguous boundaries', async () => {
  const { reviewRecords } = await import('./lpReplay.js');
  const bars = path([100,100,100,100]);
  const rows = reviewRecords('1970-01-01T01,1970-01-01T02,1000,90,110,980,30,2,5\n1970-01-01T02,open,980,95,105,970,5,3,2',bars,pool,config);
  near(rows[0].pnl, 7);
  near(rows[0].advantage, 7);
  assert.equal(rows[0].alternatives, null);
  assert.equal(rows[1].alternatives.length, 4);
  assert.ok(rows[1].delta < 0);
  assert.throws(() => reviewRecords('bad data',bars,pool,config));
});
