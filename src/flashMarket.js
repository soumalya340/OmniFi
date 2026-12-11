import { FLASH_TOKENS } from './flashTrade.js';

const BASE = 'https://data-api.binance.vision/api/v3';
const PAIRS = Object.fromEntries(FLASH_TOKENS.map(token => [`${token.id}USDT`, token.id]));

export function parseFlashQuotes(payload) {
  if (!Array.isArray(payload)) throw new Error('Invalid market quote response');
  const quotes = payload.flatMap(item => {
    const token = PAIRS[item?.symbol];
    const price = Number(item?.price);
    return token && Number.isFinite(price) && price > 0 ? [{ token, price }] : [];
  });
  if (quotes.length !== FLASH_TOKENS.length) throw new Error('Some market quotes are unavailable');
  return quotes;
}

export function parseFlashCandles(payload) {
  if (!Array.isArray(payload)) throw new Error('Invalid market history response');
  const candles = payload.flatMap(row => {
    const time = Number(row?.[0]);
    const price = Number(row?.[4]);
    return Number.isFinite(time) && Number.isFinite(price) && price > 0 ? [{ time, price }] : [];
  });
  if (candles.length < 2) throw new Error('Market history is unavailable');
  return candles;
}

export async function fetchFlashQuotes(fetchImpl = fetch) {
  const symbols = FLASH_TOKENS.map(token => `${token.id}USDT`);
  const url = `${BASE}/ticker/price?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
  const response = await fetchImpl(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Market quotes unavailable (${response.status})`);
  return parseFlashQuotes(await response.json());
}

export async function fetchFlashCandles(token, fetchImpl = fetch) {
  if (!FLASH_TOKENS.some(item => item.id === token)) throw new Error('Unknown market');
  const url = `${BASE}/klines?symbol=${token}USDT&interval=1m&limit=60`;
  const response = await fetchImpl(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Market history unavailable (${response.status})`);
  return parseFlashCandles(await response.json());
}
