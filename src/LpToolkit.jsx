import InfoButton from './InfoButton.jsx';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeftRight, ArrowUpRight, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { MAX_POOLS, poolKey, useWatchlist } from './watchlist.js';

const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const usd = n => Number.isFinite(n) ? compact.format(n) : '—';

const QUICK = ['SOL', 'USDC', 'USDT', 'ETH', 'WBTC', 'JUP', 'BONK'];

// The pair and its results live outside the page, so they survive page switches and reloads
// until Reset. A search still running when you leave finishes and is kept.
const STORAGE_KEY = 'omnifi-lp-toolkit';
const INITIAL = { first: 'SOL', second: 'USDC', result: { status: 'idle' } };
const listeners = new Set();
let saved = INITIAL;
let loaded = false;

function read() {
  if (loaded || typeof localStorage === 'undefined') return saved;
  loaded = true;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (stored && typeof stored.first === 'string' && typeof stored.second === 'string') {
      // A search cut off by a reload is not resumed.
      const result = stored.result?.status === 'done' || stored.result?.status === 'error' ? stored.result : { status: 'idle' };
      saved = { first: stored.first, second: stored.second, result };
    }
  } catch {}
  return saved;
}

function save(patch) {
  read();
  saved = patch === INITIAL ? INITIAL : { ...saved, ...patch };
  try {
    if (saved === INITIAL) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {}
  listeners.forEach(listener => listener());
}

const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
let searchId = 0;

// One token slot: type any name, symbol or address, or pick a common one.
function TokenBox({ id, label, value, onChange, other }) {
  return <div className="token-box">
    <label htmlFor={id}>{label}</label>
    <input id={id} value={value} onChange={event => onChange(event.target.value)} placeholder="Name, symbol or address" autoComplete="off" spellCheck="false" />
    <div className="token-quick" role="group" aria-label={`${label} quick picks`}>
      {QUICK.map(symbol => <button key={symbol} type="button" aria-pressed={value.trim().toLowerCase() === symbol.toLowerCase()}
        disabled={other.trim().toLowerCase() === symbol.toLowerCase()} title={other.trim().toLowerCase() === symbol.toLowerCase() ? 'Already chosen in the other box' : undefined} onClick={() => onChange(symbol)}>{symbol}</button>)}
    </div>
  </div>;
}

function Glyphs({ pair }) {
  return <span className="pair-glyphs" aria-hidden="true">{pair.map((token, i) => <span key={i}>{token.trim().charAt(0).toUpperCase()}</span>)}</span>;
}

// Placeholder in the shape of the results, so the wait reads as progress.
function ResultsSkeleton({ pair, startedAt }) {
  const elapsed = () => Math.max(0, Math.round((Date.now() - startedAt) / 1000));
  const [seconds, setSeconds] = useState(elapsed);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(elapsed()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  const columns = ['w-28', 'w-16', 'w-10', 'w-20', 'w-24', 'w-20'];
  return <div className="toolkit-loading" aria-busy="true">
    <p className="market-empty toolkit-empty" role="status">Searching pools for {pair}. This can take up to a minute on the free data tier <span className="toolkit-elapsed num">· {seconds}s</span></p>
    <div className="toolkit-summary" aria-hidden="true">
      <Skeleton className="h-12 w-12 rounded-full" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-[180px]" />
        <Skeleton className="h-4 w-[130px]" />
      </div>
      <div className="toolkit-total flex flex-col items-end gap-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-28" />
      </div>
    </div>
    {[['Available DEXes', 3], ['Pools', 5]].map(([title, rows]) => <div key={title} aria-hidden="true">
      <h3 className="toolkit-heading">{title}</h3>
      <div className="toolkit-skeleton-rows">
        {Array.from({ length: rows }, (_, row) => <div key={row} className="toolkit-skeleton-row">
          {columns.map((width, column) => <Skeleton key={column} className={`h-4 ${width}`} />)}
        </div>)}
      </div>
    </div>)}
  </div>;
}

function WatchButton({ pool, watchlist }) {
  const key = poolKey({ network: pool.chain, address: pool.address });
  if (watchlist.has(key)) return <button type="button" className="toolkit-watch is-on" onClick={() => watchlist.remove(key)} aria-label={`Remove ${pool.pair} on ${pool.dex} from watchlist`}>watching</button>;
  return <button type="button" className="toolkit-watch" disabled={watchlist.full} title={watchlist.full ? `Watchlist is full (${MAX_POOLS} pools)` : undefined}
    onClick={() => watchlist.add({ network: pool.chain, address: pool.address, label: pool.pair })} aria-label={`Add ${pool.pair} on ${pool.dex} to watchlist`}>+ watch</button>;
}

function Results({ state }) {
  const [all, setAll] = useState(false);
  const watchlist = useWatchlist();
  const total = state.dexes.reduce((sum, d) => sum + d.tvl, 0);
  const pools = all ? state.pools : state.pools.slice(0, 10);
  return <>
    <div className="toolkit-summary">
      <Glyphs pair={state.pair} />
      <div>
        <h2>{state.pair.join(' / ')}</h2>
        <p>{state.pools.length} {state.pools.length === 1 ? 'pool' : 'pools'} on {state.dexes.length} {state.dexes.length === 1 ? 'DEX' : 'DEXes'}</p>
      </div>
      <div className="toolkit-total"><span>Total liquidity</span><b>{usd(total)}</b></div>
    </div>
    <h3 className="toolkit-heading">Available DEXes<InfoButton label="Available DEXes">Each DEX that lists this pair, with its number of pools, combined TVL, share of the pair’s total TVL, and 24h volume.</InfoButton></h3>
    <div className="market-table-scroll">
      <table className="toolkit-table">
        <thead><tr><th scope="col">DEX</th><th scope="col" className="txt">Chain</th><th scope="col">Pools</th><th scope="col">TVL</th><th scope="col">Share of TVL</th><th scope="col">Volume 24h</th></tr></thead>
        <tbody>{state.dexes.map(d => {
          const share = total ? d.tvl / total * 100 : 0;
          return <tr key={d.chain + d.dex}><th scope="row">{d.dex}</th><td className="txt">{d.chain}</td><td>{d.pools}</td><td>{usd(d.tvl)}</td>
            <td><span className="share"><span className="share-bar"><i style={{ width: `${share}%` }} /></span><b>{share.toFixed(share < 10 ? 1 : 0)}%</b></span></td><td>{usd(d.volume24h)}</td></tr>;
        })}</tbody>
      </table>
    </div>
    <h3 className="toolkit-heading toolkit-heading-row"><span>Pools<InfoButton label="Pools">Individual pools for this pair, largest TVL first. ↗ opens a pool on GeckoTerminal. + watch adds it to your Watchlist (up to 4).</InfoButton></span> <a href="#watchlist" className="toolkit-watch-count">watchlist {watchlist.list.length} / {MAX_POOLS} →</a></h3>
    <div className="market-table-scroll">
      <table className="toolkit-table">
        <thead><tr><th scope="col">Pool</th><th scope="col" className="txt">DEX</th><th scope="col" className="txt">Chain</th><th scope="col">TVL</th><th scope="col">Volume 24h</th><th scope="col" className="txt">Address</th><th scope="col"><span className="sr-only">Watchlist</span></th></tr></thead>
        <tbody>{pools.map(p => <tr key={p.chain + p.address}><th scope="row"><a className="toolkit-pool-link" href={`https://www.geckoterminal.com/${encodeURIComponent(p.chain)}/pools/${encodeURIComponent(p.address)}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.pair} on ${p.dex} (${p.chain}) in GeckoTerminal`}>{p.pair}<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></a></th><td className="txt">{p.dex}</td><td className="txt">{p.chain}</td><td>{usd(p.tvl)}</td><td>{usd(p.volume24h)}</td><td className="txt" title={p.address}>{p.address.slice(0, 4)}…{p.address.slice(-4)}</td><td><WatchButton pool={p} watchlist={watchlist} /></td></tr>)}</tbody>
      </table>
    </div>
    {state.pools.length > 10 && <div className="toolkit-more"><Button variant="outline" size="sm" onClick={() => setAll(v => !v)}>{all ? 'Show top 10' : `Show all ${state.pools.length} pools`}</Button></div>}
  </>;
}

export default function LpToolkit() {
  const { first, second, result: state } = useSyncExternalStore(subscribe, read, () => INITIAL);
  const setFirst = value => save({ first: value });
  const setSecond = value => save({ second: value });
  const dirty = first !== INITIAL.first || second !== INITIAL.second || state.status !== 'idle';
  // Reset also drops a search still in flight, so its answer cannot reappear.
  const reset = () => { searchId++; save(INITIAL); };
  const ready = first.trim() && second.trim() && first.trim().toLowerCase() !== second.trim().toLowerCase();

  const find = async event => {
    event.preventDefault();
    if (!ready) return;
    const pair = `${first.trim().replaceAll('/', ' ')} / ${second.trim().replaceAll('/', ' ')}`;
    const id = ++searchId;
    save({ result: { status: 'loading', pair, startedAt: Date.now() } });
    try {
      const response = await fetch(`/api/lp-toolkit?pair=${encodeURIComponent(pair)}`, { signal: AbortSignal.timeout(60000) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Pool search failed');
      if (id === searchId) save({ result: { status: 'done', ...body } });
    } catch (error) {
      if (id === searchId) save({ result: { status: 'error', message: error.name === 'TimeoutError' ? 'The search took too long. The data provider may be rate limiting, try again in a minute' : error.message } });
    }
  };

  return <>
    <header className="t-intro">
      <h1>LP Toolkit<InfoButton label="LP Toolkit">Pick two tokens to find every indexed pool that trades them, across chains and DEXes, from GeckoTerminal search. Your pair and results stay here until you press Reset. Use + watch on a pool to compare it in the Watchlist.</InfoButton></h1>
      <p>A liquidity pool lets traders swap two tokens. Choose a token pair to find pools across exchanges and chains, compare their liquidity and trading volume, and add pools you want to follow to your watchlist.</p>
    </header>
    <section className="panel market-table">
      <form className="pair-picker" onSubmit={find}>
        <TokenBox id="token-a" label="Token A" value={first} onChange={setFirst} other={second} />
        <button type="button" className="pair-swap" aria-label="Swap tokens" onClick={() => { setFirst(second); setSecond(first); }}><ArrowLeftRight size={16} strokeWidth={1.5} /></button>
        <TokenBox id="token-b" label="Token B" value={second} onChange={setSecond} other={first} />
        <Button type="submit" size="lg" className="pair-submit" disabled={state.status === 'loading' || !ready}>{state.status === 'loading' ? 'Searching' : 'Find DEXes'}</Button>
        <Button type="button" variant="outline" size="lg" className="pair-reset" onClick={reset} disabled={!dirty} title="Clear the pair and results"><RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" /> Reset</Button>
      </form>
      {state.status === 'idle' && <p className="market-empty toolkit-empty">Pick a pair above, then select Find DEXes</p>}
      {state.status === 'loading' && <ResultsSkeleton pair={state.pair} startedAt={state.startedAt ?? Date.now()} />}
      {state.status === 'error' && <p className="market-empty toolkit-empty" role="alert">{state.message}</p>}
      {state.status === 'done' && !state.pools.length && <p className="market-empty toolkit-empty">No pools found for {state.pair.join(' / ')}. Check the spelling or try the token address</p>}
      {state.status === 'done' && !!state.pools.length && <Results state={state} />}
      <p className="market-foot toolkit-note">Data from GeckoTerminal pool search. Matches name, symbol or address on either side of a pool. Indexed pools only</p>
    </section>
  </>;
}
