import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import { paperMarketResponse } from './server/coingeckoPaper.js';

export default defineConfig(({ mode }) => ({
  plugins: [tailwindcss(), {
    name: 'local-paper-market-api',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), 'COINGECKO_');
      server.middlewares.use(async (request, response, next) => {
        if (!request.url?.startsWith('/api/paper-market')) return next();
        const result = await paperMarketResponse(request.url, env);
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
