const { createInterface } = require('node:readline/promises');
const { setTimeout: delay } = require('node:timers/promises');
const { resolve } = require('node:path');

try {
  process.loadEnvFile(resolve(__dirname, '../.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const proKey = process.env.COINGECKO_PRO_API_KEY || process.env.COINGECKO_API_KEY;
const demoKey = process.env.COINGECKO_DEMO_API_KEY;
const headers = proKey ? { 'x-cg-pro-api-key': proKey }
  : demoKey ? { 'x-cg-demo-api-key': demoKey } : {};
const baseUrl = proKey ? 'https://pro-api.coingecko.com/api/v3/onchain'
  : demoKey ? 'https://api.coingecko.com/api/v3/onchain'
    : 'https://api.geckoterminal.com/api/v2';

const pageLimit = 10;
const secondsPerDay = 86400;
let nextRequestAt = 0;
const normalize = (value) => String(value ?? '').trim().toLowerCase();

async function searchPools(query, page) {
  const params = new URLSearchParams({
    query, page: String(page), include: 'base_token,quote_token,dex',
  });

  return request('/search/pools', params);
}

async function request(path, params) {
  for (let attempt = 0; ; attempt++) {
    if (!proKey && !demoKey) {
      await delay(Math.max(0, nextRequestAt - Date.now()));
      nextRequestAt = Date.now() + 2200;
    }
    const response = await fetch(`${baseUrl}${path}?${params}`, {
      headers, signal: AbortSignal.timeout(15000),
    });
    if (response.ok) return response.json();
    if (response.status !== 429 || attempt >= 1) {
      throw new Error(`CoinGecko request failed (HTTP ${response.status}) for ${path} (${params}).`);
    }
    const retryAfter = response.headers.get('retry-after');
    const waitMs = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000
      : retryAfter ? Date.parse(retryAfter) - Date.now() : 0;
    await delay(Math.max(2000, waitMs || 0));
  }
}

function matchesToken(token, query) {
  if (!token) return false;
  const { name, symbol, address, coingecko_coin_id: coinId } = token;
  return [name, symbol, coinId].some((value) => normalize(value) === normalize(query))
    || address === query
    || (/^0x[0-9a-f]+$/i.test(query) && normalize(address) === normalize(query));
}

async function findPools(pair) {
  const pools = new Map();
  for (const query of new Set(pair)) {
    for (let page = 1; page <= pageLimit; page++) {
      const { data, included = [] } = await searchPools(query, page);
      const metadata = new Map(included.map((item) => [`${item.type}/${item.id}`, item.attributes]));
      for (const pool of data) {
        const { base_token: base, quote_token: quote, dex } = pool.relationships;
        const baseToken = metadata.get(`token/${base.data.id}`);
        const quoteToken = metadata.get(`token/${quote.data.id}`);
        const [first, second] = pair;
        const direct = matchesToken(baseToken, first) && matchesToken(quoteToken, second);
        const reverse = matchesToken(baseToken, second) && matchesToken(quoteToken, first);
        if (!direct && !reverse) continue;

        const { address, reserve_in_usd: reserve, volume_usd: volume } = pool.attributes;
        const chain = pool.id.slice(0, -(address.length + 1));
        pools.set(pool.id, {
          chain,
          dex: metadata.get(`dex/${dex.data.id}`)?.name ?? dex.data.id,
          pair: pool.attributes.name,
          pool_address: address,
          tvl_usd: reserve == null ? null : Number(reserve),
          volume_24h_usd: volume?.h24 == null ? null : Number(volume.h24),
        });
      }
      if (data.length < 20) break;
    }
  }
  return [...pools.values()].sort((a, b) => (b.tvl_usd ?? -1) - (a.tvl_usd ?? -1));
}

async function addHistoricalVolumes(pools) {
  const todayUtc = Math.floor(Date.now() / 1000 / secondsPerDay) * secondsPerDay;
  const params = new URLSearchParams({
    currency: 'usd', limit: '30', before_timestamp: String(todayUtc - 1),
  });
  let failures = 0;

  for (const pool of pools) {
    pool.volume_7d_usd = null;
    pool.volume_30d_usd = null;
    try {
      const path = `/networks/${encodeURIComponent(pool.chain)}/pools/${encodeURIComponent(pool.pool_address)}/ohlcv/day`;
      const { data } = await request(path, params);
      const candles = data.attributes.ohlcv_list;
      const volumesByDay = new Map(candles.map(([timestamp, , , , , volume]) => [timestamp, volume]));
      for (const days of [7, 30]) {
        let total = 0;
        let hasHistory = false;
        for (let day = 1; day <= days; day++) {
          const volume = volumesByDay.get(todayUtc - day * secondsPerDay);
          if (Number.isFinite(volume)) {
            total += volume;
            hasHistory = true;
          }
        }
        if (hasHistory) pool[`volume_${days}d_usd`] = total;
      }
    } catch (error) {
      failures++;
      console.error(`Volume history unavailable for ${pool.pool_address}: ${error.message}`);
    }
  }

  if (failures) process.exitCode = 2;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Usage: node new/find-pair.js ["TOKEN / TOKEN"] [--json]');
    return;
  }
  const json = args.includes('--json');
  let input = args.filter((arg) => arg !== '--json').join(' ');
  if (!input) {
    const cli = createInterface({ input: process.stdin, output: process.stderr });
    try {
      input = await cli.question('Enter a pair, e.g. WETH/USDC: ');
    } finally {
      cli.close();
    }
  }

  const pair = input.split('/').map((token) => token.trim());
  if (pair.length !== 2 || pair.some((token) => !token)) {
    throw new Error('Enter two token names or symbols separated by /, e.g. Wrapped Ether / USD Coin.');
  }
  const pools = await findPools(pair);
  if (pools.length) {
    console.error(`Fetching daily volume history for ${pools.length} pools…`);
    await addHistoricalVolumes(pools);
  }
  if (json) console.log(JSON.stringify(pools, null, 2));
  else if (pools.length) console.table(pools);
  else console.log('No matching pools found.');
  const venues = new Set(pools.map(({ chain, dex }) => JSON.stringify([chain, dex])));
  console.error(`${pools.length} pools across ${venues.size} chain/DEX combinations in indexed search results.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
