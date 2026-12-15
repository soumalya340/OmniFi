CREATE TABLE IF NOT EXISTS paper_trade_states (
  wallet text PRIMARY KEY,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
