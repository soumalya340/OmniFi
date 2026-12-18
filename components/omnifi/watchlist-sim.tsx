"use client";

import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { commonWindow, primaryUsd, simulate, type Primary, type SimInput, type SimResult } from "@/lib/omnifi/rangeSim";
import { poolKey } from "@/lib/omnifi/watchlist";
import type { Candle } from "@/lib/server/poolHistory";
import type { WatchedPool } from "@/lib/server/watchlist";
import { InfoButton } from "./info";
import { Skeleton } from "./ui";

export type SimPool = WatchedPool & { slot: number };
type TokenMeta = { symbol: string; name: string | null; address: string | null } | null;
type History = { network: string; address: string; base: TokenMeta; quote: TokenMeta; candles: Candle[]; checkedAt: number };
type HistoryState = { status: "idle" | "loading" } | { status: "ready"; data: History } | { status: "error"; error: string };

const HOUR = 3_600_000;
const WINDOWS = [
  { value: 24, label: "24h" },
  { value: 168, label: "7d" },
  { value: 720, label: "30d" },
];
const usd0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const price = (n: number) => (!Number.isFinite(n) ? "—" : n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(4) : n.toPrecision(4));
const utc = (t: number) => new Date(t).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

// Amounts in the primary asset: dollars for USD, otherwise the token symbol.
function money(n: number, unit: string, signed = false) {
  if (!Number.isFinite(n)) return "—";
  const sign = signed ? (n > 0 ? "+" : n < 0 ? "−" : "") : n < 0 ? "−" : "";
  const a = Math.abs(n);
  if (unit === "USD") return sign + (a >= 1000 ? usd0 : usd2).format(a);
  return `${sign}${a >= 1000 ? a.toLocaleString("en-US", { maximumFractionDigits: 2 }) : a.toPrecision(a >= 1 ? 6 : 4).replace(/\.?0+$/, "")} ${unit}`;
}

function useWidth(min = 320): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(min, Math.round(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, [min]);
  return [ref, width];
}

// Hourly history per pool, fetched one at a time and kept for the session: editing the
// deposit or range re-runs the replay without fetching again.
const historyCache = new Map<string, HistoryState>();
function useHistories(pools: SimPool[], enabled: boolean): HistoryState[] {
  const keys = enabled ? pools.map(poolKey).join(",") : "";
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    (async () => {
      for (const pool of pools) {
        const key = poolKey(pool);
        const current = historyCache.get(key)?.status;
        if (current === "ready" || current === "loading") continue;
        historyCache.set(key, { status: "loading" });
        if (active) setTick((n) => n + 1);
        try {
          const response = await fetch(`/api/pool-history?pool=${encodeURIComponent(`${pool.network}:${pool.address}`)}`);
          const body = await response.json();
          if (!response.ok) throw new Error(body.error || "Price history is unavailable.");
          historyCache.set(key, { status: "ready", data: body });
        } catch (error) {
          historyCache.set(key, { status: "error", error: (error as Error).message });
        }
        if (active) setTick((n) => n + 1);
      }
    })();
    return () => {
      active = false;
    };
    // `keys` is the identity of the pool list, which is what decides when history is fetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, enabled]);
  return pools.map((pool) => historyCache.get(poolKey(pool)) ?? { status: enabled ? "loading" : "idle" });
}

function Chips<T extends string | number>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[];
}) {
  return (
    <span className="t-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className="t-opt" aria-pressed={value === o.value} disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  unit,
  invalid,
  ...rest
}: { id: string; label: string; value: string; onChange: (value: string) => void; unit?: string; invalid?: boolean } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value" | "id"
>) {
  return (
    <div className="t-fldwrap">
      <label className="t-lbl" htmlFor={id}>
        {label}
      </label>
      <div className={`t-fld ${invalid ? "is-invalid" : ""}`}>
        <input id={id} type="number" inputMode="decimal" step="any" className="num" value={value} aria-invalid={!!invalid} autoComplete="off" onChange={(e) => onChange(e.target.value)} {...rest} />
        {unit ? <span className="unit">{unit}</span> : null}
      </div>
    </div>
  );
}

type Row = {
  key: string;
  name: string;
  dex: string | null;
  color: string;
  data: History;
  feePct: number | null;
  feeRate: number | null;
  lpShare: number | undefined;
  feeSource: string | null | undefined;
  off: SimResult | { error: string };
  on: SimResult | { error: string };
  sim: SimResult | { error: string };
  other: SimResult | { error: string };
};
type GoodRow = Row & { sim: SimResult; other: SimResult };
const good = (row: Row): row is GoodRow => !("error" in row.sim && row.sim.error);

// Price with the range in force each hour, out-of-range hours shaded and rebalances marked.
function RangeChart({ sim, base, quote, unit }: { sim: SimResult; base: string; quote: string; unit: string }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const s = sim.series;
  const H = 260, L = 62, R = 12, T = 12, B = 24, plotW = width - L - R, plotH = H - T - B;
  const t0 = s[0].t, t1 = s[s.length - 1].t || t0 + 1;
  const values = s.flatMap((p) => [p.close, p.pa, p.pb]);
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.06 || hi * 0.01;
  lo -= pad;
  hi += pad;
  const x = (t: number) => L + ((t - t0) / (t1 - t0 || 1)) * plotW;
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * plotH;
  const step = s.length > 1 ? x(s[1].t) - x(s[0].t) : plotW;
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / 5);
  const dayTicks = s.filter((p, i) => i === 0 || new Date(p.t).getUTCDate() !== new Date(s[i - 1].t).getUTCDate());
  const labelEvery = Math.ceil(dayTicks.length / Math.max(2, Math.floor(plotW / 70)));
  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const t = t0 + ((((event.clientX - box.left) / box.width) * width - L) / plotW) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < s.length; i++) if (Math.abs(s[i].t - t) < Math.abs(s[best].t - t)) best = i;
    setHover(best);
  };
  const h = hover != null ? s[hover] : null;
  return (
    <div className="wl-chart" ref={ref}>
      <svg
        viewBox={`0 0 ${width} ${H}`}
        width="100%"
        height={H}
        role="img"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        aria-label={`${base}/${quote} price over the window with the position range; ${sim.rebalances} rebalances; in range ${Math.round(sim.timeInRange * 100)}% of the time`}
      >
        {s.map((p, i) => (i > 0 && p.state !== "in" ? <rect key={`o${i}`} x={x(s[i - 1].t)} y={T} width={Math.max(1, step)} height={plotH} className={p.state === "out" ? "rs-out" : "rs-cross"} /> : null))}
        {s.map((p, i) => (i > 0 ? <rect key={`b${i}`} x={x(s[i - 1].t)} y={y(p.pb)} width={Math.max(1, step) + 0.5} height={Math.max(1, y(p.pa) - y(p.pb))} className="rs-band" /> : null))}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={width - R} y1={y(v)} y2={y(v)} className="wl-grid" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="wl-axis">
              {price(v)}
            </text>
          </g>
        ))}
        {dayTicks.map((p, i) =>
          i % labelEvery === 0 ? (
            <text key={p.t} x={x(p.t)} y={H - 6} textAnchor="middle" className="wl-axis">
              {sim.hours <= 30 ? new Date(p.t).toISOString().slice(11, 16) : day(p.t)}
            </text>
          ) : null,
        )}
        <polyline points={s.map((p) => `${x(p.t)},${y(p.close)}`).join(" ")} className="rs-price" />
        {sim.events.map((e) => (
          <g key={e.t}>
            <circle cx={x(e.t)} cy={y(e.price)} r="5" className="rs-event" />
            <text x={x(e.t)} y={y(e.price) - 9} textAnchor="middle" className="rs-event-label">
              {e.rebalanceCount}
            </text>
          </g>
        ))}
        {h ? <line x1={x(h.t)} x2={x(h.t)} y1={T} y2={T + plotH} className="rs-cursor" /> : null}
      </svg>
      {h ? (
        <div className="wl-tip rs-tip" style={{ left: `${(x(h.t) / width) * 100}%`, top: 8 }}>
          <span className="d">{utc(h.t)}</span>
          <br />
          price <b className="w">{price(h.close)}</b> <span className="d">{quote}</span> · range {price(h.pa)}–{price(h.pb)}
          <br />
          <span className={h.state === "in" ? "g" : h.state === "out" ? "r" : "y"}>
            {h.state === "in" ? "■ in range" : h.state === "out" ? "■ out of range, earning nothing" : "■ crossed a bound"}
          </span>
          <br />
          {h.poolFees == null ? (
            <span className="d">pool fees unknown</span>
          ) : (
            <>
              pool fees {money(h.poolFees, unit)} · your share {h.share == null ? "—" : `${(h.share * 100).toPrecision(2)}%`}
              <br />
              you earned <b className="w">{money(h.state === "cross" ? (h.earnedUpper ?? 0) : (h.earned ?? 0), unit)}</b>
              {h.state === "cross" ? <span className="d"> (upper scenario only)</span> : null}
            </>
          )}
          {h.event ? (
            <>
              <br />
              <span className="y">
                rebalance #{h.event.rebalanceCount}: −{money(h.event.penalty, unit)}
              </span>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="wl-legend rs-legend">
        <span>
          <span className="rs-key rs-key-price" />
          price
        </span>
        <span>
          <span className="rs-key rs-key-band" />
          your range
        </span>
        <span>
          <span className="rs-key rs-key-out" />
          out of range
        </span>
        <span>
          <span className="rs-key rs-key-cross" />
          crossed a bound
        </span>
        {sim.rebalances > 0 ? (
          <span>
            <span className="rs-key rs-key-event" />
            rebalance
          </span>
        ) : null}
      </div>
    </div>
  );
}

// Cumulative estimated fees, one line per pool in its watchlist colour.
function FeesChart({ rows, unit }: { rows: GoodRow[]; unit: string }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const lines = rows.filter((r) => r.sim.series.length > 1 && r.sim.feesKnown);
  if (!lines.length) {
    return (
      <p className="d" ref={ref as React.RefObject<HTMLParagraphElement | null>}>
        No fee estimate yet: enter a fee tier for at least one pool.
      </p>
    );
  }
  const H = 200, L = 62, R = 12, T = 10, B = 24, plotW = width - L - R, plotH = H - T - B;
  const t0 = Math.min(...lines.map((r) => r.sim.series[0].t));
  const t1 = Math.max(...lines.map((r) => r.sim.series[r.sim.series.length - 1].t));
  const max = Math.max(...lines.flatMap((r) => r.sim.series.map((p) => p.fees)), 0) || 1;
  const x = (t: number) => L + ((t - t0) / (t1 - t0 || 1)) * plotW;
  const y = (v: number) => T + plotH - (v / max) * plotH;
  const at = (series: SimResult["series"], t: number) => {
    let best = series[0];
    for (const p of series) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    return best;
  };
  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setHover(Math.max(t0, Math.min(t1, t0 + ((((event.clientX - box.left) / box.width) * width - L) / plotW) * (t1 - t0))));
  };
  return (
    <div className="wl-chart" ref={ref}>
      <svg viewBox={`0 0 ${width} ${H}`} width="100%" height={H} role="img" aria-label="Cumulative estimated fees for each pool over the window" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={width - R} y1={y(max * f)} y2={y(max * f)} className="wl-grid" />
            <text x={L - 8} y={y(max * f) + 4} textAnchor="end" className="wl-axis">
              {money(max * f, unit)}
            </text>
          </g>
        ))}
        <text x={L} y={H - 6} className="wl-axis">
          {day(t0)}
        </text>
        <text x={width - R} y={H - 6} textAnchor="end" className="wl-axis">
          {day(t1)}
        </text>
        {lines.map((r) => (
          <polyline key={r.key} points={r.sim.series.map((p) => `${x(p.t)},${y(p.fees)}`).join(" ")} fill="none" strokeWidth="2" strokeLinejoin="round" style={{ stroke: r.color }} />
        ))}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + plotH} className="rs-cursor" /> : null}
        {hover != null
          ? lines.map((r) => {
              const p = at(r.sim.series, hover);
              return <circle key={r.key} cx={x(p.t)} cy={y(p.fees)} r="4" style={{ fill: r.color }} className="rs-dot" />;
            })
          : null}
      </svg>
      {hover != null ? (
        <div className="wl-tip rs-tip" style={{ left: `${(x(hover) / width) * 100}%`, top: 8 }}>
          <span className="d">{utc(at(lines[0].sim.series, hover).t)}</span>
          {lines.map((r) => (
            <div key={r.key}>
              <span className="wl-swatch" style={{ background: r.color }} aria-hidden="true" />
              {r.name} <b className="w">{money(at(r.sim.series, hover).fees, unit)}</b>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

type Draft = { amount: string; primary: string; hours: number; width: string; mode: "off" | "on"; costs: string; shareMode: "tvl" | "fixed"; sharePct: string };

/** Replays one deposit into every watched pool over the last 24 hours, 7 days or 30 days, and compares it with holding. */
export function WatchlistSim({ pools, colors }: { pools: SimPool[]; colors: readonly string[] }) {
  // Inputs are drafts until Run: the replay (and the history fetch) uses the last run's values.
  const [applied, setApplied] = useState<Draft | null>(null);
  const histories = useHistories(pools, !!applied);
  const [amount, setAmount] = useState("10000");
  const [primary, setPrimary] = useState("usd");
  const [hours, setHours] = useState(720);
  const [width, setWidth] = useState("10");
  const [mode, setMode] = useState<"off" | "on">("off");
  const [costs, setCosts] = useState("10");
  const [shareMode, setShareMode] = useState<"tvl" | "fixed">("tvl");
  const [sharePct, setSharePct] = useState("1");
  const [feeOverride, setFeeOverride] = useState<Record<string, string>>({});
  const [chartKey, setChartKey] = useState<string | null>(null);

  const ready = pools
    .map((pool, i) => ({ pool, history: histories[i] }))
    .filter((r): r is { pool: SimPool; history: { status: "ready"; data: History } } => r.history.status === "ready" && r.history.data.candles.length > 1);
  const loading = histories.some((h) => h.status === "loading");

  // A token can be the primary asset only if every pool holds it (same chain and address, either side).
  const tokenId = (network: string, token: TokenMeta) => (token?.address ? `${network}:${token.address}` : null);
  const tokenChoices =
    ready.length > 0
      ? [ready[0].history.data.base, ready[0].history.data.quote]
          .map((token) => ({ id: tokenId(ready[0].pool.network, token), symbol: token?.symbol ?? "?" }))
          .filter(
            (choice): choice is { id: string; symbol: string } =>
              !!choice.id && ready.every((r) => [r.history.data.base, r.history.data.quote].some((t) => tokenId(r.pool.network, t) === choice.id)),
          )
      : [];
  const draft: Draft = { amount, primary, hours, width, mode, costs, shareMode, sharePct };
  const run = applied ?? draft;
  const stale = !!applied && JSON.stringify(draft) !== JSON.stringify(applied);
  const primaryChoice = tokenChoices.find((c) => c.id === run.primary);
  const draftChoice = tokenChoices.find((c) => c.id === primary);
  const unit = primaryChoice ? primaryChoice.symbol : "USD";
  const roleFor = (data: History): Primary => (!primaryChoice ? "usd" : tokenId(data.network, data.base) === run.primary ? "base" : "quote");

  const coverage = ready.map((r) => (r.history.data.candles[r.history.data.candles.length - 1].t - r.history.data.candles[0].t) / HOUR);
  const windowOk = (h: number) => ready.length > 0 && coverage.every((c) => c >= h * 0.9);
  const activeHours = windowOk(run.hours) ? run.hours : ([...WINDOWS].reverse().find((w) => windowOk(w.value))?.value ?? 24);
  const span = commonWindow(
    ready.map((r) => r.history.data.candles),
    activeHours,
  );

  const deposit = Number(run.amount);
  const widthPct = Number(run.width);
  const costsUsd = Number(run.costs) || 0;
  const rows: Row[] = !applied
    ? []
    : ready.map((r, i) => {
        const candles = span.candles[i];
        const key = poolKey(r.pool);
        const pct = feeOverride[key] !== undefined ? Number(feeOverride[key]) : r.pool.fee;
        // Only the LPs' part of the swap fee counts, when the protocol API reports its cut.
        const lpShare = (r.pool.lpShare ?? 0) > 0 ? (r.pool.lpShare as number) : 1;
        const feeRate = pct != null && Number.isFinite(pct) && feeOverride[key] !== "" ? (pct / 100) * lpShare : null;
        const role = roleFor(r.history.data);
        const last = candles[candles.length - 1];
        const args: SimInput = {
          candles,
          deposit,
          primary: role,
          widthPct,
          feeRate,
          costs: last ? costsUsd / primaryUsd(last, role) : 0,
          share: run.shareMode === "fixed" ? { mode: "fixed", pct: Number(run.sharePct) } : { mode: "tvl", tvlUsd: r.pool.tvl },
        };
        const off = simulate({ ...args, rebalance: false });
        const on = simulate({ ...args, rebalance: true });
        return {
          key,
          name: r.pool.name,
          dex: r.pool.dex,
          color: colors[r.pool.slot],
          data: r.history.data,
          feePct: pct,
          feeRate,
          lpShare: r.pool.lpShare,
          feeSource: r.pool.feeSource,
          off,
          on,
          sim: run.mode === "on" ? on : off,
          other: run.mode === "on" ? off : on,
        };
      });
  const draftValid = Number(amount) > 0 && Number(width) > 0 && Number(width) < 100;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draftValid) setApplied(draft);
  };

  const failed = rows.find((r) => !good(r));
  const error = failed && "error" in failed.sim ? failed.sim.error : undefined;
  const okRows = rows.filter(good);
  const chartRow = okRows.find((r) => r.key === chartKey) ?? okRows[0];

  // Switching the primary asset converts the deposit at the latest price, so the amount means the same.
  const changePrimary = (next: string) => {
    const sample = ready[0];
    if (sample && Number(amount) > 0) {
      const lastCandle = sample.history.data.candles[sample.history.data.candles.length - 1];
      const roleOf = (id: string): Primary => (id === "usd" ? "usd" : tokenId(sample.pool.network, sample.history.data.base) === id ? "base" : "quote");
      const converted = (Number(amount) * primaryUsd(lastCandle, roleOf(primary))) / primaryUsd(lastCandle, roleOf(next));
      setAmount(String(Number(converted.toPrecision(converted >= 1000 ? 6 : 4))));
    }
    setPrimary(next);
  };

  if (!pools.length) return null;
  const sentence = (sim: SimResult) => {
    const r = sim.result;
    return (
      <>
        Your <b className="w">{money(r.start, unit)}</b> would have ended at <b className="w">{money(r.ending, unit)}</b>. You earned <b className="w">{money(r.fees, unit)}</b> in fees and{" "}
        {r.pnl >= 0 ? "gained" : "lost"} <b className={r.pnl >= 0 ? "g" : "r"}>{money(Math.abs(r.pnl), unit)}</b> overall. You finished{" "}
        <b className={r.vsHolding >= 0 ? "g" : "r"}>{money(Math.abs(r.vsHolding), unit)}</b> {r.vsHolding >= 0 ? "ahead of" : "behind"} holding.
      </>
    );
  };
  const cell = (fn: (row: GoodRow) => ReactNode, cls?: (row: GoodRow) => string) =>
    okRows.map((row) => (
      <td key={row.key} className={`l ${cls ? cls(row) : ""}`}>
        {fn(row)}
      </td>
    ));

  return (
    <section className="t-panel" id="panel-4" aria-labelledby="wl-sim-title">
      <div className="t-ttl">
        <h2 id="wl-sim-title">
          <b className="k">[4]</b> Simulate a deposit
        </h2>
        <InfoButton label="Simulate a deposit">
          Replays one deposit in a ±X% price range in every watched pool over the last 24 hours, 7 days or 30 days of hourly prices, then compares the ending value with simply holding
          the tokens. Fees are estimates: hourly volume × fee tier × your assumed share of the pool’s liquidity, counted only while the price is in range. Choose whether to keep the
          range or rebalance (1% cost) when the price leaves it, then press Run.
        </InfoButton>
        <span className="d">replay the same deposit in each pool</span>
      </div>
      <div className="t-ttl-r">{span.start && span.end ? `${day(span.start)} – ${day(span.end)} · hourly · UTC` : ""}</div>

      <form className="rs-controls" onSubmit={submit}>
        <Field id="rs-amount" label="Deposit" value={amount} onChange={setAmount} unit={draftChoice ? draftChoice.symbol : "USD"} min="0" invalid={!(Number(amount) > 0)} />
        <div className="t-fldwrap">
          <span className="t-lbl">In</span>
          <Chips label="Primary asset" value={draftChoice ? primary : "usd"} onChange={changePrimary} options={[{ value: "usd", label: "USD" }, ...tokenChoices.map((c) => ({ value: c.id, label: c.symbol }))]} />
        </div>
        <div className="t-fldwrap">
          <span className="t-lbl">Window</span>
          <Chips
            label="Window"
            value={applied ? (windowOk(hours) ? hours : activeHours) : hours}
            onChange={setHours}
            options={WINDOWS.map((w) => ({ ...w, disabled: !!applied && ready.length > 0 && !windowOk(w.value), title: windowOk(w.value) ? undefined : "Not enough history in every pool" }))}
          />
        </div>
        <Field id="rs-width" label="Range ± around the opening price" value={width} onChange={setWidth} unit="%" min="0" max="100" invalid={!(Number(width) > 0 && Number(width) < 100)} />
        <div className="t-fldwrap">
          <span className="t-lbl">When price leaves the range</span>
          <Chips
            label="Rebalance"
            value={mode}
            onChange={setMode}
            options={[
              { value: "off", label: "Hold range" },
              { value: "on", label: "Rebalance (−1%)" },
            ]}
          />
        </div>
        <Field id="rs-costs" label="Entry + exit costs" value={costs} onChange={setCosts} unit="USD" min="0" />
        <div className="t-fldwrap rs-share">
          <span className="t-lbl">Your share of in-range liquidity</span>
          <Chips
            label="Liquidity share"
            value={shareMode}
            onChange={setShareMode}
            options={[
              { value: "tvl", label: "Deposit ÷ (TVL + deposit)" },
              { value: "fixed", label: "Set %" },
            ]}
          />
        </div>
        {shareMode === "fixed" ? <Field id="rs-share" label="Share" value={sharePct} onChange={setSharePct} unit="%" min="0" max="100" /> : null}
        <div className="rs-run">
          <button type="submit" className="t-btn rs-run-btn" disabled={!draftValid || (!!applied && loading)}>
            {applied && loading ? "Loading history…" : applied ? "Run again" : "Run simulation"}
          </button>
          <span className={`t-note ${stale ? "y" : ""}`} role="status">
            {!applied
              ? `Replays your deposit in ${pools.length} watched ${pools.length === 1 ? "pool" : "pools"} over the selected window.`
              : stale
                ? "Inputs changed. Press run again to update the results."
                : "Results below use these inputs."}
          </span>
        </div>
      </form>

      {loading && !rows.length ? (
        <div className="rs-loading" aria-busy="true">
          <p className="t-note">
            Loading 30 days of hourly prices for {pools.length} {pools.length === 1 ? "pool" : "pools"}…
          </p>
          <Skeleton style={{ width: "100%", height: 160 }} />
        </div>
      ) : null}
      {histories.map((h, i) =>
        h.status === "error" ? (
          <p key={poolKey(pools[i])} className="t-note r">
            {pools[i].name}: {h.error}
          </p>
        ) : null,
      )}
      {error ? (
        <p className="t-note r" role="alert">
          {error}
        </p>
      ) : null}

      {okRows.length > 0 && !error && chartRow ? (
        <>
          <p className="rs-lead">
            {okRows.length > 1 ? (
              <>
                <span className="wl-swatch" style={{ background: chartRow.color }} aria-hidden="true" />
                {chartRow.name}
                {chartRow.dex ? ` on ${chartRow.dex}` : ""}:{" "}
              </>
            ) : null}
            {chartRow.sim.feesKnown ? sentence(chartRow.sim) : <>Fees can’t be estimated for {chartRow.name} without a fee tier. Enter one in the table.</>}
          </p>

          <div className="t-scroll">
            <table className="t-table wl-compare rs-table num">
              <thead>
                <tr>
                  <th className="l wl-metric">result</th>
                  {okRows.map((row) => (
                    <th key={row.key} className="l wl-col">
                      <div className="wl-head">
                        <span className="wl-swatch" style={{ background: row.color }} aria-hidden="true" />
                        <span className="wl-name">
                          <span className="w">{row.name}</span>
                          <span className="d">{row.dex ?? row.data.network}</span>
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="l d">starting capital</td>
                  {cell((r) => money(r.sim.result.start, unit))}
                </tr>
                <tr>
                  <td className="l d">ending token value before fees</td>
                  {cell((r) => money(r.sim.result.lpBeforeFees, unit))}
                </tr>
                <tr>
                  <td className="l d">your estimated fees</td>
                  {cell((r) =>
                    !r.sim.feesKnown ? (
                      <span className="d">needs a fee tier</span>
                    ) : (
                      <>
                        {money(r.sim.result.fees, unit)}
                        {r.sim.upper.fees - r.sim.result.fees > 1e-9 ? <span className="d"> · up to {money(r.sim.upper.fees, unit)}</span> : null}
                      </>
                    ),
                  )}
                </tr>
                <tr>
                  <td className="l d">entry and exit costs</td>
                  {cell((r) => money(-r.sim.result.costs, unit))}
                </tr>
                {run.mode === "on" ? (
                  <tr>
                    <td className="l d">rebalance penalties</td>
                    {cell((r) => (
                      <>
                        {money(-r.sim.penalties, unit)} <span className="d">({r.sim.rebalances}×, already in token value)</span>
                      </>
                    ))}
                  </tr>
                ) : null}
                <tr className="rs-strong">
                  <td className="l">ending value</td>
                  {cell((r) => (
                    <b className="w">{money(r.sim.result.ending, unit)}</b>
                  ))}
                </tr>
                <tr className="rs-strong">
                  <td className="l">profit or loss</td>
                  {cell(
                    (r) => (
                      <b>
                        {money(r.sim.result.pnl, unit, true)} ({r.sim.result.pnlPct > 0 ? "+" : r.sim.result.pnlPct < 0 ? "−" : ""}
                        {Math.abs(r.sim.result.pnlPct).toFixed(2)}%)
                      </b>
                    ),
                    (r) => (r.sim.result.pnl >= 0 ? "g" : "r"),
                  )}
                </tr>
                <tr>
                  <td className="l d">holding the original tokens</td>
                  {cell((r) => money(r.sim.result.holding, unit))}
                </tr>
                <tr className="rs-strong">
                  <td className="l">difference vs holding</td>
                  {cell(
                    (r) => <b>{money(r.sim.result.vsHolding, unit, true)}</b>,
                    (r) => (r.sim.result.vsHolding >= 0 ? "g" : "r"),
                  )}
                </tr>
                <tr>
                  <td className="l d">time in range</td>
                  {cell((r) => `${Math.round(r.sim.timeInRange * 100)}%`)}
                </tr>
                <tr>
                  <td className="l d">{run.mode === "on" ? "if you held the range instead" : "if you rebalanced instead"}</td>
                  {cell((r) => (
                    <>
                      {money(r.other.result.ending, unit)}{" "}
                      <span className="d">
                        · {r.other.rebalances} rebalances{r.other.penalties > 0 ? `, −${money(r.other.penalties, unit)}` : ""}
                      </span>
                    </>
                  ))}
                </tr>
                <tr>
                  <td className="l d">range at entry</td>
                  {cell((r) => (
                    <>
                      {price(r.sim.entry.lower)}–{price(r.sim.entry.upper)}{" "}
                      <span className="d">
                        {r.data.quote?.symbol} per {r.data.base?.symbol}
                      </span>
                    </>
                  ))}
                </tr>
                <tr>
                  <td className="l d">fee tier used</td>
                  {okRows.map((row) => (
                    <td key={row.key} className="l">
                      <span className="rs-fee">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="num"
                          aria-label={`Fee tier for ${row.name}`}
                          value={feeOverride[row.key] ?? (row.feePct != null && Number.isFinite(row.feePct) ? row.feePct : "")}
                          placeholder="enter %"
                          onChange={(e) => setFeeOverride((o) => ({ ...o, [row.key]: e.target.value }))}
                        />
                        %
                      </span>
                      <span className="d">
                        {" "}
                        {feeOverride[row.key] !== undefined ? "yours" : (row.feeSource ?? "unknown")}
                        {(row.lpShare ?? 0) > 0 && (row.lpShare as number) < 1 ? ` · LPs get ${Math.round((row.lpShare as number) * 100)}%` : ""}
                      </span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="l d">data</td>
                  {cell((r) => (
                    <span className="d">
                      {r.sim.hours}h of closes{r.sim.gaps ? ` · ${r.sim.gaps}h missing` : ""}
                      {r.sim.crossingHours ? ` · ${r.sim.crossingHours}h crossed a bound` : ""}
                    </span>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="rs-chart-head">
            <h3 className="t-sect">Price and range</h3>
            {okRows.length > 1 ? (
              <Chips label="Pool shown" value={chartRow.key} onChange={setChartKey} options={okRows.map((r) => ({ value: r.key, label: r.dex ? `${r.name} · ${r.dex}` : r.name }))} />
            ) : null}
          </div>
          <RangeChart sim={chartRow.sim} base={chartRow.data.base?.symbol ?? "?"} quote={chartRow.data.quote?.symbol ?? "?"} unit={unit} />

          <h3 className="t-sect">Cumulative fees</h3>
          <div className="wl-legend">
            {okRows.map((r) => (
              <span key={r.key}>
                <span className="wl-swatch" style={{ background: r.color }} aria-hidden="true" />
                {r.name}
              </span>
            ))}
          </div>
          <FeesChart rows={okRows} unit={unit} />

          <details className="t-details wl-table-view">
            <summary>
              Daily results for {chartRow.name}
              {chartRow.dex ? ` · ${chartRow.dex}` : ""}
            </summary>
            <div className="t-scroll">
              <table className="t-table num">
                <thead>
                  <tr>
                    <th className="l">day (UTC)</th>
                    <th>in range</th>
                    <th>fees today</th>
                    <th>fees to date</th>
                    <th>rebalances</th>
                    <th>penalty</th>
                    <th>LP value</th>
                  </tr>
                </thead>
                <tbody>
                  {chartRow.sim.daily.map((d) => (
                    <tr key={d.date}>
                      <td className="l d">{d.date}</td>
                      <td>
                        {d.inRangeHours}/{d.hours}h
                      </td>
                      <td>{money(d.feesToday, unit)}</td>
                      <td>{money(d.feesToDate ?? 0, unit)}</td>
                      <td>{d.rebalancesToday}</td>
                      <td>{d.penaltyToday ? money(-d.penaltyToday, unit) : "—"}</td>
                      <td>{money(d.lpValue ?? 0, unit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          <p className="t-note">
            Estimates, not a record of real payouts. Fees = hourly volume × fee tier × the LPs’ part of it (where the protocol reports its cut) × your assumed share of in-range
            liquidity, counted only in hours the price stayed inside your range (“up to” adds hours that touched a bound). The TVL share uses today’s TVL as a stand-in for active
            liquidity, which usually understates a narrow range’s share. Ranges are not snapped to each pool’s ticks. Exits trigger on hourly closes, so a move out and back within an
            hour is missed. Rebalancing charges 1% of the position at each exit and re-centres the range on that close. Price history from GeckoTerminal.
          </p>
        </>
      ) : null}
    </section>
  );
}
