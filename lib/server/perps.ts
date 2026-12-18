import { TOKENS } from "../omnifi/tokens.ts";
import { coingecko } from "./coingecko.ts";
import type { Env, FetchImpl, Json } from "./types.ts";

// Reviewed against https://www.coingecko.com/en/exchanges/derivatives/decentralized
// Match products by ID so a venue's centralized order book cannot inherit its DEX listing.
const dexIds = new Set([
  "aevo", "alphax-futures", "antarctic", "apex-omni", "arcus-futures", "aster",
  "bbx", "bulk", "decibel", "derive-futures", "deriw", "dipcoin-futures",
  "dydx_chain", "edgex", "evedex", "extended", "gate-perp-dex",
  "gmx-perpetuals-v2-arbitrum", "gmx-perpetuals-v2-avalanche", "gmx-perpetuals-v2-solana",
  "grvt_futures", "gtrade-arbitrum", "gtrade-base", "gtrade-polygon", "hyperliquid",
  "injective_futures", "io-trader", "katana-perps", "lighter", "nado", "niza-fun-futures",
  "ondo-perps", "orderly_network_derivatives_evm", "pacifica", "paradex", "phoenix",
  "polymarket-perps", "risex", "robinhood-chain-lighter-futures", "sodex-futures",
  "storm-trade", "strike-finance", "synfutures", "synthetix-perps", "turboflow",
  "variational-omni", "xox",
]);

export type PerpRow = {
  id: string;
  venue: string;
  contract: string;
  funding: number | null;
  basis: number | null;
  interest: number | null;
  volume: number | null;
  traded: number | null;
};
export type PerpsResult = { coin: string | null; rows: PerpRow[]; partial?: boolean };

function numeric(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

async function markets(asset: string, env: Env, fetchImpl: FetchImpl): Promise<PerpsResult> {
  const get = (path: string, params: Record<string, string | number | boolean>) =>
    coingecko(path, params, env, fetchImpl);
  let coin: string | undefined = TOKENS.find((token) => token.id === asset)?.coingeckoId;
  if (!coin) {
    const matches = await get("/coins/markets", { vs_currency: "usd", symbols: asset.toLowerCase() });
    coin = matches.find((item: Json) => item.symbol?.toUpperCase() === asset)?.id;
    if (!coin) return { rows: [], coin: null };
  }

  const rows = new Map<string, PerpRow>();
  const limit = 250;
  for (let page = 1; page <= 4; page++) {
    const data = await get("/derivatives", {
      coin_ids: coin,
      exchange_ids: [...dexIds].join(","),
      contract_type: "perpetual",
      page,
      per_page: limit,
    });
    if (!Array.isArray(data)) throw new Error("Missing derivatives");
    for (const t of data) {
      if (t?.contract_type !== "perpetual" || !t.market || !t.symbol) continue;
      if (!dexIds.has(t.exchange_id)) continue;
      if (t.coin_id ? t.coin_id !== coin : t.index_id !== asset) continue;
      const id = JSON.stringify([t.exchange_id, t.symbol]);
      rows.set(id, {
        id,
        venue: t.market,
        contract: t.symbol,
        funding: numeric(t.funding_rate),
        basis: numeric(t.basis),
        interest: numeric(t.open_interest),
        volume: numeric(t.volume_24h),
        traded: numeric(t.last_traded_at),
      });
    }
    if (data.length < limit) return { coin, rows: [...rows.values()] };
  }
  return { coin, rows: [...rows.values()], partial: true };
}

const cache = new Map<string, { until: number; data: Promise<PerpsResult> }>();

export async function perpsResponse(
  requestUrl: string,
  env: Env = process.env,
  fetchImpl: FetchImpl = fetch,
): Promise<Response> {
  const asset = new URL(requestUrl, "http://localhost").searchParams.get("asset");
  if (!asset || !/^[A-Z0-9]{2,10}$/.test(asset)) return Response.json({ error: "Invalid asset" }, { status: 400 });
  try {
    let entry = cache.get(asset);
    if (!entry || entry.until <= Date.now()) {
      if (cache.size >= 100) cache.delete(cache.keys().next().value as string);
      entry = { until: Date.now() + 60_000, data: markets(asset, env, fetchImpl) };
      cache.set(asset, entry);
    }
    const result = await entry.data;
    return Response.json(result, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (error) {
    cache.delete(asset);
    const limited = (error as { status?: number }).status === 429;
    return Response.json(
      { error: limited ? "CoinGecko rate limit reached. Try again shortly." : "CoinGecko perpetual markets unavailable." },
      { status: limited ? 429 : 502 },
    );
  }
}
