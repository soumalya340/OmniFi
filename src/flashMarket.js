import { FLASH_TOKENS } from './flashTrade.js';

async function requestPaperMarket(url, fetchImpl) {
  const response = await fetchImpl(url, { cache: 'no-store' });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error || `CoinGecko data unavailable (${response.status})`);
  return payload;
}

export function parseFlashQuotes(payload) {
  if (!Array.isArray(payload?.quotes)) throw new Error('Invalid CoinGecko quote response');
  const quotes = payload.quotes.flatMap(item => {
    const token = item?.token;
    const price = Number(item?.price);
    const at = Number(item?.at);
    return FLASH_TOKENS.some(coin => coin.id === token) && Number.isFinite(price) && price > 0 && Number.isFinite(at) && at > 0
      ? [{ token, price, at }] : [];
  });
  if (quotes.length === 0) throw new Error('CoinGecko prices are unavailable');
  return quotes;
}

export function parseFlashCandles(payload) {
  if (!Array.isArray(payload?.candles)) throw new Error('Invalid CoinGecko history response');
  const candles = payload.candles.flatMap(item => {
    const time = Number(item?.time);
    const price = Number(item?.price);
    return Number.isFinite(time) && Number.isFinite(price) && price > 0 ? [{ time, price }] : [];
  });
  if (candles.length < 2) throw new Error('CoinGecko history is unavailable');
  return candles;
}

export async function fetchFlashQuotes(fetchImpl = fetch) {
  return parseFlashQuotes(await requestPaperMarket('/api/paper-market?type=quotes', fetchImpl));
}

export async function fetchFlashCandles(token, fetchImpl = fetch) {
  if (!FLASH_TOKENS.some(item => item.id === token)) throw new Error('Unknown paper market');
  return parseFlashCandles(await requestPaperMarket(`/api/paper-market?type=history&token=${token}`, fetchImpl));
}
