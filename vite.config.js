import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import { moveNoteResponse } from './server/moveNotes.js';
import { perpsResponse } from './server/perps.js';
import { lpToolkitResponse } from './server/lpToolkit.js';
import { watchlistResponse } from './server/watchlist.js';
import { solanaSlotResponse } from './server/solana.js';
import { poolHistoryResponse } from './server/poolHistory.js';
import { paperTradesResponse } from './server/paperTrades.js';

export default defineConfig(({ mode }) => {
  const privy = loadEnv(mode, process.cwd(), ['PRIVY_APP_SECRET', 'VITE_PRIVY_APP_ID']);
  if (privy.VITE_PRIVY_APP_ID && privy.VITE_PRIVY_APP_ID === privy.PRIVY_APP_SECRET) {
    throw new Error('VITE_PRIVY_APP_ID must be the public Privy App ID, not PRIVY_APP_SECRET.');
  }
  return {
  optimizeDeps: { entries: ['index.html'] },
  plugins: [tailwindcss(), {
    name: 'local-market-api',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), ['COINGECKO_', 'SOLANA_MAINNET_RPC_URL', 'DATABASE_URL']);
      server.middlewares.use(async (request, response, next) => {
        const path = request.url?.split('?')[0];
        if (path === '/api/paper-trades') {
          let body;
          if (request.method === 'PUT') {
            try {
              const chunks = [];
              for await (const chunk of request) chunks.push(chunk);
              body = JSON.parse(Buffer.concat(chunks).toString());
            } catch { response.writeHead(400); response.end('Invalid JSON'); return; }
          }
          const result = await paperTradesResponse(request.method, new Headers(request.headers), body, env);
          response.writeHead(result.status, Object.fromEntries(result.headers));
          response.end(await result.text());
          return;
        }
        const handler = path === '/api/pool-history' ? poolHistoryResponse : path === '/api/solana-slot' ? solanaSlotResponse : path === '/api/watchlist' ? watchlistResponse : path === '/api/move-note' ? moveNoteResponse : path === '/api/perps' ? perpsResponse : path === '/api/lp-toolkit' ? lpToolkitResponse : null;
        if (!handler) return next();
        const result = await handler(request.url, env);
        response.writeHead(result.status, Object.fromEntries(result.headers));
        response.end(await result.text());
      });
    },
  }],
  // shadcn components use JSX without importing React.
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: { '@': resolve(import.meta.dirname, 'src') },
  },
  };
});
