// Tokens offered in the Arena, with CoinGecko IDs for move notes and perp comparisons.
export const TOKENS = [
  { id: "SOL", symbol: "◎", name: "Solana", coingeckoId: "solana" },
  { id: "SUI", symbol: "◈", name: "Sui", coingeckoId: "sui" },
  { id: "ETH", symbol: "Ξ", name: "Ethereum", coingeckoId: "ethereum" },
  { id: "BTC", symbol: "₿", name: "Bitcoin", coingeckoId: "bitcoin" },
  { id: "HYPE", symbol: "✦", name: "Hyperliquid", coingeckoId: "hyperliquid" },
  { id: "ZEC", symbol: "ⓩ", name: "Zcash", coingeckoId: "zcash" },
] as const;

export type TokenId = (typeof TOKENS)[number]["id"];
