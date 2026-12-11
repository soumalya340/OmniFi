import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { createServer as createHttpServer } from 'node:http';

test('the calculator renders its default trade through Vite', async () => {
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
    const html = renderToString(React.createElement(App));
    assert.match(html, /Position outlook/);
    assert.match(html, /P&amp;L at scenario price/);
    assert.match(html, /Leverage comparison/);
    assert.match(html, /Entry price mode/);
    assert.match(html, /Current price mode/);
    assert.match(html, /Scenario price slider/);
    assert.match(html, /Market chart/);
    assert.match(html, /BINANCE%3ASOLUSDC/);
    assert.match(html, /chart by TradingView/);
    assert.ok(html.indexOf('Market chart') < html.indexOf('Trade setup'));
    assert.match(html, /Coming later/);
    assert.match(html, /Increase leverage/);
    assert.doesNotMatch(html, /Leverage presets/);
    globalThis.location.hash = '#paper-trade';
    const paperHtml = renderToString(React.createElement(App));
    assert.match(paperHtml, /Open menu/);
    assert.match(paperHtml, /Solo: call the next 5 minutes to 1 hour/);
    assert.match(paperHtml, /id="flash-basket-tab"[^>]*disabled=""[^>]*>Basket/);
    assert.match(paperHtml, /Coming soon/);
    assert.match(paperHtml, /Paper balance/);
    assert.match(paperHtml, /Enter arena/i);
    assert.doesNotMatch(paperHtml, /New position|Market chart/);
    assert.doesNotMatch(paperHtml, /Position outlook/);
    globalThis.location.hash = '';
    saved = { entryMode: 'live', priceMode: 'live' };
    const waitingHtml = renderToString(React.createElement(App));
    assert.match(waitingHtml, /Live market source/);
    assert.match(waitingHtml, /Waiting for a market quote/);
  } finally {
    await server.close();
    httpServer.close();
    globalThis.localStorage = originalStorage;
    globalThis.location = originalLocation;
  }
});
