-- Paper trades are owned by a Solana wallet address again (Privy sign-in was removed).
-- Rows saved under a Privy user id (did:privy:...) stay in place but are no longer read.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'paper_trade_states' AND column_name = 'owner') THEN
    ALTER TABLE paper_trade_states RENAME COLUMN owner TO wallet;
  END IF;
END $$;
