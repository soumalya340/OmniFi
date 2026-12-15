import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, Copy, Info, AlertTriangle, SlidersHorizontal, Crosshair, Activity, Minus, Plus } from 'lucide-react';
import { calculateTrade, compareLeverages, DEFAULTS, MAX_LEVERAGE, normalizeLeverageInput, withBasicScenario } from './calculations.js';
import { PRICE_SOURCES, normalizeAsset, resolveTradePrices } from './priceFeed.js';
import { useLivePrice } from './useLivePrice.js';
import TradingViewChart from './TradingViewChart.jsx';
import PerpMarkets from './PerpMarkets.jsx';
import MoveNote from './MoveNote.jsx';
import Strategies from './Strategies.jsx';
import Lp from './Lp.jsx';
import LpToolkit from './LpToolkit.jsx';
import WalletButton from './WalletButton.jsx';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field as UiField, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const SOURCE_ITEMS = [
  { value: 'binance', label: 'Binance Spot · USDC' },
  { value: 'coinbase', label: 'Coinbase Exchange · USDC' },
];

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

// A numeric input with its unit, built from shadcn Field + InputGroup.
function Field({ label, name, value, onChange, suffix, hint, error, min, step = 'any', disabled }) {
  const id = `field-${name}`;
  return <UiField data-invalid={error ? true : undefined} data-disabled={disabled ? true : undefined}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <InputGroup className="h-10">
      <InputGroupInput id={id} name={name} type="number" inputMode="decimal" min={min} step={step} value={value} disabled={disabled} onChange={event => onChange(name, event.target.value)} aria-invalid={!!error} autoComplete="off" className="num" />
      {suffix && <InputGroupAddon align="inline-end"><InputGroupText>{suffix}</InputGroupText></InputGroupAddon>}
    </InputGroup>
    {error ? <FieldError>{error}</FieldError> : hint ? <FieldDescription>{hint}</FieldDescription> : null}
  </UiField>;
}

function LeverageField({ value, onChange, error }) {
  const current = Number(value);
  const step = amount => onChange('leverage', String(Math.max(1, Math.min(MAX_LEVERAGE, (Number.isInteger(current) ? current : 0) + amount))));
  return <UiField data-invalid={error ? true : undefined}>
    <FieldLabel htmlFor="field-leverage">Leverage</FieldLabel>
    <InputGroup className="h-10">
      <InputGroupAddon align="inline-start"><InputGroupButton size="icon-sm" aria-label="Decrease leverage" onClick={() => step(-1)} disabled={current <= 1}><Minus /></InputGroupButton></InputGroupAddon>
      <InputGroupInput id="field-leverage" name="leverage" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={value} aria-invalid={!!error} className="num text-center" onChange={event => { const next = normalizeLeverageInput(event.target.value); if (next !== null) onChange('leverage', next); }} />
      <InputGroupAddon align="inline-end"><InputGroupText>×</InputGroupText><InputGroupButton size="icon-sm" aria-label="Increase leverage" onClick={() => step(1)} disabled={current >= MAX_LEVERAGE}><Plus /></InputGroupButton></InputGroupAddon>
    </InputGroup>
    {error ? <FieldError>{error}</FieldError> : <FieldDescription>Whole numbers only, 1–{MAX_LEVERAGE}×</FieldDescription>}
  </UiField>;
}

// Two to three mutually exclusive choices; Base UI toggle groups hold an array value.
function Choice({ label, value, onChange, options, size = 'sm', className }) {
  return <ToggleGroup aria-label={label} variant="outline" size={size} spacing={0} value={[value]} onValueChange={next => next[0] && onChange(next[0])} className={className}>
    {options.map(option => <ToggleGroupItem key={option.value} value={option.value} className={option.className}>{option.label}</ToggleGroupItem>)}
  </ToggleGroup>;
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

const views = { 'risk-calc': 'Risk Calc', strategies: 'Strategies', lp: 'LP management', 'lp-toolkit': 'LP Toolkit' };
const networkName = /devnet/i.test(import.meta.env.VITE_SOLANA_RPC_URL || 'devnet') ? 'Solana Devnet' : /testnet/i.test(import.meta.env.VITE_SOLANA_RPC_URL || '') ? 'Solana Testnet' : 'Solana Mainnet';

function App() {
  const [inputs, setInputs] = useState(readInitial);
  const [hash, setHash] = useState(() => location.hash);
  const [route, ...path] = hash.slice(1).split('/');
  const view = Object.hasOwn(views, route) ? route : 'risk-calc';
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('omnifi-terminal-theme') || 'mono'; } catch { return 'mono'; } });
  const [helpOpen, setHelpOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scenario, setScenario] = useState(() => new URLSearchParams(location.search).get('scenario'));
  const [activeTab, setActiveTab] = useState('overview');
  const needsLivePrice = inputs.entryMode === 'live' || inputs.priceMode === 'live';
  const livePrice = useLivePrice(view === 'risk-calc' && needsLivePrice, inputs.priceSource, inputs.symbol);
  const effectiveInputs = useMemo(() => withBasicScenario(resolveTradePrices(inputs, livePrice.priceText)), [inputs, livePrice.priceText]);
  const { trade, errors } = useMemo(() => calculateTrade(effectiveInputs), [effectiveInputs]);
  const comparisons = useMemo(() => trade ? compareLeverages(effectiveInputs) : [], [effectiveInputs, trade]);

  useEffect(() => { document.documentElement.dataset.theme = `terminal-${theme}`; try { localStorage.setItem('omnifi-terminal-theme', theme); } catch {} }, [theme]);
  useEffect(() => { document.title = `${views[view]} | OmniFi`; }, [view]);
  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch {} }, [inputs]);
  useEffect(() => {
    const syncView = () => { setHash(location.hash); };
    window.addEventListener('hashchange', syncView);
    window.addEventListener('popstate', syncView);
    return () => { window.removeEventListener('hashchange', syncView); window.removeEventListener('popstate', syncView); };
  }, []);
  useEffect(() => {
    const onKey = event => {
      if (event.key === 'Escape') { setHelpOpen(false); document.activeElement?.blur?.(); return; }
      if (event.altKey || event.ctrlKey || event.metaKey || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable) return;
      const key = event.key;
      if (key === '?') { setHelpOpen(open => !open); return; }
      if (key === 'T') { setTheme(current => current === 'mono' ? 'violet' : 'mono'); return; }
      const routes = { r: 'risk-calc', p: 'strategies', l: 'lp-toolkit' };
      if (routes[key.toLowerCase()]) { location.hash = routes[key.toLowerCase()]; return; }
      if (view !== 'risk-calc') return;
      if (key === '/') { event.preventDefault(); document.getElementById('symbol')?.focus(); }
      if (key === 'c') share();
      if (key === '+' || key === '=') update('leverage', String(Math.min(MAX_LEVERAGE, Number(inputs.leverage) + 1)));
      if (key === '-') update('leverage', String(Math.max(1, Number(inputs.leverage) - 1)));
      if (key === '0' && trade) setScenario(editablePrice(trade.entry));
      if ((key === 'ArrowLeft' || key === 'ArrowRight') && trade) { event.preventDefault(); setScenario(editablePrice(Math.max(0.0000000001, (scenarioValue || trade.entry) + trade.entry * (key === 'ArrowRight' ? 0.01 : -0.01)))); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const update = (name, value) => setInputs(previous => ({ ...previous, [name]: value }));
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

  const waitingForQuote = needsLivePrice && !livePrice.price;
  const sliderValue = trade ? (scenarioResult ? scenarioValue : trade.mark) : 0;
  const feedLabel = { live: 'Live', stale: 'Stale', unavailable: 'No quote', invalid: 'No quote', reconnecting: 'Reconnecting' }[livePrice.status] || 'Connecting';

  return <div className="app-shell">
    <header className="topbar">
      <nav className="terminal-nav" aria-label="Main menu">
        <a href="#risk-calc" aria-current={view === 'risk-calc' ? 'page' : undefined}><b>[R]</b> Risk Calc</a>
        <a href="#strategies" aria-current={view === 'strategies' ? 'page' : undefined}><b>[P]</b> Paper trade</a>
        <a href="#lp-toolkit" aria-current={view === 'lp-toolkit' ? 'page' : undefined}><b>[L]</b> LP Toolkit</a>
        <a href="#lp" aria-current={view === 'lp' ? 'page' : undefined}><b>[M]</b> LP management</a>
        <button type="button" onClick={() => setTheme(current => current === 'mono' ? 'violet' : 'mono')}><b>[T]</b> theme</button>
        <button type="button" onClick={() => setHelpOpen(true)}><b>[?]</b> help</button>
      </nav>
      <div className="topbar-inner">
        <div className="ofi-left"><div className="brand"><span className="brand-mark"><Activity size={28} strokeWidth={1.5} aria-hidden="true" /></span><span className="brand-name">OMNIFI</span><span className="brand-tag">perp planner · {views[view].toLowerCase()}</span></div></div>
        <div className="terminal-connection"><span><b>[C]</b> <i aria-hidden="true" /> {networkName}</span><WalletButton /></div>
      </div>
    </header>

    <main className="main-content">
      {view === 'strategies' ? <Strategies path={path} /> : view === 'lp' ? <Lp path={path} /> : view === 'lp-toolkit' ? <LpToolkit /> : <>
      <div className="terminal-intro" id="risk-calc">
        <section className="panel terminal-status"><h2><b>[W]</b> Wallet</h2><p>Connect a Solana wallet above.</p><p><b>Status</b> Ready. <span>Planning tool, estimates only, no orders placed.</span></p></section>
        <section className="panel terminal-go"><h2><b>[g]</b> Go</h2><div><a href="#strategies">[P] paper trade a strategy ↗</a><button type="button" onClick={share}>[c] {copied ? 'link copied' : 'copy trade link'}</button><a href="#lp-toolkit">[L] explore pools ↗</a></div></section>
      </div>

      <TradingViewChart asset={inputs.symbol} source={inputs.priceSource} theme="dark" onSourceChange={value => update('priceSource', value)} />

      <div className="workspace-grid">
        <section className="panel ticket-panel" aria-labelledby="ticket-title">
          <div className="panel-title-row"><div><div className="panel-kicker">Your position</div><h2 id="ticket-title">Trade setup</h2></div></div>
          <Choice label="Position direction" size="lg" value={inputs.side} onChange={value => update('side', value)} className="mt-5 w-full" options={[
            { value: 'long', label: <><ArrowUpRight data-icon="inline-start" /> Long</>, className: 'flex-1 aria-pressed:bg-positive/10 aria-pressed:text-positive' },
            { value: 'short', label: <><ArrowDownRight data-icon="inline-start" /> Short</>, className: 'flex-1 aria-pressed:bg-negative/10 aria-pressed:text-negative' },
          ]} />

          <div className="form-block"><div className="block-heading"><span>Position</span></div>
            <FieldGroup className="gap-4">
              <div className="field-grid">
                <UiField>
                  <FieldLabel htmlFor="symbol">Asset symbol</FieldLabel>
                  <InputGroup className="h-10"><InputGroupInput id="symbol" type="text" maxLength={10} value={inputs.symbol} onChange={event => update('symbol', normalizeAsset(event.target.value))} autoComplete="off" /><InputGroupAddon align="inline-end"><InputGroupText>/ USDC</InputGroupText></InputGroupAddon></InputGroup>
                  <FieldDescription>Base asset, such as BTC or SOL</FieldDescription>
                </UiField>
                <Field label="Margin" name="margin" value={inputs.margin} onChange={update} suffix="USDC" error={errors.margin} min="0" />
              </div>
              <LeverageField value={inputs.leverage} onChange={update} error={errors.leverage} />
            </FieldGroup>
            <p className="margin-explainer"><Info size={16} strokeWidth={1.5} /> <span><b>Margin is what you put in.</b> {Number(inputs.margin) > 0 && Number(inputs.leverage) > 0 ? `${money(Number(inputs.margin))} at ${number(Number(inputs.leverage), 2)}× controls about ${money(Number(inputs.margin) * Number(inputs.leverage), 0)} of position.` : 'Position size equals margin × leverage.'}</span></p>
          </div>

          <div className="form-block"><div className="block-heading"><span>Price levels</span></div>
            {needsLivePrice && <div className="live-price-box">
              <UiField orientation="horizontal" className="justify-between">
                <FieldLabel htmlFor="price-source">Live market source</FieldLabel>
                <Select items={SOURCE_ITEMS} value={inputs.priceSource} onValueChange={value => value && update('priceSource', value)}>
                  <SelectTrigger id="price-source" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectGroup>{SOURCE_ITEMS.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectGroup></SelectContent>
                </Select>
              </UiField>
              <div className="live-price-main"><output aria-live="polite">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'}</output><Badge variant="outline" className={cn(livePrice.status === 'live' && 'text-positive', ['stale', 'unavailable', 'invalid'].includes(livePrice.status) && 'text-negative')}><span className="live-dot" />{feedLabel}</Badge></div>
              <p className="feed-detail">{livePrice.error || `${PRICE_SOURCES[inputs.priceSource].name} ${inputs.symbol || 'ASSET'}/${PRICE_SOURCES[inputs.priceSource].quote} last trade${livePrice.receivedAt ? ` · updated ${new Date(livePrice.receivedAt).toLocaleTimeString()}` : ''}`}</p>
              <p className="feed-note">Spot last trade, not a perp mark price. Live prices require a listed {inputs.symbol || 'asset'}/USDC market.</p>
            </div>}
            <div className="price-control"><div className="price-control-head"><span>Entry price</span><Choice label="Entry price mode" value={inputs.entryMode} onChange={value => update('entryMode', value)} options={[{ value: 'manual', label: 'Manual' }, { value: 'live', label: 'Use live' }]} /></div>
              {inputs.entryMode === 'manual' ? <Field label="Your entry" name="entry" value={inputs.entry} onChange={update} suffix="USDC" error={errors.entry} min="0" /> : <><div className="selected-live-price">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'} <span>Live entry reference</span></div><small className="price-control-note">For an existing position, enter your actual fill price manually</small></>}
            </div>
            <div className="price-control"><div className="price-control-head"><span>Current / test price</span><Choice label="Current price mode" value={inputs.priceMode} onChange={value => update('priceMode', value)} options={[{ value: 'live', label: 'Live' }, { value: 'manual', label: 'Set price' }]} /></div>
              {inputs.priceMode === 'manual' ? <Field label="Price to test" name="mark" value={inputs.mark} onChange={update} suffix="USDC" error={errors.mark} min="0" hint="See how this price affects the position" /> : <div className="selected-live-price">{livePrice.price ? price(livePrice.price) : 'Waiting for quote…'} <span>Live current reference</span></div>}
            </div>
          </div>

          <Collapsible className="pt-3">
            <CollapsibleTrigger render={<Button variant="ghost" className="w-full justify-start text-muted-foreground [&[data-panel-open]_.details-chevron]:rotate-180" />}>
              <SlidersHorizontal data-icon="inline-start" /> Advanced controls <Badge variant="outline">Coming later</Badge><ChevronDown data-icon="inline-end" className="details-chevron ml-auto transition-transform" />
            </CollapsibleTrigger>
            <CollapsibleContent className="assumptions-body pt-2">
              <p>Take profit, stop loss, and trading costs are kept for a future update. They do not affect the current P&L.</p>
              <div className="field-grid">
                <Field disabled label="Take profit" name="target" value={inputs.target} onChange={update} suffix="USDC" min="0" />
                <Field disabled label="Stop loss" name="stop" value={inputs.stop} onChange={update} suffix="USDC" min="0" />
                <Field disabled label="Maintenance margin" name="maintenance" value={inputs.maintenance} onChange={update} suffix="%" min="0" />
                <Field disabled label="Opening fee" name="openFee" value={inputs.openFee} onChange={update} suffix="%" min="0" />
                <Field disabled label="Closing fee" name="closeFee" value={inputs.closeFee} onChange={update} suffix="%" min="0" />
                <Field disabled label="Exit slippage" name="slippage" value={inputs.slippage} onChange={update} suffix="%" min="0" />
                <Field disabled label="Funding / interval" name="fundingRate" value={inputs.fundingRate} onChange={update} suffix="%" />
                <Field disabled label="Funding intervals" name="fundingIntervals" value={inputs.fundingIntervals} onChange={update} min="0" step="1" />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </section>

        <section className="panel result-panel" aria-labelledby="result-title">
          <div className="panel-title-row result-header"><div><div className="panel-kicker">Live estimate</div><h2 id="result-title">Position outlook</h2></div><span className="result-symbol">{inputs.symbol || 'ASSET'}<span> / USDC</span></span></div>
          {!trade ? <Empty className="empty-result">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Crosshair /></EmptyMedia>
              <EmptyTitle>{waitingForQuote ? 'Waiting for a market quote' : 'Enter a valid setup'}</EmptyTitle>
              <EmptyDescription>{waitingForQuote ? (livePrice.error || 'The calculator will update when a price arrives. You can also switch both price fields to manual.') : 'Margin, leverage, entry, and current price are needed to calculate the position.'}</EmptyDescription>
            </EmptyHeader>
            {waitingForQuote && <EmptyContent><Button variant="outline" onClick={() => setInputs(previous => ({ ...previous, entryMode: 'manual', priceMode: 'manual' }))}>Use manual prices</Button></EmptyContent>}
          </Empty> : <>
            <div className={`hero-result ${scenarioIsLiquidated || scenarioResult?.gross < 0 ? 'loss' : scenarioResult?.gross > 0 ? 'gain' : 'neutral'}`}><div className="result-topline"><span>P&L at scenario price</span><span>{inputs.side === 'long' ? 'Long' : 'Short'}, {number(trade.leverage, 2)}×</span></div><div className={`result-amount ${scenarioIsLiquidated ? 'is-word' : scenarioResult ? tone(scenarioResult.gross) : ''}`}>{scenarioIsLiquidated ? 'Liquidated' : scenarioResult ? <Amount text={signedMoney(scenarioResult.gross)} /> : '—'}</div><div className="result-footline"><span>{scenarioIsLiquidated ? 'Estimated liquidation occurs first' : scenarioResult ? `${percent(scenarioResult.roe)} return on your margin` : 'Choose a scenario price'}</span><span>Before trading costs</span></div></div>
            <div className="slider-card">
              <div className="slider-heading"><span>Explore a price move</span><span>{scenarioMove === null ? '—' : `${scenarioMove > 0 ? '+' : ''}${percent(scenarioMove)} from entry`}</span></div>
              <Field label="Scenario price" name="scenario" value={scenario === null ? editablePrice(trade.mark) : scenario} onChange={(_, value) => setScenario(value)} suffix="USDC" min="0" error={scenario !== null && !scenarioResult ? 'Enter a price above zero' : undefined} />
              <Slider className="my-5" aria-label="Scenario price slider" min={sliderMin} max={sliderMax} step={(sliderMax - sliderMin) / 1000 || 0.0001} value={[sliderValue]} onValueChange={next => setScenario(editablePrice(Array.isArray(next) ? next[0] : next))} />
              <div className="slider-range"><span>{price(sliderMin)}</span><span>{price(sliderMax)}</span></div>
              <div className="slider-presets">{[-20, -10, 0, 10, 20].map(move => <Button key={move} variant="outline" size="sm" className="num" onClick={() => setScenario(editablePrice(trade.entry * (1 + move / 100)))}>{move > 0 ? '+' : move < 0 ? '−' : ''}{Math.abs(move)}%</Button>)}</div>
            </div>
            <div className="metric-grid"><Metric label="Margin you put in" value={money(trade.margin)} detail="Your committed funds" /><Metric label="Position size" value={money(trade.notional, 0)} detail={`${number(trade.quantity, 5)} ${inputs.symbol || 'units'}`} /><Metric label="Liquidation estimate" value={price(trade.liquidation)} detail={trade.thresholdReached ? 'Current price reached level' : `${percent(trade.distancePercent)} from current`} className="liq" /><Metric label="P&L at current price" value={trade.thresholdReached ? 'Liq. first' : signedMoney(trade.current.gross)} detail={trade.thresholdReached ? 'Estimate only' : `${percent(trade.current.roe)} on margin`} className={trade.thresholdReached ? 'negative' : tone(trade.current.gross)} /><Metric label="Per 1 USDC price move" value={money(trade.quantity)} detail="Position quantity × 1" /><Metric label="Break-even price" value={price(trade.entry)} detail="Before trading costs" /></div>
            <PriceLadder trade={trade} scenarioPrice={scenarioResult?.price} scenarioTone={scenarioIsLiquidated ? 'negative' : tone(scenarioResult?.gross)} />
            {warnings.length > 0 && <div className="warnings" role="status">{warnings.map(warning => <Alert key={warning}><AlertTriangle /><AlertDescription>{warning}</AlertDescription></Alert>)}</div>}
            <div className="result-bottom"><span><Info size={16} strokeWidth={1.5} /> {needsLivePrice ? 'Spot last trade is a reference; check the perp mark on your exchange.' : 'Liquidation is an estimate; check your exchange.'}</span><Button variant="outline" onClick={share}>{copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}{copied ? 'Copied' : 'Copy trade link'}</Button></div>
          </>}
        </section>
      </div>

      <MoveNote key={inputs.symbol} asset={inputs.symbol} />
      <PerpMarkets key={inputs.symbol} asset={inputs.symbol} side={inputs.side} />

      {trade && <>
        <section className="panel analysis-panel" aria-label="Trade analysis">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-0">
            <TabsList variant="line" aria-label="Analysis views" className="mx-5 mt-4">
              <TabsTrigger value="overview">Your margin</TabsTrigger>
              <TabsTrigger value="comparison">Leverage comparison</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="scenario-content">
              <div className="scenario-intro"><div><h2>What happens to your margin?</h2><p>The slider above changes the scenario price and these results.</p></div></div>
              <div className="scenario-results"><Metric label="Your margin" value={money(trade.margin)} detail="Funds committed" /><Metric label="Position controlled" value={money(trade.notional, 0)} detail={`${number(trade.leverage, 2)}× leverage`} /><Metric label="Price move" value={scenarioMove === null ? '—' : `${scenarioMove > 0 ? '+' : ''}${percent(scenarioMove)}`} detail="From entry to scenario" /><Metric label="Return on margin" value={scenarioIsLiquidated ? 'Liquidated' : percent(scenarioResult?.roe)} detail={scenarioIsLiquidated ? 'Before scenario exit' : 'Before trading costs'} className={scenarioIsLiquidated ? 'negative' : tone(scenarioResult?.roe)} /></div>
            </TabsContent>
            <TabsContent value="comparison" className="comparison-content">
              <div className="comparison-intro"><div><h2>Same margin, different leverage</h2></div><p>P&L uses the scenario price set by the slider above.</p></div>
              <Table className="mt-5">
                <TableHeader><TableRow><TableHead>Leverage</TableHead><TableHead className="text-right">Position</TableHead><TableHead className="text-right">Liquidation</TableHead><TableHead className="text-right">Room from current</TableHead><TableHead className="text-right">Scenario P&L</TableHead><TableHead className="text-right">Return on margin</TableHead></TableRow></TableHeader>
                <TableBody>{comparisons.map(row => {
                  const outcome = row.atPrice(scenarioValue);
                  const liquidated = row.thresholdReached || (outcome && (row.direction === 1 ? scenarioValue <= row.liquidation : scenarioValue >= row.liquidation));
                  const isCurrent = row.level === trade.leverage;
                  return <TableRow key={row.level} data-state={isCurrent ? 'selected' : undefined}>
                    <TableCell className="num"><span className="leverage-cell">{number(row.level, 2)}× {isCurrent && <Badge variant="outline">Current</Badge>}</span></TableCell>
                    <TableCell className="num text-right">{money(row.notional, 0)}</TableCell>
                    <TableCell className="num liq-cell text-right">{price(row.liquidation)}</TableCell>
                    <TableCell className="num text-right">{row.thresholdReached ? <span className="negative">Reached</span> : percent(row.distancePercent)}</TableCell>
                    <TableCell className={`num text-right ${liquidated ? 'negative' : tone(outcome?.gross)}`}>{liquidated ? 'Liq. first' : signedMoney(outcome?.gross)}</TableCell>
                    <TableCell className={`num text-right ${liquidated ? 'negative' : tone(outcome?.roe)}`}>{liquidated ? '—' : percent(outcome?.roe)}</TableCell>
                  </TableRow>;
                })}</TableBody>
              </Table>
            </TabsContent>
          </Tabs>
        </section>

        <div className="lower-grid"><section className="panel inverse-panel"><h2>Target a liquidation price</h2><p>Find the leverage that produces an estimated liquidation level at your chosen price.</p><div className="inverse-body"><Field label="Desired liquidation price" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} suffix="USDC" error={errors.desiredLiquidation} min="0" /><div className="inverse-answer"><span>Estimated leverage</span><strong>{trade.requiredLeverage ? `${Math.floor(trade.requiredLeverage)}×` : '—'}</strong><small>{trade.requiredLeverage ? `Rounded down, ${money(trade.margin)} margin` : 'Choose a price on the liquidation side of entry within 1–250×.'}</small></div></div></section><section className="panel notes-panel"><h2>How it works</h2><div className="formula-list"><div><p><b>Position</b> = margin × leverage. Quantity = position ÷ entry price.</p></div><div><p><b>P&L</b> = direction × (scenario price − entry price) × quantity. Trading costs are excluded.</p></div><div><p><b>Liquidation</b> assumes isolated margin and 0.5% maintenance. Exchange rules can differ.</p></div></div><div className="source-links"><a href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2" target="_blank" rel="noreferrer">P&L reference <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" /></a><a href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process" target="_blank" rel="noreferrer">Liquidation reference <ArrowUpRight size={14} strokeWidth={1.5} aria-hidden="true" /></a></div></section></div>
      </>}
      </>}
      <footer className="footer"><span><b>[R]</b> risk calc</span><span><b>[P]</b> paper trade</span><span><b>[L]</b> LP toolkit</span><span><b>[T]</b> theme</span><span><b>[?]</b> help</span><span className="footer-end">OmniFi · estimates only</span></footer>
    </main>
    {helpOpen && <div className="terminal-help-backdrop" onClick={() => setHelpOpen(false)}><div className="panel terminal-help" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={event => event.stopPropagation()}><h2>[?] Keyboard shortcuts</h2><button className="terminal-help-close" type="button" onClick={() => setHelpOpen(false)} aria-label="Close help">×</button><div><span>R / P / L</span> switch page<br/><span>T</span> switch theme<br/><span>?</span> open help<br/><span>/</span> focus asset<br/><span>+ / −</span> leverage<br/><span>← / →</span> scenario ±1%<br/><span>0</span> reset scenario<br/><span>c</span> copy trade link<br/><span>Esc</span> close help</div></div></div>}
  </div>;
}

export default App;
