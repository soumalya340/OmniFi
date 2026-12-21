// node scripts/sync-rwa.js : collects RWA pools from CoinGecko Pro and saves them to Postgres.
// Needs DATABASE_URL and COINGECKO_API_KEY (or COINGECKO_PRO_API_KEY), from the environment or .env.
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { collect } = require('./rwa.js');

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const key = process.env.COINGECKO_API_KEY || process.env.COINGECKO_PRO_API_KEY;
  if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL');
  if (!key) throw Error('Set COINGECKO_API_KEY or COINGECKO_PRO_API_KEY');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);

  // Same tables as migrations/002_rwa.sql, created here too so a fresh database works.
  const ddl = readFileSync(join(__dirname, '..', 'migrations', '002_rwa.sql'), 'utf8')
    .split(';').map(s => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean);
  for (const statement of ddl) await sql.query(statement);

  const { rwa } = require('./rwa.js');
  const report = await collect(rwa.api(key), { withCategories: true });
  if (!report.pool_count) throw Error('No RWA pools were found, so nothing was saved');

  const started = new Date().toISOString();
  const pools = report.pools.map(p => ({ ...p, rwa_tokens: p.rwa_tokens, categories: p.categories }));
  // One statement per table keeps the sync fast; rows not seen in this run are removed afterwards.
  await sql.transaction([
    sql`INSERT INTO rwa_assets (id, data, synced_at)
        SELECT x.id, x.data, ${started}::timestamptz FROM jsonb_to_recordset(${JSON.stringify(report.rwas.map(a => ({ id: a.id, data: a })))}::jsonb) AS x(id text, data jsonb)
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, synced_at = EXCLUDED.synced_at`,
    sql`DELETE FROM rwa_assets WHERE synced_at < ${started}::timestamptz`,
    sql`INSERT INTO rwa_pools (network, pool_address, name, dex, base_token, quote_token, liquidity_usd, volume_24h_usd,
          pool_fee_percentage, transactions_24h, price_change_24h_pct, rwa_tokens, categories, synced_at)
        SELECT x.network, x.pool_address, x.name, x.dex, x.base_token, x.quote_token, x.liquidity_usd, x.volume_24h_usd,
          x.pool_fee_percentage, x.transactions_24h, x.price_change_24h_pct, x.rwa_tokens, x.categories, ${started}::timestamptz
        FROM jsonb_to_recordset(${JSON.stringify(pools)}::jsonb) AS x(network text, pool_address text, name text, dex text,
          base_token text, quote_token text, liquidity_usd double precision, volume_24h_usd double precision,
          pool_fee_percentage double precision, transactions_24h integer, price_change_24h_pct double precision,
          rwa_tokens jsonb, categories jsonb)
        ON CONFLICT (network, pool_address) DO UPDATE SET name = EXCLUDED.name, dex = EXCLUDED.dex,
          base_token = EXCLUDED.base_token, quote_token = EXCLUDED.quote_token, liquidity_usd = EXCLUDED.liquidity_usd,
          volume_24h_usd = EXCLUDED.volume_24h_usd, pool_fee_percentage = EXCLUDED.pool_fee_percentage,
          transactions_24h = EXCLUDED.transactions_24h, price_change_24h_pct = EXCLUDED.price_change_24h_pct,
          rwa_tokens = EXCLUDED.rwa_tokens, categories = EXCLUDED.categories, synced_at = EXCLUDED.synced_at`,
    sql`DELETE FROM rwa_pools WHERE synced_at < ${started}::timestamptz`,
    sql`INSERT INTO rwa_sync_runs (rwa_count, pool_count, coverage_issues)
        VALUES (${report.rwa_count}, ${report.pool_count}, ${JSON.stringify(report.coverage_issues)}::jsonb)`,
  ]);
  console.error(`Saved ${report.rwa_count} RWAs and ${report.pool_count} pools (${report.coverage_issues.length} coverage issues).`);
}

main().catch(err => { console.error('sync-rwa:', err.cause?.code || err.message); process.exitCode = 1; });
