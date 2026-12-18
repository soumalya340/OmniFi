"use client";

import { useEffect, useState } from "react";
import { PERPS_URL, parseHlCandles, type HlCandle } from "./hyperliquid.ts";

export type HlFrame = "1m" | "30m" | "1h";
const MINUTES: Record<HlFrame, number> = { "1m": 1, "30m": 30, "1h": 60 };

type Loaded = { key: string; candles: HlCandle[]; error: boolean };

/** Hyperliquid trade candles for one asset and timeframe, refreshed every 30 seconds while enabled. */
export function useHlCandles(asset: string, frame: HlFrame, enabled: boolean) {
  const key = `${asset}-${frame}`;
  const [state, setState] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = async () => {
      const endTime = Date.now();
      try {
        const response = await fetch(PERPS_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            type: "candleSnapshot",
            req: { coin: asset, interval: frame, startTime: endTime - 120 * MINUTES[frame] * 60_000, endTime },
          }),
        });
        if (!response.ok) throw new Error("Candles unavailable");
        const candles = parseHlCandles(await response.json(), endTime);
        if (active) setState({ key, candles, error: false });
      } catch {
        if (active) setState((previous) => ({ key, candles: previous?.key === key ? previous.candles : [], error: true }));
      }
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [asset, frame, enabled, key]);

  return state?.key === key ? state : { key, candles: [] as HlCandle[], error: false };
}
