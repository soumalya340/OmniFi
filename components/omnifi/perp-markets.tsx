"use client";

import { useEffect, useState } from "react";
import { rankMarkets, type PerpSort } from "@/lib/omnifi/perpRanking";
import type { PerpRow } from "@/lib/server/perps";
import { InfoButton } from "./info";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const usd = (value: number | null) => (value == null ? "—" : dollars.format(value));
const signed = (value: number, digits: number) =>
  value.toLocaleString("en-US", { signDisplay: "exceptZero", minimumFractionDigits: digits, maximumFractionDigits: digits });
const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable);
};

function age(traded: number | null, now: number) {
  if (!traded || traded * 1000 > now) return "unknown";
  const minutes = Math.floor((now - traded * 1000) / 60000);
  return minutes < 1 ? "<1 min" : minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + " hr";
}

type Data = { asset: string; coin: string | null; rows: PerpRow[]; partial?: boolean; at: number };

/** Perpetual contracts for the asset on decentralized exchanges, ranked for the side being planned. */
export function PerpMarkets({ asset, side }: { asset: string; side: "long" | "short" }) {
  const [data, setData] = useState<Data | null>(null);
  const [failure, setFailure] = useState<{ asset: string; message: string } | null>(null);
  const [sort, setSort] = useState<PerpSort>("funding");
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState(0);
  const [retry, setRetry] = useState(0);
  const valid = /^[A-Z0-9]{2,10}$/.test(asset);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const response = await fetch("/api/perps?scope=dex&asset=" + asset, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.rows)) throw new Error(result.error);
        if (!controller.signal.aborted) {
          setData({ asset, coin: result.coin, rows: result.rows, partial: result.partial, at: Date.now() });
          setFailure(null);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "";
          setData(null);
          setFailure({ asset, message: message.startsWith("CoinGecko") ? message : "Could not load perpetual markets." });
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 60000);
      }
    }
    timer = setTimeout(load, 450);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [asset, valid, retry]);

  // Results and errors belong to the asset they were fetched for.
  const mine = data?.asset === asset ? data : null;
  const error = failure?.asset === asset ? failure.message : "";
  const now = mine?.at ?? 0;
  const rows = rankMarkets(mine?.rows ?? [], side, sort, now);
  const shown = expanded ? rows : rows.slice(0, 7);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
      if (event.key === "j" || event.key === "k") document.getElementById("panel-6")?.scrollIntoView({ block: "nearest" });
      if (event.key === "j") setSelected((i) => Math.min(shown.length - 1, i + 1));
      if (event.key === "k") setSelected((i) => Math.max(0, i - 1));
      if (event.key === "A" && rows.length > 7) setExpanded((open) => !open);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shown.length, rows.length]);

  return (
    <section className="t-panel perp-markets" id="panel-6" aria-labelledby="perp-title">
      <div className="t-ttl">
        <h2 id="perp-title">
          <b className="k">[6]</b> Perp funding &amp; basis
        </h2>
        <InfoButton label="Perp funding and basis">
          Perpetual contracts for this asset on decentralized exchanges. <b className="w">Funding</b> is the periodic payment between longs
          and shorts; the side column says whether your side receives or pays it. <b className="w">Basis</b> is the contract price’s gap to the
          index in basis points. Funding intervals differ by venue. Move with <b className="k">[j]</b>/<b className="k">[k]</b>.
        </InfoButton>
        <span className="d">
          {asset || "asset"} · {side}
          {mine?.coin && " · " + mine.coin}
        </span>
      </div>
      {rows.length > 0 ? (
        <div className="t-ttl-r">
          <label htmlFor="perp-sort">sort</label>{" "}
          <select id="perp-sort" className="t-sel" value={sort} onChange={(event) => setSort(event.target.value as PerpSort)}>
            <option value="funding">funding for {side}s</option>
            <option value="basis">basis closest to zero</option>
            <option value="volume">highest 24h volume</option>
            <option value="interest">highest open interest</option>
          </select>
        </div>
      ) : null}
      {error ? (
        <p role="alert">
          <span className="r">{error}</span>{" "}
          <button type="button" className="t-btn" onClick={() => { setFailure(null); setRetry((n) => n + 1); }}>
            retry
          </button>
        </p>
      ) : !rows.length ? (
        <p className="d" role="status">
          {!valid ? "Enter an asset symbol to compare markets." : mine ? "No supported DEX perpetuals found for " + asset + "." : "Loading perpetual markets…"}
        </p>
      ) : (
        <>
          <p className="d t-lead">
            {rows.length} contracts{mine?.partial && " · partial coverage"} · DEXs only · intervals vary by venue, check interval and fees before comparing
          </p>
          <div className="t-scroll">
            <table className="t-table num">
              <thead>
                <tr>
                  <th className="l t-cur-col" aria-hidden="true" />
                  <th className="l">#</th>
                  <th className="l">Venue / contract</th>
                  <th>Funding</th>
                  <th>{side === "short" ? "Short side" : "Long side"}</th>
                  <th>Basis bps</th>
                  <th>Open interest</th>
                  <th>Vol 24h</th>
                  <th>Last trade</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => (
                  <tr key={row.id} className={index === selected ? "sel" : undefined} onClick={() => setSelected(index)}>
                    <td className="t-cur">{index === selected ? "›" : ""}</td>
                    <td className="l d">{index + 1}</td>
                    <td className="l">
                      <span className="w">{row.venue}</span> <span className="d">{row.contract}</span>
                    </td>
                    <td>{row.funding == null ? "—" : signed(row.funding, 6) + "%"}</td>
                    <td className={(row.cashFlow ?? 0) > 0 ? "g" : (row.cashFlow ?? 0) < 0 ? "r" : "d"}>
                      {row.cashFlow == null ? "—" : row.cashFlow > 0 ? "receives" : row.cashFlow < 0 ? "pays" : "flat"}
                    </td>
                    <td className={row.basis == null ? "d" : undefined}>{row.basis == null ? "—" : signed(row.basis * 100, 2)}</td>
                    <td>{usd(row.interest ?? null)}</td>
                    <td>{usd(row.volume ?? null)}</td>
                    <td className="d">
                      {age(row.traded, now)}
                      {!row.recent && " · older"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="t-note">
            {rows.length > 7 ? (
              <>
                <button type="button" className="t-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? "Show fewer" : `Show all ${rows.length} contracts`}
                </button>{" "}
                ·{" "}
              </>
            ) : null}
            Basis is the gap to index in bps (1 bp = 0.01%). Funding is not in the planner P&amp;L.{" "}
            <a href="https://www.coingecko.com/en/exchanges/derivatives/decentralized" target="_blank" rel="noopener noreferrer">
              data by coingecko
            </a>
          </p>
        </>
      )}
    </section>
  );
}
