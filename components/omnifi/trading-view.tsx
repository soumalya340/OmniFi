"use client";

import { useEffect, useRef, useState } from "react";
import { tradingViewChartUrl } from "@/lib/omnifi/tradingView";

const EMBED_URL = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";

type Status = "loading" | "ready" | "unavailable" | "invalid";

/** TradingView's advanced chart widget. It loads its own script and iframe, so failure is expected and shown. */
export function TradingViewEmbed({
  symbol,
  interval = "60",
  className = "",
}: {
  symbol: string | null;
  interval?: string;
  className?: string;
}) {
  // The outcome belongs to one symbol and interval; a new one starts again from "loading".
  const key = `${symbol}|${interval}`;
  const [result, setResult] = useState<{ key: string; status: "ready" | "unavailable" } | null>(null);
  const status: Status = !symbol ? "invalid" : result?.key === key ? result.status : "loading";
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.replaceChildren();
    if (!symbol) return;

    let active = true;
    let observedFrame: Element | null = null;
    const finish = (outcome: "ready" | "unavailable") => active && setResult({ key, status: outcome });

    const widget = document.createElement("div");
    widget.className = "tradingview-widget-container__widget";
    container.appendChild(widget);

    const observer = new MutationObserver(() => {
      const frame = container.querySelector("iframe");
      if (!frame || frame === observedFrame) return;
      observedFrame = frame;
      frame.title = `${symbol} chart by TradingView`;
      frame.addEventListener("load", () => finish("ready"), { once: true });
    });
    observer.observe(container, { childList: true, subtree: true });

    const script = document.createElement("script");
    script.src = EMBED_URL;
    script.type = "text/javascript";
    script.async = true;
    script.textContent = JSON.stringify({
      autosize: true,
      symbol,
      interval,
      timezone: "Etc/UTC",
      theme: "dark",
      style: "1",
      locale: "en",
      hide_side_toolbar: false,
      hide_top_toolbar: false,
      allow_symbol_change: false,
      save_image: false,
      withdateranges: true,
      calendar: false,
      support_host: "https://www.tradingview.com",
    });
    script.onerror = () => finish("unavailable");
    container.appendChild(script);

    const timeout = window.setTimeout(() => active && setResult((current) => (current?.key === key ? current : { key, status: "unavailable" })), 15000);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      observer.disconnect();
      container.replaceChildren();
    };
  }, [symbol, interval, key]);

  const chartUrl = symbol ? tradingViewChartUrl(symbol) : null;

  return (
    <div className={`chart-stage ${className}`.trim()}>
      <div ref={containerRef} className="tradingview-widget-container" aria-hidden={status !== "ready"} />
      {status !== "ready" ? (
        <div className={`chart-state chart-state-${status}`} role="status">
          {status === "invalid" ? (
            <>
              <strong>Choose a market to view its chart</strong>
              <span>Select a listed spot market.</span>
            </>
          ) : status === "unavailable" ? (
            <>
              <strong>TradingView could not load this chart</strong>
              <span>The symbol may be unavailable, or the widget may be blocked by your browser.</span>
            </>
          ) : (
            <>
              <strong>Loading {symbol || "market"} chart…</strong>
              <span>TradingView will open here when the chart is ready.</span>
            </>
          )}
          {status === "unavailable" && chartUrl ? (
            <a href={chartUrl} target="_blank" rel="noopener noreferrer">
              Open in TradingView ↗
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
