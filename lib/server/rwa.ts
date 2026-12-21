import { neon } from "@neondatabase/serverless";
import { onchain } from "./coingecko.ts";
import { parsePool } from "./watchlist.ts";
import type { Env, FetchImpl } from "./types.ts";

export type RwaPool = {
  network: string;
  address: string;
  name: string;
  dex: string | null;
  liquidity: number | null;
  volume24h: number | null;
  fee: number | null;
  trades24h: number | null;
  priceChange24h: number | null;
  tokens: string[];
  categories: string[];
};

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** A saved row as the page uses it; the RWA tokens are reduced to their distinct ids. */
export function shapePool(row: Row): RwaPool {
  const tokens = Array.isArray(row.rwa_tokens) ? row.rwa_tokens.map((t) => (t as { token_id?: unknown })?.token_id).filter((x): x is string => typeof x === "string") : [];
  return {
    network: String(row.network),
    address: String(row.pool_address),
    name: typeof row.name === "string" ? row.name : String(row.pool_address),
    dex: typeof row.dex === "string" ? row.dex : null,
    liquidity: num(row.liquidity_usd),
    volume24h: num(row.volume_24h_usd),
    fee: num(row.pool_fee_percentage),
    trades24h: num(row.transactions_24h),
    priceChange24h: num(row.price_change_24h_pct),
    tokens: [...new Set(tokens)],
    categories: strings(row.categories),
  };
}

// Fixed pool addresses avoid matching unrelated tokens with the same ticker.
const FEATURED = [
  { network: "solana", address: "9p7abUFv31ycgu9kckvnoqMMvBy67dqTDM2m6HP9xokN", name: "TSLAx / USDC", asset: "Tesla" },
  { network: "solana", address: "6R4r93V5fcMzc13CL2enEepDSYcr4Qx3ptZBDwudTXCo", name: "NVDAx / USDC", asset: "NVIDIA" },
  { network: "solana", address: "6truu3rZuiB9rKQg4VYC3Dt3QwV7DgwGqXrYUcrvnDDE", name: "SPYx / USDC", asset: "S&P 500" },
  { network: "eth", address: "0xa91f80380d9cc9c86eb98d2965a0ded9e2000791", name: "XAUt / USDT", asset: "Tether Gold" },
  { network: "eth", address: "0xdbe13620d383f286cf298998e27520c51234f334", name: "PAXG / USDC", asset: "Pax Gold" },
];

async function featuredPools(network: string, q: string, env: Env, fetchImpl: FetchImpl) {
  const networks = [...new Set(FEATURED.map((pool) => pool.network))];
  const pools: RwaPool[] = FEATURED.filter((pool) =>
    (!network || network === pool.network) && `${pool.name} ${pool.asset}`.toLowerCase().includes(q)
  ).map(({ network, address, name, asset }) => ({
    network, address, name, categories: [asset], tokens: [], dex: null,
    liquidity: null, volume24h: null, trades24h: null, fee: null, priceChange24h: null,
  }));

  await Promise.all(networks.map(async (chain) => {
    const group = pools.filter((pool) => pool.network === chain);
    if (!group.length) return;
    const addresses = group.map((pool) => pool.address).join(",");
    try {
      const result = await onchain(`/networks/${chain}/pools/multi/${addresses}`, {}, env, fetchImpl);
      for (const item of result.data ?? []) {
        const quote = parsePool(item, new Map(), chain);
        const pool = group.find((entry) => entry.address === quote.address);
        if (!pool) continue;
        pool.dex = quote.dex;
        pool.liquidity = quote.tvl;
        pool.volume24h = quote.volume.h24;
        pool.trades24h = quote.trades24h;
        pool.fee = quote.fee;
        pool.priceChange24h = quote.priceChange24h;
      }
    } catch {
      // Keep the pool links available when a network's quotes are unavailable.
    }
  }));
  pools.sort((a, b) => (b.liquidity ?? -1) - (a.liquidity ?? -1));
  return Response.json({ pools, networks, syncedAt: null, featured: true }, {
    headers: { "Cache-Control": "public, max-age=60" },
  });
}

/** The RWA pools saved by `npm run sync:rwa`, biggest liquidity first. */
export async function rwaResponse(requestUrl: string, env: Env = process.env, fetchImpl: FetchImpl = fetch): Promise<Response> {
  const params = new URL(requestUrl).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 60).toLowerCase();
  const network = (params.get("network") ?? "").trim().slice(0, 40);
  if (!env.DATABASE_URL) return featuredPools(network, q, env, fetchImpl);
  try {
    const sql = neon(env.DATABASE_URL);
    const rows = await sql`SELECT * FROM rwa_pools
      WHERE (${network} = '' OR network = ${network})
        AND (${q} = '' OR lower(name) LIKE ${"%" + q.replace(/[\\%_]/g, "\\$&") + "%"})
      ORDER BY liquidity_usd DESC NULLS LAST LIMIT 200`;
    const networks = await sql`SELECT DISTINCT network FROM rwa_pools ORDER BY network`;
    const run = await sql`SELECT finished_at, rwa_count FROM rwa_sync_runs ORDER BY id DESC LIMIT 1`;
    if (!networks.length) return featuredPools(network, q, env, fetchImpl);
    return Response.json(
      {
        pools: rows.map(shapePool),
        networks: networks.map((r) => String(r.network)),
        syncedAt: run[0] ? new Date(run[0].finished_at as string).getTime() : null,
        rwaCount: run[0] ? Number(run[0].rwa_count) : 0,
      },
      { headers: { "Cache-Control": "public, max-age=60" } },
    );
  } catch (error) {
    // 42P01: the tables do not exist yet, which means nothing has been synced.
    if ((error as { code?: string })?.code === "42P01") return featuredPools(network, q, env, fetchImpl);
    return Response.json({ error: "Could not load RWA pools. Try again shortly." }, { status: 502 });
  }
}
