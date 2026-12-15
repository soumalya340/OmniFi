import test from 'node:test';
import assert from 'node:assert/strict';
import { openRound, roundRefusal, roundsAwaitingResult, settleRounds } from './rounds.js';

const round = { fetchedAt: 0, eventId: 'POLY-1', asset: 'BTC', minutes: 5, startsAt: 0, endsAt: 300_000, open: true,
  up: { marketId: 'POLY-7-0', buy: 0.5, sell: 0.49 }, down: { marketId: 'POLY-7-1', buy: 0.52, sell: 0.5 } };
const state = { balance: 100, calls: [] };
const opened = () => openRound(state, round, 'up', 25, 1000);

test('opening a $25 up stake at 50¢ buys 50 contracts', () => {
  const next = opened();
  assert.equal(next.balance, 75);
  assert.deepEqual({ ...next.calls[0], id: undefined }, { id: undefined, kind: 'round', asset: 'BTC', minutes: 5, direction: 'up', margin: 25, price: 0.5,
    contracts: 50, eventId: 'POLY-1', upMarketId: 'POLY-7-0', downMarketId: 'POLY-7-1', openedAt: 1000, expiresAt: 300_000, status: 'open' });
});

test('refusals name the reason', () => {
  const cases = [
    [{ ...round, open: false }, 'up', 25, 1000, 'No open round right now.'],
    [null, 'up', 25, 1000, 'No open round right now.'],
    [round, 'up', 25, 300_000, 'This round has ended. Wait for the next one.'],
    [{ ...round, up: { ...round.up, buy: 1 } }, 'up', 25, 1000, 'This side has no tradable price right now.'],
    [{ ...round, down: { ...round.down, buy: null } }, 'down', 25, 1000, 'This side has no tradable price right now.'],
    [round, 'up', 0.5, 1000, 'Stake must be between $1 and your available paper balance.'],
    [round, 'up', 101, 1000, 'Stake must be between $1 and your available paper balance.'],
  ];
  for (const [r, direction, stake, now, message] of cases) {
    assert.equal(roundRefusal(state, r, direction, stake, now), message);
    assert.equal(openRound(state, r, direction, stake, now), state);
  }
  assert.equal(roundRefusal(state, round, 'up', 25, 1000), null);
});

test('an up win pays contracts', () => {
  const settled = settleRounds(opened(), { 'POLY-7-0': { result: 'yes' }, 'POLY-7-1': { result: 'no' } }, 400_000);
  assert.equal(settled.balance, 125);
  assert.deepEqual([settled.calls[0].status, settled.calls[0].pnl, settled.calls[0].winner, settled.calls[0].reason, settled.calls[0].settledAt], ['settled', 25, 'up', 'round result', 400_000]);
});

test('a down result loses an up call', () => {
  const settled = settleRounds(opened(), { 'POLY-7-1': { result: 'yes' } }, 400_000);
  assert.equal(settled.balance, 75);
  assert.equal(settled.calls[0].pnl, -25);
  assert.equal(settled.calls[0].winner, 'down');
});

test('no result keeps the call open and the balance untouched', () => {
  const next = opened();
  assert.equal(settleRounds(next, { 'POLY-7-0': { result: null }, 'POLY-7-1': { result: null } }, 400_000), next);
  assert.equal(settleRounds(next, {}, 400_000), next);
});

test('roundsAwaitingResult lists only ended open round calls', () => {
  const next = opened();
  const withLeveraged = { ...next, calls: [...next.calls, { id: 'lev', status: 'open', margin: 5, expiresAt: 0 }] };
  assert.deepEqual(roundsAwaitingResult(withLeveraged.calls, 299_999), []);
  assert.deepEqual(roundsAwaitingResult(withLeveraged.calls, 300_000).map(call => call.direction), ['up']);
  const settled = settleRounds(next, { 'POLY-7-0': { result: 'yes' } }, 400_000);
  assert.deepEqual(roundsAwaitingResult(settled.calls, 400_000), []);
});

test('stakes are refused when prices are more than 12 seconds old', () => {
  const fresh = { ...round, fetchedAt: 100_000 };
  assert.equal(roundRefusal(state, fresh, 'up', 25, 112_000), null);
  assert.equal(roundRefusal(state, fresh, 'up', 25, 112_001), 'Prices are out of date. Wait for a refresh.');
  assert.equal(roundRefusal(state, { ...round, fetchedAt: undefined }, 'up', 25, 1000), 'Prices are out of date. Wait for a refresh.');
  assert.equal(openRound(state, fresh, 'up', 25, 120_000), state);
});
