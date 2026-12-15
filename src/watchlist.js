import { useEffect, useState } from 'react';

export const MAX_POOLS = 4;
export const STORAGE_KEY = 'omnifi-watchlist';
const EVENT = 'omnifi-watchlist';

// GeckoTerminal network ids, which are also what its pool links use.
export const NETWORKS = [
  ['solana', 'Solana'], ['eth', 'Ethereum'], ['base', 'Base'], ['bsc', 'BNB Chain'],
  ['arbitrum', 'Arbitrum'], ['polygon_pos', 'Polygon'], ['optimism', 'Optimism'], ['avax', 'Avalanche'],
];
const NETWORK = /^[a-z0-9_-]{2,40}$/;
// Pool ids vary by chain: base58 on Solana, 0x hex on EVM chains, and on Near things like
// "nep141:eth-0xa0b8….omft.near___nep141:sol.omft.near" (colons, dots, up to ~130 chars).
const ADDRESS = /^[A-Za-z0-9_.:-]{20,200}$/;
export const isValidPool = pool => NETWORK.test(pool?.network ?? '') && ADDRESS.test(pool?.address ?? '');

// EVM addresses are case-insensitive; Solana addresses are not.
const canonical = address => /^0x[0-9a-fA-F]+$/.test(address) ? address.toLowerCase() : address;
export const poolKey = pool => `${pool.network}:${canonical(pool.address)}`;

// Accepts a GeckoTerminal pool link, "network:address", or a bare address on the chosen network.
export function parsePoolInput(text, network) {
  const value = String(text ?? '').trim();
  if (!value) return { error: 'Paste a pool address or a GeckoTerminal pool link.' };
  let candidate = null;
  if (/geckoterminal\.com/i.test(value)) {
    try {
      const [chain, kind, address] = new URL(/^https?:/i.test(value) ? value : `https://${value}`).pathname.split('/').filter(Boolean);
      if (kind === 'pools' && address) candidate = { network: chain, address: decodeURIComponent(address) };
    } catch {}
  } else if (value.includes(':') && !/^nep\d+:/i.test(value)) {
    // "network:address"; the address itself may contain colons, so split on the first one only.
    const split = value.indexOf(':');
    candidate = { network: value.slice(0, split).trim().toLowerCase(), address: value.slice(split + 1).trim() };
  } else {
    candidate = { network, address: value };
  }
  if (!isValidPool(candidate)) {
    return { error: 'That is not a pool address or a GeckoTerminal pool link.' };
  }
  return { pool: { network: candidate.network, address: canonical(candidate.address) } };
}

// Each pool keeps the colour slot it was added with, so removing one never repaints the others.
export function addPool(list, pool) {
  // Same check as readWatchlist, so nothing can be added that a later read would drop.
  if (!isValidPool(pool)) return { error: 'That pool address is not one the watchlist can track.' };
  if (list.some(item => poolKey(item) === poolKey(pool))) return { error: 'That pool is already in your watchlist.' };
  if (list.length >= MAX_POOLS) return { error: `Your watchlist is full. Remove a pool first (max ${MAX_POOLS}).` };
  const used = new Set(list.map(item => item.slot));
  const slot = [0, 1, 2, 3].find(index => !used.has(index));
  return { list: [...list, { network: pool.network, address: canonical(pool.address), slot, ...(pool.label ? { label: pool.label } : {}) }] };
}

export const removePool = (list, key) => list.filter(item => poolKey(item) !== key);

export function readWatchlist(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(item => isValidPool(item) && [0, 1, 2, 3].includes(item.slot)).slice(0, MAX_POOLS);
  } catch { return []; }
}

function writeWatchlist(list) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch {}
  window.dispatchEvent(new Event(EVENT));
}

// Shared by the Watchlist page and the LP Toolkit's watch buttons; other tabs stay in sync too.
export function useWatchlist() {
  const [list, setList] = useState(() => readWatchlist());
  useEffect(() => {
    const sync = () => setList(readWatchlist());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const add = pool => {
    const result = addPool(readWatchlist(), pool);
    if (result.list) { writeWatchlist(result.list); setList(result.list); }
    return result;
  };
  const remove = key => { const next = removePool(readWatchlist(), key); writeWatchlist(next); setList(next); };
  return { list, add, remove, has: key => list.some(item => poolKey(item) === key), full: list.length >= MAX_POOLS };
}
