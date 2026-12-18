"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PERPS_URL, parsePerps, type PerpQuote } from "./hyperliquid.ts";
import { TOKENS } from "./tokens.ts";

export type MarketQuote = PerpQuote & { receivedAt: number };
type Market = { quotes: Record<string, MarketQuote>; error: boolean; latency: number | null; loaded: boolean };

const IDS = TOKENS.map((token) => token.id);
const EMPTY: Market = { quotes: {}, error: false, latency: null, loaded: false };
const MarketCtx = createContext<Market>(EMPTY);

/** Hyperliquid perpetual marks, refreshed every 15 seconds while an app page (not the landing page) is open. */
export function MarketProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const active = path !== "/" && !path.startsWith("/connect");
  const [market, setMarket] = useState<Market>(EMPTY);

  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = async () => {
      const started = performance.now();
      try {
        const response = await fetch(PERPS_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: '{"type":"metaAndAssetCtxs"}',
        });
        if (!response.ok) throw new Error("Market data unavailable");
        const rows = parsePerps(await response.json(), IDS);
        const receivedAt = Date.now();
        if (live) {
          setMarket({
            quotes: Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, { ...row, receivedAt }])),
            error: false,
            latency: Math.round(performance.now() - started),
            loaded: true,
          });
        }
      } catch {
        if (live) setMarket((previous) => ({ ...previous, error: true, loaded: true }));
      }
    };
    load();
    const timer = setInterval(load, 15_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [active]);

  const value = useMemo(() => market, [market]);
  return <MarketCtx.Provider value={value}>{children}</MarketCtx.Provider>;
}

export const useMarket = () => useContext(MarketCtx);
