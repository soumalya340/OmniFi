import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { moveNoteResponse } from './moveNotes.ts';

test('sharp move combines dated insight, category, leaderboard and matching new pool', async () => {
  const fetchImpl = async (url: URL) => {
    const path = url.pathname;
    if (path.endsWith('/coins/markets')) return Response.json([{ id: 'bitcoin', symbol: 'btc', price_change_percentage_24h: 8 }]);
    if (path.endsWith('/news')) return Response.json([{ title: 'Bitcoin upgrade proposed', url: 'https://example.com/story', type: 'news', source_name: 'Example News', posted_at: new Date().toISOString(), related_coin_ids: ['bitcoin'] }]);
    if (path.endsWith('/insights')) return Response.json([{ title: 'Network update', description: 'Activity increased.', related_coin_ids: ['bitcoin'], posted_at: new Date().toISOString() }]);
    if (path.endsWith('/coins/bitcoin')) return Response.json({ categories: ['Layer 1'] });
    if (path.endsWith('/coins/categories')) return Response.json([{ id: 'layer-1', name: 'Layer 1', market_cap_change_24h: 3 }]);
    if (path.endsWith('/coins/top_gainers_losers')) return Response.json({ top_gainers: [{ id: 'bitcoin' }] });
    if (path.endsWith('/onchain/networks/new_pools')) return Response.json({
      data: [{ attributes: { name: 'BTC / USD', address: 'pool' }, relationships: { base_token: { data: { id: 'token' } }, network: { data: { id: 'eth' } } } }],
      included: [{ id: 'token', type: 'token', attributes: { coingecko_coin_id: 'bitcoin' } }],
    });
    throw Error(path);
  };
  const response = await moveNoteResponse('/api/move-note?asset=BTC', { COINGECKO_API_KEY: 'test' }, fetchImpl);
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.match(data.note, /Network update/);
  assert.match(data.note, /Layer 1 moved \+3\.0%/);
  assert.match(data.note, /top gainers/);
  assert.equal(data.newPools.length, 1);
  assert.match(data.note, /Bitcoin upgrade proposed/);
  assert.equal(data.news[0].url, 'https://example.com/story');
  assert.equal(data.sources.length, 5);
});

test('missing optional sources do not produce a fabricated cause', async () => {
  const fetchImpl = async (url: URL) => url.pathname.endsWith('/coins/markets')
    ? Response.json([{ id: 'sui', symbol: 'sui', price_change_percentage_24h: -9 }])
    : Response.json({ error: 'Unavailable' }, { status: 403 });
  const response = await moveNoteResponse('/api/move-note?asset=SUI', {}, fetchImpl);
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.match(data.note, /do not establish the cause/);
  assert.equal(data.sources.length, 1);
  assert.equal((await moveNoteResponse('/api/move-note?asset=%3Cscript%3E')).status, 400);
});
