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
  let saved = { priceMode: 'manual' };
  globalThis.localStorage = { getItem: key => key === 'omnifi-perp-calculator-v1' ? JSON.stringify(saved) : null, setItem: () => {} };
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
    assert.match(html, /Position outlook/);
    assert.match(html, /P&amp;L at scenario price/);
    assert.match(html, /Leverage comparison/);
    assert.match(html, /Entry price mode/);
    assert.match(html, /Current price mode/);
    assert.match(html, /Scenario price slider/);
    assert.match(html, /Market chart/);
    assert.match(html, /BINANCE%3ASOLUSDC/);
    assert.match(html, /open full chart/);
    assert.match(html, /chart by TradingView/);
    assert.ok(html.indexOf('Market chart') < html.indexOf('Trade setup'));
    assert.match(html, /Coming later/);
    assert.match(html, /Increase leverage/);
    assert.doesNotMatch(html, /Leverage presets/);
    assert.match(html, /href="#strategies"/);
    globalThis.location.hash = '#strategies';
    const tokens = renderApp().replaceAll('<!-- -->', '');
    assert.match(tokens, /Assets/);
    assert.match(tokens, /enter arena/);
    for (const asset of ['SOL', 'SUI', 'ETH', 'BTC', 'HYPE', 'ZEC']) assert.ok(tokens.includes(` ${asset}</td>`));
    assert.match(tokens, /5 min/);
    assert.match(tokens, /15 min/);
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
    assert.equal(result.match(/<nav[^]*?<\/nav>/)[0].match(/<a /g).length, 4);
    assert.match(result, /href="#lp-toolkit"[^>]*><b>\[L\]<\/b> LP Toolkit/);
    assert.match(result, /Solana Mainnet/);
    assert.doesNotMatch(result, /Devnet|Testnet/);
    assert.match(result, /href="#watchlist"[^>]*><b>\[W\]<\/b> Watchlist/);
    assert.doesNotMatch(result, /LP management|href="#lp"/);
    globalThis.location.hash = '#watchlist';
    const watchlist = renderApp().replaceAll('<!-- -->', '');
    assert.match(watchlist, /Add a pool/);
    assert.match(watchlist, /0 \/ 4/);
    assert.match(watchlist, /Your watchlist is empty/);
    assert.match(watchlist, /aria-label="Pool address or GeckoTerminal link"/);
    globalThis.location.hash = '#lp/SOL-USDC';
    assert.match(renderApp(), /Position outlook/);
    globalThis.location.hash = '#paper-trade';
    const removed = renderApp();
    assert.match(removed, /Position outlook/);
    assert.doesNotMatch(removed, /Enter arena|href="#paper-trade"/);
    globalThis.location.hash = '';
    saved = { entryMode: 'live', priceMode: 'live' };
    const waitingHtml = renderApp();
    assert.match(waitingHtml, /Live market source/);
    assert.match(waitingHtml, /Waiting for a market quote/);
  } finally {
    await server.close();
    httpServer.close();
    globalThis.localStorage = originalStorage;
    globalThis.location = originalLocation;
  }
});
