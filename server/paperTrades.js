import { neon } from '@neondatabase/serverless';
import { paperStats } from '../src/paperTrade.js';
import { identityConfigured, verifyPrivyUser } from './identity.js';

function validState(state) {
  return state && Number.isFinite(state.balance) && state.balance >= 0 && Array.isArray(state.calls)
    && state.calls.every(call => typeof call.id === 'string' && call.id.length <= 80
      && ['open', 'settled'].includes(call.status) && Number.isFinite(call.margin) && call.margin > 0
      && (call.status !== 'settled' || Number.isFinite(call.pnl)));
}

export async function paperTradesResponse(method, headers, body, env = process.env, verify) {
  if (!identityConfigured(env)) return Response.json({ error: 'Sign in is not configured.' }, { status: 503 });
  const owner = await verifyPrivyUser(headers, env, verify);
  if (!owner) return Response.json({ error: 'Sign in to sync paper trades.' }, { status: 401 });
  if (!env.DATABASE_URL) return Response.json({ error: 'Paper trade storage is not configured.' }, { status: 503 });
  const sql = neon(env.DATABASE_URL);
  try {
    if (method === 'GET') {
      const rows = await sql`SELECT state FROM paper_trade_states WHERE owner = ${owner}`;
      const state = rows[0]?.state ?? null;
      return Response.json({ state, stats: paperStats(state?.calls ?? []) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (method !== 'PUT') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    if (JSON.stringify(body ?? '').length > 1_000_000 || !validState(body?.state)) return Response.json({ error: 'Invalid paper trade state.' }, { status: 400 });
    const state = body.state;
    await sql`INSERT INTO paper_trade_states (owner, state) VALUES (${owner}, ${JSON.stringify(state)}::jsonb)
      ON CONFLICT (owner) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`;
    return Response.json({ stats: paperStats(state.calls) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Could not save paper trades. Try again shortly.' }, { status: 502 });
  }
}
