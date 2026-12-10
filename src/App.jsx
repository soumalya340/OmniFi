import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, Copy, RotateCcw, Sun, Moon, Info, AlertTriangle, SlidersHorizontal, Crosshair, Activity, Menu, X } from 'lucide-react';

const ICON = { size: 16, strokeWidth: 1.5 };
import { calculateTrade, compareLeverages, DEFAULTS, MAX_LEVERAGE, normalizeLeverageInput, withBasicScenario } from './calculations.js';
import { PRICE_SOURCES, normalizeAsset, resolveTradePrices } from './priceFeed.js';
import { useLivePrice } from './useLivePrice.js';
import TradingViewChart from './TradingViewChart.jsx';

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
function priceDigits(value) { return value < 0.0001 ? 10 : value < 1 ? 6 : value < 10 ? 4 : 2; }
function plainPrice(value) {
  if (!Number.isFinite(value) || value < 0) return '—';
  const digits = priceDigits(value);
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}
function editablePrice(value) {
  if (!Number.isFinite(value)) return '';
  const digits = value < 0.0001 ? 10 : value < 1 ? 6 : value < 10 ? 4 : 2;
  return value.toFixed(digits).replace(/\.?0+$/, '');
}
function number(value, digits = 4) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
}
function percent(value) { return Number.isFinite(value) ? `${PERCENT.format(value).replace(/^-/, '−')}%` : '—'; }
// The unit sits smaller and quieter than the figure it measures.
function Amount({ text }) {
  const match = /^(.*) (USDC)$/.exec(text);
  return match ? <>{match[1]}<span className="unit"> {match[2]}</span></> : text;
}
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
    merged.leverage = normalizeLeverageInput(String(merged.leverage)) || DEFAULTS.leverage;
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

function LeverageField({ value, onChange, error }) {
  const current = Number(value);
  const step = amount => onChange('leverage', String(Math.max(1, Math.min(MAX_LEVERAGE, (Number.isInteger(current) ? current : 0) + amount))));
  return <div className={`field ${error ? 'field-error' : ''}`}>
    <label htmlFor="field-leverage">Leverage</label>
    <div className="leverage-stepper">
      <button type="button" aria-label="Decrease leverage" onClick={() => step(-1)} disabled={current <= 1}>−</button>
      <div className="input-wrap"><input id="field-leverage" name="leverage" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={value} aria-invalid={!!error} aria-describedby={error ? 'leverage-error' : 'leverage-hint'} onChange={event => { const next = normalizeLeverageInput(event.target.value); if (next !== null) onChange('leverage', next); }} /><span className="input-suffix" aria-hidden="true">×</span></div>
      <button type="button" aria-label="Increase leverage" onClick={() => step(1)} disabled={current >= MAX_LEVERAGE}>+</button>
    </div>
    {error ? <small id="leverage-error" className="error-text">{error}</small> : <small id="leverage-hint">Whole numbers only · 1–{MAX_LEVERAGE}×</small>}
  </div>;
}

function Metric({ label, value, detail, className = '' }) {
  return <div className={`metric ${className}`}><span className="metric-label">{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

function PriceLadder({ trade, scenarioPrice, scenarioTone }) {
  const points = [
    { label: 'Entry', value: trade.entry, kind: 'entry', side: 'above' },
    { label: 'Current', value: trade.mark, kind: 'mark', side: 'above' },
    { label: 'Liquidation', value: trade.liquidation, kind: 'liquidation', side: 'below' },
    scenarioPrice > 0 && { label: 'Scenario', value: scenarioPrice, kind: 'target', side: 'below' },
  ].filter(Boolean);
  const values = points.map(point => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min || max * 0.05) * 0.12;
  const low = Math.max(0, min - pad);
  const span = max + pad - low || 1;
  const at = value => Math.max(0, Math.min(100, (value - low) / span * 100));
  const positioned = points.map(point => ({ ...point, left: at(point.value), anchor: 'center' }));
  // Two labels on the same side of the rail that would touch are pushed apart, one each way.
  for (const side of ['above', 'below']) {
    const pair = positioned.filter(point => point.side === side).sort((a, b) => a.left - b.left);
    if (pair.length === 2 && pair[1].left - pair[0].left < 18) { pair[0].anchor = 'end'; pair[1].anchor = 'start'; }
  }
  const liquidationAt = at(trade.liquidation);
  const zone = trade.direction === 1 ? { left: 0, width: liquidationAt } : { left: liquidationAt, width: 100 - liquidationAt };
  const move = scenarioPrice > 0 ? { left: Math.min(at(trade.entry), at(scenarioPrice)), width: Math.abs(at(scenarioPrice) - at(trade.entry)) } : null;
  const distance = trade.thresholdReached ? 'Current price is past liquidation' : `Liquidation ${percent(trade.distancePercent)} from current`;
  return <div className="ladder-section">
    <div className="section-heading"><span>Price map</span><span>{distance}</span></div>
    <div className="ladder-scroll">
      <div className={`price-ladder ${scenarioTone ? `tone-${scenarioTone}` : ''}`} role="img" aria-label={points.map(point => `${point.label} ${price(point.value)}`).join(', ')}>
        <div className="ladder-rail">
          <div className="ladder-zone" style={{ left: `${zone.left}%`, width: `${zone.width}%` }} />
          {move && <div className={`ladder-move ${scenarioTone}`} style={{ left: `${move.left}%`, width: `${move.width}%` }} />}
          {positioned.map(point => <div key={point.kind} className={`ladder-point ladder-${point.kind} ${point.side} anchor-${point.anchor}`} style={{ left: `${point.left}%` }}>
            <span className="ladder-tick" /><span className="ladder-label">{point.label}<b>{plainPrice(point.value)}</b></span>
          </div>)}
        </div>
      </div>
    </div>
    <div className="ladder-caption"><span>Lower price</span><span>Higher price</span></div>
  </div>;
}

function App() {
  const [inputs, setInputs] = useState(readInitial);
  const [view, setView] = useState(() => location.hash === '#paper-trade' ? 'paper' : 'risk');
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('omnifi-theme') || 'dark'; } catch { return 'dark'; } });
  const [copied, setCopied] = useState(false);
  const [scenario, setScenario] = useState(() => new URLSearchParams(location.search).get('scenario'));
  const [activeTab, setActiveTab] = useState('overview');
  const needsLivePrice = inputs.entryMode === 'live' || inputs.priceMode === 'live';
  const livePrice = useLivePrice(view === 'risk' && needsLivePrice, inputs.priceSource, inputs.symbol);
  const effectiveInputs = useMemo(() => withBasicScenario(resolveTradePrices(inputs, livePrice.priceText)), [inputs, livePrice.priceText]);
  const { trade, errors } = useMemo(() => calculateTrade(effectiveInputs), [effectiveInputs]);
  const comparisons = useMemo(() => trade ? compareLeverages(effectiveInputs) : [], [effectiveInputs, trade]);

  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('omnifi-theme', theme); } catch {} }, [theme]);
  useEffect(() => { document.title = `${view === 'paper' ? 'Paper Trade' : 'Risk Calc'} | OmniFi`; }, [view]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch {} }, [inputs]);
  useEffect(() => {
    const syncView = () => setView(location.hash === '#paper-trade' ? 'paper' : 'risk');
    window.addEventListener('hashchange', syncView);
    window.addEventListener('popstate', syncView);
    return () => { window.removeEventListener('hashchange', syncView); window.removeEventListener('popstate', syncView); };
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = event => { if (event.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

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
      <div className="brand"><span className="brand-mark"><Activity size={18} strokeWidth={1.75} aria-hidden="true" /></span><span>OmniFi<span className="brand-slash"> / </span><span className="brand-sub">{view === 'paper' ? 'Paper Trade' : 'Risk Calc'}</span></span></div>
      <div className="top-actions"><div className="menu-wrap"><button className="icon-button menu-button" type="button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="main-menu" onClick={() => setMenuOpen(open => !open)}>{menuOpen ? <X {...ICON} /> : <Menu {...ICON} />}</button><nav id="main-menu" className="section-menu" aria-label="Sections" hidden={!menuOpen}><a href="#risk-calc" className={view === 'risk' ? 'active' : ''} aria-current={view === 'risk' ? 'page' : undefined} onClick={() => { setView('risk'); setMenuOpen(false); window.scrollTo(0, 0); }}>Risk Calc</a><a href="#paper-trade" className={view === 'paper' ? 'active' : ''} aria-current={view === 'paper' ? 'page' : undefined} onClick={() => { setView('paper'); setMenuOpen(false); window.scrollTo(0, 0); }}>Paper Trade</a></nav></div><button className="icon-button theme-button" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title="Toggle theme">{theme === 'dark' ? <Sun {...ICON} /> : <Moon {...ICON} />}</button></div>
    </div></header>

    <main className="main-content">
      {view === 'paper' ? <section className="paper-placeholder" id="paper-trade" aria-labelledby="paper-placeholder-title"><h1 id="paper-placeholder-title">Coming soon</h1></section> : <>
      <section className="hero" id="risk-calc"><div><h1>Plan your perp position</h1><p>Set your trade, move the price, and see how your margin changes</p></div></section>

      <TradingViewChart asset={inputs.symbol} source={inputs.priceSource} theme={theme} onSourceChange={value => update('priceSource', value)} />

      <div className="workspace-grid">
        <section className="panel ticket-panel" aria-labelledby="ticket-title">
          <div className="panel-title-row"><div><div className="panel-kicker">Your position</div><h2 id="ticket-title">Trade setup</h2></div><button type="button" className="text-button" onClick={reset}><RotateCcw {...ICON} /> Reset</button></div>
          <div className="direction-switch" role="group" aria-label="Position direction"><button type="button" className={inputs.side === 'long' ? 'selected long' : ''} aria-pressed={inputs.side === 'long'} onClick={() => update('side', 'long')}><ArrowUpRight {...ICON} /> Long</button><button type="button" className={inputs.side === 'short' ? 'selected short' : ''} aria-pressed={inputs.side === 'short'} onClick={() => update('side', 'short')}><ArrowDownRight {...ICON} /> Short</button></div>

          <div className="form-block"><div className="block-heading"><span>Position</span></div>
            <div className="field-grid"><div className="field"><label htmlFor="symbol">Asset symbol</label><div className="input-wrap"><input id="symbol" type="text" maxLength={10} value={inputs.symbol} onChange={event => update('symbol', normalizeAsset(event.target.value))} autoComplete="off" aria-label="Asset symbol" /><span className="input-suffix">/ USDC</span></div><small>Base asset, such as BTC or SOL</small></div><Field label="Margin" name="margin" value={inputs.margin} onChange={update} suffix="USDC" error={errors.margin} min="0" /></div>
            <LeverageField value={inputs.leverage} onChange={update} error={errors.leverage} />
            <p className="margin-explainer"><Info {...ICON} /> <span><b>Margin is what you put in.</b> {Number(inputs.margin) > 0 && Number(inputs.leverage) > 0 ? `${money(Number(inputs.margin))} at ${number(Number(inputs.leverage), 2)}× controls about ${money(Number(inputs.margin) * Number(inputs.leverage), 0)} of position.` : 'Position size equals margin × leverage.'}</span></p>
          </div>

          <div className="form-block"><div className="block-heading"><span>Price levels</span></div>
            {needsLivePrice && <div className="live-price-box">
              <div className="live-price-top"><label htmlFor="price-source">Live market source</label><select id="price-source" value={inputs.priceSource} onChange={event => update('priceSource', event.target.value)}><option value="binance">Binance Spot · USDC</option><option value="coinbase">Coinbase Exchange · USDC</option></select></div>
              <div className="live-price-main"><output aria-live="polite">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'}</output><span className={`feed-status feed-${livePrice.status}`}><span className="live-dot" />{livePrice.status === 'live' ? 'Live' : livePrice.status === 'stale' ? 'Stale' : livePrice.status === 'unavailable' || livePrice.status === 'invalid' ? 'No quote' : livePrice.status === 'reconnecting' ? 'Reconnecting' : 'Connecting'}</span></div>
              <p className="feed-detail">{livePrice.error || `${PRICE_SOURCES[inputs.priceSource].name} ${inputs.symbol || 'ASSET'}/${PRICE_SOURCES[inputs.priceSource].quote} last trade${livePrice.receivedAt ? ` · updated ${new Date(livePrice.receivedAt).toLocaleTimeString()}` : ''}`}</p>
              <p className="feed-note">Spot last trade, not a perp mark price. Live prices require a listed {inputs.symbol || 'asset'}/USDC market.</p>
            </div>}
            <div className="price-control"><div className="price-control-head"><span>Entry price</span><div className="price-mode" role="group" aria-label="Entry price mode"><button type="button" className={inputs.entryMode === 'manual' ? 'active' : ''} aria-pressed={inputs.entryMode === 'manual'} onClick={() => update('entryMode', 'manual')}>Manual</button><button type="button" className={inputs.entryMode === 'live' ? 'active' : ''} aria-pressed={inputs.entryMode === 'live'} onClick={() => update('entryMode', 'live')}>Use live</button></div></div>
              {inputs.entryMode === 'manual' ? <Field label="Your entry" name="entry" value={inputs.entry} onChange={update} suffix="USDC" error={errors.entry} min="0" /> : <><div className="selected-live-price">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'} <span>Live entry reference</span></div><small className="price-control-note">For an existing position, enter your actual fill price manually.</small></>}
            </div>
            <div className="price-control"><div className="price-control-head"><span>Current / test price</span><div className="price-mode" role="group" aria-label="Current price mode"><button type="button" className={inputs.priceMode === 'live' ? 'active' : ''} aria-pressed={inputs.priceMode === 'live'} onClick={() => update('priceMode', 'live')}>Live</button><button type="button" className={inputs.priceMode === 'manual' ? 'active' : ''} aria-pressed={inputs.priceMode === 'manual'} onClick={() => update('priceMode', 'manual')}>Set price</button></div></div>
              {inputs.priceMode === 'manual' ? <Field label="Price to test" name="mark" value={inputs.mark} onChange={update} suffix="USDC" error={errors.mark} min="0" hint="See how this price affects the position" /> : <div className="selected-live-price">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'} <span>Live current reference</span></div>}
            </div>
          </div>

          <details className="assumptions disabled-section"><summary><span><SlidersHorizontal {...ICON} /> Advanced controls <span className="coming-soon">Coming later</span></span><span className="details-chevron"><ChevronDown {...ICON} /></span></summary><div className="assumptions-body"><p>Take profit, stop loss, and trading costs are kept for a future update. They do not affect the current P&L.</p><fieldset disabled><div className="field-grid"><Field label="Take profit" name="target" value={inputs.target} onChange={update} suffix="USDC" min="0" /><Field label="Stop loss" name="stop" value={inputs.stop} onChange={update} suffix="USDC" min="0" /><Field label="Maintenance margin" name="maintenance" value={inputs.maintenance} onChange={update} suffix="%" min="0" /><Field label="Opening fee" name="openFee" value={inputs.openFee} onChange={update} suffix="%" min="0" /><Field label="Closing fee" name="closeFee" value={inputs.closeFee} onChange={update} suffix="%" min="0" /><Field label="Exit slippage" name="slippage" value={inputs.slippage} onChange={update} suffix="%" min="0" /><Field label="Funding / interval" name="fundingRate" value={inputs.fundingRate} onChange={update} suffix="%" /><Field label="Funding intervals" name="fundingIntervals" value={inputs.fundingIntervals} onChange={update} min="0" step="1" /></div></fieldset></div></details>
        </section>

        <section className="panel result-panel" aria-labelledby="result-title">
          <div className="panel-title-row result-header"><div><div className="panel-kicker">Live estimate</div><h2 id="result-title">Position outlook</h2></div><span className="result-symbol">{inputs.symbol || 'ASSET'}<span> / USDC</span></span></div>
          {!trade ? <div className="empty-result"><Crosshair size={24} strokeWidth={1.5} /><h3>{needsLivePrice && !livePrice.price ? 'Waiting for a market quote' : 'Enter a valid setup'}</h3><p>{needsLivePrice && !livePrice.price ? (livePrice.error || 'The calculator will update when a price arrives. You can also switch both price fields to manual.') : 'Margin, leverage, entry, and current price are needed to calculate the position.'}</p>{needsLivePrice && !livePrice.price && <button type="button" className="share-button" onClick={() => setInputs(previous => ({ ...previous, entryMode: 'manual', priceMode: 'manual' }))}>Use manual prices</button>}</div> : <>
            <div className={`hero-result ${scenarioIsLiquidated || scenarioResult?.gross < 0 ? 'loss' : scenarioResult?.gross > 0 ? 'gain' : 'neutral'}`}><div className="result-topline"><span>P&L at scenario price</span><span>{inputs.side === 'long' ? 'Long' : 'Short'} · {number(trade.leverage, 2)}×</span></div><div className={`result-amount ${scenarioIsLiquidated ? 'is-word' : scenarioResult ? tone(scenarioResult.gross) : ''}`}>{scenarioIsLiquidated ? 'Liquidated' : scenarioResult ? <Amount text={signedMoney(scenarioResult.gross)} /> : '—'}</div><div className="result-footline"><span>{scenarioIsLiquidated ? 'Estimated liquidation occurs first' : scenarioResult ? `${percent(scenarioResult.roe)} return on your margin` : 'Choose a scenario price'}</span><span>Before trading costs</span></div></div>
            <div className="slider-card"><div className="slider-heading"><span>Explore a price move</span><span>{scenarioMove === null ? '—' : `${scenarioMove > 0 ? '+' : ''}${percent(scenarioMove)} from entry`}</span></div><Field label="Scenario price" name="scenario" value={scenario === null ? editablePrice(trade.mark) : scenario} onChange={(_, value) => setScenario(value)} suffix="USDC" min="0" error={scenario !== null && !scenarioResult ? 'Enter a price above zero' : undefined} /><input className="price-slider" type="range" min={sliderMin} max={sliderMax} step="any" value={scenarioResult ? scenarioValue : trade.mark} onChange={event => setScenario(editablePrice(Number(event.target.value)))} aria-label="Scenario price slider" /><div className="slider-range"><span>{price(sliderMin)}</span><span>{price(sliderMax)}</span></div><div className="slider-presets">{[-20, -10, 0, 10, 20].map(move => <button key={move} type="button" onClick={() => setScenario(editablePrice(trade.entry * (1 + move / 100)))}>{move > 0 ? '+' : move < 0 ? '−' : ''}{Math.abs(move)}%</button>)}</div></div>
            <div className="metric-grid"><Metric label="Margin you put in" value={money(trade.margin)} detail="Your committed funds" /><Metric label="Position size" value={money(trade.notional, 0)} detail={`${number(trade.quantity, 5)} ${inputs.symbol || 'units'}`} /><Metric label="Liquidation estimate" value={price(trade.liquidation)} detail={trade.thresholdReached ? 'Current price reached level' : `${percent(trade.distancePercent)} from current`} className="liq" /><Metric label="P&L at current price" value={trade.thresholdReached ? 'Liq. first' : signedMoney(trade.current.gross)} detail={trade.thresholdReached ? 'Estimate only' : `${percent(trade.current.roe)} on margin`} className={trade.thresholdReached ? 'negative' : tone(trade.current.gross)} /><Metric label="Per 1 USDC price move" value={money(trade.quantity)} detail="Position quantity × 1" /><Metric label="Break-even price" value={price(trade.entry)} detail="Before trading costs" /></div>
            <PriceLadder trade={trade} scenarioPrice={scenarioResult?.price} scenarioTone={scenarioIsLiquidated ? 'negative' : tone(scenarioResult?.gross)} />
            {warnings.length > 0 && <div className="warnings" role="status">{warnings.map(warning => <div key={warning}><AlertTriangle {...ICON} /><span>{warning}</span></div>)}</div>}
            <div className="result-bottom"><span><Info {...ICON} /> {needsLivePrice ? 'Spot last trade is a reference; check the perp mark on your exchange.' : 'Liquidation is an estimate; check your exchange.'}</span><button type="button" className="share-button" onClick={share}>{copied ? <Check {...ICON} /> : <Copy {...ICON} />}{copied ? 'Copied' : 'Copy trade link'}</button></div>
          </>}
        </section>
      </div>

      {trade && <>
        <section className="panel analysis-panel" aria-label="Trade analysis"><div className="analysis-tabs" role="tablist" aria-label="Analysis views"><button type="button" role="tab" aria-selected={activeTab === 'overview'} className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}>Your margin</button><button type="button" role="tab" aria-selected={activeTab === 'comparison'} className={activeTab === 'comparison' ? 'active' : ''} onClick={() => setActiveTab('comparison')}>Leverage comparison</button></div>
          {activeTab === 'overview' ? <div className="scenario-content"><div className="scenario-intro"><div><h2>What happens to your margin?</h2><p>The slider above changes the scenario price and these results.</p></div></div><div className="scenario-results"><Metric label="Your margin" value={money(trade.margin)} detail="Funds committed" /><Metric label="Position controlled" value={money(trade.notional, 0)} detail={`${number(trade.leverage, 2)}× leverage`} /><Metric label="Price move" value={scenarioMove === null ? '—' : `${scenarioMove > 0 ? '+' : ''}${percent(scenarioMove)}`} detail="From entry to scenario" /><Metric label="Return on margin" value={scenarioIsLiquidated ? 'Liquidated' : percent(scenarioResult?.roe)} detail={scenarioIsLiquidated ? 'Before scenario exit' : 'Before trading costs'} className={scenarioIsLiquidated ? 'negative' : tone(scenarioResult?.roe)} /></div></div> : <div className="comparison-content"><div className="comparison-intro"><div><h2>Same margin, different leverage</h2></div><p>P&L uses the scenario price set by the slider above.</p></div><div className="table-scroll"><table><thead><tr><th>Leverage</th><th>Position</th><th>Liquidation</th><th>Room from current</th><th>Scenario P&L</th><th>Return on margin</th></tr></thead><tbody>{comparisons.map(row => { const outcome = row.atPrice(scenarioValue); const liquidated = row.thresholdReached || (outcome && (row.direction === 1 ? scenarioValue <= row.liquidation : scenarioValue >= row.liquidation)); return <tr key={row.level} className={row.level === trade.leverage ? 'current-row' : ''}><td><span className="leverage-cell">{number(row.level, 2)}× {row.level === trade.leverage && <span>Current</span>}</span></td><td>{money(row.notional, 0)}</td><td className="liq-cell">{price(row.liquidation)}</td><td>{row.thresholdReached ? <span className="negative">Reached</span> : percent(row.distancePercent)}</td><td className={liquidated ? 'negative' : tone(outcome?.gross)}>{liquidated ? 'Liq. first' : signedMoney(outcome?.gross)}</td><td className={liquidated ? 'negative' : tone(outcome?.roe)}>{liquidated ? '—' : percent(outcome?.roe)}</td></tr>; })}</tbody></table></div></div>}
        </section>

        <div className="lower-grid"><section className="panel inverse-panel"><h2>Target a liquidation price</h2><p>Find the leverage that produces an estimated liquidation level at your chosen price.</p><div className="inverse-body"><Field label="Desired liquidation price" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} suffix="USDC" error={errors.desiredLiquidation} min="0" /><div className="inverse-answer"><span>Estimated leverage</span><strong>{trade.requiredLeverage ? `${Math.floor(trade.requiredLeverage)}×` : '—'}</strong><small>{trade.requiredLeverage ? `Rounded down · ${money(trade.margin)} margin` : 'Choose a price on the liquidation side of entry within 1–250×.'}</small></div></div></section><section className="panel notes-panel"><h2>How it works</h2><div className="formula-list"><div><p><b>Position</b> = margin × leverage. Quantity = position ÷ entry price.</p></div><div><p><b>P&L</b> = direction × (scenario price − entry price) × quantity. Trading costs are excluded.</p></div><div><p><b>Liquidation</b> assumes isolated margin and 0.5% maintenance. Exchange rules can differ.</p></div></div><div className="source-links"><a href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2" target="_blank" rel="noreferrer">P&L reference <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" /></a><a href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process" target="_blank" rel="noreferrer">Liquidation reference <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" /></a></div></section></div>
      </>}
      </>}
      <footer className="footer"><span>OmniFi / {view === 'paper' ? 'Paper Trade' : 'Risk Calc'}</span><span>Planning tool · Estimates only · No orders placed</span></footer>
    </main>
  </div>;
}

export default App;
