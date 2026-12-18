"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { QUICK, SAMPLE_DEX, SAMPLE_POOLS } from "@/lib/omnifi/constants";
import { usd } from "@/lib/omnifi/format";
import { useOmni, watchFromSample } from "@/lib/omnifi/store";

export function LpToolkit() {
  const { s, addWatch, removeWatch, toast } = useOmni();
  const [a, setA] = useState("SOL");
  const [b, setB] = useState("USDC");
  const [status, setStatus] = useState(
    "Pick a pair above, then select Find DEXes. This app shows a sample of indexed SOL/USDC pools.",
  );
  const [show, setShow] = useState(false);

  const onFind = (e: FormEvent) => {
    e.preventDefault();
    setStatus("Searching pools… sample results appear immediately.");
    window.setTimeout(() => {
      setStatus(`found ${SAMPLE_POOLS.length} pools for ${a.toUpperCase()} / ${b.toUpperCase()}`);
      setShow(true);
    }, 400);
  };

  const toggleWatch = (key: string) => {
    if (s.watch.some((w) => w.key === key)) {
      removeWatch(key);
      toast("Removed from watchlist");
      return;
    }
    const pool = watchFromSample(key);
    if (!pool) return;
    const err = addWatch(pool);
    toast(err ?? "Added to watchlist");
  };

  const total = SAMPLE_DEX.reduce((sum, d) => sum + d.tvl, 0);

  return (
    <section className="view on" id="v-lp-toolkit">
      <header className="t-intro">
        <h1>LP Toolkit</h1>
        <p>
          A liquidity pool lets traders swap two tokens. Choose a token pair to find pools across exchanges and chains,
          compare their liquidity and trading volume, and add pools you want to follow to your watchlist.
        </p>
      </header>
      <section className="t-panel">
        <form className="pair-picker" onSubmit={onFind}>
          <div className="token-box">
            <label htmlFor="token-a">Token A</label>
            <input
              id="token-a"
              value={a}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setA(e.target.value)}
            />
            <div className="token-quick">
              {QUICK.map((t) => (
                <button
                  key={"a" + t}
                  type="button"
                  disabled={t === b.toUpperCase()}
                  aria-pressed={t === a.toUpperCase()}
                  onClick={() => setA(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="pair-swap"
            aria-label="Swap tokens"
            onClick={() => {
              setA(b);
              setB(a);
            }}
          >
            ⇄
          </button>
          <div className="token-box">
            <label htmlFor="token-b">Token B</label>
            <input
              id="token-b"
              value={b}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setB(e.target.value)}
            />
            <div className="token-quick">
              {QUICK.map((t) => (
                <button
                  key={"b" + t}
                  type="button"
                  disabled={t === a.toUpperCase()}
                  aria-pressed={t === b.toUpperCase()}
                  onClick={() => setB(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="t-btn pair-submit">
            Find DEXes
          </button>
          <button
            type="button"
            className="t-btn"
            onClick={() => {
              setA("SOL");
              setB("USDC");
              setShow(false);
              setStatus("Pick a pair above, then select Find DEXes.");
            }}
          >
            Reset
          </button>
        </form>
        <p className="t-note">
          {status.startsWith("found") ? (
            <>
              <span className="g">found</span> {SAMPLE_POOLS.length} pools for{" "}
              <span className="w">
                {a.toUpperCase()} / {b.toUpperCase()}
              </span>
            </>
          ) : (
            status
          )}
        </p>
        {show ? (
          <div>
            <div className="toolkit-summary">
              <span className="pair-glyphs" aria-hidden="true">
                <span>{a[0]}</span>
                <span>{b[0]}</span>
              </span>
              <div>
                <h2>
                  {a.toUpperCase()} / {b.toUpperCase()}
                </h2>
                <p>
                  {SAMPLE_POOLS.length} pools on {SAMPLE_DEX.length} DEXes
                </p>
              </div>
              <div className="toolkit-total">
                <span>Total liquidity</span>
                <b>{usd(total)}</b>
              </div>
            </div>
            <h3 className="toolkit-heading">Available DEXes</h3>
            <div className="t-scroll">
              <table className="toolkit-table">
                <thead>
                  <tr>
                    <th>DEX</th>
                    <th className="txt">Chain</th>
                    <th>Pools</th>
                    <th>TVL</th>
                    <th>Share of TVL</th>
                    <th>Volume 24h</th>
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_DEX.map((d) => {
                    const share = (d.tvl / total) * 100;
                    return (
                      <tr key={d.dex}>
                        <th>{d.dex}</th>
                        <td className="txt">{d.chain}</td>
                        <td>{d.pools}</td>
                        <td>{usd(d.tvl)}</td>
                        <td>
                          <span className="share">
                            <span className="share-bar">
                              <i style={{ width: share + "%" }} />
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
              <span>Pools</span>{" "}
              <Link href="/watchlist" className="t-link">
                watchlist {s.watch.length} / 4 →
              </Link>
            </h3>
            <div className="t-scroll">
              <table className="toolkit-table">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th className="txt">DEX</th>
                    <th className="txt">Chain</th>
                    <th>TVL</th>
                    <th>Volume 24h</th>
                    <th className="txt">Address</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {SAMPLE_POOLS.map((p) => {
                    const key = p.chain + ":" + p.address;
                    const on = s.watch.some((w) => w.key === key);
                    return (
                      <tr key={key}>
                        <th>
                          <a
                            className="toolkit-pool-link"
                            href={`https://www.geckoterminal.com/${p.chain}/pools/${p.address}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {a.toUpperCase()} / {b.toUpperCase()} ↗
                          </a>
                        </th>
                        <td className="txt">{p.dex}</td>
                        <td className="txt">{p.chain}</td>
                        <td>{usd(p.tvl)}</td>
                        <td>{usd(p.volume24h)}</td>
                        <td className="txt">
                          {p.address.slice(0, 4)}…{p.address.slice(-4)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`toolkit-watch${on ? " is-on" : ""}`}
                            onClick={() => toggleWatch(key)}
                          >
                            {on ? "watching" : "+ watch"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        <p className="t-note">Data from GeckoTerminal pool search in the live data path. This build uses a sample so it opens without a server.</p>
      </section>
    </section>
  );
}
