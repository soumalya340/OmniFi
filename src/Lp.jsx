import { useEffect, useState } from 'react';
import { ArrowLeft, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { estimateFees, LP_PAIRS, openPosition, parsePools, poolsUrl, RANGE_PRESETS, scenario, timeInRange } from './lp.js';

import { json, lpUrl, useFeed, useLpHistory, WalletImport } from './LpData.jsx';
import { Analysis, Controls, defaults, VenueList } from './LpAnalysis.jsx';

const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
const priceText = n => Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: n < 10 ? 4 : 2 }) : '—';
const editable = n => String(Number(n.toPrecision(6)));
const signed = (n, digits = 2) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(digits);
const signedDollars = n => (n > 0 ? '+' : n < 0 ? '−' : '') + dollars.format(Math.abs(n));
const tone = n => n > 0.0000001 ? 'positive' : n < -0.0000001 ? 'negative' : '';
const feeTier = fee => `${+(fee * 100).toFixed(4)}%`;
const MOVES = [-20, -10, -5, 0, 5, 10, 20];

function usePools(pair) {
  const [state, setState] = useState({ pair, pools: null, error: false });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch(poolsUrl(pair), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(payload => setState({ pair, pools: parsePools(payload, pair), error: false }))
      .catch(() => { if (!controller.signal.aborted) setState(previous => ({ pools: previous.pair === pair ? previous.pools : null, pair, error: true })); });
    load();
    const timer = setInterval(load, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [pair, retry]);
  const current = state.pair === pair ? state : { pools: null, error: false };
  return { ...current, retry: () => setRetry(n => n + 1) };
}

function PoolList({ pair }) {
  const { pools, error, retry } = usePools(pair);
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase().replace('/', '-');
  const venues = useFeed(lpUrl('pools', pair), json);
  const matches = (pools || []).filter(p => ('orca ' + pair.id + ' ' + feeTier(p.fee) + ' ' + p.address).toLowerCase().includes(query));
  return <>
    <header className="hero">
      <h1>LP management</h1>
      <p>Choose an Orca pool to test a range, compare rebalancing decisions and review returns against holding.</p>
    </header>
    <section className="panel market-table">
      <div className="market-table-head">
        <div className="market-tabs" role="tablist" aria-label="Pair">
          {LP_PAIRS.map(item => <a key={item.id} role="tab" href={`#lp/${item.id}`} aria-selected={item.id === pair.id}>{item.base}/{item.quote}</a>)}
        </div>
        <input className="market-search" type="search" aria-label="Search pools" placeholder="Venue, fee or pool address" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="market-table-scroll">
        <table>
          <thead><tr>
            <th scope="col">pool</th><th scope="col">fee tier</th><th scope="col">price</th><th scope="col">TVL</th>
            <th scope="col">vol 24h</th><th scope="col">fees 24h</th><th scope="col">fee APR 24h</th>
          </tr></thead>
          <tbody>{matches.map(pool => <tr key={pool.address} onClick={() => { location.hash = `lp/${pair.id}/${pool.address}`; }}>
            <th scope="row"><a href={`#lp/${pair.id}/${pool.address}`} onClick={event => event.stopPropagation()}>
              <span className="token-glyph" aria-hidden="true"><Layers size={13} /></span><b>{pair.base}/{pair.quote}</b><span>Orca · {pool.address.slice(0,5)}</span></a></th>
            <td>{feeTier(pool.fee)}</td><td>{priceText(pool.price)}</td><td>{compact.format(pool.tvl)}</td>
            <td>{compact.format(pool.volume)}</td><td>{compact.format(pool.fees)}</td><td className={tone(pool.feeApr)}>{pool.feeApr.toFixed(2)}%</td>
          </tr>)}</tbody>
        </table>
        {!!pools?.length && !matches.length && <p className="market-empty">No matching Orca pools.</p>}
        {!pools && !error && <p className="market-empty" role="status">Loading {pair.base}/{pair.quote} pools…</p>}
        {pools && !pools.length && <p className="market-empty">No {pair.base}/{pair.quote} pool has at least $10K in liquidity.</p>}
        {error && !pools && <p className="market-empty" role="alert">Could not load Orca pools. <Button variant="outline" size="sm" onClick={retry}>Retry</Button></p>}
      </div>
      <p className="market-foot">Orca Whirlpools · pools with at least $10K TVL · fee APR is the last 24h of fees over TVL, annualized · refreshes every minute</p>
    </section>
    <section className="panel strategy-results"><VenueList venues={venues} pair={pair} pools={pools} search={query} /></section>
  </>;
}

function NumberField({ id, label, value, onChange, suffix, hint }) {
  return <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <InputGroup className="h-10">
      <InputGroupInput id={id} type="number" inputMode="decimal" min="0" step="any" value={value} onChange={event => onChange(event.target.value)} className="num" autoComplete="off" />
      <InputGroupAddon align="inline-end"><InputGroupText>{suffix}</InputGroupText></InputGroupAddon>
    </InputGroup>
    {hint && <FieldDescription>{hint}</FieldDescription>}
  </Field>;
}

function ValueChart({ position, pair }) {
  const low = Math.min(position.price * 0.7, position.lower * 0.95), high = Math.max(position.price * 1.3, position.upper * 1.05);
  const points = Array.from({ length: 121 }, (_, i) => low + (high - low) * i / 120);
  const lp = points.map(position.valueAt), hold = points.map(position.holdAt);
  const min = Math.min(...lp, ...hold), max = Math.max(...lp, ...hold);
  const x = p => (p - low) / (high - low) * 100;
  const y = v => 92 - 84 * (v - min) / (max - min || 1);
  const path = values => values.map((v, i) => `${i ? 'L' : 'M'}${x(points[i])},${y(v)}`).join('');
  return <figure>
    <figcaption className="flex flex-wrap gap-x-4 gap-y-1">
      <span style={{ color: 'var(--mint)' }}>LP position</span><span style={{ color: 'var(--amber)' }}>Hold the same tokens</span>
      <span>Shaded: your range</span>
    </figcaption>
    <div className="strategy-plot lp-plot" role="img" aria-label={`Position value from ${priceText(low)} to ${priceText(high)} ${pair.quote}`}>
      <div className="lp-range" style={{ left: x(position.lower) + '%', width: (x(position.upper) - x(position.lower)) + '%' }} />
      <div className="lp-now" style={{ left: x(position.price) + '%' }}><span>Now</span></div>
      {[max, (min + max) / 2, min].map((value, i) => <div key={i} className="strategy-gridline" style={{ top: y(value) + '%' }}><span>{compact.format(value)}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={path(hold)} fill="none" stroke="var(--amber)" strokeWidth="1.4" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        <path d={path(lp)} fill="none" stroke="var(--mint)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
    <div className="strategy-dates"><span>{priceText(low)}</span><span>{pair.base} price in {pair.quote}</span><span>{priceText(high)}</span></div>
  </figure>;
}

function Planner({ pair, address }) {
  const { pools, error, retry } = usePools(pair);
  const [tab, setTab] = useState('Plan');
  const [config, setConfig] = useState(defaults);
  const [records, setRecords] = useState('');
  const history = useLpHistory(pair, address);
  const venues = useFeed(['Rotation','FlowLens'].includes(tab) ? lpUrl('pools', pair) : null, json);
  const closes = history.result?.bars.slice(-720).map(b => b.close) ?? (history.error ? [] : null);
  const pool = pools?.find(item => item.address === address);
  const [deposit, setDeposit] = useState('1000');
  const [width, setWidth] = useState(5);
  const [range, setRange] = useState(null);
  useEffect(() => { window.scrollTo(0, 0); }, [address]);
  // Ranges start centered on the live price and follow presets until edited by hand.
  const lower = range ? range.lower : pool ? editable(pool.price * (1 - width / 100)) : '';
  const upper = range ? range.upper : pool ? editable(pool.price * (1 + width / 100)) : '';
  const back = <a className="strategy-back" href={`#lp/${pair.id}`}><ArrowLeft size={16} /> {pair.base}/{pair.quote} pools</a>;
  if (!pool) return <header className="hero">{back}
    {error ? <p role="alert">Could not load this pool. <Button variant="outline" size="sm" onClick={retry}>Retry</Button></p>
      : pools ? <p>This pool is not available. It may have dropped below $10K in liquidity.</p> : <p role="status">Loading pool…</p>}
  </header>;

  const candidate = openPosition(Number(deposit), pool.price, Number(lower), Number(upper));
  const position = candidate && candidate.deposit >= .01 && candidate.deposit <= 1e12
    && candidate.lower > 1e-10 && candidate.upper < 1e15 && candidate.upper / candidate.lower >= 1.00000001 ? candidate : null;
  const fees = position && estimateFees(position, pool);
  const inRange = position && closes?.length ? timeInRange(closes, position.lower, position.upper) : null;
  const rangeError = !position && Number(deposit) > 0
    ? candidate ? 'Check the principal and range. Use $0.01 to $1 trillion and distinct, practical price bounds.' : 'Set a minimum price above zero and below the maximum.'
    : null;
  return <>
    <header className="hero">
      {back}
      <div className="asset-head">
        <span className="token-glyph" aria-hidden="true"><Layers size={22} /></span>
        <div><h1>{pair.base}/{pair.quote} · {feeTier(pool.fee)}</h1><p>Orca Whirlpool · {compact.format(pool.tvl)} TVL · {compact.format(pool.volume)} 24h volume</p></div>
        <span className="token-quote"><b>{priceText(pool.price)}</b><small>{pair.quote} per {pair.base}</small></span>
      </div>
    </header>
    <div className="lp-tabs" role="group" aria-label="LP tools">
      {['Plan', 'Manage', 'Review', 'RangeLab', 'FlowLens', 'Rotation'].map(name =>
        <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
    </div>
    {error && <p role="status">Orca refresh failed. Showing the last available snapshot.</p>}
    {tab !== 'FlowLens' && <section className="panel strategy-setup" aria-label="Position setup">
      <div className="panel-title-row"><h2>Your position</h2><small>{position?.inRange ? 'In range' : position ? 'Out of range' : 'Check inputs'}</small></div>
      <WalletImport pair={pair} pool={pool} onImport={pos => {
        setDeposit(String(pos.deposit));
        setRange({ lower: String(pos.lower), upper: String(pos.upper) });
        setTab('Manage');
      }} />
      <div className="lp-fields">
        <NumberField id="lp-deposit" label="Principal" value={deposit} onChange={setDeposit} suffix={pair.quote} />
        <NumberField id="lp-lower" label="Min price" value={lower} onChange={value => setRange({ lower: value, upper })} suffix={pair.quote}
          hint={position && `${signed((position.lower / pool.price - 1) * 100)}% from now`} />
        <NumberField id="lp-upper" label="Max price" value={upper} onChange={value => setRange({ lower, upper: value })} suffix={pair.quote}
          hint={position && `${signed((position.upper / pool.price - 1) * 100)}% from now`} />
      </div>
      <div><h2>Range around the current price</h2>
        <ToggleGroup aria-label="Range width" variant="outline" value={range ? [] : [width]} spacing={0}
          onValueChange={next => { if (next.length) { setWidth(next[0]); setRange(null); } }}>
          {RANGE_PRESETS.map(value => <ToggleGroupItem key={value} value={value}>±{value}%</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <Controls config={config} setConfig={setConfig} tab={tab} />
      {!position && <p className="lp-warning" role="alert">{rangeError || 'Enter a positive principal.'}</p>}
    </section>}
    {(position || tab === 'FlowLens') && <section className="panel strategy-results" aria-label={tab}>
      <Analysis {...{tab, history, config, setConfig, pair, pool, pools, venues, position, records, setRecords}} />
    </section>}
    {position && tab === 'Plan' && <section className="panel strategy-results" aria-label="Position estimate">
      <div className={`paper-summary ${position.inRange ? 'gain' : 'loss'}`}>
        <div><span>Estimated fee APR</span><strong>{position.inRange ? `${fees.apr.toFixed(2)}%` : '0%'}</strong>
          <small>{position.inRange ? `About ${dollars.format(fees.daily)} a day, ${(fees.share * 100).toFixed(3)}% of active liquidity` : 'Out of range: the position holds one token and earns nothing'}</small></div>
        <div className="paper-signal"><span>Time in range · recent closes</span>
          <strong>{inRange === null ? (closes ? '—' : '…') : `${(inRange * 100).toFixed(0)}%`}</strong>
          <small>{inRange === null ? (closes ? 'Price history unavailable' : 'Loading hourly prices') : `Share of ${closes.length} hourly closes inside this range`}</small></div>
      </div>
      <dl className="strategy-stats">
        <div><dt>{pair.base} to deposit</dt><dd>{plain.format(Number(position.base.toPrecision(6)))}</dd></div>
        <div><dt>{pair.quote} to deposit</dt><dd>{plain.format(Number(position.quote.toFixed(2)))}</dd></div>
        <div><dt>Split by value</dt><dd>{Math.round(position.baseShare * 100)} / {100 - Math.round(position.baseShare * 100)}</dd></div>
        <div><dt>Capital efficiency</dt><dd>{position.efficiency.toFixed(1)}×</dd></div>
      </dl>
      <ValueChart position={position} pair={pair} />
      <div className="market-table lp-scenarios">
        <div className="market-table-scroll"><table>
          <thead><tr><th scope="col">price move</th><th scope="col">{pair.base} price</th><th scope="col">LP value</th><th scope="col">if held</th><th scope="col">impermanent loss</th><th scope="col">range</th></tr></thead>
          <tbody>{MOVES.map(move => { const row = scenario(position, move);
            return <tr key={move}><th scope="row">{signed(move, 0)}%</th><td>{priceText(row.price)}</td><td>{dollars.format(row.value)}</td><td>{dollars.format(row.hold)}</td>
              <td className={tone(row.loss)}>{signedDollars(row.loss)} ({signed(row.lossPct)}%)</td><td>{row.inRange ? 'In' : 'Out'}</td></tr>; })}</tbody>
        </table></div>
      </div>
      <p>Fee estimates take your share of the pool's active liquidity at today's price and apply it to the last 24 hours of fees. They assume volume and other LPs stay the same, and the price stays in range. Rewards, rebalancing, transaction costs and rent are excluded. Impermanent loss compares the position with holding the tokens you deposited. Time in range uses up to 720 recent closes from the replay feed.</p>
    </section>}
  </>;
}

// #lp[/<pair>] → pool table; #lp/<pair>/<pool address> → range planner.
export default function Lp({ path = [] }) {
  const [pairId, address] = path;
  const pair = LP_PAIRS.find(item => item.id === pairId) || LP_PAIRS[0];
  return <section className="strategy-page">
    {address ? <Planner key={address} pair={pair} address={address} /> : <PoolList pair={pair} />}
  </section>;
}
