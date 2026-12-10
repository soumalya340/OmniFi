import { calculateTrade, DEFAULTS, MAX_LEVERAGE, withBasicScenario } from './calculations.js';
import { normalizeAsset, PRICE_SOURCES } from './priceFeed.js';

export const PAPER_STARTING_FUNDS = 10000;
export const MAX_PAPER_POSITIONS = 12;

export function freshPaperAccount() {
  return { cash: PAPER_STARTING_FUNDS, positions: [], history: [] };
}

export function paperMarketKey(source, symbol) {
  return `${source}:${normalizeAsset(symbol)}`;
}

export function validPaperPosition(position) {
  return !!position && typeof position.id === 'string' && position.id.length > 0 &&
    !!PRICE_SOURCES[position.source] && /^[A-Z0-9]{2,10}$/.test(position.symbol) &&
    (position.side === 'long' || position.side === 'short') &&
    Number.isFinite(position.margin) && position.margin > 0 &&
    Number.isInteger(position.leverage) && position.leverage >= 1 && position.leverage <= MAX_LEVERAGE &&
    Number.isFinite(position.entry) && position.entry > 0;
}

function validPaperHistory(item) {
  return validPaperPosition(item) &&
    Number.isFinite(item.exit) && item.exit > 0 &&
    Number.isFinite(item.pnl) &&
    typeof item.closedAt === 'string' && Number.isFinite(Date.parse(item.closedAt));
}

export function restorePaperAccount(raw) {
  if (!raw || !Number.isFinite(raw.cash) || raw.cash < 0 ||
    !Array.isArray(raw.positions) || raw.positions.length > MAX_PAPER_POSITIONS ||
    raw.positions.some(position => !validPaperPosition(position))) return freshPaperAccount();
  return {
    cash: raw.cash,
    positions: raw.positions,
    history: Array.isArray(raw.history) ? raw.history.filter(validPaperHistory).slice(0, 100) : [],
  };
}

export function paperPositionMetrics(position, mark) {
  if (!validPaperPosition(position) || !(Number.isFinite(mark) && mark > 0)) return null;
  const { trade } = calculateTrade(withBasicScenario({
    ...DEFAULTS,
    symbol: position.symbol,
    side: position.side,
    margin: String(position.margin),
    leverage: String(position.leverage),
    entry: String(position.entry),
    mark: String(mark),
  }));
  if (!trade) return null;
  const liquidated = trade.thresholdReached;
  const pnl = liquidated ? -position.margin : Math.max(-position.margin, trade.current.gross);
  return {
    mark,
    quantity: trade.quantity,
    notional: trade.notional,
    liquidation: trade.liquidation,
    pnl,
    liquidated,
    value: Math.max(0, position.margin + pnl),
  };
}

export function openPaperPosition(account, order) {
  const margin = Number(order.margin);
  const leverage = Number(order.leverage);
  const entry = Number(order.price);
  const symbol = normalizeAsset(order.symbol);
  if (!PRICE_SOURCES[order.source] || !/^[A-Z0-9]{2,10}$/.test(symbol)) throw new Error('Choose a valid USDC market.');
  if (order.side !== 'long' && order.side !== 'short') throw new Error('Choose Long or Short.');
  if (!(Number.isFinite(margin) && margin > 0)) throw new Error('Enter a margin amount above zero.');
  if (margin > account.cash + 1e-8) throw new Error('Margin exceeds your available virtual funds.');
  if (!Number.isInteger(leverage) || leverage < 1 || leverage > MAX_LEVERAGE) throw new Error(`Use whole-number leverage from 1 to ${MAX_LEVERAGE}×.`);
  if (!(Number.isFinite(entry) && entry > 0)) throw new Error('Wait for a valid live market price.');
  if (account.positions.length >= MAX_PAPER_POSITIONS) throw new Error(`Close a position before opening more than ${MAX_PAPER_POSITIONS}.`);
  const position = {
    id: order.id,
    source: order.source,
    symbol,
    side: order.side,
    margin,
    leverage,
    entry,
    openedAt: order.time,
  };
  if (!validPaperPosition(position) || !Number.isFinite(margin * leverage / entry)) throw new Error('These values produce an invalid position.');
  return { ...account, cash: Math.max(0, account.cash - margin), positions: [position, ...account.positions] };
}

export function closePaperPosition(account, id, price, time) {
  const position = account.positions.find(item => item.id === id);
  if (!position) return account;
  const metrics = paperPositionMetrics(position, Number(price));
  if (!metrics) throw new Error('Wait for a valid live market price before closing.');
  const record = {
    ...position,
    exit: metrics.mark,
    pnl: metrics.pnl,
    liquidated: metrics.liquidated,
    closedAt: time,
  };
  return {
    cash: account.cash + metrics.value,
    positions: account.positions.filter(item => item.id !== id),
    history: [record, ...account.history].slice(0, 100),
  };
}

export function paperAccountSummary(account, quotes) {
  const reserved = account.positions.reduce((total, position) => total + position.margin, 0);
  let unrealized = 0;
  let missing = 0;
  let stale = 0;
  for (const position of account.positions) {
    const quote = quotes[paperMarketKey(position.source, position.symbol)];
    const metrics = quote && paperPositionMetrics(position, quote.price);
    if (!metrics) missing += 1;
    else {
      unrealized += metrics.pnl;
      if (quote.status !== 'live') stale += 1;
    }
  }
  return { available: account.cash, reserved, unrealized, equity: account.cash + reserved + unrealized, missing, stale };
}
