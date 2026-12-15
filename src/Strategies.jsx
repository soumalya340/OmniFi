import InfoButton from './InfoButton.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PERPS_URL, parsePerps } from './strategies.js';
import { PAPER_START_BALANCE, PAPER_STORAGE_KEY, freshQuote, openPaperCall, paperNet, paperStats, settlePaperCalls } from './paperTrade.js';
import { paperRequest, PaperWalletApprovalRequiredError } from './paperSync.js';
import { roundsAwaitingResult, settleRounds } from './rounds.js';
import Rounds from './Rounds.jsx';
import { TOKENS } from './tokens.js';
import { TradingViewEmbed } from './TradingViewChart.jsx';
import { tradingViewChartUrl, tradingViewSymbol } from './tradingView.js';

const ASSETS = TOKENS;
const IDS = ASSETS.map(asset => asset.id);
const FRAMES = ['1m', '30m', '1h'];
const TV_INTERVAL = { '1m': '1', '30m': '30', '1h': '60' };
const currency = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = value => Number.isFinite(value) ? `${value < 0 ? '−' : ''}$${currency.format(Math.abs(value))}` : '—';
const signed = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${amount(value)}` : '—';
const price = value => Number.isFinite(value) && value > 0 ? `$${value.toLocaleString('en-US', { minimumFractionDigits: value < .001 ? 8 : value < 1 ? 4 : 2, maximumFractionDigits: value < .001 ? 8 : value < 1 ? 4 : 2 })}` : '—';
const percent = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(2)}%` : '—';
const remaining = ms => `${Math.floor(Math.max(0, ms) / 60_000)}:${String(Math.floor(Math.max(0, ms) % 60_000 / 1000)).padStart(2, '0')}`;
const tradeTime = value => Number.isFinite(value) ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const K = ({ children }) => <b className="k">[{children}]</b>;

function Panel({ number, title, info, aside, right, children, className = '' }) {
  return <section className={`t-panel paper-panel ${className}`}>
    <div className="t-ttl"><h2><K>{number}</K> {title}</h2>{info && <InfoButton label={typeof title === 'string' ? title : 'this section'}>{info}</InfoButton>}{aside && <span className="d">{aside}</span>}</div>
    {right && <div className="t-ttl-r">{right}</div>}
    {children}
  </section>;
}

function readPaper(wallet) {
  try {
    const ownerKey = `${PAPER_STORAGE_KEY}-owner`;
    let raw = localStorage.getItem(wallet ? `${PAPER_STORAGE_KEY}-${wallet}` : PAPER_STORAGE_KEY);
    if (!raw && wallet && (!localStorage.getItem(ownerKey) || localStorage.getItem(ownerKey) === wallet)) {
      raw = localStorage.getItem(PAPER_STORAGE_KEY);
      if (raw) localStorage.setItem(ownerKey, wallet);
    }
    const saved = JSON.parse(raw || 'null');
    if (saved && Number.isFinite(saved.balance) && saved.balance >= 0 && Array.isArray(saved.calls)) return saved;
  } catch { /* storage may be unavailable */ }
  return { balance: PAPER_START_BALANCE, calls: [] };
}

function useMarket() {
  const [market, setMarket] = useState({ quotes: {}, error: false });
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(PERPS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"type":"metaAndAssetCtxs"}' });
        if (!response.ok) throw new Error('Market data unavailable');
        const rows = parsePerps(await response.json(), IDS);
        const receivedAt = Date.now();
        if (active) setMarket({ quotes: Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, { ...row, receivedAt }])), error: false });
      } catch { if (active) setMarket(previous => ({ ...previous, error: true })); }
    };
    load();
    const timer = setInterval(load, 15_000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  return market;
}

function useCandles(asset, frame, enabled) {
  const [state, setState] = useState({ candles: [], error: false, key: '' });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const key = `${asset}-${frame}`;
    const load = async () => {
      const endTime = Date.now();
      const minutes = frame === '1h' ? 60 : frame === '30m' ? 30 : 1;
      try {
        const response = await fetch(PERPS_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'candleSnapshot', req: { coin: asset, interval: frame, startTime: endTime - 120 * minutes * 60_000, endTime } }) });
        if (!response.ok) throw new Error('Candles unavailable');
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error('Invalid candles');
        const candles = rows.filter(row => Number(row.T) < endTime).map(row => ({ time: Number(row.t), open: Number(row.o), high: Number(row.h), low: Number(row.l), close: Number(row.c), volume: Number(row.v) }))
          .filter(row => row.open > 0 && row.high > 0 && row.low > 0 && row.close > 0);
        if (active) setState({ candles, error: false, key });
      } catch { if (active) setState(previous => ({ ...previous, error: true, key })); }
    };
    setState({ candles: [], error: false, key });
    load();
    const timer = setInterval(load, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [asset, frame, enabled]);
  return state.key === `${asset}-${frame}` ? state : { candles: [], error: false };
}

function Chart({ candles, quote, frame }) {
  const rows = candles.slice(-88);
  if (rows.length < 2) return <div className="paper-chart-empty" role="status">Loading {frame} candles…</div>;
  const min = Math.min(...rows.map(row => row.low));
  const max = Math.max(...rows.map(row => row.high));
  const pad = (max - min || max * .01) * .08;
  const span = max - min + pad * 2;
  const y = value => 12 + (max + pad - value) / span * 232;
  const x = index => 12 + index * 896 / rows.length;
  const width = Math.max(2, 896 / rows.length * .62);
  const maxVolume = Math.max(1, ...rows.map(row => row.volume));
  const mark = quote?.price > 0 ? quote.price : rows.at(-1).close;
  return <div className="paper-chart-wrap">
    <svg className="paper-chart" viewBox="0 0 1000 330" preserveAspectRatio="none" role="img" aria-label={`${frame} ${rows.length} market candles, last close ${price(rows.at(-1).close)}`}>
      {[0, 1, 2, 3, 4].map(i => { const value = max + pad - i * span / 4; return <g key={i}><line x1="0" x2="920" y1={y(value)} y2={y(value)} className="paper-gridline" /><text x="930" y={y(value) + 4} className="paper-axis">{price(value)}</text></g>; })}
      {rows.map((row, i) => { const fill = row.close >= row.open ? 'var(--t-green)' : 'var(--t-red)'; const cx = x(i) + width / 2; return <g key={row.time} fill={fill}>
        <rect x={cx - .5} y={y(row.high)} width="1" height={Math.max(1, y(row.low) - y(row.high))} />
        <rect x={x(i)} y={y(Math.max(row.open, row.close))} width={width} height={Math.max(2, Math.abs(y(row.open) - y(row.close)))} />
        <rect x={x(i)} y={294 - row.volume / maxVolume * 40} width={width} height={row.volume / maxVolume * 40} opacity=".45" />
      </g>; })}
      {mark >= min - pad && mark <= max + pad && <><line x1="0" x2="920" y1={y(mark)} y2={y(mark)} className="paper-markline" /><rect x="922" y={y(mark) - 10} width="76" height="20" fill="var(--t-cyan)" /><text x="930" y={y(mark) + 4} className="paper-marklabel">{price(mark)}</text></>}
    </svg>
    <div className="paper-chart-times"><span>{new Date(rows[0].time).toLocaleString()}</span><span>{new Date(rows.at(-1).time).toLocaleString()}</span></div>
  </div>;
}

function signalsFrom(candles) {
  const closes = candles.map(row => row.close);
  if (closes.length < 61) return [];
  const last = closes.at(-1);
  const avg = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const recent = avg(closes.slice(-30));
  const older = avg(closes.slice(-60, -30));
  const change = (last / closes.at(-61) - 1) * 100;
  return [
    { name: 'price', up: change >= 0, value: `${Math.abs(change).toFixed(2)}% ${change >= 0 ? 'up' : 'down'}` },
    { name: 'trend', up: recent >= older, value: recent >= older ? 'rising' : 'falling' },
    { name: 'average', up: last >= recent, value: last >= recent ? 'above avg' : 'below avg' },
    { name: 'long move', up: last >= closes.at(-21), value: last >= closes.at(-21) ? 'rising' : 'falling' },
    { name: 'short move', up: last >= closes.at(-6), value: last >= closes.at(-6) ? 'rising' : 'falling' },
  ];
}

function TradeHistory({ calls }) {
  const settled = calls.filter(call => call.status === 'settled')
    .sort((a, b) => (b.settledAt || b.openedAt || 0) - (a.settledAt || a.openedAt || 0));
  return <Panel number="1" title="Trade history" info="Your settled paper calls, newest first, with entry, exit, why each closed (timer, stop loss, take profit or closed early) and the result after the 10% fee on winning calls." aside={`${settled.length} completed ${settled.length === 1 ? 'trade' : 'trades'}`}>
    {settled.length ? <div className="t-scroll"><table className="t-table paper-history"><thead><tr><th className="l">closed</th><th className="l">asset / call</th><th>margin</th><th>leverage</th><th>entry</th><th>exit</th><th>net P&amp;L</th><th className="l">result</th><th className="l">opened</th></tr></thead><tbody>
      {settled.map(call => call.kind === 'round' ? <tr key={call.id}><td className="l d">{tradeTime(call.settledAt)}</td><td className={`l ${call.direction === 'up' ? 'g' : 'r'}`}>{call.asset} {call.minutes}m round {call.direction === 'up' ? '↑ up' : '↓ down'}</td><td>{amount(call.margin)}</td><td>—</td><td>{Math.round(call.price * 100)}¢</td><td>{call.pnl > 0 ? 'won' : 'lost'}</td><td className={call.pnl > 0 ? 'g' : call.pnl < 0 ? 'r' : 'd'}>{signed(call.pnl)}</td><td className="l"><span className={call.pnl > 0 ? 'g' : call.pnl < 0 ? 'r' : 'd'}>{call.pnl > 0 ? 'win' : call.pnl < 0 ? 'loss' : 'draw'}</span><span className="d"> · {call.reason || 'settled'}</span></td><td className="l d">{tradeTime(call.openedAt)}</td></tr> : <tr key={call.id}><td className="l d">{tradeTime(call.settledAt)}</td><td className={`l ${call.direction === 'up' ? 'g' : 'r'}`}>{call.asset} {call.direction === 'up' ? '↑ up' : '↓ down'}</td><td>{amount(call.margin)}</td><td>{call.leverage}×</td><td>{price(call.entry)}</td><td>{price(call.exit)}</td><td className={call.pnl > 0 ? 'g' : call.pnl < 0 ? 'r' : 'd'}>{signed(call.pnl)}</td><td className="l"><span className={call.pnl > 0 ? 'g' : call.pnl < 0 ? 'r' : 'd'}>{call.pnl > 0 ? 'win' : call.pnl < 0 ? 'loss' : 'draw'}</span><span className="d"> · {call.reason || 'settled'}</span></td><td className="l d">{tradeTime(call.openedAt)}</td></tr>)}
    </tbody></table></div> : <div className="paper-history-empty"><strong>No completed trades yet.</strong><p className="t-note">Your settled paper calls will appear here with their entry, exit, and P&amp;L.</p><a className="t-link" href="#strategies">Choose an asset →</a></div>}
    <p className="t-note">Paper trades are virtual. Net P&amp;L includes the 10% fee on profits. Rounds have no OmniFi fee.</p>
  </Panel>;
}

export default function Strategies({ path = [], plan }) {
  const { publicKey, signMessage } = useWallet();
  const wallet = publicKey?.toBase58();
  const routeAsset = ASSETS.find(item => item.id === path[0]);
  const history = path[0] === 'history';
  const roundsView = path[0] === 'rounds';
  const [selected, setSelected] = useState('SOL');
  const asset = routeAsset?.id || selected;
  const arena = !!routeAsset;
  const [duration, setDuration] = useState(5);
  const [frame, setFrame] = useState('1m');
  const [chartMode, setChartMode] = useState('tradingview');
  // A plan handed over from Perp Planner (#strategies/SOL?side=short&lev=10&margin=490) pre-fills leverage and margin.
  const planLeverage = Math.round(Number(plan?.get('lev')));
  const planMargin = Number(plan?.get('margin'));
  const planSide = plan?.get('side') === 'long' ? 'up' : plan?.get('side') === 'short' ? 'down' : null;
  const [leverage, setLeverage] = useState(planLeverage >= 1 ? Math.min(30, planLeverage) : 1);
  const [margin, setMargin] = useState(() => planMargin >= 0.5 ? String(Math.min(planMargin, readPaper().balance)) : '50');
  const [stop, setStop] = useState(15);
  const [take, setTake] = useState(30);
  const [paper, setPaper] = useState(readPaper);
  const [syncReady, setSyncReady] = useState(null);
  const [syncError, setSyncError] = useState('');
  const saveQueue = useRef(Promise.resolve());
  const cloudLoadedWallet = useRef(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const market = useMarket();
  const quote = market.quotes[asset];
  const chartSymbol = tradingViewSymbol('binance', asset, 'USDT');
  const chartUrl = tradingViewChartUrl(chartSymbol);
  const candleState = useCandles(asset, frame, arena);
  const signals = useMemo(() => signalsFrom(candleState.candles), [candleState.candles]);
  const openCalls = paper.calls.filter(call => call.status === 'open' && call.kind !== 'round');
  const callMargin = Number(margin);
  const canCall = !!syncReady && freshQuote(quote, now) && callMargin >= .5 && callMargin <= paper.balance;
  const stats = paperStats(paper.calls);
  const completedCount = stats.wins + stats.losses + stats.draws;

  useEffect(() => {
    let active = true;
    setSyncReady(null);
    setSyncError('');
    if (!wallet) { setPaper(readPaper()); setSyncReady('local'); return () => { active = false; }; }
    if (!signMessage) { setSyncError('This wallet cannot sign messages, so trades are saved on this device only.'); setPaper(readPaper(wallet)); setSyncReady('local'); return () => { active = false; }; }
    paperRequest('GET', publicKey, signMessage).then(data => {
      if (!active) return;
      cloudLoadedWallet.current = wallet;
      setPaper(data.state || readPaper(wallet));
      setSyncReady(wallet);
    }).catch(error => { if (active) { setPaper(readPaper(wallet)); if (!(error instanceof PaperWalletApprovalRequiredError)) setSyncError(error.message); setSyncReady('local'); } });
    return () => { active = false; };
  }, [wallet, publicKey, signMessage]);
  useEffect(() => {
    if (!syncReady) return;
    try { localStorage.setItem(wallet ? `${PAPER_STORAGE_KEY}-${wallet}` : PAPER_STORAGE_KEY, JSON.stringify(paper)); } catch { /* storage may be unavailable */ }
    if (syncReady !== wallet || !signMessage) return;
    const timer = setTimeout(() => {
      saveQueue.current = saveQueue.current.catch(() => {}).then(() => paperRequest('PUT', publicKey, signMessage, paper))
        .then(() => setSyncError('')).catch(error => {
          if (error instanceof PaperWalletApprovalRequiredError) setSyncReady('local');
          else setSyncError(error.message);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [paper, syncReady, wallet, publicKey, signMessage]);
  const syncNow = () => {
    if (!wallet || !signMessage) return;
    setSyncError('');
    const resumed = cloudLoadedWallet.current === wallet;
    paperRequest(resumed ? 'PUT' : 'GET', publicKey, signMessage, resumed ? paper : undefined, { interactive: true }).then(data => {
      if (!resumed) {
        cloudLoadedWallet.current = wallet;
        setPaper(data.state || readPaper(wallet));
      }
      setSyncReady(wallet);
    }).catch(error => setSyncError(error.message));
  };
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { setPaper(previous => settlePaperCalls(previous, market.quotes, now)); }, [market.quotes, now]);
  // Rounds settle from the prediction market's own result, polled after each round ends.
  const awaitingKey = roundsAwaitingResult(paper.calls, now).map(call => `${call.upMarketId},${call.downMarketId}`).sort().join('|');
  useEffect(() => {
    if (!awaitingKey) return;
    let active = true;
    const check = async () => {
      const results = {};
      for (const pair of new Set(awaitingKey.split('|'))) {
        try {
          const response = await fetch(`/api/rounds?markets=${pair}`);
          if (!response.ok) continue;
          for (const market of (await response.json()).markets ?? []) results[market.marketId] = market;
        } catch { /* try again on the next check */ }
      }
      if (active) setPaper(previous => settleRounds(previous, results, Date.now()));
    };
    check();
    const timer = setInterval(check, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [awaitingKey]);

  const enter = () => { location.hash = `strategies/${selected}`; window.scrollTo(0, 0); };
  const leave = () => { location.hash = 'strategies'; window.scrollTo(0, 0); };
  const open = direction => {
    if (!canCall) { setError(freshQuote(quote, now) ? 'Margin must be between $0.50 and your available paper balance.' : 'Wait for a fresh market quote before opening a call.'); return; }
    setPaper(previous => openPaperCall(previous, { asset, direction, margin: callMargin, leverage, stop, take, duration }, quote, now));
    setError('');
  };
  const close = id => {
    const latest = market.quotes[paper.calls.find(call => call.id === id)?.asset];
    if (!freshQuote(latest, now)) { setError('Wait for a fresh quote to close this call.'); return; }
    setPaper(previous => settlePaperCalls(previous, market.quotes, now, id));
    setError('');
  };
  useEffect(() => {
    const onKey = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(event.target.tagName) || event.target.isContentEditable) return;
      const key = event.key;
      if (!arena && !history && !roundsView) {
        if (key === 'j' || key === 'ArrowDown' || key === 'k' || key === 'ArrowUp') { event.preventDefault(); setSelected(current => IDS[Math.max(0, Math.min(IDS.length - 1, IDS.indexOf(current) + (key === 'j' || key === 'ArrowDown' ? 1 : -1)))]); }
        if (key === 'ArrowLeft' || key === 'ArrowRight') { event.preventDefault(); setDuration(current => current === 5 ? 15 : 5); }
        if (key === 'Enter') enter();
      } else if (arena) {
        if (key === 'm') leave();
        if (key === 'u' || key === 'd') open(key === 'u' ? 'up' : 'down');
        if (key === '1' || key === '2' || key === '3') setMargin((paper.balance * [0.1, 0.5, 1][Number(key) - 1]).toFixed(2));
        if (key === '[' || key === ']') setLeverage(current => Math.max(1, Math.min(30, current + (key === ']' ? 1 : -1))));
        if (key === 'ArrowLeft' || key === 'ArrowRight') { event.preventDefault(); setStop(current => Math.max(5, Math.min(50, current + (key === 'ArrowRight' ? 5 : -5)))); }
        if (key === 'ArrowUp' || key === 'ArrowDown') { event.preventDefault(); setTake(current => Math.max(5, Math.min(100, current + (key === 'ArrowUp' ? 5 : -5)))); }
        if (key === 'x' && openCalls.length) close(openCalls[0].id);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return <div className="paper-page">
    <div className="t-intro">
      <h1>Arena</h1>
      <p>Practice a price call with virtual money. Pick an asset, decide whether it will rise or fall, and set your amount and time. Review the result in your trade history; no real funds or orders are involved.</p>
    </div>
    <div className="paper-modes"><span className="w">paper trade</span><span className="d">· {history ? 'review your completed calls' : roundsView ? 'call a live 5 or 15 minute round' : 'pick an asset, call it up or down'}</span><span className="paper-balance">available <strong>{amount(paper.balance)}</strong> USDC</span></div>
    <div className="paper-record"><span className="g">{stats.wins} wins</span><span className="r">{stats.losses} losses</span><span className="d">{stats.draws} draws</span><span className={stats.netPnl >= 0 ? 'g' : 'r'}>net {signed(stats.netPnl)}</span><span className="d">· {wallet && syncReady === wallet ? 'saved to Neon' : 'saved on this device'}</span></div>
    {wallet && signMessage && syncReady === 'local' && <button type="button" className="t-link" onClick={syncNow}>Sync paper trades to cloud</button>}
    {syncError && <p className="t-note r" role="status">{syncError}</p>}
    {!arena ? <>
      <nav className="paper-tabs" aria-label="Arena sections"><a href="#strategies" aria-current={!history && !roundsView ? 'page' : undefined}>Assets</a><a href="#strategies/rounds" aria-current={roundsView ? 'page' : undefined}>Rounds</a><a href="#strategies/history" aria-current={history ? 'page' : undefined}>History <span>{completedCount}</span></a></nav>
      {history ? <TradeHistory calls={paper.calls} /> : roundsView ? <Rounds paper={paper} setPaper={setPaper} now={now} ready={!!syncReady} /> : <>
      <Panel number="1" title="Assets" info="Pick the asset to call. Each asset keeps its own chart, signals and open calls; prices come from Hyperliquid perpetual markets." aside="each asset has its own chart and paper calls">
        <div className="t-scroll"><table className="t-table paper-assets"><thead><tr><th className="l t-cur-col" /><th className="l">token <span className="d">[j/k]</span></th><th className="l">name</th><th>mark price</th><th>24h change</th><th className="l">trend</th></tr></thead>
          <tbody>{ASSETS.map(item => { const row = market.quotes[item.id]; return <tr key={item.id} className={selected === item.id ? 'sel' : ''} onClick={() => setSelected(item.id)} onDoubleClick={() => { setSelected(item.id); location.hash = `strategies/${item.id}`; }}>
            <td className="t-cur">{selected === item.id ? '›' : ''}</td><td className="l w">{item.symbol} {item.id}</td><td className="l d">{item.name}</td><td>{price(row?.price)}</td><td className={row?.changePct >= 0 ? 'g' : 'r'}>{percent(row?.changePct)}</td><td className="l d">{Number.isFinite(row?.changePct) ? <><span className={row.changePct >= 0 ? 'g' : 'r'}>{row.changePct >= 0 ? '▲' : '▼'}</span> {Math.abs(row.changePct).toFixed(2)}% over 24h</> : '—'}</td>
          </tr>; })}</tbody></table></div>
        <p className="t-note">Hyperliquid perpetual mark prices · refresh every 15 seconds · paper calls place no orders</p>
      </Panel>
      <div className="t-grid t-g2 paper-lobby-bottom">
        <Panel number="2" title="Duration" info="How long a call stays open before it settles at the market price: 5 or 15 minutes. A stop loss or take profit can close it earlier." aside="[←/→]"><div className="t-chips paper-duration">{[5, 15].map(value => <button key={value} type="button" className="t-opt" aria-pressed={duration === value} onClick={() => setDuration(value)}>{value} min</button>)}</div><p className="t-note">The call settles on the first fresh quote after the timer, or earlier when a stop loss or take profit is reached.</p></Panel>
        <Panel number="3" title="Ready" info="Your paper balance and record so far. Every account starts with $10,000 of paper money; nothing here is real funds."><div className="t-stats t-cols-3 paper-ready-stats"><div className="t-stat"><div className="t">available balance</div><div className="v num">{amount(paper.balance)}</div></div><div className="t-stat"><div className="t">duration</div><div className="v num">{duration}:00</div></div><div className="t-stat"><div className="t">stop loss</div><div className="v">set in arena</div></div></div><div className="paper-enter"><button type="button" className="t-btn paper-primary" onClick={enter}>[Enter] enter arena · {selected} {duration} min</button></div></Panel>
      </div>
      </>}
    </> : <div className="paper-arena">
      <div className="paper-arena-main">
        <Panel number="1" title="Chart" info="Live chart of the selected asset. Switch the timeframe here; the market signals below are read from the same candles." aside={<span className="t-chips">{FRAMES.map(value => <button key={value} type="button" className="t-opt" aria-pressed={frame === value} onClick={() => setFrame(value)}>{value}</button>)}</span>} right={<button type="button" className="t-link" onClick={leave}>[m] ‹ change market</button>}>
          <div className="paper-chart-head"><div><div className="w">{chartMode === 'tradingview' ? `${asset} / USDT · ${frame} · Binance spot` : `${asset} / USDC · ${frame} · Hyperliquid`} <span className="y">≈ indicative</span></div><div className="d paper-ohlc">{chartMode === 'tradingview' ? 'TradingView chart · paper calls use the Hyperliquid mark price' : candleState.candles.length ? (() => { const last = candleState.candles.at(-1); return `O ${price(last.open)}  H ${price(last.high)}  L ${price(last.low)}  C ${price(last.close)}`; })() : 'Waiting for candles'}</div></div><div className="paper-quote"><strong>{price(quote?.price)}</strong><span className={quote?.changePct >= 0 ? 'g' : 'r'}>{percent(quote?.changePct)} 24h</span></div></div>
          <div className="t-chips paper-chart-modes" role="group" aria-label="Chart view"><button type="button" className="t-opt" aria-pressed={chartMode === 'tradingview'} onClick={() => setChartMode('tradingview')}>TradingView</button><button type="button" className="t-opt" aria-pressed={chartMode === 'candles'} onClick={() => setChartMode('candles')}>Hyperliquid candles</button>{chartMode === 'tradingview' && <a className="t-link" href={chartUrl} target="_blank" rel="noopener noreferrer">open full chart ↗</a>}</div>
          {chartMode === 'tradingview' ? <TradingViewEmbed symbol={chartSymbol} theme="dark" interval={TV_INTERVAL[frame]} className="t-tv paper-tv" /> : <Chart candles={candleState.candles} quote={quote} frame={frame} />}
          <p className="t-note">{chartMode === 'tradingview' ? 'TradingView shows Binance spot prices, which may differ from the Hyperliquid perpetual mark quote. ' : 'Hyperliquid trade candles and perpetual mark quote. '}Calls settle from sampled Hyperliquid mark quotes; fast moves between samples may be missed. {candleState.error && 'Hyperliquid candles are temporarily unavailable.'}</p>
        </Panel>
        <Panel number="2" title="Market signals" info="Five simple checks on the chart’s recent candles: overall change, whether the recent average is above the older one, price vs the average, and longer and shorter moves. They describe the past and do not predict the next move." right={signals.length ? <span className={signals.filter(signal => signal.up).length >= 3 ? 'g' : 'r'}>{signals.filter(signal => signal.up).length} of 5 point up</span> : 'waiting for candles'}>
          {signals.length ? <div className="paper-signals">{signals.map(signal => <div key={signal.name}><span className="d">{signal.name}</span><strong className={signal.up ? 'g' : 'r'}>{signal.up ? '▲' : '▼'} {signal.value}</strong></div>)}</div> : <p className="t-note">Collecting at least 60 closed candles for the selected timeframe.</p>}
        </Panel>
        {openCalls.length > 0 && <Panel number="4" title="Your calls" info="Calls still open on this asset, with their live result. Each settles when its timer ends, its stop loss or take profit is hit, or you close it early." aside={`${openCalls.length} open`} right={<a className="t-link" href="#strategies/history">history ↗</a>}>
          <div className="t-scroll"><table className="t-table paper-calls"><thead><tr><th className="l">call</th><th>margin</th><th>lev</th><th>SL / TP</th><th>entry</th><th>now</th><th>P&amp;L</th><th className="l">status</th><th /></tr></thead><tbody>{openCalls.map(call => { const current = market.quotes[call.asset]; const pnl = paperNet(call, current?.price); return <tr key={call.id}><td className={`l ${call.direction === 'up' ? 'g' : 'r'}`}>{call.asset} {call.direction === 'up' ? '↑ up' : '↓ down'}</td><td>{amount(call.margin)}</td><td>{call.leverage}×</td><td className="d">{call.stop}% / {call.take}%</td><td>{price(call.entry)}</td><td>{price(current?.price)}</td><td className={pnl >= 0 ? 'g' : 'r'}>{signed(pnl)}</td><td className="l d">{remaining(call.expiresAt - now)} left</td><td><button type="button" className="t-link" onClick={() => close(call.id)}>close</button></td></tr>; })}</tbody></table></div>
        </Panel>}
        <Panel number="5" title={`Strategy · ${asset}`} info="Automated strategies that place paper calls for you are planned but not available yet." right={<span className="d">coming soon</span>}><div className="paper-strategy-soon"><strong>Strategy automation is coming soon</strong><p className="t-note">Predefined rules, the rule builder, and automated sessions will appear here. Paper calls above are available now.</p></div></Panel>
      </div>
      <div className="paper-arena-side"><Panel number="3" title="Paper call" info="Call the price up or down with paper money: choose margin, leverage (1–30×), stop loss and take profit. Losses are capped at your stop loss and gains at your take profit; a 10% fee comes off winning calls. Settles at the live price when the timer ends." right={`${duration} min`}>
        {planSide && <p className="t-note" role="status">Carried from Perp Planner: {plan.get('side')} {planLeverage}× on {asset}, so the matching call is <span className="w">{planSide}</span>.{planLeverage > 30 && <> Paper calls go up to 30×, so leverage was capped at 30×.</>}</p>}
        <div className="t-row t-row-top"><span className="k">leverage <span className="d">[[ ]]</span></span><span className="w num">{leverage}×</span></div><input className="t-range" type="range" min="1" max="30" step="1" value={leverage} aria-label="Leverage" onChange={event => setLeverage(Number(event.target.value))} /><div className="t-row t-row-flush d"><span>1×</span><span>30×</span></div><p className="t-note">Position exposure <span className="w">{amount(callMargin * leverage)}</span></p>
        <div className="t-hr" /><label className="t-lbl" htmlFor="paper-margin">margin amount <span className="d">[1-3]</span></label><div className="t-fld"><span className="d">$</span><input id="paper-margin" type="number" inputMode="decimal" min="0.5" step="any" value={margin} onChange={event => setMargin(event.target.value)} /></div><div className="t-chips paper-presets">{[['10%', .1], ['50%', .5], ['max', 1]].map(([label, share], index) => <button type="button" className="t-opt" key={label} onClick={() => setMargin((paper.balance * share).toFixed(2))}>[{index + 1}] {label}</button>)}</div><p className="t-note">{amount(paper.balance)} available</p>
        <div className="t-hr" /><div className="t-row t-row-top"><label className="k" htmlFor="paper-stop">stop loss <span className="d">[←/→]</span></label><span className="r num">{stop}%</span></div><input className="t-range" id="paper-stop" type="range" min="5" max="50" step="5" value={stop} onChange={event => setStop(Number(event.target.value))} /><div className="t-row t-row-flush d"><span>5% of margin</span><span>50% of margin</span></div>
        <div className="t-row paper-take-row"><label className="k" htmlFor="paper-take">take profit <span className="d">[↑/↓]</span></label><span className="g num">{take}%</span></div><input className="t-range" id="paper-take" type="range" min="5" max="100" step="5" value={take} onChange={event => setTake(Number(event.target.value))} /><div className="t-row t-row-flush d"><span>5% of margin</span><span>100% of margin</span></div>
        <div className="paper-outcomes"><div><span>worst case loss</span><strong className="r">{amount(callMargin * stop / 100)}</strong><small>@ {(stop / leverage).toFixed(2)}% price move</small></div><div><span>take profit after fee</span><strong className="g">{amount(callMargin * take / 100 * .9)}</strong><small>@ {(take / leverage).toFixed(2)}% price move</small></div></div>
        <div className="paper-facts"><div><span>settles in</span><b>{duration}:00</b></div><div><span>settlement</span><b>sampled mark</b></div><div><span>paper fee</span><b>10% of profit</b></div></div>
                <div className="paper-call-buttons"><button type="button" className={`paper-call-button up${planSide === 'up' ? ' is-planned' : ''}`} disabled={!canCall} onClick={() => open('up')}>[u] ↑ WILL GO UP<small>higher in {duration} mins</small></button><button type="button" className={`paper-call-button down${planSide === 'down' ? ' is-planned' : ''}`} disabled={!canCall} onClick={() => open('down')}>[d] ↓ WILL GO DOWN<small>lower in {duration} mins</small></button></div>
        {error && <p className="t-note r" role="alert">{error}</p>}
        <p className="t-note"><span className={freshQuote(quote, now) ? 'g' : 'y'}>●</span> {freshQuote(quote, now) ? 'live' : market.error ? 'unavailable' : 'waiting for'} mark price <span className="w num">{price(quote?.price)}</span> · Hyperliquid</p>
      </Panel></div>
    </div>}
  </div>;
}
