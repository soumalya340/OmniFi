import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { WalletContext } from '@solana/wallet-adapter-react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { createServer as createHttpServer } from 'node:http';

test('OmniFi renders the calculator, paper calls and watchlist through Vite', async () => {
  const originalStorage = globalThis.localStorage;
  const originalLocation = globalThis.location;
  let saved = { priceMode: 'manual', entryMode: 'manual' };
  const paperHistory = { balance: 10005, calls: [
    { id: 'older', asset: 'SOL', direction: 'up', margin: 50, leverage: 2, entry: 50, exit: 50.5, openedAt: 1730000000000, settledAt: 1730000300000, status: 'settled', pnl: 0.9, reason: 'timer' },
    { id: 'newer', asset: 'ETH', direction: 'down', margin: 40, leverage: 3, entry: 3000, exit: 3010, openedAt: 1730100000000, settledAt: 1730100300000, status: 'settled', pnl: -0.4, reason: 'closed early' },
    { id: 'round-open', kind: 'round', asset: 'BTC', minutes: 5, direction: 'up', margin: 10, price: 0.5, contracts: 20, eventId: 'POLY-1', upMarketId: 'POLY-1-0', downMarketId: 'POLY-1-1', status: 'open', openedAt: 1730300000000, expiresAt: 1730300300000 },
    { id: 'round1', kind: 'round', asset: 'BTC', minutes: 5, direction: 'up', margin: 25, price: 0.5, contracts: 50, status: 'settled', pnl: 25, winner: 'up', reason: 'round result', openedAt: 1730200000000, settledAt: 1730200300000, expiresAt: 1730200300000 },
  ] };
  globalThis.localStorage = { getItem: key => key === 'omnifi-perp-calculator-v1' ? JSON.stringify(saved) : key === 'omnifi-paper-calls-v1' ? JSON.stringify(paperHistory) : null, setItem: () => {} };
  globalThis.location = { search: '', hash: '' };
  const httpServer = createHttpServer();
  const server = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    resolve: { alias: { '@': new URL('./', import.meta.url).pathname } },
    optimizeDeps: { noDiscovery: true, entries: [] },
    server: { middlewareMode: true, hmr: { server: httpServer } },
  });
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx');
    const renderApp = () => renderToString(React.createElement(WalletContext.Provider,
      { value: { wallets: [], wallet: null, publicKey: null, connected: false } }, React.createElement(App)));
    const html = renderApp();
    assert.match(html, /<h1>Perp Planner<\/h1>/);
    assert.match(html, /href="#risk-calc"[^>]*><b>\[R\]<\/b> Perp Planner/);
    assert.match(html, /href="#strategies"[^>]*><b>\[P\]<\/b> Arena/);
    assert.doesNotMatch(html, />Paper trade</);
    assert.match(html, /Result/);
    assert.match(html, /P&amp;L at scenario price/);
    assert.match(html, /Estimated Liquidation Price/);
    assert.doesNotMatch(html, />Wallet</);
    assert.match(html, /Leverage comparison/);
    assert.match(html, /Entry price mode/);
    assert.match(html, /Closing price mode/);
    assert.match(html, /Scenario price slider/);
    assert.match(html, /Market chart/);
    assert.match(html, /BINANCE%3ASOLUSDC/);
    assert.match(html, /candles \+ liq/);
    for (const pair of ['SOL', 'HYPE', 'ZEC', 'BTC', 'ETH', 'SUI']) assert.match(html, new RegExp(`<option value="${pair}"[^>]*>${pair}-USDC</option>`));
    assert.match(html, /<select id="field-symbol"/);
    assert.match(html, /open full chart/);
    assert.ok(html.indexOf('Trade setup') < html.indexOf('Market chart'));
    assert.ok(html.indexOf('Result') < html.indexOf('Market chart'));
    assert.match(html, /not modelled yet/);
    assert.match(html, /Increase leverage/);
    assert.doesNotMatch(html, /Leverage presets/);
    assert.match(html, /href="#strategies\/SOL\?side=short&amp;lev=10&amp;margin=490"/);
    globalThis.location.hash = '#strategies';
    const tokens = renderApp().replaceAll('<!-- -->', '');
    assert.match(tokens, /Practice a price call with virtual money/);
    assert.match(tokens, /Assets/);
    assert.match(tokens, /enter arena/);
    for (const asset of ['SOL', 'SUI', 'ETH', 'BTC', 'HYPE', 'ZEC']) assert.ok(tokens.includes(` ${asset}</td>`));
    assert.match(tokens, /5 min/);
    assert.match(tokens, /15 min/);
    assert.match(tokens, /href="#strategies\/history"/);
    assert.match(tokens, /href="#strategies\/rounds"/);
    assert.match(tokens, /<h1>Arena<\/h1>/);
    globalThis.location.hash = '#strategies/history';
    const history = renderApp().replaceAll('<!-- -->', '');
    assert.match(history, /Trade history/);
    assert.match(history, /3 completed trades/);
    assert.match(history, /BTC 5m round/);
    assert.match(history, /50¢/);
    assert.match(history, /Rounds have no OmniFi fee/);
    assert.ok(history.indexOf('ETH ↓ down') < history.indexOf('SOL ↑ up'));
    assert.match(history, /closed early/);
    assert.doesNotMatch(history, /enter arena/);
    globalThis.location.hash = '#strategies/rounds';
    const rounds = renderApp().replaceAll('<!-- -->', '');
    assert.match(rounds, /Polymarket rounds via Jupiter/);
    for (const asset of ['BTC', 'ETH', 'SOL', 'HYPE']) assert.match(rounds, new RegExp(`>${asset}</button>`));
    assert.match(rounds, />5 min</);
    assert.match(rounds, />15 min</);
    assert.doesNotMatch(rounds, /enter arena/);
    globalThis.location.hash = '#strategies/SOL';
    const result = renderApp().replaceAll('<!-- -->', '');
    assert.match(result, /paper trade/);
    assert.match(result, /BINANCE%3ASOLUSDT/);
    assert.match(result, /TradingView/);
    assert.match(result, /Hyperliquid candles/);
    assert.match(result, /Paper call/);
    assert.match(result, /WILL GO UP/);
    assert.match(result, /WILL GO DOWN/);
    assert.match(result, /Strategy · SOL/);
    assert.match(result, /coming soon/);
    assert.doesNotMatch(result, /Bollinger 20|run strategy|Strategy session/);
    assert.match(result, /aria-label="Leverage"/);
    assert.doesNotMatch(result, /undefined|Your calls/);
    assert.equal(result.match(/<nav[^]*?<\/nav>/)[0].match(/<a /g).length, 4);
    assert.match(result, /href="#lp-toolkit"[^>]*><b>\[L\]<\/b> LP Toolkit/);
    assert.match(result, /Solana Mainnet/);
    assert.doesNotMatch(result, /Devnet|Testnet/);
    assert.match(result, /href="#watchlist"[^>]*><b>\[W\]<\/b> Watchlist/);
    assert.doesNotMatch(result, /LP management|href="#lp"/);
    globalThis.location.hash = '#strategies/SOL?side=short&lev=10&margin=490';
    const handoff = renderApp().replaceAll('<!-- -->', '');
    assert.match(handoff, /Carried from Perp Planner: short 10× on SOL/);
    assert.match(handoff, /paper-call-button down is-planned/);
    assert.match(handoff, /id="paper-margin"[^>]*value="490"/);
    globalThis.location.hash = '#watchlist';
    const watchlist = renderApp().replaceAll('<!-- -->', '');
    assert.match(watchlist, /Follow up to four liquidity pools in one place/);
    assert.match(watchlist, /Add a pool/);
    assert.match(watchlist, /0 \/ 4/);
    assert.match(watchlist, /Your watchlist is empty/);
    assert.match(watchlist, /aria-label="Pool address or GeckoTerminal link"/);
    globalThis.location.hash = '#lp-toolkit';
    assert.match(renderApp(), /A liquidity pool lets traders swap two tokens/);
    globalThis.location.hash = '#lp/SOL-USDC';
    assert.match(renderApp(), /P&amp;L at scenario price/);
    globalThis.location.hash = '#paper-trade';
    const removed = renderApp();
    assert.match(removed, /P&amp;L at scenario price/);
    assert.doesNotMatch(removed, /Enter arena|href="#paper-trade"/);
    globalThis.location.hash = '';
    saved = { entry: '58', mark: '60', entryMode: 'manual', priceMode: 'manual' };
    globalThis.location.search = '?scenario=62';
    const linkedPrice = renderApp();
    assert.match(linkedPrice, /id="field-mark"[^>]*value="62(\.00)?"/);
    assert.match(linkedPrice, /id="field-scenario"[^>]*value="62(\.00)?"/);
    assert.match(linkedPrice, /aria-label="Scenario price slider"[^>]*value="62(\.00)?"/);
    globalThis.location.search = '';
    saved = {};
    assert.match(renderApp(), /Waiting for a market quote/);
    saved = { entryMode: 'live', priceMode: 'live' };
    const waitingHtml = renderApp();
    assert.match(waitingHtml, /Live market source/);
    assert.match(waitingHtml, /Waiting for a market quote/);
    assert.match(waitingHtml, /Target a liquidation price/);
    assert.match(waitingHtml, /How it works/);
  } finally {
    await server.close();
    httpServer.close();
    globalThis.localStorage = originalStorage;
    globalThis.location = originalLocation;
  }
});
