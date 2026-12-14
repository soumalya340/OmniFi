import { useEffect, useReducer, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { ExternalLink } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { TradingViewEmbed } from './TradingViewChart.jsx';
import { tradingViewChartUrl, tradingViewSymbol } from './tradingView.js';
import { FLASH_LEVERAGE_MAX, FLASH_LEVERAGE_MIN, FLASH_TOKENS, MAX_PAPER_AMOUNT, createFlashState, flashPositionPnl, flashReducer, flashSettlementPnl, isFlashQuoteFresh } from './flashTrade.js';
import { fetchFlashCandles, fetchFlashQuotes } from './flashMarket.js';
import './flashTrade.css';

const money = value => `${value < 0 ? '−' : ''}$${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const price = value => Number.isFinite(value) ? `$${value < .00001 ? value.toFixed(8) : value < .001 ? value.toFixed(6) : value < 1 ? value.toFixed(4) : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';
const time = value => {
  const seconds = Math.max(0, value);
  const pad = number => String(number).padStart(2, '0');
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds % 3600 / 60))}:${pad(seconds % 60)}` : `${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
};
const DURATIONS = [5, 15, 30, 60];
const durationLabel = minutes => minutes === 60 ? '1 hour' : `${minutes} min`;
const signedMoney = value => `${value >= 0 ? '+' : ''}${money(value)}`;

function CoinGeckoAttribution() {
  return <a className="flash-attribution" href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer">Data by CoinGecko API<ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span></a>;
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
    { name: 'Price', up: move >= 0, detail: `${Math.abs(move).toFixed(2)}% ${move >= 0 ? 'up' : 'down'}` },
    { name: 'Trend', up: momentum, detail: momentum ? 'Rising' : 'Falling' },
    { name: 'Average', up: latest >= average, detail: latest >= average ? 'Above avg' : 'Below avg' },
    { name: 'Long move', up: longMove, detail: longMove ? 'Rising' : 'Falling' },
    { name: 'Short move', up: shortMove, detail: shortMove ? 'Rising' : 'Falling' },
  ];
}

export default function FlashTrade({ theme = 'dark' }) {
  const [state, dispatch] = useReducer(flashReducer, undefined, createFlashState);
  const [amountText, setAmountText] = useState('50');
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
        quotes.forEach(quote => dispatch({ type: 'quote', ...quote }));
        setMarketError('');
      } catch (error) {
        if (!closed) setMarketError(error.message || 'Market quotes unavailable');
      } finally {
        if (!closed) timer = window.setTimeout(poll, 30_000);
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
    const timer = window.setInterval(load, 5 * 60_000);
    return () => { closed = true; window.clearInterval(timer); };
  }, [state.token]);
  useEffect(() => {
    const latest = state.positions.find(position => position.settled && !settledIds.current.has(position.id));
    if (latest) setNotice(`${latest.token} ${latest.direction} ${latest.reason === 'stop' ? 'hit stop loss' : latest.reason === 'take-profit' ? 'hit take profit' : 'settled'}, ${signedMoney(latest.result)} P&L`);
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
  const chartSymbol = tradingViewSymbol('binance', token.id, 'USDT');
  const chartUrl = tradingViewChartUrl(chartSymbol);
  const signals = getSignals(history);
  const upSignals = signals.filter(signal => signal.up).length;
  const quoteFresh = isFlashQuoteFresh(state, state.token, now) && !marketError;
  const maxAmount = Math.min(state.balance, MAX_PAPER_AMOUNT);
  const validAmount = quoteFresh && state.amount >= .5 && state.amount <= maxAmount;
  const openCount = state.positions.filter(position => !position.settled).length;

  const enterArena = () => { dispatch({ type: 'enter' }); window.scrollTo(0, 0); };
  const changeMarket = () => { dispatch({ type: 'leave' }); window.scrollTo(0, 0); };
  const openPosition = direction => {
    if (!validAmount) return;
    dispatch({ type: 'open', direction, now: Date.now() });
    setNotice(`${state.token} ${direction} opened at ${price(currentPrice)} with ${state.leverage}x leverage, ${time(state.duration * 60)} remaining`);
  };
  const previewSettlement = position => {
    if (!isFlashQuoteFresh(state, position.token, Date.now()) || marketError) return;
    setNotice(`${position.token} ${position.direction} would settle at ${signedMoney(flashSettlementPnl(position, state.prices[position.token]))} P&L now`);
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
          <h2>Solo: call the next 5 minutes to 1 hour</h2>
          <p className="flash-intro">Pick a coin and a timeframe, then choose leverage, stop loss, and take profit.</p>
          <div className="flash-section"><span className="flash-label">Token</span><div className="flash-token-grid">
            {FLASH_TOKENS.map(item => {
              const itemPrice = state.prices[item.id];
              return <button type="button" key={item.id} className={`flash-token ${state.token === item.id ? 'selected' : ''}`} aria-pressed={state.token === item.id} onClick={() => dispatch({ type: 'select-token', token: item.id })}>
                <span className="flash-token-top"><b>{item.id}</b><small>{item.name}</small></span>
                <strong>{price(itemPrice)}</strong><span className={`flash-change ${isFlashQuoteFresh(state, item.id, now) && !marketError ? 'is-live' : ''}`}>{isFlashQuoteFresh(state, item.id, now) && !marketError ? 'Live' : 'Waiting for price'}</span>
              </button>;
            })}
          </div><CoinGeckoAttribution /></div>
          <div className="flash-section"><span className="flash-label">Duration</span><div>
            <ToggleGroup aria-label="Duration" variant="outline" size="lg" spacing={0} className="w-full" value={[String(state.duration)]} onValueChange={next => next[0] && dispatch({ type: 'select-duration', duration: Number(next[0]) })}>
              {DURATIONS.map(duration => <ToggleGroupItem key={duration} value={String(duration)} className="h-11 flex-1">{durationLabel(duration)}</ToggleGroupItem>)}
            </ToggleGroup>
          </div></div>
          <button type="button" className="flash-enter" onClick={enterArena}>Enter arena with {state.token}, {durationLabel(state.duration)}</button>
          <small className="flash-demo-note">CoinGecko USD prices, paper orders only</small>
        </section> : <div className="flash-arena">
          <div className="flash-arena-head"><div><span className="flash-label">Paper balance</span><strong>{money(state.balance)}</strong></div><button type="button" className="flash-ghost-btn" onClick={changeMarket}>Change market</button></div>
          <div className="flash-arena-body">
            <div className="flash-market-strip"><div className="flash-market-identity"><strong>{token.id} / USD</strong><small>{token.name}</small></div><div className="flash-market-meta"><div><small>Duration</small><b>{durationLabel(state.duration)}</b></div><div><small>Price</small><b>{price(currentPrice)}</b></div></div></div>
            <div className={`flash-market-notice ${quoteFresh ? 'is-live' : 'is-stale'}`} role="status">{quoteFresh ? 'Current CoinGecko USD price' : `Price is stale, calls are paused${marketError ? `: ${marketError}` : ''}`}{historyError ? `. Signals: ${historyError}` : ''} <CoinGeckoAttribution /></div>
            <div className="flash-arena-grid"><div>
              <div className="flash-chart-card">
                <div className="flash-chart-top"><h2>TradingView chart</h2><a href={chartUrl} target="_blank" rel="noopener noreferrer">Full chart <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" /></a></div>
                <TradingViewEmbed symbol={chartSymbol} theme={theme} interval={state.duration <= 15 ? '1' : '5'} className="flash-tradingview-stage" />
                <div className="flash-chart-source"><span>Binance spot chart. Paper calls and signals use CoinGecko USD prices, which may differ.</span></div>
              </div>
              <section className="flash-signals" aria-label="Market signals">
                <div className="flash-signals-head"><h2>Market signals</h2><span>{signals.length ? `${upSignals} of ${signals.length} point up` : 'Loading history'}</span></div>
                <div className="flash-signal-grid">{signals.map(signal => <div className="flash-signal-card" key={signal.name}><small>{signal.name}</small><span className={signal.up ? 'up' : 'down'}>{signal.detail}</span></div>)}</div>
              </section>
              {state.positions.length > 0 && <section className="flash-positions"><div className="flash-signals-head"><h2>Your positions</h2><span>{openCount} open</span></div><div className="flash-position-list">{state.positions.map(position => {
                const outcome = position.settled ? position.result : flashPositionPnl(position, state.prices[position.token]);
                return <article className={`flash-position-card ${position.settled ? 'is-settled' : 'is-open'}`} key={position.id}><div className="flash-position-head"><div><strong>{position.token} <span className={position.direction}>{position.direction === 'up' ? 'Up' : 'Down'}</span></strong><small>{money(position.amount)} margin · {position.leverage || 1}x · Stop {position.stop}% · Take profit {position.takeProfit ?? '—'}% · {durationLabel(position.duration)}</small></div><div className={`flash-position-status ${outcome >= 0 ? 'up' : 'down'}`}><small>{position.settled ? position.reason === 'stop' ? 'Stop loss' : position.reason === 'take-profit' ? 'Take profit' : position.reason === 'time' ? 'Settled' : 'Closed early' : position.seconds <= 0 ? 'Awaiting price' : `${time(position.seconds)} left`}</small>{signedMoney(outcome)}</div></div><div className="flash-position-bottom"><div className="flash-position-metrics"><div><small>Entry</small><b>{price(position.entryPrice)}</b></div><div><small>{position.settled ? 'Exit' : 'Current'}</small><b>{price(position.settled ? position.exitPrice : state.prices[position.token])}</b></div><div><small>P&L</small><b className={outcome >= 0 ? 'up' : 'down'}>{signedMoney(outcome)}</b></div></div>{!position.settled && <div className="flash-position-controls"><button type="button" disabled={!isFlashQuoteFresh(state, position.token, now) || !!marketError} onClick={() => dispatch({ type: 'settle', id: position.id, now: Date.now() })}>Close early</button><button type="button" disabled={!isFlashQuoteFresh(state, position.token, now) || !!marketError} onClick={() => previewSettlement(position)}>Preview settlement</button></div>}</div></article>;
              })}</div></section>}
            </div><aside className="flash-bet-panel"><div className="flash-bet-heading"><h2>Paper call</h2><span>{durationLabel(state.duration)}</span></div>
              <FieldGroup className="flash-ticket-fields">
                <Field className="flash-bet-section">
                  <div className="flash-bet-title"><FieldLabel>Leverage</FieldLabel><b>{state.leverage}x</b></div>
                  <Slider className="flash-slider" min={FLASH_LEVERAGE_MIN} max={FLASH_LEVERAGE_MAX} step={1} value={[state.leverage]} aria-label="Leverage" onValueChange={value => dispatch({ type: 'set-leverage', leverage: Math.round(Array.isArray(value) ? value[0] : value) })} />
                  <div className="flash-range-ends"><span>{FLASH_LEVERAGE_MIN}x</span><span>{FLASH_LEVERAGE_MAX}x</span></div>
                  <small className="flash-exposure">Position exposure {money(state.amount * state.leverage)}</small>
                </Field>
                <Field className="flash-bet-section" data-invalid={state.amount > maxAmount || state.amount < .5}>
                  <div className="flash-bet-title"><FieldLabel htmlFor="flash-margin">Margin amount</FieldLabel></div>
                  <InputGroup className="flash-margin-input">
                    <InputGroupAddon><InputGroupText>$</InputGroupText></InputGroupAddon>
                    <InputGroupInput id="flash-margin" type="number" min="0.5" max={MAX_PAPER_AMOUNT} step="0.5" inputMode="decimal" value={amountText} aria-invalid={state.amount > maxAmount || state.amount < .5} onChange={event => { setAmountText(event.target.value); dispatch({ type: 'set-amount', amount: Number(event.target.value) }); }} />
                    <InputGroupAddon align="inline-end"><InputGroupButton onClick={() => { setAmountText(String(maxAmount)); dispatch({ type: 'set-amount', amount: maxAmount }); }}>Max</InputGroupButton></InputGroupAddon>
                  </InputGroup>
                  <small className="flash-margin-note">{money(maxAmount)} available · $10,000 max</small>
                </Field>
                <Field className="flash-bet-section"><div className="flash-bet-title"><FieldLabel>Stop loss</FieldLabel><b>{state.stop}%</b></div><Slider className="flash-slider" min={5} max={50} step={5} value={[state.stop]} aria-label="Stop loss percentage of margin" onValueChange={value => dispatch({ type: 'set-stop', stop: Array.isArray(value) ? value[0] : value })} /><div className="flash-range-ends"><span>5% of margin</span><span>50% of margin</span></div></Field>
                <Field className="flash-bet-section"><div className="flash-bet-title"><FieldLabel>Take profit</FieldLabel><b>{state.takeProfit}%</b></div><Slider className="flash-slider" min={5} max={100} step={5} value={[state.takeProfit]} aria-label="Take profit percentage of margin" onValueChange={value => dispatch({ type: 'set-take-profit', takeProfit: Array.isArray(value) ? value[0] : value })} /><div className="flash-range-ends"><span>5% of margin</span><span>100% of margin</span></div></Field>
              </FieldGroup>
              <div className="flash-risk-summary"><div><span>Worst case loss</span><b className="down">{money(state.amount * state.stop / 100)}</b></div><div><span>Take profit after fee</span><b className="up">{money(state.amount * state.takeProfit / 100 * .9)}</b></div></div>
              <div className="flash-info-table"><div><span>Settles in</span><b>{time(state.duration * 60)}</b></div><div><span>Settlement</span><b>Simulated</b></div><div><span>Protocol fee</span><b>10% of profit</b></div></div>
              <div className="flash-actions"><button type="button" className="up" disabled={!validAmount} onClick={() => openPosition('up')}><b>Will go up</b><small>Higher in {durationLabel(state.duration)}</small></button><button type="button" className="down" disabled={!validAmount} onClick={() => openPosition('down')}><b>Will go down</b><small>Lower in {durationLabel(state.duration)}</small></button></div>
              {!validAmount && <p className="flash-error" role="alert">{!quoteFresh ? 'Waiting for a current price' : state.amount > MAX_PAPER_AMOUNT ? 'Margin cannot exceed $10,000' : state.amount > state.balance ? 'Margin exceeds paper balance' : 'Minimum margin is $0.50'}</p>}
            </aside></div>
            <div className="flash-arena-foot"><span>Paper trading only</span><span>CoinGecko prices, no real orders</span></div>
          </div>
        </div>}
      </div>
    {notice && <div className="flash-toast" role="status" aria-live="polite">{notice}</div>}
  </section>;
}
