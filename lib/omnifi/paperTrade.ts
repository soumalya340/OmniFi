export const PAPER_START_BALANCE = 10_000;
export const PAPER_FEE_RATE = 0.1;
export const PAPER_STORAGE_KEY = "omnifi-paper-calls-v1";

export type PaperDirection = "up" | "down";
export type PaperCall = {
  id: string;
  asset: string;
  direction: PaperDirection;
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
export type PaperState = { balance: number; calls: PaperCall[] };
export type PaperQuote = { price: number; receivedAt: number };
export type PaperSettings = {
  asset: string;
  direction: PaperDirection;
  margin: number;
  leverage: number;
  stop: number;
  take: number;
  duration: number;
};

type Settled = { status: string; pnl?: number };

export function paperStats(calls: Settled[]) {
  const settled = calls.filter((call) => call.status === "settled" && Number.isFinite(call.pnl)) as { pnl: number }[];
  return {
    wins: settled.filter((call) => call.pnl > 0).length,
    losses: settled.filter((call) => call.pnl < 0).length,
    draws: settled.filter((call) => call.pnl === 0).length,
    netPnl: settled.reduce((sum, call) => sum + call.pnl, 0),
  };
}

export function freshQuote(quote: Partial<PaperQuote> | null | undefined, now = Date.now()): quote is PaperQuote {
  return (
    Number.isFinite(quote?.price) &&
    (quote?.price as number) > 0 &&
    Number.isFinite(quote?.receivedAt) &&
    now >= (quote?.receivedAt as number) &&
    now - (quote?.receivedAt as number) < 60_000
  );
}

type Position = Pick<PaperCall, "direction" | "margin" | "leverage" | "stop" | "take" | "entry">;

export function paperGross(call: Position, price: number | undefined) {
  if (!((price ?? 0) > 0) || !(call.entry > 0)) return null;
  const direction = call.direction === "up" ? 1 : -1;
  const gross = call.margin * call.leverage * direction * ((price as number) / call.entry - 1);
  return Math.max((-call.margin * call.stop) / 100, Math.min((call.margin * call.take) / 100, gross));
}

export function paperNet(call: Position, price: number | undefined) {
  const gross = paperGross(call, price);
  return gross === null ? null : gross > 0 ? gross * (1 - PAPER_FEE_RATE) : gross;
}

export function openPaperCall(
  state: PaperState,
  settings: PaperSettings,
  quote: Partial<PaperQuote> | null | undefined,
  now = Date.now(),
): PaperState {
  const { asset, direction, margin, leverage, stop, take, duration } = settings;
  if (
    !freshQuote(quote, now) ||
    !["up", "down"].includes(direction) ||
    !Number.isFinite(margin) ||
    margin < 0.5 ||
    margin > state.balance ||
    !Number.isInteger(leverage) ||
    leverage < 1 ||
    leverage > 30 ||
    stop < 5 ||
    stop > 50 ||
    take < 5 ||
    take > 100 ||
    ![5, 15].includes(duration)
  ) {
    return state;
  }
  const call: PaperCall = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    asset,
    direction,
    margin,
    leverage,
    stop,
    take,
    entry: quote.price,
    openedAt: now,
    expiresAt: now + duration * 60_000,
    status: "open",
  };
  return { balance: state.balance - margin, calls: [call, ...state.calls] };
}

export function settlePaperCalls(
  state: PaperState,
  quotes: Record<string, Partial<PaperQuote> | undefined>,
  now = Date.now(),
  manualId: string | null = null,
): PaperState {
  let balance = state.balance;
  let changed = false;
  const calls = state.calls.map((call) => {
    if (call.status !== "open") return call;
    const quote = quotes[call.asset];
    if (!freshQuote(quote, now) || quote.receivedAt < call.openedAt) return call;
    const gross = paperGross(call, quote.price) as number;
    const reason =
      manualId === call.id
        ? "closed early"
        : gross <= (-call.margin * call.stop) / 100 + 1e-9
          ? "stop loss"
          : gross >= (call.margin * call.take) / 100 - 1e-9
            ? "take profit"
            : now >= call.expiresAt
              ? "timer"
              : null;
    if (!reason) return call;
    const pnl = paperNet(call, quote.price) as number;
    balance += call.margin + pnl;
    changed = true;
    return { ...call, status: "settled" as const, exit: quote.price, settledAt: now, pnl, reason };
  });
  return changed ? { balance, calls } : state;
}
