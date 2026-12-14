// Concentrated-liquidity math and Orca Whirlpool parsing for the LP range planner.
// Prices are quote per base (e.g. USDC per SOL). Liquidity L is in human units: sqrt(base × quote).

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
export const LP_PAIRS = [
  { id: 'SOL-USDC', base: 'SOL', quote: 'USDC', baseMint: 'So11111111111111111111111111111111111111112', quoteMint: USDC, binance: 'SOL' },
  { id: 'SOL-USDT', base: 'SOL', quote: 'USDT', baseMint: 'So11111111111111111111111111111111111111112', quoteMint: USDT, binance: 'SOL' },
  { id: 'cbBTC-USDC', base: 'cbBTC', quote: 'USDC', baseMint: 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij', quoteMint: USDC, binance: 'BTC' },
  { id: 'whETH-USDC', base: 'whETH', quote: 'USDC', baseMint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', quoteMint: USDC, binance: 'ETH' },
];
export const RANGE_PRESETS = [1, 2.5, 5, 10, 25];
export const MIN_POOL_TVL = 10_000;

const ORCA = 'https://api.orca.so/v2/solana';
export const poolsUrl = pair => `${ORCA}/pools?tokensBothOf=${pair.baseMint},${pair.quoteMint}&sortBy=tvl&sortDirection=desc&size=10`;
// Binance USDT closes stand in for the pool price when measuring time in range.
export const historyUrl = pair => `https://data-api.binance.vision/api/v3/klines?symbol=${pair.binance}USDT&interval=1h&limit=722`;

// Orca fee rates are in hundredths of a basis point: 400 = 0.04%.
export function parsePools(payload, pair) {
  if (!Array.isArray(payload?.data)) throw new Error('Invalid pool response');
  return payload.data.flatMap(pool => {
    const flipped = pool?.tokenMintA === pair.quoteMint && pool?.tokenMintB === pair.baseMint;
    if (!flipped && !(pool?.tokenMintA === pair.baseMint && pool?.tokenMintB === pair.quoteMint)) return [];
    const raw = Number(pool.price);
    const decimals = Number(pool.tokenA?.decimals) + Number(pool.tokenB?.decimals);
    const row = {
      address: pool.address, flipped, decimals,
      scale: 10 ** (pool.tokenA?.decimals - pool.tokenB?.decimals),
      protocol: Number(pool.protocolFeeRate || 0) / 10000,
      fee: Number(pool.feeRate) / 1e6,
      price: flipped ? 1 / raw : raw,
      tvl: Number(pool.tvlUsdc),
      volume: Number(pool.stats?.['24h']?.volume) || 0,
      fees: Number(pool.stats?.['24h']?.fees) || 0,
      liquidity: Number(pool.liquidity) / 10 ** (decimals / 2),
    };
    row.feeApr = row.tvl > 0 ? row.fees * 365 / row.tvl * 100 : 0;
    return Object.values(row).every(v => typeof v !== 'number' || Number.isFinite(v)) && typeof row.address === 'string' && row.price > 0 && row.fee > 0 && row.tvl >= MIN_POOL_TVL && row.liquidity > 0 ? [row] : [];
  });
}

// Token amounts held per unit of liquidity at a price, clamped to the range.
function perLiquidity(price, lower, upper) {
  const s = Math.min(Math.max(Math.sqrt(price), Math.sqrt(lower)), Math.sqrt(upper));
  return { base: 1 / s - 1 / Math.sqrt(upper), quote: s - Math.sqrt(lower) };
}

// A position opened with `deposit` (in quote) at `price` between `lower` and `upper`.
export function openPosition(deposit, price, lower, upper) {
  if (![deposit, price, lower, upper].every(Number.isFinite) || !(deposit > 0 && price > 0 && lower > 0 && upper > lower)) return null;
  const unit = perLiquidity(price, lower, upper);
  const liquidity = deposit / (unit.base * price + unit.quote);
  if (!(liquidity > 0 && Number.isFinite(liquidity))) return null;
  const base = liquidity * unit.base, quote = liquidity * unit.quote;
  const valueAt = p => { const at = perLiquidity(p, lower, upper); return liquidity * (at.base * p + at.quote); };
  return {
    deposit, price, lower, upper, liquidity, base, quote,
    baseShare: base * price / deposit,
    inRange: price > lower && price < upper,
    // Liquidity per dollar compared with a full-range (x·y=k) position of the same size.
    efficiency: liquidity / (deposit / (2 * Math.sqrt(price))),
    valueAt,
    holdAt: p => base * p + quote,
  };
}

// Your share of the pool's last 24h fees if volume and active liquidity stay the same.
export function estimateFees(position, pool) {
  if (!position?.inRange) return { daily: 0, apr: 0, share: 0 };
  const share = position.liquidity / (pool.liquidity + position.liquidity);
  const daily = pool.fees * share * (1 - (pool.protocol || 0));
  return { daily, apr: daily * 365 / position.deposit * 100, share };
}

export function scenario(position, movePct) {
  const price = position.price * (1 + movePct / 100);
  const value = position.valueAt(price), hold = position.holdAt(price);
  return { movePct, price, value, hold, loss: value - hold, lossPct: (value / hold - 1) * 100,
    // Edge prices count as in range; range inputs are rounded to six significant digits.
    inRange: price >= position.lower * (1 - 1e-5) && price <= position.upper * (1 + 1e-5) };
}

// Share of hourly closes that sat inside the range.
export function timeInRange(closes, lower, upper) {
  const valid = closes.filter(Number.isFinite);
  return valid.length ? valid.filter(close => close >= lower && close <= upper).length / valid.length : null;
}

export function parseCloses(rows, now = Date.now()) {
  if (!Array.isArray(rows)) throw new Error('Invalid candle response');
  return rows.filter(row => Number(row?.[6]) < now).map(row => Number(row[4])).filter(close => close > 0);
}

export function importedPosition(account, pool) {
  if (account.pool !== pool.address) return null;
  const prices = [account.lower, account.upper].map(tick => {
    const price = 1.0001 ** tick * pool.scale;
    return pool.flipped ? 1 / price : price;
  }).sort((a, b) => a - b);
  const unit = perLiquidity(pool.price, ...prices);
  const value = (unit.base * pool.price + unit.quote) * account.liquidity / 10 ** (pool.decimals / 2);
  return openPosition(value, pool.price, ...prices);
}
