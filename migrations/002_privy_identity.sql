-- Paper trades are now owned by a Privy user id (did:privy:...) instead of a Solana wallet address.
-- Rows saved under a wallet address stay in place but are no longer read.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'paper_trade_states' AND column_name = 'wallet') THEN
    ALTER TABLE paper_trade_states RENAME COLUMN wallet TO owner;
  END IF;
END $$;
