import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { tradingViewChartUrl, tradingViewSymbol } from './tradingView.js';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const EXCHANGES = [{ value: 'binance', label: 'Binance' }, { value: 'coinbase', label: 'Coinbase' }];

const EMBED_URL = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';

export function TradingViewEmbed({ symbol, theme, interval = '60', className = '' }) {
  const [status, setStatus] = useState(symbol ? 'loading' : 'invalid');
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.replaceChildren();
    if (!symbol) {
      setStatus('invalid');
      return;
    }

    let active = true;
    let observedFrame = null;
    setStatus('loading');

    const widget = document.createElement('div');
    widget.className = 'tradingview-widget-container__widget';
    container.appendChild(widget);

    const observer = new MutationObserver(() => {
      const frame = container.querySelector('iframe');
      if (!frame || frame === observedFrame) return;
      observedFrame = frame;
      frame.title = `${symbol} chart by TradingView`;
      frame.addEventListener('load', () => {
        if (active) setStatus('ready');
      }, { once: true });
    });
    observer.observe(container, { childList: true, subtree: true });

    const script = document.createElement('script');
    script.src = EMBED_URL;
    script.type = 'text/javascript';
    script.async = true;
    script.textContent = JSON.stringify({
      autosize: true,
      symbol,
      interval,
      timezone: 'Etc/UTC',
      theme,
      style: '1',
      locale: 'en',
      hide_side_toolbar: false,
      hide_top_toolbar: false,
      allow_symbol_change: false,
      save_image: false,
      withdateranges: true,
      calendar: false,
      support_host: 'https://www.tradingview.com',
    });
    script.onerror = () => { if (active) setStatus('unavailable'); };
    container.appendChild(script);

    const timeout = window.setTimeout(() => {
      if (active) setStatus(current => current === 'loading' ? 'unavailable' : current);
    }, 15000);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      observer.disconnect();
      container.replaceChildren();
    };
  }, [symbol, theme, interval]);

  const chartUrl = symbol ? tradingViewChartUrl(symbol) : null;

  return <div className={`chart-stage ${className}`.trim()}>
    <div ref={containerRef} className="tradingview-widget-container" aria-hidden={status !== 'ready'} />
    {status !== 'ready' && <div className={`chart-state chart-state-${status}`} role="status">
      {status === 'invalid' ? <><strong>Choose a market to view its chart</strong><span>Select a listed spot market.</span></>
        : status === 'unavailable' ? <><strong>TradingView could not load this chart</strong><span>The symbol may be unavailable, or the widget may be blocked by your browser.</span></>
          : <><strong>Loading {symbol || 'market'} chart…</strong><span>TradingView will open here when the chart is ready.</span></>}
      {status === 'unavailable' && chartUrl && <a href={chartUrl} target="_blank" rel="noopener noreferrer">Open in TradingView <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" /></a>}
    </div>}
  </div>;
}

export default function TradingViewChart({ asset, source, theme, onSourceChange }) {
  const [settledAsset, setSettledAsset] = useState(asset);
  const symbol = tradingViewSymbol(source, settledAsset);
  const chartUrl = symbol ? tradingViewChartUrl(symbol) : null;

  // Waiting for the asset field to settle avoids reloading an iframe for every keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledAsset(asset), 450);
    return () => window.clearTimeout(timer);
  }, [asset]);

  return <section className="panel chart-panel" aria-labelledby="chart-title">
    <div className="chart-header">
      <div>
        <h2 id="chart-title">Market chart</h2>
        <p>TradingView spot chart for {symbol ? `${settledAsset}/USDC` : 'the selected asset'}. Perp mark prices may differ.</p>
      </div>
      <div className="chart-actions">
        <Field orientation="horizontal" className="w-auto">
          <FieldLabel htmlFor="chart-source">Exchange</FieldLabel>
          <Select items={EXCHANGES} value={source} onValueChange={value => value && onSourceChange(value)}>
            <SelectTrigger id="chart-source"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>{EXCHANGES.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select>
        </Field>
        {chartUrl && <Button variant="outline" nativeButton={false} render={<a href={chartUrl} target="_blank" rel="noopener noreferrer" />}>Open full chart <ExternalLink data-icon="inline-end" aria-hidden="true" /></Button>}
      </div>
    </div>

    <TradingViewEmbed symbol={symbol} theme={theme} />
    <div className="chart-footer"><span>Chart data is provided by TradingView and may differ from the live spot quote shown here.</span><a href={chartUrl || 'https://www.tradingview.com/'} target="_blank" rel="noopener noreferrer">{symbol || 'Market'} chart by TradingView</a></div>
  </section>;
}
