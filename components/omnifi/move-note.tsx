"use client";

import { useEffect, useState } from "react";
import { InfoButton } from "./info";

type NewsItem = { title: string; source: string; url: string; postedAt: string };
type MoveNoteData = {
  note: string;
  news?: NewsItem[];
  newsAvailable?: boolean;
  newPools?: { name: string; network: string }[];
  sources?: { label: string; url: string }[];
  marketView?: { state: string; oneHour: number | null; day: number | null; week: number | null; updatedAt: string | null; stale: boolean } | null;
};
type Loaded = { asset: string; data?: MoveNoteData; error?: string };

const tone = (value: number | null | undefined) => ((value ?? 0) > 0 ? "g" : (value ?? 0) < 0 ? "r" : "");
const clock = (value: string) => new Date(value).toTimeString().slice(0, 5);
const formatMove = (value: number | null | undefined) =>
  value == null ? "—" : `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}%`;

/** What moved the asset: CoinGecko price changes, a market view and recent news, refreshed every five minutes. */
export function MoveNote({ asset }: { asset: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const valid = /^[A-Z0-9]{2,10}$/.test(asset);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const response = await fetch(`/api/move-note?asset=${asset}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) setLoaded({ asset, data });
      } catch {
        if (!controller.signal.aborted) setLoaded({ asset, error: "Move note is unavailable right now." });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 300_000);
      }
    }
    timer = setTimeout(load, 400);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [asset, valid]);

  // A result belongs to the asset it was fetched for; switching pairs shows "checking" until the new one lands.
  const current = loaded?.asset === asset ? loaded : null;
  const data = current?.data;
  const view = data?.marketView;

  return (
    <section className="t-panel move-note" id="panel-5" aria-labelledby="move-note-title">
      <div className="t-ttl">
        <h2 id="move-note-title">
          <b className="k">[5]</b> Why did {asset || "it"} move?
        </h2>
        <InfoButton label="Why did it move">
          Recent price moves from CoinGecko over 1 hour, 24 hours and 7 days, with matching news from the last 48 hours. The market view is
          up or down only when the 1-hour and 24-hour moves agree. News that coincides with a move did not necessarily cause it.
        </InfoButton>
      </div>
      {view ? (
        <div className="t-stats t-cols-4 t-stats-open" aria-label={`${asset} market view`}>
          <div className="t-stat">
            <div className="t">market view</div>
            <div className={`v ${view.state === "bullish" ? "g" : view.state === "bearish" ? "r" : "w"}`}>{view.state}</div>
          </div>
          <div className="t-stat">
            <div className="t">1 hour</div>
            <div className={`v num ${tone(view.oneHour)}`}>{formatMove(view.oneHour)}</div>
          </div>
          <div className="t-stat">
            <div className="t">24 hours</div>
            <div className={`v num ${tone(view.day)}`}>{formatMove(view.day)}</div>
          </div>
          <div className="t-stat">
            <div className="t">7 days</div>
            <div className={`v num ${tone(view.week)}`}>{formatMove(view.week)}</div>
          </div>
        </div>
      ) : null}
      <p className="t-prose" role="status">
        {current?.error || data?.note || (asset ? "Checking the latest move…" : "Enter an asset symbol.")}
      </p>
      {data ? (
        <>
          <div className="t-sect">Recent news</div>
          {data.news?.length ? (
            <table className="t-table t-news">
              <tbody>
                {data.news.map((item) => (
                  <tr key={item.url}>
                    <td className="d num">{clock(item.postedAt)}</td>
                    <td className="l">
                      <a href={item.url} target="_blank" rel="noopener noreferrer">
                        {item.title}
                      </a>
                    </td>
                    <td className="d">{item.source?.toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="d">
              {data.newsAvailable ? "No matching news from the last 48 hours." : "CoinGecko news is unavailable for this API plan or request."}
            </p>
          )}
          {data.newPools?.length ? <p className="d">New pool sample: {data.newPools.map((p) => `${p.name} (${p.network})`).join(", ")}</p> : null}
        </>
      ) : null}
      <p className="t-note">
        {view?.updatedAt ? (
          <>
            Updated {new Date(view.updatedAt).toLocaleString()}
            {view.stale ? <span className="y"> · stale</span> : null} ·{" "}
          </>
        ) : null}
        Up or down needs the 1h and 24h moves to agree · stale after 10 min · signals can coincide without causing the move
        {data?.sources?.map((source, i) => (
          <span key={i}>
            {" "}
            ·{" "}
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {source.label.toLowerCase()}
            </a>
          </span>
        ))}
      </p>
    </section>
  );
}
