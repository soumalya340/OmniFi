import { useEffect, useState } from 'react';

export default function MoveNote({ asset }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (!/^[A-Z0-9]{2,10}$/.test(asset)) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const response = await fetch(`/api/move-note?asset=${asset}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) setState({ data });
      } catch {
        if (!controller.signal.aborted) setState({ error: 'Move note is unavailable right now.' });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 300_000);
      }
    }
    timer = setTimeout(load, 400);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [asset]);
  const { data, error } = state;
  const view = data?.marketView;
  const formatMove = value => value == null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
  return <section className="panel move-note" aria-labelledby="move-note-title">
    <div className="panel-kicker">CoinGecko market context</div>
    <h2 id="move-note-title">Why did {asset || 'it'} move?</h2>
    {view && <div className="market-view" aria-label={`${asset} market view`}>
      <div className={`market-view-state market-view-${view.state}`}><span>Market view</span><strong>{view.state === 'unavailable' ? 'Unavailable' : view.state[0].toUpperCase() + view.state.slice(1)}</strong></div>
      <div><span>1 hour</span><strong>{formatMove(view.oneHour)}</strong></div>
      <div><span>24 hours</span><strong>{formatMove(view.day)}</strong></div>
      <div><span>7 days</span><strong>{formatMove(view.week)}</strong></div>
      <small>{view.stale ? 'Data stale. ' : ''}CoinGecko updated {view.updatedAt ? new Date(view.updatedAt).toLocaleString() : 'time unknown'}. Bullish and bearish require aligned 1h and 24h moves. Sideways means mixed or small moves. Data is marked stale when the quote is over 10 minutes old.</small>
    </div>}
    <p role="status">{error || data?.note || (asset ? 'Checking the latest move…' : 'Enter an asset symbol.')}</p>
    {data && <div className="move-note-news"><h3>Recent {asset} news</h3>
      {data.news?.length ? <ul>{data.news.map(item => <li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a><small>{item.source} · {new Date(item.postedAt).toLocaleString()}</small></li>)}</ul>
        : <p>{data.newsAvailable ? 'No matching news from the last 48 hours.' : 'CoinGecko news is unavailable for this API plan or request.'}</p>}
    </div>}
    {!!data?.newPools?.length && <p>New pool sample: {data.newPools.map(p => `${p.name} (${p.network})`).join(', ')}</p>}
    {!!data?.sources?.length && <div className="move-note-sources">Sources {data.sources.map((source, i) => <a key={i} href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>)}</div>}
    {data?.checkedAt && <small>Checked {new Date(data.checkedAt).toLocaleString()}. Observed signals can coincide without causing the move.</small>}
  </section>;
}
