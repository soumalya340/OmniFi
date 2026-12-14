import { calculateTrade, DEFAULTS, withBasicScenario } from './calculations.js';

// Match the five fixed rules and warm-up window in Trenches' trade/backtest.ts.
export const WARMUP = 100;
export const LEVERAGES = [2, 3, 5, 10];
export const PAPER_BALANCE = 10_000;
export const TIMEFRAMES = [
  { id: '5m', label: '5 min' },
  { id: '15m', label: '15 min' },
  { id: '30m', label: '30 min' },
  { id: '1h', label: '1 hour' },
  { id: '1d', label: '24 hours' },
];

// Binance's public market-data host serves every timeframe for the paper tokens with open CORS.
const BINANCE = 'https://data-api.binance.vision/api/v3';
export const klinesUrl = (token, timeframe) => `${BINANCE}/klines?symbol=${token}USDT&interval=${timeframe}&limit=500`;
export const PERPS_URL = 'https://api.hyperliquid.xyz/info';

// Keeps closed candles only, so a signal never flips inside an unfinished one.
export function parseKlines(rows, now = Date.now()) {
  if (!Array.isArray(rows)) throw new Error('Invalid candle response');
  return validateCandles(rows.filter(row => Number(row?.[6]) < now).map(row => ({
    time: Number(row[0]), high: Number(row[2]), low: Number(row[3]), close: Number(row[4]),
  })));
}

// Hyperliquid metaAndAssetCtxs: funding is the hourly rate; open interest is in coins.
export function parsePerps(payload, tokens) {
  const [meta, contexts] = Array.isArray(payload) ? payload : [];
  if (!Array.isArray(meta?.universe) || !Array.isArray(contexts)) throw new Error('Invalid perps response');
  return Object.fromEntries(meta.universe.flatMap((market, i) => {
    const ctx = contexts[i];
    const price = Number(ctx?.markPx), previous = Number(ctx?.prevDayPx);
    return tokens.includes(market?.name) && price > 0 && previous > 0 ? [[market.name, {
      price, changePct: (price / previous - 1) * 100, funding: Number(ctx.funding) * 100,
      interest: Number(ctx.openInterest) * price, volume: Number(ctx.dayNtlVlm), maxLeverage: Number(market.maxLeverage),
    }]] : [];
  }));
}

function average(prices, period, exponential) {
  const values = [];
  const weight = 2 / (period + 1);
  for (let i = period - 1; i < prices.length; i++) {
    values[i] = exponential && i >= period
      ? weight * prices[i] + (1 - weight) * values[i - 1]
      : prices.slice(i + 1 - period, i + 1).reduce((sum, price) => sum + price, 0) / period;
  }
  return values;
}

function crossover(type, fast, slow, description) {
  return {
    id: `${type.toLowerCase()}-${fast}-${slow}`,
    name: `${type} ${fast}/${slow}`,
    description,
    rule: `Enter when the ${fast}-period ${type} is above the ${slow} and the ${slow} is higher than 10 candles ago. Exit when the faster average meets or falls below the slower one.`,
    evaluate(bars) {
      const prices = bars.map(bar => bar.close);
      const lines = [fast, slow].map(period => ({
        label: `${type} ${period}`, values: average(prices, period, type === 'EMA'),
      }));
      const [a, b] = lines.map(line => line.values);
      let held = false;
      const signals = prices.map((_, i) => {
        held = a[i] > b[i] && (held || b[i] > b[i - 10]);
        return held;
      });
      return { lines, signals };
    },
  };
}

function bollinger(bars) {
  const prices = bars.map(bar => bar.close);
  const mid = average(prices, 20);
  const upper = [], lower = [];
  let held = false;
  const signals = prices.map((price, i) => {
    if (i < 19) return false;
    const variance = prices.slice(i - 19, i + 1).reduce((sum, p) => sum + (p - mid[i]) ** 2, 0) / 20;
    upper[i] = mid[i] + 2 * Math.sqrt(variance);
    lower[i] = mid[i] - 2 * Math.sqrt(variance);
    if (price < lower[i]) held = true;
    if (price > upper[i]) held = false;
    return held;
  });
  return { signals, lines: [{ label: 'Upper band', values: upper }, { label: 'Lower band', values: lower }] };
}

function candleRange(bars) {
  const targets = [], stops = [];
  let setup;
  let held = false;
  const signals = bars.map(({ low, close }, i) => {
    const previous = bars[i - 1];
    if (setup && (close < setup.stop || close >= setup.target || (!held && i - setup.index > 5))) {
      setup = null;
      held = false;
    }
    if (!held && previous && low < previous.low && close > previous.low && close < previous.high) {
      setup = { target: previous.high, stop: low, index: i };
    } else if (setup && !held && low > bars[i - 2].high) {
      held = true;
    }
    targets.push(setup?.target);
    stops.push(setup?.stop);
    return held;
  });
  return { signals, lines: [{ label: 'Target', values: targets }, { label: 'Stop', values: stops }] };
}

export const STRATEGIES = [
  crossover('SMA', 15, 50, 'Follow shorter trends with two simple moving averages.'),
  crossover('SMA', 50, 100, 'Wait for a longer trend to build before entering.'),
  crossover('EMA', 50, 100, 'Give recent prices more weight to react faster to changes.'),
  {
    id: 'bollinger', name: 'Bollinger 20', description: 'Look for a rebound after a drop below the lower band.',
    rule: 'Enter below the lower band and exit above the upper band. The bands sit two standard deviations from the 20-candle average.',
    evaluate: bollinger,
  },
  {
    id: 'crt', name: 'CRT', description: 'Look for a dip below a prior low, a recovery and a gap up.',
    rule: 'After a dip below the previous low closes back inside the range, wait up to five candles for a gap above the high two candles earlier. Exit on a close at or above the prior range high or below the dip.',
    evaluate: candleRange,
  },
];

export function validateCandles(bars) {
  if (!Array.isArray(bars) || bars.length < WARMUP + 20 || !bars.every((bar, i) =>
    bar && [bar.time, bar.high, bar.low, bar.close].every(n => Number.isFinite(n) && n > 0)
    && bar.low <= bar.close && bar.close <= bar.high && (!i || bar.time > bars[i - 1].time))) {
    throw new Error('Insufficient or invalid price history for this asset.');
  }
  return bars;
}

export function backtest(strategy, bars, market, leverage) {
  if (market !== 'spot' && !(market === 'perps' && LEVERAGES.includes(leverage))) {
    throw new Error('Choose a market and valid leverage.');
  }
  const { signals, lines } = strategy.evaluate(bars);
  const trades = [];
  let position;
  let equity = 1, peak = 1, drawdown = 0;
  for (let i = WARMUP; i < bars.length; i++) {
    const { close, low } = bars[i];
    // An entry fills at the close, so only subsequent lows can liquidate it.
    if (position) {
      const liquidated = low <= position.liquidation;
      equity = liquidated ? 0 : position.margin + (close - position.entry) * position.quantity;
      peak = Math.max(peak, equity);
      drawdown = Math.min(drawdown, equity / peak - 1);
      if (liquidated || !signals[i] || i === bars.length - 1) {
        trades.push({ start: position.start, end: i, liquidated, exit: liquidated ? position.liquidation : close,
          returnPct: (equity / position.margin - 1) * 100 });
        position = null;
        if (liquidated) break;
      }
    }
    if (!position && signals[i] && i < bars.length - 1) {
      const perp = market === 'perps' && calculateTrade(withBasicScenario({
        ...DEFAULTS, side: 'long', margin: equity, entry: close, mark: close, leverage,
      })).trade;
      position = { start: i, margin: equity, entry: close, quantity: perp ? perp.quantity : equity / close,
        liquidation: perp ? perp.liquidation : 0 };
    }
  }
  return {
    lines, trades, live: !!signals.at(-1) && !trades.at(-1)?.liquidated, returnPct: (equity - 1) * 100, drawdownPct: drawdown * 100,
    holdPct: (bars.at(-1).close / bars[WARMUP].close - 1) * 100,
    wins: trades.filter(trade => trade.returnPct > 0).length,
  };
}
