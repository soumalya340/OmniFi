"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  FALLBACK,
  LS_PAPER,
  LS_PERP,
  LS_SIDE,
  LS_THEME,
  LS_WATCH,
  RISK,
  SAMPLE_POOLS,
  TOKENS,
  type ChartFrame,
} from "./constants";
import { paperGross, paperNet, type PaperCall, type Side } from "./calc";

export type PriceSource = "binance" | "coinbase";
export type Quote = { price: number; chg: number; at: number };
export type LiveStatus = "connecting" | "live" | "stale";
export type WatchPool = {
  key: string;
  pair?: string;
  dex?: string;
  chain: string;
  network: string;
  address: string;
  name?: string;
  tvl?: number;
  volume24h?: number;
  fee?: number;
  slot: number;
};

export type OmniState = {
  symbol: string;
  side: Side;
  margin: number;
  lev: number;
  entry: number;
  mark: number;
  scen: number;
  entryMode: "manual" | "live";
  markMode: "manual" | "live";
  source: PriceSource;
  live: { price: number; status: LiveStatus; at: number | null };
  quotes: Record<string, Quote>;
  paper: { balance: number; calls: PaperCall[] };
  paperAsset: string;
  duration: 5 | 15;
  pLev: number;
  pMargin: number;
  stop: number;
  take: number;
  watch: WatchPool[];
  frame: ChartFrame;
  latency: string;
  netDown: boolean;
  theme: "terminal-violet" | "terminal-mono";
  collapsed: boolean;
  helpOpen: boolean;
  toast: string;
  tick: number;
  now: number;
};

const QUOTE_IDS = [...new Set([...RISK, ...TOKENS.map((t) => t.id)])];

function frozenQuotes(): Record<string, Quote> {
  return Object.fromEntries(
    Object.entries(FALLBACK).map(([id, price]) => [id, { price, chg: 0, at: 0 }]),
  );
}

const SERVER_STATE: OmniState = {
  symbol: "SOL",
  side: "short",
  margin: 490,
  lev: 10,
  entry: 72.44,
  mark: 72.44,
  scen: 72.44,
  entryMode: "manual",
  markMode: "live",
  source: "binance",
  live: { price: FALLBACK.SOL, status: "connecting", at: null },
  quotes: frozenQuotes(),
  paper: { balance: 10000, calls: [] },
  paperAsset: "SOL",
  duration: 5,
  pLev: 1,
  pMargin: 50,
  stop: 15,
  take: 30,
  watch: [],
  frame: "1h",
  latency: "—",
  netDown: false,
  theme: "terminal-violet",
  collapsed: false,
  helpOpen: false,
  toast: "",
  tick: 0,
  now: 0,
};

function loadPersisted(): OmniState {
  const base: OmniState = {
    ...SERVER_STATE,
    quotes: frozenQuotes(),
    paper: { balance: 10000, calls: [] },
    watch: [],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(LS_PERP) || "{}") as Partial<OmniState>;
    Object.assign(base, {
      symbol: saved.symbol ?? base.symbol,
      side: saved.side ?? base.side,
      margin: saved.margin ?? base.margin,
      lev: saved.lev ?? base.lev,
      entry: saved.entry ?? base.entry,
      mark: saved.mark ?? base.mark,
      entryMode: saved.entryMode ?? base.entryMode,
      markMode: saved.markMode ?? base.markMode,
      source: saved.source ?? base.source,
    });
  } catch {}
  try {
    const paper = JSON.parse(localStorage.getItem(LS_PAPER) || "null");
    if (paper && Number.isFinite(paper.balance) && Array.isArray(paper.calls)) base.paper = paper;
  } catch {}
  try {
    const wl = JSON.parse(localStorage.getItem(LS_WATCH) || "null");
    if (Array.isArray(wl)) base.watch = wl;
  } catch {}
  try {
    if (localStorage.getItem(LS_THEME) === "mono") base.theme = "terminal-mono";
    if (localStorage.getItem(LS_SIDE) === "1") base.collapsed = true;
  } catch {}
  return base;
}

function persistDisk(cur: OmniState) {
  try {
    localStorage.setItem(
      LS_PERP,
      JSON.stringify({
        symbol: cur.symbol,
        side: cur.side,
        margin: cur.margin,
        lev: cur.lev,
        entry: cur.entry,
        mark: cur.mark,
        entryMode: cur.entryMode,
        markMode: cur.markMode,
        source: cur.source,
      }),
    );
  } catch {}
  try {
    localStorage.setItem(LS_PAPER, JSON.stringify(cur.paper));
  } catch {}
  try {
    localStorage.setItem(LS_WATCH, JSON.stringify(cur.watch));
  } catch {}
}

const listeners = new Set<() => void>();
let state: OmniState = SERVER_STATE;
let toastTimer: number | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

function getServerSnapshot() {
  return SERVER_STATE;
}

function setState(updater: (prev: OmniState) => OmniState) {
  const next = updater(state);
  if (next === state) return;
  state = next;
  persistDisk(state);
  emit();
}

type Ctx = {
  s: OmniState;
  patch: (p: Partial<OmniState>) => void;
  persist: () => void;
  toast: (m: string) => void;
  setHelp: (on: boolean) => void;
  toggleTheme: () => void;
  toggleCollapsed: () => void;
  settlePaper: () => void;
  openCall: (dir: "up" | "down") => string | null;
  closeCall: (id: string) => void;
  addWatch: (pool: Omit<WatchPool, "slot">) => string | null;
  removeWatch: (key: string) => void;
};

const OmniCtx = createContext<Ctx | null>(null);

export function OmniFiProvider({ children }: { children: ReactNode }) {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    state = loadPersisted();
    emit();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = s.theme;
    document.documentElement.classList.toggle("o-collapsed", s.collapsed);
  }, [s.theme, s.collapsed]);

  useEffect(() => {
    let cancelled = false;
    async function pullOne(id: string, source: PriceSource) {
      if (source === "coinbase") {
        const res = await fetch("https://api.exchange.coinbase.com/products/" + id + "-USD/ticker");
        const t = await res.json();
        const price = Number(t.price);
        if (!(price > 0)) return false;
        let chg = 0;
        try {
          const stats = await fetch(
            "https://api.exchange.coinbase.com/products/" + id + "-USD/stats",
          ).then((r) => r.json());
          const open = Number(stats.open);
          if (open > 0) chg = (price / open - 1) * 100;
        } catch {}
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            quotes: { ...prev.quotes, [id]: { price, chg, at: Date.now() } },
          }));
        }
        return true;
      }
      const res = await fetch(
        "https://data-api.binance.vision/api/v3/ticker/24hr?symbol=" + id + "USDC",
      );
      const r = await res.json();
      const price = Number(r.lastPrice);
      const chg = Number(r.priceChangePercent);
      if (!(price > 0)) return false;
      if (!cancelled) {
        setState((prev) => ({
          ...prev,
          quotes: {
            ...prev.quotes,
            [id]: { price, chg: Number.isFinite(chg) ? chg : 0, at: Date.now() },
          },
        }));
      }
      return true;
    }

    async function pullPrices() {
      const started = performance.now();
      const source = state.source;
      const results = await Promise.all(QUOTE_IDS.map((id) => pullOne(id, source).catch(() => false)));
      if (cancelled) return;
      const got = results.filter(Boolean).length;
      setState((prev) => {
        const nextPrice = prev.quotes[prev.symbol]?.price ?? prev.live.price;
        let live = prev.live;
        let latency = prev.latency;
        let netDown = prev.netDown;
        let mark = prev.mark;
        let entry = prev.entry;
        let scen = prev.scen;
        if (got) {
          if (prev.markMode === "live" && nextPrice && (prev.scen === prev.mark || prev.scen == null))
            scen = nextPrice;
          live = { price: nextPrice, status: "live", at: Date.now() };
          latency = Math.round(performance.now() - started) + "ms";
          netDown = false;
        } else {
          live = {
            ...prev.live,
            status: "stale",
            at: prev.live.at ?? Date.now(),
          };
          if (!prev.live.price) live = { price: FALLBACK[prev.symbol], status: "stale", at: Date.now() };
          netDown = true;
          latency = "rpc unreachable";
        }
        if (prev.markMode === "live" && live.price) mark = live.price;
        if (prev.entryMode === "live" && live.price) entry = live.price;
        return { ...prev, live, latency, netDown, mark, entry, scen };
      });
    }

    pullPrices();
    const prices = window.setInterval(pullPrices, 15000);
    const ticker = window.setInterval(() => {
      setState((prev) => ({ ...prev, tick: prev.tick + 1, now: Date.now() }));
    }, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(prices);
      window.clearInterval(ticker);
    };
  }, [s.source]);

  const patch = useCallback((p: Partial<OmniState>) => {
    setState((prev) => ({ ...prev, ...p }));
  }, []);

  const persist = useCallback(() => {
    persistDisk(state);
  }, []);

  const toast = useCallback((m: string) => {
    setState((prev) => ({ ...prev, toast: m }));
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => setState((prev) => ({ ...prev, toast: "" })), 1800);
  }, []);

  const setHelp = useCallback((on: boolean) => setState((prev) => ({ ...prev, helpOpen: on })), []);

  const toggleTheme = useCallback(() => {
    setState((prev) => {
      const next = prev.theme === "terminal-mono" ? "terminal-violet" : "terminal-mono";
      try {
        localStorage.setItem(LS_THEME, next.endsWith("mono") ? "mono" : "violet");
      } catch {}
      return { ...prev, theme: next };
    });
  }, []);

  const toggleCollapsed = useCallback(() => {
    setState((prev) => {
      const collapsed = !prev.collapsed;
      try {
        localStorage.setItem(LS_SIDE, collapsed ? "1" : "0");
      } catch {}
      return { ...prev, collapsed };
    });
  }, []);

  const settlePaper = useCallback(() => {
    setState((prev) => {
      const now = Date.now();
      let changed = false;
      let balance = prev.paper.balance;
      const calls = prev.paper.calls.map((call) => {
        if (call.status !== "open") return call;
        const q = prev.quotes[call.asset];
        if (!(q?.price > 0)) return call;
        const g = paperGross(call, q.price);
        if (g == null) return call;
        const reason =
          g <= (-call.margin * call.stop) / 100 + 1e-9
            ? "stop loss"
            : g >= (call.margin * call.take) / 100 - 1e-9
              ? "take profit"
              : now >= call.expiresAt
                ? "timer"
                : null;
        if (!reason) return call;
        const pnl = paperNet(call, q.price) ?? 0;
        balance += call.margin + pnl;
        changed = true;
        return { ...call, status: "settled" as const, exit: q.price, settledAt: now, pnl, reason };
      });
      if (!changed) return prev;
      return { ...prev, paper: { balance, calls } };
    });
  }, []);

  const openCall = useCallback(
    (dir: "up" | "down") => {
      const cur = state;
      const q = cur.quotes[cur.paperAsset];
      const pLev = Math.max(1, Math.min(30, Math.round(cur.pLev) || 1));
      const stop = Math.max(5, Math.min(50, cur.stop));
      const take = Math.max(5, Math.min(100, cur.take));
      const duration: 5 | 15 = [5, 15].includes(cur.duration) ? cur.duration : 5;
      if (!(q?.price > 0) || cur.pMargin < 0.5 || cur.pMargin > cur.paper.balance) {
        return q?.price
          ? "Margin must be between $0.50 and your available paper balance."
          : "Wait for a market quote before opening a call.";
      }
      const now = Date.now();
      setState((prev) => ({
        ...prev,
        pLev,
        stop,
        take,
        duration,
        paper: {
          balance: prev.paper.balance - prev.pMargin,
          calls: [
            {
              id: now + "-" + Math.random().toString(36).slice(2, 8),
              asset: prev.paperAsset,
              direction: dir,
              margin: prev.pMargin,
              leverage: pLev,
              stop,
              take,
              entry: q.price,
              openedAt: now,
              expiresAt: now + duration * 60000,
              status: "open",
            },
            ...prev.paper.calls,
          ],
        },
      }));
      toast("Paper call opened · no order placed");
      return null;
    },
    [toast],
  );

  const closeCall = useCallback((id: string) => {
    setState((prev) => {
      const call = prev.paper.calls.find((c) => c.id === id);
      const q = call ? prev.quotes[call.asset] : undefined;
      if (!call || !q?.price) return prev;
      const pnl = paperNet(call, q.price) ?? 0;
      return {
        ...prev,
        paper: {
          balance: prev.paper.balance + call.margin + pnl,
          calls: prev.paper.calls.map((c) =>
            c.id === id
              ? {
                  ...c,
                  status: "settled" as const,
                  exit: q.price,
                  settledAt: Date.now(),
                  pnl,
                  reason: "closed early",
                }
              : c,
          ),
        },
      };
    });
  }, []);

  const addWatch = useCallback((pool: Omit<WatchPool, "slot">) => {
    if (state.watch.some((w) => w.key === pool.key)) return "That pool is already in your watchlist.";
    if (state.watch.length >= 4) return "Your watchlist is full. Remove a pool first (max 4).";
    const used = new Set(state.watch.map((w) => w.slot));
    const slot = [0, 1, 2, 3].find((i) => !used.has(i)) ?? 0;
    setState((prev) => ({ ...prev, watch: [...prev.watch, { ...pool, slot }] }));
    return null;
  }, []);

  const removeWatch = useCallback((key: string) => {
    setState((prev) => ({ ...prev, watch: prev.watch.filter((w) => w.key !== key) }));
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      s,
      patch,
      persist,
      toast,
      setHelp,
      toggleTheme,
      toggleCollapsed,
      settlePaper,
      openCall,
      closeCall,
      addWatch,
      removeWatch,
    }),
    [
      s,
      patch,
      persist,
      toast,
      setHelp,
      toggleTheme,
      toggleCollapsed,
      settlePaper,
      openCall,
      closeCall,
      addWatch,
      removeWatch,
    ],
  );

  return <OmniCtx.Provider value={value}>{children}</OmniCtx.Provider>;
}

export function useOmni() {
  const ctx = useContext(OmniCtx);
  if (!ctx) throw new Error("useOmni must be used within OmniFiProvider");
  return ctx;
}

export function watchFromSample(key: string) {
  const p = SAMPLE_POOLS.find((x) => x.chain + ":" + x.address === key);
  if (!p) return null;
  return {
    key,
    pair: p.pair,
    dex: p.dex,
    chain: p.chain,
    network: p.chain,
    address: p.address,
    name: p.pair,
    tvl: p.tvl,
    volume24h: p.volume24h,
    fee: p.fee,
  };
}
