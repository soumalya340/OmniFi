import { normalizeAsset } from "./priceFeed.ts";

const EXCHANGES: Record<string, string> = { binance: "BINANCE", coinbase: "COINBASE" };

// Binance quotes these assets in USDC; Coinbase only in USD.
export function tradingViewSymbol(source: string, asset: string, quote = source === "coinbase" ? "USD" : "USDC"): string | null {
  const exchange = EXCHANGES[source];
  const base = normalizeAsset(asset);
  return exchange && /^[A-Z0-9]{2,10}$/.test(base) && ["USDC", "USDT", "USD"].includes(quote)
    ? `${exchange}:${base}${quote}`
    : null;
}

export function tradingViewChartUrl(symbol: string): string {
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`;
}
