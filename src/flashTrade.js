export const FLASH_TOKENS = [
  { id: 'SOL', symbol: '◎', name: 'Solana', coingeckoId: 'solana' },
  { id: 'SUI', symbol: '◈', name: 'Sui', coingeckoId: 'sui' },
  { id: 'ETH', symbol: 'Ξ', name: 'Ethereum', coingeckoId: 'ethereum' },
  { id: 'BTC', symbol: '₿', name: 'Bitcoin', coingeckoId: 'bitcoin' },
  { id: 'HYPE', symbol: '✦', name: 'Hyperliquid', coingeckoId: 'hyperliquid' },
  { id: 'ZEC', symbol: 'ⓩ', name: 'Zcash', coingeckoId: 'zcash' },
];

const STARTING_BALANCE = 10_000;
export const MAX_PAPER_AMOUNT = 10_000;
export const FLASH_LEVERAGE_MIN = 1;
export const FLASH_LEVERAGE_MAX = 30;

const isValidFlashLeverage = leverage => Number.isInteger(leverage)
  && leverage >= FLASH_LEVERAGE_MIN && leverage <= FLASH_LEVERAGE_MAX;
export const FLASH_QUOTE_MAX_AGE_MS = 120_000;
const HISTORY_LENGTH = 60;
const HISTORY_BUCKET_MS = 5 * 60_000;

export function isFlashQuoteFresh(state, token, now) {
  return Number.isFinite(state.prices[token]) && state.prices[token] > 0
    && Number.isFinite(state.quoteAt[token]) && Number.isFinite(now)
    && now >= state.quoteAt[token] && now - state.quoteAt[token] <= FLASH_QUOTE_MAX_AGE_MS;
}

export function createFlashState() {
  return {
    token: 'SOL',
    duration: 5,
    amount: 50,
    leverage: 1,
    stop: 15,
    takeProfit: 30,
    balance: STARTING_BALANCE,
    positions: [],
    nextId: 1,
    prices: Object.fromEntries(FLASH_TOKENS.map(token => [token.id, null])),
    quoteAt: Object.fromEntries(FLASH_TOKENS.map(token => [token.id, null])),
    history: Object.fromEntries(FLASH_TOKENS.map(token => [token.id, []])),
    historyBucket: Object.fromEntries(FLASH_TOKENS.map(token => [token.id, null])),
    phase: 'lobby',
  };
}

export function flashPositionPnl(position, currentPrice) {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) return 0;
  const direction = position.direction === 'up' ? 1 : -1;
  const leverage = position.leverage || 1;
  const gross = (currentPrice - position.entryPrice) / position.entryPrice * position.amount * leverage * direction;
  const stopLoss = -position.amount * position.stop / 100;
  const takeProfit = Number.isFinite(position.takeProfit) ? position.amount * position.takeProfit / 100 : Infinity;
  return Math.min(Math.max(gross, stopLoss), takeProfit);
}

export function flashSettlementPnl(position, currentPrice) {
  const gross = flashPositionPnl(position, currentPrice);
  return gross > 0 ? gross * .9 : gross;
}

function settle(state, positionId, reason, prices = state.prices, positions = state.positions) {
  let balance = state.balance;
  const updated = positions.map(position => {
    if (position.id !== positionId || position.settled) return position;
    const exitPrice = prices[position.token];
    const result = flashSettlementPnl(position, exitPrice);
    balance += position.amount + result;
    return { ...position, settled: true, reason, result, exitPrice, seconds: reason === 'time' ? 0 : position.seconds };
  });
  return { ...state, balance, positions: updated };
}

export function flashReducer(state, action) {
  switch (action.type) {
    case 'quote': {
      const { token, price, at } = action;
      if (!FLASH_TOKENS.some(item => item.id === token) || !Number.isFinite(price) || price <= 0 || !Number.isFinite(at) || (state.quoteAt[token] && at < state.quoteAt[token])) return state;
      const bucket = Math.floor(at / HISTORY_BUCKET_MS) * HISTORY_BUCKET_MS;
      const previousHistory = state.history[token];
      const history = previousHistory.length === 0 ? [price]
        : bucket > (state.historyBucket[token] ?? 0) ? [...previousHistory.slice(-(HISTORY_LENGTH - 1)), price]
          : [...previousHistory.slice(0, -1), price];
      let next = { ...state, prices: { ...state.prices, [token]: price }, quoteAt: { ...state.quoteAt, [token]: at },
        history: { ...state.history, [token]: history }, historyBucket: { ...state.historyBucket, [token]: bucket } };
      for (const position of next.positions) {
        if (position.settled || position.token !== token) continue;
        const pnl = flashPositionPnl(position, price);
        const stopReached = pnl <= -position.amount * position.stop / 100;
        const targetReached = Number.isFinite(position.takeProfit) && pnl >= position.amount * position.takeProfit / 100;
        if (stopReached || targetReached || position.seconds <= 0) next = settle(next, position.id, stopReached ? 'stop' : targetReached ? 'take-profit' : 'time');
      }
      return next;
    }
    case 'seed-history': {
      const { token, candles } = action;
      if (!FLASH_TOKENS.some(item => item.id === token) || !Array.isArray(candles)) return state;
      const valid = candles.filter(item => Number.isFinite(item?.time) && Number.isFinite(item?.price) && item.price > 0).slice(-HISTORY_LENGTH);
      if (valid.length < 2) return state;
      const last = valid.at(-1);
      const lastBucket = Math.floor(last.time / HISTORY_BUCKET_MS) * HISTORY_BUCKET_MS;
      const history = valid.map(item => item.price);
      const quoteBucket = state.quoteAt[token] ? Math.floor(state.quoteAt[token] / HISTORY_BUCKET_MS) * HISTORY_BUCKET_MS : null;
      if (quoteBucket === lastBucket) history[history.length - 1] = state.prices[token];
      if (quoteBucket > lastBucket) history.push(state.prices[token]);
      return { ...state, history: { ...state.history, [token]: history.slice(-HISTORY_LENGTH) }, historyBucket: { ...state.historyBucket, [token]: quoteBucket > lastBucket ? quoteBucket : lastBucket } };
    }
    case 'select-token':
      return FLASH_TOKENS.some(token => token.id === action.token) ? { ...state, token: action.token } : state;
    case 'select-duration':
      return [5, 15, 30, 60].includes(action.duration) ? { ...state, duration: action.duration } : state;
    case 'set-amount':
      return { ...state, amount: Number.isFinite(action.amount) ? Math.max(0, action.amount) : 0 };
    case 'set-leverage':
      return isValidFlashLeverage(action.leverage) ? { ...state, leverage: action.leverage } : state;
    case 'set-stop':
      return { ...state, stop: Math.max(5, Math.min(50, Number(action.stop) || 5)) };
    case 'set-take-profit':
      return { ...state, takeProfit: Math.max(5, Math.min(100, Number(action.takeProfit) || 5)) };
    case 'enter':
      return { ...state, phase: 'arena' };
    case 'leave':
      return { ...state, phase: 'lobby' };
    case 'open': {
      if (state.phase !== 'arena' || state.amount < .5 || state.amount > Math.min(state.balance, MAX_PAPER_AMOUNT) || !isValidFlashLeverage(state.leverage) || !['up', 'down'].includes(action.direction) || !isFlashQuoteFresh(state, state.token, action.now)) return state;
      const position = {
        id: state.nextId,
        token: state.token,
        direction: action.direction,
        amount: state.amount,
        leverage: state.leverage,
        stop: state.stop,
        takeProfit: state.takeProfit,
        duration: state.duration,
        seconds: state.duration * 60,
        entryPrice: state.prices[state.token],
        settled: false,
      };
      return { ...state, nextId: state.nextId + 1, balance: state.balance - state.amount, positions: [position, ...state.positions] };
    }
    case 'settle':
      return state.positions.some(position => position.id === action.id && !position.settled && isFlashQuoteFresh(state, position.token, action.now))
        ? settle(state, action.id, action.reason || 'manual') : state;
    case 'tick': {
      let next = { ...state, positions: state.positions.map(position => position.settled ? position : { ...position, seconds: Math.max(0, position.seconds - 1) }) };
      for (const position of next.positions) {
        if (position.settled) continue;
        if (position.seconds <= 0 && isFlashQuoteFresh(next, position.token, action.now)) next = settle(next, position.id, 'time');
      }
      return next;
    }
    default:
      return state;
  }
}
