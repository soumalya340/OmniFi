import type { HlCandle } from "./hyperliquid.ts";

export type Signal = { name: string; up: boolean; value: string };

/** Five simple checks on the recent closes. They describe the past; they do not predict the next move. */
export function signalsFrom(candles: HlCandle[]): Signal[] {
  const closes = candles.map((row) => row.close);
  if (closes.length < 61) return [];
  const last = closes[closes.length - 1];
  const at = (back: number) => closes[closes.length - back];
  const avg = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const recent = avg(closes.slice(-30));
  const older = avg(closes.slice(-60, -30));
  const change = (last / at(61) - 1) * 100;
  return [
    { name: "price", up: change >= 0, value: `${Math.abs(change).toFixed(2)}% ${change >= 0 ? "up" : "down"}` },
    { name: "trend", up: recent >= older, value: recent >= older ? "rising" : "falling" },
    { name: "average", up: last >= recent, value: last >= recent ? "above avg" : "below avg" },
    { name: "long move", up: last >= at(21), value: last >= at(21) ? "rising" : "falling" },
    { name: "short move", up: last >= at(6), value: last >= at(6) ? "rising" : "falling" },
  ];
}
