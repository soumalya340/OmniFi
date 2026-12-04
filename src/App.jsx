import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Copy, RotateCcw, Sun, Moon, Info, AlertTriangle, SlidersHorizontal, Crosshair, Activity } from 'lucide-react';
import { calculateTrade, compareLeverages, DEFAULTS, withBasicScenario } from './calculations.js';
import { PRICE_SOURCES, normalizeAsset, resolveTradePrices } from './priceFeed.js';
import { useLivePrice } from './useLivePrice.js';

const STORAGE_KEY = 'omnifi-perp-calculator-v1';
const PERCENT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

function money(value, digits = 2) {
  if (!Number.isFinite(value)) return '—';
  const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(value));
  return `${value < 0 ? '−' : ''}${amount} USDC`;
}
function signedMoney(value) {
  if (!Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${money(value)}`;
}
function price(value) {
  if (!Number.isFinite(value) || value < 0) return '—';
  const digits = value < 0.0001 ? 10 : value < 1 ? 6 : value < 10 ? 4 : 2;
  return money(value, digits);
}
function number(value, digits = 4) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
}
function percent(value) { return Number.isFinite(value) ? `${PERCENT.format(value)}%` : '—'; }
function tone(value) { return value > 0 ? 'positive' : value < 0 ? 'negative' : ''; }

function readInitial() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const fromUrl = Object.fromEntries(new URLSearchParams(location.search));
    delete fromUrl.scenario;
    const merged = { ...DEFAULTS, ...saved, ...fromUrl };
    merged.side = merged.side === 'long' ? 'long' : 'short';
    merged.symbol = normalizeAsset(merged.symbol || 'SOL') || 'SOL';
    merged.priceMode = merged.priceMode === 'manual' ? 'manual' : 'live';
    merged.entryMode = merged.entryMode === 'live' ? 'live' : 'manual';
    merged.priceSource = PRICE_SOURCES[merged.priceSource] ? merged.priceSource : 'binance';
    return merged;
  } catch { return DEFAULTS; }
}

function Field({ label, name, value, onChange, suffix, hint, error, min, step = 'any' }) {
  const id = `field-${name}`;
  return <div className={`field ${error ? 'field-error' : ''}`}>
    <label htmlFor={id}>{label}</label>
    <div className="input-wrap">
      <input id={id} name={name} type="number" inputMode="decimal" min={min} step={step} value={value} onChange={event => onChange(name, event.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} autoComplete="off" />
      {suffix && <span className="input-suffix" aria-hidden="true">{suffix}</span>}
    </div>
    {error ? <small id={`${id}-error`} className="error-text">{error}</small> : hint ? <small id={`${id}-hint`}>{hint}</small> : null}
  </div>;
}

function Metric({ label, value, detail, className = '' }) {
  return <div className={`metric ${className}`}><span className="metric-label">{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

function PriceLadder({ trade, scenarioPrice }) {
  const points = [
    { label: 'Entry', value: trade.entry, kind: 'entry' },
    { label: 'Current', value: trade.mark, kind: 'mark' },
    { label: 'Liq.', value: trade.liquidation, kind: 'liquidation' },
    scenarioPrice > 0 && { label: 'Scenario', value: scenarioPrice, kind: 'target' },
  ].filter(Boolean);
  const values = points.map(point => point.value);
  const low = Math.max(0, Math.min(...values) * 0.96);
  const high = Math.max(...values) * 1.04;
  const span = high - low || 1;
  const positioned = points.map(point => ({ ...point, left: Math.max(2, Math.min(98, (point.value - low) / span * 100)) }));
  return <div className="ladder-section">
    <div className="section-heading"><span>Price map</span><span>USDC / {trade.direction === 1 ? 'Long' : 'Short'}</span></div>
    <div className={`price-ladder ${trade.direction === 1 ? 'ladder-long' : 'ladder-short'}`} role="img" aria-label={points.map(point => `${point.label} ${price(point.value)}`).join(', ')}>
      <div className="ladder-track" />
      {positioned.map((point, index) => <div key={point.kind} className={`ladder-point ladder-${point.kind} ${index % 2 ? 'below' : 'above'}`} style={{ left: `${point.left}%` }}>
        <span className="ladder-label">{point.label}<b>{number(point.value, point.value < 0.0001 ? 10 : point.value < 1 ? 6 : 2)}</b></span><span className="ladder-tick" />
      </div>)}
    </div>
    <div className="ladder-caption"><span>Lower price</span><span>Higher price</span></div>
  </div>;
}

function App() {
  const [inputs, setInputs] = useState(readInitial);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('omnifi-theme') || 'dark'; } catch { return 'dark'; } });
  const [copied, setCopied] = useState(false);
  const [scenario, setScenario] = useState(() => new URLSearchParams(location.search).get('scenario'));
  const [activeTab, setActiveTab] = useState('overview');
  const needsLivePrice = inputs.entryMode === 'live' || inputs.priceMode === 'live';
  const livePrice = useLivePrice(needsLivePrice, inputs.priceSource, inputs.symbol);
  const effectiveInputs = useMemo(() => withBasicScenario(resolveTradePrices(inputs, livePrice.priceText)), [inputs, livePrice.priceText]);
  const { trade, errors } = useMemo(() => calculateTrade(effectiveInputs), [effectiveInputs]);
  const comparisons = useMemo(() => trade ? compareLeverages(effectiveInputs) : [], [effectiveInputs, trade]);

  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('omnifi-theme', theme); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch {} }, [inputs]);

  const update = (name, value) => setInputs(previous => ({ ...previous, [name]: value }));
  const reset = () => { setInputs({ ...DEFAULTS }); setScenario(null); setActiveTab('overview'); history.replaceState(null, '', location.pathname); };
  const share = async () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams(inputs).toString();
    if (scenario !== null && scenario !== '') url.searchParams.set('scenario', scenario);
    try { await navigator.clipboard.writeText(url.toString()); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { window.prompt('Copy your trade link', url.toString()); }
  };

  const scenarioValue = scenario === null ? trade?.mark : Number(scenario);
  const scenarioResult = scenario !== '' && trade?.atPrice(scenarioValue);
  const scenarioIsLiquidated = !!scenarioResult && (trade.direction === 1 ? scenarioValue <= trade.liquidation : scenarioValue >= trade.liquidation);
  const sliderMin = trade ? Math.min(trade.entry, trade.mark, scenarioResult?.price || trade.mark) * 0.5 : 0;
  const sliderMax = trade ? Math.max(trade.entry, trade.mark, scenarioResult?.price || trade.mark) * 1.5 : 1;
  const scenarioMove = trade && scenarioResult ? (scenarioValue / trade.entry - 1) * 100 : null;
  const warnings = trade ? [
    needsLivePrice && livePrice.status !== 'live' && 'Live price is delayed or disconnected. The last quote may be stale.',
    trade.thresholdReached && 'The selected current price has reached the estimated liquidation level.',
  ].filter(Boolean) : [];

  return <div className="app-shell">
    <header className="topbar"><div className="topbar-inner">
      <div className="brand"><span className="brand-mark"><Activity size={18} strokeWidth={2.4} /></span><span>OMNIFI<span className="brand-slash"> / </span><span className="brand-sub">TOOLS</span></span></div>
      <div className="top-actions"><span className="market-pill"><span className="live-dot" /> PERP WORKSPACE</span><button className="icon-button theme-button" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title="Toggle theme">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button></div>
    </div></header>

    <main className="main-content">
      <section className="hero"><div><div className="eyebrow"><span className="eyebrow-line" /> TRADE INTELLIGENCE <span className="eyebrow-sep">/</span> 001</div><h1>Perp <em>calculator.</em></h1><p>Plan the position. Understand the risk. See your numbers before placing a trade.</p></div><div className="hero-meta"><span>LINEAR / USDC-M</span><span>ISOLATED MARGIN ESTIMATE</span><span>LIVE WEBSOCKET PRICES</span></div></section>

      <div className="workspace-grid">
        <section className="panel ticket-panel" aria-labelledby="ticket-title">
          <div className="panel-title-row"><div><div className="panel-kicker">01 / SETUP</div><h2 id="ticket-title">Trade setup</h2></div><button type="button" className="text-button" onClick={reset}><RotateCcw size={14} /> Reset</button></div>
          <div className="direction-switch" role="group" aria-label="Position direction"><button type="button" className={inputs.side === 'long' ? 'selected long' : ''} aria-pressed={inputs.side === 'long'} onClick={() => update('side', 'long')}><ArrowUpRight size={18} /> Long</button><button type="button" className={inputs.side === 'short' ? 'selected short' : ''} aria-pressed={inputs.side === 'short'} onClick={() => update('side', 'short')}><ArrowDownRight size={18} /> Short</button></div>

          <div className="form-block"><div className="block-heading"><span>POSITION</span><span>01—03</span></div>
            <div className="field-grid"><div className="field"><label htmlFor="symbol">Asset symbol</label><div className="input-wrap"><input id="symbol" type="text" maxLength={10} value={inputs.symbol} onChange={event => update('symbol', normalizeAsset(event.target.value))} autoComplete="off" aria-label="Asset symbol" /><span className="input-suffix">/ USDC</span></div><small>Base asset, such as BTC or SOL.</small></div><Field label="Margin" name="margin" value={inputs.margin} onChange={update} suffix="USDC" error={errors.margin} min="0" /></div>
            <Field label="Leverage" name="leverage" value={inputs.leverage} onChange={update} suffix="×" error={errors.leverage} min="0" />
            <div className="leverage-presets" aria-label="Leverage presets">{[3, 5, 10, 20, 50].map(level => <button key={level} type="button" className={Number(inputs.leverage) === level ? 'active' : ''} onClick={() => update('leverage', String(level))}>{level}×</button>)}</div>
            <p className="margin-explainer"><Info size={14} /> <span><b>Margin is what you put in.</b> {Number(inputs.margin) > 0 && Number(inputs.leverage) > 0 ? `${money(Number(inputs.margin))} at ${number(Number(inputs.leverage), 2)}× controls about ${money(Number(inputs.margin) * Number(inputs.leverage), 0)} of position.` : 'Position size equals margin × leverage.'}</span></p>
          </div>

          <div className="form-block"><div className="block-heading"><span>PRICE LEVELS</span><span>02—03</span></div>
            {needsLivePrice && <div className="live-price-box">
              <div className="live-price-top"><label htmlFor="price-source">Live market source</label><select id="price-source" value={inputs.priceSource} onChange={event => update('priceSource', event.target.value)}><option value="binance">Binance Spot · USDC</option><option value="coinbase">Coinbase Exchange · USDC</option></select></div>
              <div className="live-price-main"><output aria-live="polite">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'}</output><span className={`feed-status feed-${livePrice.status}`}><span className="live-dot" />{livePrice.status === 'live' ? 'LIVE' : livePrice.status === 'stale' ? 'STALE' : livePrice.status === 'unavailable' || livePrice.status === 'invalid' ? 'NO QUOTE' : livePrice.status === 'reconnecting' ? 'RECONNECTING' : 'CONNECTING'}</span></div>
              <p className="feed-detail">{livePrice.error || `${PRICE_SOURCES[inputs.priceSource].name} ${inputs.symbol || 'ASSET'}/${PRICE_SOURCES[inputs.priceSource].quote} last trade${livePrice.receivedAt ? ` · updated ${new Date(livePrice.receivedAt).toLocaleTimeString()}` : ''}.`}</p>
              <p className="feed-note">Spot last trade, not a perp mark price. Live prices require a listed {inputs.symbol || 'asset'}/USDC market.</p>
            </div>}
            <div className="price-control"><div className="price-control-head"><span>Entry price</span><div className="price-mode" role="group" aria-label="Entry price mode"><button type="button" className={inputs.entryMode === 'manual' ? 'active' : ''} aria-pressed={inputs.entryMode === 'manual'} onClick={() => update('entryMode', 'manual')}>Manual</button><button type="button" className={inputs.entryMode === 'live' ? 'active' : ''} aria-pressed={inputs.entryMode === 'live'} onClick={() => update('entryMode', 'live')}>Use live</button></div></div>
              {inputs.entryMode === 'manual' ? <Field label="Your entry" name="entry" value={inputs.entry} onChange={update} suffix="USDC" error={errors.entry} min="0" /> : <><div className="selected-live-price">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'} <span>Live entry reference</span></div><small className="price-control-note">For an existing position, enter your actual fill price manually.</small></>}
            </div>
            <div className="price-control"><div className="price-control-head"><span>Current / test price</span><div className="price-mode" role="group" aria-label="Current price mode"><button type="button" className={inputs.priceMode === 'live' ? 'active' : ''} aria-pressed={inputs.priceMode === 'live'} onClick={() => update('priceMode', 'live')}>Live</button><button type="button" className={inputs.priceMode === 'manual' ? 'active' : ''} aria-pressed={inputs.priceMode === 'manual'} onClick={() => update('priceMode', 'manual')}>Set price</button></div></div>
              {inputs.priceMode === 'manual' ? <Field label="Price to test" name="mark" value={inputs.mark} onChange={update} suffix="USDC" error={errors.mark} min="0" hint="See how this price affects the position." /> : <div className="selected-live-price">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'} <span>Live current reference</span></div>}
            </div>
          </div>

          <details className="assumptions disabled-section"><summary><span><SlidersHorizontal size={16} /> Advanced controls <span className="coming-soon">COMING LATER</span></span><span className="details-chevron">⌄</span></summary><div className="assumptions-body"><p>Take profit, stop loss, and trading costs are kept for a future update. They do not affect the current P&L.</p><fieldset disabled><div className="field-grid"><Field label="Take profit" name="target" value={inputs.target} onChange={update} suffix="USDC" min="0" /><Field label="Stop loss" name="stop" value={inputs.stop} onChange={update} suffix="USDC" min="0" /><Field label="Maintenance margin" name="maintenance" value={inputs.maintenance} onChange={update} suffix="%" min="0" /><Field label="Opening fee" name="openFee" value={inputs.openFee} onChange={update} suffix="%" min="0" /><Field label="Closing fee" name="closeFee" value={inputs.closeFee} onChange={update} suffix="%" min="0" /><Field label="Exit slippage" name="slippage" value={inputs.slippage} onChange={update} suffix="%" min="0" /><Field label="Funding / interval" name="fundingRate" value={inputs.fundingRate} onChange={update} suffix="%" /><Field label="Funding intervals" name="fundingIntervals" value={inputs.fundingIntervals} onChange={update} min="0" step="1" /></div></fieldset></div></details>
        </section>

        <section className="panel result-panel" aria-labelledby="result-title">
          <div className="panel-title-row result-header"><div><div className="panel-kicker">02 / TRADE ESTIMATE</div><h2 id="result-title">Position outlook</h2></div><span className="result-symbol">{inputs.symbol || 'ASSET'}<span> / USDC</span></span></div>
          {!trade ? <div className="empty-result"><Crosshair size={30} /><h3>{needsLivePrice && !livePrice.price ? 'Waiting for a market quote' : 'Enter a valid setup'}</h3><p>{needsLivePrice && !livePrice.price ? (livePrice.error || 'The calculator will update when a price arrives. You can also switch both price fields to manual.') : 'Margin, leverage, entry, and current price are needed to calculate the position.'}</p>{needsLivePrice && !livePrice.price && <button type="button" className="share-button" onClick={() => setInputs(previous => ({ ...previous, entryMode: 'manual', priceMode: 'manual' }))}>Use manual prices</button>}</div> : <>
            <div className="hero-result"><div className="result-topline"><span>P&L AT SCENARIO PRICE</span><span>{inputs.side.toUpperCase()} · {number(trade.leverage, 2)}×</span></div><div className={`result-amount ${scenarioResult && !scenarioIsLiquidated ? tone(scenarioResult.gross) : ''}`}>{scenarioIsLiquidated ? 'Liquidated' : scenarioResult ? signedMoney(scenarioResult.gross) : '—'}</div><div className="result-footline"><span>{scenarioIsLiquidated ? 'Estimated liquidation occurs first' : scenarioResult ? `${percent(scenarioResult.roe)} return on your margin` : 'Choose a scenario price'}</span><span>Before trading costs</span></div></div>
            <div className="slider-card"><div className="slider-heading"><span>MOVE THE PRICE</span><span>{scenarioMove === null ? '—' : `${scenarioMove > 0 ? '+' : ''}${percent(scenarioMove)} from entry`}</span></div><Field label="Scenario price" name="scenario" value={scenario === null ? String(trade.mark) : scenario} onChange={(_, value) => setScenario(value)} suffix="USDC" min="0" error={scenario !== null && !scenarioResult ? 'Enter a price above zero.' : undefined} /><input className="price-slider" type="range" min={sliderMin} max={sliderMax} step="any" value={scenarioResult ? scenarioValue : trade.mark} onChange={event => setScenario(event.target.value)} aria-label="Scenario price slider" /><div className="slider-range"><span>{price(sliderMin)}</span><span>{price(sliderMax)}</span></div><div className="slider-presets">{[-20, -10, 0, 10, 20].map(move => <button key={move} type="button" onClick={() => setScenario(String(trade.entry * (1 + move / 100)))}>{move > 0 ? '+' : ''}{move}%</button>)}</div></div>
            <div className="metric-grid"><Metric label="Margin you put in" value={money(trade.margin)} detail="Your committed funds" /><Metric label="Position size" value={money(trade.notional, 0)} detail={`${number(trade.quantity, 5)} ${inputs.symbol || 'units'}`} /><Metric label="Liquidation estimate" value={price(trade.liquidation)} detail={trade.thresholdReached ? 'Current price reached level' : `${percent(trade.distancePercent)} from current`} className="emphasis" /><Metric label="P&L at current price" value={trade.thresholdReached ? 'Liq. first' : signedMoney(trade.current.gross)} detail={trade.thresholdReached ? 'Estimate only' : `${percent(trade.current.roe)} on margin`} className={trade.thresholdReached ? 'negative' : tone(trade.current.gross)} /><Metric label="Per 1 USDC price move" value={money(trade.quantity)} detail="Position quantity × 1" /><Metric label="Break-even price" value={price(trade.entry)} detail="Before trading costs" /></div>
            <PriceLadder trade={trade} scenarioPrice={scenarioResult?.price} />
            {warnings.length > 0 && <div className="warnings" role="status">{warnings.map(warning => <div key={warning}><AlertTriangle size={15} /><span>{warning}</span></div>)}</div>}
            <div className="result-bottom"><span><Info size={14} /> {needsLivePrice ? 'Spot last trade is a reference; check the perp mark on your exchange.' : 'Liquidation is an estimate; check your exchange.'}</span><button type="button" className="share-button" onClick={share}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy trade link'}</button></div>
          </>}
        </section>
      </div>

      {trade && <>
        <section className="panel analysis-panel" aria-label="Trade analysis"><div className="analysis-tabs" role="tablist" aria-label="Analysis views"><button type="button" role="tab" aria-selected={activeTab === 'overview'} className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}>Your margin</button><button type="button" role="tab" aria-selected={activeTab === 'comparison'} className={activeTab === 'comparison' ? 'active' : ''} onClick={() => setActiveTab('comparison')}>Leverage comparison</button></div>
          {activeTab === 'overview' ? <div className="scenario-content"><div className="scenario-intro"><div><div className="panel-kicker">03 / BREAKDOWN</div><h2>What happens to your margin?</h2><p>The slider above changes the scenario price and these results.</p></div></div><div className="scenario-results"><Metric label="Your margin" value={money(trade.margin)} detail="Funds committed" /><Metric label="Position controlled" value={money(trade.notional, 0)} detail={`${number(trade.leverage, 2)}× leverage`} /><Metric label="Price move" value={scenarioMove === null ? '—' : `${scenarioMove > 0 ? '+' : ''}${percent(scenarioMove)}`} detail="From entry to scenario" /><Metric label="Return on margin" value={scenarioIsLiquidated ? 'Liquidated' : percent(scenarioResult?.roe)} detail={scenarioIsLiquidated ? 'Before scenario exit' : 'Before trading costs'} className={scenarioIsLiquidated ? 'negative' : tone(scenarioResult?.roe)} /></div></div> : <div className="comparison-content"><div className="comparison-intro"><div><div className="panel-kicker">03 / COMPARE</div><h2>Same margin. Different leverage.</h2></div><p>P&L uses the scenario price set by the slider above.</p></div><div className="table-scroll"><table><thead><tr><th>Leverage</th><th>Position</th><th>Liquidation</th><th>Room from current</th><th>Scenario P&L</th><th>Return on margin</th></tr></thead><tbody>{comparisons.map(row => { const outcome = row.atPrice(scenarioValue); const liquidated = row.thresholdReached || (outcome && (row.direction === 1 ? scenarioValue <= row.liquidation : scenarioValue >= row.liquidation)); return <tr key={row.level} className={row.level === trade.leverage ? 'current-row' : ''}><td><span className="leverage-cell">{number(row.level, 2)}× {row.level === trade.leverage && <span>CURRENT</span>}</span></td><td>{money(row.notional, 0)}</td><td>{price(row.liquidation)}</td><td>{row.thresholdReached ? <span className="negative">Reached</span> : percent(row.distancePercent)}</td><td className={liquidated ? 'negative' : tone(outcome?.gross)}>{liquidated ? 'Liq. first' : signedMoney(outcome?.gross)}</td><td className={liquidated ? 'negative' : tone(outcome?.roe)}>{liquidated ? '—' : percent(outcome?.roe)}</td></tr>; })}</tbody></table></div></div>}
        </section>

        <div className="lower-grid"><section className="panel inverse-panel"><div className="panel-kicker">04 / REVERSE CALCULATE</div><h2>Target a liquidation price.</h2><p>Find the leverage that produces an estimated liquidation level at your chosen price.</p><div className="inverse-body"><Field label="Desired liquidation price" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} suffix="USDC" error={errors.desiredLiquidation} min="0" /><div className="inverse-answer"><span>ESTIMATED LEVERAGE</span><strong>{trade.requiredLeverage ? `${number(trade.requiredLeverage, 2)}×` : '—'}</strong><small>{trade.requiredLeverage ? `At ${money(trade.margin)} isolated margin` : 'Choose a price on the liquidation side of entry within 1–200×.'}</small></div></div></section><section className="panel notes-panel"><div className="panel-kicker">05 / METHODOLOGY</div><h2>How the estimate works.</h2><div className="formula-list"><div><span>01</span><p><b>Position</b> = margin × leverage. Quantity = position ÷ entry price.</p></div><div><span>02</span><p><b>P&L</b> = direction × (scenario price − entry price) × quantity. Trading costs are excluded.</p></div><div><span>03</span><p><b>Liquidation</b> assumes isolated margin and 0.5% maintenance. Exchange rules can differ.</p></div></div><div className="source-links"><a href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2" target="_blank" rel="noreferrer">PnL reference ↗</a><a href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process" target="_blank" rel="noreferrer">Liquidation reference ↗</a></div></section></div>
      </>}
      <footer className="footer"><span>OMNIFI / PERP CALCULATOR</span><span>Planning tool · Estimates only · No orders placed</span></footer>
    </main>
  </div>;
}

export default App;
