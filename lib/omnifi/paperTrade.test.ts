import test from 'node:test';
import assert from 'node:assert/strict';
import type { PaperState } from './paperTrade.ts';
import { freshQuote, openPaperCall, paperNet, settlePaperCalls } from './paperTrade.ts';

const now = 1_000_000;
const quote = (price: number) => ({ price, receivedAt: now });
const settings = { asset: 'SOL', direction: 'up' as const, margin: 100, leverage: 5, stop: 15, take: 30, duration: 5 };

test('paper calls reserve margin and settle on a fresh quote with the profit fee', () => {
  const initial: PaperState = { balance: 1000, calls: [] };
  const opened = openPaperCall(initial, settings, quote(100), now);
  assert.equal(opened.balance, 900);
  assert.equal(opened.calls[0].entry, 100);
  assert.equal(settlePaperCalls(opened, { SOL: quote(102) }, now), opened);
  const settled = settlePaperCalls(opened, { SOL: { price: 102, receivedAt: now + 301_000 } }, now + 301_000);
  assert.equal(settled.calls[0].reason, 'timer');
  assert.ok(Math.abs(settled.balance - 1009) < 1e-9);
  assert.equal(settlePaperCalls(settled, { SOL: quote(105) }, now), settled);
});

test('stop loss caps a call and stale quotes cannot open or settle it', () => {
  const initial: PaperState = { balance: 1000, calls: [] };
  assert.equal(openPaperCall(initial, settings, quote(100), now + 61_000), initial);
  const opened = openPaperCall(initial, settings, quote(100), now);
  assert.equal(settlePaperCalls(opened, { SOL: quote(90) }, now + 61_000), opened);
  const settled = settlePaperCalls(opened, { SOL: { price: 90, receivedAt: now + 10_000 } }, now + 10_000);
  assert.equal(settled.calls[0].reason, 'stop loss');
  assert.equal(settled.balance, 985);
  assert.equal(paperNet(opened.calls[0], 110), 27);
  assert.equal(freshQuote({ price: 100, receivedAt: now - 60_000 }, now), false);
});

test('manual close uses the selected call only', () => {
  const initial: PaperState = { balance: 1000, calls: [] };
  const opened = openPaperCall(initial, settings, quote(100), now);
  const settled = settlePaperCalls(opened, { SOL: { price: 99, receivedAt: now + 1000 } }, now + 1000, opened.calls[0].id);
  assert.equal(settled.calls[0].reason, 'closed early');
  assert.equal(settled.balance, 995);
});
