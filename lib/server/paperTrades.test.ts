import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { getAddressDecoder } from '@solana/kit';
import { paperStats } from '../omnifi/paperTrade.ts';
import { headersFromNode, paperTradesHttp, paperTradesResponse, verifyPaperWallet } from './paperTrades.ts';

test('paper trade access requires a recent wallet signature', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const wallet = getAddressDecoder().decode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  const issued = Date.now();
  const message = Buffer.from(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
  const headers = new Headers({ 'x-paper-wallet': wallet, 'x-paper-issued': String(issued), 'x-paper-signature': sign(null, message, privateKey).toString('base64') });
  assert.equal(verifyPaperWallet(headers, issued), wallet);
  assert.equal(verifyPaperWallet(headers, issued + 11 * 60_000), null);
  assert.equal((await paperTradesResponse('GET', new Headers(), null, {})).status, 401);
});

test('Node request headers with arrays and http/2 names still verify the wallet', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const wallet = getAddressDecoder().decode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32));
  const issued = Date.now();
  const message = Buffer.from(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
  const nodeHeaders = {
    ':method': 'GET',
    ':path': '/api/paper-trades',
    'x-forwarded-for': ['1.2.3.4', '10.0.0.1'],
    'x-paper-wallet': wallet,
    'x-paper-issued': String(issued),
    'x-paper-signature': sign(null, message, privateKey).toString('base64'),
  };
  assert.throws(() => new Headers(nodeHeaders as unknown as HeadersInit));
  assert.equal(verifyPaperWallet(headersFromNode(nodeHeaders), issued), wallet);
  const response = await paperTradesHttp('GET', { ':method': 'GET', 'x-forwarded-for': ['1.2.3.4', '10.0.0.1'] }, null, {});
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: 'Sign in with your wallet to sync paper trades.' });
});

test('wins, losses, draws and net P&L use settled calls only', () => {
  assert.deepEqual(paperStats([{ status: 'settled', pnl: 10 }, { status: 'settled', pnl: -4 },
    { status: 'settled', pnl: 0 }, { status: 'open', pnl: 100 }]),
  { wins: 1, losses: 1, draws: 1, netPnl: 6 });
});
