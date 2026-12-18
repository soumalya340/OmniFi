"use client";

import { useEffect, useState } from "react";

type Network = { slot: number | null; latency: number | null; error: boolean };

/**
 * The Solana mainnet slot, read through this app's server (the public mainnet RPC blocks browsers).
 * The round trip doubles as a latency reading. Polls every 10 seconds, only while `enabled`.
 */
export function useNetwork(enabled: boolean): Network {
  const [state, setState] = useState<Network>({ slot: null, latency: null, error: false });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const started = performance.now();
      try {
        const response = await fetch("/api/solana-slot", { cache: "no-store", signal: AbortSignal.timeout(10000) });
        const body = await response.json();
        if (!response.ok || !Number.isSafeInteger(body.slot)) throw new Error(body.error);
        if (active) setState({ slot: body.slot, latency: Math.round(performance.now() - started), error: false });
      } catch {
        if (active) setState((previous) => ({ ...previous, error: true }));
      }
      if (active) timer = setTimeout(poll, 10000);
    };
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [enabled]);
  return state;
}
