"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useHlCandles, type HlFrame } from "@/lib/omnifi/useHlCandles";
import { useMarket } from "@/lib/omnifi/market";
import { PAPER_START_BALANCE, freshQuote, openPaperCall, paperNet, paperStats, settlePaperCalls } from "@/lib/omnifi/paperTrade";
import { signalsFrom } from "@/lib/omnifi/signals";
import { TOKENS } from "@/lib/omnifi/tokens";
import { tradingViewChartUrl, tradingViewSymbol } from "@/lib/omnifi/tradingView";
import { usePaper } from "@/lib/omnifi/usePaper";
import { useLocalValue } from "@/lib/omnifi/useLocalValue";
import { signWalletMessage, useSession } from "@/lib/omnifi/wallet";
import { ArenaChart } from "./arena-chart";
import { InfoButton } from "./info";
import { TradingViewEmbed } from "./trading-view";

const ASSETS = TOKENS;
const IDS: string[] = ASSETS.map((asset) => asset.id);
const FRAMES: HlFrame[] = ["1m", "30m", "1h"];
const TV_INTERVAL: Record<HlFrame, string> = { "1m": "1", "30m": "30", "1h": "60" };
const currency = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) ? `${value < 0 ? "−" : ""}$${currency.format(Math.abs(value))}` : "—";
const signed = (value: number | null | undefined) => (value != null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${amount(value)}` : "—");
const price = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) && value > 0
    ? `$${value.toLocaleString("en-US", { minimumFractionDigits: value < 0.001 ? 8 : value < 1 ? 4 : 2, maximumFractionDigits: value < 0.001 ? 8 : value < 1 ? 4 : 2 })}`
    : "—";
const percent = (value: number | null | undefined) => (value != null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : "—");
const remaining = (ms: number) => `${Math.floor(Math.max(0, ms) / 60_000)}:${String(Math.floor((Math.max(0, ms) % 60_000) / 1000)).padStart(2, "0")}`;
const tradeTime = (value: number | undefined) =>
  value != null && Number.isFinite(value) ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";
const tone = (value: number | null | undefined) => ((value ?? 0) > 0 ? "g" : (value ?? 0) < 0 ? "r" : "");

type Query = Record<string, string | string[] | undefined> | undefined;
const first = (q: Query, key: string) => {
  const v = q?.[key];
  return Array.isArray(v) ? v[0] : v;
};
const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (/INPUT|TEXTAREA|SELECT|BUTTON|A/.test(el.tagName) || el.isContentEditable);
};

const noop = () => () => {};

/** Saved calls and the wallet only exist in the browser, so the Arena itself mounts after hydration. */
export function ArenaView({ mode, asset, query }: { mode: "lobby" | "history" | "trade"; asset?: string; query?: Query }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? (
    <Arena mode={mode} routeAsset={asset} query={query} />
  ) : (
    <section className="view on" id="v-arena">
      <div className="t-intro">
        <h1>Arena</h1>
      </div>
    </section>
  );
}

function Arena({ mode, routeAsset, query }: { mode: "lobby" | "history" | "trade"; routeAsset?: string; query?: Query }) {
  const router = useRouter();
  const { session } = useSession();
  const wallet = session?.address ?? null;
  const market = useMarket();
  const { paper, setPaper, now, syncReady, syncError, syncNow } = usePaper(wallet, session?.canSign ? signWalletMessage : null, market.quotes);

  const isHistory = mode === "history";
  const isArena = mode === "trade";
  const [savedAsset, setSavedAsset] = useLocalValue("omnifi-arena-asset", "SOL");
  const [savedDuration, setSavedDuration] = useLocalValue("omnifi-arena-duration", "5");
  const selected = IDS.includes(savedAsset) ? savedAsset : "SOL";
  const duration = savedDuration === "15" ? 15 : 5;
  const asset = routeAsset && IDS.includes(routeAsset) ? routeAsset : selected;

  // A plan handed over from the Perp Planner (/arena/SOL?side=short&lev=10&margin=490) pre-fills leverage and margin.
  const planLeverage = Math.round(Number(first(query, "lev")));
  const planMargin = Number(first(query, "margin"));
  const planSide = first(query, "side") === "long" ? "up" : first(query, "side") === "short" ? "down" : null;
  const [frame, setFrame] = useState<HlFrame>("1m");
  const [chartMode, setChartMode] = useState<"tradingview" | "candles">("tradingview");
  const [leverage, setLeverage] = useState(planLeverage >= 1 ? Math.min(30, planLeverage) : 1);
  const [margin, setMargin] = useState(() => (planMargin >= 0.5 ? String(Math.min(planMargin, paper.balance)) : "50"));
  const [stop, setStop] = useState(15);
  const [take, setTake] = useState(30);
  const [error, setError] = useState("");

  // Entering a market makes it the selected one, so "Change market" returns to the lobby on it.
  useEffect(() => {
    if (routeAsset && IDS.includes(routeAsset)) setSavedAsset(routeAsset);
  }, [routeAsset, setSavedAsset]);

  const quote = market.quotes[asset];
  // The side is only a preview until Book is pressed: long/short can be switched freely.
  const [side, setSide] = useState<"up" | "down" | null>(planSide);
  // The price at which a stop loss (sign -1) or take profit (+1) would trigger, from the live price.
  // An up call profits when price rises, a down call when it falls; before a side is chosen both show.
  const triggers = (movePct: number, sign: 1 | -1) => {
    const entry = quote?.price;
    if (!entry || !Number.isFinite(entry)) return "";
    const at = (direction: "up" | "down") => price(entry * (1 + ((direction === "up" ? sign : -sign) * movePct) / 100));
    return side ? ` · ${at(side)}` : ` · ↑ ${at("up")} · ↓ ${at("down")}`;
  };
  const chartSymbol = tradingViewSymbol("binance", asset, "USDT");
  const chartUrl = chartSymbol ? tradingViewChartUrl(chartSymbol) : "https://www.tradingview.com/";
  const candleState = useHlCandles(asset, frame, isArena);
  const signals = useMemo(() => signalsFrom(candleState.candles), [candleState.candles]);
  const openCalls = paper.calls.filter((call) => call.status === "open");
  const callMargin = Number(margin);
  const fresh = freshQuote(quote, now);
  const canCall = !!syncReady && fresh && callMargin >= 0.5 && callMargin <= paper.balance;
  const stats = paperStats(paper.calls);
  const completedCount = stats.wins + stats.losses + stats.draws;
  const settledCalls = paper.calls
    .filter((call) => call.status === "settled")
    .sort((a, b) => (b.settledAt || b.openedAt || 0) - (a.settledAt || a.openedAt || 0));

  const open = (direction: "up" | "down") => {
    if (!canCall) {
      setError(fresh ? "Margin must be between $0.50 and your available paper balance." : "Wait for a fresh market quote before opening a call.");
      return;
    }
    setPaper((previous) => openPaperCall(previous, { asset, direction, margin: callMargin, leverage, stop, take, duration }, quote, now));
    setError("");
  };
  const close = (id: string) => {
    const call = paper.calls.find((item) => item.id === id);
    if (!freshQuote(call ? market.quotes[call.asset] : undefined, now)) {
      setError("Wait for a fresh quote to close this call.");
      return;
    }
    setPaper((previous) => settlePaperCalls(previous, market.quotes, now, id));
    setError("");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
      const key = event.key;
      if (!isArena && !isHistory) {
        if (key === "j" || key === "ArrowDown" || key === "k" || key === "ArrowUp") {
          event.preventDefault();
          const step = key === "j" || key === "ArrowDown" ? 1 : -1;
          setSavedAsset(IDS[Math.max(0, Math.min(IDS.length - 1, IDS.indexOf(selected) + step))]);
        }
        if (key === "ArrowLeft" || key === "ArrowRight") {
          event.preventDefault();
          setSavedDuration(duration === 5 ? "15" : "5");
        }
        if (key === "Enter") router.push("/arena/" + selected);
      } else if (isArena) {
        if (key === "m") router.push("/arena");
        if (key === "u" || key === "d") setSide(key === "u" ? "up" : "down");
        if (key === "b" && side) open(side);
        if (key === "1" || key === "2" || key === "3") setMargin((paper.balance * [0.1, 0.5, 1][Number(key) - 1]).toFixed(2));
        if (key === "[" || key === "]") setLeverage((current) => Math.max(1, Math.min(30, current + (key === "]" ? 1 : -1))));
        if (key === "ArrowLeft" || key === "ArrowRight") {
          event.preventDefault();
          setStop((current) => Math.max(5, Math.min(50, current + (key === "ArrowRight" ? 5 : -5))));
        }
        if (key === "ArrowUp" || key === "ArrowDown") {
          event.preventDefault();
          setTake((current) => Math.max(5, Math.min(100, current + (key === "ArrowUp" ? 5 : -5))));
        }
        if (key === "x" && openCalls.length) close(openCalls[0].id);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const lastCandle = candleState.candles[candleState.candles.length - 1];
  const cloudSaved = !!wallet && syncReady === wallet;

  return (
    <section className="view on" id="v-arena">
      <div className="t-intro">
        <h1>Arena</h1>
        <p>
          Practice a price call with virtual money. Pick an asset, decide whether it will rise or fall, and set your amount and time. Review the result in
          your trade history; no real funds or orders are involved.
        </p>
      </div>
      <div className="paper-modes">
        <span className="w">Arena</span>
        <span className="d">{isHistory ? "· completed calls" : isArena ? `· ${asset}` : "· pick an asset"}</span>
        <span className="paper-balance">
          available <strong>{amount(paper.balance)}</strong> USDC
        </span>
      </div>
      <div className="paper-record">
        <span className={stats.wins ? "g" : "d"}>
          {stats.wins} {stats.wins === 1 ? "win" : "wins"}
        </span>
        <span className={stats.losses ? "r" : "d"}>
          {stats.losses} {stats.losses === 1 ? "loss" : "losses"}
        </span>
        <span className="d">
          {stats.draws} {stats.draws === 1 ? "draw" : "draws"}
        </span>
        <span className={tone(stats.netPnl) || "d"}>net {signed(stats.netPnl)}</span>
        <span className="d">· {cloudSaved ? "saved to the cloud" : "saved in this browser"}</span>
      </div>
      {wallet && session?.canSign && syncReady === "local" ? (
        <button type="button" className="t-link" onClick={syncNow}>
          Sync paper trades to cloud
        </button>
      ) : null}
      {syncError ? (
        <p className="t-note r" role="status">
          {syncError}
        </p>
      ) : null}

      {!isArena ? (
        <div id="paper-lobby">
          <nav className="paper-tabs" aria-label="Paper trade sections">
            <Link href="/arena" aria-current={!isHistory ? "page" : undefined}>
              Assets
            </Link>
            <Link href="/arena/history" aria-current={isHistory ? "page" : undefined}>
              History <span>{completedCount}</span>
            </Link>
          </nav>
          {!isHistory ? (
            <div>
              <section className="t-panel paper-panel">
                <div className="t-ttl">
                  <h2>
                    <b className="k">[1]</b> Assets
                  </h2>
                  <InfoButton label="Assets">
                    Pick the asset to call. Each asset keeps its own chart, signals and open calls; prices come from Hyperliquid perpetual markets.
                  </InfoButton>
                  <span className="d">select a row, double-click to open</span>
                </div>
                <div className="t-scroll">
                  <table className="t-table paper-assets">
                    <thead>
                      <tr>
                        <th className="l t-cur-col" />
                        <th className="l">Token</th>
                        <th className="l">Name</th>
                        <th>Price</th>
                        <th>24h change</th>
                        <th className="l">Trend</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ASSETS.map((item) => {
                        const row = market.quotes[item.id];
                        return (
                          <tr
                            key={item.id}
                            className={selected === item.id ? "sel" : ""}
                            onClick={() => setSavedAsset(item.id)}
                            onDoubleClick={() => router.push("/arena/" + item.id)}
                          >
                            <td className="t-cur">{selected === item.id ? "›" : ""}</td>
                            <td className="l w">
                              {item.symbol} {item.id}
                            </td>
                            <td className="l d">{item.name}</td>
                            <td>{price(row?.price)}</td>
                            <td className={(row?.changePct ?? 0) >= 0 ? "g" : "r"}>{percent(row?.changePct)}</td>
                            <td className="l d">
                              {row && Number.isFinite(row.changePct) ? (
                                <>
                                  <span className={row.changePct >= 0 ? "g" : "r"}>{row.changePct >= 0 ? "▲" : "▼"}</span> {Math.abs(row.changePct).toFixed(2)}% over 24h
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="t-note">
                  {market.error && !market.latency ? "Hyperliquid prices are unavailable right now. " : ""}Hyperliquid perpetual mark prices, refreshed every 15 seconds.
                  Paper calls place no orders.
                </p>
              </section>
              <div className="t-grid t-g2 paper-lobby-bottom">
                <section className="t-panel paper-panel">
                  <div className="t-ttl">
                    <h2>
                      <b className="k">[2]</b> Duration
                    </h2>
                    <InfoButton label="Duration">
                      How long a call stays open before it settles at the market price: 5 or 15 minutes. A stop loss or take profit can close it earlier.
                    </InfoButton>
                  </div>
                  <div className="t-chips paper-duration">
                    {([5, 15] as const).map((value) => (
                      <button key={value} type="button" className="t-opt" aria-pressed={duration === value} onClick={() => setSavedDuration(String(value))}>
                        {value} min
                      </button>
                    ))}
                  </div>
                  <p className="t-note">The call settles on the first fresh quote after the timer, or earlier when a stop loss or take profit is reached.</p>
                </section>
                <section className="t-panel paper-panel">
                  <div className="t-ttl">
                    <h2>
                      <b className="k">[3]</b> Ready
                    </h2>
                    <InfoButton label="Ready">
                      Your paper balance and record so far. Every account starts with ${PAPER_START_BALANCE.toLocaleString("en-US")} of paper money; nothing here is real funds.
                    </InfoButton>
                  </div>
                  <div className="t-stats t-cols-3 paper-ready-stats">
                    <div className="t-stat">
                      <div className="t">Balance</div>
                      <div className="v num">{amount(paper.balance)}</div>
                    </div>
                    <div className="t-stat">
                      <div className="t">Duration</div>
                      <div className="v num">{duration}:00</div>
                    </div>
                    <div className="t-stat">
                      <div className="t">Asset</div>
                      <div className="v">{selected}</div>
                    </div>
                  </div>
                  <div className="paper-enter">
                    <button type="button" className="t-btn paper-primary" onClick={() => router.push("/arena/" + selected)}>
                      Enter arena · {selected} {duration} min
                    </button>
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[1]</b> Trade history
                </h2>
                <InfoButton label="Trade history">
                  Your settled paper calls, newest first, with entry, exit, why each closed (timer, stop loss, take profit or closed early) and the result after the 10% fee on winning calls.
                </InfoButton>
                <span className="d">
                  {settledCalls.length} completed {settledCalls.length === 1 ? "trade" : "trades"}
                </span>
              </div>
              {settledCalls.length ? (
                <div className="t-scroll">
                  <table className="t-table num paper-history">
                    <thead>
                      <tr>
                        <th className="l">closed</th>
                        <th className="l">asset / call</th>
                        <th>margin</th>
                        <th>leverage</th>
                        <th>entry</th>
                        <th>exit</th>
                        <th>net P&amp;L</th>
                        <th className="l">result</th>
                        <th className="l">opened</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settledCalls.map((call) => (
                        <tr key={call.id}>
                          <td className="l d">{tradeTime(call.settledAt)}</td>
                          <td className={`l ${call.direction === "up" ? "g" : "r"}`}>
                            {call.asset} {call.direction === "up" ? "↑ up" : "↓ down"}
                          </td>
                          <td>{amount(call.margin)}</td>
                          <td>{call.leverage}×</td>
                          <td>{price(call.entry)}</td>
                          <td>{price(call.exit)}</td>
                          <td className={tone(call.pnl) || "d"}>{signed(call.pnl)}</td>
                          <td className="l">
                            <span className={tone(call.pnl)}>{(call.pnl ?? 0) > 0 ? "win" : (call.pnl ?? 0) < 0 ? "loss" : "draw"}</span>
                            <span className="d"> · {call.reason}</span>
                          </td>
                          <td className="l d">{tradeTime(call.openedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="paper-history-empty">
                  <strong>No completed trades yet.</strong>
                  <p className="t-note">Your settled paper calls will appear here with their entry, exit, and P&amp;L.</p>
                  <Link className="t-link" href="/arena">
                    Choose an asset →
                  </Link>
                </div>
              )}
              <p className="t-note">Paper trades are virtual. Net P&amp;L includes the 10% fee on profits.</p>
            </section>
          )}
        </div>
      ) : (
        <div className="paper-arena">
          <div className="paper-arena-main">
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[1]</b> Chart
                </h2>
                <InfoButton label="Chart">
                  Live chart of the selected asset. Switch the timeframe here; the market signals below are read from the same candles.
                </InfoButton>
                <span className="t-chips">
                  {FRAMES.map((value) => (
                    <button key={value} type="button" className="t-opt" aria-pressed={frame === value} onClick={() => setFrame(value)}>
                      {value}
                    </button>
                  ))}
                </span>
              </div>
              <div className="t-ttl-r">
                <button type="button" className="t-link" onClick={() => router.push("/arena")}>
                  ‹ Change market
                </button>
              </div>
              <div className="paper-chart-head">
                <div>
                  <div className="w">
                    {chartMode === "tradingview" ? `${asset} / USDT · ${frame} · Binance spot` : `${asset} / USDC · ${frame} · Hyperliquid`} <span className="y">≈ indicative</span>
                  </div>
                  <div className="d paper-ohlc">
                    {chartMode === "tradingview"
                      ? "TradingView chart · paper calls use the Hyperliquid mark price"
                      : lastCandle
                        ? `O ${price(lastCandle.open)}  H ${price(lastCandle.high)}  L ${price(lastCandle.low)}  C ${price(lastCandle.close)}`
                        : "Loading candles…"}
                  </div>
                </div>
                <div className="paper-quote">
                  <strong>{price(quote?.price)}</strong>
                  <span className={tone(quote?.changePct)}>{percent(quote?.changePct)} 24h</span>
                </div>
              </div>
              <div className="t-chips paper-chart-modes" role="group" aria-label="Chart view">
                <button type="button" className="t-opt" aria-pressed={chartMode === "tradingview"} onClick={() => setChartMode("tradingview")}>
                  TradingView
                </button>
                <button type="button" className="t-opt" aria-pressed={chartMode === "candles"} onClick={() => setChartMode("candles")}>
                  Hyperliquid candles
                </button>
                {chartMode === "tradingview" ? (
                  <a className="t-link" href={chartUrl} target="_blank" rel="noopener noreferrer">
                    open full chart ↗
                  </a>
                ) : null}
              </div>
              {chartMode === "tradingview" ? (
                <TradingViewEmbed symbol={chartSymbol} interval={TV_INTERVAL[frame]} className="t-tv paper-tv" />
              ) : (
                <ArenaChart candles={candleState.candles} mark={quote?.price} frame={frame} />
              )}
              <p className="t-note">
                {chartMode === "tradingview"
                  ? "TradingView shows Binance spot prices, which may differ from the Hyperliquid perpetual mark quote. "
                  : "Hyperliquid trade candles and perpetual mark quote. "}
                Calls settle on price samples taken every 15 seconds, so very fast wicks can be missed. {candleState.error && "Hyperliquid candles are temporarily unavailable."}
              </p>
            </section>
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[2]</b> Market signals
                </h2>
                <InfoButton label="Market signals">
                  Five simple checks on the chart’s recent candles: overall change, whether the recent average is above the older one, price vs the average, and longer and shorter moves. They describe the past and do not predict the next move.
                </InfoButton>
              </div>
              <div className={`t-ttl-r ${signals.length ? (signals.filter((signal) => signal.up).length >= 3 ? "g" : "r") : "d"}`}>
                {signals.length ? `${signals.filter((signal) => signal.up).length} of 5 point up` : "waiting for candles"}
              </div>
              {signals.length ? (
                <div className="paper-signals">
                  {signals.map((signal) => (
                    <div key={signal.name}>
                      <span className="d">{signal.name}</span>
                      <strong className={signal.up ? "g" : "r"}>
                        {signal.up ? "▲" : "▼"} {signal.value}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="t-note">Collecting at least 60 closed candles for the selected timeframe.</p>
              )}
            </section>
            {openCalls.length > 0 ? (
              <section className="t-panel paper-panel">
                <div className="t-ttl">
                  <h2>
                    <b className="k">[4]</b> Your calls
                  </h2>
                  <InfoButton label="Your calls">
                    Calls still open on this asset, with their live result. Each settles when its timer ends, its stop loss or take profit is hit, or you close it early.
                  </InfoButton>
                  <span className="d">{openCalls.length} open</span>
                </div>
                <div className="t-ttl-r">
                  <Link className="t-link" href="/arena/history">
                    history ↗
                  </Link>
                </div>
                <div className="t-scroll">
                  <table className="t-table num paper-calls">
                    <thead>
                      <tr>
                        <th className="l">Call</th>
                        <th>Margin</th>
                        <th>Lev</th>
                        <th>SL / TP</th>
                        <th>Entry</th>
                        <th>Now</th>
                        <th>P&amp;L</th>
                        <th className="l">Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {openCalls.map((call) => {
                        const current = market.quotes[call.asset];
                        const pnl = paperNet(call, current?.price);
                        return (
                          <tr key={call.id}>
                            <td className={`l ${call.direction === "up" ? "g" : "r"}`}>
                              {call.asset} {call.direction === "up" ? "↑ up" : "↓ down"}
                            </td>
                            <td>{amount(call.margin)}</td>
                            <td>{call.leverage}×</td>
                            <td className="d">
                              {call.stop}% / {call.take}%
                            </td>
                            <td>{price(call.entry)}</td>
                            <td>{price(current?.price)}</td>
                            <td className={tone(pnl) || "d"}>{signed(pnl)}</td>
                            <td className="l d">{remaining(call.expiresAt - now)} left</td>
                            <td>
                              <button type="button" className="t-link" onClick={() => close(call.id)}>
                                close
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[5]</b> Strategy
                </h2>
                <InfoButton label="Strategy">Automated strategies that place paper calls for you are planned but not available yet.</InfoButton>
              </div>
              <div className="t-ttl-r">
                <span className="d">coming soon</span>
              </div>
              <div className="paper-strategy-soon">
                <strong>Rule-based paper sessions</strong>
                <p className="t-note">Predefined strategies and a no-code rule builder will run here as automated paper sessions.</p>
              </div>
            </section>
          </div>
          <div className="paper-arena-side">
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[3]</b> Paper call
                </h2>
                <InfoButton label="Paper call">
                  Call the price up or down with paper money: choose margin, leverage (1–30×), stop loss and take profit. Losses are capped at your stop loss and gains at your take profit; a 10% fee comes off winning calls. Settles at the live price when the timer ends.
                </InfoButton>
              </div>
              <div className="t-ttl-r">{duration} min</div>
              {planSide ? (
                <p className="t-note" role="status">
                  Carried from Perp Planner: {first(query, "side")} {planLeverage}× on {asset}, so the matching call is <span className="w">{planSide}</span>.
                  {planLeverage > 30 ? <> Paper calls go up to 30×, so leverage was capped at 30×.</> : null}
                </p>
              ) : null}
              <div className="t-row t-row-top">
                <span className="w">Leverage</span>
                <span className="w num">{leverage}×</span>
              </div>
              <input
                className="t-range"
                type="range"
                min={1}
                max={30}
                step={1}
                value={leverage}
                aria-label="Leverage"
                style={{ ["--range-fill" as string]: `${((leverage - 1) / 29) * 100}%` }}
                onChange={(event) => setLeverage(Number(event.target.value))}
              />
              <div className="t-row t-row-flush d">
                <span>1×</span>
                <span>30×</span>
              </div>
              <p className="t-note">
                Exposure <span className="w">{amount(callMargin * leverage)}</span>
              </p>
              <div className="t-hr" />
              <label className="t-lbl" htmlFor="paper-margin">
                Margin
              </label>
              <div className="t-fld">
                <span className="d">$</span>
                <input id="paper-margin" type="number" inputMode="decimal" min={0.5} step="any" value={margin} onChange={(event) => setMargin(event.target.value)} />
              </div>
              <div className="t-chips paper-presets">
                {(
                  [
                    ["10%", 0.1],
                    ["50%", 0.5],
                    ["Max", 1],
                  ] as const
                ).map(([label, share]) => (
                  <button type="button" className="t-opt" key={label} onClick={() => setMargin((paper.balance * share).toFixed(2))}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="t-note">{amount(paper.balance)} available</p>
              <div className="t-hr" />
              <div className="t-row t-row-top">
                <label className="w" htmlFor="paper-stop">
                  Stop loss
                </label>
                <span className="r num">{stop}%{triggers(stop / leverage, -1)} · lose {amount((callMargin * stop) / 100)}</span>
              </div>
              <input
                className="t-range"
                id="paper-stop"
                type="range"
                min={5}
                max={50}
                step={5}
                value={stop}
                style={{ ["--range-fill" as string]: `${((stop - 5) / 45) * 100}%` }}
                onChange={(event) => setStop(Number(event.target.value))}
              />
              <div className="t-row t-row-flush d">
                <span>5% of margin</span>
                <span>50% of margin</span>
              </div>
              <div className="t-row paper-take-row">
                <label className="w" htmlFor="paper-take">
                  Take profit
                </label>
                <span className="g num">{take}%{triggers(take / leverage, 1)} · gain {amount((callMargin * take) / 100)}</span>
              </div>
              <input
                className="t-range"
                id="paper-take"
                type="range"
                min={5}
                max={100}
                step={5}
                value={take}
                style={{ ["--range-fill" as string]: `${((take - 5) / 95) * 100}%` }}
                onChange={(event) => setTake(Number(event.target.value))}
              />
              <div className="t-row t-row-flush d">
                <span>5% of margin</span>
                <span>100% of margin</span>
              </div>
              <div className="paper-outcomes">
                <div>
                  <span>Worst case loss</span>
                  <strong className="r">{amount((callMargin * stop) / 100)}</strong>
                  <small>@ {(stop / leverage).toFixed(2)}% price move</small>
                </div>
                <div>
                  <span>Take profit after fee</span>
                  <strong className="g">{amount(((callMargin * take) / 100) * 0.9)}</strong>
                  <small>@ {(take / leverage).toFixed(2)}% price move</small>
                </div>
              </div>
              <div className="paper-facts">
                <div>
                  <span>Settles in</span>
                  <b>{duration}:00</b>
                </div>
                <div>
                  <span>Settlement</span>
                  <b>sampled price</b>
                </div>
                <div>
                  <span>Paper fee</span>
                  <b>10% of profit</b>
                </div>
              </div>
              <div className="paper-call-buttons" role="group" aria-label="Call direction">
                <button type="button" className={`paper-call-button up${side === "up" ? " is-selected" : ""}`} aria-pressed={side === "up"} onClick={() => setSide("up")}>
                  ↑ Long<small>higher in {duration} min</small>
                </button>
                <button type="button" className={`paper-call-button down${side === "down" ? " is-selected" : ""}`} aria-pressed={side === "down"} onClick={() => setSide("down")}>
                  ↓ Short<small>lower in {duration} min</small>
                </button>
              </div>
              <button type="button" className="t-btn paper-book" disabled={!side || !canCall} onClick={() => side && open(side)}>
                {side ? `Book ${side === "up" ? "long" : "short"} paper trade` : "Choose long or short to book"}
              </button>
              <p className="t-note">Long and short only preview your stop loss and take profit prices. Nothing starts until you press Book.</p>
              {error ? (
                <p className="t-note r" role="alert">
                  {error}
                </p>
              ) : null}
              <p className="t-note">
                <span className={fresh ? "g" : "y"}>●</span> {fresh ? "live" : market.error ? "unavailable" : "waiting for"} price <span className="w num">{price(quote?.price)}</span> · Hyperliquid
              </p>
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
