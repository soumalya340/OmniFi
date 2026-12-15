import { onchain } from './coingecko.js';
import { parsePoolList } from './watchlist.js';

const cache = new Map();
const number = value => Number.isFinite(Number(value)) ? Number(value) : null;

// 30 days of hourly candles for one pool: price of the base token in the quote token
// (what a concentrated-liquidity range is set on), USD marks for both tokens, and USD volume.
export function mergeCandles(usdList, tokenList) {
  const tokenByTime = new Map(tokenList.map(row => [row[0], row]));
  const candles = [];
  for (const row of usdList) {
    const rel = tokenByTime.get(row[0]);
    const [t, , , , closeUsd, volumeUsd] = row.map(number);
    const [, open, high, low, close] = (rel ?? []).map(number);
    if (!rel || !(close > 0) || !(closeUsd > 0) || !(low > 0) || !(high >= low)) continue;
    candles.push({ t: t * 1000, open, high, low, close, baseUsd: closeUsd, quoteUsd: closeUsd / close, volumeUsd: volumeUsd ?? 0 });
  }
  return candles.sort((a, b) => a.t - b.t);
}

const token = meta => meta ? { symbol: meta.symbol ?? '?', name: meta.name ?? null, address: meta.address ?? null } : null;

export async function poolHistoryResponse(url, env = process.env, fetchImpl = fetch) {
  const pools = parsePoolList(new URL(url, 'http://localhost').searchParams.get('pool'));
  if (!pools || pools.length !== 1) return Response.json({ error: 'Send one pool as network:address' }, { status: 400 });
  const { network, address } = pools[0];
  const key = `${network}:${address}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return Response.json(hit.body);
  try {
    const path = `/networks/${network}/pools/${encodeURIComponent(address)}/ohlcv/hour`;
    // One after the other: the keyless API allows about 30 calls a minute.
    const usd = await onchain(path, { aggregate: 1, limit: 720, currency: 'usd' }, env, fetchImpl);
    const rel = await onchain(path, { aggregate: 1, limit: 720, currency: 'token' }, env, fetchImpl);
    const candles = mergeCandles(usd.data?.attributes?.ohlcv_list ?? [], rel.data?.attributes?.ohlcv_list ?? []);
    const body = { network, address, base: token(usd.meta?.base), quote: token(usd.meta?.quote), candles, checkedAt: Date.now() };
    cache.set(key, { body, expires: Date.now() + 10 * 60_000 });
    return Response.json(body);
  } catch (error) {
    return Response.json({ error: error.status === 404 ? 'No price history for this pool.' : 'Price history is unavailable right now. Try again shortly.' }, { status: 502 });
  }
}
