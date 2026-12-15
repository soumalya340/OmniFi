import { LP_PAIRS } from '../src/lp.js';
import { coingecko } from './coingecko.js';
import { mintCheck, raydiumPools, walletPositions } from './lpWallet.js';

const HOUR = 3600;
const mint = row => row?.data?.id?.replace(/^solana_/, '');

export function matchingPools(data, pair) {
  return data.flatMap(({ attributes: a, relationships: r }) => {
    const base = mint(r.base_token);
    const quote = mint(r.quote_token);
    if (![base, quote].includes(pair.baseMint) || ![base, quote].includes(pair.quoteMint)) return [];
    return [{ address: a.address, dex: r.dex.data.id, volume: Number(a.volume_usd?.h24),
      tvl: Number(a.reserve_in_usd), price: Number(base === pair.baseMint ? a.base_token_price_usd : a.quote_token_price_usd) }];
  });
}

export async function poolHistory(load, address, pair, now = Date.now()) {
  // 90 days plus a starting close. Never use the still-open candle.
  const end = Math.floor(now / (HOUR * 1000)) * HOUR;
  let before = end;
  const bars = new Map();
  for (let page = 0; page < 3; page++) {
    const result = await load(`pools/${address}/ohlcv/hour`, {
      token: pair.baseMint, currency: 'usd', aggregate: 1, include_empty_intervals: true,
      limit: 1000, before_timestamp: before,
    });
    const rows = result.attributes.ohlcv_list;
    for (const [time, , , , close, volume] of rows) {
      if (time < end && time >= end - 2161 * HOUR && Number.isFinite(close) && close > 0 && Number.isFinite(volume) && volume >= 0)
        bars.set(time, { time: time * 1000, close, volume });
    }
    if (rows.length < 1000) break;
    before = Math.min(...rows.map(row => row[0]));
  }
  return [...bars.values()].sort((a, b) => a.time - b.time);
}

export function swaps(data, pair) {
  return data.flatMap(({ attributes: a }) => {
    const buy = a.to_token_address === pair.baseMint;
    const amount = Number(buy ? a.to_token_amount : a.from_token_amount);
    const value = Number(buy ? a.from_token_amount : a.to_token_amount);
    const time = Date.parse(a.block_timestamp);
    if (a.is_anomalous || !Number.isFinite(time) || !(amount > 0 && value > 0)) return [];
    return [{ time, buy, value, price: value / amount }];
  });
}

export async function lpResponse(url, env = process.env, fetchImpl = fetch) {
  const { type, pair: id, address } = Object.fromEntries(new URL(url, 'http://localhost').searchParams);
  const pair = LP_PAIRS.find(p => p.id === id);
  if (!pair || !['pools', 'history', 'flow', 'wallet', 'raydium', 'risk'].includes(type)
      || (['history','flow','wallet'].includes(type) && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address || '')))
    return Response.json({ error: 'Invalid pair or address' }, { status: 400 });
  const load = async (path, params) => {
    const network = '/networks/solana/' + path;
    if (env.COINGECKO_API_KEY || env.COINGECKO_PRO_API_KEY || env.COINGECKO_DEMO_API_KEY) {
      return (await coingecko('/onchain' + network, params, env, fetchImpl)).data;
    }
    const r = await fetchImpl('https://api.geckoterminal.com/api/v2' + network + '?' + new URLSearchParams(params),
      { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw Error();
    return (await r.json()).data;
  };
  try {
    if (type === 'wallet') {
      const positions = await walletPositions(address, env, fetchImpl);
      return Response.json(positions, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    let data;
    if (type === 'risk') data = await mintCheck(pair, env, fetchImpl);
    if (type === 'raydium') data = await raydiumPools(pair, env, fetchImpl);
    if (type === 'history') data = await poolHistory(load, address, pair);
    if (type === 'pools') data = matchingPools(await load(`tokens/${pair.baseMint}/pools`, { include: 'dex' }), pair);
    if (type === 'flow') data = swaps(await load(`pools/${address}/trades`, {}), pair);
    return Response.json(data, { headers: { 'Cache-Control': `public, s-maxage=${type === 'history' ? 900 : 60}` } });
  } catch {
    return Response.json({ error: 'LP data unavailable' }, { status: 502 });
  }
}
