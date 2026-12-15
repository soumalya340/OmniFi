import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { calculateTrade, compareLeverages, DEFAULTS, MAX_LEVERAGE, normalizeLeverageInput, withBasicScenario } from './calculations.js';
import { PRICE_SOURCES, RISK_ASSETS, normalizeAsset, resolveTradePrices } from './priceFeed.js';
import { useLivePrice } from './useLivePrice.js';
import { tradingViewChartUrl, tradingViewSymbol } from './tradingView.js';
import CandleChart from './CandleChart.jsx';
import PerpMarkets from './PerpMarkets.jsx';
import MoveNote from './MoveNote.jsx';
import Strategies from './Strategies.jsx';
import Watchlist from './Watchlist.jsx';
import { useWatchlist } from './watchlist.js';
import InfoButton from './InfoButton.jsx';
import LpToolkit from './LpToolkit.jsx';
import WalletButton, { shortAddress } from './WalletButton.jsx';
import Wordmark from './Wordmark.jsx';
import NetInfo from './NetInfo.jsx';
import { useWallet } from '@solana/wallet-adapter-react';

const STORAGE_KEY = 'omnifi-perp-calculator-v1';
const THEME_KEY = 'omnifi-theme';
const PERCENT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const QUICK_LEVERAGE = [2, 5, 10, 20, 50, 100];
const SCENARIO_MOVES = [-10, -5, 0, 5, 10];
const FIELD_LABELS = { margin: 'margin', leverage: 'leverage', entry: 'entry price', mark: 'current price', desiredLiquidation: 'desired liquidation' };

function priceDigits(value) { return value < 0.0001 ? 10 : value < 1 ? 6 : value < 10 ? 4 : 2; }
function fixed(value, digits = 2) {
  if (!Number.isFinite(value)) return '—';
  const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(value));
  return `${value < 0 ? '−' : ''}${amount}`;
}
function signed(value, digits = 2) { return Number.isFinite(value) ? `${value > 0 ? '+' : ''}${fixed(value, digits)}` : '—'; }
function money(value, digits = 2) { return Number.isFinite(value) ? `${fixed(value, digits)} USDC` : '—'; }
function signedMoney(value) { return Number.isFinite(value) ? `${signed(value)} USDC` : '—'; }
function plainPrice(value) { return Number.isFinite(value) && value >= 0 ? fixed(value, priceDigits(value)) : '—'; }
function price(value) { return Number.isFinite(value) && value >= 0 ? `${plainPrice(value)} USDC` : '—'; }
function editablePrice(value) {
  if (!Number.isFinite(value)) return '';
  return value.toFixed(priceDigits(value)).replace(/\.?0+$/, '');
}
function number(value, digits = 4) { return Number.isFinite(value) ? new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value) : '—'; }
function percent(value) { return Number.isFinite(value) ? `${PERCENT.format(value).replace(/^-/, '−')}%` : '—'; }
function signedPercent(value) { return Number.isFinite(value) ? `${value > 0 ? '+' : ''}${percent(value)}` : '—'; }
function tone(value) { return value > 0 ? 'g' : value < 0 ? 'r' : ''; }

function readInitial() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const fromUrl = Object.fromEntries(new URLSearchParams(location.search));
    const merged = { ...DEFAULTS, ...saved, ...fromUrl };
    if (fromUrl.scenario != null) {
      merged.mark = fromUrl.scenario;
      merged.priceMode = 'manual';
    }
    delete merged.scenario;
    // A first-time visitor has no fill to enter, so entry follows the live quote instead of a made-up price.
    if (!('entry' in saved) && !('entryMode' in saved) && !('entry' in fromUrl) && !('entryMode' in fromUrl)) merged.entryMode = 'live';
    merged.side = merged.side === 'long' ? 'long' : 'short';
    // Only the listed pairs are offered; anything else saved or linked falls back to SOL.
    merged.symbol = RISK_ASSETS.includes(normalizeAsset(merged.symbol)) ? normalizeAsset(merged.symbol) : 'SOL';
    merged.priceMode = merged.priceMode === 'manual' ? 'manual' : 'live';
    merged.entryMode = merged.entryMode === 'live' ? 'live' : 'manual';
    merged.priceSource = PRICE_SOURCES[merged.priceSource] ? merged.priceSource : 'binance';
    merged.leverage = normalizeLeverageInput(String(merged.leverage)) || DEFAULTS.leverage;
    return merged;
  } catch { return DEFAULTS; }
}

const K = ({ children }) => <b className="k">[{children}]</b>;

// Box-drawn panel: the title sits in the top border, an optional control in the top right.
function Panel({ id, title, info, infoLabel = 'this section', aside, right, className = '', children, ...rest }) {
  return <section className={`t-panel ${className}`} id={id} {...rest}>
    <div className="t-ttl">{title}{info && <InfoButton label={infoLabel}>{info}</InfoButton>}{aside}</div>
    {right && <div className="t-ttl-r">{right}</div>}
    {children}
  </section>;
}

// Mutually exclusive text chips; the pressed one is filled.
function Opts({ label, value, onChange, options, className = '' }) {
  return <span className={`t-chips ${className}`} role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" className={`t-opt ${option.className || ''}`} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </span>;
}

// A label above a dashed-underline input with its unit.
function Fld({ label, name, value, onChange, unit, error, readOnly, disabled, type = 'number', ...rest }) {
  const id = `field-${name}`;
  return <div className="t-fldwrap">
    {label && <label className="t-lbl" htmlFor={id}>{label}</label>}
    <div className={`t-fld ${error ? 'is-invalid' : ''} ${readOnly ? 'is-readonly' : ''}`}>
      <input id={id} name={name} type={type} inputMode="decimal" step="any" value={value} readOnly={readOnly} disabled={disabled} aria-invalid={!!error} autoComplete="off" className="num"
        onChange={event => onChange?.(name, event.target.value)} {...rest} />
      {unit && <span className="unit">{unit}</span>}
    </div>
    {error && <p className="t-note r" role="alert">{error}</p>}
  </div>;
}

// Monospace measure, so ASCII rows fill the panel width.
function useColumns(fallback = 80) {
  const ref = useRef(null);
  const [columns, setColumns] = useState(fallback);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const probe = document.createElement('span');
    probe.textContent = '0'.repeat(100);
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
    node.appendChild(probe);
    const charWidth = probe.getBoundingClientRect().width / 100 || 7.8;
    probe.remove();
    const observer = new ResizeObserver(([entry]) => setColumns(Math.max(30, Math.floor(entry.contentRect.width / charWidth))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, columns];
}

// The price axis drawn in characters: the losing side of liquidation is hatched.
function PriceMap({ trade, scenarioPrice }) {
  const [ref, W] = useColumns();
  const points = [trade.liquidation, trade.entry, trade.mark, scenarioPrice].filter(v => Number.isFinite(v) && v > 0);
  const lo = Math.min(...points) * 0.985, hi = Math.max(...points) * 1.015;
  const at = value => Math.max(0, Math.min(W - 1, Math.round((value - lo) / (hi - lo || 1) * (W - 1))));
  const line = Array.from({ length: W }, () => ['─', 'f']);
  const liq = at(trade.liquidation);
  for (let i = 0; i < W; i++) if (trade.direction === 1 ? i < liq : i > liq) line[i] = ['░', 'r'];
  line[liq] = ['┃', 'r'];
  line[at(trade.mark)] = ['│', 'd'];
  line[at(trade.entry)] = ['◆', 'w'];
  if (scenarioPrice > 0) line[at(scenarioPrice)] = ['●', 'k'];
  const rows = [Array(W).fill(null), Array(W).fill(null), Array(W).fill(null), Array(W).fill(null)];
  const place = (preferred, position, text, cls) => {
    const start = Math.min(Math.max(0, position - Math.floor(text.length / 2)), W - text.length);
    for (const r of preferred) {
      if (rows[r].slice(Math.max(0, start - 1), start + text.length + 1).every(c => c === null)) {
        [...text].forEach((ch, i) => { rows[r][start + i] = [ch, cls]; });
        return;
      }
    }
  };
  place([0, 1], at(trade.entry), `entry ${plainPrice(trade.entry)}`, 'd');
  if (Math.abs(at(trade.mark) - at(trade.entry)) > 0) place([1, 0], at(trade.mark), `now ${plainPrice(trade.mark)}`, 'd');
  place([2, 3], liq, `liq ${plainPrice(trade.liquidation)}`, 'r');
  if (scenarioPrice > 0) place([3, 2], at(scenarioPrice), `scen ${plainPrice(scenarioPrice)}`, 'k');
  const draw = cells => cells.map((cell, i) => cell ? <span key={i} className={cell[1]}>{cell[0]}</span> : ' ');
  const caption = 'lower price'.padEnd(W - 'higher price'.length) + 'higher price';
  return <div ref={ref} className="t-pmap" role="img" aria-label={`Entry ${price(trade.entry)}, current ${price(trade.mark)}, liquidation ${price(trade.liquidation)}${scenarioPrice > 0 ? `, scenario ${price(scenarioPrice)}` : ''}`}>
    <div>{draw(rows[0])}</div><div>{draw(rows[1])}</div>
    <div>{line.map(([ch, cls], i) => <span key={i} className={cls}>{ch}</span>)}</div>
    <div>{draw(rows[2])}</div><div>{draw(rows[3])}</div>
    <div className="d">{caption}</div>
  </div>;
}

function MarginBar({ margin, pnl, liquidated }) {
  const [ref, W] = useColumns();
  const left = liquidated ? 0 : Math.max(0, margin + pnl);
  const ratio = margin > 0 ? Math.min(2, left / margin) : 0;
  // The bar shrinks on narrow screens so the amount is never clipped.
  const cells = Math.max(8, Math.min(30, W - 'margin left  '.length - money(left).length - 2 - (liquidated ? 11 : 0)));
  const n = Math.round(ratio * cells);
  return <div ref={ref} className="t-pmap t-bar-row" aria-label={`Margin left ${money(left)}`}>
    <span className="d">margin left  </span>
    <span className={pnl < 0 ? 'r' : 'g'}>{'█'.repeat(Math.min(n, cells))}</span>
    <span className="g">{n > cells ? '█'.repeat(n - cells) : ''}</span>
    <span className="f">{'░'.repeat(Math.max(0, cells - n))}</span>
    <span className="w">  {money(left)}</span>
    {liquidated && <span className="r"> liquidated</span>}
  </div>;
}

const views = { 'risk-calc': 'Risk Calc', strategies: 'Paper trade', 'lp-toolkit': 'LP Toolkit', watchlist: 'Watchlist' };
const networkName = 'Solana Mainnet';

function App() {
  const [inputs, setInputs] = useState(readInitial);
  const [hash, setHash] = useState(() => location.hash);
  const [hashPath, hashQuery = ''] = hash.slice(1).split('?');
  const [route, ...path] = hashPath.split('/');
  const plan = useMemo(() => new URLSearchParams(hashQuery), [hashQuery]);
  const view = Object.hasOwn(views, route) ? route : 'risk-calc';
  const watching = useWatchlist().list.length;
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem(THEME_KEY) || 'violet'; } catch { return 'violet'; } });
  const [helpOpen, setHelpOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scenario, setScenario] = useState(null);
  const [capped, setCapped] = useState(false);
  const [announce, setAnnounce] = useState('');
  const helpRef = useRef(null);
  const announced = useRef(false);
  const { publicKey, connected, wallet } = useWallet();
  const needsLivePrice = inputs.entryMode === 'live' || inputs.priceMode === 'live';
  const livePrice = useLivePrice(view === 'risk-calc' && needsLivePrice, inputs.priceSource, inputs.symbol);
  const effectiveInputs = useMemo(() => withBasicScenario(resolveTradePrices(inputs, livePrice.priceText)), [inputs, livePrice.priceText]);
  const { trade, errors } = useMemo(() => calculateTrade(effectiveInputs), [effectiveInputs]);
  const comparisons = useMemo(() => trade ? compareLeverages(effectiveInputs) : [], [effectiveInputs, trade]);
  const tvSymbol = tradingViewSymbol(inputs.priceSource, inputs.symbol);
  const fullChart = tvSymbol ? tradingViewChartUrl(tvSymbol) : 'https://www.tradingview.com/';

  useEffect(() => { document.documentElement.dataset.theme = `terminal-${theme}`; try { localStorage.setItem(THEME_KEY, theme); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch {} }, [inputs]);
  useEffect(() => {
    const syncView = () => { setHash(location.hash); };
    window.addEventListener('hashchange', syncView);
    window.addEventListener('popstate', syncView);
    return () => { window.removeEventListener('hashchange', syncView); window.removeEventListener('popstate', syncView); };
  }, []);

  const update = (name, value) => setInputs(previous => ({ ...previous, [name]: value }));
  const setClosingPrice = value => {
    setScenario(value);
    setInputs(previous => ({ ...previous, mark: value, priceMode: 'manual' }));
  };
  const setClosingMode = value => {
    if (value === inputs.priceMode) return;
    if (value === 'live') setScenario(null);
    else setScenario(livePrice.priceText || inputs.mark);
    setInputs(previous => ({ ...previous, priceMode: value, mark: value === 'manual' ? livePrice.priceText || previous.mark : previous.mark }));
  };
  const setLeverage = value => update('leverage', String(Math.max(1, Math.min(MAX_LEVERAGE, Math.round(value)))));
  const share = async () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams(inputs).toString();
    if (scenario !== null && scenario !== '') url.searchParams.set('scenario', scenario);
    try { await navigator.clipboard.writeText(url.toString()); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { window.prompt('Copy your trade link', url.toString()); }
  };

  const waitingForQuote = needsLivePrice && !livePrice.price;
  // While an input is invalid, keep showing the last valid result for this pair, dimmed, instead of blanking the planner.
  const lastTrade = useRef(null);
  if (trade) lastTrade.current = { symbol: inputs.symbol, trade };
  const invalidFields = Object.keys(errors).map(key => FIELD_LABELS[key]).filter(Boolean);
  const stale = !trade && !waitingForQuote && invalidFields.length > 0 && lastTrade.current?.symbol === inputs.symbol;
  const shown = trade || (stale ? lastTrade.current.trade : null);
  const scenarioValue = scenario === null ? shown?.mark : Number(scenario);
  const scenarioResult = scenario !== '' && shown?.atPrice(scenarioValue);
  const scenarioIsLiquidated = !!scenarioResult && (shown.direction === 1 ? scenarioValue <= shown.liquidation : scenarioValue >= shown.liquidation);
  // Keep the range fixed while dragging changes the closing price.
  const bounds = shown ? [shown.entry, shown.liquidation].filter(value => Number.isFinite(value) && value > 0) : [];
  const sliderMin = bounds.length ? Math.min(...bounds) * 0.5 : 0;
  const sliderMax = bounds.length ? Math.max(...bounds) * 1.5 : 1;
  const scenarioMove = shown && scenarioResult ? (scenarioValue / shown.entry - 1) * 100 : null;
  const scenarioVsCurrent = shown && scenarioResult ? (scenarioValue / shown.mark - 1) * 100 : null;
  const warnings = trade ? [
    needsLivePrice && livePrice.status !== 'live' && 'Live price is delayed or disconnected. The last quote may be stale.',
    trade.thresholdReached && 'The selected current price has reached the estimated liquidation level.',
  ].filter(Boolean) : [];
  const sliderValue = shown ? (scenarioResult ? scenarioValue : shown.mark) : 0;
  const feedLabel = { live: 'live', stale: 'stale', unavailable: 'no quote', invalid: 'no quote', reconnecting: 'reconnecting' }[livePrice.status] || 'connecting';
  const feedTone = livePrice.status === 'live' ? 'g' : ['stale', 'unavailable', 'invalid'].includes(livePrice.status) ? 'r' : 'y';
  const nudgeScenario = direction => shown && setClosingPrice(editablePrice(Math.max(0.0000000001, (scenarioValue || shown.entry) + shown.entry * 0.01 * direction)));

  // Screen readers hear the outcome after the user changes the plan, not on every price tick.
  const summaryRef = useRef('');
  summaryRef.current = shown && scenarioResult ? `Scenario ${scenarioIsLiquidated ? 'liquidated' : `P&L ${signedMoney(scenarioResult.gross)}`}, liquidation at ${price(shown.liquidation)}` : '';
  const announceKey = [inputs.side, inputs.margin, inputs.leverage, inputs.entry, inputs.mark, scenario].join('|');
  useEffect(() => {
    if (!announced.current) { announced.current = true; return; }
    const timer = setTimeout(() => setAnnounce(summaryRef.current), 800);
    return () => clearTimeout(timer);
  }, [announceKey]);
  // The help dialog takes focus when it opens and hands it back when it closes.
  useEffect(() => {
    if (!helpOpen) return;
    const opener = document.activeElement;
    helpRef.current?.querySelector('button')?.focus();
    return () => { if (opener instanceof HTMLElement) opener.focus(); };
  }, [helpOpen]);

  useEffect(() => {
    const onKey = event => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable;
      if (event.key === 'Escape') { if (helpOpen) setHelpOpen(false); else if (typing) event.target.blur?.(); return; }
      if (event.altKey || event.ctrlKey || event.metaKey || typing) return;
      // Shift decides the case, so Caps Lock cannot turn a planning key into a navigation key.
      const key = /^[a-z]$/i.test(event.key) ? (event.shiftKey ? event.key.toUpperCase() : event.key.toLowerCase()) : event.key;
      if (helpOpen) { if (key === '?') setHelpOpen(false); return; }
      if (key === '?') { setHelpOpen(true); return; }
      if (key === 'T') { setTheme(current => current === 'mono' ? 'violet' : 'mono'); return; }
      const routes = { R: 'risk-calc', P: 'strategies', L: 'lp-toolkit', W: 'watchlist' };
      if (routes[key]) { location.hash = routes[key]; return; }
      if (view !== 'risk-calc') return;
      if (key === 'w') document.querySelector('.wallet-btn')?.click();
      if (key === '/') { event.preventDefault(); document.getElementById('field-symbol')?.focus(); }
      if (key === 'l') update('side', 'long');
      if (key === 's') update('side', 'short');
      if (key === 'c') share();
      if (key === 'o') window.open(fullChart, '_blank', 'noopener');
      if (key === 'a') setAdvancedOpen(open => !open);
      if (key === '+' || key === '=') setLeverage(Number(inputs.leverage) + 1);
      if (key === '-') setLeverage(Number(inputs.leverage) - 1);
      if (key === '0') setScenario(null);
      if (/^[1-8]$/.test(key)) document.getElementById(`panel-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (key === 'ArrowLeft' || key === 'ArrowRight') { event.preventDefault(); nudgeScenario(key === 'ArrowRight' ? 1 : -1); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const leverageNumber = Number(inputs.leverage);
  const marginNumber = Number(inputs.margin);
  const sideLabel = inputs.side === 'long' ? 'long' : 'short';
  const pairQuote = PRICE_SOURCES[inputs.priceSource]?.quote || 'USD';
  const leverageLabel = leverageNumber > 0 ? `${number(leverageNumber, 2)}×` : '—×';
  // Hands the plan to Paper trade: pair in the path, side, leverage and margin in the query.
  const paperHref = trade ? `#strategies/${inputs.symbol}?${new URLSearchParams({ side: inputs.side, lev: String(leverageNumber), margin: String(marginNumber) })}` : '#strategies';
  const fixFields = invalidFields.length ? invalidFields.join(', ') : 'the highlighted fields';

  return <div className="t-app">
    <header className="t-panel t-hdr">
      <nav className="t-nav" aria-label="Main menu">
        <a href="#risk-calc" aria-current={view === 'risk-calc' ? 'page' : undefined}><b>[R]</b> Risk Calc</a>
        <a href="#strategies" aria-current={view === 'strategies' ? 'page' : undefined}><b>[P]</b> Paper trade</a>
        <a href="#lp-toolkit" aria-current={view === 'lp-toolkit' ? 'page' : undefined}><b>[L]</b> LP Toolkit</a>
        <a href="#watchlist" aria-current={view === 'watchlist' ? 'page' : undefined}><b>[W]</b> Watchlist{watching > 0 && <span className="t-nav-count" aria-label={`, ${watching} ${watching === 1 ? 'pool' : 'pools'} watched`}>[{watching}]</span>}</a>
        <button type="button" onClick={() => setTheme(current => current === 'mono' ? 'violet' : 'mono')}><b>[T]</b> theme</button>
        <button type="button" onClick={() => setHelpOpen(true)}><b>[?]</b> help</button>
      </nav>
      <div className="t-wordmark"><Wordmark /><span className="t-tag">perp planner · {views[view].toLowerCase()}<br />estimates only · no orders placed</span></div>
      <div className="t-hdr-r"><NetInfo name={networkName} /><WalletButton /></div>
    </header>

    <main className="t-main">
      {view === 'strategies' ? <Strategies path={path} plan={plan} /> : view === 'watchlist' ? <Watchlist /> : view === 'lp-toolkit' ? <LpToolkit /> : <>
      <h1 className="t-sr">Risk Calc</h1>
      <div className="t-sr" role="status" aria-live="polite">{announce}</div>
      <div className="t-grid t-g-setup">
        <Panel id="panel-1" title={<h2 id="ticket-title"><K>1</K> Trade setup</h2>} aria-labelledby="ticket-title" infoLabel="Trade setup"
          info={<>Describe the trade: pair, long or short, margin, leverage, entry and current price. The chart and every panel follow the pair (<b className="k">[/]</b> jumps to it). Prices follow the live exchange quote unless you switch them to manual. Nothing here places an order; every panel recalculates from these inputs.</>}>
          <div className="t-row t-row-top">
            <label className="d" htmlFor="field-symbol">pair <span className="t-hint">[/]</span></label>
            <select id="field-symbol" name="symbol" className="t-sel" value={inputs.symbol} onChange={event => update('symbol', event.target.value)}>
              {RISK_ASSETS.map(asset => <option key={asset} value={asset}>{`${asset}-${pairQuote}`}</option>)}
            </select>
          </div>
          <div className="t-row">
            <span className="d">side</span>
            <Opts label="Position direction" value={inputs.side} onChange={value => update('side', value)} options={[
              { value: 'long', label: <><span className="t-hint">[l]</span> ↗ long</>, className: 'long' },
              { value: 'short', label: <><span className="t-hint">[s]</span> ↘ short</>, className: 'short' },
            ]} />
          </div>
          <div className="t-grid t-pair">
            <Fld label="margin" name="margin" value={inputs.margin} onChange={update} unit="USDC" error={errors.margin} min="0" />
          </div>
          <div className="t-row t-row-lev">
            <label className="d" htmlFor="field-leverage">leverage <span className="t-hint">[-][+]</span></label>
            <span className="t-lev">
              <button type="button" className="t-btn" aria-label="Decrease leverage" onClick={() => { setCapped(false); setLeverage(leverageNumber - 1); }} disabled={leverageNumber <= 1}>−</button>
              <span className="t-lev-v"><input id="field-leverage" name="leverage" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={inputs.leverage} aria-invalid={!!errors.leverage} className="num"
                size={Math.max(1, String(inputs.leverage).length)} onChange={event => { const next = normalizeLeverageInput(event.target.value); if (next !== null) { update('leverage', next); setCapped(Number(event.target.value) > MAX_LEVERAGE); } }} />×</span>
              <button type="button" className="t-btn" aria-label="Increase leverage" onClick={() => { setCapped(false); setLeverage(leverageNumber + 1); }} disabled={leverageNumber >= MAX_LEVERAGE}>+</button>
            </span>
          </div>
          <Opts label="Quick leverage" className="t-chips-end" value={leverageNumber} onChange={value => { setCapped(false); setLeverage(value); }} options={QUICK_LEVERAGE.map(level => ({ value: level, label: `${level}×` }))} />
          {errors.leverage ? <p className="t-note r">{errors.leverage}</p>
            : capped ? <p className="t-note y" role="status">Capped at {MAX_LEVERAGE}×, the highest leverage Risk Calc models.</p>
            : <p className="t-note">Margin is what you put in. <span className="w">{marginNumber > 0 && leverageNumber > 0 ? `${money(marginNumber)} at ${number(leverageNumber, 2)}× controls about ${money(marginNumber * leverageNumber, 0)} of position.` : 'Position size equals margin × leverage.'}</span></p>}

          <div className="t-hr" />
          <div className="t-sect">entry price</div>
          {needsLivePrice && <>
            <div className="t-row">
              <label className="d" htmlFor="price-source">source</label>
              <select id="price-source" className="t-sel" aria-label="Live market source" value={inputs.priceSource} onChange={event => update('priceSource', event.target.value)}>
                {Object.entries(PRICE_SOURCES).map(([value, item]) => <option key={value} value={value}>{item.name} · {item.quote}</option>)}
              </select>
            </div>
            <div className="t-row t-live">
              <span className={`t-live-price num ${livePrice.price ? '' : 'is-waiting'}`}>{livePrice.price ? plainPrice(livePrice.price) : 'Waiting for quote…'}</span>
              <span><span className={feedTone}>● {feedLabel}</span> {livePrice.receivedAt && <span className="d num">{new Date(livePrice.receivedAt).toTimeString().slice(0, 8)}</span>}</span>
            </div>
            <p className="t-note t-note-tight">{livePrice.error || 'Spot last trade, not a perp mark price.'}</p>
          </>}

          <div className="t-row t-row-gap">
            <span className="d">entry</span>
            <Opts label="Entry price mode" value={inputs.entryMode} onChange={value => update('entryMode', value)} options={[{ value: 'manual', label: 'manual' }, { value: 'live', label: 'live' }]} />
          </div>
          {inputs.entryMode === 'manual'
            ? <Fld name="entry" value={inputs.entry} onChange={update} unit="your fill price" error={errors.entry} min="0" aria-label="Your entry" />
            : <Fld name="entry" value={livePrice.price ? editablePrice(livePrice.price) : ''} placeholder="waiting for quote" readOnly unit="live entry ref" aria-label="Live entry reference" />}
          <p className="t-note">For an existing position, enter your actual fill price.</p>

          <div className="t-row t-row-gap">
            <span className="d">closing price</span>
            <Opts label="Closing price mode" value={inputs.priceMode} onChange={setClosingMode} options={[{ value: 'manual', label: 'manual' }, { value: 'live', label: 'live' }]} />
          </div>
          {inputs.priceMode === 'manual'
            ? <Fld name="mark" value={inputs.mark} onChange={(_, value) => setClosingPrice(value)} unit="USDC" error={errors.mark} min="0" aria-label="Closing price" />
            : <Fld name="mark" value={livePrice.price ? editablePrice(livePrice.price) : ''} placeholder="waiting for quote" readOnly unit="USDC" aria-label="Live current reference" />}

          <div className="t-hr" />
          <details className="t-details" open={advancedOpen} onToggle={event => setAdvancedOpen(event.currentTarget.open)}>
            <summary><span className="t-hint">[a]</span> advanced controls <span className="d">· coming later</span></summary>
            <p className="t-note">Take profit, stop loss and trading costs are kept for a future update. They do not affect the current P&amp;L.</p>
            <div className="t-grid t-pair t-disabled">
              <Fld disabled label="take profit" name="target" value={inputs.target} onChange={update} unit="USDC" />
              <Fld disabled label="stop loss" name="stop" value={inputs.stop} onChange={update} unit="USDC" />
              <Fld disabled label="maint. margin" name="maintenance" value={inputs.maintenance} onChange={update} unit="%" />
              <Fld disabled label="opening fee" name="openFee" value={inputs.openFee} onChange={update} unit="%" />
              <Fld disabled label="closing fee" name="closeFee" value={inputs.closeFee} onChange={update} unit="%" />
              <Fld disabled label="exit slippage" name="slippage" value={inputs.slippage} onChange={update} unit="%" />
              <Fld disabled label="funding / interval" name="fundingRate" value={inputs.fundingRate} onChange={update} unit="%" />
              <Fld disabled label="funding intervals" name="fundingIntervals" value={inputs.fundingIntervals} onChange={update} />
            </div>
          </details>
        </Panel>

        <Panel id="panel-2" className="result-panel" title={<h2 id="result-title"><K>2</K> Result</h2>} infoLabel="Result"
          info={<>Shows what the trade in <b className="k">[1]</b> would do: profit or loss at your scenario price, the estimated liquidation price, and the margin and position size behind them. The price map puts entry, the current price, your scenario and liquidation on one scale. Use the arrow keys to move the scenario. Liquidation is an estimate that assumes isolated margin and 0.5% maintenance margin; exchange rules can differ.</>} aside={<span className="d">live estimate</span>}
          right={<span>{inputs.symbol || 'ASSET'}-{pairQuote} · {sideLabel} {leverageLabel}</span>} aria-labelledby="result-title">
          {!shown ? <div className="t-empty" role="status">
            <div className="w">{waitingForQuote ? 'Waiting for a market quote' : 'Fix the setup to see the result'}</div>
            <p className="d">{waitingForQuote ? (livePrice.error || 'The calculator will update when a price arrives. You can also switch both price fields to manual.') : `Fix ${fixFields} in the trade setup. Margin, leverage, entry and current price are all needed.`}</p>
            {waitingForQuote && <button type="button" className="t-btn" onClick={() => setInputs(previous => ({ ...previous, entryMode: 'manual', priceMode: 'manual' }))}>use manual prices</button>}
          </div> : <>
            {stale && <p className="t-note y" role="status">Showing your last valid result, dimmed. Fix {fixFields} to update it.</p>}
            <div className={stale ? 't-stale' : undefined}>
            <div className="t-row t-hero">
              <div>
                <div className="d">P&amp;L at scenario price</div>
                {scenarioResult
                  ? <div className={`t-big num ${scenarioIsLiquidated ? 'r' : tone(scenarioResult.gross)}`}>{scenarioIsLiquidated ? 'liquidated' : <>{signed(scenarioResult.gross)}<span className="t-big-unit"> USDC</span></>}</div>
                  : <div className="t-mid d">enter a scenario price</div>}
                <div className="d">{scenarioIsLiquidated ? 'estimated liquidation occurs first' : scenarioResult ? <><span className={tone(scenarioResult.roe)}>{signedPercent(scenarioResult.roe)}</span> return on margin, before trading costs</> : 'type a price above zero'}</div>
              </div>
              <div className="t-hero-r">
                <div className="d">Estimated Liquidation Price</div>
                <div className="t-liq num r">{price(shown.liquidation)}</div>
                <div className="d">{shown.thresholdReached ? 'current price reached level' : `${percent(shown.distancePercent)} from current`}</div>
              </div>
            </div>

            <div className="t-hr" />
            <div className="t-row">
              <label className="d" htmlFor="field-scenario">scenario price <span className="t-hint">[←][→] ±1% of entry · [0] follow current</span></label>
              <span className="d num">{scenarioMove === null ? '—' : `${signedPercent(scenarioMove)} vs entry · ${signedPercent(scenarioVsCurrent)} vs current`}</span>
            </div>
            <Fld name="scenario" value={scenario === null ? editablePrice(shown.mark) : scenario} onChange={(_, value) => setClosingPrice(value)} unit="USDC" min="0" error={scenario !== null && !scenarioResult ? 'Enter a price above zero' : undefined} />
            <input type="range" className={`t-range ${scenarioResult ? '' : 't-idle'}`} aria-label="Scenario price slider" min={sliderMin} max={sliderMax} step={(sliderMax - sliderMin) / 1000 || 0.0001} value={sliderValue} onChange={event => setClosingPrice(editablePrice(Number(event.target.value)))} />
            <div className="t-row t-row-flush d num"><span>{plainPrice(sliderMin)}</span><span>{plainPrice(sliderMax)}</span></div>
            <Opts label="Scenario move from entry" className="t-chips-pct" value={scenarioMove === null ? null : SCENARIO_MOVES.find(move => Math.abs(move - scenarioMove) < 0.01)} onChange={move => setClosingPrice(editablePrice(shown.entry * (1 + move / 100)))}
              options={SCENARIO_MOVES.map(move => ({ value: move, label: `${move > 0 ? '+' : move < 0 ? '−' : ''}${Math.abs(move)}%`, className: 'num' }))} />

            <div className="t-stats t-cols-3">
              <div className="t-stat"><div className="t">margin you put in</div><div className="v num">{money(shown.margin)}</div><div className="s">committed funds</div></div>
              <div className="t-stat"><div className="t">position size</div><div className="v num">{money(shown.notional, 0)}</div><div className="s num">{number(shown.quantity, 5)} {inputs.symbol || 'units'}</div></div>
              <div className="t-stat"><div className="t">P&amp;L at current price</div><div className={`v num ${shown.thresholdReached ? 'r' : tone(shown.current.gross)}`}>{shown.thresholdReached ? 'liq. first' : signedMoney(shown.current.gross)}</div><div className="s">{shown.thresholdReached ? 'estimate only' : `${signedPercent(shown.current.roe)} on margin`}</div></div>
            </div>
            <MarginBar margin={shown.margin} pnl={scenarioResult?.gross ?? 0} liquidated={scenarioIsLiquidated} />

            <div className="t-row t-row-map"><span className="t-sect">price map</span><span className="d">{shown.thresholdReached ? 'current price is past liquidation' : `liquidation ${percent(shown.distancePercent)} from current`}</span></div>
            <PriceMap trade={shown} scenarioPrice={scenarioResult?.price} />
            {warnings.length > 0 && <div role="status">{warnings.map(warning => <p key={warning} className="t-note"><span className="y">!</span> {warning}</p>)}</div>}
            <div className="t-row t-row-end">
              <span className="t-note">{needsLivePrice ? 'Spot last trade is a reference; check the perp mark on your exchange.' : 'Liquidation is an estimate; check your exchange.'}</span>
              <span className="t-actions">
                <a className="t-btn" href={paperHref}><span>[P]</span> make a paper call</a>
                <button type="button" className="t-btn" onClick={share}><span>[c]</span> {copied ? 'link copied' : 'copy trade link'}</button>
              </span>
            </div>
            </div>
          </>}
        </Panel>
      </div>

      <CandleChart asset={inputs.symbol} source={inputs.priceSource} onSourceChange={value => update('priceSource', value)} liquidation={shown?.liquidation} />

      <MoveNote key={`move-${inputs.symbol}`} asset={inputs.symbol} />
      <PerpMarkets key={`perps-${inputs.symbol}`} asset={inputs.symbol} side={inputs.side} />

      {trade && <>
        <Panel id="panel-6" infoLabel="Leverage comparison" info={<>Repeats the same trade at other leverage levels, with each one’s liquidation price and result at your scenario. Select a row to use that leverage.</>} title={<h2><K>6</K> Leverage comparison</h2>}>
          <p className="d t-lead">The same margin and scenario price at other leverage levels. Select a row to use it.</p>
          <div className="t-scroll"><table className="t-table num">
            <thead><tr><th className="l t-cur-col" aria-hidden="true" /><th className="l">leverage</th><th>position</th><th>liquidation</th><th>room from current</th><th>P&amp;L @ scenario</th><th>return</th></tr></thead>
            <tbody>{comparisons.map(row => {
              const outcome = row.atPrice(scenarioValue);
              const liquidated = row.thresholdReached || (outcome && (row.direction === 1 ? scenarioValue <= row.liquidation : scenarioValue >= row.liquidation));
              const isCurrent = row.level === trade.leverage;
              return <tr key={row.level} className={isCurrent ? 'sel' : undefined} onClick={() => setLeverage(row.level)}>
                <td className="t-cur">{isCurrent ? '›' : ''}</td>
                <td className="l"><button type="button" className="t-link num" aria-pressed={isCurrent} aria-label={`Use ${number(row.level, 2)}× leverage`} onClick={event => { event.stopPropagation(); setLeverage(row.level); }}>{number(row.level, 2)}×</button></td>
                <td>{fixed(row.notional, 0)}</td>
                <td className="r">{plainPrice(row.liquidation)}</td>
                <td>{row.thresholdReached ? <span className="r">reached</span> : percent(row.distancePercent)}</td>
                <td className={liquidated ? 'r' : tone(outcome?.gross)}>{liquidated ? 'liq. first' : signed(outcome?.gross)}</td>
                <td className={liquidated ? 'r' : tone(outcome?.roe)}>{liquidated ? '—' : signedPercent(outcome?.roe)}</td>
              </tr>;
            })}</tbody>
          </table></div>
        </Panel>
      </>}

      <div className="t-grid t-g2">
        {trade && <Panel id="panel-7" title={<h2><K>7</K> Target a liquidation price</h2>} infoLabel="Target a liquidation price" info={<>Work backwards: enter the price where you would accept being liquidated and this estimates the highest leverage that keeps liquidation at or beyond it. Round down, since exchange rules and fees can move the real level.</>}>
          <p className="d t-lead">Find the leverage that puts the estimated liquidation at your chosen price.</p>
          <div className="t-grid t-pair">
            <Fld label="desired liquidation" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} unit="USDC" error={errors.desiredLiquidation} min="0" />
            <div>
              <div className="d">estimated leverage</div>
              <div className={`t-mid num ${trade.requiredLeverage ? 'w' : 'd'}`}>{trade.requiredLeverage ? `${number(trade.requiredLeverage, 1)}×` : '—'}</div>
              <p className="t-note">{trade.requiredLeverage ? `round down to ${Math.floor(trade.requiredLeverage)}× to keep the liquidation at or beyond ${plainPrice(trade.desired)}` : <><span className="y">!</span> pick a price on the liquidation side of entry ({trade.direction === 1 ? 'below' : 'above'} {plainPrice(trade.entry)}) reachable within 1–{MAX_LEVERAGE}×</>}</p>
            </div>
          </div>
        </Panel>}
        <Panel id="panel-8" title={<h2><K>8</K> How it works</h2>} infoLabel="How it works" info={<>The formulas behind every number on this page, with links to exchange references. Trading fees and funding are left out of P&amp;L.</>}>
          <div className="t-formulas">
            <div><span className="w">position</span> = margin × leverage · <span className="w">qty</span> = position ÷ entry</div>
            <div><span className="w">p&amp;l</span> = direction × (scenario − entry) × qty <span className="d">· costs excluded</span></div>
            <div><span className="w">liquidation</span> assumes isolated margin, 0.5% maintenance <span className="d">· exchange rules can differ</span></div>
            <div className="t-go"><a href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2" target="_blank" rel="noreferrer">p&amp;l reference ↗</a><a href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process" target="_blank" rel="noreferrer">liquidation reference ↗</a></div>
          </div>
        </Panel>
      </div>
      </>}
    </main>

    {helpOpen && <div className="t-help" onClick={() => setHelpOpen(false)}>
      <div className="t-panel" ref={helpRef} role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Tab') { event.preventDefault(); helpRef.current?.querySelector('button')?.focus(); } }}>
        <div className="t-ttl"><h2><K>?</K> Keyboard</h2></div>
        <button className="t-help-close" type="button" onClick={() => setHelpOpen(false)} aria-label="Close help">×</button>
        <div className="t-help-grid">
          <div><span className="k">R P L W</span> switch page</div><div><span className="k">l / s</span> long / short</div>
          <div><span className="k">+ / −</span> leverage</div><div><span className="k">← / →</span> scenario ±1% of entry</div>
          <div><span className="k">0</span> follow current price</div><div><span className="k">/</span> change pair</div>
          <div><span className="k">c</span> copy trade link</div><div><span className="k">o</span> open full chart</div>
          <div><span className="k">v</span> tradingview / candles</div><div><span className="k">Esc</span> close help</div>
          <div><span className="k">j / k</span> move funding row</div><div><span className="k">A</span> all contracts</div>
          <div><span className="k">a</span> advanced controls</div><div><span className="k">1–8</span> jump to panel</div>
          <div><span className="k">w</span> wallet</div><div><span className="k">T</span> theme</div>
          <div><span className="k">paper:</span> Enter arena · u/d call</div><div><span className="k">paper:</span> m market · x close</div>
          <div><span className="k">?</span> this help</div>
        </div>
      </div>
    </div>}
  </div>;
}

export default App;
