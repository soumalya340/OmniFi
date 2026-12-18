"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_POOLS, NETWORKS, parsePoolInput, poolKey, useWatchlist, type WatchEntry } from "@/lib/omnifi/watchlist";
import type { MissingPool, WatchedPool } from "@/lib/server/watchlist";
import { InfoButton } from "./info";
import { Skeleton } from "./ui";
import { WatchlistSim } from "./watchlist-sim";

const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const usd = (n: number | null | undefined) => (n != null && Number.isFinite(n) ? compact.format(n) : "—");
const count = (n: number | null | undefined) => (n != null && Number.isFinite(n) ? n.toLocaleString("en-US") : "—");
const networkName = (id: string) => NETWORKS.find(([value]) => value === id)?.[1] ?? id;
const geckoUrl = (pool: { network: string; address: string }) =>
  `https://www.geckoterminal.com/${encodeURIComponent(pool.network)}/pools/${encodeURIComponent(pool.address)}`;
const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
const day = (time: number) => new Date(time).toLocaleDateString("en-US", { month: "short", day: "numeric" });
function age(createdAt: string | null) {
  const days = createdAt ? Math.floor((Date.now() - Date.parse(createdAt)) / 86_400_000) : NaN;
  return !Number.isFinite(days) || days < 0 ? "—" : days < 1 ? "<1 d" : days < 365 ? `${days} d` : `${(days / 365).toFixed(1)} y`;
}

// A pool keeps its colour slot while it is on the list.
export const SLOT_COLORS = ["#9887ef", "#00a888", "#d28e05", "#338ced"] as const;

type Loaded = WatchedPool & { slot: number };
type Metric = {
  id: string;
  label: string;
  value: (p: WatchedPool) => number | string | null;
  format: (v: never) => string;
  bar?: boolean;
  best?: boolean;
  tone?: boolean;
};

// Rows of the comparison. "best" marks the highest value when two or more pools are loaded.
const num = (v: unknown) => (typeof v === "number" ? v : NaN);
const METRICS: Metric[] = [
  { id: "tvl", label: "TVL", value: (p) => p.tvl, format: ((v: number) => usd(v)) as never, bar: true, best: true },
  { id: "v24", label: "Volume 24h", value: (p) => p.volume.h24, format: ((v: number) => usd(v)) as never, bar: true, best: true },
  { id: "v6", label: "Volume 6h", value: (p) => p.volume.h6, format: ((v: number) => usd(v)) as never, best: true },
  { id: "v1", label: "Volume 1h", value: (p) => p.volume.h1, format: ((v: number) => usd(v)) as never, best: true },
  {
    id: "turn",
    label: "Volume / TVL 24h",
    value: (p) => ((p.tvl ?? 0) > 0 && p.volume.h24 != null ? p.volume.h24 / (p.tvl as number) : null),
    format: ((n: number) => (Number.isFinite(n) ? `${n.toFixed(2)}×` : "—")) as never,
    best: true,
  },
  {
    id: "fees",
    label: "Fees 24h, est.",
    value: (p) => (p.fee != null && p.volume.h24 != null ? (p.volume.h24 * p.fee) / 100 : null),
    format: ((v: number) => usd(v)) as never,
    best: true,
  },
  { id: "fee", label: "Fee tier", value: (p) => p.fee, format: ((n: number) => (Number.isFinite(n) ? `${+n.toFixed(4)}%` : "—")) as never },
  { id: "trades", label: "Trades 24h", value: (p) => p.trades24h, format: ((v: number) => count(v)) as never, best: true },
  {
    id: "move",
    label: "Price 24h",
    value: (p) => p.priceChange24h,
    format: ((n: number) => (Number.isFinite(n) ? `${n > 0 ? "+" : ""}${n.toFixed(2)}%` : "—")) as never,
    tone: true,
  },
  { id: "age", label: "Pool age", value: (p) => p.createdAt, format: ((v: string | null) => age(v)) as never },
];

function Bar({ value, max, color }: { value: number | null; max: number | null; color: string }) {
  const n = max && max > 0 && value != null && Number.isFinite(value) ? Math.max(value > 0 ? 1 : 0, Math.round((value / max) * 14)) : 0;
  return (
    <span className="wl-bar" aria-hidden="true">
      <span style={{ color }}>{"█".repeat(n)}</span>
      <span className="f">{"░".repeat(14 - n)}</span>
    </span>
  );
}

type PoolData = {
  status: "idle" | "loading" | "refreshing" | "ready" | "error";
  pools: Map<string, WatchedPool | MissingPool>;
  checkedAt?: number;
  error?: string | null;
};

function usePoolData(list: WatchEntry[]): PoolData {
  const query = list.map(poolKey).join(",");
  const [state, setState] = useState<{ query: string; data: PoolData } | null>(null);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      setState((previous) => ({
        query,
        data: { status: previous?.query === query && previous.data.pools.size ? "refreshing" : "loading", pools: previous?.query === query ? previous.data.pools : new Map(), checkedAt: previous?.data.checkedAt },
      }));
      try {
        const response = await fetch(`/api/watchlist?pools=${encodeURIComponent(query)}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Pool data is unavailable right now.");
        setState({
          query,
          data: { status: "ready", pools: new Map((body.pools as (WatchedPool | MissingPool)[]).map((pool) => [poolKey(pool), pool])), checkedAt: body.checkedAt },
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState((previous) => ({
            query,
            data: { status: "error", pools: previous?.query === query ? previous.data.pools : new Map(), error: (error as Error).message, checkedAt: previous?.data.checkedAt },
          }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 60_000);
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);
  return !query ? { status: "idle", pools: new Map() } : state?.query === query ? state.data : { status: "loading", pools: new Map() };
}

// Daily volume, grouped by day: one bar per pool in its slot colour.
function VolumeChart({ pools }: { pools: Loaded[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [hover, setHover] = useState<{ time: number; key: string; name: string; value: number; x: number; y: number } | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const withHistory = pools.filter((pool) => pool.history?.length);
  const days = [...new Set(withHistory.flatMap((pool) => (pool.history ?? []).map((point) => point.time)))].sort((a, b) => a - b).slice(-7);
  if (!days.length) {
    return (
      <div className="d" ref={ref}>
        No daily volume history for these pools yet.
      </div>
    );
  }
  const lookup = new Map(withHistory.flatMap((pool) => (pool.history ?? []).map((point) => [`${poolKey(pool)}|${point.time}`, point.volume] as const)));
  const max = Math.max(...[...lookup.values()].filter((v): v is number => v != null), 1);
  const H = 240, L = 64, B = 26, T = 10, plotW = width - L, plotH = H - B - T;
  const step = Number((max / 4).toPrecision(1)) || max / 4;
  const ticks: number[] = [];
  for (let v = 0; v <= max * 1.001; v += step) ticks.push(v);
  const yMax = Math.max(max, ticks[ticks.length - 1]);
  const y = (v: number) => T + plotH - (v / yMax) * plotH;
  const group = plotW / days.length, inner = group * 0.72, barW = Math.max(3, (inner - 2 * (withHistory.length - 1)) / withHistory.length);
  return (
    <div className="wl-chart" ref={ref}>
      <svg viewBox={`0 0 ${width} ${H}`} width="100%" height={H} role="img" aria-label="Daily volume for each watched pool over the last 7 days" onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={width} y1={y(v)} y2={y(v)} className="wl-grid" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="wl-axis">
              {usd(v)}
            </text>
          </g>
        ))}
        {days.map((time, d) => (
          <g key={time}>
            <text x={L + group * d + group / 2} y={H - 8} textAnchor="middle" className="wl-axis">
              {day(time)}
            </text>
            {withHistory.map((pool, i) => {
              const value = lookup.get(`${poolKey(pool)}|${time}`);
              if (value == null || !Number.isFinite(value)) return null;
              const x = L + group * d + (group - inner) / 2 + i * (barW + 2);
              const active = hover && hover.time === time && hover.key === poolKey(pool);
              return (
                <g key={poolKey(pool)} onMouseEnter={() => setHover({ time, key: poolKey(pool), name: pool.name, value, x: x + barW / 2, y: y(value) })}>
                  <rect x={x - 1} y={T} width={barW + 2} height={plotH} fill="transparent" />
                  <rect x={x} y={y(value)} width={barW} height={Math.max(1, T + plotH - y(value))} rx="2" style={{ fill: SLOT_COLORS[pool.slot], opacity: hover && !active ? 0.45 : 1 }} />
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      {hover ? (
        <div className="wl-tip" style={{ left: `${(hover.x / width) * 100}%`, top: hover.y }}>
          <span className="d">{day(hover.time)}</span> {hover.name}
          <br />
          <b className="w">{usd(hover.value)}</b>
        </div>
      ) : null}
      <details className="t-details wl-table-view">
        <summary>Show as table</summary>
        <div className="t-scroll">
          <table className="t-table num">
            <thead>
              <tr>
                <th className="l">day</th>
                {withHistory.map((pool) => (
                  <th key={poolKey(pool)}>{pool.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((time) => (
                <tr key={time}>
                  <td className="l d">{day(time)}</td>
                  {withHistory.map((pool) => (
                    <td key={poolKey(pool)}>{usd(lookup.get(`${poolKey(pool)}|${time}`))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export function WatchlistView() {
  const { list, add, remove } = useWatchlist();
  const [network, setNetwork] = useState("solana");
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ tone: "r" | "g"; text: string } | null>(null);
  const data = usePoolData(list);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parsePoolInput(text, network);
    const result = "error" in parsed ? parsed : add(parsed.pool);
    if ("error" in result) {
      setMessage({ tone: "r", text: result.error });
      return;
    }
    if ("pool" in parsed) setMessage({ tone: "g", text: `Added ${shortAddress(parsed.pool.address)} on ${networkName(parsed.pool.network)}.` });
    setText("");
  };

  // Columns in watchlist order; each carries its loaded data, if any.
  const columns = list.map((item) => ({ ...item, key: poolKey(item), data: data.pools.get(poolKey(item)) }));
  const loaded: Loaded[] = columns.flatMap((column) => (column.data && !column.data.missing ? [{ ...(column.data as WatchedPool), slot: column.slot }] : []));
  const stats = Object.fromEntries(
    METRICS.map((metric) => {
      const values = loaded.map((p) => metric.value(p)).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      return [metric.id, { max: values.length ? Math.max(...values) : null }];
    }),
  );

  return (
    <section className="view on" id="v-watchlist">
      <div className="t-intro">
        <h1>Pool watchlist</h1>
        <p>
          Follow up to four liquidity pools in one place. Add a pool link or address to compare liquidity, trading activity, estimated fees, and the last seven days of volume. Your list stays
          in this browser.
        </p>
      </div>
      <section className="t-panel" id="panel-1" aria-labelledby="wl-add-title">
        <div className="t-ttl">
          <h2 id="wl-add-title">
            <b className="k">[1]</b> Add a pool
          </h2>
          <InfoButton label="Add a pool">
            Watch up to {MAX_POOLS} pools from any chain GeckoTerminal covers. Paste a GeckoTerminal pool link, which sets the network for you, or a pool address with the network chosen. You can also
            press <b className="k">+ watch</b> on a pool in the LP Toolkit. The list is saved in this browser.
          </InfoButton>
          <span className="d">any chain on GeckoTerminal</span>
        </div>
        <div className="t-ttl-r">
          <span className={list.length >= MAX_POOLS ? "y" : ""}>
            {list.length} / {MAX_POOLS}
          </span>{" "}
          used
        </div>
        <form className="wl-add" onSubmit={submit}>
          <select className="t-sel" aria-label="Network" value={network} onChange={(event) => setNetwork(event.target.value)}>
            {NETWORKS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <div className="t-fld wl-input">
            <input
              aria-label="Pool address or GeckoTerminal link"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setMessage(null);
              }}
              placeholder="Paste a pool address or GeckoTerminal link"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <button type="submit" className="t-btn" disabled={list.length >= MAX_POOLS}>
            Add pool
          </button>
        </form>
        <p className={`t-note ${message?.tone ?? ""}`} role="status">
          {message?.text ?? (
            <>
              A pasted GeckoTerminal link sets the network for you. You can also press <span className="k">+ watch</span> on any pool in the <Link href="/lp-toolkit">LP Toolkit</Link>.
            </>
          )}
        </p>
      </section>

      <section className="t-panel" id="panel-2" aria-labelledby="wl-compare-title">
        <div className="t-ttl">
          <h2 id="wl-compare-title">
            <b className="k">[2]</b> Side by side
          </h2>
          <InfoButton label="Side by side">
            Current TVL, volume and activity for each watched pool, refreshed every minute. ▲ marks the highest value in a row. Volume ÷ TVL shows how hard the pool’s liquidity is working; estimated 24h
            fees are 24h volume × fee tier, before any protocol cut.
          </InfoButton>
          <span className="d">volume and TVL</span>
        </div>
        {data.checkedAt ? <div className="t-ttl-r">{data.status === "refreshing" ? "refreshing…" : `updated ${new Date(data.checkedAt).toTimeString().slice(0, 5)}`}</div> : null}
        {!list.length ? (
          <div className="t-empty">
            <div className="w">Your watchlist is empty</div>
            <p className="d">Add up to {MAX_POOLS} pools from any chain to compare their volume and TVL here.</p>
          </div>
        ) : (
          <>
            {data.status === "error" ? (
              <p className="t-note r" role="alert">
                {data.error}
              </p>
            ) : null}
            <div className="t-scroll">
              <table className="t-table wl-compare num">
                <thead>
                  <tr>
                    <th className="l wl-metric">metric</th>
                    {columns.map((column) => {
                      const d = column.data && !column.data.missing ? (column.data as WatchedPool) : null;
                      return (
                        <th key={column.key} className="l wl-col">
                          <div className="wl-head">
                            <span className="wl-swatch" style={{ background: SLOT_COLORS[column.slot] }} aria-hidden="true" />
                            <span className="wl-name">
                              <span className="w">{d?.name ?? column.label ?? shortAddress(column.address)}</span>
                              <span className="d">
                                {d?.dex ? `${d.dex} · ` : ""}
                                {networkName(column.network)}
                              </span>
                            </span>
                            <span className="wl-actions">
                              <a href={geckoUrl(column)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${d?.name ?? "pool"} on GeckoTerminal`}>
                                ↗
                              </a>
                              <button type="button" className="t-link" onClick={() => remove(column.key)} aria-label={`Remove ${d?.name ?? "pool"} from watchlist`}>
                                ×
                              </button>
                            </span>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {METRICS.map((metric) => (
                    <tr key={metric.id}>
                      <td className="l d">{metric.label}</td>
                      {columns.map((column) => {
                        if (!column.data) {
                          return (
                            <td key={column.key} className="l">
                              {data.status === "error" ? <span className="d">—</span> : <Skeleton style={{ width: 96, height: 16 }} />}
                            </td>
                          );
                        }
                        if (column.data.missing) {
                          return (
                            <td key={column.key} className="l d">
                              {metric.id === "tvl" ? `not found on ${networkName(column.network)}` : ""}
                            </td>
                          );
                        }
                        const pool = column.data as WatchedPool;
                        const value = metric.value(pool);
                        const best = !!metric.best && loaded.length > 1 && typeof value === "number" && Number.isFinite(value) && value === stats[metric.id].max;
                        return (
                          <td key={column.key} className={`l ${metric.tone ? (num(value) > 0 ? "g" : num(value) < 0 ? "r" : "") : ""}`}>
                            {metric.bar ? <Bar value={typeof value === "number" ? value : null} max={stats[metric.id].max} color={SLOT_COLORS[column.slot]} /> : null}
                            <span className={best ? "w" : undefined}>{metric.format(value as never)}</span>
                            {best ? (
                              <span className="k" title="highest">
                                {" "}
                                ▲
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="t-note">▲ highest of your pools · fees 24h, est. = 24h volume × fee tier, before protocol cut · data from GeckoTerminal, refreshed every minute</p>
          </>
        )}
      </section>

      {loaded.length > 0 ? (
        <section className="t-panel" id="panel-3" aria-labelledby="wl-history-title">
          <div className="t-ttl">
            <h2 id="wl-history-title">
              <b className="k">[3]</b> Volume, last 7 days
            </h2>
            <InfoButton label="Volume, last 7 days">
              Daily trading volume for each pool over the last 7 UTC days, one colour per pool. Hover a bar for its value, or open the table view below the chart.
            </InfoButton>
            <span className="d">daily, UTC</span>
          </div>
          <div className="wl-legend">
            {loaded.map((pool) => (
              <span key={poolKey(pool)}>
                <span className="wl-swatch" style={{ background: SLOT_COLORS[pool.slot] }} aria-hidden="true" />
                {pool.name} <span className="d">{pool.dex}</span>
              </span>
            ))}
          </div>
          <VolumeChart pools={loaded} />
        </section>
      ) : null}

      {loaded.length > 0 ? <WatchlistSim pools={loaded} colors={SLOT_COLORS} /> : null}
    </section>
  );
}
