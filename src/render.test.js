import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { createServer as createHttpServer } from 'node:http';

test('the calculator renders its default trade through Vite', async () => {
  const originalStorage = globalThis.localStorage;
  const originalLocation = globalThis.location;
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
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
    assert.match(html, /NET P&amp;L AT TARGET/);
    assert.match(html, /Leverage comparison/);
  } finally {
    await server.close();
    httpServer.close();
    globalThis.localStorage = originalStorage;
    globalThis.location = originalLocation;
  }
});
