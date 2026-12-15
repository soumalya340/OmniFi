import { useState } from 'react';
import { ArrowLeftRight, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const usd = n => Number.isFinite(n) ? compact.format(n) : '—';

const QUICK = ['SOL', 'USDC', 'USDT', 'ETH', 'WBTC', 'JUP', 'BONK'];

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

function Results({ state }) {
  const [all, setAll] = useState(false);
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
    <h3 className="toolkit-heading">Available DEXes</h3>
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
    <h3 className="toolkit-heading">Pools</h3>
    <div className="market-table-scroll">
      <table className="toolkit-table">
        <thead><tr><th scope="col">Pool</th><th scope="col" className="txt">DEX</th><th scope="col" className="txt">Chain</th><th scope="col">TVL</th><th scope="col">Volume 24h</th><th scope="col" className="txt">Address</th></tr></thead>
        <tbody>{pools.map(p => <tr key={p.chain + p.address}><th scope="row"><a className="toolkit-pool-link" href={`https://www.geckoterminal.com/${encodeURIComponent(p.chain)}/pools/${encodeURIComponent(p.address)}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${p.pair} on ${p.dex} (${p.chain}) in GeckoTerminal`}>{p.pair}<ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" /></a></th><td className="txt">{p.dex}</td><td className="txt">{p.chain}</td><td>{usd(p.tvl)}</td><td>{usd(p.volume24h)}</td><td className="txt" title={p.address}>{p.address.slice(0, 4)}…{p.address.slice(-4)}</td></tr>)}</tbody>
      </table>
    </div>
    {state.pools.length > 10 && <div className="toolkit-more"><Button variant="outline" size="sm" onClick={() => setAll(v => !v)}>{all ? 'Show top 10' : `Show all ${state.pools.length} pools`}</Button></div>}
  </>;
}

export default function LpToolkit() {
  const [first, setFirst] = useState('SOL');
  const [second, setSecond] = useState('USDC');
  const [state, setState] = useState({ status: 'idle' });
  const ready = first.trim() && second.trim() && first.trim().toLowerCase() !== second.trim().toLowerCase();

  const find = async event => {
    event.preventDefault();
    if (!ready) return;
    setState({ status: 'loading' });
    try {
      const pair = `${first.trim().replaceAll('/', ' ')} / ${second.trim().replaceAll('/', ' ')}`;
      const response = await fetch(`/api/lp-toolkit?pair=${encodeURIComponent(pair)}`, { signal: AbortSignal.timeout(60000) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Pool search failed');
      setState({ status: 'done', ...body });
    } catch (error) {
      setState({ status: 'error', message: error.name === 'TimeoutError' ? 'The search took too long. The data provider may be rate limiting, try again in a minute' : error.message });
    }
  };

  return <>
    <header className="hero">
      <h1>LP Toolkit</h1>
      <p>Choose two tokens to see which DEXes list a pool for the pair</p>
    </header>
    <section className="panel market-table">
      <form className="pair-picker" onSubmit={find}>
        <TokenBox id="token-a" label="Token A" value={first} onChange={setFirst} other={second} />
        <button type="button" className="pair-swap" aria-label="Swap tokens" onClick={() => { setFirst(second); setSecond(first); }}><ArrowLeftRight size={16} strokeWidth={1.5} /></button>
        <TokenBox id="token-b" label="Token B" value={second} onChange={setSecond} other={first} />
        <Button type="submit" size="lg" className="pair-submit" disabled={state.status === 'loading' || !ready}>{state.status === 'loading' ? 'Searching' : 'Find DEXes'}</Button>
      </form>
      {state.status === 'idle' && <p className="market-empty toolkit-empty">Pick a pair above, then select Find DEXes</p>}
      {state.status === 'loading' && <p className="market-empty toolkit-empty" role="status">Searching pools. This can take up to a minute on the free data tier</p>}
      {state.status === 'error' && <p className="market-empty toolkit-empty" role="alert">{state.message}</p>}
      {state.status === 'done' && !state.pools.length && <p className="market-empty toolkit-empty">No pools found for {state.pair.join(' / ')}. Check the spelling or try the token address</p>}
      {state.status === 'done' && !!state.pools.length && <Results state={state} />}
      <p className="market-foot toolkit-note">Data from GeckoTerminal pool search. Matches name, symbol or address on either side of a pool. Indexed pools only</p>
    </section>
  </>;
}
