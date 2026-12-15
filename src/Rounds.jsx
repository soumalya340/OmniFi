import { useEffect, useState } from 'react';
import InfoButton from './InfoButton.jsx';
import { openRound, roundRefusal } from './rounds.js';

const ASSETS = ['BTC', 'ETH', 'SOL', 'HYPE'];
const cents = value => Number.isFinite(value) ? `${Math.round(value * 100)}¢` : '—';
const money = value => Number.isFinite(value) ? `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';
const remaining = ms => `${Math.floor(Math.max(0, ms) / 60_000)}:${String(Math.floor(Math.max(0, ms) % 60_000 / 1000)).padStart(2, '0')}`;

function useRound(asset, minutes) {
  const [state, setState] = useState({ key: '', round: undefined, error: '' });
  const key = `${asset}-${minutes}`;
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`/api/rounds?asset=${asset}&minutes=${minutes}`);
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || 'Prediction markets are unavailable.');
        // Re-stamp with this device's clock, so price age does not depend on server clock skew.
        const round = body.round ? { ...body.round, fetchedAt: Date.now() - Math.max(0, Number(body.round.ageMs) || 0) } : null;
        if (active) setState({ key, round, error: '' });
      } catch (error) { if (active) setState(previous => ({ ...previous, key, error: error.message })); }
    };
    load();
    const timer = setInterval(load, 5_000);
    return () => { active = false; clearInterval(timer); };
  }, [asset, minutes, key]);
  return state.key === key ? state : { round: undefined, error: '' };
}

export default function Rounds({ paper, setPaper, now, ready }) {
  const [asset, setAsset] = useState('BTC');
  const [minutes, setMinutes] = useState(5);
  const [stake, setStake] = useState('25');
  const [error, setError] = useState('');
  const { round, error: loadError } = useRound(asset, minutes);
  const amount = Number(stake);
  const openRounds = paper.calls.filter(call => call.kind === 'round' && call.status === 'open');

  const place = direction => {
    const refusal = !ready ? 'Paper balance is still loading.' : roundRefusal(paper, round, direction, amount, Date.now());
    if (refusal) { setError(refusal); return; }
    setPaper(previous => openRound(previous, round, direction, amount, Date.now()));
    setError('');
  };

  return <section className="t-panel paper-panel rounds-panel">
    <div className="t-ttl"><h2><b className="k">[1]</b> Rounds</h2><InfoButton label="Rounds">Call whether the price ends a 5 or 15 minute round higher (UP) or lower (DOWN) than it started. Prices and results come from live Polymarket rounds via Jupiter. Each contract pays $1 if your side wins; you pay the side’s price per contract. Paper money only.</InfoButton><span className="d">paper money · real market odds</span></div>
    <div className="t-chips" role="group" aria-label="Round asset">{ASSETS.map(item => <button key={item} type="button" className="t-opt" aria-pressed={asset === item} onClick={() => setAsset(item)}>{item}</button>)}</div>
    <div className="t-chips" role="group" aria-label="Round length">{[5, 15].map(value => <button key={value} type="button" className="t-opt" aria-pressed={minutes === value} onClick={() => setMinutes(value)}>{value} min</button>)}</div>
    <div className="t-hr" />
    {round === undefined && !loadError && <p className="t-note" role="status">Loading the live {asset} {minutes}m round…</p>}
    {loadError && <p className="t-note r" role="status">Prediction markets unavailable · {loadError}</p>}
    {round === null && !loadError && <p className="t-note" role="status">No live {asset} {minutes}m round right now.</p>}
    {round && <>
      <div className="t-row"><span className="w">{round.title}</span><span className="num">{now < round.endsAt ? `ends in ${remaining(round.endsAt - now)}` : 'ended'}</span></div>
      <div className="paper-call-buttons">
        <button type="button" className="paper-call-button up" disabled={!round.open || now >= round.endsAt} onClick={() => place('up')}>↑ UP {cents(round.up.buy)}<small>{amount > 0 && round.up.buy ? `pays ${money(amount / round.up.buy)} if UP` : 'ends at or above the start'}</small></button>
        <button type="button" className="paper-call-button down" disabled={!round.open || now >= round.endsAt} onClick={() => place('down')}>↓ DOWN {cents(round.down.buy)}<small>{amount > 0 && round.down.buy ? `pays ${money(amount / round.down.buy)} if DOWN` : 'ends below the start'}</small></button>
      </div>
    </>}
    <label className="t-lbl" htmlFor="round-stake">stake</label>
    <div className="t-fld"><span className="d">$</span><input id="round-stake" type="number" inputMode="decimal" min="1" step="any" value={stake} onChange={event => setStake(event.target.value)} /></div>
    <div className="t-chips paper-presets">{[10, 25, 100].map(value => <button key={value} type="button" className="t-opt" onClick={() => setStake(String(value))}>${value}</button>)}</div>
    <p className="t-note">{money(paper.balance)} available</p>
    {error && <p className="t-note r" role="alert">{error}</p>}
    {openRounds.length > 0 && <div className="t-scroll"><table className="t-table"><thead><tr><th className="l">round</th><th>stake</th><th>price</th><th>pays</th><th className="l">status</th></tr></thead><tbody>
      {openRounds.map(call => <tr key={call.id}><td className={`l ${call.direction === 'up' ? 'g' : 'r'}`}>{call.asset} {call.minutes}m {call.direction === 'up' ? '↑ up' : '↓ down'}</td><td>{money(call.margin)}</td><td>{cents(call.price)}</td><td>{money(call.contracts)}</td><td className="l d">{now >= call.expiresAt ? 'awaiting result' : `${remaining(call.expiresAt - now)} left`}</td></tr>)}
    </tbody></table></div>}
    <p className="t-note">Polymarket rounds via Jupiter · prices refresh every 5 seconds · paper rounds place no orders</p>
  </section>;
}
