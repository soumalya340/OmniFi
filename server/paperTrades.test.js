import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';
import { paperStats } from '../src/paperTrade.js';
import { paperTradesResponse, verifyPaperWallet } from './paperTrades.js';

test('paper trade access requires a recent wallet signature', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const wallet = new PublicKey(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)).toBase58();
  const issued = Date.now();
  const message = Buffer.from(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
  const headers = new Headers({ 'x-paper-wallet': wallet, 'x-paper-issued': String(issued), 'x-paper-signature': sign(null, message, privateKey).toString('base64') });
  assert.equal(verifyPaperWallet(headers, issued), wallet);
  assert.equal(verifyPaperWallet(headers, issued + 11 * 60_000), null);
  assert.equal((await paperTradesResponse('GET', new Headers(), null, {})).status, 401);
});

test('wins, losses, draws and net P&L use settled calls only', () => {
  assert.deepEqual(paperStats([{ status: 'settled', pnl: 10 }, { status: 'settled', pnl: -4 },
    { status: 'settled', pnl: 0 }, { status: 'open', pnl: 100 }]),
  { wins: 1, losses: 1, draws: 1, netPnl: 6 });
});
