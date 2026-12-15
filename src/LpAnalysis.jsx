import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { openPosition } from './lp.js';
import { reviewRecords, flowStats, HOUR, regret, replay, rollingActions, RULES, underwrite } from './lpReplay.js';
import { json, lpUrl, useFeed } from './LpData.jsx';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const money = n => Number.isFinite(n) ? usd.format(n) : '—';
const pct = n => Number.isFinite(n) ? (n * 100).toFixed(2) + '%' : '—';
const stamp = n => new Date(n).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const tier = pool => +(pool.fee * 100).toFixed(4) + '%';
const bps = n => Number.isFinite(n) ? n.toFixed(1) + ' bps' : '—';
const tone = n => n > 0 ? 'positive' : n < 0 ? 'negative' : '';

function Stats({ items }) {
  return <dl className="strategy-stats">{Object.entries(items).map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function Grid({ headings, rows }) {
  return <div className="market-table lp-grid"><div className="market-table-scroll">
    <table><thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map(([label, ...cells], i) => <tr key={i}><th scope="row">{label}</th>
        {cells.map((value, j) => <td key={j}>{value}</td>)}</tr>)}</tbody></table>
  </div></div>;
}

function Num({ label, value, set, max = 100 }) {
  return <label>{label}<input type="number" step="any" min="0" max={max}
    key={value} defaultValue={value}
    onBlur={e => {
      const n = Math.min(max, Math.max(0, Number(e.target.value)));
      e.target.value = String(n);
      set(n);
    }} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} /></label>;
}

export const defaults = { days: 30, cost: .003, buffer: .01, tolerance: .05, factor: 1,
  rule: 'immediate', interval: 24, trigger: .01, compound: 0, incentives: 0, migration: 0 };

export function Controls({ config: c, setConfig, tab }) {
  const set = (key, value) => setConfig(prev => ({ ...prev, [key]: value }));
  return <div className="lp-controls">
    <label>History<select value={c.days} onChange={e => set('days', +e.target.value)}>
      {[7, 14, 30, 90].map(d => <option key={d} value={d}>{d} days</option>)}</select></label>
    {tab !== 'Manage' && <label>Rebalance rule<select value={c.rule} onChange={e => set('rule', e.target.value)}>
      {Object.entries(RULES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
    {['delayed', 'periodic'].includes(c.rule) && tab !== 'Manage' &&
      <label>{c.rule === 'delayed' ? 'Delay' : 'Recenter every'}<select value={c.interval} onChange={e => set('interval', +e.target.value)}>
        {[6, 12, 24, 72, 168].map(h => <option key={h} value={h}>{h} hours</option>)}</select></label>}
    {c.rule === 'fees' && tab !== 'Manage' && <Num label="Fee trigger (%)" value={+(c.trigger * 100).toFixed(5)} set={v => set('trigger', Math.max(.0001, v / 100))} />}
    <Num label="Execution cost (%)" max={10} value={+(c.cost * 100).toFixed(5)} set={v => set('cost', v / 100)} />
    {tab !== 'Manage' && <label>Compound<select value={c.compound} onChange={e => set('compound', +e.target.value)}>
      <option value={0}>Never</option><option value={24}>Daily</option><option value={168}>Weekly</option></select></label>}
    {tab === 'Plan' && <Num label="Risk buffer (%)" value={+(c.buffer * 100).toFixed(5)} set={v => set('buffer', v / 100)} />}
    {['Plan','Manage'].includes(tab) && <Num label="Loss tolerance (%)" value={+(c.tolerance * 100).toFixed(5)} set={v => set('tolerance', v / 100)} />}
    <label>Fee estimate<select value={c.factor} onChange={e => set('factor', +e.target.value)}>
      {[.5, 1, 1.5].map(n => <option key={n} value={n}>{n * 100}% of model</option>)}</select></label>
    {tab === 'Review' && <Num label="Incentives ($)" max={1e9} value={c.incentives} set={v => set('incentives', v)} />}
    {tab === 'Rotation' && <Num label="Migration cost ($)" max={1e9} value={c.migration} set={v => set('migration', v)} />}
  </div>;
}

function Plan({ run, position, pool, bars, config, pair }) {
  const risk = useFeed(lpUrl('risk', pair), json);
  const report = underwrite(run, position, pool, bars, config, risk.result);
  const gap = run.fees - report.required;
  return <>
    <div className="lp-verdict"><div><small>Fee coverage · {RULES[config.rule]}</small><h2>{report.decision}</h2></div>
      <div><small>{gap < 0 ? 'Fee shortfall' : 'Fee surplus'}</small><strong className={tone(gap)}>{money(Math.abs(gap))}</strong></div></div>
    <Stats items={{ 'Required fees': money(report.required), 'Modeled fees': money(run.fees),
      'Required return': pct(report.required / position.deposit), 'Worst vs hold': pct(report.stressed) }} />
    <p>Required fees cover {money(Math.max(0, -run.divergence))} of inventory underperformance, {money(run.costs)} of execution costs and a {money(config.buffer * position.deposit)} buffer.
      {gap < 0 && ' Compare wider ranges or less frequent rebalancing in RangeLab.'}</p>
    <details open><summary>Seven risk checks</summary>
      <ul className="lp-checks">{report.checks.map(([label, pass, note]) => <li key={label}><b>{label}</b><span>{note}</span>
        <span className={pass === null ? '' : pass ? 'positive' : 'negative'}>{pass === null ? 'Unknown' : pass ? 'Pass' : 'Fail'}</span></li>)}</ul>
      <p>Token controls flag retained mint or freeze authority, including on stablecoins. Holder concentration and other controls remain unverified.</p>
    </details>
    <h2>Compare centered ranges</h2>
    <Grid headings={['Width', 'Net P&L', 'vs hold', 'Fees', 'In range', 'Drawdown']} rows={[2, 5, 10, 20].map(w => {
      const p = openPosition(position.deposit, pool.price, pool.price * (1 - w / 100), pool.price * (1 + w / 100));
      const r = replay(bars, p, pool, config);
      return ['±' + w + '%', money(r.pnl), money(r.value - r.hold), money(r.fees), pct(r.active), pct(r.drawdown)];
    })} />
  </>;
}

function Manage({ position, pair, pool, bars, config }) {
  const [days, setDays] = useState(7);
  const result = rollingActions(bars, position, pool, config, days);
  const lastInside = bars.findLastIndex(b => b.close >= position.lower && b.close < position.upper);
  return <>
    <div className="lp-verdict"><div><small>Current position</small><h2>{position.inRange ? 'In range' : 'Out of range'}</h2></div>
      <div><small>Consecutive closes outside</small><strong>{lastInside < 0 ? '≥' : ''}{bars.length - 1 - lastInside}h</strong></div></div>
    <Stats items={{ [pair.base]: +position.base.toPrecision(6), [pair.quote]: +position.quote.toFixed(2),
      'Current principal': money(position.deposit), 'Recenter cost': money(position.deposit * config.cost) }} />
    <div className="panel-title-row"><h2>What if you changed the range?</h2>
      <ToggleGroup aria-label="Decision horizon" variant="outline" spacing={0} value={[days]} onValueChange={v => v.length && setDays(v[0])}>
        {[1, 3, 7, 14].map(d => <ToggleGroupItem key={d} value={d}>{d}d</ToggleGroupItem>)}
      </ToggleGroup></div>
    {result ? <>
      <Grid headings={['Action', 'Median P&L', '10th percentile', 'Fees', 'Cost', 'Fee recovery']} rows={result.choices.map(c =>
        [c.action, money(c.median), money(c.worst), money(c.fees), money(c.cost), c.recovery > 0 ? Math.ceil(c.recovery) + 'h' : '—'])} />
      <h2>{result.best ? result.best.action + ' ranked first' : 'Too few windows to rank'}</h2>
      <p>{result.count} overlapping {days}-day windows starting one day apart, scaled to today’s price. Recenter trailed waiting in {pct(result.choices[1].behind)} of them.
        {' '}Ranking uses the highest median P&L with 10th-percentile losses within {pct(config.tolerance)} of capital and at least five windows.</p>
      <p>Each action happens once. Widen doubles the current relative width around spot, capped at ±99%. Withdrawal to cash is the zero-cost baseline. Recovery uses median gross LP fees after the protocol share.</p>
    </> : <p>Choose a shorter horizon or load more history.</p>}
  </>;
}

function Timeline({ run, bars, config, pool }) {
  const [mode, setMode] = useState('Price');
  const [cursor, setCursor] = useState(null);
  const points = run.points;
  const last = points.length - 1;
  const index = Math.min(cursor ?? last, last);
  const point = points[index];
  const keys = mode === 'Price' ? ['close', 'lower', 'upper'] : mode === 'Value' ? ['value', 'hold'] : ['fees', 'costs'];
  const values = points.flatMap(p => keys.map(key => p[key]));
  const min = Math.min(...values), max = Math.max(...values);
  const x = i => 100 * i / last;
  const y = v => 93 - 86 * (v - min) / (max - min || 1);
  const path = key => points.map((p,i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ',' + y(p[key]).toFixed(2)).join('');
  const events = regret(run, bars, pool, config);
  const selected = events.find(event => event.index === index);
  const colors = ['var(--mint)', 'var(--amber)', 'var(--amber)'];
  return <>
    <div className="panel-title-row"><h2>Historical replay</h2>
      <ToggleGroup aria-label="Chart" variant="outline" spacing={0} value={[mode]} onValueChange={v => v.length && setMode(v[0])}>
        {['Price','Value','Fees'].map(m => <ToggleGroupItem key={m} value={m}>{m}</ToggleGroupItem>)}
      </ToggleGroup></div>
    <figure><figcaption>{stamp(point.time)} · {keys.map((k,i) => <span key={k} style={{color:colors[i]}}> {k} {money(point[k])} </span>)}</figcaption>
      <div className="lp-timeline" onClick={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        setCursor(Math.max(0, Math.round((e.clientX - rect.left) / rect.width * last)));
      }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Historical replay with out-of-range hours and rebalances">
          {points.map((p,i) => !p.inside && i > 0 && <rect key={i} x={x(i-1)} width={100/last} height="100" fill="var(--negative)" opacity=".12" />)}
          {keys.map((k,i) => <path key={k} d={path(k)} stroke={colors[i]} fill="none" strokeWidth={i ? 1.2 : 1.8} vectorEffect="non-scaling-stroke" />)}
          <path d={`M${x(index)} 0V100`} stroke="var(--text)" vectorEffect="non-scaling-stroke" />
        </svg>
        {events.map(e => <button key={e.index} type="button" aria-label={'Replay rebalance ' + stamp(points[e.index].time)}
          title={stamp(points[e.index].time)} style={{ left: x(e.index) + '%', top: y(points[e.index][keys[0]]) + '%' }}
          onClick={ev => { ev.stopPropagation(); setCursor(e.index); }} />)}
      </div>
      <input aria-label="Replay hour" type="range" min="0" max={last} value={index} onChange={e => setCursor(+e.target.value)} />
      <div className="flex justify-between"><small>{stamp(points[0].time)}</small><small>{stamp(points[last].time)}</small></div>
    </figure>
    <p>Red shading marks closes outside the previous range. Select a dot or move the slider to inspect a decision.</p>
    {events.length > 0 && <>
      <label className="lp-event">Replay a rebalance<select value={selected ? index : ''} onChange={e => setCursor(+e.target.value)}>
        <option value="" disabled>Choose an event</option>
        {events.map(e => <option key={e.index} value={e.index}>{stamp(points[e.index].time)} · {money(e.delta)} vs wait</option>)}
      </select></label>
      {selected && <>
        <p>The modeled rebalance returned {money(selected.kept)}, {money(Math.abs(selected.delta))} {selected.delta >= 0 ? 'above' : 'below'} waiting through {stamp(points[selected.end].time)}. Each alternative starts with the pre-trade inventory and holds its range until the next event or the end.</p>
        <Grid headings={['Alternative', 'P&L', 'Fees', 'Cost']} rows={selected.rows.map(r => [r.action, money(r.pnl), money(r.fees), money(r.cost)])} />
      </>}
    </>}
    {events.length > 0 ? <Stats items={{ Rebalances: events.length, 'Beat wait': events.filter(e => e.delta > 0).length,
      'Trailed wait': events.filter(e => e.delta < 0).length, 'Sum of shortfalls': money(events.reduce((s,e) => s + Math.max(0,-e.delta),0)) }} />
      : <p>No rebalances in this replay.</p>}
  </>;
}

function Records({ records, setRecords, bars, pool, config }) {
  const [selected, setSelected] = useState(0);
  let rows, error;
  try { rows = reviewRecords(records, bars, pool, config); } catch (e) { error = e.message; }
  const total = (key, subset = rows) => subset.reduce((sum,row) => sum + row[key], 0);
  const decisions = rows?.filter(r => r.alternatives).sort((a,b) => b.delta - a.delta);
  const event = decisions?.[selected] || decisions?.[0];
  const hour = i => stamp(bars[i].time + HOUR).slice(0,13).replace(' ', 'T');
  return <details className="lp-records">
    <summary>Review my recorded position</summary>
    <p>Enter one interval per line from {hour(0)} through {hour(bars.length-1)} UTC. Use the same position, in time order. Put “open” in the end field for current inventory.</p>
    <label>Start UTC, end UTC, starting principal, min, max, ending inventory, fees, incentives, costs
      <textarea aria-label="Position records" value={records} spellCheck={false} rows={4}
        placeholder={hour(0) + ',' + hour(24) + ',1000,50,60,980,12,0,3'}
        onChange={e => { setSelected(0); setRecords(e.target.value); }} />
    </label>
    <p>Use USD values before fees, rewards and costs. Exclude external transfers. Enter each expense once, at the start of the interval. Records stay in this view only.</p>
    {error && <p role="alert" className="lp-warning">{error}</p>}
    {!!rows?.length && <>
      <Stats items={{ 'Closed P&L': money(total('pnl', rows.filter(r => r.end !== 'open'))),
        'Open P&L': money(total('pnl', rows.filter(r => r.end === 'open'))), 'Net P&L': money(total('pnl')),
        'vs interval holds': money(total('advantage')) }} />
      <Grid headings={['Start UTC','Hold change','Divergence','Fees','Rewards','Costs','Net P&L']} rows={rows.map(r =>
        [r.start,money(r.inventory),money(r.divergence),money(r.fees),money(r.rewards),money(-r.cost),money(r.pnl)])} />
      <p>Each hold uses the entry mix implied by that interval’s range and opening price. Consecutive rows compare recorded P&L before incentives with keeping the prior range on the same capital.</p>
      {event && <>
        <p>Execution costs used {total('fees') > 0 ? pct(total('cost') / total('fees')) + ' of recorded fees' : money(total('cost'))} across these intervals. {total('rewards') > total('fees') && 'Incentives exceeded trading fees.'}</p>
        <p>{decisions.filter(r => r.delta > 0).length} of {decisions.length} recorded changes beat modeled waiting. Best {money(decisions[0].delta)} · worst {money(decisions.at(-1).delta)}.</p>
        <label className="lp-event">Recorded change<select value={decisions.indexOf(event)} onChange={e => setSelected(+e.target.value)}>
          {decisions.map((r,i) => <option key={i} value={i}>{r.start} · {money(r.delta)} vs wait</option>)}
        </select></label>
        <Grid headings={['Action','P&L before incentives']} rows={[
          ['Recorded', money(event.pnl-event.rewards)], ...event.alternatives.map(a => [a.action, money(a.pnl)])]} />
      </>}
    </>}
  </details>;
}

function Review({ run, position, config }) {
  const hold = run.hold - position.deposit;
  return <>
    <h2>Modeled return attribution</h2>
    <Grid headings={['Component','Value']} rows={[
      ['Starting capital', money(position.deposit)], ['Inventory if held · change', money(hold)],
      ['Divergence and changes in inventory', money(run.divergence)], ['Trading fees', money(run.fees)],
      ['Incentives entered', money(config.incentives)], ['Execution costs', money(-run.costs)],
      ['Net profit', money(run.pnl + config.incentives)], ['Ending value', money(run.value + config.incentives)],
      ['Advantage over holding', money(run.value + config.incentives - run.hold)],
    ]} />
    <p>This models the selected rule and range over the replay period. Incentives apply only to this report. The chart excludes them.</p>
  </>;
}

async function loadFlow(url, signal) {
  const [tradesUrl, reference] = url.split('|');
  const [trades, minutes] = await Promise.all([json(tradesUrl, signal), json(reference, signal).catch(() => [])]);
  return { trades, minutes: minutes.filter(row => row[6] < Date.now()) };
}

async function comparePools(urls, signal) {
  const rows = await Promise.allSettled(urls.split('|').map(url => json(url, signal)));
  return rows.map(row => row.status === 'fulfilled' ? row.value : null);
}

function FlowRanking({ pair, pools, pool, trades, minutes }) {
  const [active, setActive] = useState(false);
  const others = pools.filter(p => p.address !== pool.address).slice(0, 3);
  const urls = others.map(p => lpUrl('flow', pair, p.address)).join('|');
  const { result } = useFeed(active && urls, comparePools, 60000);
  if (!others.length) return null;
  if (!active) return <Button className="justify-self-start" variant="outline" onClick={() => setActive(true)}>Compare Orca flow</Button>;
  if (!result) return <p role="status">Checking comparable swaps…</p>;
  const rankings = [pool, ...others].map((p,i) => {
    const sample = i ? result[i-1] : trades;
    const fee = p.fee * (1-p.protocol);
    const mark = flowStats(sample || [], minutes, fee).marks[1];
    return { ...mark, pool:p, score:mark.count >= 10 ? mark.after : null };
  }).sort((a,b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  return <>
    <h2>Five-minute flow comparison</h2>
    <Grid headings={['Pool','Matched swaps','Markout','After LP fee']} rows={rankings.map(r =>
      [<a href={`#lp/${pair.id}/${r.pool.address}`}>{tier(r.pool)} · {r.pool.address.slice(0,5)}</a>,r.count,bps(r.bps),bps(r.score)])} />
    <p>Compares the current pool with up to three other Orca pools by TVL. Ranking requires ten matched swaps per pool. Sample periods may differ.</p>
  </>;
}

function Flow({ pair, pool, pools, venues }) {
  const url = lpUrl('flow', pair, pool.address) + '|https://data-api.binance.vision/api/v3/klines?symbol=' + pair.binance + 'USDT&interval=1m&limit=1000';
  const { result, error, retry } = useFeed(url, loadFlow, 60000);
  if (error) return <p>Recent swaps unavailable. <Button onClick={retry}>Retry</Button></p>;
  if (!result) return <p role="status">Loading recent swaps…</p>;
  if (!result.trades.length) return <p>No recent swaps available.</p>;
  const { trades, minutes } = result;
  const fee = pool.fee * (1 - pool.protocol);
  const stats = flowStats(trades, minutes, fee);
  const largest = Math.max(...trades.map(t => t.value));
  return <>
    <h2>FlowLens · {trades.length} recent swaps</h2>
    <Stats items={{ 'Buy volume': money(stats.buys), 'Sell volume': money(stats.total - stats.buys),
      'Median swap': money(stats.median), '90th percentile': money(stats.large) }} />
    <Grid headings={['Horizon','Matched swaps','LP markout','LP fee','Combined']} rows={stats.marks.map(m =>
      [m.delay + ' min', m.count, bps(m.bps), bps(fee * 10000), bps(m.after)])} />
    {stats.marks.some(m => m.after < 0) && <p className="lp-warning">Adverse price moves exceeded the modeled fee at one or more horizons.</p>}
    <p>Volume-weighted change from each pool execution to the first Binance {pair.binance}/USDT minute close at or after the horizon. Positive means favorable to the LP. Includes only matched swaps. Stablecoins are treated at par. Thin samples and venue price gaps can distort the result.</p>
    {largest > stats.total * .25 && <p className="lp-warning">One swap represents {pct(largest / stats.total)} of sampled volume.</p>}
    <p>Last swap {stamp(trades[0].time)} · refreshes every minute. A dash means the horizon has not elapsed or no matching reference was available.</p>
    <FlowRanking {...{pair, pools, pool, trades, minutes}} />
    <VenueList venues={venues} pools={pools} pair={pair} reference={pool.price} />
  </>;
}

function Rotation({ pools, pool, position, bars, config, pair, venues }) {
  const days = (bars.length - 1) / 24;
  const ray = useFeed(lpUrl('raydium', pair), json);
  const results = [...pools, ...(ray.result || [])].map(p => {
    // Same price path for every venue, using each pool's own constant 24h fee run rate.
    const run = replay(bars.map(({ close, time }) => ({ close, time })), position, p, config);
    const cost = p.address === pool.address ? 0 : config.migration + position.deposit * config.cost;
    return { pool: p, run, cost, net: run.pnl - cost };
  });
  const current = results.find(row => row.pool.address === pool.address);
  results.sort((a,b) => b.net - a.net);
  const best = results[0];
  return <>
    <h2>{best.net <= current.net ? 'Staying put ranks first' : (best.pool.venue || 'Orca') + ' ' + tier(best.pool) + ' leads by ' + money(best.net - current.net)}</h2>
    <Grid headings={['Pool', 'Net P&L', 'Drawdown', 'Migration', 'Break-even']} rows={results.map(row => {
      const gain = row.run.pnl - current.run.pnl;
      const label = (row.pool.venue || 'Orca') + ' ' + tier(row.pool) + ' · ' + row.pool.address.slice(0,5);
      return [row.pool.venue ? <a href={`https://www.geckoterminal.com/solana/pools/${row.pool.address}`} target="_blank" rel="noreferrer">{label} ↗</a> :
        <a href={`#lp/${pair.id}/${row.pool.address}`}>{label}{row === current ? ' (current)' : ''}</a>,
        money(row.net), pct(row.run.drawdown), money(row.cost), gain > 0 ? Math.ceil(row.cost * days / gain) + ' days' : '—'];
    })} />
    {ray.error ? <p>Raydium liquidity unavailable. <Button variant="outline" onClick={ray.retry}>Retry</Button></p> :
      !ray.result ? <p>Checking Raydium concentrated pools…</p> : !ray.result.length && <p>No eligible fixed-fee Raydium pools found.</p>}
    <p>Same rule and price path across pools. Each uses its own current liquidity and flat 24-hour fee rate. Migration deducts the entered fixed cost plus one execution charge for swaps and slippage. Break-even assumes the daily advantage repeats. Drawdown excludes migration.</p>
    <VenueList venues={venues} pools={pools} pair={pair} />
  </>;
}

export function VenueList({ venues, pools, pair, search = '', reference }) {
  if (venues.error) return <p>CoinGecko discovery unavailable. <Button variant="outline" onClick={venues.retry}>Retry</Button></p>;
  if (!venues.result) return <p>Checking CoinGecko pools…</p>;
  const rows = venues.result.filter(v => (v.dex + ' ' + v.address + ' ' + pair.id).toLowerCase().includes(search));
  if (!rows.length) return <p>No matching pair in CoinGecko’s top pool sample.</p>;
  return <>
    <h2>CoinGecko · same-pair venues</h2>
    <Grid headings={['Venue', 'Price', ...(reference ? ['vs current pool'] : []), 'Liquidity', '24h volume']} rows={rows.map(v => {
      const local = pools?.some(p => p.address === v.address);
      return [<a href={local ? `#lp/${pair.id}/${v.address}` : `https://www.geckoterminal.com/solana/pools/${v.address}`}
        target={local ? undefined : '_blank'} rel="noreferrer">{v.dex} · {v.address.slice(0,5)}{local ? '' : ' ↗'}</a>, money(v.price), ...(reference ? [v.price > 0 ? pct(v.price / reference - 1) : '—'] : []), money(v.tvl), money(v.volume)];
    })} />
    <p>Matched by both token mints. External pools without verified active liquidity open in GeckoTerminal and are excluded from simulations.</p>
  </>;
}

export function Analysis({ tab, history, ...props }) {
  const { config, pool, position } = props;
  if (tab === 'FlowLens') return <Flow {...props} />;
  if (history.error) return <p role="alert">Hourly history unavailable. <Button onClick={history.retry}>Retry</Button></p>;
  if (!history.result) return <p role="status">Loading pool history…</p>;
  const { bars: all, source } = history.result;
  const bars = all.slice(-config.days * 24 - 1);
  const run = replay(bars, position, pool, config);
  const shared = { ...props, run, bars };
  return <>
    <p>{source} · {bars.length - 1} hours ending {stamp(bars.at(-1).time + HOUR)}</p>
    {(bars.length - 1 < config.days * 24 || Date.now() - bars.at(-1).time > 3 * HOUR) &&
      <p className="lp-warning">History is incomplete or delayed. Results cover only the available window.</p>}
    {tab === 'Plan' && <Plan {...shared} />}
    {tab === 'Manage' && <Manage {...shared} />}
    {tab === 'Review' && <><Records {...shared} /><Review {...shared} /></>}
    {tab === 'Rotation' && <Rotation {...shared} />}
    {tab === 'RangeLab' && <>
      <h2>Strategy comparison</h2>
      <Grid headings={['Rule','Net P&L','vs hold','Fees','Costs','Resets','Drawdown']} rows={[
        ...Object.entries(RULES).map(([rule, name]) => {
          const r = rule === config.rule ? run : replay(bars, position, pool, { ...config, rule });
          return [<button aria-pressed={rule === config.rule} onClick={() => props.setConfig({ ...config, rule })}>{name}</button>,
            money(r.pnl), money(r.value-r.hold), money(r.fees), money(r.costs), r.events.length, pct(r.drawdown)];
        }),
        ['Hold tokens',money(run.hold-position.deposit),'—','—','—','—','—'],
      ]} />
      <p>Select a rule to inspect it below. Volatility resets use twice the root sum of squared hourly log returns over the trailing 24 hours, capped at 1–50%. Fee triggers use a share of starting capital.</p>
    </>}
    {['Plan','Review','RangeLab'].includes(tab) && <>
      <Stats items={{ 'LP value': money(run.value), 'Hold value': money(run.hold), 'In range': pct(run.active), 'Max drawdown': pct(run.drawdown) }} />
      <Timeline {...shared} />
    </>}
    <details><summary>Model assumptions</summary>
      <p>Historical runs start with your percentage bounds mapped to the first close. The benchmark holds the same initial tokens. Only hourly closes count. Resets reinvest available fees and charge the execution rate on total capital. Scheduled compounding charges it on reinvested fees.</p>
      <p>Fees are estimates using today’s active liquidity, current fee tier and {pct(pool.protocol)} protocol deduction. Hourly pool volume is used when available. Stablecoins are valued at $1. Actual tick liquidity, intrahour moves, changing fees, rent and unrecorded rewards can materially change outcomes.</p>
    </details>
  </>;
}
