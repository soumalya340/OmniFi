import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { WalletContext } from '@solana/wallet-adapter-react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { createServer as createHttpServer } from 'node:http';

test('OmniFi renders the calculator, strategy flow and LP management through Vite', async () => {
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
    const tokens = renderApp();
    assert.match(tokens, /Pick a token/);
    assert.equal(tokens.match(/href="#strategies\/[A-Z]+\/perps"/g).length, 6);
    assert.match(tokens, /funding 1h/);
    assert.doesNotMatch(tokens, /Spot|txns 24h|\/spot"/);
    globalThis.location.hash = '#strategies/SOL/spot';
    assert.match(renderApp(), /Pick a token/);
    globalThis.location.hash = '#strategies/SOL/perps/bollinger/15m';
    const result = renderApp().replaceAll('<!-- -->', '');
    assert.match(result, /paper trade/);
    assert.match(result, /href="#strategies"/);
    assert.match(result, /aria-checked="true"[^>]*>.*?Bollinger 20/);
    for (const label of ['5 min', '15 min', '30 min', '1 hour', '24 hours']) assert.match(result, new RegExp(label));
    assert.match(result, /Loading 15 min SOL candles/);
    assert.match(result, /aria-label="Leverage"/);
    assert.equal(result.match(/<nav[^]*?<\/nav>/)[0].match(/<a /g).length, 4);
    assert.match(result, /href="#lp-toolkit"[^>]*><b>\[L\]<\/b> LP Toolkit/);
    assert.match(result, /href="#lp"[^>]*><b>\[M\]<\/b> LP management/);
    globalThis.location.hash = '#lp';
    const pools = renderApp().replaceAll('<!-- -->', '');
    assert.match(pools, /<h1>LP management/);
    for (const pair of ['SOL-USDC', 'SOL-USDT', 'cbBTC-USDC', 'whETH-USDC']) assert.match(pools, new RegExp(`href="#lp/${pair}"`));
    assert.match(pools, /href="#lp\/SOL-USDC"[^>]*aria-selected="true"/);
    assert.match(pools, /Loading SOL\/USDC pools/);
    globalThis.location.hash = '#lp/cbBTC-USDC/pool123';
    const planner = renderApp().replaceAll('<!-- -->', '');
    assert.match(planner, /href="#lp\/cbBTC-USDC"/);
    assert.match(planner, /Loading pool/);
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
