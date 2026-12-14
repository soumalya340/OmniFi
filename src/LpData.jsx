import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { importedPosition, historyUrl } from './lp.js';
import { hourlyTail } from './lpReplay.js';

export function lpUrl(type, pair, address = '') {
  return '/api/lp?' + new URLSearchParams({ type, pair: pair.id, address });
}

export async function json(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error('Unavailable');
  return response.json();
}

export function useFeed(url, load, refresh = 0) {
  const [data, setData] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let timer;
    async function update() {
      try {
        const result = await load(url, controller.signal);
        if (!controller.signal.aborted) setData({ url, result });
      } catch {
        if (!controller.signal.aborted) setData({ url, error: true });
      }
      if (refresh && !controller.signal.aborted) timer = setTimeout(update, refresh);
    }
    update();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, attempt, refresh, load]);
  return { ...(data.url === url ? data : {}), retry() { setData({}); setAttempt(n => n + 1); } };
}

async function loadHistory(url, signal) {
  const [poolUrl, fallback] = url.split('|');
  try {
    const bars = hourlyTail(await json(poolUrl, signal));
    if (bars.length >= 25) return { bars, source: 'CoinGecko pool OHLCV' };
  } catch { /* Use the pair proxy if pool data is missing. */ }
  const rows = await json(fallback, signal);
  const bars = hourlyTail(rows.map(row => ({ time: Number(row[0]), close: Number(row[4]) })));
  if (bars.length < 25) throw Error();
  return { bars, source: 'Binance USDT proxy · flat Orca 24h fee rate' };
}

export function useLpHistory(pair, address) {
  return useFeed(lpUrl('history', pair, address) + '|' + historyUrl(pair), loadHistory, 900000);
}

export function WalletImport({ pool, pair, onImport }) {
  const { publicKey } = useWallet();
  const [owner, setOwner] = useState('');
  const [query, setQuery] = useState('');
  const { result, error, retry } = useFeed(query && lpUrl('wallet', pair, query), json);
  const matches = result?.filter(item => item.pool === pool.address) || [];
  return <details className="lp-import">
    <summary>Import an Orca position</summary>
    <p>Read-only Solana mainnet lookup for individual position NFTs in this pool. Imports current principal and ticks. Fees, rewards, bundles and transaction history are excluded.</p>
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); setQuery(owner.trim()); retry(); }}>
      <Input className="min-w-0 flex-1" aria-label="Solana wallet address" value={owner} onChange={e => setOwner(e.target.value)}
        placeholder="Public wallet address" required pattern="[1-9A-HJ-NP-Za-km-z]{32,44}" />
      {publicKey && <Button type="button" variant="outline" onClick={() => setOwner(publicKey.toBase58())}>Use connected address</Button>}
      <Button type="submit">Find positions</Button>
    </form>
    {query && !error && !result && <p role="status">Checking positions…</p>}
    {error && <p role="alert">Mainnet lookup failed. Check the address or enter your position manually.</p>}
    {result && !matches.length && <p>No active individual positions found for this wallet in this pool.</p>}
    {matches.map(account => {
      const pos = importedPosition(account, pool);
      return pos && <Button key={account.mint} variant="outline" onClick={() => onImport(pos)}>
        Load {account.mint.slice(0, 6)}… · {pos.deposit.toFixed(2)} {pair.quote}
      </Button>;
    })}
  </details>;
}
