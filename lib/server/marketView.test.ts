import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { marketView } from './moveNotes.ts';

const now = Date.parse('2026-12-14T12:00:00Z');
const coin = (hour: number, day: number, last_updated = '2026-12-14T11:59:00Z') => ({
  price_change_percentage_1h_in_currency: hour,
  price_change_percentage_24h_in_currency: day,
  price_change_percentage_7d_in_currency: 4,
  last_updated,
});

test('market view distinguishes bullish, bearish, sideways and stale data', () => {
  assert.equal(marketView(coin(0.5, 2), now).state, 'bullish');
  assert.equal(marketView(coin(-0.5, -2), now).state, 'bearish');
  assert.equal(marketView(coin(0.5, -2), now).state, 'sideways');
  assert.equal(marketView(coin(0.1, 0.2), now).state, 'sideways');
  assert.deepEqual([marketView(coin(1, 3, '2026-12-14T11:40:00Z'), now).state,
    marketView(coin(1, 3, '2026-12-14T11:40:00Z'), now).stale], ['unavailable', true]);
});
