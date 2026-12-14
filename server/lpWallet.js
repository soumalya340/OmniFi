import { PublicKey } from '@solana/web3.js';
import { createHash } from 'node:crypto';

const program = new PublicKey('whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc');
const tokens = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const discriminator = createHash('sha256').update('account:Position').digest().subarray(0, 8);

// Layout: orca-so/whirlpools programs/whirlpool/src/state/position.rs
export function decodePosition(account, mint) {
  if (account?.owner !== program.toBase58()) return null;
  const data = Buffer.from(account.data[0], 'base64');
  if (data.length !== 216 || !data.subarray(0, 8).equals(discriminator)
    || !data.subarray(40, 72).equals(mint.toBuffer())) return null;
  const liquidity = Number(data.readBigUInt64LE(72) + (data.readBigUInt64LE(80) << 64n));
  if (!liquidity) return null;
  return { pool: new PublicKey(data.subarray(8, 40)).toBase58(), mint: mint.toBase58(),
    liquidity, lower: data.readInt32LE(88), upper: data.readInt32LE(92) };
}

export async function walletPositions(owner, env, fetchImpl) {
  const wallet = new PublicKey(owner).toBase58();
  const rpc = (method, params) => request(env, fetchImpl, method, params);
  const accounts = await Promise.all(tokens.map(programId =>
    rpc('getTokenAccountsByOwner', [wallet, { programId }, { encoding: 'jsonParsed' }])));
  const mints = accounts.flat().map(row => row.account.data.parsed.info)
    .filter(info => info.tokenAmount.decimals === 0 && info.tokenAmount.amount === '1')
    .map(info => new PublicKey(info.mint));
  const positions = [];
  for (let i = 0; i < mints.length; i += 100) {
    const batch = mints.slice(i, i + 100);
    const addresses = batch.map(mint => PublicKey.findProgramAddressSync([Buffer.from('position'), mint.toBuffer()], program)[0].toBase58());
    const rows = await rpc('getMultipleAccounts', [addresses, { encoding: 'base64' }]);
    positions.push(...rows.map((account, j) => decodePosition(account, batch[j])).filter(Boolean));
  }
  return positions;
}

async function request(env, fetchImpl, method, params) {
  const response = await fetchImpl(env.SOLANA_MAINNET_RPC_URL || 'https://api.mainnet-beta.solana.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!response.ok) throw Error();
  return (await response.json()).result.value;
}
