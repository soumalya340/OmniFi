import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, AlertTriangle, RotateCcw } from 'lucide-react';
import { MAX_LEVERAGE, normalizeLeverageInput } from './calculations.js';
import { normalizeAsset, PRICE_SOURCES } from './priceFeed.js';
import { useLivePrice } from './useLivePrice.js';
import TradingViewChart from './TradingViewChart.jsx';
import { closePaperPosition, freshPaperAccount, MAX_PAPER_POSITIONS, openPaperPosition, paperAccountSummary, paperMarketKey, paperPositionMetrics, PAPER_STARTING_FUNDS, restorePaperAccount } from './paperTrade.js';

const STORAGE_KEY = 'omnifi-paper-trade-v1';
const moneyFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

function money(value, signed = false) {
  if (!Number.isFinite(value)) return '—';
  return `${signed && value > 0 ? '+' : value < 0 ? '−' : ''}${moneyFormatter.format(Math.abs(value))} USDC`;
}

function price(value) {
  if (!(Number.isFinite(value) && value > 0)) return '—';
  const digits = value < 0.0001 ? 10 : value < 1 ? 6 : value < 10 ? 4 : 2;
  return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)} USDC`;
}

function readAccount() {
  try { return restorePaperAccount(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')); }
  catch { return freshPaperAccount(); }
}

function QuoteBridge({ source, symbol, onQuote }) {
  const feed = useLivePrice(true, source, symbol);
  const key = paperMarketKey(source, symbol);
  useEffect(() => {
    onQuote(key, { price: feed.price, status: feed.status, receivedAt: feed.receivedAt, error: feed.error });
  }, [key, feed.price, feed.status, feed.receivedAt, feed.error, onQuote]);
  return null;
}

function PositionCard({ position, quote, onClose }) {
  const metrics = quote && paperPositionMetrics(position, quote.price);
  const live = quote?.status === 'live';
  return <article className="paper-position">
    <div className="paper-position-top"><div><strong>{position.symbol}/USDC</strong><span>{PRICE_SOURCES[position.source].name}</span></div><span className={`paper-side ${position.side}`}>{position.side === 'long' ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}{position.side}</span></div>
    <div className="paper-position-data">
      <div><span>Entry</span><strong>{price(position.entry)}</strong></div>
      <div><span>Market price</span><strong>{metrics ? price(metrics.mark) : 'Waiting for quote'}</strong></div>
      <div><span>Margin / leverage</span><strong>{money(position.margin)} · {position.leverage}×</strong></div>
      <div><span>Estimated liquidation</span><strong>{metrics ? price(metrics.liquidation) : '—'}</strong></div>
    </div>
    <div className="paper-position-bottom"><div><span>Unrealized P&L</span><strong className={metrics?.pnl > 0 ? 'positive' : metrics?.pnl < 0 ? 'negative' : ''}>{metrics ? money(metrics.pnl, true) : '—'}</strong><small>{live ? 'Live spot reference' : quote?.price ? 'Last quote may be stale' : 'Waiting for a live quote'}</small></div><button type="button" className="paper-close-button" disabled={!live || metrics?.liquidated} onClick={() => onClose(position.id)}>{metrics?.liquidated ? 'Liquidating…' : 'Close position'}</button></div>
  </article>;
}

export default function PaperTrade({ theme }) {
  const [account, setAccount] = useState(readAccount);
  const [draft, setDraft] = useState({ symbol: 'SOL', source: 'binance', side: 'long', margin: '100', leverage: '5' });
  const [quotes, setQuotes] = useState({});
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(account)); } catch {} }, [account]);

  const onQuote = useCallback((key, quote) => {
    setQuotes(previous => {
      const current = previous[key];
      if (current && current.price === quote.price && current.status === quote.status && current.receivedAt === quote.receivedAt && current.error === quote.error) return previous;
      return { ...previous, [key]: quote };
    });
  }, []);

  const markets = useMemo(() => {
    const unique = new Map();
    for (const item of [draft, ...account.positions]) {
      const symbol = normalizeAsset(item.symbol);
      if (symbol.length >= 2) unique.set(paperMarketKey(item.source, symbol), { source: item.source, symbol });
    }
    return [...unique.values()];
  }, [draft.source, draft.symbol, account.positions]);

  const draftQuote = quotes[paperMarketKey(draft.source, draft.symbol)];
  const canTrade = draftQuote?.status === 'live' && draftQuote.price > 0;
  const summary = paperAccountSummary(account, quotes);
  const totalPnl = summary.equity - PAPER_STARTING_FUNDS;

  useEffect(() => {
    const position = account.positions.find(item => {
      const quote = quotes[paperMarketKey(item.source, item.symbol)];
      return quote?.status === 'live' && paperPositionMetrics(item, quote.price)?.liquidated;
    });
    if (!position) return;
    const quote = quotes[paperMarketKey(position.source, position.symbol)];
    setAccount(previous => closePaperPosition(previous, position.id, quote.price, new Date().toISOString()));
  }, [account.positions, quotes]);

  const changeDraft = (field, value) => {
    setDraft(previous => ({ ...previous, [field]: value }));
    setError('');
  };

  const openPosition = event => {
    event.preventDefault();
    if (!canTrade) { setError('Wait for a live USDC quote before opening a position.'); return; }
    try {
      const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setAccount(openPaperPosition(account, { ...draft, id, price: draftQuote.price, time: new Date().toISOString() }));
      setError('');
    } catch (cause) { setError(cause.message); }
  };

  const closePosition = id => {
    const position = account.positions.find(item => item.id === id);
    const quote = position && quotes[paperMarketKey(position.source, position.symbol)];
    if (quote?.status !== 'live') return;
    setAccount(previous => closePaperPosition(previous, id, quote.price, new Date().toISOString()));
  };

  return <div className="paper-page">
    {markets.map(market => <QuoteBridge key={paperMarketKey(market.source, market.symbol)} {...market} onQuote={onQuote} />)}
    <section className="paper-intro" id="paper-trade"><div><span className="paper-eyebrow">SIMULATED TRADING</span><h1>Paper Trade</h1><p>Practice long and short positions with {money(PAPER_STARTING_FUNDS)} in virtual funds. No real orders are placed.</p></div><button type="button" className="text-button" onClick={() => setConfirmReset(true)}><RotateCcw size={15} /> Reset account</button></section>

    {confirmReset && <div className="paper-reset-confirm" role="group" aria-label="Reset paper account"><strong>Reset your paper account?</strong><span>This removes every position and trade record, then restores {money(PAPER_STARTING_FUNDS)}.</span><div><button type="button" onClick={() => setConfirmReset(false)}>Cancel</button><button type="button" className="paper-reset-danger" onClick={() => { setAccount(freshPaperAccount()); setConfirmReset(false); setError(''); }}>Reset account</button></div></div>}

    <TradingViewChart asset={draft.symbol} source={draft.source} theme={theme} onSourceChange={source => changeDraft('source', source)} />

    <section className="paper-balance-grid" aria-label="Paper account balance">
      <div><span>Account equity</span><strong>{money(summary.equity)}</strong><small>{summary.missing ? `${summary.missing} position${summary.missing === 1 ? '' : 's'} waiting for a quote` : summary.stale ? 'Includes stale market prices' : 'Cash plus open position value'}</small></div>
      <div><span>Available funds</span><strong>{money(summary.available)}</strong><small>Virtual USDC available for margin</small></div>
      <div><span>Margin in positions</span><strong>{money(summary.reserved)}</strong><small>{account.positions.length} open position{account.positions.length === 1 ? '' : 's'}</small></div>
      <div><span>Total P&L</span><strong className={totalPnl > 0 ? 'positive' : totalPnl < 0 ? 'negative' : ''}>{money(totalPnl, true)}</strong><small>Realized plus available unrealized P&L</small></div>
    </section>

    <div className="paper-workspace">
      <section className="panel paper-order-panel" aria-labelledby="paper-order-title">
        <h2 id="paper-order-title">New position</h2>
        <p>Orders fill at the latest live spot trade. The simulation excludes fees, funding, and slippage.</p>
        <form onSubmit={openPosition}>
          <div className="direction-switch" role="group" aria-label="Paper trade direction"><button type="button" className={draft.side === 'long' ? 'selected long' : ''} aria-pressed={draft.side === 'long'} onClick={() => changeDraft('side', 'long')}><ArrowUpRight size={18} /> Long</button><button type="button" className={draft.side === 'short' ? 'selected short' : ''} aria-pressed={draft.side === 'short'} onClick={() => changeDraft('side', 'short')}><ArrowDownRight size={18} /> Short</button></div>
          <div className="paper-form-grid"><div className="field"><label htmlFor="paper-symbol">Asset</label><div className="input-wrap"><input id="paper-symbol" type="text" maxLength={10} value={draft.symbol} onChange={event => changeDraft('symbol', normalizeAsset(event.target.value))} autoComplete="off" /><span className="input-suffix">/ USDC</span></div></div><div className="field"><label htmlFor="paper-source">Market source</label><select id="paper-source" value={draft.source} onChange={event => changeDraft('source', event.target.value)}><option value="binance">Binance Spot</option><option value="coinbase">Coinbase Exchange</option></select></div></div>
          <div className="paper-form-grid"><div className="field"><label htmlFor="paper-margin">Margin</label><div className="input-wrap"><input id="paper-margin" type="number" min="0.01" step="any" inputMode="decimal" value={draft.margin} onChange={event => changeDraft('margin', event.target.value)} /><span className="input-suffix">USDC</span></div></div><div className="field"><label htmlFor="paper-leverage">Leverage</label><div className="input-wrap"><input id="paper-leverage" type="text" inputMode="numeric" pattern="[0-9]*" value={draft.leverage} onChange={event => { const value = normalizeLeverageInput(event.target.value); if (value !== null) changeDraft('leverage', value); }} aria-describedby="paper-leverage-hint" /><span className="input-suffix">×</span></div><small id="paper-leverage-hint">Whole numbers, 1-{MAX_LEVERAGE}×</small></div></div>
          <div className="paper-order-quote"><span>Market price</span><strong>{draftQuote?.price ? price(draftQuote.price) : 'Waiting for quote…'}</strong><small className={canTrade ? 'paper-live' : ''}>{canTrade ? 'Live' : draftQuote?.error || (draftQuote?.status === 'stale' ? 'Quote is stale' : 'Connecting to market')}</small></div>
          {error && <div className="paper-form-error" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}
          <button className="paper-open-button" type="submit" disabled={!canTrade || account.positions.length >= MAX_PAPER_POSITIONS}>Open {draft.side} position</button>
        </form>
      </section>

      <section className="panel paper-positions-panel" aria-labelledby="paper-positions-title"><div className="paper-section-heading"><h2 id="paper-positions-title">Open positions</h2><span>{account.positions.length}</span></div>{account.positions.length ? <div className="paper-position-list">{account.positions.map(position => <PositionCard key={position.id} position={position} quote={quotes[paperMarketKey(position.source, position.symbol)]} onClose={closePosition} />)}</div> : <div className="paper-empty"><strong>No open positions</strong><p>Choose a market and use virtual funds to open your first trade.</p></div>}</section>
    </div>

    <section className="panel paper-history-panel" aria-labelledby="paper-history-title"><div className="paper-section-heading"><h2 id="paper-history-title">Trade history</h2><span>{account.history.length}</span></div>{account.history.length ? <div className="table-scroll"><table><thead><tr><th>Closed</th><th>Market</th><th>Side</th><th>Entry</th><th>Exit</th><th>Result</th><th>Realized P&L</th></tr></thead><tbody>{account.history.map(item => <tr key={item.id}><td>{dateFormatter.format(new Date(item.closedAt))}</td><td>{item.symbol}/USDC</td><td>{item.side}</td><td>{price(item.entry)}</td><td>{price(item.exit)}</td><td>{item.liquidated ? 'Liquidated' : 'Closed'}</td><td className={item.pnl > 0 ? 'positive' : item.pnl < 0 ? 'negative' : ''}>{money(item.pnl, true)}</td></tr>)}</tbody></table></div> : <div className="paper-empty compact"><strong>No trades yet</strong><p>Closed positions will appear here.</p></div>}</section>
    <p className="paper-disclaimer">Paper Trade uses spot last trades as a proxy for perp prices. Liquidation is simulated using the calculator’s fixed 0.5% maintenance assumption. Real exchange fills and risk rules differ.</p>
  </div>;
}
