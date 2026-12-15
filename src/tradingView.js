import { normalizeAsset } from './priceFeed.js';

const EXCHANGES = { binance: 'BINANCE', coinbase: 'COINBASE' };

// Binance quotes these assets in USDC; Coinbase only in USD.
export function tradingViewSymbol(source, asset, quote = source === 'coinbase' ? 'USD' : 'USDC') {
  const exchange = EXCHANGES[source];
  const base = normalizeAsset(asset);
  return exchange && /^[A-Z0-9]{2,10}$/.test(base) && ['USDC', 'USDT', 'USD'].includes(quote)
    ? `${exchange}:${base}${quote}` : null;
}

export function tradingViewChartUrl(symbol) {
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`;
}
