import { normalizeAsset } from './priceFeed.js';

const EXCHANGES = { binance: 'BINANCE', coinbase: 'COINBASE' };

export function tradingViewSymbol(source, asset, quote = 'USDC') {
  const exchange = EXCHANGES[source];
  const base = normalizeAsset(asset);
  return exchange && /^[A-Z0-9]{2,10}$/.test(base) && ['USDC', 'USDT'].includes(quote)
    ? `${exchange}:${base}${quote}` : null;
}

export function tradingViewChartUrl(symbol) {
  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`;
}
