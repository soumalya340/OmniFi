import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChartCandlestick } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FLASH_TOKENS } from './flashTrade.js';
import { backtest, klinesUrl, LEVERAGES, PAPER_BALANCE, parseKlines, parsePerps, PERPS_URL, STRATEGIES, TIMEFRAMES, WARMUP } from './strategies.js';

const percent = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2) + '%';
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const small = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 4 });
const usd = { format: n => (n >= 1 ? cents : small).format(n) };
const balance = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const timestamp = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const tone = n => n > 0 ? 'positive' : n < 0 ? 'negative' : '';

// Illustrations of each rule, separate from the historical chart.
const diagrams = {
  'sma-15-50': ['M1 31 Q18 2 31 18 T59 18 T89 5', 'M1 24 Q30 29 55 19 T89 16'],
  'sma-50-100': ['M1 29 C33 32 44 7 89 6', 'M1 20 C33 21 54 24 89 14'],
  'ema-50-100': ['M1 28 Q12 34 22 25 T43 24 T68 13 T89 4', 'M1 20 Q35 26 55 20 T89 15'],
  bollinger: ['M1 8 C28 20 51 0 89 6 M1 26 C28 14 51 37 89 28', 'M1 16 L15 19 31 15 46 22 57 34 68 17 76 20 89 11'],
  crt: ['M2 10 H87 M2 26 H87', 'M2 15 L17 21 29 18 42 33 50 23 M59 16 L67 12 73 15 88 3'],
};

const TOKEN_IDS = FLASH_TOKENS.map(t => t.id);
const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const count = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const COLUMNS = [
  { key: 'price', label: 'mark', format: usd.format },
  { key: 'changePct', label: '24h', format: percent, tone: true },
  { key: 'funding', label: 'funding 1h', format: n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(4) + '%', tone: true },
  { key: 'interest', label: 'open int', format: compact.format },
  { key: 'volume', label: 'vol 24h', format: compact.format },
  { key: 'maxLeverage', label: 'max lev', format: n => `${n}×` },
];
// Hyperliquid perps for every paper token, refreshed every 30 seconds.
function usePerps() {
  const [state, setState] = useState({ rows: {}, error: false });
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch(PERPS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"type":"metaAndAssetCtxs"}', signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(payload => setState({ rows: parsePerps(payload, TOKEN_IDS), error: false }))
      .catch(() => { if (!controller.signal.aborted) setState(previous => ({ ...previous, error: true })); });
    load();
    const timer = setInterval(load, 30_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  return state;
}

function Quote({ ticker }) {
  if (!ticker) return <span className="token-quote"><b>—</b></span>;
  return <span className="token-quote"><b>{usd.format(ticker.price)}</b><small className={tone(ticker.changePct)}>{percent(ticker.changePct)} 24h</small></span>;
}

function TokenGlyph({ token }) {
  return <span className="token-glyph" aria-hidden="true">{token.symbol}</span>;
}

function TokenPicker() {
  const { rows, error } = usePerps();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: 'volume', descending: true });
  const columns = COLUMNS;
  const needle = query.trim().toLowerCase();
  const tokens = FLASH_TOKENS
    .filter(token => !needle || token.id.toLowerCase().includes(needle) || token.name.toLowerCase().includes(needle))
    .sort((a, b) => {
      const x = rows[a.id]?.[sort.key] ?? -Infinity, y = rows[b.id]?.[sort.key] ?? -Infinity;
      return (sort.descending ? y - x : x - y) || a.id.localeCompare(b.id);
    });
  const open = token => { location.hash = `strategies/${token.id}/perps`; };
  return <>
    <header className="hero">
      <h1>Pick a token</h1>
      <p>Pick a perps market, then paper trade a strategy with {balance.format(PAPER_BALANCE)} in virtual funds.</p>
    </header>
    <section className="panel market-table">
      <div className="market-table-head">
        <h2 className="market-title"><ChartCandlestick size={16} aria-hidden="true" />Perps</h2>
        <input type="search" className="market-search" placeholder="find token or symbol" aria-label="Find token or symbol"
          value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      <div className="market-table-scroll">
        <table>
          <thead><tr>
            <th scope="col">token</th>
            {columns.map(column => <th key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.descending ? 'descending' : 'ascending') : undefined}>
              <button type="button" onClick={() => setSort(previous => ({ key: column.key, descending: previous.key === column.key ? !previous.descending : true }))}>
                {column.label}<span aria-hidden="true">{sort.key === column.key ? (sort.descending ? '↓' : '↑') : '↕'}</span>
              </button>
            </th>)}
          </tr></thead>
          <tbody>{tokens.map(token => {
            const row = rows[token.id];
            return <tr key={token.id} onClick={() => open(token)}>
              <th scope="row"><a href={`#strategies/${token.id}/perps`} onClick={event => event.stopPropagation()}>
                <TokenGlyph token={token} /><b>{token.id}</b><span>{token.name}</span></a></th>
              {columns.map(column => <td key={column.key} className={column.tone && row ? tone(row[column.key]) : ''}>
                {row && Number.isFinite(row[column.key]) ? column.format(row[column.key]) : '—'}</td>)}
            </tr>;
          })}</tbody>
        </table>
        {!tokens.length && <p className="market-empty">No token matches “{query}”.</p>}
      </div>
      <p className="market-foot">{error ? 'Live data is unavailable right now. You can still open any token.' : 'Hyperliquid perps · USDC margined · refreshes every 30 s'}</p>
    </section>
  </>;
}

function AssetHeader({ token, ticker, back, backLabel, title, children }) {
  return <header className="hero">
    <a className="strategy-back" href={back}><ArrowLeft size={16} /> {backLabel}</a>
    <div className="asset-head">
      <TokenGlyph token={token} />
      <div><h1>{title}</h1><p>{children}</p></div>
      <Quote ticker={ticker} />
    </div>
  </header>;
}

function PriceChart({ bars, lines, trades, token, intraday }) {
  const series = [{ label: token, values: bars.map(b => b.close) }, ...lines];
  const values = series.flatMap(line => line.values.slice(WARMUP)).filter(Number.isFinite);
  const min = Math.min(...values, ...trades.map(t => t.exit));
  const max = Math.max(...values);
  const x = i => 100 * (i - WARMUP) / (bars.length - 1 - WARMUP);
  const y = value => max === min ? 50 : 90 - 80 * (value - min) / (max - min);
  function path(points) {
    return points.slice(WARMUP).map((value, offset) => {
      if (!Number.isFinite(value)) return '';
      const i = offset + WARMUP;
      const command = offset && Number.isFinite(points[i - 1]) ? 'L' : 'M';
      return `${command}${x(i)},${y(value)}`;
    }).join('');
  }
  const colors = ['var(--text)', 'var(--amber)', 'var(--positive)'];
  const label = intraday ? timestamp : day;
  return <figure>
    <figcaption className="flex flex-wrap gap-x-4 gap-y-1">
      {series.map((line, i) => <span key={line.label} style={{ color: colors[i] }}>{line.label}</span>)}
      <span><span className="positive">▲</span> Entry</span><span><span className="negative">▼</span> Exit</span>
    </figcaption>
    <div className="strategy-plot" role="img" aria-label={`${token} closes with ${trades.length} paper trades`}>
      {(max === min ? [max] : [max, (min + max) / 2, min]).map((value, i) => <div key={i} className="strategy-gridline" style={{ top: y(value) + '%' }}>
        <span>{usd.format(value)}</span>
      </div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {series.map(({ label, values }, i) => <path key={label} d={path(values)} fill="none" stroke={colors[i]}
          strokeWidth={i ? 1.4 : 2} strokeDasharray={i ? '5 4' : undefined} vectorEffect="non-scaling-stroke" />)}
      </svg>
      {trades.map(t => <React.Fragment key={t.start}>
        <span className="strategy-mark positive" style={{ left: x(t.start) + '%', top: y(bars[t.start].close) + '%' }}>▲</span>
        <span className="strategy-mark negative" style={{ left: x(t.end) + '%', top: y(t.exit) + '%' }}>▼</span>
      </React.Fragment>)}
    </div>
    <div className="strategy-dates">{[WARMUP, Math.floor((bars.length + WARMUP) / 2), bars.length - 1].map(i =>
      <span key={i}>{label.format(bars[i].time)}</span>)}</div>
  </figure>;
}

function Results({ bars, strategy, leverage, token, timeframe }) {
  const result = backtest(strategy, bars, 'perps', leverage);
  const { trades, wins, returnPct, holdPct, drawdownPct, live } = result;
  const liquidated = trades.at(-1)?.liquidated;
  const ending = PAPER_BALANCE * (1 + returnPct / 100);
  const last = bars.at(-1);
  return <>
    <div className={`paper-summary ${returnPct > 0 ? 'gain' : returnPct < 0 ? 'loss' : ''}`}>
      <div><span>Paper balance</span><strong>{balance.format(ending)}</strong><small>Started with {balance.format(PAPER_BALANCE)}</small></div>
      <div className="paper-signal"><span>Signal now</span>
        <strong className={live ? 'positive' : ''}>{live ? `Long ${token}` : 'Stay flat'}</strong>
        <small>As of the {timestamp.format(last.time)} UTC candle at {usd.format(last.close)}</small></div>
    </div>
    <dl className="strategy-stats">
      <div><dt>Strategy return</dt><dd className={tone(returnPct)}>{percent(returnPct)}</dd></div>
      <div><dt>Buy and hold</dt><dd>{percent(holdPct)}</dd></div>
      <div><dt>Max drawdown</dt><dd>{percent(drawdownPct)}</dd></div>
      <div><dt>Winning trades</dt><dd>{trades.length ? `${wins} of ${trades.length}` : '—'}</dd></div>
    </dl>
    <PriceChart bars={bars} lines={result.lines} trades={trades} token={token} intraday={timeframe.id !== '1d'} />
    {liquidated && <p className="negative">The position was liquidated. The paper run stopped after losing all margin.</p>}
    {!trades.length && <p>No trades triggered in this window.</p>}
    <p>Binance spot · {timeframe.label} {token}/USDT candles · UTC. The first {WARMUP} candles warm up the indicators. Each entry uses the full paper balance, fills at a candle close, and any open trade settles at the last close. Fees, funding and slippage are excluded. Spot candles stand in for perp prices. A candle low reaching the liquidation price wipes out margin at 0.5% maintenance.</p>
    {!!trades.length && <details>
      <summary>Paper trades ({trades.length})</summary>
      <Table>
        <TableHeader><TableRow>{['Entry (UTC)', 'Price', 'Exit (UTC)', 'Price', 'Return'].map((label, i) =>
          <TableHead key={i}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{trades.map(t => <TableRow key={t.start}>
          <TableCell>{timestamp.format(bars[t.start].time)}</TableCell><TableCell>{usd.format(bars[t.start].close)}</TableCell>
          <TableCell>{timestamp.format(bars[t.end].time)}{t.liquidated && ' · Liquidated'}</TableCell>
          <TableCell>{usd.format(t.exit)}</TableCell><TableCell className={tone(t.returnPct)}>{percent(t.returnPct)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </details>}
  </>;
}

function History({ token, timeframe, ...props }) {
  const [bars, setBars] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(klinesUrl(token, timeframe.id), { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(rows => setBars(parseKlines(rows)))
      .catch(() => { if (!controller.signal.aborted) setError(`Could not load ${timeframe.label} ${token} candles.`); });
    return () => controller.abort();
  }, [token, timeframe, retry]);
  if (error) return <div role="alert">{error} <Button variant="outline" onClick={() => { setError(''); setRetry(retry + 1); }}>Retry</Button></div>;
  if (!bars) return <p role="status">Loading {timeframe.label} {token} candles…</p>;
  return <Results {...props} token={token} timeframe={timeframe} bars={bars} />;
}

function PaperTrade({ token, ticker, strategy, timeframe }) {
  const [leverage, setLeverage] = useState(2);
  const go = (next = {}) => {
    location.hash = ['strategies', token.id, 'perps', next.strategy || strategy.id, next.timeframe || timeframe.id].join('/');
  };
  return <>
    <AssetHeader token={token} ticker={ticker} back="#strategies" backLabel="Perps tokens" title={`${token.id} Perps paper trade`}>
      Pick a strategy and a candle timeframe. Results replay recent {token.id} prices with virtual funds.
    </AssetHeader>
    <section className="panel strategy-setup" aria-label="Strategy setup">
      <h2>Strategy</h2>
      <div className="strategy-options" role="radiogroup" aria-label="Strategy">
        {STRATEGIES.map(item => <button key={item.id} type="button" role="radio" aria-checked={item.id === strategy.id} onClick={() => go({ strategy: item.id })}>
          <svg viewBox="0 0 90 38" fill="none" strokeWidth="1.8" aria-hidden="true">
            <path d={diagrams[item.id][0]} stroke="var(--mint)" />
            <path d={diagrams[item.id][1]} stroke="var(--amber)" />
          </svg>
          <b>{item.name}</b><small>{item.description}</small>
        </button>)}
      </div>
      <p className="strategy-rule">{strategy.rule}</p>
      <div className="strategy-controls">
        <div><h2>Timeframe</h2>
          <ToggleGroup aria-label="Timeframe" variant="outline" value={[timeframe.id]} spacing={0} onValueChange={next => next.length && go({ timeframe: next[0] })}>
            {TIMEFRAMES.map(item => <ToggleGroupItem key={item.id} value={item.id}>{item.label}</ToggleGroupItem>)}
          </ToggleGroup></div>
        <div><h2>Leverage</h2>
          <ToggleGroup aria-label="Leverage" variant="outline" value={[leverage]} spacing={0} onValueChange={next => next.length && setLeverage(next[0])}>
            {LEVERAGES.map(value => <ToggleGroupItem key={value} value={value}>{value}×</ToggleGroupItem>)}
          </ToggleGroup></div>
      </div>
    </section>
    <section className="panel strategy-results" aria-label="Paper trade results">
      <History key={`${token.id}-${timeframe.id}`} token={token.id} timeframe={timeframe} strategy={strategy} leverage={leverage} />
    </section>
  </>;
}

// #strategies → perps token table; #strategies/SOL/perps[/<strategy>/<timeframe>] → paper trade.
export default function Strategies({ path = [] }) {
  const [tokenId, market, strategyId, timeframeId] = path;
  const token = market === 'perps' && FLASH_TOKENS.find(item => item.id === tokenId);
  const strategy = STRATEGIES.find(item => item.id === strategyId) || STRATEGIES[0];
  const timeframe = TIMEFRAMES.find(item => item.id === timeframeId) || TIMEFRAMES[3];
  useEffect(() => { window.scrollTo(0, 0); }, [tokenId, market]);
  return <section className="strategy-page">
    {token ? <Trading token={token} strategy={strategy} timeframe={timeframe} /> : <TokenPicker />}
  </section>;
}

function Trading(props) {
  const { rows } = usePerps();
  return <PaperTrade {...props} ticker={rows[props.token.id]} />;
}
