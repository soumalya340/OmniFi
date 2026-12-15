import InfoButton from './InfoButton.jsx';
import { useEffect, useState } from 'react';

const tone = value => value > 0 ? 'g' : value < 0 ? 'r' : '';
const viewTone = { bullish: 'g', bearish: 'r', sideways: 'y' };
const clock = value => new Date(value).toTimeString().slice(0, 5);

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
  const formatMove = value => value == null ? '—' : `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}%`;
  return <section className="t-panel move-note" id="panel-4" aria-labelledby="move-note-title">
    <div className="t-ttl"><h2 id="move-note-title"><b className="k">[4]</b> Why did {asset || 'it'} move?</h2><InfoButton label="Why did it move">Recent price moves from CoinGecko over 1 hour, 24 hours and 7 days, with matching news from the last 48 hours. The market view is bullish or bearish only when the 1-hour and 24-hour moves agree. News that coincides with a move did not necessarily cause it.</InfoButton><span className="d">coingecko market context</span></div>
    {view && <div className="t-stats t-cols-4 t-stats-open" aria-label={`${asset} market view`}>
      <div className="t-stat"><div className="t">market view</div><div className={`v ${viewTone[view.state] || 'd'}`}>{view.state}</div></div>
      <div className="t-stat"><div className="t">1 hour</div><div className={`v num ${tone(view.oneHour)}`}>{formatMove(view.oneHour)}</div></div>
      <div className="t-stat"><div className="t">24 hours</div><div className={`v num ${tone(view.day)}`}>{formatMove(view.day)}</div></div>
      <div className="t-stat"><div className="t">7 days</div><div className={`v num ${tone(view.week)}`}>{formatMove(view.week)}</div></div>
    </div>}
    <p className="t-prose" role="status">{error || data?.note || (asset ? 'Checking the latest move…' : 'Enter an asset symbol.')}</p>
    {data && <>
      <div className="t-sect">recent news</div>
      {data.news?.length ? <table className="t-table t-news"><tbody>{data.news.map(item => <tr key={item.url}>
        <td className="d num">{clock(item.postedAt)}</td>
        <td className="l"><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a></td>
        <td className="d">{item.source?.toLowerCase()}</td>
      </tr>)}</tbody></table>
        : <p className="d">{data.newsAvailable ? 'No matching news from the last 48 hours.' : 'CoinGecko news is unavailable for this API plan or request.'}</p>}
      {!!data.newPools?.length && <p className="d">New pool sample: {data.newPools.map(p => `${p.name} (${p.network})`).join(', ')}</p>}
    </>}
    <p className="t-note">
      {view?.updatedAt && <>Updated {new Date(view.updatedAt).toLocaleString()}{view.stale && <span className="y"> · stale</span>} · </>}
      bullish/bearish need aligned 1h and 24h moves · stale after 10 min · signals can coincide without causing the move
      {data?.sources?.map((source, i) => <span key={i}> · <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label.toLowerCase()}</a></span>)}
    </p>
  </section>;
}
