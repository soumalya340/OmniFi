"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CandleChart } from "./chart";
import { makeCandles, signalsFrom } from "@/lib/omnifi/candles";
import { paperNet } from "@/lib/omnifi/calc";
import { FALLBACK, TOKENS } from "@/lib/omnifi/constants";
import { amt, pct, px, remain, tone, when } from "@/lib/omnifi/format";
import { useOmni } from "@/lib/omnifi/store";

function firstQuery(q: Record<string, string | string[] | undefined> | undefined, key: string) {
  const v = q?.[key];
  return Array.isArray(v) ? v[0] : v;
}

export function ArenaView({
  mode,
  asset,
  query,
}: {
  mode: "lobby" | "history" | "trade";
  asset?: string;
  query?: Record<string, string | string[] | undefined>;
}) {
  const { s, patch, settlePaper, openCall, closeCall } = useOmni();
  const router = useRouter();
  const isHistory = mode === "history";
  const isArena = mode === "trade";

  useEffect(() => {
    if (asset && TOKENS.some((t) => t.id === asset)) patch({ paperAsset: asset });
    const lev = firstQuery(query, "lev");
    const margin = firstQuery(query, "margin");
    if (lev) patch({ pLev: Math.max(1, Math.min(30, Math.round(+lev) || 1)) });
    if (margin) patch({ pMargin: Math.max(0.5, Math.min(s.paper.balance, +margin || 50)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset]);

  useEffect(() => {
    settlePaper();
  }, [s.tick, settlePaper]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      const key = /^[a-z]$/i.test(e.key)
        ? e.shiftKey
          ? e.key.toUpperCase()
          : e.key.toLowerCase()
        : e.key;
      if (!isArena) {
        if (key === "j" || key === "ArrowDown" || key === "k" || key === "ArrowUp") {
          e.preventDefault();
          const ids = TOKENS.map((t) => t.id);
          const i = ids.indexOf(s.paperAsset as (typeof ids)[number]);
          const next = ids[Math.max(0, Math.min(ids.length - 1, i + (key === "j" || key === "ArrowDown" ? 1 : -1)))];
          patch({ paperAsset: next });
        }
        if (key === "ArrowLeft" || key === "ArrowRight") patch({ duration: s.duration === 5 ? 15 : 5 });
        if (key === "Enter") router.push("/arena/" + s.paperAsset);
      } else {
        if (key === "m") router.push("/arena");
        if (key === "u") openCall("up");
        if (key === "d") openCall("down");
        if (key === "1" || key === "2" || key === "3") {
          patch({ pMargin: +(s.paper.balance * [0.1, 0.5, 1][+key - 1]).toFixed(2) });
        }
        if (key === "[" || key === "]") {
          patch({ pLev: Math.max(1, Math.min(30, s.pLev + (key === "]" ? 1 : -1))) });
        }
        if (key === "ArrowLeft" || key === "ArrowRight") {
          e.preventDefault();
          patch({ stop: Math.max(5, Math.min(50, s.stop + (key === "ArrowRight" ? 5 : -5))) });
        }
        if (key === "ArrowUp" || key === "ArrowDown") {
          e.preventDefault();
          patch({ take: Math.max(5, Math.min(100, s.take + (key === "ArrowUp" ? 5 : -5))) });
        }
        if (key === "x") {
          const open = s.paper.calls.find((c) => c.status === "open");
          if (open) closeCall(open.id);
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isArena, s, patch, router, openCall, closeCall]);

  const settled = s.paper.calls.filter((c) => c.status === "settled");
  const st = {
    wins: settled.filter((c) => (c.pnl ?? 0) > 0).length,
    losses: settled.filter((c) => (c.pnl ?? 0) < 0).length,
    draws: settled.filter((c) => (c.pnl ?? 0) === 0).length,
    net: settled.reduce((a, c) => a + (c.pnl ?? 0), 0),
    n: settled.length,
  };
  const sorted = [...settled].sort((a, b) => (b.settledAt || 0) - (a.settledAt || 0));
  const q = s.quotes[s.paperAsset] || { price: FALLBACK[s.paperAsset], chg: 0 };
  const candles = useMemo(
    () => makeCandles(q.price || FALLBACK[s.paperAsset] || 100, 88),
    [q.price, s.paperAsset],
  );
  const last = candles[candles.length - 1];
  const sig = signalsFrom(candles);
  const open = s.paper.calls.filter((c) => c.status === "open");
  const can = s.pMargin >= 0.5 && s.pMargin <= s.paper.balance && q.price > 0;
  const [err, setErr] = useState("");

  const place = (dir: "up" | "down") => {
    const msg = openCall(dir);
    setErr(msg ?? "");
  };

  return (
    <section className="view on" id="v-arena">
      <div className="t-intro">
        <h1>Arena</h1>
        <p>
          Practice a price call with virtual money. Pick an asset, decide whether it will rise or fall, and set your
          amount and time. Review the result in your trade history; no real funds or orders are involved.
        </p>
      </div>
      <div className="paper-modes">
        <span className="w">Arena</span>
        <span className="d">
          {isHistory ? "· review your completed calls" : isArena ? "· call it up or down" : "· pick an asset, call it up or down"}
        </span>
        <span className="paper-balance">
          available <strong>{amt(s.paper.balance)}</strong> USDC
        </span>
      </div>
      <div className="paper-record">
        <span className="g">{st.wins} wins</span>
        <span className="r">{st.losses} losses</span>
        <span className="d">{st.draws} draws</span>
        <span className={st.net >= 0 ? "g" : "r"}>net {amt(st.net)}</span>
        <span className="d">· saved on this device</span>
      </div>

      {!isArena ? (
        <div id="paper-lobby">
          <nav className="paper-tabs" aria-label="Paper trade sections">
            <Link href="/arena" aria-current={!isHistory ? "page" : undefined}>
              Assets
            </Link>
            <Link href="/arena/history" aria-current={isHistory ? "page" : undefined}>
              History <span>{st.n}</span>
            </Link>
          </nav>
          {!isHistory ? (
            <div>
              <section className="t-panel paper-panel">
                <div className="t-ttl">
                  <h2>
                    <b className="k">[1]</b> Assets
                  </h2>
                  <span className="d">each asset has its own chart and paper calls</span>
                </div>
                <div className="t-scroll">
                  <table className="t-table paper-assets">
                    <thead>
                      <tr>
                        <th className="l t-cur-col" />
                        <th className="l">
                          token <span className="d">[j/k]</span>
                        </th>
                        <th className="l">name</th>
                        <th>mark price</th>
                        <th>24h change</th>
                        <th className="l">trend</th>
                      </tr>
                    </thead>
                    <tbody>
                      {TOKENS.map((t) => {
                        const qq = s.quotes[t.id] || { price: FALLBACK[t.id], chg: 0 };
                        const sel = t.id === s.paperAsset;
                        return (
                          <tr
                            key={t.id}
                            className={sel ? "sel" : ""}
                            onClick={() => patch({ paperAsset: t.id })}
                            onDoubleClick={() => router.push("/arena/" + t.id)}
                          >
                            <td className="t-cur">{sel ? "›" : ""}</td>
                            <td className="l w">
                              {t.symbol} {t.id}
                            </td>
                            <td className="l d">{t.name}</td>
                            <td>{qq.price ? "$" + px(qq.price) : "—"}</td>
                            <td className={tone(qq.chg)}>{pct(qq.chg)}</td>
                            <td className="l d">
                              {Number.isFinite(qq.chg) ? (
                                <>
                                  <span className={tone(qq.chg)}>{qq.chg >= 0 ? "▲" : "▼"}</span>{" "}
                                  {Math.abs(qq.chg).toFixed(2)}% over 24h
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
                  Hyperliquid perpetual mark prices when the network allows · otherwise Binance spot as a stand-in ·
                  paper calls place no orders
                </p>
              </section>
              <div className="t-grid t-g2 paper-lobby-bottom">
                <section className="t-panel paper-panel">
                  <div className="t-ttl">
                    <h2>
                      <b className="k">[2]</b> Duration
                    </h2>
                    <span className="d">[←/→]</span>
                  </div>
                  <div className="t-chips paper-duration">
                    {([5, 15] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        className="t-opt"
                        aria-pressed={s.duration === d}
                        onClick={() => patch({ duration: d })}
                      >
                        {d} min
                      </button>
                    ))}
                  </div>
                  <p className="t-note">
                    The call settles on the first fresh quote after the timer, or earlier when a stop loss or take profit
                    is reached.
                  </p>
                </section>
                <section className="t-panel paper-panel">
                  <div className="t-ttl">
                    <h2>
                      <b className="k">[3]</b> Ready
                    </h2>
                  </div>
                  <div className="t-stats t-cols-3 paper-ready-stats">
                    <div className="t-stat">
                      <div className="t">available balance</div>
                      <div className="v num">{amt(s.paper.balance)}</div>
                    </div>
                    <div className="t-stat">
                      <div className="t">duration</div>
                      <div className="v num">{s.duration}:00</div>
                    </div>
                    <div className="t-stat">
                      <div className="t">stop loss</div>
                      <div className="v">set in arena</div>
                    </div>
                  </div>
                  <div className="paper-enter">
                    <button
                      type="button"
                      className="t-btn paper-primary"
                      onClick={() => router.push("/arena/" + s.paperAsset)}
                    >
                      [Enter] enter arena · {s.paperAsset} {s.duration} min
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
                <span className="d">
                  {sorted.length} completed {sorted.length === 1 ? "trade" : "trades"}
                </span>
              </div>
              {sorted.length ? (
                <div className="t-scroll">
                  <table className="t-table num">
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
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map((c) => (
                        <tr key={c.id}>
                          <td className="l d">{when(c.settledAt)}</td>
                          <td className={`l ${c.direction === "up" ? "g" : "r"}`}>
                            {c.asset} {c.direction === "up" ? "↑ up" : "↓ down"}
                          </td>
                          <td>{amt(c.margin)}</td>
                          <td>{c.leverage}×</td>
                          <td>${px(c.entry)}</td>
                          <td>${px(c.exit ?? 0)}</td>
                          <td className={tone(c.pnl)}>{amt(c.pnl)}</td>
                          <td className="l">
                            <span className={tone(c.pnl)}>
                              {(c.pnl ?? 0) > 0 ? "win" : (c.pnl ?? 0) < 0 ? "loss" : "draw"}
                            </span>
                            <span className="d"> · {c.reason}</span>
                          </td>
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
              </div>
              <div className="t-ttl-r">
                <button type="button" className="t-link" onClick={() => router.push("/arena")}>
                  [m] ‹ change market
                </button>
              </div>
              <div className="paper-chart-head">
                <div>
                  <div className="w">
                    {s.paperAsset} / USDC · 1m
                  </div>
                  <div className="d">
                    {last ? `O $${px(last.o)}  H $${px(last.h)}  L $${px(last.l)}  C $${px(last.c)}` : "indicative candles"}
                  </div>
                </div>
                <div className="paper-quote">
                  <strong>{q.price ? "$" + px(q.price) : "—"}</strong>
                  <span className={tone(q.chg)}>{pct(q.chg)} 24h</span>
                </div>
              </div>
              <CandleChart candles={candles} />
              <p className="t-note">Calls settle from sampled mark quotes. Fast moves between samples may be missed.</p>
            </section>
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[2]</b> Market signals
                </h2>
              </div>
              <div className={`t-ttl-r ${sig.filter((x) => x.up).length >= 3 ? "g" : "r"}`}>
                {sig.length ? `${sig.filter((x) => x.up).length} of 5 point up` : "waiting for candles"}
              </div>
              <div className="paper-signals">
                {sig.map((x) => (
                  <div key={x.name}>
                    <span className="d">{x.name}</span>
                    <strong className={x.up ? "g" : "r"}>
                      {x.up ? "▲" : "▼"} {x.value}
                    </strong>
                  </div>
                ))}
              </div>
            </section>
            {open.length ? (
              <section className="t-panel paper-panel">
                <div className="t-ttl">
                  <h2>
                    <b className="k">[4]</b> Your calls
                  </h2>
                  <span className="d">{open.length} open</span>
                </div>
                <div className="t-scroll">
                  <table className="t-table num">
                    <thead>
                      <tr>
                        <th className="l">call</th>
                        <th>margin</th>
                        <th>lev</th>
                        <th>SL / TP</th>
                        <th>entry</th>
                        <th>now</th>
                        <th>P&amp;L</th>
                        <th className="l">status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {open.map((c) => {
                        const nowQ = s.quotes[c.asset]?.price;
                        const pnl = nowQ ? paperNet(c, nowQ) : null;
                        return (
                          <tr key={c.id}>
                            <td className={`l ${c.direction === "up" ? "g" : "r"}`}>
                              {c.asset} {c.direction === "up" ? "↑ up" : "↓ down"}
                            </td>
                            <td>{amt(c.margin)}</td>
                            <td>{c.leverage}×</td>
                            <td className="d">
                              {c.stop}% / {c.take}%
                            </td>
                            <td>${px(c.entry)}</td>
                            <td>{nowQ ? "$" + px(nowQ) : "—"}</td>
                            <td className={tone(pnl)}>{amt(pnl)}</td>
                            <td className="l d">{remain(c.expiresAt - (s.now || c.expiresAt))} left</td>
                            <td>
                              <button type="button" className="t-link" onClick={() => closeCall(c.id)}>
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
              </div>
              <div className="t-ttl-r">
                <span className="d">coming soon</span>
              </div>
              <div className="paper-strategy-soon">
                <strong>Strategy automation is coming soon</strong>
                <p className="t-note">
                  Predefined rules, the rule builder, and automated sessions will appear here. Paper calls above are
                  available now.
                </p>
              </div>
            </section>
          </div>
          <div className="paper-arena-side">
            <section className="t-panel paper-panel">
              <div className="t-ttl">
                <h2>
                  <b className="k">[3]</b> Paper call
                </h2>
              </div>
              <div className="t-ttl-r">{s.duration} min</div>
              <div className="t-row t-row-top">
                <span className="k">
                  leverage <span className="d">[[ ]]</span>
                </span>
                <span className="w num">{s.pLev}×</span>
              </div>
              <input
                className="t-range"
                type="range"
                min={1}
                max={30}
                step={1}
                value={s.pLev}
                aria-label="Leverage"
                onChange={(e) => patch({ pLev: +e.target.value })}
              />
              <div className="t-row t-row-flush d">
                <span>1×</span>
                <span>30×</span>
              </div>
              <p className="t-note">
                Position exposure <span className="w">{amt(s.pMargin * s.pLev)}</span>
              </p>
              <div className="t-hr" />
              <label className="t-lbl" htmlFor="pmargin">
                margin amount <span className="d">[1-3]</span>
              </label>
              <div className="t-fld">
                <span className="d">$</span>
                <input
                  id="pmargin"
                  type="number"
                  inputMode="decimal"
                  min={0.5}
                  step="any"
                  value={s.pMargin}
                  onChange={(e) => patch({ pMargin: +e.target.value })}
                />
              </div>
              <div className="t-chips paper-presets">
                {[
                  [0.1, "[1] 10%"],
                  [0.5, "[2] 50%"],
                  [1, "[3] max"],
                ].map(([share, label]) => (
                  <button
                    key={label}
                    type="button"
                    className="t-opt"
                    onClick={() => patch({ pMargin: +(s.paper.balance * (share as number)).toFixed(2) })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="t-note">{amt(s.paper.balance)} available</p>
              <div className="t-hr" />
              <div className="t-row t-row-top">
                <label className="k" htmlFor="pstop">
                  stop loss <span className="d">[←/→]</span>
                </label>
                <span className="r num">{s.stop}%</span>
              </div>
              <input
                className="t-range"
                id="pstop"
                type="range"
                min={5}
                max={50}
                step={5}
                value={s.stop}
                onChange={(e) => patch({ stop: +e.target.value })}
              />
              <div className="t-row t-row-flush d">
                <span>5% of margin</span>
                <span>50% of margin</span>
              </div>
              <div className="t-row" style={{ marginTop: 16 }}>
                <label className="k" htmlFor="ptake">
                  take profit <span className="d">[↑/↓]</span>
                </label>
                <span className="g num">{s.take}%</span>
              </div>
              <input
                className="t-range"
                id="ptake"
                type="range"
                min={5}
                max={100}
                step={5}
                value={s.take}
                onChange={(e) => patch({ take: +e.target.value })}
              />
              <div className="t-row t-row-flush d">
                <span>5% of margin</span>
                <span>100% of margin</span>
              </div>
              <div className="paper-outcomes">
                <div>
                  <span>worst case loss</span>
                  <strong className="r">{amt((s.pMargin * s.stop) / 100)}</strong>
                  <small>@ {(s.stop / s.pLev).toFixed(2)}% price move</small>
                </div>
                <div>
                  <span>take profit after fee</span>
                  <strong className="g">{amt((s.pMargin * s.take) / 100 * 0.9)}</strong>
                  <small>@ {(s.take / s.pLev).toFixed(2)}% price move</small>
                </div>
              </div>
              <div className="paper-facts">
                <div>
                  <span>settles in</span>
                  <b>{s.duration}:00</b>
                </div>
                <div>
                  <span>settlement</span>
                  <b>sampled mark</b>
                </div>
                <div>
                  <span>paper fee</span>
                  <b>10% of profit</b>
                </div>
              </div>
              <div className="paper-call-buttons">
                <button type="button" className="paper-call-button up" disabled={!can} onClick={() => place("up")}>
                  [u] ↑ WILL GO UP<small>higher in {s.duration} mins</small>
                </button>
                <button type="button" className="paper-call-button down" disabled={!can} onClick={() => place("down")}>
                  [d] ↓ WILL GO DOWN<small>lower in {s.duration} mins</small>
                </button>
              </div>
              <p className={`t-note r${err ? "" : " hidden"}`} id="paper-err" role="alert">
                {err}
              </p>
              <p className="t-note">
                <span className={q.price ? "g" : "y"}>●</span> mark price{" "}
                <span className="w num">{q.price ? "$" + px(q.price) : "—"}</span>
              </p>
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
