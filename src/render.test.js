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
  globalThis.location = { search: '' };
  const httpServer = createHttpServer();
  const server = await createServer({
    configFile: false,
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
    assert.match(html, /COMING LATER/);
    assert.match(html, /Increase leverage/);
    assert.doesNotMatch(html, /Leverage presets/);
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
