import test from 'node:test';
import assert from 'node:assert/strict';
import { tradingViewChartUrl, tradingViewSymbol } from './tradingView.js';

test('TradingView chart follows the selected USDC spot exchange and asset', () => {
  assert.equal(tradingViewSymbol('binance', 'sol'), 'BINANCE:SOLUSDC');
  assert.equal(tradingViewSymbol('binance', 'sol', 'USDT'), 'BINANCE:SOLUSDT');
  assert.equal(tradingViewSymbol('coinbase', 'btc'), 'COINBASE:BTCUSDC');
  assert.equal(tradingViewChartUrl('COINBASE:BTCUSDC'), 'https://www.tradingview.com/chart/?symbol=COINBASE%3ABTCUSDC');
  assert.equal(tradingViewSymbol('binance', ''), null);
  assert.equal(tradingViewSymbol('unknown', 'SOL'), null);
  assert.equal(tradingViewSymbol('binance', 'SOL', 'BTC'), null);
});
