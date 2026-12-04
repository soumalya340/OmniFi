import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Copy, RotateCcw, Sun, Moon, Info, AlertTriangle, SlidersHorizontal, Crosshair, Activity } from 'lucide-react';
import { calculateTrade, compareLeverages, DEFAULTS } from './calculations.js';

const STORAGE_KEY = 'omnifi-perp-calculator-v1';
const PERCENT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

function money(value, digits = 2) {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}
function signedMoney(value) {
  if (!Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${money(value)}`;
}
function price(value) {
  if (!Number.isFinite(value) || value < 0) return '—';
  const digits = value < 1 ? 6 : value < 10 ? 4 : 2;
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
    const merged = { ...DEFAULTS, ...saved, ...fromUrl };
    merged.side = merged.side === 'long' ? 'long' : 'short';
    merged.symbol = String(merged.symbol || 'SOL').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'SOL';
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

function PriceLadder({ trade }) {
  const points = [
    { label: 'Entry', value: trade.entry, kind: 'entry' },
    { label: 'Mark', value: trade.mark, kind: 'mark' },
    { label: 'Liq.', value: trade.liquidation, kind: 'liquidation' },
    trade.target && { label: 'Target', value: trade.target.price, kind: 'target' },
    trade.stop && { label: 'Stop', value: trade.stop.price, kind: 'stop' },
  ].filter(Boolean);
  const values = points.map(point => point.value);
  const low = Math.max(0, Math.min(...values) * 0.96);
  const high = Math.max(...values) * 1.04;
  const span = high - low || 1;
  const positioned = points.map(point => ({ ...point, left: Math.max(2, Math.min(98, (point.value - low) / span * 100)) }));
  return <div className="ladder-section">
    <div className="section-heading"><span>Price map</span><span>USD / {trade.direction === 1 ? 'Long' : 'Short'}</span></div>
    <div className={`price-ladder ${trade.direction === 1 ? 'ladder-long' : 'ladder-short'}`} role="img" aria-label={points.map(point => `${point.label} ${price(point.value)}`).join(', ')}>
      <div className="ladder-track" />
      {positioned.map((point, index) => <div key={point.kind} className={`ladder-point ladder-${point.kind} ${index % 2 ? 'below' : 'above'}`} style={{ left: `${point.left}%` }}>
        <span className="ladder-label">{point.label}<b>{price(point.value)}</b></span><span className="ladder-tick" />
      </div>)}
    </div>
    <div className="ladder-caption"><span>Lower price</span><span>Higher price</span></div>
  </div>;
}

function App() {
  const [inputs, setInputs] = useState(readInitial);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('omnifi-theme') || 'dark'; } catch { return 'dark'; } });
  const [copied, setCopied] = useState(false);
  const [scenario, setScenario] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const { trade, errors } = useMemo(() => calculateTrade(inputs), [inputs]);
  const comparisons = useMemo(() => trade ? compareLeverages(inputs) : [], [inputs, trade]);

  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('omnifi-theme', theme); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch {} }, [inputs]);

  const update = (name, value) => setInputs(previous => ({ ...previous, [name]: value }));
  const reset = () => { setInputs({ ...DEFAULTS }); setScenario(null); setActiveTab('overview'); history.replaceState(null, '', location.pathname); };
  const share = async () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams(inputs).toString();
    try { await navigator.clipboard.writeText(url.toString()); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { window.prompt('Copy your trade link', url.toString()); }
  };

  const scenarioValue = scenario === null ? trade?.mark : Number(scenario);
  const scenarioResult = scenario !== '' && trade?.atPrice(scenarioValue, true);
  const scenarioIsLiquidated = !!scenarioResult && (trade.direction === 1 ? scenarioValue <= trade.liquidation : scenarioValue >= trade.liquidation);
  const warnings = trade ? [
    trade.thresholdReached && 'The mark price has reached the estimated liquidation level.',
    trade.stopBeyondLiquidation && 'Your stop is beyond liquidation. The position may liquidate first.',
    trade.targetBeyondLiquidation && 'Your target is beyond liquidation. The position may liquidate first.',
    trade.stopOnWrongSide && !trade.stopBeyondLiquidation && 'Your stop is on the profitable side of entry.',
    trade.targetOnWrongSide && !trade.targetBeyondLiquidation && 'Your target is on the losing side of entry.',
  ].filter(Boolean) : [];

  return <div className="app-shell">
    <header className="topbar"><div className="topbar-inner">
      <div className="brand"><span className="brand-mark"><Activity size={18} strokeWidth={2.4} /></span><span>OMNIFI<span className="brand-slash"> / </span><span className="brand-sub">TOOLS</span></span></div>
      <div className="top-actions"><span className="market-pill"><span className="live-dot" /> PERP WORKSPACE</span><button className="icon-button theme-button" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} title="Toggle theme">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button></div>
    </div></header>

    <main className="main-content">
      <section className="hero"><div><div className="eyebrow"><span className="eyebrow-line" /> TRADE INTELLIGENCE <span className="eyebrow-sep">/</span> 001</div><h1>Perp <em>calculator.</em></h1><p>Plan the position. Understand the risk. See your numbers before placing a trade.</p></div><div className="hero-meta"><span>LINEAR / USD-M</span><span>ISOLATED MARGIN ESTIMATE</span><span>NO LIVE PRICE FEED</span></div></section>

      <div className="workspace-grid">
        <section className="panel ticket-panel" aria-labelledby="ticket-title">
          <div className="panel-title-row"><div><div className="panel-kicker">01 / SETUP</div><h2 id="ticket-title">Trade setup</h2></div><button type="button" className="text-button" onClick={reset}><RotateCcw size={14} /> Reset</button></div>
          <div className="direction-switch" role="group" aria-label="Position direction"><button type="button" className={inputs.side === 'long' ? 'selected long' : ''} aria-pressed={inputs.side === 'long'} onClick={() => update('side', 'long')}><ArrowUpRight size={18} /> Long</button><button type="button" className={inputs.side === 'short' ? 'selected short' : ''} aria-pressed={inputs.side === 'short'} onClick={() => update('side', 'short')}><ArrowDownRight size={18} /> Short</button></div>

          <div className="form-block"><div className="block-heading"><span>POSITION</span><span>01—03</span></div>
            <div className="field-grid"><div className="field"><label htmlFor="symbol">Asset symbol</label><div className="input-wrap"><input id="symbol" type="text" maxLength={10} value={inputs.symbol} onChange={event => update('symbol', event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} autoComplete="off" aria-label="Asset symbol" /><span className="input-suffix">/ USD</span></div></div><Field label="Margin" name="margin" value={inputs.margin} onChange={update} suffix="USD" error={errors.margin} min="0" /></div>
            <Field label="Leverage" name="leverage" value={inputs.leverage} onChange={update} suffix="×" error={errors.leverage} min="0" />
            <div className="leverage-presets" aria-label="Leverage presets">{[3, 5, 10, 20, 50].map(level => <button key={level} type="button" className={Number(inputs.leverage) === level ? 'active' : ''} onClick={() => update('leverage', String(level))}>{level}×</button>)}</div>
          </div>

          <div className="form-block"><div className="block-heading"><span>PRICE LEVELS</span><span>02—03</span></div>
            <div className="field-grid"><Field label="Entry price" name="entry" value={inputs.entry} onChange={update} suffix="USD" error={errors.entry} min="0" /><Field label="Mark price" name="mark" value={inputs.mark} onChange={update} suffix="USD" error={errors.mark} min="0" /></div>
            <div className="field-grid"><Field label="Take profit" name="target" value={inputs.target} onChange={update} suffix="USD" error={errors.target} min="0" /><Field label="Stop loss" name="stop" value={inputs.stop} onChange={update} suffix="USD" error={errors.stop} min="0" /></div>
          </div>

          <details className="assumptions"><summary><span><SlidersHorizontal size={16} /> Trading costs & assumptions</span><span className="details-chevron">⌄</span></summary><div className="assumptions-body"><p>Set your exchange's rates to refine the estimate.</p><div className="field-grid"><Field label="Maintenance margin" name="maintenance" value={inputs.maintenance} onChange={update} suffix="%" error={errors.maintenance} min="0" /><Field label="Opening fee" name="openFee" value={inputs.openFee} onChange={update} suffix="%" error={errors.openFee} min="0" /><Field label="Closing fee" name="closeFee" value={inputs.closeFee} onChange={update} suffix="%" error={errors.closeFee} min="0" /><Field label="Exit slippage" name="slippage" value={inputs.slippage} onChange={update} suffix="%" error={errors.slippage} min="0" /><Field label="Funding / interval" name="fundingRate" value={inputs.fundingRate} onChange={update} suffix="%" error={errors.fundingRate} /><Field label="Funding intervals" name="fundingIntervals" value={inputs.fundingIntervals} onChange={update} error={errors.fundingIntervals} min="0" step="1" /></div><p className="assumptions-note">Positive funding: longs pay shorts. Projected funding uses entry notional and a constant rate.</p></div></details>
        </section>

        <section className="panel result-panel" aria-labelledby="result-title">
          <div className="panel-title-row result-header"><div><div className="panel-kicker">02 / LIVE ESTIMATE</div><h2 id="result-title">Position outlook</h2></div><span className="result-symbol">{inputs.symbol || 'ASSET'}<span> / USD</span></span></div>
          {!trade ? <div className="empty-result"><Crosshair size={30} /><h3>Enter a valid setup</h3><p>Margin, leverage, entry, and mark price are needed to calculate the position.</p></div> : <>
            <div className="hero-result"><div className="result-topline"><span>NET P&L AT TARGET</span><span>{inputs.side.toUpperCase()} · {number(trade.leverage, 2)}×</span></div><div className={`result-amount ${trade.target && !trade.targetBeyondLiquidation ? tone(trade.target.net) : ''}`}>{trade.target && !trade.targetBeyondLiquidation ? signedMoney(trade.target.net) : '—'}</div><div className="result-footline"><span>{trade.target && !trade.targetBeyondLiquidation ? `${percent(trade.target.roe)} return on margin` : trade.targetBeyondLiquidation ? 'Liquidation may happen first' : 'Add a take-profit price'}</span><span>After estimated costs</span></div></div>
            <div className="metric-grid"><Metric label="Position size" value={money(trade.notional, 0)} detail={`${number(trade.quantity, 5)} ${inputs.symbol || 'units'}`} /><Metric label="Liquidation price" value={price(trade.liquidation)} detail={trade.liquidation === 0 ? 'No positive-price estimate' : `${percent(trade.distancePercent)} from mark`} className="emphasis" /><Metric label="Current net P&L" value={signedMoney(trade.current.net)} detail={`${percent(trade.current.roe)} on margin`} className={tone(trade.current.net)} /><Metric label="Net at stop" value={trade.stop && !trade.stopBeyondLiquidation ? signedMoney(trade.stop.net) : '—'} detail={trade.stopBeyondLiquidation ? 'Liquidation may happen first' : trade.stop ? `${percent(trade.stop.roe)} on margin` : 'Add a stop-loss'} className={trade.stop && !trade.stopBeyondLiquidation ? tone(trade.stop.net) : ''} /><Metric label="Break-even price" value={trade.breakEven > 0 ? price(trade.breakEven) : '—'} detail="Includes projected costs" /><Metric label="Risk / reward" value={trade.riskReward ? `${number(trade.riskReward, 2)} : 1` : '—'} detail="Net target ÷ net stop risk" /></div>
            <PriceLadder trade={trade} />
            {warnings.length > 0 && <div className="warnings" role="status">{warnings.map(warning => <div key={warning}><AlertTriangle size={15} /><span>{warning}</span></div>)}</div>}
            <div className="result-bottom"><span><Info size={14} /> Liquidation is an estimate; check your exchange.</span><button type="button" className="share-button" onClick={share}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy trade link'}</button></div>
          </>}
        </section>
      </div>

      {trade && <>
        <section className="panel analysis-panel" aria-label="Trade analysis"><div className="analysis-tabs" role="tablist" aria-label="Analysis views"><button type="button" role="tab" aria-selected={activeTab === 'overview'} className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}>Scenario explorer</button><button type="button" role="tab" aria-selected={activeTab === 'comparison'} className={activeTab === 'comparison' ? 'active' : ''} onClick={() => setActiveTab('comparison')}>Leverage comparison</button></div>
          {activeTab === 'overview' ? <div className="scenario-content"><div className="scenario-intro"><div><div className="panel-kicker">03 / EXPLORE</div><h2>What if price moves?</h2><p>Test any exit price with estimated slippage, fees, and funding.</p></div><div className="scenario-input"><Field label="Exit price" name="scenario" value={scenario === null ? String(trade.mark) : scenario} onChange={(_, value) => setScenario(value)} suffix="USD" min="0" error={scenario !== null && !scenarioResult ? 'Enter a price above zero.' : undefined} /></div></div><div className="scenario-presets">{[-10, -5, 0, 5, 10].map(move => <button type="button" key={move} onClick={() => setScenario((trade.entry * (1 + move / 100)).toFixed(trade.entry < 1 ? 6 : 2))}>{move > 0 ? '+' : ''}{move}%</button>)}</div><div className="scenario-results"><Metric label="Gross P&L" value={scenarioIsLiquidated ? '—' : signedMoney(scenarioResult?.gross)} detail={scenarioIsLiquidated ? 'Liq. level reached' : 'Before costs'} className={!scenarioIsLiquidated ? tone(scenarioResult?.gross) : ''} /><Metric label="Trading fees" value={scenarioIsLiquidated ? '—' : money(scenarioResult ? scenarioResult.openingFee + scenarioResult.closingFee : NaN)} detail="Open + estimated close" /><Metric label="Projected funding" value={scenarioIsLiquidated ? '—' : signedMoney(scenarioResult ? -scenarioResult.fundingCost : NaN)} detail="Credit is positive" className={!scenarioIsLiquidated ? tone(-scenarioResult?.fundingCost) : ''} /><Metric label="Net P&L" value={scenarioIsLiquidated ? 'Liquidated' : signedMoney(scenarioResult?.net)} detail={scenarioIsLiquidated ? 'Before this exit' : `${percent(scenarioResult?.roe)} return on margin`} className={!scenarioIsLiquidated ? tone(scenarioResult?.net) : 'negative'} /></div></div> : <div className="comparison-content"><div className="comparison-intro"><div><div className="panel-kicker">03 / COMPARE</div><h2>Same margin. Different leverage.</h2></div><p>Target and stop show net P&L after estimated costs.</p></div><div className="table-scroll"><table><thead><tr><th>Leverage</th><th>Position</th><th>Liquidation</th><th>Room from mark</th><th>Target net</th><th>Stop net</th></tr></thead><tbody>{comparisons.map(row => <tr key={row.level} className={row.level === trade.leverage ? 'current-row' : ''}><td><span className="leverage-cell">{number(row.level, 2)}× {row.level === trade.leverage && <span>CURRENT</span>}</span></td><td>{money(row.notional, 0)}</td><td>{price(row.liquidation)}</td><td>{row.thresholdReached ? <span className="negative">At risk</span> : percent(row.distancePercent)}</td><td className={row.target && !row.targetBeyondLiquidation ? tone(row.target.net) : ''}>{row.target ? row.targetBeyondLiquidation ? 'Liq. first' : signedMoney(row.target.net) : '—'}</td><td className={row.stop && !row.stopBeyondLiquidation ? tone(row.stop.net) : ''}>{row.stop ? row.stopBeyondLiquidation ? 'Liq. first' : signedMoney(row.stop.net) : '—'}</td></tr>)}</tbody></table></div></div>}
        </section>

        <div className="lower-grid"><section className="panel inverse-panel"><div className="panel-kicker">04 / REVERSE CALCULATE</div><h2>Target a liquidation price.</h2><p>Find the leverage that produces an estimated liquidation level at your chosen price.</p><div className="inverse-body"><Field label="Desired liquidation price" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} suffix="USD" error={errors.desiredLiquidation} min="0" /><div className="inverse-answer"><span>ESTIMATED LEVERAGE</span><strong>{trade.requiredLeverage ? `${number(trade.requiredLeverage, 2)}×` : '—'}</strong><small>{trade.requiredLeverage ? `At ${money(trade.margin)} isolated margin` : 'Choose a price on the liquidation side of entry within 1–200×.'}</small></div></div></section><section className="panel notes-panel"><div className="panel-kicker">05 / METHODOLOGY</div><h2>How the estimate works.</h2><div className="formula-list"><div><span>01</span><p><b>Position</b> = margin × leverage. Quantity = position ÷ entry price.</p></div><div><span>02</span><p><b>Net P&L</b> = price move × quantity − open fee − close fee − projected funding.</p></div><div><span>03</span><p><b>Liquidation</b> uses isolated margin, maintenance on mark notional, and a closing fee reserve. Exchange risk tiers and rules can differ.</p></div></div><div className="source-links"><a href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2" target="_blank" rel="noreferrer">PnL reference ↗</a><a href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process" target="_blank" rel="noreferrer">Liquidation reference ↗</a></div></section></div>
      </>}
      <footer className="footer"><span>OMNIFI / PERP CALCULATOR</span><span>Planning tool · Estimates only · No orders placed</span></footer>
    </main>
  </div>;
}

export default App;
