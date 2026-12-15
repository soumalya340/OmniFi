import { openPosition } from './lp.js';

export const RULES = {
  fixed: 'Fixed range', immediate: 'Recenter on exit', delayed: 'Wait outside',
  periodic: 'Periodic', volatility: 'Volatility based', fees: 'Fee threshold',
};
export const ACTIONS = ['Wait', 'Recenter', 'Widen', 'Withdraw'];
export const HOUR = 3600000;

export function quantile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * fraction;
  const i = Math.floor(at);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (at - i);
}

// Reject gaps instead of treating missing observations as free in-range hours.
export function hourlyTail(rows, now = Date.now()) {
  const bars = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.time + HOUR > now && !bars.length) continue;
    if (!(row.close > 0 && Number.isFinite(row.close) && Number.isFinite(row.time))
      || (bars.length && bars.at(-1).time - row.time !== HOUR)) break;
    bars.push(row);
  }
  return bars.reverse();
}

const width = position => (position.upper - position.lower) / (position.upper + position.lower);
function centered(value, price, span) {
  const w = Math.min(0.99, span);
  return openPosition(value, price, price * (1 - w), price * (1 + w));
}

function hourlyFee(position, price, volume, pool, multiplier) {
  if (price < position.lower || price >= position.upper) return 0;
  const gross = Number.isFinite(volume) ? volume * pool.fee : pool.fees / 24;
  return gross * (1 - (pool.protocol || 0)) * multiplier * position.liquidity / (pool.liquidity + position.liquidity);
}

function change(action, position, price, cash, cost) {
  const value = position.valueAt(price) + cash;
  if (action === 'Wait') return { position, cash, paid: 0 };
  if (action === 'Withdraw') return { position: null, cash: value, paid: 0 };
  const paid = value * cost;
  return { position: centered(value - paid, price, width(position) * (action === 'Widen' ? 2 : 1)), cash: 0, paid };
}

// Start with the same inventory and replay every choice against the same subsequent closes.
export function compareActions(bars, position, pool, config, cash = 0) {
  const start = position.valueAt(bars[0].close) + cash;
  return ACTIONS.map(action => {
    const state = change(action, position, bars[0].close, cash, config.cost);
    let fees = 0;
    if (state.position) {
      for (const bar of bars.slice(1)) fees += hourlyFee(state.position, bar.close, bar.volume, pool, config.factor);
    }
    const end = state.cash + (state.position?.valueAt(bars.at(-1).close) || 0) + fees;
    return { action, pnl: end - start, fees, cost: state.paid };
  });
}

export function rollingActions(bars, position, pool, config, days) {
  const hours = days * 24;
  const windows = [];
  // Daily stride, normalized to today's spot. All windows overlap for horizons > 1 day.
  for (let end = bars.length - 1; end >= hours; end -= 24) {
    const scale = position.price / bars[end - hours].close;
    const sample = bars.slice(end - hours, end + 1).map(b => ({ close: b.close * scale, volume: b.volume }));
    windows.push(compareActions(sample, position, pool, config));
  }
  if (!windows.length) return null;
  const choices = ACTIONS.map((action, i) => {
    const pnls = windows.map(w => w[i].pnl);
    const fees = quantile(windows.map(w => w[i].fees), .5);
    const cost = windows[0][i].cost;
    return { action, median: quantile(pnls, .5), worst: quantile(pnls, .1), fees, cost,
      recovery: fees > 0 ? cost / fees * hours : null,
      behind: windows.filter(w => w[i].pnl < w[0].pnl).length / windows.length };
  });
  const eligible = choices.filter(c => c.worst >= -config.tolerance * position.deposit);
  return { choices, count: windows.length, best: windows.length >= 5 ? eligible.sort((a, b) => b.median - a.median)[0] : null };
}

export function replay(bars, initial, pool, config) {
  const { cost, factor, rule, interval, trigger, compound } = config;
  const first = bars[0].close;
  let position = openPosition(initial.deposit, first, first * initial.lower / initial.price, first * initial.upper / initial.price);
  const benchmark = position;
  const events = [], points = [];
  let fees = 0, cash = 0, costs = 0, outside = 0, active = 0, turnover = 0;
  let peak = initial.deposit, drawdown = 0;
  bars.forEach(({ close, volume, time }, i) => {
    const inside = close >= position.lower && close < position.upper;
    if (i > 0) {
      const fee = hourlyFee(position, close, volume, pool, factor);
      fees += fee;
      cash += fee;
      turnover += fee;
      outside = inside ? 0 : outside + 1;
      if (inside) active++;
      const reset = ((rule === 'immediate' || rule === 'volatility') && !inside)
        || (rule === 'delayed' && outside >= interval)
        || (rule === 'periodic' && i % interval === 0)
        || (rule === 'fees' && turnover >= initial.deposit * trigger);
      if (reset && i < bars.length - 1) {
        const capital = position.valueAt(close) + cash;
        const paid = capital * cost;
        let span = width(initial);
        if (rule === 'volatility') {
          const lookback = bars.slice(Math.max(0, i - 24), i + 1);
          const variance = lookback.slice(1).reduce((sum, b, j) => sum + Math.log(b.close / lookback[j].close) ** 2, 0);
          span = Math.max(.01, Math.min(.5, 2 * Math.sqrt(variance)));
        }
        const next = centered(capital - paid, close, span);
        events.push({ index: i, position, cash, next, paid });
        position = next;
        costs += paid;
        outside = cash = turnover = 0;
      } else if (compound && i % compound === 0 && cash > 0 && i < bars.length - 1) {
        const paid = cash * cost;
        costs += paid;
        position = openPosition(position.valueAt(close) + cash - paid, close, position.lower, position.upper);
        cash = 0;
      }
    }
    const value = position.valueAt(close) + cash;
    peak = Math.max(peak, value);
    drawdown = Math.min(drawdown, value / peak - 1);
    points.push({ time: time + HOUR, close, lower: position.lower, upper: position.upper, inside,
      value, hold: benchmark.holdAt(close), fees, costs });
  });
  const last = points.at(-1);
  return { points, events, ...last, drawdown, active: active / (bars.length - 1),
    divergence: last.value - last.hold - fees + costs, pnl: last.value - initial.deposit };
}

export function regret(run, bars, pool, config) {
  return run.events.map((event, i) => {
    const end = run.events[i + 1]?.index ?? bars.length - 1;
    const segment = bars.slice(event.index, end + 1);
    const rows = compareActions(segment, event.position, pool, config, event.cash);
    // Dynamic ranges may differ from a simple recenter.
    const kept = compareActions(segment, event.next, pool, config)[0].pnl - event.paid;
    return { ...event, rows, end, kept, delta: kept - rows[0].pnl };
  });
}

export function underwrite(run, position, pool, bars, config, authorities) {
  const capital = position.deposit;
  const required = Math.max(0, -run.divergence) + run.costs + capital * config.buffer;
  const stressed = Math.min(...run.points.map(pt => (pt.value - pt.hold) / capital));
  const volume = bars.filter(b => Number.isFinite(b.volume));
  const checks = [
    ['Liquidity', capital <= pool.tvl * .01, 'Capital at most 1% of TVL'],
    ['History', bars.length >= config.days * 24 + 1, 'Full selected period'],
    ['Range stability', run.active >= .7, 'At least 70% of closes inside'],
    ['Fee coverage', run.fees >= required, 'Covers divergence, costs and buffer'],
    ['Trading activity', volume.length ? volume.filter(b => b.volume > 0).length >= .8 * bars.length : null, 'Volume in at least 80% of hours'],
    ['Token controls', authorities ? !authorities.some(row => row.freeze || row.mint) : null,
      authorities ? authorities.map(row => row.symbol + ' · ' + ([row.freeze && 'freeze', row.mint && 'mint'].filter(Boolean).join(' + ') || 'no authorities')).join(' / ') : 'Token authorities unverified'],
    ['Downside vs hold', stressed >= -config.tolerance, 'Worst observed shortfall within tolerance'],
  ];
  const decision = !checks[1][1] ? 'Insufficient history' : !checks[3][1] || !checks[6][1] ? 'Rejected'
    : checks.some(c => c[1] === false) ? 'Review risks' : 'Passes modeled checks';
  return { checks, required, stressed, decision };
}

export function flowStats(trades, minutes, fee) {
  const refs = new Map(minutes.map(row => [Number(row[0]), Number(row[4])]));
  const total = trades.reduce((sum, t) => sum + t.value, 0);
  const buys = trades.filter(t => t.buy).reduce((sum, t) => sum + t.value, 0);
  const marks = [1, 5, 60].map(delay => {
    let count = 0, weighted = 0, weight = 0;
    for (const t of trades) {
      const target = Math.ceil(t.time / 60000) * 60000 + (delay - 1) * 60000;
      const ref = refs.get(target);
      if (!(ref > 0)) continue;
      count++;
      weighted += (t.buy ? -1 : 1) * (ref / t.price - 1) * 10000 * t.value;
      weight += t.value;
    }
    const bps = count ? weighted / weight : null;
    return { delay, count, bps, after: count ? bps + fee * 10000 : null };
  });
  return { total, buys, marks, median: quantile(trades.map(t => t.value), .5), large: quantile(trades.map(t => t.value), .9) };
}

// One self-contained holding interval per line. The historical comparison uses
// the previous range only when the records meet at the same hour.
export function reviewRecords(text, bars, pool, config) {
  if (!text.trim()) return [];
  const times = new Map(bars.map((b, i) => [b.time + HOUR, i]));
  let previous;
  return text.trim().split(/\r?\n/).map((line, i) => {
    const [start, end, ...fields] = line.split(',').map(s => s.trim());
    const from = times.get(Date.parse(start + ':00:00Z'));
    const to = end === 'open' ? bars.length - 1 : times.get(Date.parse(end + ':00:00Z'));
    const [capital, lower, upper, final, fees, rewards, cost] = fields.map(Number);
    if (from == null || to == null || from >= to || (previous && from < previous.to)
      || fields.length !== 7 || fields.some(s => !s || !Number.isFinite(+s) || +s < 0)) {
      throw Error(`Row ${i + 1} needs valid, non-overlapping UTC hours in the selected history and seven nonnegative amounts.`);
    }
    const pos = openPosition(capital, bars[from].close, lower, upper);
    if (!pos) throw Error(`Check the principal and bounds on row ${i + 1}.`);
    const hold = pos.holdAt(bars[to].close);
    const pnl = final - capital + fees + rewards - cost;
    const prior = previous?.to === from ? openPosition(capital, bars[from].close, previous.lower, previous.upper) : null;
    const alternatives = prior ? compareActions(bars.slice(from, to + 1), prior, pool, config) : null;
    const delta = prior ? pnl - alternatives[0].pnl - rewards : null;
    previous = { from, to, lower, upper };
    return { start, end, capital, pnl, hold, fees, cost, rewards, delta, alternatives,
      inventory: hold - capital, divergence: final - hold, advantage: capital + pnl - hold };
  });
}
