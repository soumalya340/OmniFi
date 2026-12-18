// Hyperliquid's public info API: perpetual mark prices and candles for the Arena.
// It allows browser requests, so the page talks to it directly.
export const PERPS_URL = "https://api.hyperliquid.xyz/info";

export type PerpQuote = {
  price: number;
  changePct: number;
  funding: number;
  interest: number;
  volume: number;
  maxLeverage: number;
};

// metaAndAssetCtxs: funding is the hourly rate; open interest is in coins.
export function parsePerps(payload: unknown, tokens: readonly string[]): Record<string, PerpQuote> {
  const [meta, contexts] = Array.isArray(payload) ? payload : [];
  if (!Array.isArray(meta?.universe) || !Array.isArray(contexts)) throw new Error("Invalid perps response");
  return Object.fromEntries(
    meta.universe.flatMap((market: { name: string; maxLeverage: number }, i: number) => {
      const ctx = contexts[i];
      const price = Number(ctx?.markPx);
      const previous = Number(ctx?.prevDayPx);
      return tokens.includes(market?.name) && price > 0 && previous > 0
        ? [
            [
              market.name,
              {
                price,
                changePct: (price / previous - 1) * 100,
                funding: Number(ctx.funding) * 100,
                interest: Number(ctx.openInterest) * price,
                volume: Number(ctx.dayNtlVlm),
                maxLeverage: Number(market.maxLeverage),
              },
            ],
          ]
        : [];
    }),
  );
}

export type HlCandle = { time: number; open: number; high: number; low: number; close: number; volume: number };
type HlRow = { t: number | string; T: number | string; o: string; h: string; l: string; c: string; v: string };

/** Closed candles only, so a signal never flips inside an unfinished one. */
export function parseHlCandles(rows: unknown, endTime: number): HlCandle[] {
  if (!Array.isArray(rows)) throw new Error("Invalid candles");
  return (rows as HlRow[])
    .filter((row) => Number(row.T) < endTime)
    .map((row) => ({
      time: Number(row.t),
      open: Number(row.o),
      high: Number(row.h),
      low: Number(row.l),
      close: Number(row.c),
      volume: Number(row.v),
    }))
    .filter((row) => row.open > 0 && row.high > 0 && row.low > 0 && row.close > 0);
}
