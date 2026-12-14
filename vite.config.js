import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import { moveNoteResponse } from './server/moveNotes.js';
import { perpsResponse } from './server/perps.js';
import { paperMarketResponse } from './server/coingeckoPaper.js';

export default defineConfig(({ mode }) => ({
  plugins: [tailwindcss(), {
    name: 'local-market-api',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), 'COINGECKO_');
      server.middlewares.use(async (request, response, next) => {
        const path = request.url?.split('?')[0];
        const handler = path === '/api/move-note' ? moveNoteResponse : path === '/api/perps' ? perpsResponse : path === '/api/paper-market' ? paperMarketResponse : null;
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
}));
