import { TOKENS } from '../src/tokens.js';

const BASE = 'https://api.jup.ag/prediction/v1';
const MARKET_ID = /^POLY-\d+-\d+$/;
const ROUND_ASSETS = TOKENS.filter(token => ['BTC', 'ETH', 'SOL', 'HYPE'].includes(token.id));

function usd(micro) {
  const value = Number(micro) / 1e6;
  return Number.isFinite(value) && value > 0 ? value : null;
}

function side(market) {
  return { marketId: market.marketId, buy: usd(market.pricing?.buyYesPriceUsd), sell: usd(market.pricing?.sellYesPriceUsd) };
}

export function normalizeRound(event) {
  const title = event?.metadata?.title ?? '';
  const token = ROUND_ASSETS.find(item => title.startsWith(`${item.name} Up or Down`));
  const minutes = event?.tags?.includes('5m') ? 5 : event?.tags?.includes('15m') ? 15 : null;
  const markets = Array.isArray(event?.markets) ? event.markets : [];
  const up = markets.find(market => market.title === 'Up');
  const down = markets.find(market => market.title === 'Down');
  const startsAt = Number(event?.beginAt) * 1000;
  const endsAt = Number(up?.closeTime) * 1000;
  if (!token || !minutes || !up || !down || !Number.isFinite(startsAt) || !Number.isFinite(endsAt)) return null;
  return { eventId: event.eventId, asset: token.id, minutes, title, startsAt, endsAt,
    open: up.status === 'open' && down.status === 'open', up: side(up), down: side(down) };
}

async function jupiter(path, env, fetchImpl) {
  const headers = env.JUPITER_API_KEY ? { 'x-api-key': env.JUPITER_API_KEY } : {};
  const response = await fetchImpl(`${BASE}${path}`, { headers });
  if (!response.ok) throw Object.assign(new Error('Upstream error'), { status: response.status });
  return response.json();
}

async function fetchEventList(env, fetchImpl) {
  const events = [];
  for (let page = 0, start = 0; page < 5; page++, start += 20) {
    const params = new URLSearchParams({ provider: 'polymarket', category: 'crypto', filter: 'live', includeMarkets: 'true', start: String(start), end: String(start + 20) });
    const data = await jupiter(`/events?${params}`, env, fetchImpl);
    events.push(...(data?.data ?? []));
    if (!data?.pagination?.hasNext) break;
  }
  return events;
}

// One shared copy of the live event list serves every asset and length. After an upstream
// error, the last good list is served (its fetchedAt shows its age) and Jupiter is left
// alone for 15 seconds, so a rate limit is not hit again on the next poll.
let list = null;
let lastGood = null;
let failure = null;

function liveEvents(env, fetchImpl, clock) {
  const now = clock();
  if (list && list.until > now) return list.promise;
  if (failure && failure.until > now) return lastGood ? Promise.resolve(lastGood) : Promise.reject(failure.error);
  const promise = fetchEventList(env, fetchImpl).then(events => (lastGood = { events, fetchedAt: now }), error => {
    failure = { until: now + 15_000, error };
    list = null;
    if (lastGood) return lastGood;
    throw error;
  });
  list = { until: now + 5_000, promise };
  return promise;
}

async function liveRound(asset, minutes, env, fetchImpl, clock) {
  const { events, fetchedAt } = await liveEvents(env, fetchImpl, clock);
  const now = clock();
  const rounds = events.map(normalizeRound).filter(round => round?.asset === asset && round.minutes === minutes && round.endsAt > now);
  rounds.sort((a, b) => a.endsAt - b.endsAt);
  return { round: rounds[0] ? { ...rounds[0], fetchedAt, ageMs: now - fetchedAt } : null };
}

async function marketResults(ids, env, fetchImpl) {
  const markets = await Promise.all(ids.map(id => jupiter(`/markets/${encodeURIComponent(id)}`, env, fetchImpl)));
  return { markets: markets.map((market, index) => ({ marketId: ids[index], status: market?.status ?? null, result: market?.result ?? null })) };
}

const cache = new Map();

export function clearRoundsCache() {
  cache.clear();
  list = lastGood = failure = null;
}

export async function roundsResponse(requestUrl, env = process.env, fetchImpl = fetch, clock = Date.now) {
  const params = new URL(requestUrl, 'http://localhost').searchParams;
  const asset = params.get('asset');
  const minutes = Number(params.get('minutes'));
  const ids = params.get('markets')?.split(',') ?? null;
  let load;
  let key = null;
  if (ids) {
    if (ids.length < 1 || ids.length > 2 || !ids.every(id => MARKET_ID.test(id))) return Response.json({ error: 'Invalid markets' }, { status: 400 });
    key = `markets:${ids.join(',')}`;
    load = () => marketResults(ids, env, fetchImpl);
  } else {
    if (!ROUND_ASSETS.some(token => token.id === asset) || ![5, 15].includes(minutes)) return Response.json({ error: 'Invalid round' }, { status: 400 });
  }
  try {
    if (!ids) return Response.json(await liveRound(asset, minutes, env, fetchImpl, clock), { headers: { 'Cache-Control': 'no-store' } });
    let entry = cache.get(key);
    if (!entry || entry.until <= Date.now()) {
      if (cache.size >= 100) cache.delete(cache.keys().next().value);
      entry = { until: Date.now() + 5_000, data: load() };
      cache.set(key, entry);
    }
    return Response.json(await entry.data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (key) cache.delete(key);
    const busy = error.status === 429;
    return Response.json({ error: busy ? 'Prediction markets are busy. Try again shortly.' : 'Prediction markets are unavailable.' }, { status: busy ? 503 : 502 });
  }
}
