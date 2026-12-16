import { createPublicKey, verify } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { PublicKey } from '@solana/web3.js';
import { paperStats } from '../src/paperTrade.js';

const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

export function headersFromNode(headers) {
  const result = new Headers();
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (value == null || name.startsWith(':')) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item == null) continue;
      try { result.append(name, String(item)); } catch { /* skip invalid header names or values */ }
    }
  }
  return result;
}

export async function paperTradesHttp(method, nodeHeaders, body, env = process.env) {
  try {
    return await paperTradesResponse(method, headersFromNode(nodeHeaders), body, env);
  } catch {
    return Response.json({ error: 'Could not save paper trades. Try again shortly.' }, { status: 502 });
  }
}

export function verifyPaperWallet(headers, now = Date.now()) {
  try {
    const wallet = headers.get('x-paper-wallet');
    const issued = Number(headers.get('x-paper-issued'));
    const signature = headers.get('x-paper-signature');
    if (!wallet || !Number.isSafeInteger(issued) || Math.abs(now - issued) > 10 * 60_000 || !signature) return null;
    const address = new PublicKey(wallet);
    if (address.toBase58() !== wallet) return null;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, address.toBuffer()]), format: 'der', type: 'spki' });
    const message = Buffer.from(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
    const bytes = Buffer.from(signature, 'base64');
    return bytes.length === 64 && verify(null, message, key, bytes) ? wallet : null;
  } catch { return null; }
}

function validState(state) {
  return state && Number.isFinite(state.balance) && state.balance >= 0 && Array.isArray(state.calls)
    && state.calls.every(call => typeof call.id === 'string' && call.id.length <= 80
      && ['open', 'settled'].includes(call.status) && Number.isFinite(call.margin) && call.margin > 0
      && (call.status !== 'settled' || Number.isFinite(call.pnl)));
}

export async function paperTradesResponse(method, headers, body, env = process.env) {
  const wallet = verifyPaperWallet(headers);
  if (!wallet) return Response.json({ error: 'Sign in with your wallet to sync paper trades.' }, { status: 401 });
  if (!env.DATABASE_URL) return Response.json({ error: 'Paper trade storage is not configured.' }, { status: 503 });
  try {
    const sql = neon(env.DATABASE_URL);
    if (method === 'GET') {
      const rows = await sql`SELECT state FROM paper_trade_states WHERE wallet = ${wallet}`;
      const state = rows[0]?.state ?? null;
      return Response.json({ state, stats: paperStats(state?.calls ?? []) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (method !== 'PUT') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    if (JSON.stringify(body ?? '').length > 1_000_000 || !validState(body?.state)) return Response.json({ error: 'Invalid paper trade state.' }, { status: 400 });
    const state = body.state;
    await sql`INSERT INTO paper_trade_states (wallet, state) VALUES (${wallet}, ${JSON.stringify(state)}::jsonb)
      ON CONFLICT (wallet) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`;
    return Response.json({ stats: paperStats(state.calls) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Could not save paper trades. Try again shortly.' }, { status: 502 });
  }
}
