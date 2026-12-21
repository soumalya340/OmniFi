"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { usd } from "@/lib/omnifi/format";
import { MAX_POOLS, poolKey, useWatchlist } from "@/lib/omnifi/watchlist";
import type { DexGroup, LpPool } from "@/lib/server/lpToolkit";
import { InfoButton } from "./info";
import { RwaPools } from "./rwa-pools";
import { Skeleton } from "./ui";

const QUICK = ["SOL", "USDC", "USDT", "ETH", "WBTC", "JUP", "BONK"];

type LpResult =
  | { status: "idle" }
  | { status: "loading"; pair: string; startedAt: number }
  | { status: "done"; pair: [string, string]; dexes: DexGroup[]; pools: LpPool[] }
  | { status: "error"; message: string };
type LpState = { first: string; second: string; result: LpResult };

// The pair and its results live outside the page, so they survive page switches and reloads
// until Reset. A search still running when you leave finishes and is kept.
const STORAGE_KEY = "omnifi-lp-toolkit";
const INITIAL: LpState = { first: "SOL", second: "USDC", result: { status: "idle" } };
const listeners = new Set<() => void>();
let saved: LpState = INITIAL;
let loaded = false;
let searchId = 0;

function read(): LpState {
  if (loaded || typeof localStorage === "undefined") return saved;
  loaded = true;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (stored && typeof stored.first === "string" && typeof stored.second === "string") {
      // A search cut off by a reload is not resumed.
      const result: LpResult = stored.result?.status === "done" || stored.result?.status === "error" ? stored.result : { status: "idle" };
      saved = { first: stored.first, second: stored.second, result };
    }
  } catch {}
  return saved;
}

function save(patch: Partial<LpState> | typeof INITIAL) {
  read();
  saved = patch === INITIAL ? INITIAL : { ...saved, ...patch };
  try {
    if (saved === INITIAL) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {}
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// One token slot: type any name, symbol or address, or pick a common one.
function TokenBox({ id, label, value, onChange, other }: { id: string; label: string; value: string; onChange: (value: string) => void; other: string }) {
  return (
    <div className="token-box">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(event) => onChange(event.target.value)} placeholder="Name, symbol or address" autoComplete="off" spellCheck={false} />
      <div className="token-quick" role="group" aria-label={`${label} quick picks`}>
        {QUICK.map((symbol) => (
          <button
            key={symbol}
            type="button"
            aria-pressed={same(value, symbol)}
            disabled={same(other, symbol)}
            title={same(other, symbol) ? "Already chosen in the other box" : undefined}
            onClick={() => onChange(symbol)}
          >
            {symbol}
          </button>
        ))}
      </div>
    </div>
  );
}

function Glyphs({ pair }: { pair: string[] }) {
  return (
    <span className="pair-glyphs" aria-hidden="true">
      {pair.map((token, i) => (
        <span key={i}>{token.trim().charAt(0).toUpperCase()}</span>
      ))}
    </span>
  );
}

// Placeholder in the shape of the results, so the wait reads as progress.
function ResultsSkeleton({ pair, startedAt }: { pair: string; startedAt: number }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000));
  const columns = [112, 64, 40, 80, 96, 80];
  return (
    <div className="toolkit-loading" aria-busy="true">
      <p className="toolkit-empty" role="status">
        Searching pools for {pair}. This can take up to a minute on the free data tier <span className="toolkit-elapsed num">· {seconds}s</span>
      </p>
      <div className="toolkit-summary" aria-hidden="true">
        <Skeleton style={{ width: 48, height: 48, borderRadius: "50%" }} />
        <div style={{ display: "grid", gap: 8 }}>
          <Skeleton style={{ width: 180, height: 20 }} />
          <Skeleton style={{ width: 130, height: 16 }} />
        </div>
        <div className="toolkit-total" style={{ display: "grid", gap: 8, justifyItems: "end" }}>
          <Skeleton style={{ width: 96, height: 12 }} />
          <Skeleton style={{ width: 112, height: 28 }} />
        </div>
      </div>
      {(
        [
          ["Available DEXes", 3],
          ["Pools", 5],
        ] as const
      ).map(([title, rows]) => (
        <div key={title} aria-hidden="true">
          <h3 className="toolkit-heading">{title}</h3>
          <div className="toolkit-skeleton-rows">
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="toolkit-skeleton-row">
                {columns.map((width, column) => (
                  <Skeleton key={column} style={{ width, height: 16 }} />
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function WatchButton({ pool, watchlist }: { pool: LpPool; watchlist: ReturnType<typeof useWatchlist> }) {
  const key = poolKey({ network: pool.chain, address: pool.address });
  if (watchlist.has(key)) {
    return (
      <button type="button" className="toolkit-watch is-on" onClick={() => watchlist.remove(key)} aria-label={`Remove ${pool.pair} on ${pool.dex} from watchlist`}>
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
      onClick={() => watchlist.add({ network: pool.chain, address: pool.address, label: pool.pair })}
      aria-label={`Add ${pool.pair} on ${pool.dex} to watchlist`}
    >
      + watch
    </button>
  );
}

function Results({ state }: { state: Extract<LpResult, { status: "done" }> }) {
  const [all, setAll] = useState(false);
  const watchlist = useWatchlist();
  const total = state.dexes.reduce((sum, d) => sum + d.tvl, 0);
  const pools = all ? state.pools : state.pools.slice(0, 10);
  return (
    <>
      <div className="toolkit-summary">
        <Glyphs pair={state.pair} />
        <div>
          <h2>{state.pair.join(" / ")}</h2>
          <p>
            {state.pools.length} {state.pools.length === 1 ? "pool" : "pools"} on {state.dexes.length} {state.dexes.length === 1 ? "DEX" : "DEXes"}
          </p>
        </div>
        <div className="toolkit-total">
          <span>Total liquidity</span>
          <b>{usd(total)}</b>
        </div>
      </div>
      <h3 className="toolkit-heading">
        Available DEXes
        <InfoButton label="Available DEXes">
          Each DEX that lists this pair, with its number of pools, combined TVL, share of the pair’s total TVL, and 24h volume.
        </InfoButton>
      </h3>
      <div className="t-scroll">
        <table className="toolkit-table">
          <thead>
            <tr>
              <th scope="col">DEX</th>
              <th scope="col" className="txt">Chain</th>
              <th scope="col">Pools</th>
              <th scope="col">TVL</th>
              <th scope="col">Share of TVL</th>
              <th scope="col">Volume 24h</th>
            </tr>
          </thead>
          <tbody>
            {state.dexes.map((d) => {
              const share = total ? (d.tvl / total) * 100 : 0;
              return (
                <tr key={d.chain + d.dex}>
                  <th scope="row">{d.dex}</th>
                  <td className="txt">{d.chain}</td>
                  <td>{d.pools}</td>
                  <td>{usd(d.tvl)}</td>
                  <td>
                    <span className="share">
                      <span className="share-bar">
                        <i style={{ width: `${share}%` }} />
                      </span>
                      <b>{share.toFixed(share < 10 ? 1 : 0)}%</b>
                    </span>
                  </td>
                  <td>{usd(d.volume24h)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h3 className="toolkit-heading toolkit-heading-row">
        <span>
          Pools
          <InfoButton label="Pools">
            Individual pools for this pair, largest TVL first. ↗ opens a pool on GeckoTerminal. + watch adds it to your Watchlist (up to {MAX_POOLS}).
          </InfoButton>
        </span>{" "}
        <Link href="/watchlist" className="toolkit-watch-count">
          watchlist {watchlist.list.length} / {MAX_POOLS} →
        </Link>
      </h3>
      <div className="t-scroll">
        <table className="toolkit-table">
          <thead>
            <tr>
              <th scope="col">Pool</th>
              <th scope="col" className="txt">DEX</th>
              <th scope="col" className="txt">Chain</th>
              <th scope="col">TVL</th>
              <th scope="col">Volume 24h</th>
              <th scope="col" className="txt">Address</th>
              <th scope="col">
                <span className="t-sr">Watchlist</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pools.map((p) => (
              <tr key={p.chain + p.address}>
                <th scope="row">
                  <a
                    className="toolkit-pool-link"
                    href={`https://www.geckoterminal.com/${encodeURIComponent(p.chain)}/pools/${encodeURIComponent(p.address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${p.pair} on ${p.dex} (${p.chain}) in GeckoTerminal`}
                  >
                    {p.pair} ↗
                  </a>
                </th>
                <td className="txt">{p.dex}</td>
                <td className="txt">{p.chain}</td>
                <td>{usd(p.tvl ?? NaN)}</td>
                <td>{usd(p.volume24h ?? NaN)}</td>
                <td className="txt" title={p.address}>
                  {p.address.slice(0, 4)}…{p.address.slice(-4)}
                </td>
                <td>
                  <WatchButton pool={p} watchlist={watchlist} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {state.pools.length > 10 ? (
        <div className="toolkit-more">
          <button type="button" className="t-btn" onClick={() => setAll((v) => !v)}>
            {all ? "Show top 10" : `Show all ${state.pools.length} pools`}
          </button>
        </div>
      ) : null}
    </>
  );
}

export function LpToolkit() {
  const { first, second, result: state } = useSyncExternalStore(subscribe, read, () => INITIAL);
  const dirty = first !== INITIAL.first || second !== INITIAL.second || state.status !== "idle";
  // Reset also drops a search still in flight, so its answer cannot reappear.
  const reset = () => {
    searchId++;
    save(INITIAL);
  };
  const ready = first.trim() && second.trim() && !same(first, second);

  const find = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const pair = `${first.trim().replaceAll("/", " ")} / ${second.trim().replaceAll("/", " ")}`;
    const id = ++searchId;
    save({ result: { status: "loading", pair, startedAt: Date.now() } });
    try {
      const response = await fetch(`/api/lp-toolkit?pair=${encodeURIComponent(pair)}`, { signal: AbortSignal.timeout(60000) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Pool search failed");
      if (id === searchId) save({ result: { status: "done", ...body } });
    } catch (error) {
      if (id === searchId) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        save({
          result: {
            status: "error",
            message: timedOut ? "The search took too long. The data provider may be rate limiting, try again in a minute" : (error as Error).message,
          },
        });
      }
    }
  };

  return (
    <section className="view on" id="v-lp-toolkit">
      <header className="t-intro">
        <h1>
          LP Toolkit
          <InfoButton label="LP Toolkit">
            Pick two tokens to find every indexed pool that trades them, across chains and DEXes, from GeckoTerminal search. Your pair and results stay here
            until you press Reset. Use + watch on a pool to compare it in the Watchlist.
          </InfoButton>
        </h1>
        <p>
          A liquidity pool lets traders swap two tokens. Choose a token pair to find pools across exchanges and chains, compare their liquidity and trading volume,
          and add pools you want to follow to your watchlist.{" "}
          <a href="#rwa-pools">Browse RWA pools ↓</a>
        </p>
      </header>
      <section className="t-panel">
        <form className="pair-picker" onSubmit={find}>
          <TokenBox id="token-a" label="Token A" value={first} onChange={(value) => save({ first: value })} other={second} />
          <button
            type="button"
            className="pair-swap"
            aria-label="Swap tokens"
            onClick={() => save({ first: second, second: first })}
          >
            ⇄
          </button>
          <TokenBox id="token-b" label="Token B" value={second} onChange={(value) => save({ second: value })} other={first} />
          <button type="submit" className="t-btn pair-submit" disabled={state.status === "loading" || !ready}>
            {state.status === "loading" ? "Searching" : "Find DEXes"}
          </button>
          <button type="button" className="t-btn pair-reset" onClick={reset} disabled={!dirty} title="Clear the pair and results">
            Reset
          </button>
        </form>
        {state.status === "idle" ? <p className="toolkit-empty">Pick a pair, then select Find DEXes.</p> : null}
        {state.status === "loading" ? <ResultsSkeleton pair={state.pair} startedAt={state.startedAt} /> : null}
        {state.status === "error" ? (
          <p className="toolkit-empty r" role="alert">
            {state.message}
          </p>
        ) : null}
        {state.status === "done" && !state.pools.length ? (
          <p className="toolkit-empty">No pools found for {state.pair.join(" / ")}. Check the spelling or try the token address.</p>
        ) : null}
        {state.status === "done" && state.pools.length ? <Results state={state} /> : null}
        <p className="t-note toolkit-note">Pool data from GeckoTerminal. Matches name, symbol or address on either side of a pool. Indexed pools only.</p>
      </section>
      <RwaPools />
    </section>
  );
}
