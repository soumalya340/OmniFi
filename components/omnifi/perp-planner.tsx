"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CandleChart } from "./chart";
import { InfoButton } from "./info";
import { makeCandles } from "@/lib/omnifi/candles";
import { requiredLev, tradeAt } from "@/lib/omnifi/calc";
import {
  FALLBACK,
  FRAMES,
  FUNDING,
  NEWS,
  PRESET_LEV,
  QUICK_LEV,
  RISK,
  SCENARIO,
} from "@/lib/omnifi/constants";
import { fmt, money, pct, px, sgn, tone, usd } from "@/lib/omnifi/format";
import { useOmni } from "@/lib/omnifi/store";

function firstQuery(q: Record<string, string | string[] | undefined> | undefined, key: string) {
  const v = q?.[key];
  return Array.isArray(v) ? v[0] : v;
}

export function PerpPlanner({
  initialQuery,
}: {
  initialQuery?: Record<string, string | string[] | undefined>;
}) {
  const { s, patch, persist, toast } = useOmni();
  const [tliq, setTliq] = useState("78");

  useEffect(() => {
    const symbol = firstQuery(initialQuery, "symbol");
    const side = firstQuery(initialQuery, "side");
    const margin = firstQuery(initialQuery, "margin");
    const leverage = firstQuery(initialQuery, "leverage");
    const entry = firstQuery(initialQuery, "entry");
    const mark = firstQuery(initialQuery, "mark");
    const next: Partial<typeof s> = {};
    if (symbol && RISK.includes(symbol as (typeof RISK)[number])) next.symbol = symbol;
    if (side === "long" || side === "short") next.side = side;
    if (margin && Number.isFinite(+margin)) next.margin = +margin;
    if (leverage && Number.isFinite(+leverage)) next.lev = Math.max(1, Math.min(250, +leverage));
    if (entry && Number.isFinite(+entry)) next.entry = +entry;
    if (mark && Number.isFinite(+mark)) {
      next.mark = +mark;
      next.scen = +mark;
    }
    if (Object.keys(next).length) {
      if (next.entry !== undefined || next.mark !== undefined) {
        // A full trade link keeps its own prices.
        next.seeded = true;
      } else if (next.symbol) {
        // A link that only names a pair starts from that pair's price, then follows the first live quote.
        const price = FALLBACK[next.symbol];
        Object.assign(next, { entry: price, mark: price, scen: price, seeded: false });
      }
      patch(next);
    }
  }, [initialQuery, patch]);

  const quote = s.source === "binance" ? "USDC" : "USD";
  const T = tradeAt(s.lev, s.entry, s.mark, s.margin, s.side);
  const scen = s.scen || T.mark;
  const outcome = T.atPrice(scen);
  const liqed = T.direction === 1 ? scen <= T.liquidation : scen >= T.liquidation;
  const live = s.live.price;
  const feedMap = {
    live: ["g", "● live"],
    stale: ["r", "● stale"],
    connecting: ["y", "● connecting"],
  } as const;
  const [fc, fl] = feedMap[s.live.status] || feedMap.connecting;
  const lo = Math.min(T.entry, T.liquidation) * 0.5;
  const hi = Math.max(T.entry, T.liquidation) * 1.5;
  const fill = Math.max(0, Math.min(100, ((scen - lo) / (hi - lo)) * 100));
  const sliderVal = Math.round(((scen - lo) / (hi - lo)) * 1000);
  const move = (scen / T.entry - 1) * 100;
  const vsNow = (scen / T.mark - 1) * 100;
  const left = liqed ? 0 : Math.max(0, T.margin + (outcome?.gross ?? 0));
  const share = Math.min(1, left / (T.margin || 1));
  const q24 = s.quotes[s.symbol]?.chg;
  const viewLabel = !Number.isFinite(q24) ? "—" : Math.abs(q24) < 1 ? "sideways" : q24 > 0 ? "up" : "down";
  const desired = Number(tliq);
  const lv = requiredLev(s.entry, desired, s.side);
  const levels = [...new Set([...PRESET_LEV, s.lev])].sort((a, b) => a - b);
  const candles = useMemo(
    () => makeCandles(s.mark || FALLBACK[s.symbol] || 100, s.frame === "1m" ? 88 : 120),
    [s.mark, s.symbol, s.frame],
  );
  const last = candles[candles.length - 1];
  const plo = Math.min(T.liquidation, scen, T.entry, T.mark) * 0.97;
  const phi = Math.max(T.liquidation, scen, T.entry, T.mark) * 1.03;
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - plo) / (phi - plo || 1)) * 100));
  const il = pos(T.liquidation);
  const zone = T.direction === 1 ? { left: 0, width: `${il}%` } : { left: `${il}%`, right: 0 };
  const pins = [
    { key: "entry", v: T.entry, cls: "top", color: "var(--t-text)", label: "entry " + px(T.entry), skip: false },
    { key: "liq", v: T.liquidation, cls: "bot", color: "var(--t-red)", label: "liq " + px(T.liquidation), skip: false },
    {
      key: "now",
      v: T.mark,
      cls: "top",
      color: "var(--t-dim)",
      label: "now " + px(T.mark),
      skip: Math.abs(pos(T.mark) - pos(T.entry)) < 12,
    },
    {
      key: "scen",
      v: scen,
      cls: "bot dot",
      color: liqed ? "var(--t-red)" : "var(--t-key)",
      label: "scenario " + px(scen),
      skip: Math.abs(pos(scen) - il) < 14,
    },
  ];
  const edge = (x: number) => (x < 8 ? "translateX(0)" : x > 92 ? "translateX(-100%)" : "translateX(-50%)");

  return (
    <section className="view on" id="v-perp-planner">
      <div className="t-intro">
        <h1>Perp Planner</h1>
        <p>
          A perpetual future is a leveraged bet on a price rising or falling. Enter your margin, leverage and entry to
          see the profit or loss at any price and where the position would be liquidated. Fees and funding are not
          included, and nothing here places an order.
        </p>
      </div>
      <div className="t-grid t-g-setup">
        <section className="t-panel" id="panel-1">
          <div className="t-ttl">
            <h2>
              <b className="k">[1]</b> Trade setup
            </h2>
            <InfoButton
              label="About Trade setup"
              text="Describe the trade: pair, long or short, margin, leverage, entry and current price. Nothing here places an order."
            />
          </div>
          <div className="t-row t-row-top">
            <label className="d" htmlFor="field-symbol">
              Pair
            </label>
            <select
              id="field-symbol"
              className="t-sel"
              value={s.symbol}
              onChange={(e) => {
                // A new pair resets the prices to that pair's quote, so entry never carries over from another asset.
                const symbol = e.target.value;
                const price = s.quotes[symbol]?.price || FALLBACK[symbol];
                patch({ symbol, live: { ...s.live, price }, entry: price, mark: price, scen: price });
                setTliq(String(+(price * (s.side === "long" ? 0.9 : 1.1)).toPrecision(4)));
                persist();
              }}
            >
              {RISK.map((a) => (
                <option key={a} value={a}>
                  {a}-{quote}
                </option>
              ))}
            </select>
          </div>
          <div className="t-row">
            <span className="d">Side</span>
            <span className="t-chips" role="group" aria-label="Position direction">
              {(["long", "short"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className={`t-opt ${side}`}
                  data-side={side}
                  aria-pressed={s.side === side}
                  onClick={() => {
                    patch({ side });
                    persist();
                  }}
                >
                  {side === "long" ? "↗ Long" : "↘ Short"}
                </button>
              ))}
            </span>
          </div>
          <div className="t-grid t-pair">
            <div className="t-fldwrap">
              <label className="t-lbl" htmlFor="field-margin">
                Margin
              </label>
              <div className="t-fld">
                <input
                  id="field-margin"
                  className="num"
                  value={s.margin}
                  inputMode="decimal"
                  onChange={(e) => {
                    patch({ margin: Math.max(0, +e.target.value || 0) });
                    persist();
                  }}
                />
                <span className="unit">USDC</span>
              </div>
            </div>
          </div>
          <div className="t-row" style={{ marginTop: 16 }}>
            <label className="d" htmlFor="field-leverage">
              Leverage
            </label>
            <span className="t-lev">
              <button
                type="button"
                className="t-btn"
                aria-label="Decrease leverage"
                onClick={() => {
                  patch({ lev: Math.max(1, s.lev - 1) });
                  persist();
                }}
              >
                −
              </button>
              <span className="t-lev-v">
                <input
                  id="field-leverage"
                  className="num"
                  value={s.lev}
                  inputMode="numeric"
                  onChange={(e) => {
                    patch({ lev: Math.max(1, Math.min(250, Math.round(+e.target.value || 1))) });
                    persist();
                  }}
                />
                ×
              </span>
              <button
                type="button"
                className="t-btn"
                aria-label="Increase leverage"
                onClick={() => {
                  patch({ lev: Math.min(250, s.lev + 1) });
                  persist();
                }}
              >
                +
              </button>
            </span>
          </div>
          <div className="t-chips t-chips-end" id="lev-chips">
            {QUICK_LEV.map((l) => (
              <button
                key={l}
                type="button"
                className="t-opt"
                aria-pressed={l === s.lev}
                onClick={() => {
                  patch({ lev: l });
                  persist();
                }}
              >
                {l}×
              </button>
            ))}
          </div>
          <p className="t-note">
            Margin is what you put in.{" "}
            <span className="w">
              {money(s.margin)} at {s.lev}× controls about {fmt(s.margin * s.lev, 0)} USDC of position.
            </span>
          </p>
          <div className="t-hr" />
          <div className="t-sect">Prices</div>
          <div className="t-row">
            <label className="d" htmlFor="price-source">
              Source
            </label>
            <select
              id="price-source"
              className="t-sel"
              value={s.source}
              onChange={(e) => {
                patch({ source: e.target.value as "binance" | "coinbase" });
                persist();
              }}
            >
              <option value="binance">Binance Spot · USDC</option>
              <option value="coinbase">Coinbase Exchange · USD</option>
            </select>
          </div>
          <div className="t-row t-live">
            <span className="t-live-price num">{live ? px(live) : "Waiting for quote…"}</span>
            <span>
              <span className={fc}>{fl}</span>{" "}
              <span className="d num">{s.live.at ? new Date(s.live.at).toTimeString().slice(0, 8) : ""}</span>
            </span>
          </div>
          <p className="t-note t-note-tight">Spot last trade, not a perp mark price.</p>
          <div className="t-row t-row-gap">
            <span className="d">Entry</span>
            <span className="t-chips" role="group" aria-label="Entry price mode">
              {(["manual", "live"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className="t-opt"
                  aria-pressed={s.entryMode === mode}
                  onClick={() => {
                    patch({
                      entryMode: mode,
                      entry: mode === "live" && s.live.price ? s.live.price : s.entry,
                    });
                    persist();
                  }}
                >
                  {mode === "manual" ? "Manual" : "Live"}
                </button>
              ))}
            </span>
          </div>
          <div className="t-fld">
            <input
              id="field-entry"
              className="num"
              value={px(s.entry)}
              inputMode="decimal"
              readOnly={s.entryMode === "live"}
              onChange={(e) => {
                patch({ entry: +e.target.value || 0 });
                persist();
              }}
            />
            <span className="unit">{s.entryMode === "live" ? "live entry" : "your fill price"}</span>
          </div>
          <p className="t-note">
            {s.entryMode === "live"
              ? "Entry follows the live quote."
              : "For an open position, use your actual fill price."}
          </p>
          <div className="t-row t-row-gap">
            <span className="d">Current price</span>
            <span className="t-chips" role="group" aria-label="Closing price mode">
              {(["manual", "live"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className="t-opt"
                  aria-pressed={s.markMode === mode}
                  onClick={() => {
                    const livePx = s.live.price;
                    patch({
                      markMode: mode,
                      ...(mode === "live" && livePx ? { mark: livePx, scen: livePx } : {}),
                    });
                    persist();
                  }}
                >
                  {mode === "manual" ? "Manual" : "Live"}
                </button>
              ))}
            </span>
          </div>
          <div className="t-fld">
            <input
              id="field-mark"
              className="num"
              value={px(s.mark)}
              inputMode="decimal"
              readOnly={s.markMode === "live"}
              onChange={(e) => {
                const v = +e.target.value || 0;
                patch({ mark: v, scen: v });
                persist();
              }}
            />
            <span className="unit">USDC</span>
          </div>
          <div className="t-hr" />
          <p className="t-note">Take profit, stop loss, fees, funding and slippage are not modelled yet.</p>
        </section>

        <section className="t-panel result-panel" id="panel-2">
          <div className="t-ttl">
            <h2>
              <b className="k">[2]</b> Result
            </h2>
            <InfoButton
              label="About Result"
              text="Profit or loss at your scenario price, estimated liquidation (isolated margin, 0.5% maintenance), and the price map. Arrow keys move the scenario."
            />
          </div>
          <div className="t-ttl-r">
            {s.symbol}-{quote} · {s.side} {s.lev}×
          </div>
          <div className="t-row t-hero">
            <div>
              <div className="d">
                P&amp;L at <span className="w num">{px(scen)}</span>
              </div>
              <div className={`t-big num ${liqed ? "r" : tone(outcome?.gross ?? 0)}`}>
                {liqed ? (
                  "Liquidated"
                ) : (
                  <>
                    {sgn(outcome?.gross ?? 0)}
                    <span className="t-big-unit"> USDC</span>
                  </>
                )}
              </div>
              <div className="d">
                {liqed ? (
                  "the position is liquidated before this price"
                ) : (
                  <>
                    <span className={tone(outcome?.roe ?? 0)}>{pct(outcome?.roe ?? 0)}</span> return on margin, before
                    trading costs
                  </>
                )}
              </div>
            </div>
            <div className="t-hero-r">
              <div className="d">Est. liquidation</div>
              <div className="t-liq num r">{px(T.liquidation)} USDC</div>
              <div className="d">
                {T.thresholdReached
                  ? "current price is past this level"
                  : `${fmt(T.distancePercent)}% from current price`}
              </div>
            </div>
          </div>
          <div className="t-hr" />
          <div className="t-row">
            <label className="d" htmlFor="field-scenario">
              Scenario price
            </label>
            <span className="d num">
              {pct(move)} vs entry · {pct(vsNow)} vs current
            </span>
          </div>
          <div className="t-fld">
            <input
              id="field-scenario"
              className="num"
              value={px(scen)}
              inputMode="decimal"
              onChange={(e) => patch({ scen: +e.target.value || 0 })}
            />
            <span className="unit">USDC</span>
          </div>
          <input
            type="range"
            className="t-range"
            min={0}
            max={1000}
            value={Number.isFinite(sliderVal) ? sliderVal : 500}
            aria-label="Scenario price slider"
            style={{ ["--range-fill" as string]: fill + "%" }}
            onChange={(e) => patch({ scen: lo + ((hi - lo) * +e.target.value) / 1000 })}
          />
          <div className="t-row t-row-flush d num">
            <span>{px(lo)}</span>
            <span>{px(hi)}</span>
          </div>
          <div className="t-chips t-chips-pct">
            {SCENARIO.map((p) => (
              <button
                key={p}
                type="button"
                className="t-opt num"
                aria-pressed={Math.abs(p - move) < 0.05}
                onClick={() => patch({ scen: s.entry * (1 + p / 100) })}
              >
                {p > 0 ? "+" : p < 0 ? "−" : ""}
                {Math.abs(p)}%
              </button>
            ))}
          </div>
          <div className="t-stats t-cols-3">
            <div className="t-stat">
              <div className="t">Margin</div>
              <div className="v num">{money(T.margin)}</div>
              <div className="s">
                at {s.lev}× · {s.side}
              </div>
            </div>
            <div className="t-stat">
              <div className="t">Position size</div>
              <div className="v num">{fmt(T.notional, 0)} USDC</div>
              <div className="s num">
                {fmt(T.quantity, 5)} {s.symbol}
              </div>
            </div>
            <div className="t-stat">
              <div className="t">P&amp;L at current price</div>
              <div className={`v num ${T.thresholdReached ? "r" : tone(T.current?.gross ?? 0)}`}>
                {T.thresholdReached ? "Liquidated" : `${sgn(T.current?.gross ?? 0)} USDC`}
              </div>
              <div className="s">{T.thresholdReached ? "current price is past liquidation" : `${pct(T.current?.roe ?? 0)} on margin`}</div>
            </div>
          </div>
          <div className="o-mbar">
            <span>Margin left</span>
            <span className="o-mbar-track">
              <i className={(outcome?.gross ?? 0) < 0 || liqed ? "is-loss" : ""} style={{ width: `${share * 100}%` }} />
            </span>
            <b>{money(left)}</b>
          </div>
          <div className="t-row t-row-map">
            <span className="t-sect">Price map</span>
            <span className="d">
              {T.thresholdReached
                ? "current price is past liquidation"
                : `liquidation is ${fmt(T.distancePercent)}% away`}
            </span>
          </div>
          <div className="o-pmap" id="pmap">
            <div className="o-pmap-rail" />
            <div className="o-pmap-zone" style={zone} title="liquidation zone" />
            {pins.map((pin) => {
              const x = pos(pin.v);
              return (
                <div key={pin.key} className={`o-pmap-pin ${pin.cls}`} style={{ left: `${x}%`, color: pin.color }}>
                  {pin.skip ? null : <span style={{ transform: edge(x) }}>{pin.label}</span>}
                </div>
              );
            })}
          </div>
          <div className="o-pmap-ends">
            <span>lower price</span>
            <span>higher price</span>
          </div>
          <div className="t-row t-row-end">
            <span className="t-note">Spot last trade is a reference; check the perp mark on your exchange.</span>
            <span className="t-actions">
              <Link
                className={`t-btn${liqed ? " hidden" : ""}`}
                id="to-paper"
                href={`/arena/${s.symbol}?side=${s.side}&lev=${s.lev}&margin=${s.margin}`}
              >
                Practise in Arena
              </Link>
              <button
                type="button"
                className="t-btn"
                id="copy-link"
                onClick={() => {
                  const url = new URL(window.location.origin + "/perp-planner");
                  url.search = new URLSearchParams({
                    symbol: s.symbol,
                    side: s.side,
                    margin: String(s.margin),
                    leverage: String(s.lev),
                    entry: String(s.entry),
                    mark: String(s.scen),
                  }).toString();
                  navigator.clipboard
                    ?.writeText(url.toString())
                    .then(() => toast("Trade link copied"))
                    .catch(() => toast(url.toString()));
                }}
              >
                Copy trade link
              </button>
            </span>
          </div>
        </section>
      </div>

      <section className="t-panel" id="panel-3">
        <div className="t-ttl">
          <h2>
            <b className="k">[3]</b> Leverage comparison
          </h2>
        </div>
        <p className="d t-lead">The same margin and scenario price at other leverage levels. Select a row to use it.</p>
        <div className="t-scroll">
          <table className="t-table num" id="levtable">
            <thead>
              <tr>
                <th className="l t-cur-col" />
                <th className="l">Leverage</th>
                <th>Position</th>
                <th>Liquidation</th>
                <th>Distance to liq.</th>
                <th>P&amp;L at scenario</th>
                <th>Return on margin</th>
              </tr>
            </thead>
            <tbody>
              {levels.map((l) => {
                const row = tradeAt(l, s.entry, s.mark, s.margin, s.side);
                const o = row.atPrice(scen);
                const dead = row.direction === 1 ? scen <= row.liquidation : scen >= row.liquidation;
                const cur = l === s.lev;
                return (
                  <tr
                    key={l}
                    className={cur ? "sel" : ""}
                    onClick={() => {
                      patch({ lev: l });
                      persist();
                    }}
                  >
                    <td className="t-cur">{cur ? "›" : ""}</td>
                    <td className="l">{l}×</td>
                    <td>{fmt(row.notional, 0)}</td>
                    <td className="r">{px(row.liquidation)}</td>
                    <td>{fmt(row.distancePercent)}%</td>
                    <td className={dead ? "r" : tone(o?.gross ?? 0)}>{dead ? "liquidated" : sgn(o?.gross ?? 0)}</td>
                    <td className={dead ? "r" : tone(o?.roe ?? 0)}>{dead ? "—" : pct(o?.roe ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <details className="t-details t-market" open>
        <summary>
          Market context <span className="d">· chart, news, funding</span>
        </summary>
        <section className="t-panel" id="panel-4">
          <div className="t-ttl">
            <h2>
              <b className="k">[4]</b> Market chart
            </h2>
            <span className="t-frames" role="radiogroup" aria-label="Chart timeframe">
              {FRAMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={t === s.frame}
                  onClick={() => patch({ frame: t })}
                >
                  {t}
                </button>
              ))}
            </span>
          </div>
          <div className="t-ttl-r">Binance spot · indicative</div>
          <div className="t-chart-bar">
            <span className="w">
              {s.symbol} / {quote} · {s.frame} · {s.source === "coinbase" ? "Coinbase" : "Binance"}
            </span>
            <span className="d">spot, perp mark may differ</span>
            <span className="num">
              {last ? `O ${px(last.o)}  H ${px(last.h)}  L ${px(last.l)}  C ${px(last.c)}` : ""}
            </span>
          </div>
          <CandleChart candles={candles} liq={T.liquidation} />
        </section>
        <section className="t-panel" id="panel-5">
          <div className="t-ttl">
            <h2>
              <b className="k">[5]</b> Why did <span>{s.symbol}</span> move?
            </h2>
          </div>
          <div className="t-stats t-cols-4 t-stats-open">
            <div className="t-stat">
              <div className="t">market view</div>
              <div className={`v ${viewLabel === "up" ? "g" : viewLabel === "down" ? "r" : "w"}`}>{viewLabel}</div>
            </div>
            <div className="t-stat">
              <div className="t">1 hour</div>
              <div className="v num d">—</div>
            </div>
            <div className="t-stat">
              <div className="t">24 hours</div>
              <div className={`v num ${tone(q24)}`}>{Number.isFinite(q24) ? pct(q24) : "—"}</div>
            </div>
            <div className="t-stat">
              <div className="t">7 days</div>
              <div className="v num d">—</div>
            </div>
          </div>
          <p className="t-prose">
            {Number.isFinite(q24) ? (
              <>
                {s.symbol} moved <span className={tone(q24)}>{pct(q24)}</span> in 24 hours on{" "}
                {s.source === "coinbase" ? "Coinbase" : "Binance"}. News that lines up with a move did not necessarily
                cause it.
              </>
            ) : (
              <>
                Waiting for a 24h price for {s.symbol}.
              </>
            )}
          </p>
          <div className="t-sect">Recent news</div>
          <table className="t-table t-news">
            <tbody>
              {NEWS.map((n) => (
                <tr key={n.title}>
                  <td className="d num">{n.time}</td>
                  <td className="l">
                    <a href={n.href} target="_blank" rel="noreferrer">
                      {n.title}
                    </a>
                  </td>
                  <td className="d">{n.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="t-note">
            Up or down needs the 1h and 24h moves to agree · sample headlines ·{" "}
            <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">
              coingecko
            </a>
          </p>
        </section>
        <section className="t-panel" id="panel-6">
          <div className="t-ttl">
            <h2>
              <b className="k">[6]</b> Perp funding &amp; basis
            </h2>
            <span className="d">
              {s.symbol} · {s.side}
            </span>
          </div>
          <p className="d t-lead">Sample DEX contracts. Funding intervals vary by venue.</p>
          <div className="t-scroll">
            <table className="t-table num">
              <thead>
                <tr>
                  <th className="l t-cur-col" />
                  <th className="l">#</th>
                  <th className="l">Venue / contract</th>
                  <th>Funding</th>
                  <th>{s.side === "short" ? "Short side" : "Long side"}</th>
                  <th>Basis bps</th>
                  <th>Open interest</th>
                  <th>Vol 24h</th>
                  <th>Last trade</th>
                </tr>
              </thead>
              <tbody>
                {FUNDING.map((f, i) => {
                  const rec = f[2] < 0 === (s.side === "short");
                  return (
                    <tr key={f[0]} className={i === 0 ? "sel" : ""}>
                      <td className="t-cur">{i === 0 ? "›" : ""}</td>
                      <td className="l d">{i + 1}</td>
                      <td className="l">
                        <span className="w">{f[0]}</span> <span className="d">{f[1].replace("SOL", s.symbol)}</span>
                      </td>
                      <td>{sgn(f[2], 6)}%</td>
                      <td className={rec ? "g" : "r"}>{rec ? "receives" : "pays"}</td>
                      <td className={tone(f[3])}>{sgn(f[3])}</td>
                      <td>{usd(f[4])}</td>
                      <td>{usd(f[5])}</td>
                      <td className="d">5 min</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="t-note">
            Basis is the gap to index in bps (1 bp = 0.01%). Funding is not in the planner P&amp;L.{" "}
            <a href="https://www.coingecko.com/en/exchanges/derivatives/decentralized" target="_blank" rel="noreferrer">
              data by coingecko
            </a>
          </p>
        </section>
      </details>

      <div className="t-grid t-g2">
        <section className="t-panel" id="panel-7">
          <div className="t-ttl">
            <h2>
              <b className="k">[7]</b> Target a liquidation price
            </h2>
          </div>
          <p className="d t-lead">Find the leverage that puts the estimated liquidation at your chosen price.</p>
          <div className="t-grid t-pair">
            <div className="t-fldwrap">
              <label className="t-lbl" htmlFor="field-tliq">
                Desired liquidation
              </label>
              <div className="t-fld">
                <input
                  id="field-tliq"
                  className="num"
                  value={tliq}
                  inputMode="decimal"
                  onChange={(e) => setTliq(e.target.value)}
                />
                <span className="unit">USDC</span>
              </div>
            </div>
            <div>
              <div className="d">Leverage needed</div>
              <div className={`t-mid num ${lv ? "w" : "d"}`}>{lv ? fmt(lv, 1) + "×" : "—"}</div>
              <p className="t-note">
                {lv ? (
                  `Use ${Math.floor(lv)}× or less to keep liquidation at or beyond ${px(desired)}.`
                ) : (
                  <span className="y">
                    Pick a price {s.side === "long" ? "below" : "above"} entry ({px(s.entry)}) that 1–250× can reach.
                  </span>
                )}
              </p>
            </div>
          </div>
        </section>
        <section className="t-panel" id="panel-8">
          <div className="t-ttl">
            <h2>
              <b className="k">[8]</b> How it works
            </h2>
          </div>
          <div className="t-formulas">
            <div>
              <span className="w">position</span> = margin × leverage · <span className="w">qty</span> = position ÷
              entry
            </div>
            <div>
              <span className="w">p&amp;l</span> = direction × (scenario − entry) × qty{" "}
              <span className="d">· costs excluded</span>
            </div>
            <div>
              <span className="w">liquidation</span> assumes isolated margin, 0.5% maintenance{" "}
              <span className="d">· exchange rules can differ</span>
            </div>
            <div className="t-go">
              <a
                href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2"
                target="_blank"
                rel="noreferrer"
              >
                p&amp;l reference ↗
              </a>
              <a
                href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process"
                target="_blank"
                rel="noreferrer"
              >
                liquidation reference ↗
              </a>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
