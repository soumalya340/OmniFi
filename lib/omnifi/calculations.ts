export type TradeInputs = {
  symbol: string;
  side: string;
  entryMode: string;
  priceMode: string;
  priceSource: string;
  margin: string;
  leverage: string;
  entry: string;
  mark: string;
  target: string;
  stop: string;
  maintenance: string;
  openFee: string;
  closeFee: string;
  fundingRate: string;
  fundingIntervals: string;
  slippage: string;
  desiredLiquidation: string;
};

export const DEFAULTS: TradeInputs = {
  symbol: "SOL",
  side: "short",
  entryMode: "manual",
  priceMode: "live",
  priceSource: "binance",
  margin: "490",
  leverage: "10",
  entry: "72.44",
  mark: "72.44",
  target: "70",
  stop: "74",
  maintenance: "0.5",
  openFee: "0.05",
  closeFee: "0.05",
  fundingRate: "0.01",
  fundingIntervals: "3",
  slippage: "0",
  desiredLiquidation: "78",
};

export const PRESET_LEVERAGES = [2, 3, 5, 8, 10, 12, 15, 20, 25, 50];
export const MAX_LEVERAGE = 250;

export function normalizeLeverageInput(value: string): string | null {
  if (!/^\d*$/.test(value)) return null;
  if (value === "") return "";
  return String(Math.max(1, Math.min(MAX_LEVERAGE, Number(value))));
}

// Keep advanced inputs in state for future use, but exclude their values from
// the active slider calculator while those controls are disabled.
export function withBasicScenario(raw: TradeInputs): TradeInputs {
  return {
    ...raw,
    target: "",
    stop: "",
    maintenance: DEFAULTS.maintenance,
    openFee: "0",
    closeFee: "0",
    fundingRate: "0",
    fundingIntervals: "0",
    slippage: "0",
  };
}

export function parseInput(value: unknown): number {
  if (value === "" || value == null) return NaN;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

export type FieldErrors = Partial<Record<keyof TradeInputs, string>>;

export function validateInputs(raw: TradeInputs): FieldErrors {
  const errors: FieldErrors = {};
  const required = ["margin", "leverage", "entry", "mark"] as const;
  const optionalPrices = ["target", "stop", "desiredLiquidation"] as const;
  for (const key of required) {
    if (!(parseInput(raw[key]) > 0)) errors[key] = "Enter a number above zero.";
  }
  for (const key of optionalPrices) {
    if (raw[key] !== "" && !(parseInput(raw[key]) > 0)) errors[key] = "Enter a price above zero.";
  }
  if (
    Number.isFinite(parseInput(raw.leverage)) &&
    (!Number.isInteger(parseInput(raw.leverage)) || parseInput(raw.leverage) < 1 || parseInput(raw.leverage) > MAX_LEVERAGE)
  ) {
    errors.leverage = `Use a whole number from 1 to ${MAX_LEVERAGE}x.`;
  }
  if (
    parseInput(raw.margin) > 0 &&
    parseInput(raw.leverage) > 0 &&
    parseInput(raw.entry) > 0 &&
    (!Number.isFinite(parseInput(raw.margin) * parseInput(raw.leverage)) ||
      !Number.isFinite((parseInput(raw.margin) * parseInput(raw.leverage)) / parseInput(raw.entry)))
  ) {
    errors.margin = "These values produce a position that is too large.";
  }
  for (const key of ["maintenance", "openFee", "closeFee", "slippage"] as const) {
    const value = parseInput(raw[key]);
    if (!(value >= 0 && value < 100)) errors[key] = "Enter a percentage from 0 to 100.";
  }
  if (parseInput(raw.maintenance) + parseInput(raw.closeFee) >= 100) {
    errors.maintenance = "Maintenance plus closing fee must be below 100%.";
  }
  const fundingRate = parseInput(raw.fundingRate);
  if (!Number.isFinite(fundingRate) || Math.abs(fundingRate) >= 100) {
    errors.fundingRate = "Enter a rate between −100% and 100%.";
  }
  const intervals = parseInput(raw.fundingIntervals);
  if (!(intervals >= 0 && Number.isInteger(intervals) && intervals <= 1000)) {
    errors.fundingIntervals = "Enter 0–1,000 whole intervals.";
  }
  return errors;
}

export type Outcome = {
  price: number;
  execution: number;
  gross: number;
  openingFee: number;
  closingFee: number;
  fundingCost: number;
  net: number;
  roe: number;
};

export type Trade = {
  margin: number;
  leverage: number;
  entry: number;
  mark: number;
  direction: 1 | -1;
  notional: number;
  quantity: number;
  liquidation: number;
  liquidationRaw: number;
  openingFee: number;
  fundingCost: number;
  current: Outcome;
  target: Outcome | null;
  stop: Outcome | null;
  atPrice: (price: number, includeSlippage?: boolean) => Outcome | null;
  breakEven: number;
  riskReward: number | null;
  marginRatio: number | null;
  thresholdReached: boolean;
  stopBeyondLiquidation: boolean;
  targetBeyondLiquidation: boolean;
  stopOnWrongSide: boolean;
  targetOnWrongSide: boolean;
  distance: number;
  distancePercent: number;
  desired: number | null;
  requiredLeverage: number | null;
  maintenance: number;
  closeRate: number;
  openRate: number;
  slippage: number;
};

export function calculateTrade(raw: TradeInputs): { errors: FieldErrors; trade: Trade | null } {
  const errors = validateInputs(raw);
  if (Object.keys(errors).some((key) => !["target", "stop", "desiredLiquidation"].includes(key))) {
    return { errors, trade: null };
  }

  const margin = parseInput(raw.margin);
  const leverage = parseInput(raw.leverage);
  const entry = parseInput(raw.entry);
  const mark = parseInput(raw.mark);
  const direction: 1 | -1 = raw.side === "long" ? 1 : -1;
  const maintenance = parseInput(raw.maintenance) / 100;
  const openRate = parseInput(raw.openFee) / 100;
  const closeRate = parseInput(raw.closeFee) / 100;
  const fundingRate = parseInput(raw.fundingRate) / 100;
  const intervals = parseInput(raw.fundingIntervals);
  const slippage = parseInput(raw.slippage) / 100;
  const notional = margin * leverage;
  const quantity = notional / entry;
  const openingFee = notional * openRate;
  // Positive funding is paid by longs and received by shorts. Assumes a
  // constant rate and entry notional at every future funding interval.
  const fundingCost = direction * notional * fundingRate * intervals;
  const denominator = direction === 1 ? 1 - maintenance - closeRate : 1 + maintenance + closeRate;
  const liquidationRaw =
    direction === 1
      ? (entry * quantity - margin + openingFee) / (quantity * denominator)
      : (entry * quantity + margin - openingFee) / (quantity * denominator);
  const liquidation = Math.max(0, liquidationRaw);

  const atPrice = (price: number, includeSlippage = false): Outcome | null => {
    if (!Number.isFinite(price) || price <= 0) return null;
    const execution = price * (1 - direction * (includeSlippage ? slippage : 0));
    const gross = direction * (execution - entry) * quantity;
    const closingFee = execution * quantity * closeRate;
    const net = gross - openingFee - closingFee - fundingCost;
    const roe = (net / margin) * 100;
    if (![execution, gross, closingFee, net, roe].every(Number.isFinite)) return null;
    return { price, execution, gross, openingFee, closingFee, fundingCost, net, roe };
  };

  const target = !errors.target && raw.target !== "" ? atPrice(parseInput(raw.target), true) : null;
  const stop = !errors.stop && raw.stop !== "" ? atPrice(parseInput(raw.stop), true) : null;
  const current = atPrice(mark);
  if (!current) {
    return { errors: { ...errors, mark: "This price produces a result that is too large." }, trade: null };
  }
  const thresholdReached = direction === 1 ? mark <= liquidation : mark >= liquidation;
  const stopBeyondLiquidation = !!stop && (direction === 1 ? stop.price <= liquidation : stop.price >= liquidation);
  const targetBeyondLiquidation = !!target && (direction === 1 ? target.price <= liquidation : target.price >= liquidation);
  const stopOnWrongSide = !!stop && direction * (stop.price - entry) >= 0;
  const targetOnWrongSide = !!target && direction * (target.price - entry) <= 0;

  // Solve net P&L = 0 for the displayed trigger price, with both fees,
  // projected funding, and unfavorable exit slippage included.
  const breakEvenExecution = (direction * quantity * entry + openingFee + fundingCost) / (quantity * (direction - closeRate));
  const breakEven = breakEvenExecution / (1 - direction * slippage);
  const targetProfit = target && !targetBeyondLiquidation ? target.net : null;
  const stopLoss = stop && !stopBeyondLiquidation ? stop.net : null;
  const riskReward = targetProfit !== null && stopLoss !== null && targetProfit > 0 && stopLoss < 0 ? targetProfit / Math.abs(stopLoss) : null;
  const marginAtMark = margin + direction * (mark - entry) * quantity - openingFee;
  const maintenanceAtMark = mark * quantity * (maintenance + closeRate);
  const marginRatio = maintenanceAtMark > 0 ? marginAtMark / maintenanceAtMark : null;
  const desired = !errors.desiredLiquidation && raw.desiredLiquidation !== "" ? parseInput(raw.desiredLiquidation) : null;
  const desiredDenominator =
    desired == null
      ? NaN
      : direction === 1
        ? 1 + openRate - (desired / entry) * (1 - maintenance - closeRate)
        : (desired / entry) * (1 + maintenance + closeRate) - 1 + openRate;
  const requiredLeverage = desiredDenominator > 0 ? 1 / desiredDenominator : null;
  const desiredValid =
    requiredLeverage !== null &&
    requiredLeverage >= 1 &&
    requiredLeverage <= MAX_LEVERAGE &&
    desired !== null &&
    (direction === 1 ? desired < entry : desired > entry);

  return {
    errors,
    trade: {
      margin, leverage, entry, mark, direction, notional, quantity, liquidation,
      liquidationRaw, openingFee, fundingCost, current, target, stop, atPrice,
      breakEven, riskReward, marginRatio, thresholdReached, stopBeyondLiquidation,
      targetBeyondLiquidation, stopOnWrongSide, targetOnWrongSide,
      distance: Math.abs(mark - liquidation),
      distancePercent: (Math.abs(mark - liquidation) / mark) * 100,
      desired, requiredLeverage: desiredValid ? requiredLeverage : null,
      maintenance, closeRate, openRate, slippage,
    },
  };
}

export type LeverageRow = Trade & { level: number };

export function compareLeverages(raw: TradeInputs): LeverageRow[] {
  const current = parseInput(raw.leverage);
  const levels = [...new Set([...PRESET_LEVERAGES, current])].filter(Number.isFinite).sort((a, b) => a - b);
  return levels
    .map((level) => {
      const { trade } = calculateTrade({ ...raw, leverage: String(level) });
      return trade ? { level, ...trade } : null;
    })
    .filter((row): row is LeverageRow => row !== null);
}
