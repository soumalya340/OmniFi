import { coingecko } from './coingecko.js';
import { FLASH_TOKENS } from '../src/flashTrade.js';

const COINS = Object.fromEntries(FLASH_TOKENS.map(token => [token.id, token.coingeckoId]));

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
    if (url.searchParams.get('type') === 'strategy') {
      const token = url.searchParams.get('token');
      if (!Object.hasOwn(COINS, token)) throw new RangeError('Unknown paper market');
      const rows = await coingecko(`/coins/${COINS[token]}/ohlc`, { vs_currency: 'usd', days: 30 }, env, fetchImpl);
      if (!Array.isArray(rows)) throw new Error('CoinGecko candles are unavailable');
      const candles = rows.map(([time, , high, low, close]) => ({ time, high, low, close }));
      return Response.json({ candles }, { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=60' } });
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
