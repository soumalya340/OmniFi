// RangeLab replay: one deposit into a concentrated-liquidity range, replayed over hourly candles.
// Prices are the base token in quote-token units (B per A), the price a range is set on.
// Bounds are not snapped to each protocol's ticks, and fees are estimated from volume × fee rate
// × an assumed liquidity share: the result is a scenario, not a reconstruction of real payouts.
import type { Candle } from "../server/poolHistory.ts";

export const PENALTY_RATE = 0.01;
const HOUR = 3_600_000;

export type Primary = "usd" | "base" | "quote";
export type Position = { L: number; pa: number; pb: number };
export type Share = { mode: "tvl"; tvlUsd: number | null } | { mode: "fixed"; pct?: number };
export type RangeState = "in" | "out" | "cross";

export const rangeAround = (price: number, widthPct: number): [number, number] => [
  price * (1 - widthPct / 100),
  price * (1 + widthPct / 100),
];

// Token amounts held by one unit of liquidity at price P in range [pa, pb] (Uniswap v3 position math).
export function amountsPerLiquidity(P: number, pa: number, pb: number) {
  const [sp, sa, sb] = [Math.sqrt(P), Math.sqrt(pa), Math.sqrt(pb)];
  if (P <= pa) return { x: 1 / sa - 1 / sb, y: 0 };
  if (P >= pb) return { x: 0, y: sb - sa };
  return { x: 1 / sp - 1 / sb, y: sp - sa };
}

// Liquidity bought with valueUsd at price P; the rest of the maths reuses L.
export function openPosition(valueUsd: number, P: number, pa: number, pb: number, baseUsd: number, quoteUsd: number): Position {
  const unit = amountsPerLiquidity(P, pa, pb);
  const unitValue = unit.x * baseUsd + unit.y * quoteUsd;
  return { L: unitValue > 0 ? valueUsd / unitValue : 0, pa, pb };
}

export function positionAmounts(position: Position, P: number) {
  const unit = amountsPerLiquidity(P, position.pa, position.pb);
  return { x: unit.x * position.L, y: unit.y * position.L };
}

// USD price of the primary asset at a candle: 1 for USD, otherwise the token's own mark.
export const primaryUsd = (candle: Candle, primary: Primary) =>
  primary === "base" ? candle.baseUsd : primary === "quote" ? candle.quoteUsd : 1;

export type Summary = {
  start: number;
  lpBeforeFees: number;
  fees: number;
  costs: number;
  ending: number;
  pnl: number;
  pnlPct: number;
  holding: number;
  vsHolding: number;
};

// The comparison table, from already-valued parts (all in primary units).
export function summarize(parts: { start: number; lpBeforeFees: number; fees: number; costs: number; holding: number }): Summary {
  const { start, lpBeforeFees, fees, costs, holding } = parts;
  const ending = lpBeforeFees + fees - costs;
  const pnl = ending - start;
  return { start, lpBeforeFees, fees, costs, ending, pnl, pnlPct: start > 0 ? (100 * pnl) / start : 0, holding, vsHolding: ending - holding };
}

export type RebalanceEvent = {
  t: number;
  price: number;
  oldLower: number;
  oldUpper: number;
  newLower: number;
  newUpper: number;
  valueBefore: number;
  penalty: number;
  valueAfter: number;
  rebalanceCount: number;
};
export type SeriesPoint = {
  t: number;
  close: number;
  pa: number;
  pb: number;
  state: RangeState;
  fees: number;
  feesUpper: number;
  value: number;
  event?: RebalanceEvent | null;
  poolFees?: number | null;
  share?: number | null;
  earned?: number;
  earnedUpper?: number;
};
export type DayRow = {
  date: string;
  hours: number;
  inRangeHours: number;
  feesToday: number;
  rebalancesToday: number;
  penaltyToday: number;
  feesToDate?: number;
  lpValue?: number;
  rebalanceCount?: number;
};
export type SimResult = {
  error?: undefined;
  feesKnown: boolean;
  result: Summary;
  upper: Summary;
  timeInRange: number;
  crossingHours: number;
  gaps: number;
  hours: number;
  rebalances: number;
  penalties: number;
  events: RebalanceEvent[];
  series: SeriesPoint[];
  daily: DayRow[];
  entry: { price: number; lower: number; upper: number; x: number; y: number; t: number };
  exit: { t: number; price: number; lower: number; upper: number };
};
export type SimError = { error: string };

export type SimInput = {
  candles: Candle[];
  deposit: number;
  primary?: Primary;
  widthPct: number;
  rebalance?: boolean;
  feeRate?: number | null;
  share?: Share;
  costs?: number;
};

/**
 * candles: [{ t, open, high, low, close, baseUsd, quoteUsd, volumeUsd }] oldest first.
 * deposit and costs are in primary units; feeRate is a fraction (0.0004 = 0.04%).
 * share: { mode: 'tvl', tvlUsd } uses deposit-value ÷ (TVL + value), or { mode: 'fixed', pct }.
 */
export function simulate({
  candles,
  deposit,
  primary = "usd",
  widthPct,
  rebalance = false,
  feeRate,
  share,
  costs = 0,
}: SimInput): SimResult | SimError {
  if (!(deposit > 0)) return { error: "Enter a deposit above zero." };
  if (!(widthPct > 0 && widthPct < 100)) return { error: "The range width must be between 0 and 100%." };
  if (!candles || candles.length < 2) return { error: "Not enough price history for this window." };

  const first = candles[0];
  const toPrimary = (usd: number, candle: Candle) => usd / primaryUsd(candle, primary);
  const depositUsd = deposit * primaryUsd(first, primary);
  let [pa, pb] = rangeAround(first.close, widthPct);
  let position = openPosition(depositUsd, first.close, pa, pb, first.baseUsd, first.quoteUsd);
  const held = positionAmounts(position, first.close); // the original token mix, for the holding benchmark
  const knownFees = feeRate != null && Number.isFinite(feeRate) && feeRate >= 0;

  const valueUsd = (candle: Candle, P = candle.close) => {
    const { x, y } = positionAmounts(position, P);
    return x * candle.baseUsd + y * candle.quoteUsd;
  };
  const shareAt = (candle: Candle): number | null =>
    share?.mode === "fixed"
      ? Math.max(0, Math.min(1, (share.pct ?? 0) / 100))
      : share?.mode === "tvl" && (share.tvlUsd ?? 0) > 0
        ? valueUsd(candle) / ((share.tvlUsd as number) + valueUsd(candle))
        : null;

  let fees = 0, feesUpper = 0, penalties = 0, insideHours = 0, crossingHours = 0, gaps = 0;
  const events: RebalanceEvent[] = [];
  const series: SeriesPoint[] = [];
  const days = new Map<string, DayRow>();
  series.push({ t: first.t, close: first.close, pa, pb, state: "in", fees: 0, feesUpper: 0, value: toPrimary(valueUsd(first), first) });

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (c.t - candles[i - 1].t > HOUR) gaps += Math.round((c.t - candles[i - 1].t) / HOUR) - 1;
    // Fees for this hour use the bounds in force at its start; a candle that touches a bound counts in the upper scenario only.
    const state: RangeState = c.low >= pa && c.high <= pb ? "in" : c.high < pa || c.low > pb ? "out" : "cross";
    const s = shareAt(c);
    const poolFees = knownFees ? toPrimary(c.volumeUsd * (feeRate as number), c) : null;
    const hourFees = poolFees != null && s != null ? poolFees * s : 0;
    if (state === "in") {
      fees += hourFees;
      feesUpper += hourFees;
      insideHours++;
    }
    if (state === "cross") {
      feesUpper += hourFees;
      crossingHours++;
    }

    const day = new Date(c.t).toISOString().slice(0, 10);
    const d = days.get(day) ?? { date: day, hours: 0, inRangeHours: 0, feesToday: 0, rebalancesToday: 0, penaltyToday: 0 };
    d.hours++;
    if (state === "in") d.inRangeHours++;
    if (state === "in") d.feesToday += hourFees;

    // Close-based exit: trigger at the first close outside the bounds.
    const outside = c.close < pa || c.close > pb;
    let event: RebalanceEvent | null = null;
    if (rebalance && outside) {
      const before = valueUsd(c);
      const penalty = before * PENALTY_RATE;
      const [nextLower, nextUpper] = rangeAround(c.close, widthPct);
      event = {
        t: c.t, price: c.close, oldLower: pa, oldUpper: pb, newLower: nextLower, newUpper: nextUpper,
        valueBefore: toPrimary(before, c), penalty: toPrimary(penalty, c), valueAfter: toPrimary(before - penalty, c),
        rebalanceCount: events.length + 1,
      };
      penalties += event.penalty;
      [pa, pb] = [nextLower, nextUpper];
      position = openPosition(before - penalty, c.close, pa, pb, c.baseUsd, c.quoteUsd);
      events.push(event);
      d.rebalancesToday++;
      d.penaltyToday += event.penalty;
    }
    d.feesToDate = fees;
    d.lpValue = toPrimary(valueUsd(c), c);
    d.rebalanceCount = events.length;
    days.set(day, d);
    series.push({
      t: c.t, close: c.close, pa: event ? event.oldLower : pa, pb: event ? event.oldUpper : pb, state, fees, feesUpper,
      value: d.lpValue, event, poolFees, share: s, earned: state === "in" ? hourFees : 0, earnedUpper: state === "out" ? 0 : hourFees,
    });
  }

  const last = candles[candles.length - 1];
  const holdingUsd = held.x * last.baseUsd + held.y * last.quoteUsd;
  const base = { start: deposit, lpBeforeFees: toPrimary(valueUsd(last), last), costs, holding: toPrimary(holdingUsd, last) };
  const hours = candles.length - 1;
  return {
    feesKnown: knownFees && shareAt(last) != null,
    result: summarize({ ...base, fees }),
    upper: summarize({ ...base, fees: feesUpper }),
    timeInRange: hours ? insideHours / hours : 0,
    crossingHours,
    gaps,
    hours,
    rebalances: events.length,
    penalties,
    events,
    series,
    daily: [...days.values()],
    entry: { price: first.close, lower: series[0].pa, upper: series[0].pb, x: held.x, y: held.y, t: first.t },
    exit: { t: last.t, price: last.close, lower: pa, upper: pb },
  };
}

// Trim each pool's candles to the same window: the last `hours`, starting where every pool has data.
export function commonWindow(histories: Candle[][], hours: number) {
  const ends = histories.map((h) => h[h.length - 1]?.t).filter(Number.isFinite);
  if (!ends.length) return { start: null, end: null, candles: histories.map(() => [] as Candle[]) };
  const end = Math.min(...ends);
  const start = Math.max(end - hours * HOUR, ...histories.map((h) => h[0]?.t ?? Infinity).filter(Number.isFinite));
  return { start, end, candles: histories.map((h) => h.filter((c) => c.t >= start && c.t <= end)) };
}
