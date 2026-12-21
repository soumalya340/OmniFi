// Node 20.12+ | node scripts/rwa.js [--list | --id RWA_ID | --categories] > rwa.json
// CoinGecko Pro, checked 2026-12-18: https://docs.coingecko.com/reference/rwas-id
// https://docs.coingecko.com/reference/top-pools-contract-address
// https://docs.coingecko.com/reference/pools-category
const { existsSync } = require('node:fs');
const { setTimeout: wait } = require('node:timers/promises');

const categories = ['tokenized-stocks', 'commodities', 'robinhood-tokenized-securities', 'prestocks'];
const encode = encodeURIComponent;
const normalize = address => /^0x[0-9a-f]+$/i.test(address) ? address.toLowerCase() : address;

function api(key) {
  let next = 0;
  return async path => {
    for (let attempt = 0; ; attempt++) {
      if (next > Date.now()) await wait(next - Date.now());
      next = Date.now() + 250;
      let delay = 2 ** attempt;
      try {
        const res = await fetch('https://pro-api.coingecko.com/api/v3' + path, {
          headers: { 'x-cg-pro-api-key': key },
          redirect: 'error', signal: AbortSignal.timeout(30000)
        });
        if (res.ok) return await res.json();
        await res.body?.cancel();
        delay = Number(res.headers.get('retry-after')) || (res.status === 429 ? 60 : delay);
        throw Object.assign(Error('HTTP ' + res.status + ' on ' + path), { status: res.status });
      } catch (err) {
        if (attempt >= 2 || (err.status && err.status < 500 && err.status !== 429)) throw err;
        await wait(delay * 1000);
      }
    }
  };
}

async function pages(get, path, visit, size) {
  const seen = new Set();
  for (let page = 1; ; page++) {
    const { data, links } = await get(path + (path.includes('?') ? '&' : '?') + 'page=' + page);
    if (!Array.isArray(data)) throw Error('Missing data on page ' + page);
    if (!data.length) return;
    const before = seen.size;
    for (const row of data) {
      if (!row.id) throw Error('Missing ID on page ' + page);
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      visit(row);
    }
    if (seen.size === before) throw Error('Repeated page ' + page);
    if (links && Object.hasOwn(links, 'next') ? !links.next : data.length < size) return;
  }
}

async function collect(get, { id, list, withCategories } = {}) {
  const catalog = await get('/rwas/list');
  if (!Array.isArray(catalog) || !catalog.length) throw Error('Missing RWA list');
  const rwas = id ? catalog.filter(asset => asset.id === id) : catalog;
  if (!rwas.length) throw Error('Unknown RWA ID. Use --list to see available IDs.');
  const report = { source: 'CoinGecko Pro', rwa_count: rwas.length, rwas };
  if (list) return report;

  const networks = new Map(), contracts = new Map(), pools = new Map(), gaps = [];
  await pages(get, '/onchain/networks', row => {
    const platform = row.attributes.coingecko_asset_platform_id;
    if (!platform) return;
    if (!networks.has(platform)) networks.set(platform, new Set());
    networks.get(platform).add(row.id);
  }, 100);
  if (!networks.size) throw Error('Missing network mappings');

  async function check(context, read) {
    try {
      await read();
    } catch (err) {
      if ([401, 429].includes(err.status)) throw err;
      gaps.push({ ...context, error: err.cause?.code || err.message });
    }
  }

  console.error('Looking up tokens for ' + rwas.length + ' RWAs...');
  for (const asset of rwas) {
    await check({ rwa_id: asset.id }, async () => {
      const detail = await get('/rwas/' + encode(asset.id) + '?tokens=true');
      if (!Array.isArray(detail.tokens)) throw Error('Missing tokens');
      asset.tokens = detail.tokens;
      for (const token of asset.tokens) {
        const ref = { rwa_id: asset.id, token_id: token.id };
        const platforms = Object.entries(token.platforms || {});
        if (!platforms.length) gaps.push({ ...ref, error: 'Missing platforms' });
        for (const [platform, address] of platforms) {
          if (!address || !networks.has(platform)) {
            gaps.push({ ...ref, platform, address, error: address ? 'Unknown network' : 'Missing address' });
            continue;
          }
          for (const network of networks.get(platform)) {
            const key = network + ':' + normalize(address);
            if (!contracts.has(key)) contracts.set(key, { network, address, tokens: [], pool_count: 0 });
            contracts.get(key).tokens.push(ref);
          }
        }
      }
    });
  }

  function addPool(row, network) {
    const a = row.attributes;
    if (!network || !a.address) throw Error('Missing pool network or address');
    const key = network + ':' + normalize(a.address);
    if (!pools.has(key)) {
      const related = field => row.relationships?.[field]?.data?.id ?? null;
      pools.set(key, {
        network, pool_address: a.address, name: a.name, dex: related('dex'),
        base_token: related('base_token'), quote_token: related('quote_token'),
        liquidity_usd: a.reserve_in_usd ?? null, volume_24h_usd: a.volume_usd?.h24 ?? null,
        pool_fee_percentage: a.pool_fee_percentage ?? null,
        transactions_24h: a.transactions?.h24 ?? null,
        price_change_24h_pct: a.price_change_percentage?.h24 ?? null,
        rwa_tokens: [], categories: []
      });
    }
    return pools.get(key);
  }

  console.error('Scanning pools for ' + contracts.size + ' contracts...');
  for (const contract of contracts.values()) {
    const { network, address } = contract;
    const path = '/onchain/networks/' + encode(network) + '/tokens/' + encode(address);
    await check({ network, address }, () => pages(get, path + '/pools?include_inactive_source=true', row => {
      const pool = addPool(row, network);
      pool.rwa_tokens.push(...contract.tokens);
      contract.pool_count++;
    }, 20));
  }

  // Category matches alone do not establish that either token is an issued RWA.
  if (withCategories) {
    for (const category of categories) {
      await check({ category }, () => pages(get, '/onchain/categories/' + category + '/pools', row => {
        const suffix = '_' + row.attributes.address;
        if (!row.id.endsWith(suffix)) throw Error('Unexpected pool ID ' + row.id);
        addPool(row, row.id.slice(0, -suffix.length)).categories.push(category);
      }, 20));
    }
  }
  const matches = [...pools.values()].filter(pool => pool.rwa_tokens.length);
  if (withCategories) report.category_only_pools = [...pools.values()].filter(pool => !pool.rwa_tokens.length);
  return {
    ...report, contract_count: contracts.size, contracts: [...contracts.values()],
    pool_count: matches.length, pools: matches, coverage_issues: gaps
  };
}

async function main(args) {
  const [mode, id] = args;
  if (args.length && !(mode === '--id' && args.length === 2 && id) &&
      !(args.length === 1 && ['--list', '--categories'].includes(mode))) {
    throw Error('Usage: node scripts/rwa.js [--list | --id RWA_ID | --categories]');
  }
  if (existsSync('.env')) process.loadEnvFile('.env');
  const key = process.env.COINGECKO_API_KEY || process.env.COINGECKO_PRO_API_KEY;
  if (!key) throw Error('Set COINGECKO_API_KEY or COINGECKO_PRO_API_KEY in your environment or .env');
  const report = await collect(api(key), { id, list: mode === '--list', withCategories: mode === '--categories' });
  report.finished_at = new Date().toISOString();
  console.log(JSON.stringify(report, null, 2));
  if (mode === '--list') return console.error(report.rwa_count + ' RWAs.');
  console.error(report.pool_count + ' pools, ' + report.coverage_issues.length + ' coverage issues.');
  if (report.coverage_issues.length || !report.pool_count) process.exitCode = 2;
}

module.exports = { collect, rwa: { api } };
if (require.main === module) main(process.argv.slice(2)).catch(err => {
  console.error('CoinGecko:', err.cause?.code || err.message);
  process.exitCode = 1;
});
