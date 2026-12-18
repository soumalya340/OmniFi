import { createClient } from "@solana/kit";
import { walletWithoutSigner } from "@solana/kit-plugin-wallet";

// Connection only: OmniFi reads the address and never asks the wallet to sign.
// The chosen wallet is remembered in localStorage and reconnected silently on the next visit.
export const walletClient = createClient().use(
  walletWithoutSigner({ chain: "solana:mainnet", storageKey: "omnifi:wallet" }),
);

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
