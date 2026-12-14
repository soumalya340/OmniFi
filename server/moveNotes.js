import { coingecko } from './coingecko.js';
import { FLASH_TOKENS } from '../src/flashTrade.js';

const finite = value => value == null || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const safe = value => typeof value === 'string' ? value.slice(0, 500) : '';
export function marketView(coin, now = Date.now()) {
  const oneHour = finite(coin.price_change_percentage_1h_in_currency);
  const day = finite(coin.price_change_percentage_24h_in_currency ?? coin.price_change_percentage_24h);
  const week = finite(coin.price_change_percentage_7d_in_currency);
  const updatedAt = typeof coin.last_updated === 'string' ? Date.parse(coin.last_updated) : NaN;
  const stale = !Number.isFinite(updatedAt) || updatedAt > now || now - updatedAt > 10 * 60_000;
  let state = 'sideways';
  if (stale) state = 'unavailable';
  else if (day == null || oneHour == null) state = 'unavailable';
  else if (day >= 1 && oneHour >= 0.25) state = 'bullish';
  else if (day <= -1 && oneHour <= -0.25) state = 'bearish';
  return { state, stale, oneHour, day, week, updatedAt: Number.isFinite(updatedAt) ? coin.last_updated : null };
}

const cache = new Map();

export async function moveNoteResponse(requestUrl, env = process.env, fetchImpl = fetch) {
  const symbol = new URL(requestUrl, 'http://localhost').searchParams.get('asset')?.toUpperCase();
  if (!/^[A-Z0-9]{2,10}$/.test(symbol || '')) return Response.json({ error: 'Invalid asset' }, { status: 400 });
  try {
    let entry = cache.get(symbol);
    if (!entry || entry.until < Date.now()) {
      entry = { until: Date.now() + 300_000, promise: buildNote(symbol, env, fetchImpl) };
      cache.set(symbol, entry);
    }
    return Response.json(await entry.promise, { headers: { 'Cache-Control': 'public, s-maxage=300' } });
  } catch {
    cache.delete(symbol);
    return Response.json({ error: 'Move data unavailable' }, { status: 502 });
  }
}

async function buildNote(symbol, env, fetchImpl) {
  const get = (path, params = {}) => coingecko(path, params, env, fetchImpl);
  const known = FLASH_TOKENS.find(t => t.id === symbol)?.coingeckoId;
  const candidates = await get('/coins/markets', { vs_currency: 'usd', symbols: symbol.toLowerCase(), price_change_percentage: '1h,24h,7d' });
  const coin = (Array.isArray(candidates) ? candidates : []).find(c => c.symbol?.toUpperCase() === symbol && (!known || c.id === known));
  if (!coin) return { symbol, note: 'CoinGecko has no matching market data for this symbol.', sources: [], marketView: null };
  const view = marketView(coin);
  const change = view.day;
  const source = { label: 'CoinGecko market data', url: `https://www.coingecko.com/en/coins/${encodeURIComponent(coin.id)}` };
  const newsResult = await Promise.allSettled([get('/news', { coin_id: coin.id, type: 'news', per_page: 10 })]);
  const news = (Array.isArray(newsResult[0].value) ? newsResult[0].value : [])
    .filter(item => item.type === 'news' && item.related_coin_ids?.includes(coin.id)
      && /^https:\/\//.test(item.url) && Number.isFinite(Date.parse(item.posted_at))
      && Date.now() - Date.parse(item.posted_at) >= 0 && Date.now() - Date.parse(item.posted_at) <= 48 * 3600_000)
    .slice(0, 3).map(item => ({ title: safe(item.title), source: safe(item.source_name), url: item.url,
      postedAt: item.posted_at }));
  const newsAvailable = newsResult[0].status === 'fulfilled';
  if (change == null) return { symbol, coinId: coin.id, note: 'The 24-hour price change is unavailable.', sources: [source], news, newsAvailable, marketView: view };
  if (Math.abs(change) < 5) return { symbol, coinId: coin.id, change,
    note: `${symbol} moved ${change >= 0 ? '+' : ''}${change.toFixed(1)}% in 24 hours.${news.length ? ' Recent coverage: ' + news[0].title + '.' : ''} No sharp-move explanation is triggered.`,
    sources: [source], news, newsAvailable, marketView: view, checkedAt: new Date().toISOString() };

  const calls = await Promise.allSettled([
    get('/insights', { coin_id: coin.id, per_page: 5 }),
    get(`/coins/${encodeURIComponent(coin.id)}`, { localization: false, tickers: false, market_data: false, community_data: false, developer_data: false }),
    get('/coins/categories'),
    get('/coins/top_gainers_losers', { vs_currency: 'usd', duration: '24h' }),
    get('/onchain/networks/new_pools', { include: 'base_token,quote_token', page: 1 }),
  ]);
  const value = i => calls[i].status === 'fulfilled' ? calls[i].value : null;
  const insight = Array.isArray(value(0)) ? value(0).find(x => x.related_coin_ids?.includes(coin.id) && Date.now() - Date.parse(x.posted_at) < 48 * 3600_000) : null;
  const categories = Array.isArray(value(2)) ? value(2) : [];
  const names = Array.isArray(value(1)?.categories) ? value(1).categories : [];
  const category = categories.filter(x => names.includes(x.name) && finite(x.market_cap_change_24h) != null).sort((a, b) => Math.abs(b.market_cap_change_24h) - Math.abs(a.market_cap_change_24h))[0];
  const leaders = value(3);
  const list = change >= 0 ? leaders?.top_gainers : leaders?.top_losers;
  const leaderboard = Array.isArray(list) ? list.some(x => x.id === coin.id) : false;
  const pools = value(4);
  const tokens = new Map((Array.isArray(pools?.included) ? pools.included : []).filter(x => x.type === 'token').map(x => [x.id, x.attributes?.coingecko_coin_id]));
  const newPools = (Array.isArray(pools?.data) ? pools.data : []).filter(pool => {
    const refs = [pool.relationships?.base_token?.data?.id, pool.relationships?.quote_token?.data?.id];
    return refs.some(id => tokens.get(id) === coin.id);
  }).slice(0, 3).map(pool => ({ name: safe(pool.attributes?.name), network: safe(pool.relationships?.network?.data?.id), address: safe(pool.attributes?.address) }));
  const sources = [source];
  const parts = [`${symbol} ${change >= 0 ? 'rose' : 'fell'} ${Math.abs(change).toFixed(1)}% in 24 hours.`];
  if (insight) {
    parts.push(`CoinGecko Insight: ${safe(insight.title)}${insight.description ? ' — ' + safe(insight.description) : ''}`);
    sources.push({ label: `CoinGecko Insight · ${new Date(insight.posted_at).toLocaleDateString('en-US')}`, url: `https://www.coingecko.com/en/coins/${encodeURIComponent(coin.id)}` });
  }
  if (category) {
    parts.push(`${safe(category.name)} moved ${category.market_cap_change_24h >= 0 ? '+' : ''}${Number(category.market_cap_change_24h).toFixed(1)}% by market cap in 24 hours.`);
    sources.push({ label: `${safe(category.name)} category`, url: `https://www.coingecko.com/en/categories/${encodeURIComponent(category.id)}` });
  }
  if (leaderboard) parts.push(`${symbol} is among CoinGecko's 24-hour top ${change >= 0 ? 'gainers' : 'losers'}.`);
  if (leaderboard) sources.push({ label: 'Top gainers and losers', url: 'https://www.coingecko.com/en/coins/most-volatile' });
  if (newPools.length) {
    parts.push(`${newPools.length} matching new pool${newPools.length === 1 ? ' appears' : 's appear'} in CoinGecko's current sample.`);
    sources.push({ label: 'New pools', url: 'https://www.geckoterminal.com/' });
  }
  if (news.length) parts.push(`Recent coverage: ${news[0].title}. See the linked article for details.`);
  if (!insight) parts.push('No recent coin-specific insight was available. These signals do not establish the cause of the move.');
  return { symbol, coinId: coin.id, change, note: parts.join(' '), sources, newPools, news, newsAvailable, marketView: view, checkedAt: new Date().toISOString() };
}
