import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearRoundsCache, normalizeRound, roundsResponse } from './rounds.js';

beforeEach(() => clearRoundsCache());

const market = (title, id, buy, sell, extra = {}) => ({
  provider: 'polymarket', marketId: id, title, status: 'open', result: null, closeTime: 1797366000,
  pricing: { buyYesPriceUsd: buy, sellYesPriceUsd: sell, sellNoPriceUsd: 0, buyNoPriceUsd: 0, volume: 0 }, ...extra,
});
const event = ({ name = 'Bitcoin', tag = '5m', eventId = 'POLY-1562086', closeTime = 1797366000, n = 7823500, markets } = {}) => ({
  eventId, tags: ['crypto', tag], beginAt: String(closeTime - (tag === '15m' ? 900 : 300)),
  metadata: { title: `${name} Up or Down - December 15, 3:15PM-3:20PM ET` },
  markets: markets ?? [market('Up', `POLY-${n}-0`, 760000, 750000, { closeTime }), market('Down', `POLY-${n}-1`, 250000, 240000, { closeTime })],
});

test('normalizeRound maps a Bitcoin 5m event', () => {
  assert.deepEqual(normalizeRound(event()), {
    eventId: 'POLY-1562086', asset: 'BTC', minutes: 5, title: 'Bitcoin Up or Down - December 15, 3:15PM-3:20PM ET',
    startsAt: 1797365700000, endsAt: 1797366000000, open: true,
    up: { marketId: 'POLY-7823500-0', buy: 0.76, sell: 0.75 }, down: { marketId: 'POLY-7823500-1', buy: 0.25, sell: 0.24 },
  });
});

test('normalizeRound rejects unknown assets and missing sides', () => {
  assert.equal(normalizeRound(event({ name: 'BNB' })), null);
  assert.equal(normalizeRound(event({ markets: [market('Up', 'POLY-1-0', 500000, 490000)] })), null);
  assert.equal(normalizeRound(event({ tag: '1h' })), null);
});

test('asset query pages through live events and picks the soonest open round', async () => {
  const now = Math.floor(Date.now() / 1000);
  const urls = [];
  const keys = [];
  const fetchImpl = async (url, options) => {
    urls.push(new URL(url));
    keys.push(options?.headers?.['x-api-key']);
    const start = Number(new URL(url).searchParams.get('start'));
    return start === 0
      ? Response.json({ data: [event({ name: 'Ethereum', n: 1 })], pagination: { start: 0, end: 20, hasNext: true } })
      : Response.json({ data: [event({ closeTime: now + 360, n: 2, eventId: 'POLY-late' }), event({ closeTime: now + 60, n: 3, eventId: 'POLY-soon' })], pagination: { hasNext: false } });
  };
  const body = await (await roundsResponse('/api/rounds?asset=BTC&minutes=5', { JUPITER_API_KEY: 'k1' }, fetchImpl)).json();
  assert.equal(body.round.eventId, 'POLY-soon');
  assert.equal(urls[0].searchParams.get('provider'), 'polymarket');
  assert.equal(urls[0].searchParams.get('filter'), 'live');
  assert.equal(urls[0].searchParams.get('includeMarkets'), 'true');
  assert.equal(urls.length, 2);
  assert.deepEqual(keys, ['k1', 'k1']);
  clearRoundsCache();
  const keyless = [];
  await roundsResponse('/api/rounds?asset=ETH&minutes=5', {}, async (url, options) => { keyless.push(options?.headers?.['x-api-key']); return Response.json({ data: [], pagination: { hasNext: false } }); });
  assert.deepEqual(keyless, [undefined]);
});

test('markets query returns status and result per id', async () => {
  const fetchImpl = async url => {
    const id = new URL(url).pathname.split('/').pop();
    return Response.json(market(id.endsWith('-0') ? 'Up' : 'Down', id, 0, 0, { status: 'closed', result: id.endsWith('-0') ? 'yes' : 'no' }));
  };
  const body = await (await roundsResponse('/api/rounds?markets=POLY-9-0,POLY-9-1', {}, fetchImpl)).json();
  assert.deepEqual(body.markets, [{ marketId: 'POLY-9-0', status: 'closed', result: 'yes' }, { marketId: 'POLY-9-1', status: 'closed', result: 'no' }]);
});

test('bad params are rejected', async () => {
  for (const query of ['asset=DOGE&minutes=5', 'asset=BTC&minutes=10', 'markets=abc', 'markets=POLY-1-0,POLY-1-1,POLY-2-0', '']) {
    assert.equal((await roundsResponse(`/api/rounds?${query}`, {}, async () => { throw Error('should not fetch'); })).status, 400, query);
  }
});

test('upstream errors are sanitized', async () => {
  const busy = await roundsResponse('/api/rounds?asset=SOL&minutes=15', {}, async () => new Response('slow down', { status: 429 }));
  assert.equal(busy.status, 503);
  assert.equal((await busy.json()).error, 'Prediction markets are busy. Try again shortly.');
  clearRoundsCache();
  const failed = await roundsResponse('/api/rounds?asset=HYPE&minutes=15', {}, async () => { throw Error('secret'); });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /secret/);
});

test('identical requests share one upstream call', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return Response.json({ data: [], pagination: { hasNext: false } }); };
  await Promise.all([roundsResponse('/api/rounds?asset=HYPE&minutes=5', {}, fetchImpl), roundsResponse('/api/rounds?asset=HYPE&minutes=5', {}, fetchImpl)]);
  assert.equal(calls, 1);
});

test('every asset and length shares one paged event list, stamped with when it was read', async () => {
  const now = Math.floor(Date.now() / 1000);
  let calls = 0;
  const fetchImpl = async () => { calls++; return Response.json({ data: [event({ closeTime: now + 60 }), event({ name: 'Ethereum', tag: '15m', closeTime: now + 600, n: 4 })], pagination: { hasNext: false } }); };
  const btc = await (await roundsResponse('/api/rounds?asset=BTC&minutes=5', {}, fetchImpl, () => 5_000)).json();
  const eth = await (await roundsResponse('/api/rounds?asset=ETH&minutes=15', {}, fetchImpl, () => 6_000)).json();
  assert.equal(calls, 1);
  assert.equal(btc.round.fetchedAt, 5_000);
  assert.equal(eth.round.asset, 'ETH');
  assert.equal(eth.round.fetchedAt, 5_000);
  assert.equal(btc.round.ageMs, 0);
  assert.equal(eth.round.ageMs, 1_000);
});

test('an upstream error serves the last good list and waits 15 seconds before retrying', async () => {
  const now = Math.floor(Date.now() / 1000);
  let calls = 0;
  let fail = false;
  const fetchImpl = async () => { calls++; return fail ? new Response('slow down', { status: 429 }) : Response.json({ data: [event({ closeTime: now + 600 })], pagination: { hasNext: false } }); };
  const at = t => roundsResponse('/api/rounds?asset=BTC&minutes=5', {}, fetchImpl, () => t);
  await at(0);
  fail = true;
  const stale = await at(6_000);
  assert.equal(stale.status, 200);
  assert.equal((await stale.json()).round.fetchedAt, 0);
  assert.equal(calls, 2);
  await at(20_000);
  assert.equal(calls, 2);
  await at(21_001);
  assert.equal(calls, 3);
});

test('an upstream error with no earlier data is cached for 15 seconds', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return new Response('slow down', { status: 429 }); };
  const at = t => roundsResponse('/api/rounds?asset=BTC&minutes=5', {}, fetchImpl, () => t);
  assert.equal((await at(0)).status, 503);
  assert.equal((await at(10_000)).status, 503);
  assert.equal(calls, 1);
});
