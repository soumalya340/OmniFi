import { MM } from "./constants";

export type Side = "long" | "short";

export type TradeOutcome = { price: number; gross: number; roe: number };

export type Trade = {
  margin: number;
  leverage: number;
  entry: number;
  mark: number;
  direction: 1 | -1;
  notional: number;
  quantity: number;
  liquidation: number;
  current: TradeOutcome | null;
  atPrice: (price: number) => TradeOutcome | null;
  thresholdReached: boolean;
  distancePercent: number;
};

export function tradeAt(
  lev: number,
  entry: number,
  mark: number,
  margin: number,
  side: Side,
): Trade {
  const direction: 1 | -1 = side === "long" ? 1 : -1;
  const notional = margin * lev;
  const qty = notional / entry;
  const denom = direction === 1 ? 1 - MM : 1 + MM;
  const liqRaw =
    direction === 1
      ? (entry * qty - margin) / (qty * denom)
      : (entry * qty + margin) / (qty * denom);
  const liquidation = Math.max(0, liqRaw);
  const at = (price: number): TradeOutcome | null => {
    if (!(price > 0)) return null;
    const gross = direction * (price - entry) * qty;
    return { price, gross, roe: (gross / margin) * 100 };
  };
  const current = at(mark);
  const thresholdReached = direction === 1 ? mark <= liquidation : mark >= liquidation;
  return {
    margin,
    leverage: lev,
    entry,
    mark,
    direction,
    notional,
    quantity: qty,
    liquidation,
    current,
    atPrice: at,
    thresholdReached,
    distancePercent: (Math.abs(mark - liquidation) / mark) * 100,
  };
}

export function requiredLev(entry: number, desired: number, side: Side) {
  const direction = side === "long" ? 1 : -1;
  const denom =
    direction === 1
      ? 1 - (desired / entry) * (1 - MM)
      : (desired / entry) * (1 + MM) - 1;
  const lev = denom > 0 ? 1 / denom : null;
  const ok =
    lev != null &&
    lev >= 1 &&
    lev <= 250 &&
    (direction === 1 ? desired < entry : desired > entry);
  return ok ? lev : null;
}

export type PaperCall = {
  id: string;
  asset: string;
  direction: "up" | "down";
  margin: number;
  leverage: number;
  stop: number;
  take: number;
  entry: number;
  openedAt: number;
  expiresAt: number;
  status: "open" | "settled";
  exit?: number;
  settledAt?: number;
  pnl?: number;
  reason?: string;
};

export function paperGross(call: PaperCall, price: number) {
  if (!(price > 0) || !(call.entry > 0)) return null;
  const dir = call.direction === "up" ? 1 : -1;
  const gross = call.margin * call.leverage * dir * (price / call.entry - 1);
  return Math.max(-call.margin * (call.stop / 100), Math.min(call.margin * (call.take / 100), gross));
}

export function paperNet(call: PaperCall, price: number) {
  const g = paperGross(call, price);
  return g == null ? null : g > 0 ? g * 0.9 : g;
}
