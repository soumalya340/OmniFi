-- Paper trades are owned by a Solana wallet address. The API creates this table on first use,
-- so running this file is optional; it is here for databases that restrict DDL at runtime.
CREATE TABLE IF NOT EXISTS paper_trade_states (
  wallet text PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
