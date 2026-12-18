export type PriceSource = "binance" | "coinbase";

export const PRICE_SOURCES: Record<PriceSource, { name: string; quote: string }> = {
  binance: { name: "Binance Spot", quote: "USDC" },
  // Coinbase merged its USDC books into USD, so its markets are ASSET-USD.
  coinbase: { name: "Coinbase Exchange", quote: "USD" },
};

// The pairs Perp Planner offers. Each has a Binance USDC and a Coinbase USD market.
export const RISK_ASSETS = ["SOL", "HYPE", "ZEC", "BTC", "ETH", "SUI"] as const;

export function normalizeAsset(value: unknown): string {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
}

export type FeedConfig = {
  source: PriceSource;
  pair: string;
  url: string;
  subscribe: object | null;
};

export function feedConfig(source: string, asset: string): FeedConfig | null {
  const symbol = normalizeAsset(asset);
  if (!(source in PRICE_SOURCES) || !/^[A-Z0-9]{2,10}$/.test(symbol)) return null;
  if (source === "binance") {
    const pair = `${symbol}USDC`;
    return {
      source,
      pair,
      url: `wss://data-stream.binance.vision/ws/${pair.toLowerCase()}@ticker`,
      subscribe: null,
    };
  }
  const pair = `${symbol}-USD`;
  return {
    source: "coinbase",
    pair,
    url: "wss://ws-feed.exchange.coinbase.com",
    subscribe: { type: "subscribe", product_ids: [pair], channels: ["ticker", "heartbeat"] },
  };
}

export function resolveTradePrices<T extends { entryMode: string; priceMode: string; entry: string; mark: string }>(
  inputs: T,
  livePriceText: string,
): T {
  return {
    ...inputs,
    entry: inputs.entryMode === "live" ? livePriceText : inputs.entry,
    mark: inputs.priceMode === "live" ? livePriceText : inputs.mark,
  };
}

export type PriceMessage =
  | { error: string }
  | { price: number; priceText: string; exchangeTime: number | null; sequence: number | null };

export function parsePriceMessage(config: FeedConfig | null, raw: unknown): PriceMessage | null {
  if (!config) return null;
  let data: Record<string, unknown> | null;
  try {
    data = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  if (config.source === "coinbase" && data.type === "error") {
    return { error: String(data.message || "This market is unavailable on Coinbase.") };
  }
  const payload = (config.source === "binance" ? (data.data as Record<string, unknown>) || data : data) as Record<string, string>;
  const valid =
    config.source === "binance"
      ? payload.e === "24hrTicker" && payload.s === config.pair
      : payload.type === "ticker" && payload.product_id === config.pair;
  if (!valid) return null;
  const value = config.source === "binance" ? payload.c : payload.price;
  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) return null;
  const exchangeTime = config.source === "binance" ? Number(payload.E) : Date.parse(payload.time);
  const sequence = config.source === "coinbase" && payload.sequence != null ? Number(payload.sequence) : NaN;
  return {
    price,
    priceText: String(value),
    exchangeTime: Number.isFinite(exchangeTime) ? exchangeTime : null,
    sequence: Number.isFinite(sequence) ? sequence : null,
  };
}
