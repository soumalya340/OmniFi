import { useCallback, useSyncExternalStore } from "react";

export const MAX_POOLS = 4;
export const STORAGE_KEY = "omnifi-watchlist";
const EVENT = "omnifi-watchlist";

// GeckoTerminal network ids, which are also what its pool links use.
export const NETWORKS: [string, string][] = [
  ["solana", "Solana"], ["eth", "Ethereum"], ["base", "Base"], ["bsc", "BNB Chain"],
  ["arbitrum", "Arbitrum"], ["polygon_pos", "Polygon"], ["optimism", "Optimism"], ["avax", "Avalanche"],
];
const NETWORK = /^[a-z0-9_-]{2,40}$/;
// Pool ids vary by chain: base58 on Solana, 0x hex on EVM chains, and on Near things like
// "nep141:eth-0xa0b8….omft.near___nep141:sol.omft.near" (colons, dots, up to ~130 chars).
const ADDRESS = /^[A-Za-z0-9_.:-]{20,200}$/;

export type PoolRef = { network: string; address: string };
export type WatchEntry = PoolRef & { slot: number; label?: string };

export const isValidPool = (pool: Partial<PoolRef> | null | undefined) =>
  NETWORK.test(pool?.network ?? "") && ADDRESS.test(pool?.address ?? "");

// EVM addresses are case-insensitive; Solana addresses are not.
const canonical = (address: string) => (/^0x[0-9a-fA-F]+$/.test(address) ? address.toLowerCase() : address);
export const poolKey = (pool: PoolRef) => `${pool.network}:${canonical(pool.address)}`;

// Accepts a GeckoTerminal pool link, "network:address", or a bare address on the chosen network.
export function parsePoolInput(text: unknown, network: string): { pool: PoolRef } | { error: string } {
  const value = String(text ?? "").trim();
  if (!value) return { error: "Paste a pool address or a GeckoTerminal pool link." };
  let candidate: PoolRef | null = null;
  if (/geckoterminal\.com/i.test(value)) {
    try {
      const [chain, kind, address] = new URL(/^https?:/i.test(value) ? value : `https://${value}`).pathname.split("/").filter(Boolean);
      if (kind === "pools" && address) candidate = { network: chain, address: decodeURIComponent(address) };
    } catch {}
  } else if (value.includes(":") && !/^nep\d+:/i.test(value)) {
    // "network:address"; the address itself may contain colons, so split on the first one only.
    const split = value.indexOf(":");
    candidate = { network: value.slice(0, split).trim().toLowerCase(), address: value.slice(split + 1).trim() };
  } else {
    candidate = { network, address: value };
  }
  if (!candidate || !isValidPool(candidate)) {
    return { error: "That is not a pool address or a GeckoTerminal pool link." };
  }
  return { pool: { network: candidate.network, address: canonical(candidate.address) } };
}

// Each pool keeps the colour slot it was added with, so removing one never repaints the others.
export function addPool(list: WatchEntry[], pool: PoolRef & { label?: string }): { list: WatchEntry[] } | { error: string } {
  // Same check as readWatchlist, so nothing can be added that a later read would drop.
  if (!isValidPool(pool)) return { error: "That pool address is not one the watchlist can track." };
  if (list.some((item) => poolKey(item) === poolKey(pool))) return { error: "That pool is already in your watchlist." };
  if (list.length >= MAX_POOLS) return { error: `Your watchlist is full. Remove a pool first (max ${MAX_POOLS}).` };
  const used = new Set(list.map((item) => item.slot));
  const slot = [0, 1, 2, 3].find((index) => !used.has(index)) as number;
  return { list: [...list, { network: pool.network, address: canonical(pool.address), slot, ...(pool.label ? { label: pool.label } : {}) }] };
}

export const removePool = (list: WatchEntry[], key: string) => list.filter((item) => poolKey(item) !== key);

type StorageLike = Pick<Storage, "getItem">;

export function readWatchlist(storage: StorageLike | undefined = globalThis.localStorage): WatchEntry[] {
  try {
    const list = JSON.parse(storage?.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(list)) return [];
    return list.filter((item) => isValidPool(item) && [0, 1, 2, 3].includes(item.slot)).slice(0, MAX_POOLS);
  } catch {
    return [];
  }
}

function writeWatchlist(list: WatchEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

// The snapshot only changes when the stored text does, so React sees a stable value between edits.
const EMPTY: WatchEntry[] = [];
let snapshot: { raw: string | null; list: WatchEntry[] } = { raw: null, list: EMPTY };
function getSnapshot() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {}
  if (raw !== snapshot.raw) snapshot = { raw, list: raw ? readWatchlist() : EMPTY };
  return snapshot.list;
}
function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

// Shared by the Watchlist page and the LP Toolkit's watch buttons; other tabs stay in sync too.
export function useWatchlist() {
  const list = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  const add = useCallback((pool: PoolRef & { label?: string }) => {
    const result = addPool(readWatchlist(), pool);
    if ("list" in result) writeWatchlist(result.list);
    return result;
  }, []);
  const remove = useCallback((key: string) => writeWatchlist(removePool(readWatchlist(), key)), []);
  return { list, add, remove, has: (key: string) => list.some((item) => poolKey(item) === key), full: list.length >= MAX_POOLS };
}
