"use client";

import { useEffect, useRef, useState } from "react";
import { CHART_FRAMES, TV_INTERVAL, chartUrl, parseCandles, type ChartFrame, type MarketCandle } from "@/lib/omnifi/marketCandles";
import { useLocalValue } from "@/lib/omnifi/useLocalValue";
import { tradingViewChartUrl, tradingViewSymbol } from "@/lib/omnifi/tradingView";
import { InfoButton } from "./info";
import { TradingViewEmbed } from "./trading-view";

const EXCHANGES = [
  { value: "binance", label: "Binance" },
  { value: "coinbase", label: "Coinbase" },
];
const VIEW_KEY = "omnifi-chart-view";
const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable);
};

const axisLabel = (t: number, frame: ChartFrame) => {
  const d = new Date(t);
  if (frame === "1D") return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (frame === "1h" || frame === "4h") return String(d.getDate());
  return d.toTimeString().slice(0, 5);
};
const fixed = (v: number) => v.toFixed(v < 1 ? 4 : 2);

function Plot({ candles, frame, liquidation }: { candles: MarketCandle[]; frame: ChartFrame; liquidation?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const H = 330, R = 64, VB = 50, ph = H - VB - 24, W = width;
  const hi = Math.max(...candles.map((c) => c.h)), lo = Math.min(...candles.map((c) => c.l));
  const span = hi - lo || hi * 0.01 || 1;
  const y = (v: number) => 8 + ((hi - v) / span) * (ph - 8);
  const cw = (W - R) / candles.length, vmax = Math.max(...candles.map((c) => c.v)) || 1;
  const step = Number((span / 5).toPrecision(1)) || span / 5;
  const grid: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(v);
  const last = candles[candles.length - 1];
  // One label per new day on hourly frames, otherwise evenly spaced.
  const every = Math.max(1, Math.round(candles.length / 11));
  const ticks = candles.map((c, i) => {
    if (frame === "1h" || frame === "4h") return i > 0 && new Date(c.t).getDate() !== new Date(candles[i - 1].t).getDate();
    return i % every === 0;
  });
  const nearLast = (v: number) => Math.abs(y(v) - y(last.c)) < 14;
  const liq = liquidation ?? NaN;
  const showLiq = Number.isFinite(liq) && liq > lo && liq < hi;
  return (
    <svg ref={ref} className="t-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Candles, last close ${fixed(last.c)}`}>
      {grid.map((v) => (
        <g key={v}>
          <line x1="0" x2={W - R} y1={y(v)} y2={y(v)} className="t-gridline" />
          {!nearLast(v) ? (
            <text x={W - R + 8} y={y(v) + 4} className="t-axis">
              {fixed(v)}
            </text>
          ) : null}
        </g>
      ))}
      {candles.map((c, i) => {
        const x = i * cw + cw / 2;
        const up = c.c >= c.o;
        return (
          <g key={c.t} className={up ? "t-up" : "t-dn"}>
            <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} />
            <rect x={x - cw * 0.32} y={y(Math.max(c.o, c.c))} width={cw * 0.64} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} />
            <rect x={x - cw * 0.32} y={H - 24 - (c.v / vmax) * VB} width={cw * 0.64} height={(c.v / vmax) * VB} opacity=".35" />
          </g>
        );
      })}
      {candles.map((c, i) =>
        ticks[i] ? (
          <text key={c.t} x={i * cw + cw / 2} y={H - 6} className="t-axis" textAnchor="middle">
            {axisLabel(c.t, frame)}
          </text>
        ) : null,
      )}
      <line x1="0" x2={W - R} y1={y(last.c)} y2={y(last.c)} className="t-last" />
      <rect x={W - R + 2} y={y(last.c) - 9} width={R - 4} height="18" className="t-last-tag" />
      <text x={W - R + 8} y={y(last.c) + 4} className="t-last-text">
        {fixed(last.c)}
      </text>
      {Number.isFinite(liq) && liq > 0 && !showLiq ? (
        <text x="6" y={liq >= hi ? 14 : ph - 4} className="t-liq-text">
          liq {fixed(liq)} {liq >= hi ? "↑" : "↓"} off chart
        </text>
      ) : null}
      {showLiq ? (
        <>
          <line x1="0" x2={W - R} y1={y(liq)} y2={y(liq)} className="t-liq" />
          <text x="6" y={y(liq) - 5} className="t-liq-text">
            liq {fixed(liq)}
          </text>
        </>
      ) : null}
    </svg>
  );
}

type Loaded = { key: string; status: "ready"; candles: MarketCandle[] } | { key: string; status: "unavailable" };

export function CandleChart({
  asset,
  source,
  onSourceChange,
  liquidation,
}: {
  asset: string;
  source: string;
  onSourceChange: (source: string) => void;
  liquidation?: number;
}) {
  const [frame, setFrame] = useState<ChartFrame>("1h");
  // The candle view is the default because it draws the liquidation line; TradingView stays one key away.
  const [saved, setSaved] = useLocalValue(VIEW_KEY, "candles");
  const mode = saved === "tv" ? "tv" : "candles";
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // Wait for the asset to settle, so typing does not reload the chart on every keystroke.
  const [settled, setSettled] = useState(asset);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(asset), 450);
    return () => clearTimeout(timer);
  }, [asset]);
  const valid = /^[A-Z0-9]{2,10}$/.test(settled);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "v" || event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
      setSaved(mode === "tv" ? "candles" : "tv");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mode, setSaved]);

  const requestKey = `${source}|${settled}|${frame}`;
  useEffect(() => {
    if (!valid || mode !== "candles") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const response = await fetch(chartUrl(source, settled, frame), { signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const candles = parseCandles(source, frame, await response.json());
        if (!candles.length) throw new Error("unavailable");
        if (!controller.signal.aborted) setLoaded({ key: requestKey, status: "ready", candles });
      } catch {
        if (!controller.signal.aborted) setLoaded({ key: requestKey, status: "unavailable" });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 30000);
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [source, settled, frame, valid, mode, requestKey]);

  const state = loaded?.key === requestKey ? loaded : null;
  const symbol = tradingViewSymbol(source, settled);
  const fullChart = symbol ? tradingViewChartUrl(symbol) : "https://www.tradingview.com/";
  const exchange = EXCHANGES.find((item) => item.value === source)?.label || "Binance";
  const candles = state?.status === "ready" ? state.candles : null;
  const last = candles?.[candles.length - 1];

  return (
    <section className="t-panel" id="panel-4" aria-labelledby="chart-title">
      <div className="t-ttl">
        <h2 id="chart-title">
          <b className="k">[4]</b> Market chart
        </h2>
        <InfoButton label="Market chart">
          The selected asset’s USDC spot price. Press <b className="k">[v]</b> to switch between the TradingView chart and OmniFi’s own candles,
          which also draw your estimated liquidation line. TradingView prices can differ slightly from the exchange quote used for the
          calculations.
        </InfoButton>
        <span className="t-frames" role="radiogroup" aria-label="Chart timeframe">
          {CHART_FRAMES.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={frame === f} onClick={() => setFrame(f)}>
              {f}
            </button>
          ))}
        </span>
      </div>
      <div className="t-ttl-r">
        <label htmlFor="chart-source">exchange</label>{" "}
        <select id="chart-source" className="t-sel" value={source} onChange={(event) => onSourceChange(event.target.value)}>
          {EXCHANGES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="t-chart-bar">
        <span className="t-chips" role="group" aria-label="Chart view">
          <button type="button" className="t-opt" aria-pressed={mode === "tv"} onClick={() => setSaved("tv")}>
            TradingView
          </button>
          <button type="button" className="t-opt" aria-pressed={mode === "candles"} onClick={() => setSaved("candles")}>
            Candles + liq
          </button>
        </span>
        <span className="w">
          {settled || "—"} / USDC · {frame} · {exchange}
        </span>
        <span className="d">indicative · spot, perp mark may differ</span>
        {mode === "candles" && last ? (
          <span className="num">
            {(["o", "h", "l", "c"] as const).map((k) => (
              <span key={k}>
                {k.toUpperCase()}
                <span className={last.c >= last.o ? "g" : "r"}>{fixed(last[k])}</span>{" "}
              </span>
            ))}
          </span>
        ) : null}
      </div>
      {mode === "tv" ? (
        <TradingViewEmbed symbol={symbol} interval={TV_INTERVAL[frame]} className="t-tv" />
      ) : candles && valid ? (
        <Plot candles={candles} frame={frame} liquidation={liquidation} />
      ) : (
        <div className="t-chart-empty" role="status">
          {!valid ? (
            "Enter an asset symbol to load its chart."
          ) : !state ? (
            `Loading ${settled}/USDC candles…`
          ) : (
            <>
              No {settled}/USDC candles on {exchange}.{" "}
              <a href={fullChart} target="_blank" rel="noopener noreferrer">
                open on TradingView ↗
              </a>
            </>
          )}
        </div>
      )}
      <p className="t-note">
        {mode === "tv" ? (
          <>
            {symbol ? (
              <a href={fullChart} target="_blank" rel="noopener noreferrer">
                {symbol} chart by TradingView
              </a>
            ) : (
              "Chart by TradingView"
            )}{" "}
            · no liquidation line here, press <b className="k">[v]</b> for candles with liq
          </>
        ) : (
          <>Candles from {exchange} spot, dashed red line is your estimated liquidation</>
        )}{" "}
        ·{" "}
        <a href={fullChart} target="_blank" rel="noopener noreferrer">
          <b className="k">[o]</b> open full chart ↗
        </a>
      </p>
    </section>
  );
}
