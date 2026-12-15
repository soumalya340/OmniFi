import InfoButton from './InfoButton.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeAsset } from './priceFeed.js';
import { tradingViewChartUrl, tradingViewSymbol } from './tradingView.js';
import { TradingViewEmbed } from './TradingViewChart.jsx';

export const CHART_FRAMES = ['1m', '30m', '1h', '4h', '1D'];
const EXCHANGES = [{ value: 'binance', label: 'Binance' }, { value: 'coinbase', label: 'Coinbase' }];
// Coinbase has no 30m or 4h candles, so those are built from 15m and 1h ones.
const COINBASE = { '1m': [60, 1], '30m': [900, 2], '1h': [3600, 1], '4h': [3600, 4], '1D': [86400, 1] };
const BINANCE = { '1m': '1m', '30m': '30m', '1h': '1h', '4h': '4h', '1D': '1d' };
const TV_INTERVAL = { '1m': '1', '30m': '30', '1h': '60', '4h': '240', '1D': 'D' };
const VIEW_KEY = 'omnifi-chart-view';
const typing = target => /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;

export function chartUrl(source, asset, frame) {
  const base = normalizeAsset(asset);
  if (source === 'coinbase') return `https://api.exchange.coinbase.com/products/${base}-USD/candles?granularity=${COINBASE[frame][0]}`;
  return `https://data-api.binance.vision/api/v3/klines?symbol=${base}USDC&interval=${BINANCE[frame]}&limit=150`;
}

export function parseCandles(source, frame, rows) {
  if (!Array.isArray(rows)) throw new Error('Invalid candle response');
  if (source !== 'coinbase') return rows.map(r => ({ t: Number(r[0]), o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })).slice(-150);
  const bars = rows.map(r => ({ t: r[0] * 1000, l: +r[1], h: +r[2], o: +r[3], c: +r[4], v: +r[5] })).reverse();
  const group = COINBASE[frame][1];
  if (group === 1) return bars.slice(-150);
  const out = [];
  for (let i = bars.length % group; i < bars.length; i += group) {
    const part = bars.slice(i, i + group);
    out.push({ t: part[0].t, o: part[0].o, c: part.at(-1).c, h: Math.max(...part.map(b => b.h)), l: Math.min(...part.map(b => b.l)), v: part.reduce((s, b) => s + b.v, 0) });
  }
  return out.slice(-150);
}

const axisLabel = (t, frame) => {
  const d = new Date(t);
  if (frame === '1D') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (frame === '1h' || frame === '4h') return String(d.getDate());
  return d.toTimeString().slice(0, 5);
};
const fixed = v => v.toFixed(v < 1 ? 4 : 2);

function Plot({ candles, frame, liquidation }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const H = 330, R = 64, VB = 50, ph = H - VB - 24, W = width;
  const hi = Math.max(...candles.map(c => c.h)), lo = Math.min(...candles.map(c => c.l));
  const span = hi - lo || hi * 0.01 || 1;
  const y = v => 8 + (hi - v) / span * (ph - 8);
  const cw = (W - R) / candles.length, vmax = Math.max(...candles.map(c => c.v)) || 1;
  const step = Number((span / 5).toPrecision(1)) || span / 5;
  const grid = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(v);
  const last = candles.at(-1);
  // One label per new day on hourly frames, otherwise evenly spaced.
  const every = Math.max(1, Math.round(candles.length / 11));
  const ticks = candles.map((c, i) => {
    if (frame === '1h' || frame === '4h') return i > 0 && new Date(c.t).getDate() !== new Date(candles[i - 1].t).getDate();
    return i % every === 0;
  });
  const nearLast = v => Math.abs(y(v) - y(candles.at(-1).c)) < 14;
  const showLiq = Number.isFinite(liquidation) && liquidation > lo && liquidation < hi;
  return <svg ref={ref} className="t-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Candles, last close ${fixed(last.c)}`}>
    {grid.map(v => <g key={v}><line x1="0" x2={W - R} y1={y(v)} y2={y(v)} className="t-gridline" />{!nearLast(v) && <text x={W - R + 8} y={y(v) + 4} className="t-axis">{fixed(v)}</text>}</g>)}
    {candles.map((c, i) => {
      const x = i * cw + cw / 2, up = c.c >= c.o;
      return <g key={c.t} className={up ? 't-up' : 't-dn'}>
        <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} />
        <rect x={x - cw * 0.32} y={y(Math.max(c.o, c.c))} width={cw * 0.64} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} />
        <rect x={x - cw * 0.32} y={H - 24 - c.v / vmax * VB} width={cw * 0.64} height={c.v / vmax * VB} opacity=".35" />
      </g>;
    })}
    {candles.map((c, i) => ticks[i] && <text key={c.t} x={i * cw + cw / 2} y={H - 6} className="t-axis" textAnchor="middle">{axisLabel(c.t, frame)}</text>)}
    <line x1="0" x2={W - R} y1={y(last.c)} y2={y(last.c)} className="t-last" />
    <rect x={W - R + 2} y={y(last.c) - 9} width={R - 4} height="18" className="t-last-tag" />
    <text x={W - R + 8} y={y(last.c) + 4} className="t-last-text">{fixed(last.c)}</text>
    {Number.isFinite(liquidation) && liquidation > 0 && !showLiq && <text x="6" y={liquidation >= hi ? 14 : ph - 4} className="t-liq-text">liq {fixed(liquidation)} {liquidation >= hi ? '↑' : '↓'} off chart</text>}
    {showLiq && <><line x1="0" x2={W - R} y1={y(liquidation)} y2={y(liquidation)} className="t-liq" /><text x="6" y={y(liquidation) - 5} className="t-liq-text">liq {fixed(liquidation)}</text></>}
  </svg>;
}

function Opts({ mode, setMode }) {
  return <span className="t-chips" role="group" aria-label="Chart view">
    <span className="k">[v]</span>
    <button type="button" className="t-opt" aria-pressed={mode === 'tv'} onClick={() => setMode('tv')}>tradingview</button>
    <button type="button" className="t-opt" aria-pressed={mode === 'candles'} onClick={() => setMode('candles')}>candles + liq</button>
  </span>;
}

export default function CandleChart({ asset, source, onSourceChange, liquidation }) {
  const [frame, setFrame] = useState('1h');
  // The candle view is the default because it draws the liquidation line; TradingView stays one key away.
  const [mode, setMode] = useState(() => { try { return localStorage.getItem(VIEW_KEY) === 'tv' ? 'tv' : 'candles'; } catch { return 'candles'; } });
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => { try { localStorage.setItem(VIEW_KEY, mode); } catch {} }, [mode]);
  useEffect(() => {
    const onKey = event => {
      if (event.key !== 'v' || event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
      setMode(current => current === 'tv' ? 'candles' : 'tv');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const [settled, setSettled] = useState(asset);
  useEffect(() => { const t = setTimeout(() => setSettled(asset), 450); return () => clearTimeout(t); }, [asset]);
  const valid = /^[A-Z0-9]{2,10}$/.test(settled);

  useEffect(() => {
    if (!valid || mode !== 'candles') return;
    const controller = new AbortController();
    let timer;
    const load = async () => {
      try {
        const response = await fetch(chartUrl(source, settled, frame), { signal: controller.signal });
        if (!response.ok) throw new Error('unavailable');
        const candles = parseCandles(source, frame, await response.json());
        if (!candles.length) throw new Error('unavailable');
        setState({ status: 'ready', candles });
      } catch {
        if (!controller.signal.aborted) setState({ status: 'unavailable' });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 30000);
      }
    };
    setState({ status: 'loading' });
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [source, settled, frame, valid, mode]);

  const symbol = tradingViewSymbol(source, settled);
  const fullChart = symbol ? tradingViewChartUrl(symbol) : 'https://www.tradingview.com/';
  const exchange = EXCHANGES.find(item => item.value === source)?.label || 'Binance';
  const last = state.candles?.at(-1);
  const ohlc = useMemo(() => last && ['O', 'H', 'L', 'C'].map(k => [k, fixed(last[k.toLowerCase()])]), [last]);

  return <section className="t-panel" id="panel-6" aria-labelledby="chart-title">
    <div className="t-ttl"><h2 id="chart-title"><b className="k">[6]</b> Market chart</h2><InfoButton label="Market chart">The selected asset’s USDC spot price. Press <b className="k">[v]</b> to switch between the TradingView chart and OmniFi’s own candles, which also draw your entry and estimated liquidation line. TradingView prices can differ slightly from the exchange quote used for the calculations.</InfoButton>
      <span className="t-frames" role="radiogroup" aria-label="Chart timeframe">{CHART_FRAMES.map(f => <button key={f} type="button" role="radio" aria-checked={frame === f} onClick={() => setFrame(f)}>{f}</button>)}</span>
    </div>
    <div className="t-ttl-r"><label htmlFor="chart-source">exchange</label> <select id="chart-source" className="t-sel" value={source} onChange={event => onSourceChange(event.target.value)}>{EXCHANGES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
    <div className="t-chart-bar">
      <Opts mode={mode} setMode={setMode} />
      <span className="w">{settled || '—'} / USDC · {frame} · {exchange}</span>
      <span className="d">indicative · spot, perp mark may differ</span>
      {mode === 'candles' && ohlc && <span className="num">{ohlc.map(([k, v]) => <span key={k}>{k}<span className={last.c >= last.o ? 'g' : 'r'}>{v}</span> </span>)}</span>}
    </div>
    {mode === 'tv' ? <TradingViewEmbed symbol={symbol} theme="dark" interval={TV_INTERVAL[frame]} className="t-tv" />
      : state.status === 'ready' && valid ? <Plot candles={state.candles} frame={frame} liquidation={liquidation} />
      : <div className="t-chart-empty" role="status">{!valid ? 'Enter an asset symbol to load its chart.' : state.status === 'loading' ? `Loading ${settled}/USDC candles…` : <>No {settled}/USDC candles on {exchange}. <a href={fullChart} target="_blank" rel="noopener noreferrer">open on TradingView ↗</a></>}</div>}
    <p className="t-note">{mode === 'tv' ? <>{symbol ? <a href={fullChart} target="_blank" rel="noopener noreferrer">{symbol} chart by TradingView</a> : 'Chart by TradingView'} · no liquidation line here, press <b className="k">[v]</b> for candles with liq</>
      : <>Candles from {exchange} spot, dashed red line is your estimated liquidation</>} · <a href={fullChart} target="_blank" rel="noopener noreferrer"><b className="k">[o]</b> open full chart ↗</a></p>
  </section>;
}
