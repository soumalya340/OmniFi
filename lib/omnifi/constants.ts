export const RISK = ["SOL", "HYPE", "ZEC", "BTC", "ETH", "SUI"] as const;
export type RiskSymbol = (typeof RISK)[number];

export const TOKENS = [
  { id: "SOL", symbol: "◎", name: "Solana" },
  { id: "SUI", symbol: "◈", name: "Sui" },
  { id: "ETH", symbol: "Ξ", name: "Ethereum" },
  { id: "BTC", symbol: "₿", name: "Bitcoin" },
  { id: "HYPE", symbol: "✦", name: "Hyperliquid" },
  { id: "ZEC", symbol: "ⓩ", name: "Zcash" },
] as const;
export type TokenId = (typeof TOKENS)[number]["id"];

export const FALLBACK: Record<string, number> = {
  SOL: 132.4,
  HYPE: 28.4,
  ZEC: 412,
  BTC: 96800,
  ETH: 3320,
  SUI: 1.62,
};

export const QUICK_LEV = [2, 5, 10, 20, 50, 100];
export const PRESET_LEV = [2, 3, 5, 8, 10, 12, 15, 20, 25, 50];
export const SCENARIO = [-10, -5, 0, 5, 10];
export const MM = 0.005;
export const SLOT = ["#9887ef", "#00a888", "#d28e05", "#338ced"];
export const QUICK = ["SOL", "USDC", "USDT", "ETH", "WBTC", "JUP", "BONK"];
export const FRAMES = ["1m", "30m", "1h", "4h", "1D"] as const;
export type ChartFrame = (typeof FRAMES)[number];

export const VIEWS = {
  home: "Home",
  connect: "Connect wallet",
  "perp-planner": "Perp Planner",
  arena: "Arena",
  "lp-toolkit": "LP Toolkit",
  watchlist: "Watchlist",
} as const;
export type ViewId = keyof typeof VIEWS;

export const NAV = [
  { href: "/perp-planner", view: "perp-planner", label: "Perp Planner", shortcut: "R" },
  { href: "/arena", view: "arena", label: "Arena", shortcut: "P" },
  { href: "/lp-toolkit", view: "lp-toolkit", label: "LP Toolkit", shortcut: "L" },
  { href: "/watchlist", view: "watchlist", label: "Watchlist", shortcut: "W" },
] as const;

export const SAMPLE_DEX = [
  { dex: "Orca", chain: "solana", pools: 2, tvl: 39.27e6, volume24h: 62.32e6 },
  { dex: "Raydium", chain: "solana", pools: 2, tvl: 27.89e6, volume24h: 53.72e6 },
  { dex: "Meteora", chain: "solana", pools: 1, tvl: 9.84e6, volume24h: 33.1e6 },
  { dex: "Lifinity", chain: "solana", pools: 1, tvl: 0.74e6, volume24h: 1.38e6 },
];

export const SAMPLE_POOLS = [
  {
    pair: "SOL / USDC",
    dex: "Orca",
    chain: "solana",
    tvl: 38.21e6,
    volume24h: 61.4e6,
    fee: 0.04,
    address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
  },
  {
    pair: "SOL / USDC",
    dex: "Raydium",
    chain: "solana",
    tvl: 21.77e6,
    volume24h: 48.92e6,
    fee: 0.05,
    address: "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv",
  },
  {
    pair: "SOL / USDC",
    dex: "Meteora",
    chain: "solana",
    tvl: 9.84e6,
    volume24h: 33.1e6,
    fee: 0.1,
    address: "EWhJZaM3t89x8d8wUJ5WrP1TMW8CBFJuySF837EBD5Wo",
  },
  {
    pair: "SOL / USDC",
    dex: "Raydium",
    chain: "solana",
    tvl: 6.12e6,
    volume24h: 4.8e6,
    fee: 0.25,
    address: "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwkevhFxY",
  },
  {
    pair: "SOL / USDC",
    dex: "Orca",
    chain: "solana",
    tvl: 1.06e6,
    volume24h: 0.92e6,
    fee: 0.3,
    address: "7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm",
  },
  {
    pair: "SOL / USDC",
    dex: "Lifinity",
    chain: "solana",
    tvl: 0.74e6,
    volume24h: 1.38e6,
    fee: 0.2,
    address: "2PoF4gqWg97yjJk276yUYaGVkkASE7tATYpsoLC7Zj7g",
  },
];

export const FUNDING = [
  ["Drift", "SOL-PERP", 0.0031, 1.12, 88400000, 212900000],
  ["Jupiter Perps", "SOL-LONG", 0.0054, 2.31, 61750000, 140200000],
  ["EVEDEX", "SOL-USD", -0.010865, 4.15, 49220000, 57650000],
  ["Nado", "SOL-PERP_USDT0", -0.008741, 5.96, 927370, 29180000],
  ["Helix (Futures)", "SOL/USDC PERP", -0.008455, 0.54, 23010, 159130],
  ["Antarctic", "SOL_USDT", -0.0052, -3.51, 4620000, 6040000],
  ["RISEx", "SOL/USDC", -0.004027, -5.92, 564200, 880170],
] as const;

export const NEWS = [
  {
    time: "22:58",
    source: "cointurk news",
    href: "https://www.coingecko.com/en/coins/solana",
    title:
      "Hyperliquid ETFs attract $548,200 as Ethereum, XRP and Solana funds see $68 million withdrawals",
  },
  {
    time: "22:57",
    source: "crypto briefing",
    href: "https://www.coingecko.com/en/coins/solana",
    title:
      "Solana Foundation releases post-quantum update with quantum-resistant signatures on devnet",
  },
  {
    time: "22:33",
    source: "lookonchain",
    href: "https://www.coingecko.com/en/coins/solana",
    title:
      "Solana announces post-quantum progress: prototype cluster sustains 18,000 TPS",
  },
];

export const LS_PERP = "omnifi-html-perp";
export const LS_PAPER = "omnifi-html-paper";
export const LS_WATCH = "omnifi-html-watch";
export const LS_DEMO = "omnifi-demo-wallet";
export const LS_AFTER_CONNECT = "omnifi-after-connect";
export const LS_SIDE = "omnifi-side";
