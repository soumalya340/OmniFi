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
    if (Object.keys(next).length) patch(next);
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
  const cells = 24;
  const n = Math.round(Math.min(2, left / T.margin) * cells);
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
  const maps = useMemo(() => {
    const W = 80;
    const plo = Math.min(T.liquidation, scen, T.entry, T.mark) * 0.985;
    const phi = Math.max(T.liquidation, scen, T.entry, T.mark) * 1.015;
    const at = (v: number) => Math.max(0, Math.min(W - 1, Math.round(((v - plo) / (phi - plo || 1)) * (W - 1))));
    const line = Array(W).fill("─");
    const il = at(T.liquidation);
    for (let i = 0; i < W; i++) if (T.direction === 1 ? i < il : i > il) line[i] = "░";
    line[il] = "┃";
    line[at(T.entry)] = "◆";
    line[at(T.mark)] = "│";
    line[at(scen)] = "●";
    const lab = (arr: string[], pos: number, txt: string, cls: string) => {
      const p = Math.min(Math.max(0, pos - Math.floor(txt.length / 2)), W - txt.length);
      for (let i = 0; i < txt.length; i++) if (arr[p + i] === " ") arr[p + i] = `<span class="${cls}">${txt[i]}</span>`;
    };
    const top = Array(W).fill(" ");
    const bot = Array(W).fill(" ");
    const bot2 = Array(W).fill(" ");
    lab(top, at(T.entry), "entry " + px(T.entry), "d");
    lab(bot, il, "liq " + px(T.liquidation), "r");
    lab(bot2, at(scen), "scen " + px(scen), "k");
    const ln = line
      .map((c) =>
        c === "░"
          ? `<span class="r">░</span>`
          : c === "┃"
            ? `<span class="r">┃</span>`
            : c === "●"
              ? `<span class="k">●</span>`
              : c === "◆"
                ? `<span class="w">◆</span>`
                : c === "│"
                  ? `<span class="d">│</span>`
                  : `<span class="f">${c}</span>`,
      )
      .join("");
    return {
      pmap:
        top.join("") +
        "\n" +
        ln +
        "\n" +
        bot.join("") +
        "\n" +
        bot2.join("") +
        "\n<span class=\"d\">" +
        "lower price".padEnd(Math.max(0, W - 12)) +
        "higher price</span>",
      bar: `<span class="d">margin left  </span><span class="${(outcome?.gross ?? 0) < 0 ? "r" : "g"}">${"█".repeat(Math.min(n, cells))}</span><span class="g">${n > cells ? "█".repeat(n - cells) : ""}</span><span class="f">${"░".repeat(Math.max(0, cells - n))}</span><span class="w">  ${money(left)}</span>${liqed ? '<span class="r"> liquidated</span>' : ""}`,
    };
  }, [T, scen, outcome, n, cells, left, liqed]);

  return (
    <section className="view on" id="v-perp-planner">
      <div className="t-intro">
        <h1>Trade Planner</h1>
        <p>
          New to perps? A perpetual futures trade lets you take a leveraged position on a price rising or falling. Enter
          your margin, leverage, entry, and closing price to see the estimated profit or loss and liquidation level.
          Funding is not included in the profit or loss estimate, and this planner places no orders.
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
              pair <span className="t-hint"><span className="k">[/]</span></span>
            </label>
            <select
              id="field-symbol"
              className="t-sel"
              value={s.symbol}
              onChange={(e) => {
                patch({ symbol: e.target.value });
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
            <span className="d">side</span>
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
                  <span className="t-hint">[{side[0]}]</span> {side === "long" ? "↗ long" : "↘ short"}
                </button>
              ))}
            </span>
          </div>
          <div className="t-grid t-pair">
            <div className="t-fldwrap">
              <label className="t-lbl" htmlFor="field-margin">
                margin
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
              leverage <span className="t-hint"><span className="k">[-][+]</span></span>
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
          <div className="t-sect">entry price</div>
          <div className="t-row">
            <label className="d" htmlFor="price-source">
              source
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
            <span className="d">entry</span>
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
                  {mode}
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
              : "For an existing position, enter your actual fill price."}
          </p>
          <div className="t-row t-row-gap">
            <span className="d">closing price</span>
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
                  {mode}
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
            <span className="d">live estimate</span>
          </div>
          <div className="t-ttl-r">
            {s.symbol}-{quote} · {s.side} {s.lev}×
          </div>
          <div className="t-row t-hero">
            <div>
              <div className="d">
                P&amp;L at scenario price <span className="w num">{px(scen)}</span>
              </div>
              <div className={`t-big num ${liqed ? "r" : tone(outcome?.gross ?? 0)}`}>
                {liqed ? (
                  "liquidated"
                ) : (
                  <>
                    {sgn(outcome?.gross ?? 0)}
                    <span className="t-big-unit"> USDC</span>
                  </>
                )}
              </div>
              <div className="d">
                {liqed ? (
                  "estimated liquidation occurs first"
                ) : (
                  <>
                    <span className={tone(outcome?.roe ?? 0)}>{pct(outcome?.roe ?? 0)}</span> return on margin, before
                    trading costs
                  </>
                )}
              </div>
            </div>
            <div className="t-hero-r">
              <div className="d">Estimated Liquidation Price</div>
              <div className="t-liq num r">{px(T.liquidation)} USDC</div>
              <div className="d">
                {T.thresholdReached
                  ? "current price reached level"
                  : `${pct(T.distancePercent).replace("+", "")} from current · estimate on spot price`}
              </div>
            </div>
          </div>
          <div className="t-hr" />
          <div className="t-row">
            <label className="d" htmlFor="field-scenario">
              scenario price <span className="t-hint"><span className="k">[←][→]</span> ±1% of entry · <span className="k">[0]</span> follow current</span>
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
              <div className="t">margin you put in</div>
              <div className="v num">{money(T.margin)}</div>
              <div className="s">committed funds</div>
            </div>
            <div className="t-stat">
              <div className="t">position size</div>
              <div className="v num">{fmt(T.notional, 0)} USDC</div>
              <div className="s num">
                {fmt(T.quantity, 5)} {s.symbol}
              </div>
            </div>
            <div className="t-stat">
              <div className="t">P&amp;L at current price</div>
              <div className={`v num ${T.thresholdReached ? "r" : tone(T.current?.gross ?? 0)}`}>
                {T.thresholdReached ? "liq. first" : `${sgn(T.current?.gross ?? 0)} USDC`}
              </div>
              <div className="s">{T.thresholdReached ? "estimate only" : `${pct(T.current?.roe ?? 0)} on margin`}</div>
            </div>
          </div>
          <div className="t-pmap t-bar-row" dangerouslySetInnerHTML={{ __html: maps.bar }} />
          <div className="t-row t-row-map">
            <span className="t-sect">price map</span>
            <span className="d">
              {T.thresholdReached
                ? "current price is past liquidation"
                : `liquidation ${fmt(T.distancePercent)}% from current`}
            </span>
          </div>
          <div className="t-pmap" id="pmap" dangerouslySetInnerHTML={{ __html: maps.pmap }} />
          <div className="t-row t-row-end">
            <span className="t-note">Spot last trade is a reference; check the perp mark on your exchange.</span>
            <span className="t-actions">
              <Link
                className={`t-btn${liqed ? " hidden" : ""}`}
                id="to-paper"
                href={`/arena/${s.symbol}?side=${s.side}&lev=${s.lev}&margin=${s.margin}`}
              >
                <span className="k">[p]</span> make a paper call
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
                <span className="k">[c]</span> copy trade link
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
                <th className="l">leverage</th>
                <th>position</th>
                <th>liquidation</th>
                <th>distance to liq.</th>
                <th>P&amp;L @ scenario</th>
                <th>return on margin</th>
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
                    <td className={dead ? "r" : tone(o?.gross ?? 0)}>{dead ? "liq. first" : sgn(o?.gross ?? 0)}</td>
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
          market context <span className="d">· chart, news, funding</span>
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
            <span className="d">coingecko market context</span>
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
                {s.source === "coinbase" ? "Coinbase" : "Binance"}. Recent coverage is listed below. News that coincides
                with a move did not necessarily cause it.
              </>
            ) : (
              <>
                Waiting for a 24h ticker for {s.symbol}. Recent coverage is listed below. This app uses Binance or
                Coinbase when the network allows.
              </>
            )}
          </p>
          <div className="t-sect">recent news</div>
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
            bullish/bearish need aligned 1h and 24h moves · sample context ·{" "}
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
          <p className="d t-lead">Sample DEX contracts. Intervals vary by venue.</p>
          <div className="t-scroll">
            <table className="t-table num">
              <thead>
                <tr>
                  <th className="l t-cur-col" />
                  <th className="l">#</th>
                  <th className="l">venue / contract</th>
                  <th>funding</th>
                  <th>short side</th>
                  <th>basis bps</th>
                  <th>open int</th>
                  <th>vol 24h</th>
                  <th>last trade</th>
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
                        <span className="w">{f[0]}</span> <span className="d">{f[1]}</span>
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
            basis = gap to index in bps (1 bp = 0.01%) · funding excluded from calculator P&amp;L ·{" "}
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
                desired liquidation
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
              <div className="d">estimated leverage</div>
              <div className={`t-mid num ${lv ? "w" : "d"}`}>{lv ? fmt(lv, 1) + "×" : "—"}</div>
              <p className="t-note">
                {lv ? (
                  `round down to ${Math.floor(lv)}× to keep the liquidation at or beyond ${px(desired)}`
                ) : (
                  <>
                    <span className="y">!</span> pick a price on the liquidation side of entry (
                    {s.side === "long" ? "below" : "above"} {px(s.entry)}) reachable within 1–250×
                  </>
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
