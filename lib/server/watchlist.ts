import { onchain } from "./coingecko.ts";
import type { Env, FetchImpl, Json } from "./types.ts";

export const MAX_POOLS = 4;
const NETWORK = /^[a-z0-9_-]{2,40}$/;
// Near pool ids contain colons and dots, e.g. nep141:eth-0x….omft.near___nep141:sol.omft.near
const ADDRESS = /^[A-Za-z0-9_.:-]{20,200}$/;

const number = (value: unknown): number | null =>
  value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);

export type PoolRef = { network: string; address: string };

// "solana:ADDR,eth:ADDR" -> [{ network, address }]; null when empty, malformed or over the limit.
export function parsePoolList(value: unknown): PoolRef[] | null {
  const items = String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (!items.length || items.length > MAX_POOLS) return null;
  const pools: PoolRef[] = [];
  for (const item of items) {
    // Split on the first colon only: the address may contain more.
    const split = item.indexOf(":");
    const network = split > 0 ? item.slice(0, split) : "";
    const address = item.slice(split + 1);
    if (!NETWORK.test(network) || !ADDRESS.test(address)) return null;
    if (!pools.some((pool) => pool.network === network && pool.address === address)) pools.push({ network, address });
  }
  return pools;
}

export type WatchedPool = {
  network: string;
  address: string;
  name: string;
  dex: string | null;
  dexId: string | null;
  tvl: number | null;
  volume: { h1: number | null; h6: number | null; h24: number | null };
  trades24h: number | null;
  traders24h: number | null;
  fee: number | null;
  priceChange24h: number | null;
  createdAt: string | null;
  feeSource?: string | null;
  lpShare?: number;
  history?: { time: number; volume: number | null }[] | null;
  missing?: false;
};
export type MissingPool = { network: string; address: string; missing: true };

export function parsePool(item: Json, dexNames: Map<string, string>, network: string): WatchedPool {
  const a = item.attributes ?? {};
  // Ids are "<network>_<address>"; network ids can contain "_" too, so use the one we asked for.
  const address = a.address ?? item.id.slice(network.length + 1);
  const txns = a.transactions?.h24;
  return {
    network,
    address,
    name: a.name ?? a.pool_name ?? "Unknown pool",
    dex: dexNames.get(item.relationships?.dex?.data?.id) ?? item.relationships?.dex?.data?.id ?? null,
    dexId: item.relationships?.dex?.data?.id ?? null,
    tvl: number(a.reserve_in_usd),
    volume: { h1: number(a.volume_usd?.h1), h6: number(a.volume_usd?.h6), h24: number(a.volume_usd?.h24) },
    trades24h: txns ? (txns.buys ?? 0) + (txns.sells ?? 0) : null,
    traders24h: number(txns?.unique_traders),
    fee: number(a.pool_fee_percentage),
    priceChange24h: number(a.price_change_percentage?.h24),
    createdAt: a.pool_created_at ?? null,
  };
}

const cache = new Map<string, { body: Json; expires: number }>();

// Fee details from the protocol's own API, for pools GeckoTerminal reports without a fee tier.
// fee is the swap fee in percent; lpShare is the part of it paid to LPs after the protocol's cut.
type FeeSource = {
  label: string;
  url: (address: string) => string;
  read: (body: Json) => { fee: number; lpShare: number } | null;
};
export const PROTOCOL_FEES: Record<string, FeeSource> = {
  orca: {
    label: "Orca API",
    url: (address) => `https://api.orca.so/v2/solana/pools/${encodeURIComponent(address)}`,
    // feeRate is in hundredths of a basis point (400 = 0.04%); protocolFeeRate in basis points of the fee.
    read: (body) =>
      body?.data?.feeRate > 0
        ? { fee: body.data.feeRate / 10_000, lpShare: 1 - (body.data.protocolFeeRate ?? 0) / 10_000 }
        : null,
  },
  "raydium-clmm": {
    label: "Raydium API",
    url: (address) => `https://api-v3.raydium.io/pools/info/ids?ids=${encodeURIComponent(address)}`,
    // feeRate is a fraction (0.0004 = 0.04%); protocol and fund rates are millionths of the fee.
    read: (body) => {
      const pool = body?.data?.[0];
      return pool?.feeRate > 0
        ? {
            fee: pool.feeRate * 100,
            lpShare: 1 - ((pool.config?.protocolFeeRate ?? 0) + (pool.config?.fundFeeRate ?? 0)) / 1_000_000,
          }
        : null;
    },
  },
};

async function protocolFee(pool: WatchedPool, fetchImpl: FetchImpl) {
  const source = pool.network === "solana" && pool.dexId ? PROTOCOL_FEES[pool.dexId] : undefined;
  if (!source) return null;
  try {
    const response = await fetchImpl(new URL(source.url(pool.address)), {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const found = source.read(await response.json());
    return found && found.lpShare > 0 && found.lpShare <= 1 ? { ...found, feeSource: source.label } : null;
  } catch {
    return null;
  }
}

export async function watchlistResponse(
  url: string,
  env: Env = process.env,
  fetchImpl: FetchImpl = fetch,
): Promise<Response> {
  const requested = parsePoolList(new URL(url, "http://localhost").searchParams.get("pools"));
  if (!requested) {
    return Response.json(
      { error: `Send 1 to ${MAX_POOLS} pools as network:address, separated by commas` },
      { status: 400 },
    );
  }

  const key = requested.map((pool) => `${pool.network}:${pool.address}`).join(",");
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    return Response.json(hit.body, { headers: { "Cache-Control": "public, s-maxage=60" } });
  }

  try {
    const found = new Map<string, WatchedPool>();
    // One call per network for the snapshot, made one at a time to respect the rate limit.
    for (const network of new Set(requested.map((pool) => pool.network))) {
      const addresses = requested.filter((pool) => pool.network === network).map((pool) => pool.address);
      const result = await onchain(
        `/networks/${network}/pools/multi/${addresses.map(encodeURIComponent).join(",")}`,
        { include: "dex" },
        env,
        fetchImpl,
      );
      const dexNames = new Map<string, string>(
        (result.included ?? [])
          .filter((item: Json) => item.type === "dex")
          .map((item: Json) => [item.id, item.attributes?.name]),
      );
      for (const item of result.data ?? []) {
        const pool = parsePool(item, dexNames, network);
        found.set(`${pool.network}:${pool.address.toLowerCase()}`, pool);
      }
    }
    const pools: (WatchedPool | MissingPool)[] = [];
    for (const { network, address } of requested) {
      const pool = found.get(`${network}:${address.toLowerCase()}`);
      if (!pool) {
        pools.push({ network, address, missing: true });
        continue;
      }
      pool.feeSource = pool.fee != null ? "GeckoTerminal" : null;
      const official = await protocolFee(pool, fetchImpl);
      if (official) {
        Object.assign(pool, {
          fee: pool.fee ?? official.fee,
          lpShare: official.lpShare,
          feeSource: pool.fee != null ? pool.feeSource : official.feeSource,
        });
      }
      // Daily volume for the last 7 days; a failure here leaves the snapshot usable.
      try {
        const history = await onchain(
          `/networks/${network}/pools/${encodeURIComponent(pool.address)}/ohlcv/day`,
          { limit: 7, currency: "usd" },
          env,
          fetchImpl,
        );
        pool.history = (history.data?.attributes?.ohlcv_list ?? [])
          .map((row: Json[]) => ({ time: Number(row[0]) * 1000, volume: number(row[5]) }))
          .sort((a: { time: number }, b: { time: number }) => a.time - b.time);
      } catch {
        pool.history = null;
      }
      pools.push(pool);
    }
    const body = { pools, checkedAt: Date.now() };
    cache.set(key, { body, expires: Date.now() + 60_000 });
    return Response.json(body, { headers: { "Cache-Control": "public, s-maxage=60" } });
  } catch (error) {
    return Response.json(
      {
        error:
          (error as { status?: number }).status === 404
            ? "One of these pools was not found on that network."
            : "Pool data is unavailable right now. Try again shortly.",
      },
      { status: 502 },
    );
  }
}
