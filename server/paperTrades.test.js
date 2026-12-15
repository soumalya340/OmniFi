import test from 'node:test';
import assert from 'node:assert/strict';
import { paperStats } from '../src/paperTrade.js';
import { paperTradesResponse } from './paperTrades.js';
import { verifyPrivyUser } from './identity.js';

const env = { PRIVY_APP_ID: 'clabcdefghijklmnopqrstuvw', PRIVY_APP_SECRET: 'secret' };
const swapped = { PRIVY_APP_ID: 'x'.repeat(105), PRIVY_APP_SECRET: 'secret' };
const verify = async token => { if (token !== 'good') throw new Error('invalid token'); return { user_id: 'did:privy:abc' }; };
const bearer = token => new Headers({ authorization: `Bearer ${token}` });

test('paper trade access requires a verified Privy access token', async () => {
  assert.equal(await verifyPrivyUser(bearer('good'), env, verify), 'did:privy:abc');
  assert.equal(await verifyPrivyUser(bearer('forged'), env, verify), null);
  assert.equal(await verifyPrivyUser(new Headers(), env, verify), null);
  assert.equal(await verifyPrivyUser(bearer('good'), {}, verify), null);
  assert.equal(await verifyPrivyUser(bearer('good'), swapped, verify), null);
  assert.equal((await paperTradesResponse('GET', new Headers(), null, env, verify)).status, 401);
  assert.equal((await paperTradesResponse('GET', bearer('forged'), null, env, verify)).status, 401);
});

test('without Privy keys or a database the API says what is missing', async () => {
  assert.equal((await paperTradesResponse('GET', bearer('good'), null, {}, verify)).status, 503);
  assert.equal((await paperTradesResponse('GET', bearer('good'), null, env, verify)).status, 503);
});

test('wins, losses, draws and net P&L use settled calls only', () => {
  assert.deepEqual(paperStats([{ status: 'settled', pnl: 10 }, { status: 'settled', pnl: -4 },
    { status: 'settled', pnl: 0 }, { status: 'open', pnl: 100 }]),
  { wins: 1, losses: 1, draws: 1, netPnl: 6 });
});
