import InfoButton from './InfoButton.jsx';
import { useEffect, useState } from 'react';
import { rankMarkets } from './perpRanking.js';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 });
const usd = value => value == null ? '—' : dollars.format(value);
const signed = (value, digits) => value.toLocaleString('en-US', { signDisplay: 'exceptZero', minimumFractionDigits: digits, maximumFractionDigits: digits });
const typing = target => /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;

function age(traded, now) {
  if (!traded || traded * 1000 > now) return 'unknown';
  const minutes = Math.floor((now - traded * 1000) / 60000);
  return minutes < 1 ? '<1 min' : minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + ' hr';
}

export default function PerpMarkets({ asset, side }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [sort, setSort] = useState('funding');
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState(0);
  const [retry, setRetry] = useState(0);
  const valid = /^[A-Z0-9]{2,10}$/.test(asset);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const response = await fetch('/api/perps?scope=dex&asset=' + asset, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.rows)) throw new Error(result.error);
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setData(null);
          setError(err.message?.startsWith('CoinGecko') ? err.message : 'Could not load perpetual markets.');
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 60000);
      }
    }
    timer = setTimeout(load, 450);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [asset, valid, retry]);

  const now = Date.now();
  const rows = rankMarkets(data?.rows ?? [], side, sort, now);
  const shown = expanded ? rows : rows.slice(0, 7);

  useEffect(() => {
    const onKey = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || typing(event.target)) return;
      if (event.key === 'j' || event.key === 'k') document.getElementById('panel-8')?.scrollIntoView({ block: 'nearest' });
      if (event.key === 'j') setSelected(i => Math.min(shown.length - 1, i + 1));
      if (event.key === 'k') setSelected(i => Math.max(0, i - 1));
      if (event.key === 'A' && rows.length > 7) setExpanded(open => !open);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown.length, rows.length]);

  return <section className="t-panel perp-markets" id="panel-8" aria-labelledby="perp-title">
    <div className="t-ttl"><h2 id="perp-title"><b className="k">[8]</b> Perp funding &amp; basis</h2><InfoButton label="Perp funding and basis">Perpetual contracts for this asset on decentralized exchanges. <b className="w">Funding</b> is the periodic payment between longs and shorts; the side column says whether your side receives or pays it. <b className="w">Basis</b> is the contract price’s gap to the index in basis points. Funding intervals differ by venue. Move with <b className="k">[j]</b>/<b className="k">[k]</b>.</InfoButton><span className="d">{asset || 'asset'} · {side}{data?.coin && ' · ' + data.coin}</span></div>
    {rows.length > 0 && <div className="t-ttl-r"><label htmlFor="perp-sort">sort</label> <select id="perp-sort" className="t-sel" value={sort} onChange={event => setSort(event.target.value)}>
      <option value="funding">funding for {side}s</option>
      <option value="basis">basis closest to zero</option>
      <option value="volume">highest 24h volume</option>
      <option value="interest">highest open interest</option>
    </select></div>}
    {error ? <p role="alert"><span className="r">{error}</span> <button type="button" className="t-btn" onClick={() => { setError(''); setRetry(n => n + 1); }}>retry</button></p>
      : !rows.length ? <p className="d" role="status">{!valid ? 'Enter an asset symbol to compare markets.' : data ? 'No supported DEX perpetuals found for ' + asset + '.' : 'Loading perpetual markets…'}</p>
      : <>
        <p className="d t-lead">{rows.length} contracts{data.partial && ' · partial coverage'} · DEXs only · intervals vary by venue, check interval and fees before comparing</p>
        <div className="t-scroll"><table className="t-table num">
          <thead><tr>
            <th className="l t-cur-col" aria-hidden="true" />
            <th className="l">#</th>
            <th className="l">venue / contract</th>
            <th>funding</th><th>{side} side</th><th>basis bps</th><th>open int</th><th>vol 24h</th><th>last trade</th>
          </tr></thead>
          <tbody>{shown.map((row, index) => <tr key={row.id} className={index === selected ? 'sel' : undefined} onClick={() => setSelected(index)}>
            <td className="t-cur">{index === selected ? '›' : ''}</td>
            <td className="l d">{index + 1}</td>
            <td className="l"><span className="w">{row.venue}</span> <span className="d">{row.contract}</span></td>
            <td>{row.funding == null ? '—' : signed(row.funding, 6) + '%'}</td>
            <td className={row.cashFlow > 0 ? 'g' : row.cashFlow < 0 ? 'r' : 'd'}>{row.cashFlow == null ? '—' : row.cashFlow > 0 ? 'receives' : row.cashFlow < 0 ? 'pays' : 'flat'}</td>
            <td className={row.basis == null ? 'd' : undefined}>{row.basis == null ? '—' : signed(row.basis * 100, 2)}</td>
            <td>{usd(row.interest)}</td>
            <td>{usd(row.volume)}</td>
            <td className="d">{age(row.traded, now)}{!row.recent && ' · older'}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="t-note">
          {rows.length > 7 && <><button type="button" className="t-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><b className="k">[A]</b> {expanded ? 'show fewer' : `show all ${rows.length} contracts`}</button> · </>}
          basis = gap to index in bps (1 bp = 0.01%) · funding excluded from calculator P&amp;L · <a href="https://www.coingecko.com/en/exchanges/derivatives/decentralized" target="_blank" rel="noopener noreferrer">data by coingecko</a>
        </p>
      </>}
  </section>;
}
