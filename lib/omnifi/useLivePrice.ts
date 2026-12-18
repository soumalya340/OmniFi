"use client";

import { useEffect, useRef, useState } from "react";
import { feedConfig, parsePriceMessage } from "./priceFeed.ts";

export type FeedStatus = "idle" | "invalid" | "connecting" | "reconnecting" | "waiting" | "live" | "stale" | "unavailable";
export type LivePrice = {
  status: FeedStatus;
  price: number | null;
  priceText: string;
  exchangeTime: number | null;
  receivedAt: number | null;
  error: string;
};

const EMPTY: LivePrice = { status: "idle", price: null, priceText: "", exchangeTime: null, receivedAt: null, error: "" };

/** A public exchange WebSocket for one market, with reconnects, ordering and staleness checks. */
export function useLivePrice(enabled: boolean, source: string, asset: string, onQuote?: (priceText: string) => void): LivePrice {
  const config = feedConfig(source, asset);
  // The latest callback is read when a quote arrives, so changing it never reconnects the socket.
  const quoteRef = useRef(onQuote);
  useEffect(() => {
    quoteRef.current = onQuote;
  });
  const key = config ? `${source}:${config.pair}` : null;
  const [state, setState] = useState<LivePrice & { key: string | null }>({ ...EMPTY, key: null });

  useEffect(() => {
    if (!enabled || !config) return;
    let closed = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let firstQuoteTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    let lastQuoteAt: number | null = null;
    let lastSequence: number | null = null;
    let lastExchangeTime: number | null = null;
    let unsupported = false;

    // The first update for a connection replaces the state, so a price from the previous market never carries over.
    let fresh = true;
    const update = (patch: Partial<LivePrice>) => {
      if (closed) return;
      const reset = fresh;
      fresh = false;
      setState((previous) => ({ ...(reset ? EMPTY : previous), ...patch, key }));
    };
    const clearFirstQuoteTimer = () => {
      if (firstQuoteTimer) clearTimeout(firstQuoteTimer);
      firstQuoteTimer = null;
    };
    const scheduleReconnect = () => {
      if (closed || unsupported) return;
      attempts += 1;
      update({ status: "reconnecting", error: "Reconnecting to the price stream…" });
      retryTimer = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempts - 1, 5)));
    };
    function connect() {
      if (closed || !config) return;
      update({ status: attempts ? "reconnecting" : "connecting", error: "" });
      try {
        socket = new WebSocket(config.url);
      } catch {
        scheduleReconnect();
        return;
      }
      const ws = socket;
      ws.onopen = () => {
        if (config.subscribe) ws.send(JSON.stringify(config.subscribe));
        update({ status: "waiting", error: "" });
        clearFirstQuoteTimer();
        firstQuoteTimer = setTimeout(() => {
          if (!lastQuoteAt) {
            update({ status: "unavailable", error: `No quote yet for ${config.pair}. Check the asset or try the other source.` });
          }
        }, 15000);
      };
      ws.onmessage = (event) => {
        const message = parsePriceMessage(config, event.data);
        if (!message) return;
        if ("error" in message) {
          unsupported = true;
          clearFirstQuoteTimer();
          update({ status: "unavailable", error: message.error });
          ws.close();
          return;
        }
        // A ticker gap is acceptable because each update carries a full last
        // price. Ignore older messages so a delayed packet cannot move back.
        if (message.sequence !== null && lastSequence !== null && message.sequence <= lastSequence) return;
        if (message.exchangeTime !== null && lastExchangeTime !== null && message.exchangeTime < lastExchangeTime) return;
        if (message.sequence !== null) lastSequence = message.sequence;
        if (message.exchangeTime !== null) lastExchangeTime = message.exchangeTime;
        attempts = 0;
        lastQuoteAt = Date.now();
        clearFirstQuoteTimer();
        update({ ...message, receivedAt: lastQuoteAt, status: "live", error: "" });
        quoteRef.current?.(message.priceText);
      };
      ws.onerror = () => update({ status: "reconnecting", error: "The price stream disconnected." });
      ws.onclose = () => {
        clearFirstQuoteTimer();
        if (!closed && !unsupported) scheduleReconnect();
      };
    }

    connect();
    const healthTimer = setInterval(() => {
      if (lastQuoteAt && Date.now() - lastQuoteAt > 30000) {
        update({ status: "stale", error: "The last quote is over 30 seconds old." });
      }
    }, 5000);
    return () => {
      closed = true;
      clearFirstQuoteTimer();
      clearTimeout(retryTimer);
      clearInterval(healthTimer);
      socket?.close();
      setState({ ...EMPTY, key: null });
    };
    // `config` is derived from `key`, so the key alone decides when to reconnect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);

  if (!enabled) return { ...EMPTY, status: "idle" };
  if (!config) return { ...EMPTY, status: "invalid", error: "Enter a 2–10 character asset symbol." };
  return state.key === key ? state : { ...EMPTY, status: "connecting" };
}
