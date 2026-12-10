import test from 'node:test';
import assert from 'node:assert/strict';
import { closePaperPosition, freshPaperAccount, openPaperPosition, paperAccountSummary, paperMarketKey, paperPositionMetrics, restorePaperAccount } from './paperTrade.js';

const order = { id: 'trade-1', source: 'binance', symbol: 'sol', side: 'long', margin: 500, leverage: 5, price: 100, time: '2026-12-08T00:00:00.000Z' };

test('paper account reserves margin and returns it with realized P&L on close', () => {
  const opened = openPaperPosition(freshPaperAccount(), order);
  assert.equal(opened.cash, 9500);
  assert.equal(opened.positions[0].symbol, 'SOL');
  const mark = paperPositionMetrics(opened.positions[0], 110);
  assert.equal(mark.notional, 2500);
  assert.equal(mark.pnl, 250);
  const summary = paperAccountSummary(opened, { [paperMarketKey('binance', 'SOL')]: { price: 110, status: 'live' } });
  assert.equal(summary.equity, 10250);
  const closed = closePaperPosition(opened, 'trade-1', 110, '2026-12-08T01:00:00.000Z');
  assert.equal(closed.cash, 10250);
  assert.equal(closed.positions.length, 0);
  assert.equal(closed.history[0].pnl, 250);
});

test('paper trading rejects invalid sizing and cannot spend more than available funds', () => {
  const account = freshPaperAccount();
  assert.throws(() => openPaperPosition(account, { ...order, margin: 10001 }), /exceeds/);
  assert.throws(() => openPaperPosition(account, { ...order, leverage: 2.5 }), /whole-number/);
  assert.throws(() => openPaperPosition(account, { ...order, leverage: 251 }), /whole-number/);
  assert.throws(() => openPaperPosition(account, { ...order, price: 0 }), /live market price/);
  assert.equal(account.cash, 10000);
});

test('isolated liquidation caps loss at the committed margin', () => {
  const opened = openPaperPosition(freshPaperAccount(), order);
  const metrics = paperPositionMetrics(opened.positions[0], 70);
  assert.equal(metrics.liquidated, true);
  assert.equal(metrics.pnl, -500);
  const closed = closePaperPosition(opened, 'trade-1', 70, '2026-12-08T01:00:00.000Z');
  assert.equal(closed.cash, 9500);
  assert.equal(closed.history[0].liquidated, true);
});

test('saved account validation preserves valid positions and rejects broken balances', () => {
  const opened = openPaperPosition(freshPaperAccount(), order);
  assert.deepEqual(restorePaperAccount(opened), opened);
  assert.deepEqual(restorePaperAccount({ ...opened, cash: -5 }), freshPaperAccount());
  const closed = closePaperPosition(opened, 'trade-1', 110, '2026-12-08T01:00:00.000Z');
  assert.deepEqual(restorePaperAccount({ ...closed, history: [{ ...closed.history[0], closedAt: 'not a date' }, ...closed.history] }).history, closed.history);
});
