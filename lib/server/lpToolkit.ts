import { onchain } from "./coingecko.ts";
import type { Env, FetchImpl, Json } from "./types.ts";

const PAGE_LIMIT = 3;

export type LpPool = {
  chain: string;
  dex: string;
  pair: string;
  address: string;
  tvl: number | null;
  volume24h: number | null;
};
export type DexGroup = { chain: string; dex: string; pools: number; tvl: number; volume24h: number };

const norm = (value: unknown) => String(value ?? "").trim().toLowerCase();

function matchesToken(token: Json, query: string) {
  if (!token) return false;
  const { name, symbol, address, coingecko_coin_id: coinId } = token;
  return [name, symbol, coinId].some((value) => norm(value) === norm(query)) || norm(address) === norm(query);
}

export function parsePair(input: unknown): [string, string] | null {
  const pair = String(input ?? "")
    .split("/")
    .map((token) => token.trim());
  return pair.length === 2 && pair.every((token) => token && token.length <= 64) ? [pair[0], pair[1]] : null;
}

export function matchPools(pages: Json[], pair: [string, string]): LpPool[] {
  const pools = new Map<string, LpPool>();
  for (const { data = [], included = [] } of pages) {
    const meta = new Map<string, Json>(included.map((item: Json) => [`${item.type}/${item.id}`, item.attributes]));
    for (const pool of data) {
      const { base_token: base, quote_token: quote, dex } = pool.relationships;
      const baseToken = meta.get(`token/${base.data.id}`);
      const quoteToken = meta.get(`token/${quote.data.id}`);
      const [first, second] = pair;
      if (
        !(matchesToken(baseToken, first) && matchesToken(quoteToken, second)) &&
        !(matchesToken(baseToken, second) && matchesToken(quoteToken, first))
      ) {
        continue;
      }
      const { address, reserve_in_usd: reserve, volume_usd: volume, name } = pool.attributes;
      pools.set(pool.id, {
        chain: pool.id.slice(0, -(address.length + 1)),
        dex: meta.get(`dex/${dex.data.id}`)?.name ?? dex.data.id,
        pair: name,
        address,
        tvl: reserve == null ? null : Number(reserve),
        volume24h: volume?.h24 == null ? null : Number(volume.h24),
      });
    }
  }
  return [...pools.values()].sort((a, b) => (b.tvl ?? -1) - (a.tvl ?? -1));
}

export function groupByDex(pools: LpPool[]): DexGroup[] {
  const groups = new Map<string, DexGroup>();
  for (const pool of pools) {
    const key = `${pool.chain}/${pool.dex}`;
    const group = groups.get(key) ?? { chain: pool.chain, dex: pool.dex, pools: 0, tvl: 0, volume24h: 0 };
    group.pools++;
    group.tvl += pool.tvl ?? 0;
    group.volume24h += pool.volume24h ?? 0;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.tvl - a.tvl);
}

export async function lpToolkitResponse(
  url: string,
  env: Env = process.env,
  fetchImpl: FetchImpl = fetch,
): Promise<Response> {
  const pair = parsePair(new URL(url, "http://localhost").searchParams.get("pair"));
  if (!pair) return Response.json({ error: "Enter two tokens separated by /, e.g. SOL / USDC" }, { status: 400 });

  try {
    const pages: Json[] = [];
    // One request at a time keeps us under the keyless rate limit.
    for (const query of new Set(pair)) {
      for (let page = 1; page <= PAGE_LIMIT; page++) {
        const result = await onchain(
          "/search/pools",
          { query, page, include: "base_token,quote_token,dex" },
          env,
          fetchImpl,
        );
        pages.push(result);
        if ((result.data?.length ?? 0) < 20) break;
      }
    }
    const pools = matchPools(pages, pair);
    return Response.json(
      { pair, dexes: groupByDex(pools), pools },
      { headers: { "Cache-Control": "public, s-maxage=120" } },
    );
  } catch {
    return Response.json({ error: "Pool search unavailable. Try again shortly." }, { status: 502 });
  }
}
