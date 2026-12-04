import { useEffect, useState } from 'react';
import { feedConfig, parsePriceMessage } from './priceFeed.js';

const EMPTY = { status: 'idle', price: null, priceText: '', exchangeTime: null, receivedAt: null, error: '' };

export function useLivePrice(enabled, source, asset) {
  const config = feedConfig(source, asset);
  const key = config ? `${source}:${config.pair}` : null;
  const [state, setState] = useState({ ...EMPTY, key: null });

  useEffect(() => {
    if (!enabled || !config) return;
    let closed = false;
    let socket = null;
    let retryTimer = null;
    let firstQuoteTimer = null;
    let healthTimer = null;
    let attempts = 0;
    let lastQuoteAt = null;
    let lastSequence = null;
    let lastExchangeTime = null;
    let unsupported = false;

    const update = patch => {
      if (!closed) setState(previous => ({ ...previous, ...patch, key }));
    };
    const clearFirstQuoteTimer = () => {
      if (firstQuoteTimer) clearTimeout(firstQuoteTimer);
      firstQuoteTimer = null;
    };
    const connect = () => {
      if (closed) return;
      update({ status: attempts ? 'reconnecting' : 'connecting', error: '' });
      try { socket = new WebSocket(config.url); }
      catch {
        scheduleReconnect();
        return;
      }
      socket.onopen = () => {
        if (config.subscribe) socket.send(JSON.stringify(config.subscribe));
        update({ status: 'waiting', error: '' });
        clearFirstQuoteTimer();
        firstQuoteTimer = setTimeout(() => {
          if (!lastQuoteAt) update({ status: 'unavailable', error: `No quote yet for ${config.pair}. Check the asset or try the other source.` });
        }, 15000);
      };
      socket.onmessage = event => {
        const message = parsePriceMessage(config, event.data);
        if (!message) return;
        if (message.error) {
          unsupported = true;
          clearFirstQuoteTimer();
          update({ status: 'unavailable', error: message.error });
          socket.close();
          return;
        }
        // A ticker gap is acceptable because each update carries a full last
        // price. Ignore older messages so a delayed packet cannot move back.
        if (message.sequence !== null && lastSequence !== null && message.sequence <= lastSequence) return;
        if (message.exchangeTime !== null && lastExchangeTime !== null && message.exchangeTime < lastExchangeTime) return;
        if (message.sequence !== null) lastSequence = message.sequence;
        if (message.exchangeTime !== null) lastExchangeTime = message.exchangeTime;
        attempts = 0;
        lastQuoteAt = Date.now();
        clearFirstQuoteTimer();
        update({ ...message, receivedAt: lastQuoteAt, status: 'live', error: '' });
      };
      socket.onerror = () => update({ status: 'reconnecting', error: 'The price stream disconnected.' });
      socket.onclose = () => {
        clearFirstQuoteTimer();
        if (!closed && !unsupported) scheduleReconnect();
      };
    };
    const scheduleReconnect = () => {
      if (closed || unsupported) return;
      attempts += 1;
      update({ status: 'reconnecting', error: 'Reconnecting to the price stream…' });
      retryTimer = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(attempts - 1, 5)));
    };

    setState({ ...EMPTY, key, status: 'connecting' });
    connect();
    healthTimer = setInterval(() => {
      if (lastQuoteAt && Date.now() - lastQuoteAt > 30000) update({ status: 'stale', error: 'The last quote is over 30 seconds old.' });
    }, 5000);
    return () => {
      closed = true;
      clearFirstQuoteTimer();
      clearTimeout(retryTimer);
      clearInterval(healthTimer);
      if (socket) socket.close();
      setState({ ...EMPTY, key: null });
    };
  }, [enabled, key]);

  if (!enabled) return { ...EMPTY, status: 'idle' };
  if (!config) return { ...EMPTY, status: 'invalid', error: 'Enter a 2–10 character asset symbol.' };
  return state.key === key ? state : { ...EMPTY, status: 'connecting' };
}
