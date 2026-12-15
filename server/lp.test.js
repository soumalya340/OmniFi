import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { LP_PAIRS } from '../src/lp.js';
import { lpResponse, poolHistory, swaps, matchingPools } from './lp.js';
import { rayPool } from './lpWallet.js';

const pair = LP_PAIRS[0];
const endpoint = '/api/lp?pair=SOL-USDC&type=';
const rpc = value => Response.json({result:{value}});

test('LP endpoints reject invalid assets, requests and malformed pool IDs before loading', async () => {
  for (const url of [endpoint+'bad',endpoint+'flow&address=bad',endpoint+'pools&pair=unknown']) {
    assert.equal((await lpResponse(url, {}, () => assert.fail())).status,400);
  }
});

test('server sorts completed hourly candles, excludes current hour and requests the base token', async () => {
  const bars = await poolHistory(async (path,params) => {
    assert.equal(params.token,pair.baseMint);
    assert.equal(params.before_timestamp,10800);
    return {attributes:{ohlcv_list:[[10800,0,0,0,120,3],[7200,0,0,0,95,1],[3600,0,0,0,100,2]]}};
  }, 'address',pair,10800000);
  assert.deepEqual(bars,[{time:3600000,close:100,volume:2},{time:7200000,close:95,volume:1}]);
});

test('inverse pair discovery and swap direction are based on mints', () => {
  const related = mint => ({data:{id:'solana_'+mint}});
  const row = {attributes:{address:'pool',quote_token_price_usd:'8'},relationships:{
    base_token:related(pair.quoteMint),quote_token:related(pair.baseMint),dex:{data:{id:'orca'}}}};
  assert.equal(matchingPools([row],pair)[0].price,8);
  assert.deepEqual(matchingPools([row],LP_PAIRS[1]),[]);
  const [trade] = swaps([{attributes:{to_token_address:pair.baseMint,from_token_address:pair.quoteMint,
    to_token_amount:'2',from_token_amount:'16',block_timestamp:'2026-12-14T00:00:00Z'}}],pair);
  assert.equal(trade.price,8);
  assert.equal(trade.buy,true);
});

test('read-only wallet import checks program, discriminator and mint, excludes zero liquidity and disables caching', async () => {
  const mint = new PublicKey(pair.baseMint);
  const data = Buffer.alloc(216);
  createHash('sha256').update('account:Position').digest().copy(data,0,0,8);
  mint.toBuffer().copy(data,40);
  data.writeBigUInt64LE(99n,72);
  data.writeInt32LE(-200,88);
  data.writeInt32LE(500,92);
  const load = async (_,opts) => {
    const {method,params} = JSON.parse(opts.body);
    if (method === 'getTokenAccountsByOwner') return rpc(params[1].programId.startsWith('Tokenz') ? [] :
      [{account:{data:{parsed:{info:{mint:pair.baseMint,tokenAmount:{decimals:0,amount:'1'}}}}}}]);
    assert.equal(method,'getMultipleAccounts');
    return rpc([{owner:'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc',data:[data.toString('base64')]}]);
  };
  const read = () => lpResponse(endpoint+'wallet&address='+pair.baseMint,{},load);
  const response = await read();
  assert.match(response.headers.get('cache-control'),/no-store/);
  const [position] = await response.json();
  assert.equal(position.lower,-200);
  assert.equal(position.liquidity,99);
  data.writeBigUInt64LE(0n,72);
  assert.deepEqual(await (await read()).json(),[]);
});

test('token authority response reads both mints without requiring an address', async () => {
  const response = await lpResponse(endpoint+'risk',{},async () => rpc([null,'authority'].map(mintAuthority =>
    ({data:{parsed:{info:{isInitialized:true,mintAuthority}}}}))));
  assert.deepEqual((await response.json()).map(r => r.mint),[false,true]);
});

test('Raydium comparison uses packed CLMM active liquidity only for the selected pair', async () => {
  const data = Buffer.alloc(260);
  new PublicKey(pair.baseMint).toBuffer().copy(data,73);
  new PublicKey(pair.quoteMint).toBuffer().copy(data,105);
  data[233] = 9;
  data[234] = 6;
  data.writeBigUInt64LE(100000000000n,237);
  const account = {owner:'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK',data:[data.toString('base64')]};
  const info = {id:'pool',tvl:12000,config:{protocolFeeRate:120000,fundFeeRate:40000,tradeFeeRate:400},day:{volumeFee:80}};
  assert.equal(rayPool(LP_PAIRS[1],info,account),null);
  const response = await lpResponse(endpoint+'raydium',{},async url => url.includes('raydium') ?
    Response.json({data:{data:[info]}}) : rpc([account]));
  const [pool] = await response.json();
  assert.equal(pool.liquidity,1e11/10**7.5);
  assert.equal(pool.protocol,.16);
});
