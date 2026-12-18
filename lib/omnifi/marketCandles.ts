import { normalizeAsset } from "./priceFeed.ts";

export const CHART_FRAMES = ["1m", "30m", "1h", "4h", "1D"] as const;
export type ChartFrame = (typeof CHART_FRAMES)[number];

export type MarketCandle = { t: number; o: number; h: number; l: number; c: number; v: number };

// Coinbase has no 30m or 4h candles, so those are built from 15m and 1h ones: [granularity seconds, group size].
const COINBASE: Record<ChartFrame, [number, number]> = { "1m": [60, 1], "30m": [900, 2], "1h": [3600, 1], "4h": [3600, 4], "1D": [86400, 1] };
const BINANCE: Record<ChartFrame, string> = { "1m": "1m", "30m": "30m", "1h": "1h", "4h": "4h", "1D": "1d" };
export const TV_INTERVAL: Record<ChartFrame, string> = { "1m": "1", "30m": "30", "1h": "60", "4h": "240", "1D": "D" };

export function chartUrl(source: string, asset: string, frame: ChartFrame): string {
  const base = normalizeAsset(asset);
  if (source === "coinbase") {
    return `https://api.exchange.coinbase.com/products/${base}-USD/candles?granularity=${COINBASE[frame][0]}`;
  }
  return `https://data-api.binance.vision/api/v3/klines?symbol=${base}USDC&interval=${BINANCE[frame]}&limit=150`;
}

export function parseCandles(source: string, frame: ChartFrame, rows: unknown): MarketCandle[] {
  if (!Array.isArray(rows)) throw new Error("Invalid candle response");
  if (source !== "coinbase") {
    return rows.map((r) => ({ t: Number(r[0]), o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })).slice(-150);
  }
  // Coinbase rows are [time, low, high, open, close, volume], newest first.
  const bars = rows.map((r) => ({ t: r[0] * 1000, l: +r[1], h: +r[2], o: +r[3], c: +r[4], v: +r[5] })).reverse();
  const group = COINBASE[frame][1];
  if (group === 1) return bars.slice(-150);
  const out: MarketCandle[] = [];
  for (let i = bars.length % group; i < bars.length; i += group) {
    const part = bars.slice(i, i + group);
    out.push({
      t: part[0].t,
      o: part[0].o,
      c: part[part.length - 1].c,
      h: Math.max(...part.map((b) => b.h)),
      l: Math.min(...part.map((b) => b.l)),
      v: part.reduce((sum, b) => sum + b.v, 0),
    });
  }
  return out.slice(-150);
}
