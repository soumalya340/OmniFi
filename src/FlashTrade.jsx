import { useEffect, useReducer, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { FLASH_TOKENS, createFlashState, flashPositionPnl, flashReducer, flashSettlementPnl, isFlashQuoteFresh } from './flashTrade.js';
import { fetchFlashCandles, fetchFlashQuotes } from './flashMarket.js';
import './flashTrade.css';

const money = value => `${value < 0 ? '−' : ''}$${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const price = value => Number.isFinite(value) ? `$${value < .00001 ? value.toFixed(8) : value < .001 ? value.toFixed(6) : value < 1 ? value.toFixed(4) : value.toFixed(2)}` : '—';
const time = seconds => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;
const signedMoney = value => `${value >= 0 ? '+' : ''}${money(value)}`;

function FlashChart({ data, position }) {
  if (data.length < 2) return <div className="flash-chart-empty" role="status">Loading recent market prices…</div>;
  const width = 650;
  const height = 235;
  const left = 55;
  const right = 15;
  const top = 24;
  const bottom = 28;
  const min = Math.min(...data) * .998;
  const max = Math.max(...data) * 1.002;
  const x = index => left + index / (data.length - 1) * (width - left - right);
  const y = value => top + (max - value) / (max - min) * (height - top - bottom);
  const path = data.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  const latest = data.at(-1);
  const rising = latest >= data.at(-2);

  return <svg className="flash-chart" viewBox="0 0 650 235" preserveAspectRatio="none" role="img" aria-label="Binance Spot price chart">
    {Array.from({ length: 4 }, (_, index) => {
      const lineY = top + index * (height - top - bottom) / 3;
      return <g key={index}>
        <line x1={left} y1={lineY} x2={width - right} y2={lineY} className="flash-chart-grid" />
        <text x={left - 5} y={lineY + 3} textAnchor="end" className="flash-chart-label">{price(max - index * (max - min) / 3)}</text>
      </g>;
    })}
    {position && <g>
      <line x1={left} y1={y(position.entryPrice)} x2={width - right} y2={y(position.entryPrice)} className={`flash-chart-entry ${position.direction}`} />
      <text x={width - right - 4} y={y(position.entryPrice) - 5} textAnchor="end" className="flash-chart-label">entry {price(position.entryPrice)}</text>
    </g>}
    <path d={path} className={`flash-chart-path ${rising ? 'up' : 'down'}`} />
    <circle cx={x(data.length - 1)} cy={y(latest)} r="3.5" className={rising ? 'flash-fill-up' : 'flash-fill-down'} />
    <text x={left} y={height - 5} textAnchor="middle" className="flash-chart-label">recent 1m candles</text>
    <text x={width - right} y={height - 5} textAnchor="end" className="flash-chart-label">now</text>
  </svg>;
}

function getSignals(history) {
  if (history.length < 20) return [];
  const latest = history.at(-1);
  const average = history.slice(-20).reduce((sum, value) => sum + value, 0) / 20;
  const momentum = latest >= history.at(-8);
  const move = (latest / history[0] - 1) * 100;
  const shortMove = latest >= history.at(-3);
  const longMove = latest >= history.at(-15);
  return [
    { name: 'PRICE', up: move >= 0, detail: `${Math.abs(move).toFixed(2)}% ${move >= 0 ? 'up' : 'down'}` },
    { name: 'TREND', up: momentum, detail: momentum ? 'Rising' : 'Falling' },
    { name: 'AVERAGE', up: latest >= average, detail: latest >= average ? 'Above avg' : 'Below avg' },
    { name: 'LONG MOVE', up: longMove, detail: longMove ? 'Rising' : 'Falling' },
    { name: 'SHORT MOVE', up: shortMove, detail: shortMove ? 'Rising' : 'Falling' },
  ];
}

export default function FlashTrade() {
  const [state, dispatch] = useReducer(flashReducer, undefined, createFlashState);
  const [customAmount, setCustomAmount] = useState('');
  const [notice, setNotice] = useState('');
  const [marketError, setMarketError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [now, setNow] = useState(Date.now);
  const settledIds = useRef(new Set());

  useEffect(() => {
    const timer = window.setInterval(() => { const at = Date.now(); setNow(at); dispatch({ type: 'tick', now: at }); }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let closed = false;
    let timer;
    async function poll() {
      try {
        const quotes = await fetchFlashQuotes();
        if (closed) return;
        const at = Date.now();
        quotes.forEach(quote => dispatch({ type: 'quote', ...quote, at }));
        setMarketError('');
      } catch (error) {
        if (!closed) setMarketError(error.message || 'Market quotes unavailable');
      } finally {
        if (!closed) timer = window.setTimeout(poll, 5000);
      }
    }
    poll();
    return () => { closed = true; window.clearTimeout(timer); };
  }, []);
  useEffect(() => {
    let closed = false;
    async function load() {
      try {
        const candles = await fetchFlashCandles(state.token);
        if (!closed) { dispatch({ type: 'seed-history', token: state.token, candles }); setHistoryError(''); }
      } catch (error) {
        if (!closed) setHistoryError(error.message || 'Market history unavailable');
      }
    }
    load();
    const timer = window.setInterval(load, 60_000);
    return () => { closed = true; window.clearInterval(timer); };
  }, [state.token]);
  useEffect(() => {
    const latest = state.positions.find(position => position.settled && !settledIds.current.has(position.id));
    if (latest) setNotice(`${latest.token} ${latest.direction.toUpperCase()} ${latest.reason === 'stop' ? 'stopped' : 'settled'} · ${signedMoney(latest.result)} P&L`);
    settledIds.current = new Set(state.positions.filter(position => position.settled).map(position => position.id));
  }, [state.positions]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const token = FLASH_TOKENS.find(item => item.id === state.token);
  const currentPrice = state.prices[state.token];
  const history = state.history[state.token];
  const move = history.length > 1 ? (currentPrice / history[0] - 1) * 100 : 0;
  const signals = getSignals(history);
  const upSignals = signals.filter(signal => signal.up).length;
  const downSignals = signals.length - upSignals;
  const currentPosition = state.positions.find(position => !position.settled && position.token === state.token);
  const quoteFresh = isFlashQuoteFresh(state, state.token, now) && !marketError;
  const validAmount = quoteFresh && state.amount >= .5 && state.amount <= state.balance;
  const openCount = state.positions.filter(position => !position.settled).length;

  const enterArena = () => { dispatch({ type: 'enter' }); window.scrollTo(0, 0); };
  const changeMarket = () => { dispatch({ type: 'leave' }); window.scrollTo(0, 0); };
  const openPosition = direction => {
    if (!validAmount) return;
    dispatch({ type: 'open', direction, now: Date.now() });
    setNotice(`${state.token} ${direction.toUpperCase()} opened at ${price(currentPrice)} · ${time(state.duration * 60)} remaining`);
  };
  const previewSettlement = position => {
    if (!isFlashQuoteFresh(state, position.token, Date.now()) || marketError) return;
    setNotice(`${position.token} ${position.direction.toUpperCase()} would settle at ${signedMoney(flashSettlementPnl(position, state.prices[position.token]))} P&L now`);
  };

  return <section className="flash" id="paper-trade" aria-label="Paper Trade">
    {state.phase === 'lobby' && <div className="flash-page-head">
      <div className="flash-page-head-inner">
        <div><h1>Paper trade</h1><p>Practice with simulated money. Nothing here touches real funds.</p></div>
        <div className="flash-paper-balance"><small>Paper balance</small><b>{money(state.balance)}</b></div>
      </div>
      <div className="flash-tabs" role="tablist" aria-label="Paper trade modes">
        <button type="button" role="tab" id="flash-solo-tab" aria-selected="true" aria-controls="flash-solo-panel" className="current">Solo</button>
        <button type="button" role="tab" id="flash-basket-tab" aria-selected="false" disabled>Basket <Badge variant="secondary">Coming soon</Badge></button>
      </div>
    </div>}

    <div id="flash-solo-panel" role={state.phase === 'lobby' ? 'tabpanel' : 'region'} aria-labelledby={state.phase === 'lobby' ? 'flash-solo-tab' : undefined} aria-label={state.phase === 'arena' ? `${token.id} paper trade` : undefined}>
        {state.phase === 'lobby' ? <section className="flash-lobby" aria-label="Choose a market">
          <h2>Solo: call the next 5 or 15 minutes</h2>
          <p className="flash-intro">Pick a coin and a timeframe, then predict up or down. Every call has a stop loss.</p>
          <div className="flash-section"><span className="flash-label">Token</span><div className="flash-token-grid">
            {FLASH_TOKENS.map(item => {
              const itemPrice = state.prices[item.id];
              return <button type="button" key={item.id} className={`flash-token ${state.token === item.id ? 'selected' : ''}`} aria-pressed={state.token === item.id} onClick={() => dispatch({ type: 'select-token', token: item.id })}>
                <span className="flash-token-top"><span className="flash-token-symbol">{item.symbol}</span><span><b>{item.id}</b><small>{item.name}</small></span></span>
                <strong>{price(itemPrice)}</strong><span className={`flash-change ${isFlashQuoteFresh(state, item.id, now) && !marketError ? 'up' : ''}`}>{isFlashQuoteFresh(state, item.id, now) && !marketError ? '● LIVE · BINANCE' : 'WAITING FOR PRICE'}</span>
              </button>;
            })}
          </div></div>
          <div className="flash-section"><span className="flash-label">Duration</span><div className="flash-duration-grid">
            {[5, 15].map(duration => <button type="button" key={duration} className={state.duration === duration ? 'selected' : ''} aria-pressed={state.duration === duration} onClick={() => dispatch({ type: 'select-duration', duration })}><b>{duration}</b><small>MINUTES</small></button>)}
          </div></div>
          <div className="flash-stats"><div><strong>{money(state.balance)}</strong><span>PAPER BALANCE</span></div><div><strong>{time(state.duration * 60)}</strong><span>DURATION</span></div><div><strong>Built-in</strong><span>STOP LOSS</span></div></div>
          <button type="button" className="flash-enter" onClick={enterArena}>ENTER ARENA — {state.token} {state.duration}MIN →</button>
          <small className="flash-demo-note">Live Binance Spot prices · Paper orders only</small>
        </section> : <div className="flash-arena">
          <div className="flash-arena-head"><div><span className="flash-label">Paper balance</span><strong>{money(state.balance)}</strong></div><div className="flash-head-actions"><button type="button" className="flash-ghost-btn" onClick={changeMarket}>‹ CHANGE MARKET</button><span className="flash-demo-tag">PAPER · BINANCE SPOT PRICES</span></div></div>
          <div className="flash-arena-body">
            <div className="flash-market-strip"><div className="flash-market-identity"><span>{token.symbol}</span><div><strong>{token.id} / USDT</strong><small>{token.name}</small></div></div><div className="flash-market-meta"><div><small>DURATION</small><b>{state.duration} min</b></div><div><small>PRICE</small><b>{price(currentPrice)}</b></div></div></div>
            <div className="flash-market-notice" role="status">{quoteFresh ? '● Live Binance Spot price' : `● Price unavailable or stale. Trading paused.${marketError ? ` ${marketError}` : ''}`}{historyError ? ` · Chart: ${historyError}` : ''}</div>
            <div className="flash-arena-grid"><div>
              <div className="flash-chart-card"><div className="flash-chart-top"><div><span className="flash-chart-kicker">{token.symbol} {token.name} / USDT</span><div className="flash-quote"><strong>{price(currentPrice)}</strong><span className={move >= 0 ? 'up' : 'down'}>{history.length > 1 ? `${move >= 0 ? '▲' : '▼'}${Math.abs(move).toFixed(2)}%` : '—'}</span></div></div><div className="flash-signal-summary"><span className="flash-label">MARKET SIGNALS</span><div className="flash-pips">{signals.map(signal => <span key={signal.name} className={signal.up ? 'up' : 'down'}>{signal.up ? '▲' : '▼'}</span>)}</div><small className={upSignals > downSignals ? 'up' : 'down'}>{signals.length ? upSignals > downSignals ? `${upSignals}/5 say UP` : downSignals > upSignals ? `${downSignals}/5 say DOWN` : 'signals mixed' : 'Loading history'}</small></div></div><FlashChart data={history} position={currentPosition} /></div>
              <div className="flash-signal-grid">{signals.map(signal => <div className="flash-signal-card" key={signal.name}><small>{signal.name}</small><b className={signal.up ? 'up' : 'down'}>{signal.up ? '▲' : '▼'}</b><span>{signal.detail}</span></div>)}</div>
              {state.positions.length > 0 && <section className="flash-positions"><h2>Your positions · {openCount} open</h2><div className="flash-position-list">{state.positions.map(position => {
                const outcome = position.settled ? position.result : flashPositionPnl(position, state.prices[position.token]);
                const positionToken = FLASH_TOKENS.find(item => item.id === position.token);
                return <article className={`flash-position-card ${position.settled ? '' : `active-${position.direction}`}`} key={position.id}><div className="flash-position-head"><div><strong>{positionToken.symbol} {position.token} · {position.direction.toUpperCase()}</strong><small>{money(position.amount)} · SL {position.stop}% · {position.duration}min</small></div><div className={`flash-position-status ${outcome >= 0 ? 'up' : 'down'}`}><small>{position.settled ? position.reason === 'stop' ? 'STOP LOSS' : position.reason === 'time' ? 'SETTLED' : 'CLOSED EARLY' : position.seconds <= 0 ? 'AWAITING PRICE' : `${time(position.seconds)} LEFT`}</small>{signedMoney(outcome)}</div></div><div className="flash-position-bottom"><div className="flash-position-metrics"><div><small>ENTRY</small><b>{price(position.entryPrice)}</b></div><div><small>{position.settled ? 'EXIT' : 'CURRENT'}</small><b>{price(position.settled ? position.exitPrice : state.prices[position.token])}</b></div><div><small>P&L</small><b className={outcome >= 0 ? 'up' : 'down'}>{signedMoney(outcome)}</b></div></div>{!position.settled && <div className="flash-position-controls"><button type="button" disabled={!isFlashQuoteFresh(state, position.token, now) || !!marketError} onClick={() => dispatch({ type: 'settle', id: position.id, now: Date.now() })}>CLOSE EARLY</button><button type="button" disabled={!isFlashQuoteFresh(state, position.token, now) || !!marketError} onClick={() => previewSettlement(position)}>PREVIEW SETTLEMENT</button></div>}</div></article>;
              })}</div></section>}
            </div><aside className="flash-bet-panel"><div className="flash-duration-line"><span className="flash-label">Duration</span><b>{state.duration} min</b></div>
              <div className="flash-bet-section"><div className="flash-bet-title"><span className="flash-label">Bet amount</span><small>{money(state.balance)} avail</small></div><div className="flash-amounts">{[10, 50, 100, 'MAX'].map(option => {
                const value = option === 'MAX' ? state.balance : option;
                return <button type="button" key={option} className={state.amount === value && !customAmount ? 'selected' : ''} onClick={() => { setCustomAmount(''); dispatch({ type: 'set-amount', amount: value }); }}>{option === 'MAX' ? 'MAX' : `$${option}`}</button>;
              })}</div><label className="flash-custom-amount">CUSTOM $ <input type="number" min="0.5" step="0.5" inputMode="decimal" aria-label="Custom bet amount" placeholder="Enter amount" value={customAmount} onChange={event => { setCustomAmount(event.target.value); dispatch({ type: 'set-amount', amount: Number(event.target.value) }); }} /></label></div>
              <div className="flash-bet-section"><div className="flash-bet-title"><span className="flash-label">Stop loss</span><b>{state.stop}%</b></div><input className="flash-slider" type="range" min="5" max="50" step="5" value={state.stop} aria-label="Stop loss percentage" onChange={event => dispatch({ type: 'set-stop', stop: Number(event.target.value) })} /><div className="flash-range-ends"><span>5% safer</span><span>50% riskier</span></div></div>
              <div className="flash-worst"><span>WORST CASE LOSS</span><b>{money(state.amount * state.stop / 100)}</b></div>
              <div className="flash-info-table"><div><span>SETTLES IN</span><b>{time(state.duration * 60)}</b></div><div><span>SETTLEMENT</span><b>Simulated</b></div><div><span>PROTOCOL FEE</span><b>10% of profit</b></div></div>
              <div className="flash-actions"><button type="button" className="up" disabled={!validAmount} onClick={() => openPosition('up')}><b>↑ WILL GO UP</b><small>higher in {state.duration} mins</small></button><button type="button" className="down" disabled={!validAmount} onClick={() => openPosition('down')}><b>↓ WILL GO DOWN</b><small>lower in {state.duration} mins</small></button></div>
              {!validAmount && <p className="flash-error" role="alert">{!quoteFresh ? 'WAITING FOR LIVE PRICE' : state.amount > state.balance ? 'INSUFFICIENT BALANCE' : 'MINIMUM BET $0.50'}</p>}
            </aside></div>
            <div className="flash-arena-foot"><span>Paper trading only</span><span>Binance Spot prices · No real orders</span></div>
          </div>
        </div>}
      </div>
    {notice && <div className="flash-toast" role="status" aria-live="polite">{notice}</div>}
  </section>;
}
