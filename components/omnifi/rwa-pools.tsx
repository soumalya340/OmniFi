"use client";

import { useEffect, useState } from "react";
import { usd } from "@/lib/omnifi/format";
import { MAX_POOLS, NETWORKS, poolKey, useWatchlist } from "@/lib/omnifi/watchlist";
import type { RwaPool } from "@/lib/server/rwa";
import { InfoButton } from "./info";
import { Skeleton } from "./ui";

type Data = { featured?: boolean; pools: RwaPool[]; networks: string[]; syncedAt: number | null };
type Load = { key: string; data: Data } | { key: string; error: string };

const pct = (n: number | null) => (n == null ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`);
const networkName = (id: string) => NETWORKS.find(([key]) => key === id)?.[1] ?? id;
const label = (id: string) => id.replaceAll("-", " ");

function Watch({ pool }: { pool: RwaPool }) {
  const watchlist = useWatchlist();
  const key = poolKey({ network: pool.network, address: pool.address });
  if (watchlist.has(key)) {
    return (
      <button type="button" className="toolkit-watch is-on" onClick={() => watchlist.remove(key)} aria-label={`Remove ${pool.name} from watchlist`}>
        watching
      </button>
    );
  }
  return (
    <button
      type="button"
      className="toolkit-watch"
      disabled={watchlist.full}
      title={watchlist.full ? `Watchlist is full (${MAX_POOLS} pools)` : undefined}
      onClick={() => watchlist.add({ network: pool.network, address: pool.address, label: pool.name })}
      aria-label={`Add ${pool.name} to watchlist`}
    >
      + watch
    </button>
  );
}

/** Pools that trade tokenized real-world assets, read from the saved RWA sync. */
export function RwaPools() {
  const [network, setNetwork] = useState("");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [load, setLoad] = useState<Load | null>(null);
  const [retry, setRetry] = useState(0);
  const [all, setAll] = useState(false);
  const key = `${network}|${query}|${retry}`;

  // Typing waits a moment so every keystroke is not a request.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/rwa?network=${encodeURIComponent(network)}&q=${encodeURIComponent(query)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "RWA pools are unavailable.");
        if (!controller.signal.aborted) setLoad({ key, data: body });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setLoad({ key, error: error.message });
      });
    return () => controller.abort();
  }, [key, network, query]);

  const current = load?.key === key ? load : null;
  const data = current && "data" in current ? current.data : null;
  const pools = data ? (all ? data.pools : data.pools.slice(0, 10)) : [];
  // The API lists every saved network whatever the filter, so the last answer keeps the menu stable.
  const networks = load && "data" in load ? load.data.networks : network ? [network] : [];

  return (
    <section className="t-panel" id="rwa-pools" aria-labelledby="rwa-title">
      <div className="t-ttl rwa-heading">
        <h2 id="rwa-title">Real-world assets (RWA)</h2>
        <InfoButton label="About RWA pools">
          Compare liquidity pools for tokenized stocks, funds and commodities. Select a pool to view it on GeckoTerminal or add it to your Watchlist.
        </InfoButton>
        {data?.syncedAt ? (
          <span className="d">Updated {new Date(data.syncedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
        ) : null}
      </div>
      <div className="rwa-filters">
        <select className="t-sel" aria-label="RWA network" value={network} onChange={(event) => { setNetwork(event.target.value); setAll(false); }}>
          <option value="">All networks</option>
          {networks.map((n) => (
            <option key={n} value={n}>
              {networkName(n)}
            </option>
          ))}
        </select>
        <div className="t-fld rwa-search">
          <input aria-label="Search RWA pools" placeholder="Search pools by name or symbol" value={text} onChange={(event) => { setText(event.target.value); setAll(false); }} autoComplete="off" spellCheck={false} />
        </div>
      </div>

      {!current ? (
        <div className="toolkit-loading" aria-busy="true">
          <Skeleton style={{ width: "100%", height: 120 }} />
        </div>
      ) : "error" in current ? (
        <p className="toolkit-empty r" role="alert">
          {current.error}{" "}
          <button type="button" className="t-link" onClick={() => setRetry(retry + 1)}>Try again</button>
        </p>
      ) : !data || !data.pools.length ? (
        <p className="toolkit-empty">
          No matching RWA pools.{" "}
          <button type="button" className="t-link" onClick={() => { setNetwork(""); setText(""); setQuery(""); }}>Clear filters</button>
        </p>
      ) : (
        <>
          <div className="t-scroll">
            <table className="toolkit-table">
              <thead>
                <tr>
                  <th scope="col" className="txt">Pool</th>
                  <th scope="col" className="txt">Network</th>
                  <th scope="col" className="txt">Asset</th>
                  <th scope="col">Liquidity</th>
                  <th scope="col">Volume 24h</th>
                  <th scope="col">Price 24h</th>
                  <th scope="col">Fee</th>
                  <th scope="col"><span className="t-sr">Watch</span></th>
                </tr>
              </thead>
              <tbody>
                {pools.map((pool) => (
                  <tr key={poolKey({ network: pool.network, address: pool.address })}>
                    <td className="txt">
                      <a
                        className="toolkit-pool-link"
                        href={`https://www.geckoterminal.com/${encodeURIComponent(pool.network)}/pools/${encodeURIComponent(pool.address)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {pool.name} ↗
                      </a>
                      {pool.dex ? <span className="d"> · {label(pool.dex)}</span> : null}
                    </td>
                    <td className="txt">{networkName(pool.network)}</td>
                    <td className="txt">{pool.categories[0] ? label(pool.categories[0]) : pool.tokens[0] ? label(pool.tokens[0]) : "—"}</td>
                    <td>{pool.liquidity == null ? "—" : usd(pool.liquidity)}</td>
                    <td>{pool.volume24h == null ? "—" : usd(pool.volume24h)}</td>
                    <td className={pool.priceChange24h == null ? "" : pool.priceChange24h >= 0 ? "g" : "r"}>{pct(pool.priceChange24h)}</td>
                    <td>{pool.fee == null ? "—" : `${+pool.fee.toFixed(4)}%`}</td>
                    <td>
                      <Watch pool={pool} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.pools.length > 10 ? (
            <button type="button" className="t-link toolkit-more" onClick={() => setAll(!all)}>
              {all ? "Show top 10" : `Show all ${data.pools.length}`}
            </button>
          ) : null}
        </>
      )}
      {data && pools.length > 0 ? (
        <p className="t-note toolkit-note">
          {data.featured ? "Featured pools · GeckoTerminal" : "Pool data from CoinGecko"} · Liquidity and volume in USD.
          {pools.some((pool) => pool.liquidity == null) ? " A dash indicates unavailable data." : ""}
        </p>
      ) : null}
    </section>
  );
}
