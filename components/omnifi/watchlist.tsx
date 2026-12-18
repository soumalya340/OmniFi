"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { SLOT } from "@/lib/omnifi/constants";
import { pct, usd } from "@/lib/omnifi/format";
import { useOmni, type WatchPool } from "@/lib/omnifi/store";

function sampleMetrics(p: WatchPool, i: number) {
  const tvl = p.tvl ?? [38.21e6, 21.77e6, 9.84e6, 6.12e6][i];
  const v24 = p.volume24h ?? tvl * 1.4;
  return {
    tvl,
    v24,
    v6: v24 / 4,
    v1: v24 / 24,
    turn: v24 / tvl,
    fees: (v24 * (p.fee || 0.05)) / 100,
    fee: p.fee || 0.05,
    trades: Math.round(v24 / 400),
    move: [-0.91, -0.74, -1.12, -0.55][i],
    age: ["1,102 d", "903 d", "688 d", "1,390 d"][i],
    hist: [0.7, 0.9, 1.1, 0.8, 1.3, 1.0, 1.2].map((m) => (v24 * m) / 7),
  };
}

type MetricId = "tvl" | "v24" | "v6" | "v1" | "turn" | "fees" | "fee" | "trades" | "move" | "age";

export function WatchlistView() {
  const { s, addWatch, removeWatch } = useOmni();
  const [net, setNet] = useState("solana");
  const [input, setInput] = useState("");
  const [msg, setMsg] = useState(
    "A pasted GeckoTerminal link sets the network for you. You can also press + watch on any pool in the LP Toolkit.",
  );
  const [msgTone, setMsgTone] = useState<"t-note" | "t-note r" | "t-note g">("t-note");
  const chartRef = useRef<SVGSVGElement>(null);

  const cols = useMemo(
    () => s.watch.map((w, i) => ({ ...w, m: sampleMetrics(w, i) })),
    [s.watch],
  );

  useEffect(() => {
    const svg = chartRef.current;
    if (!svg || !cols.length) return;
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const W = Math.max(640, svg.parentElement?.clientWidth || 800);
    const H = 240;
    const L = 64;
    const B = 26;
    const T = 10;
    const plotW = W - L;
    const plotH = H - B - T;
    const ymax = Math.max(...cols.flatMap((c) => c.m.hist));
    const y = (v: number) => T + plotH - (v / ymax) * plotH;
    const group = plotW / 7;
    const inner = group * 0.72;
    const barW = Math.max(3, (inner - 2 * (cols.length - 1)) / cols.length);
    let html = "";
    for (let t = 0; t <= 4; t++) {
      const v = (ymax * t) / 4;
      html += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--t-row)" stroke-dasharray="2 4"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" fill="var(--t-dim)" font-size="11">${usd(v)}</text>`;
    }
    days.forEach((d, di) => {
      html += `<text x="${L + group * di + group / 2}" y="${H - 8}" text-anchor="middle" fill="var(--t-dim)" font-size="11">${d}</text>`;
      cols.forEach((c, i) => {
        const val = c.m.hist[di];
        const x = L + group * di + (group - inner) / 2 + i * (barW + 2);
        html += `<rect x="${x}" y="${y(val)}" width="${barW}" height="${Math.max(1, T + plotH - y(val))}" fill="${SLOT[c.slot]}"/>`;
      });
    });
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = html;
  }, [cols]);

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    let pool: Omit<WatchPool, "slot"> | null = null;
    if (/geckoterminal\.com/i.test(text)) {
      try {
        const [chain, kind, address] = new URL(/^https?:/i.test(text) ? text : "https://" + text).pathname
          .split("/")
          .filter(Boolean);
        if (kind === "pools" && address)
          pool = {
            network: chain,
            chain,
            address,
            key: chain + ":" + address,
            name: address.slice(0, 4) + "…" + address.slice(-4),
          };
      } catch {}
    } else if (text.length >= 20) {
      pool = {
        network: net,
        chain: net,
        address: text,
        key: net + ":" + text,
        name: text.slice(0, 4) + "…" + text.slice(-4),
      };
    }
    if (!pool) {
      setMsgTone("t-note r");
      setMsg("Paste a pool address or a GeckoTerminal pool link.");
      return;
    }
    const err = addWatch(pool);
    if (err) {
      setMsgTone("t-note r");
      setMsg(err);
      return;
    }
    setInput("");
    setMsgTone("t-note g");
    setMsg(`Added ${pool.name} on ${pool.network}.`);
  };

  const maxOf = (id: MetricId) => Math.max(...cols.map((c) => Number(c.m[id]) || 0));
  const bar = (v: number, m: number, color: string) => {
    const n = m > 0 ? Math.max(v > 0 ? 1 : 0, Math.round((v / m) * 14)) : 0;
    return `<span class="wl-bar"><span style="color:${color}">${"█".repeat(n)}</span><span class="f">${"░".repeat(14 - n)}</span></span>`;
  };

  const METRICS: [MetricId, string, (c: (typeof cols)[number]) => string, boolean][] = [
    ["tvl", "TVL", (c) => usd(c.m.tvl), true],
    ["v24", "volume 24h", (c) => usd(c.m.v24), true],
    ["v6", "volume 6h", (c) => usd(c.m.v6), false],
    ["v1", "volume 1h", (c) => usd(c.m.v1), false],
    ["turn", "volume / TVL 24h", (c) => c.m.turn.toFixed(2) + "×", false],
    ["fees", "fees 24h, est.", (c) => usd(c.m.fees), false],
    ["fee", "fee tier", (c) => c.m.fee + "%", false],
    ["trades", "trades 24h", (c) => c.m.trades.toLocaleString(), false],
    ["move", "price 24h", (c) => pct(c.m.move), false],
    ["age", "pool age", (c) => c.m.age, false],
  ];

  const simRows: [string, (i: number) => string][] = [
    ["Starting capital", () => "$10,000"],
    ["Ending token value before fees", (i) => ["$9,810", "$9,810", "$9,760", "$9,790"][i]],
    ["Your estimated fees", (i) => ["$120", "$70", "$210", "$40"][i]],
    ["Ending value", (i) => ["$9,920", "$9,870", "$9,950", "$9,820"][i]],
    ["Difference vs holding", (i) => ["+$30", "−$20", "+$60", "−$70"][i]],
  ];

  return (
    <section className="view on" id="v-watchlist">
      <div className="t-intro">
        <h1>Pool watchlist</h1>
        <p>
          Follow up to four liquidity pools in one place. Add a pool from the LP Toolkit to compare liquidity, trading
          activity, estimated fees, and the last seven days of volume. Your list stays in this browser.
        </p>
      </div>
      <section className="t-panel" id="wl-add-panel">
        <div className="t-ttl">
          <h2>
            <b className="k">[1]</b> Add a pool
          </h2>
          <span className="d">any chain on GeckoTerminal</span>
        </div>
        <div className="t-ttl-r">
          <span>
            {s.watch.length} / 4
          </span>{" "}
          slots
        </div>
        <form className="wl-add" onSubmit={onAdd}>
          <select className="t-sel" aria-label="Network" value={net} onChange={(e) => setNet(e.target.value)}>
            <option value="solana">Solana</option>
            <option value="eth">Ethereum</option>
            <option value="base">Base</option>
            <option value="bsc">BNB Chain</option>
          </select>
          <div className="t-fld">
            <input
              placeholder="paste a pool address or GeckoTerminal pool link"
              autoComplete="off"
              spellCheck={false}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </div>
          <button type="submit" className="t-btn">
            <span>[Enter]</span> add
          </button>
        </form>
        <p className={msgTone}>
          {msg.includes("LP Toolkit") ? (
            <>
              A pasted GeckoTerminal link sets the network for you. You can also press <span className="k">+ watch</span>{" "}
              on any pool in the <Link href="/lp-toolkit">LP Toolkit</Link>.
            </>
          ) : (
            msg
          )}
        </p>
      </section>
      <section className="t-panel">
        <div className="t-ttl">
          <h2>
            <b className="k">[2]</b> Side by side
          </h2>
          <span className="d">volume and TVL</span>
        </div>
        {!cols.length ? (
          <div className="t-empty">
            <div className="w">Your watchlist is empty</div>
            <p className="d">Add up to 4 pools from any chain to compare their volume and TVL here.</p>
          </div>
        ) : (
          <>
            <div className="t-scroll">
              <table className="t-table num">
                <thead>
                  <tr>
                    <th className="l">metric</th>
                    {cols.map((c) => (
                      <th key={c.key} className="l">
                        <div className="wl-head">
                          <span className="wl-swatch" style={{ background: SLOT[c.slot] }} />
                          <span className="wl-name">
                            <span className="w">{c.name || c.pair || "pool"}</span>
                            <span className="d">
                              {c.dex || ""} · {c.network || c.chain}
                            </span>
                          </span>
                          <span className="wl-actions">
                            <a
                              href={`https://www.geckoterminal.com/${c.network || c.chain}/pools/${c.address}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              ↗
                            </a>
                            <button type="button" className="t-link" onClick={() => removeWatch(c.key)}>
                              ×
                            </button>
                          </span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {METRICS.map(([id, label, fmtv, hasBar]) => (
                    <tr key={id}>
                      <td className="l d">{label}</td>
                      {cols.map((c) => {
                        const best =
                          ["tvl", "v24", "v6", "v1", "turn", "fees", "trades"].includes(id) &&
                          cols.length > 1 &&
                          c.m[id] === maxOf(id);
                        return (
                          <td key={c.key} className={`l ${id === "move" ? (c.m.move > 0 ? "g" : c.m.move < 0 ? "r" : "") : ""}`}>
                            {hasBar ? (
                              <span dangerouslySetInnerHTML={{ __html: bar(Number(c.m[id]), maxOf(id), SLOT[c.slot]) }} />
                            ) : null}
                            <span className={best ? "w" : ""}>{fmtv(c)}</span>
                            {best ? <span className="k"> ▲</span> : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="t-note">▲ highest of your pools · fees 24h, est. = 24h volume × fee tier · sample data</p>
          </>
        )}
      </section>
      {cols.length ? (
        <>
          <section className="t-panel">
            <div className="t-ttl">
              <h2>
                <b className="k">[3]</b> Volume, last 7 days
              </h2>
              <span className="d">daily, UTC</span>
            </div>
            <div className="wl-legend">
              {cols.map((c) => (
                <span key={c.key}>
                  <span className="wl-swatch" style={{ background: SLOT[c.slot] }} />
                  {c.name || c.pair} <span className="d">{c.dex || ""}</span>
                </span>
              ))}
            </div>
            <svg ref={chartRef} id="wl-chart" width="100%" height="240" />
          </section>
          <section className="t-panel">
            <div className="t-ttl">
              <h2>
                <b className="k">[4]</b> If I had deposited
              </h2>
              <span className="d">sample replay</span>
            </div>
            <p className="t-note">
              Your $10,000 would have ended near <span className="w">{usd(9920)}</span> in the first pool. You earned
              fees and finished slightly ahead of holding. Sample only.
            </p>
            <div className="t-scroll">
              <table className="t-table num">
                <thead>
                  <tr>
                    <th className="l">Result</th>
                    {cols.map((c) => (
                      <th key={c.key}>{c.dex || c.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {simRows.map(([label, fn]) => (
                    <tr key={label}>
                      <td className="l d">{label}</td>
                      {cols.map((c, i) => (
                        <td key={c.key}>{fn(i)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="t-note">Sample figures. The live app replays hourly pool history from GeckoTerminal.</p>
          </section>
        </>
      ) : null}
    </section>
  );
}
