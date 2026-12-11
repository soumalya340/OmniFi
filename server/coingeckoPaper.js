import { FLASH_TOKENS } from '../src/flashTrade.js';

const COINS = Object.fromEntries(FLASH_TOKENS.map(token => [token.id, token.coingeckoId]));

async function coingecko(path, params, env, fetchImpl) {
  const proKey = env.COINGECKO_API_KEY;
  const demoKey = env.COINGECKO_DEMO_API_KEY;
  const base = proKey ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
  const url = new URL(base + path);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  const headers = { accept: 'application/json' };
  if (proKey) headers['x-cg-pro-api-key'] = proKey;
  else if (demoKey) headers['x-cg-demo-api-key'] = demoKey;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(7000) });
    if (response.ok) return response.json();
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      continue;
    }
    const error = new Error(`CoinGecko request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
}

export async function getPaperQuotes(env = process.env, fetchImpl = fetch) {
  const payload = await coingecko('/simple/price', {
    ids: Object.values(COINS).join(','), vs_currencies: 'usd', include_last_updated_at: true, precision: 'full',
  }, env, fetchImpl);
  const quotes = FLASH_TOKENS.flatMap(token => {
    const row = payload?.[token.coingeckoId];
    const price = Number(row?.usd);
    const at = Number(row?.last_updated_at) * 1000;
    return Number.isFinite(price) && price > 0 && Number.isFinite(at) && at > 0 ? [{ token: token.id, price, at }] : [];
  });
  if (quotes.length === 0) throw new Error('CoinGecko prices are unavailable');
  return quotes;
}

export async function getPaperHistory(token, env = process.env, fetchImpl = fetch) {
  const coinId = COINS[token];
  if (!coinId) throw new RangeError('Unknown paper market');
  const payload = await coingecko(`/coins/${coinId}/market_chart`, {
    vs_currency: 'usd', days: 1, precision: 'full',
  }, env, fetchImpl);
  const candles = Array.isArray(payload?.prices) ? payload.prices.flatMap(row => {
    const time = Number(row?.[0]);
    const price = Number(row?.[1]);
    return Number.isFinite(time) && Number.isFinite(price) && price > 0 ? [{ time, price }] : [];
  }).slice(-60) : [];
  if (candles.length < 2) throw new Error('CoinGecko chart data is unavailable');
  return candles;
}

export async function paperMarketResponse(requestUrl, env = process.env, fetchImpl = fetch) {
  const url = new URL(requestUrl, 'http://localhost');
  try {
    if (url.searchParams.get('type') === 'quotes') {
      const quotes = await getPaperQuotes(env, fetchImpl);
      return Response.json({ quotes }, { headers: { 'Cache-Control': 'public, s-maxage=25, stale-while-revalidate=25' } });
    }
    if (url.searchParams.get('type') === 'history') {
      const token = url.searchParams.get('token');
      const candles = await getPaperHistory(token, env, fetchImpl);
      return Response.json({ candles }, { headers: { 'Cache-Control': 'public, s-maxage=240, stale-while-revalidate=60' } });
    }
    return Response.json({ error: 'Unknown paper market request' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message || 'CoinGecko request failed' }, { status: error instanceof RangeError ? 400 : error.status === 429 ? 429 : 502 });
  }
}
