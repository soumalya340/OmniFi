-- Real-world-asset (RWA) pools for the LP Toolkit. Filled by `npm run sync:rwa`, read by /api/rwa.
-- Run this once on the database; the sync script also creates the tables if they are missing.
CREATE TABLE IF NOT EXISTS rwa_assets (
  id text PRIMARY KEY,
  data jsonb NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rwa_pools (
  network text NOT NULL,
  pool_address text NOT NULL,
  name text,
  dex text,
  base_token text,
  quote_token text,
  liquidity_usd double precision,
  volume_24h_usd double precision,
  pool_fee_percentage double precision,
  transactions_24h integer,
  price_change_24h_pct double precision,
  rwa_tokens jsonb NOT NULL DEFAULT '[]',
  categories jsonb NOT NULL DEFAULT '[]',
  synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (network, pool_address)
);
CREATE INDEX IF NOT EXISTS rwa_pools_liquidity_idx ON rwa_pools (liquidity_usd DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS rwa_sync_runs (
  id bigserial PRIMARY KEY,
  finished_at timestamptz NOT NULL DEFAULT now(),
  rwa_count integer NOT NULL,
  pool_count integer NOT NULL,
  coverage_issues jsonb NOT NULL DEFAULT '[]'
);
