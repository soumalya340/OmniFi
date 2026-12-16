import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import { moveNoteResponse } from './server/moveNotes.js';
import { perpsResponse } from './server/perps.js';
import { lpToolkitResponse } from './server/lpToolkit.js';
import { watchlistResponse } from './server/watchlist.js';
import { solanaSlotResponse } from './server/solana.js';
import { poolHistoryResponse } from './server/poolHistory.js';
import { paperTradesHttp } from './server/paperTrades.js';

export default defineConfig(({ mode }) => {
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
            } catch {
              response.writeHead(400, { 'content-type': 'application/json' });
              response.end(JSON.stringify({ error: 'Invalid paper trade state.' }));
              return;
            }
          }
          try {
            const result = await paperTradesHttp(request.method, request.headers, body, env);
            response.writeHead(result.status, Object.fromEntries(result.headers));
            response.end(await result.text());
          } catch {
            response.writeHead(502, { 'content-type': 'application/json' });
            response.end(JSON.stringify({ error: 'Could not save paper trades. Try again shortly.' }));
          }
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
