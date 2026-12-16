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
import WalletButton from './WalletButton.jsx';
import Wordmark from './Wordmark.jsx';
import NetInfo from './NetInfo.jsx';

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
  return value.toFixed(priceDigits(value));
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
  const caption = 'lower price'.padEnd(Math.max(0, W - 'higher price'.length)) + 'higher price';
  // Narrow screens get a legend above the axis instead of labels that collide.
  const narrow = W < 56;
  const legend = [['◆', 'w', 'entry', trade.entry], ['│', 'd', 'now', trade.mark], ['●', 'k', 'scenario', scenarioPrice], ['┃', 'r', 'liquidation', trade.liquidation]].filter(item => item[3] > 0);
  if (narrow) return <div ref={ref} className="t-pmap" role="img" aria-label={`Entry ${price(trade.entry)}, current ${price(trade.mark)}, liquidation ${price(trade.liquidation)}${scenarioPrice > 0 ? `, scenario ${price(scenarioPrice)}` : ''}`}>
    {legend.map(([glyph, cls, label, value]) => <div key={label}><span className={cls}>{glyph}</span> <span className="d">{label}</span> <span className="w">{plainPrice(value)}</span></div>)}
    <div>{line.map(([ch, cls], i) => <span key={i} className={cls}>{ch}</span>)}</div>
    <div className="d">{caption}</div>
  </div>;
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

const views = { 'perp-planner': 'Perp Planner', arena: 'Paper trade', 'lp-toolkit': 'LP Toolkit', watchlist: 'Watchlist' };
const aliases = { 'risk-calc': 'perp-planner', strategies: 'arena' };
const networkName = 'Solana Mainnet';

function App() {
  const [inputs, setInputs] = useState(readInitial);
  const [hash, setHash] = useState(() => location.hash);
  const [hashPath, hashQuery = ''] = hash.slice(1).split('?');
  const [rawRoute, ...path] = hashPath.split('/');
  const route = aliases[rawRoute] || rawRoute;
  const plan = useMemo(() => new URLSearchParams(hashQuery), [hashQuery]);
  const view = Object.hasOwn(views, route) ? route : 'perp-planner';
  const watching = useWatchlist().list.length;
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem(THEME_KEY) || 'violet'; } catch { return 'violet'; } });
  const [helpOpen, setHelpOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scenario, setScenario] = useState(null);
  const [leverageDraft, setLeverageDraft] = useState(null);
  const [followEntry, setFollowEntry] = useState(false);
  const [lock, setLock] = useState(null);
  const [seedPending, setSeedPending] = useState(true);
  const [seeded, setSeeded] = useState(false);
  const [resultVisible, setResultVisible] = useState(true);
  const [marketOpen, setMarketOpen] = useState(() => typeof matchMedia === 'undefined' || !matchMedia('(max-width: 760px)').matches);
  const [announce, setAnnounce] = useState('');
  const helpRef = useRef(null);
  const announced = useRef(false);
  const needsLivePrice = inputs.entryMode === 'live' || inputs.priceMode === 'live';
  const livePrice = useLivePrice(view === 'perp-planner' && needsLivePrice, inputs.priceSource, inputs.symbol);
  // A live entry locks at the first quote so the plan holds still; "follow live" lets it drift with every tick.
  const lockedEntry = inputs.entryMode === 'live' && !followEntry && lock?.symbol === inputs.symbol && lock?.source === inputs.priceSource ? lock.text : null;
  const effectiveInputs = useMemo(() => withBasicScenario(resolveTradePrices(lockedEntry ? { ...inputs, entryMode: 'manual', entry: lockedEntry } : inputs, livePrice.priceText)), [inputs, lockedEntry, livePrice.priceText]);
  const { trade, errors } = useMemo(() => calculateTrade(effectiveInputs), [effectiveInputs]);
  const comparisons = useMemo(() => trade ? compareLeverages(effectiveInputs) : [], [effectiveInputs, trade]);
  const tvSymbol = tradingViewSymbol(inputs.priceSource, inputs.symbol);
  const fullChart = tvSymbol ? tradingViewChartUrl(tvSymbol) : 'https://www.tradingview.com/';

  useEffect(() => {
    if (inputs.entryMode === 'live' && !followEntry && livePrice.priceText && !(lock?.symbol === inputs.symbol && lock?.source === inputs.priceSource)) setLock({ symbol: inputs.symbol, source: inputs.priceSource, text: livePrice.priceText });
  }, [inputs.entryMode, inputs.symbol, inputs.priceSource, followEntry, livePrice.priceText, lock]);
  useEffect(() => { document.documentElement.dataset.theme = `terminal-${theme}`; try { localStorage.setItem(THEME_KEY, theme); } catch {} }, [theme]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch {} }, [inputs]);
  useEffect(() => {
    const syncView = () => { setHash(location.hash); };
    window.addEventListener('hashchange', syncView);
    window.addEventListener('popstate', syncView);
    return () => { window.removeEventListener('hashchange', syncView); window.removeEventListener('popstate', syncView); };
  }, []);

  const update = (name, value) => setInputs(previous => ({ ...previous, [name]: value }));
  const stopSeeding = () => { setSeeded(false); setSeedPending(false); };
  const setClosingPrice = value => {
    stopSeeding();
    setScenario(value);
    setInputs(previous => ({ ...previous, mark: value, priceMode: 'manual' }));
  };
  const setClosingMode = value => {
    if (value === inputs.priceMode) return;
    stopSeeding();
    if (value === 'live') setScenario(null);
    else setScenario(livePrice.priceText || inputs.mark);
    setInputs(previous => ({ ...previous, priceMode: value, mark: value === 'manual' ? livePrice.priceText || previous.mark : previous.mark }));
  };
  const setLeverage = value => { setLeverageDraft(null); update('leverage', String(Math.max(1, Math.min(MAX_LEVERAGE, Math.round(value))))); };
  // Switching to manual keeps the entry you were looking at; switching to live locks at the next quote.
  const setEntryMode = value => {
    stopSeeding();
    if (value === 'live') { setFollowEntry(false); setLock(null); }
    setInputs(previous => ({ ...previous, entryMode: value, ...(value === 'manual' && Number(effectiveInputs.entry) > 0 ? { entry: editablePrice(Number(effectiveInputs.entry)) } : {}) }));
  };
  const lockNow = () => { setFollowEntry(false); setLock(livePrice.priceText ? { symbol: inputs.symbol, source: inputs.priceSource, text: livePrice.priceText } : null); };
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
  const sliderFill = sliderMax > sliderMin ? `${Math.max(0, Math.min(100, (sliderValue - sliderMin) / (sliderMax - sliderMin) * 100))}%` : '0%';
  const planDead = !!trade && (scenarioIsLiquidated || trade.thresholdReached);
  const entryShown = lockedEntry ? editablePrice(Number(lockedEntry)) : livePrice.price ? editablePrice(livePrice.price) : '';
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
  // With a live entry the plan starts at zero P&L, so the scenario starts 5% against your side until you pick one.
  useEffect(() => {
    if (!(seedPending || seeded) || !trade || !lockedEntry || inputs.entryMode !== 'live' || inputs.priceMode !== 'live') return;
    const target = editablePrice(trade.entry * (1 + (trade.direction === 1 ? -0.05 : 0.05)));
    if (scenario !== target) setScenario(target);
    if (!seeded) { setSeeded(true); setSeedPending(false); }
  }, [seedPending, seeded, trade, lockedEntry, inputs.entryMode, inputs.priceMode, scenario]);
  // On phones a bar keeps P&L and liquidation in view whenever the Result panel is off screen.
  useEffect(() => {
    if (view !== 'perp-planner' || typeof IntersectionObserver === 'undefined') return;
    const node = document.getElementById('panel-2');
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setResultVisible(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [view]);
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
      const routes = { R: 'perp-planner', P: 'arena', L: 'lp-toolkit', W: 'watchlist' };
      if (routes[key]) { location.hash = routes[key]; return; }
      if (view !== 'perp-planner') return;
      if (key === 'w') document.querySelector('.wallet-btn')?.click();
      if (key === '/') { event.preventDefault(); document.getElementById('field-symbol')?.focus(); }
      if (key === 'l') update('side', 'long');
      if (key === 's') update('side', 'short');
      if (key === 'c') share();
      if (key === 'o') window.open(fullChart, '_blank', 'noopener');
      if (key === 'p' && trade && !planDead) location.hash = paperHref.slice(1);
      if (key === '+' || key === '=') setLeverage(Number(inputs.leverage) + 1);
      if (key === '-') setLeverage(Number(inputs.leverage) - 1);
      if (key === '0') { stopSeeding(); setScenario(null); }
      if (/^[1-8]$/.test(key)) {
        if (Number(key) >= 4 && Number(key) <= 6) setMarketOpen(true);
        window.setTimeout(() => document.getElementById(`panel-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
      }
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
  const paperHref = trade ? `#arena/${inputs.symbol}?${new URLSearchParams({ side: inputs.side, lev: String(leverageNumber), margin: String(marginNumber) })}` : '#arena';
  const fixFields = invalidFields.length ? invalidFields.join(', ') : 'the highlighted fields';

  return <div className="t-app">
    <a className="t-sr t-skip" href="#panel-2" onClick={event => { event.preventDefault(); document.getElementById('field-scenario')?.focus(); document.getElementById('panel-2')?.scrollIntoView({ block: 'start' }); }}>Skip to result</a>
    <header className="t-panel t-hdr">
      <nav className="t-nav" aria-label="Main menu">
        <a href="#perp-planner" aria-current={view === 'perp-planner' ? 'page' : undefined}><b>[R]</b> Perp Planner</a>
        <a href="#arena" aria-current={view === 'arena' ? 'page' : undefined}><b>[P]</b> Paper trade</a>
        <a href="#lp-toolkit" aria-current={view === 'lp-toolkit' ? 'page' : undefined}><b>[L]</b> LP Toolkit</a>
        <a href="#watchlist" aria-current={view === 'watchlist' ? 'page' : undefined}><b>[W]</b> Watchlist{watching > 0 && <span className="t-nav-count" aria-label={`, ${watching} ${watching === 1 ? 'pool' : 'pools'} watched`}>[{watching}]</span>}</a>
        <button type="button" onClick={() => setTheme(current => current === 'mono' ? 'violet' : 'mono')}><b>[T]</b> theme</button>
        <button type="button" onClick={() => setHelpOpen(true)}><b>[?]</b> help</button>
      </nav>
      <div className="t-wordmark"><Wordmark /><span className="t-tag">{view === 'perp-planner' ? 'perp planner' : `perp planner · ${views[view].toLowerCase()}`}<br />estimates only · no orders placed</span></div>
      <div className="t-hdr-r"><NetInfo name={networkName} /><WalletButton /></div>
    </header>

    <main className="t-main">
      {view === 'arena' ? <Strategies path={path} plan={plan} /> : view === 'watchlist' ? <Watchlist /> : view === 'lp-toolkit' ? <LpToolkit /> : <>
      <div className="t-intro">
        <h1>Perp Planner</h1>
        <p>New to perps? A perpetual futures trade lets you take a leveraged position on a price rising or falling. Enter your margin, leverage, entry, and closing price to see the estimated profit or loss and liquidation level. You can also check recent news and compare available funding rates across DEXes. Funding is not included in the profit or loss estimate, and this planner places no orders.</p>
      </div>
      <div className="t-sr" role="status" aria-live="polite">{announce}</div>
      <div className="t-grid t-g-setup">
        <Panel id="panel-1" title={<h2 id="ticket-title"><K>1</K> Trade setup</h2>} aria-labelledby="ticket-title" infoLabel="Trade setup"
          info={<>Describe the trade: pair, long or short, margin, leverage, entry and current price. The chart and every panel follow the pair (<b className="k">[/]</b> jumps to it). Prices follow the live exchange quote unless you switch them to manual. Nothing here places an order; every panel recalculates from these inputs.</>}>
          <div className="t-row t-row-top">
            <label className="d" htmlFor="field-symbol">pair <span className="t-hint" aria-hidden="true"><span className="k">[/]</span></span></label>
            <select id="field-symbol" name="symbol" className="t-sel" value={inputs.symbol} onChange={event => update('symbol', event.target.value)}>
              {RISK_ASSETS.map(asset => <option key={asset} value={asset}>{`${asset}-${pairQuote}`}</option>)}
            </select>
          </div>
          <div className="t-row">
            <span className="d">side</span>
            <Opts label="Position direction" value={inputs.side} onChange={value => update('side', value)} options={[
              { value: 'long', label: <><span className="t-hint" aria-hidden="true">[l]</span> ↗ long</>, className: 'long' },
              { value: 'short', label: <><span className="t-hint" aria-hidden="true">[s]</span> ↘ short</>, className: 'short' },
            ]} />
          </div>
          <div className="t-grid t-pair">
            <Fld label="margin" name="margin" value={inputs.margin} onChange={update} unit="USDC" error={errors.margin} min="0" />
          </div>
          <div className="t-row t-row-lev">
            <label className="d" htmlFor="field-leverage">leverage <span className="t-hint" aria-hidden="true"><span className="k">[-][+]</span></span></label>
            <span className="t-lev">
              <button type="button" className="t-btn" aria-label="Decrease leverage" onClick={() => setLeverage(leverageNumber - 1)} disabled={leverageNumber <= 1}>−</button>
              <span className="t-lev-v"><input id="field-leverage" name="leverage" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={leverageDraft ?? inputs.leverage} aria-invalid={!!errors.leverage} className="num"
                size={Math.max(1, String(leverageDraft ?? inputs.leverage).length)}
                onChange={event => { const raw = event.target.value; if (!/^\d*$/.test(raw)) return; setLeverageDraft(raw); if (raw === '' || Number(raw) <= MAX_LEVERAGE) update('leverage', raw === '' ? '' : String(Math.max(1, Number(raw)))); }}
                onBlur={() => { if (leverageDraft !== null) { update('leverage', normalizeLeverageInput(leverageDraft)); setLeverageDraft(null); } }} />×</span>
              <button type="button" className="t-btn" aria-label="Increase leverage" onClick={() => setLeverage(leverageNumber + 1)} disabled={leverageNumber >= MAX_LEVERAGE}>+</button>
            </span>
          </div>
          <Opts label="Quick leverage" className="t-chips-end" value={leverageNumber} onChange={setLeverage} options={QUICK_LEVERAGE.map(level => ({ value: level, label: `${level}×` }))} />
          {errors.leverage ? <p className="t-note r">{errors.leverage}</p>
            : leverageDraft !== null && Number(leverageDraft) > MAX_LEVERAGE ? <p className="t-note y" role="status">Leverage is capped at {MAX_LEVERAGE}× when you leave this field.</p>
            : <p className="t-note">Margin is what you put in. <span className="w">{marginNumber > 0 && leverageNumber > 0 ? `${money(marginNumber)} at ${number(leverageNumber, 2)}× controls about ${money(marginNumber * leverageNumber, 0)} of position.` : 'Position size equals margin × leverage.'}</span></p>}
          {shown && leverageNumber > 100 && <p className="t-note y">Above 100× is more than most venues offer, and liquidation sits {percent(shown.distancePercent)} from current.</p>}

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
            <Opts label="Entry price mode" value={inputs.entryMode} onChange={setEntryMode} options={[{ value: 'manual', label: 'manual' }, { value: 'live', label: 'live' }]} />
          </div>
          {inputs.entryMode === 'manual'
            ? <Fld name="entry" value={inputs.entry} onChange={update} unit="your fill price" error={errors.entry} min="0" aria-label="Your entry" />
            : <Fld name="entry" value={entryShown} placeholder="waiting for quote" readOnly unit={lockedEntry ? 'locked at first quote' : 'live entry'} aria-label="Live entry reference" />}
          {inputs.entryMode === 'live'
            ? <p className="t-note">{lockedEntry ? 'Entry is locked so your plan holds still.' : 'Entry follows every live tick.'} <button type="button" className="t-link" onClick={lockedEntry ? () => setFollowEntry(true) : lockNow}>{lockedEntry ? 'follow live' : 'lock at current'}</button></p>
            : <p className="t-note">For an existing position, enter your actual fill price.</p>}

          <div className="t-row t-row-gap">
            <span className="d">closing price</span>
            <Opts label="Closing price mode" value={inputs.priceMode} onChange={setClosingMode} options={[{ value: 'manual', label: 'manual' }, { value: 'live', label: 'live' }]} />
          </div>
          {inputs.priceMode === 'manual'
            ? <Fld name="mark" value={inputs.mark} onChange={(_, value) => setClosingPrice(value)} unit="USDC" error={errors.mark} min="0" aria-label="Closing price" />
            : <Fld name="mark" value={livePrice.price ? editablePrice(livePrice.price) : ''} placeholder="waiting for quote" readOnly unit="USDC" aria-label="Live current reference" />}

          <div className="t-hr" />
          <p className="t-note">Take profit, stop loss, fees, funding and slippage are not modelled yet.</p>
        </Panel>

        <Panel id="panel-2" className="result-panel" title={<h2 id="result-title"><K>2</K> Result</h2>} infoLabel="Result"
          info={<>Shows what the trade in <b className="k">[1]</b> would do: profit or loss at your scenario price, the estimated liquidation price, and the margin and position size behind them. The price map puts entry, the current price, your scenario and liquidation on one scale. Use the arrow keys to move the scenario. Liquidation is an estimate that assumes isolated margin and 0.5% maintenance margin; exchange rules can differ.</>} aside={<span className={stale ? 'y' : 'd'} role={stale ? 'status' : undefined}>{stale ? 'last valid result' : 'live estimate'}</span>}
          right={<span>{inputs.symbol || 'ASSET'}-{pairQuote} · {sideLabel} {leverageLabel}</span>} aria-labelledby="result-title">
          {!shown ? <div className="t-empty" role="status">
            <div className="w">{waitingForQuote ? 'Waiting for a market quote' : 'Fix the setup to see the result'}</div>
            <p className="d">{waitingForQuote ? (livePrice.error || 'The calculator will update when a price arrives. You can also switch both price fields to manual.') : `Fix ${fixFields} in the trade setup. Margin, leverage, entry and current price are all needed.`}</p>
            {waitingForQuote && <button type="button" className="t-btn" onClick={() => setInputs(previous => ({ ...previous, entryMode: 'manual', priceMode: 'manual' }))}>use manual prices</button>}
          </div> : <>
            <div className={stale ? 't-stale' : undefined}>
            <div className="t-row t-hero">
              <div>
                <div className="d">P&amp;L at scenario price <span className="w num">{plainPrice(scenarioValue)}</span></div>
                {scenarioResult
                  ? <div className={`t-big num ${scenarioIsLiquidated ? 'r' : tone(scenarioResult.gross)}`}>{scenarioIsLiquidated ? 'liquidated' : <>{signed(scenarioResult.gross)}<span className="t-big-unit"> USDC</span></>}</div>
                  : <div className="t-mid d">enter a scenario price</div>}
                <div className="d">{scenarioIsLiquidated ? 'estimated liquidation occurs first' : scenarioResult ? <><span className={tone(scenarioResult.roe)}>{signedPercent(scenarioResult.roe)}</span> return on margin, before trading costs</> : 'type a price above zero'}</div>
              </div>
              <div className="t-hero-r">
                <div className="d">Estimated Liquidation Price</div>
                <div className="t-liq num r">{price(shown.liquidation)}</div>
                <div className="d">{shown.thresholdReached ? 'current price reached level' : `${percent(shown.distancePercent)} from current · estimate on ${needsLivePrice ? 'spot price' : 'your prices'}`}</div>
              </div>
            </div>

            <div className="t-hr" />
            <div className="t-row">
              <label className="d" htmlFor="field-scenario">scenario price <span className="t-hint" aria-hidden="true"><span className="k">[←][→]</span> ±1% of entry · <span className="k">[0]</span> follow current</span></label>
              <span className="d num">{scenarioMove === null ? '—' : `${signedPercent(scenarioMove)} vs entry · ${signedPercent(scenarioVsCurrent)} vs current`}</span>
            </div>
            <Fld name="scenario" value={scenario === null ? editablePrice(shown.mark) : scenario} onChange={(_, value) => setClosingPrice(value)} unit="USDC" min="0" error={scenario !== null && !scenarioResult ? 'Enter a price above zero' : undefined} />
            <input type="range" className={`t-range ${scenarioResult ? '' : 't-idle'}`} aria-label="Scenario price slider" min={sliderMin} max={sliderMax} step={(sliderMax - sliderMin) / 1000 || 0.0001} value={sliderValue} style={{ '--range-fill': sliderFill }} onChange={event => setClosingPrice(editablePrice(Number(event.target.value)))} />
            <div className="t-row t-row-flush d num"><span>{plainPrice(sliderMin)}</span><span>{plainPrice(sliderMax)}</span></div>
            <Opts label="Scenario move from entry" className="t-chips-pct" value={scenarioMove === null ? null : SCENARIO_MOVES.find(move => Math.abs(move - scenarioMove) < 0.01)} onChange={move => setClosingPrice(editablePrice(shown.entry * (1 + move / 100)))}
              options={SCENARIO_MOVES.map(move => ({ value: move, label: `${move > 0 ? '+' : move < 0 ? '−' : ''}${Math.abs(move)}%`, className: 'num' }))} />
            {seeded && <p className="t-note">Starting scenario: 5% against your {sideLabel}. Press <span className="k">[0]</span> to follow the current price.</p>}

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
              {planDead ? <span className="t-note r">This plan is liquidated at the scenario price. Lower the leverage before you practise it.</span>
                : <span className="t-note">{needsLivePrice ? 'Spot last trade is a reference; check the perp mark on your exchange.' : 'Liquidation is an estimate; check your exchange.'}</span>}
              <span className="t-actions">
                {planDead ? <button type="button" className="t-btn" disabled><span className="k">[p]</span> make a paper call</button>
                  : <a className="t-btn" href={paperHref}><span className="k">[p]</span> make a paper call</a>}
                <button type="button" className="t-btn" onClick={share}><span className="k">[c]</span> {copied ? 'link copied' : 'copy trade link'}</button>
              </span>
            </div>
            </div>
          </>}
        </Panel>
      </div>

      {trade && <>
        <Panel id="panel-3" infoLabel="Leverage comparison" info={<>Repeats the same trade at other leverage levels, with each one’s liquidation price and result at your scenario. Select a row to use that leverage.</>} title={<h2><K>3</K> Leverage comparison</h2>}>
          <p className="d t-lead">The same margin and scenario price at other leverage levels. Select a row to use it.</p>
          <div className="t-scroll"><table className="t-table num">
            <thead><tr><th className="l t-cur-col" aria-hidden="true" /><th className="l">leverage</th><th>position</th><th>liquidation</th><th>distance to liq.</th><th>P&amp;L @ scenario</th><th>return on margin</th></tr></thead>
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

      <details className="t-details t-market" open={marketOpen} onToggle={event => setMarketOpen(event.currentTarget.open)}>
        <summary>market context <span className="d">· chart, news, funding</span></summary>
        <CandleChart asset={inputs.symbol} source={inputs.priceSource} onSourceChange={value => update('priceSource', value)} liquidation={shown?.liquidation} />
        <MoveNote key={`move-${inputs.symbol}`} asset={inputs.symbol} />
        <PerpMarkets key={`perps-${inputs.symbol}`} asset={inputs.symbol} side={inputs.side} />
      </details>

      <div className="t-grid t-g2">
        <Panel id="panel-7" title={<h2><K>7</K> Target a liquidation price</h2>} infoLabel="Target a liquidation price" info={<>Work backwards: enter a price and estimate the leverage that would put liquidation near it. Exchange rules and fees can move the real level.</>}>
          <p className="d t-lead">Find the leverage that puts the estimated liquidation at your chosen price.</p>
          <div className="t-grid t-pair">
            <Fld label="desired liquidation" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} unit="USDC" error={errors.desiredLiquidation} min="0" />
            <div>
              <div className="d">estimated leverage</div>
              <div className={`t-mid num ${trade?.requiredLeverage ? 'w' : 'd'}`}>{trade?.requiredLeverage ? `${number(trade.requiredLeverage, 1)}×` : '—'}</div>
              <p className="t-note">{!trade ? 'Complete the trade setup to see an estimated leverage.' : trade.requiredLeverage ? `round down to ${Math.floor(trade.requiredLeverage)}× to keep the liquidation at or beyond ${plainPrice(trade.desired)}` : <><span className="y">!</span> pick a price on the liquidation side of entry ({trade.direction === 1 ? 'below' : 'above'} {plainPrice(trade.entry)}) reachable within 1–{MAX_LEVERAGE}×</>}</p>
            </div>
          </div>
        </Panel>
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

    {view === 'perp-planner' && shown && !resultVisible && <button type="button" className="t-mobile-bar" onClick={() => document.getElementById('panel-2')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
      <span><span className="d">P&amp;L</span> <span className={scenarioIsLiquidated ? 'r' : tone(scenarioResult?.gross)}>{scenarioIsLiquidated ? 'liquidated' : signedMoney(scenarioResult?.gross)}</span></span>
      <span><span className="d">liq</span> <span className="r">{price(shown.liquidation)}</span></span>
    </button>}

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
          <div><span className="k">p</span> practise this plan</div><div><span className="k">1–8</span> jump to panel</div>
          <div><span className="k">w</span> wallet</div><div><span className="k">T</span> theme</div>
          <div><span className="k">paper:</span> Enter arena · u/d call</div><div><span className="k">paper:</span> m market · x close</div>
          <div><span className="k">?</span> this help</div>
        </div>
      </div>
    </div>}
  </div>;
}

export default App;
