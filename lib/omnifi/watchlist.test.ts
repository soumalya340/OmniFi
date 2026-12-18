import test from 'node:test';
import assert from 'node:assert/strict';
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PoolRef } from './watchlist.ts';
import { addPool as add, MAX_POOLS, parsePoolInput as parse, poolKey, readWatchlist, removePool } from './watchlist.ts';

// Each call returns either a result or an `error`; the tests read both shapes.
const parsePoolInput = (text: unknown, network: string): any => parse(text, network);
const addPool = (list: any[], pool: PoolRef & { label?: string }): any => add(list, pool);

const SOL = 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE';
const ETH = '0x88E6A0c2dDD26FEEb64F039a2c41296FcB3f5640';
const NEAR = 'nep141:eth-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.omft.near___nep141:sol.omft.near';

test('pool input accepts GeckoTerminal links, network:address and bare addresses', () => {
  assert.deepEqual(parsePoolInput(`https://www.geckoterminal.com/solana/pools/${SOL}`, 'eth').pool, { network: 'solana', address: SOL });
  assert.deepEqual(parsePoolInput(`geckoterminal.com/eth/pools/${ETH}?utm=x`, 'solana').pool, { network: 'eth', address: ETH.toLowerCase() });
  assert.deepEqual(parsePoolInput(`base:${ETH}`, 'solana').pool, { network: 'base', address: ETH.toLowerCase() });
  assert.deepEqual(parsePoolInput(`  ${SOL} `, 'solana').pool, { network: 'solana', address: SOL });
  assert.deepEqual(parsePoolInput(`near:${NEAR}`, 'solana').pool, { network: 'near', address: NEAR });
  assert.deepEqual(parsePoolInput(NEAR, 'near').pool, { network: 'near', address: NEAR });
  assert.deepEqual(parsePoolInput(`https://www.geckoterminal.com/near/pools/${encodeURIComponent(NEAR)}`, 'solana').pool, { network: 'near', address: NEAR });
  assert.ok(parsePoolInput('', 'solana').error);
  assert.ok(parsePoolInput('SOL/USDC', 'solana').error);
  assert.ok(parsePoolInput('https://www.geckoterminal.com/solana/tokens/abc', 'solana').error);
});

test('the watchlist holds four pools, rejects duplicates and keeps colour slots stable', () => {
  let list: any[] = [];
  for (let i = 0; i < MAX_POOLS; i++) list = addPool(list, { network: 'solana', address: SOL.slice(0, -1) + i }).list;
  assert.deepEqual(list.map(item => item.slot), [0, 1, 2, 3]);
  assert.match(addPool(list, { network: 'solana', address: SOL }).error, /full/);
  assert.match(addPool(list, { network: 'solana', address: SOL.slice(0, -1) + 0 }).error, /already/);
  list = removePool(list, poolKey(list[1]));
  assert.deepEqual(list.map(item => item.slot), [0, 2, 3]);
  list = addPool(list, { network: 'eth', address: ETH, label: 'WETH / USDC' }).list;
  assert.equal(list.at(-1).slot, 1);
  assert.equal(list.at(-1).label, 'WETH / USDC');
  assert.match(addPool(list, { network: 'eth', address: ETH.toLowerCase() }).error, /already|full/);
});

test('stored watchlists are validated when read', () => {
  const storage = (value: string) => ({ getItem: () => value });
  assert.deepEqual(readWatchlist(storage('not json')), []);
  assert.deepEqual(readWatchlist(storage(JSON.stringify([{ network: 'solana', address: SOL, slot: 0 }, { network: 'x y', address: SOL, slot: 1 }, { network: 'solana', address: SOL, slot: 9 }]))),
    [{ network: 'solana', address: SOL, slot: 0 }]);
});

test('a Near pool added from the LP Toolkit is still there when the list is read back', () => {
  const { list } = addPool([], { network: 'near', address: NEAR, label: 'USDC / SOL' });
  assert.deepEqual(readWatchlist({ getItem: () => JSON.stringify(list) }), list);
  assert.match(addPool([], { network: 'near', address: 'has spaces in it, not a pool id' }).error, /not one/);
});
