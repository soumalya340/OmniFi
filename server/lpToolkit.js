const PAGE_LIMIT = 3;

const norm = value => String(value ?? '').trim().toLowerCase();

function matchesToken(token, query) {
  if (!token) return false;
  const { name, symbol, address, coingecko_coin_id: coinId } = token;
  return [name, symbol, coinId].some(value => norm(value) === norm(query)) || norm(address) === norm(query);
}

export function parsePair(input) {
  const pair = String(input ?? '').split('/').map(token => token.trim());
  return pair.length === 2 && pair.every(token => token && token.length <= 64) ? pair : null;
}

export function matchPools(pages, pair) {
  const pools = new Map();
  for (const { data = [], included = [] } of pages) {
    const meta = new Map(included.map(item => [`${item.type}/${item.id}`, item.attributes]));
    for (const pool of data) {
      const { base_token: base, quote_token: quote, dex } = pool.relationships;
      const baseToken = meta.get(`token/${base.data.id}`);
      const quoteToken = meta.get(`token/${quote.data.id}`);
      const [first, second] = pair;
      if (!(matchesToken(baseToken, first) && matchesToken(quoteToken, second))
        && !(matchesToken(baseToken, second) && matchesToken(quoteToken, first))) continue;
      const { address, reserve_in_usd: reserve, volume_usd: volume, name } = pool.attributes;
      pools.set(pool.id, {
        chain: pool.id.slice(0, -(address.length + 1)),
        dex: meta.get(`dex/${dex.data.id}`)?.name ?? dex.data.id,
        pair: name,
        address,
        tvl: reserve == null ? null : Number(reserve),
        volume24h: volume?.h24 == null ? null : Number(volume.h24),
      });
    }
  }
  return [...pools.values()].sort((a, b) => (b.tvl ?? -1) - (a.tvl ?? -1));
}

export function groupByDex(pools) {
  const groups = new Map();
  for (const pool of pools) {
    const key = `${pool.chain}/${pool.dex}`;
    const group = groups.get(key) ?? { chain: pool.chain, dex: pool.dex, pools: 0, tvl: 0, volume24h: 0 };
    group.pools++;
    group.tvl += pool.tvl ?? 0;
    group.volume24h += pool.volume24h ?? 0;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.tvl - a.tvl);
}

export async function lpToolkitResponse(url, env = process.env, fetchImpl = fetch) {
  const pair = parsePair(new URL(url, 'http://localhost').searchParams.get('pair'));
  if (!pair) return Response.json({ error: 'Enter two tokens separated by /, e.g. SOL / USDC' }, { status: 400 });

  const proKey = env.COINGECKO_API_KEY || env.COINGECKO_PRO_API_KEY;
  const demoKey = env.COINGECKO_DEMO_API_KEY;
  const base = proKey ? 'https://pro-api.coingecko.com/api/v3/onchain'
    : demoKey ? 'https://api.coingecko.com/api/v3/onchain' : 'https://api.geckoterminal.com/api/v2';
  const headers = { accept: 'application/json' };
  if (proKey) headers['x-cg-pro-api-key'] = proKey;
  else if (demoKey) headers['x-cg-demo-api-key'] = demoKey;

  const search = async (query, page) => {
    const params = new URLSearchParams({ query, page: String(page), include: 'base_token,quote_token,dex' });
    // The keyless public API allows ~30 calls a minute: retry a 429 once after a pause.
    for (let attempt = 0; ; attempt++) {
      const response = await fetchImpl(`${base}/search/pools?${params}`, { headers, signal: AbortSignal.timeout(10000) });
      if (response.ok) return response.json();
      if (response.status !== 429 || attempt >= 1) throw new Error(String(response.status));
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
  };

  try {
    const pages = [];
    // One request at a time keeps us under the keyless rate limit.
    for (const query of new Set(pair)) {
      for (let page = 1; page <= PAGE_LIMIT; page++) {
        const result = await search(query, page);
        pages.push(result);
        if ((result.data?.length ?? 0) < 20) break;
      }
    }
    const pools = matchPools(pages, pair);
    return Response.json({ pair, dexes: groupByDex(pools), pools }, { headers: { 'Cache-Control': 'public, s-maxage=120' } });
  } catch {
    return Response.json({ error: 'Pool search unavailable. Try again shortly.' }, { status: 502 });
  }
}
