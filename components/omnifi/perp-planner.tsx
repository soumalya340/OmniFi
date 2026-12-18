"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  DEFAULTS,
  MAX_LEVERAGE,
  calculateTrade,
  compareLeverages,
  normalizeLeverageInput,
  withBasicScenario,
  type Trade,
  type TradeInputs,
} from "@/lib/omnifi/calculations";
import { PRICE_SOURCES, RISK_ASSETS, normalizeAsset, resolveTradePrices, type PriceSource } from "@/lib/omnifi/priceFeed";
import { tradingViewChartUrl, tradingViewSymbol } from "@/lib/omnifi/tradingView";
import { useLivePrice } from "@/lib/omnifi/useLivePrice";
import { CandleChart } from "./candle-chart";
import { MoveNote } from "./move-note";
import { PerpMarkets } from "./perp-markets";
import { Fld, Opts, Panel } from "./ui";

const STORAGE_KEY = "omnifi-perp-calculator-v1";
const PERCENT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const QUICK_LEVERAGE = [2, 5, 10, 20, 50, 100];
const SCENARIO_MOVES = [-10, -5, 0, 5, 10];
const FIELD_LABELS: Partial<Record<keyof TradeInputs, string>> = {
  margin: "margin",
  leverage: "leverage",
  entry: "entry price",
  mark: "current price",
  desiredLiquidation: "desired liquidation",
};

function priceDigits(value: number) {
  return value < 0.0001 ? 10 : value < 1 ? 6 : value < 10 ? 4 : 2;
}
function fixed(value: number, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  const amount = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(value));
  return `${value < 0 ? "−" : ""}${amount}`;
}
const signed = (value: number | null | undefined, digits = 2) =>
  value != null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${fixed(value, digits)}` : "—";
const money = (value: number, digits = 2) => (Number.isFinite(value) ? `${fixed(value, digits)} USDC` : "—");
const signedMoney = (value: number | null | undefined) => (value != null && Number.isFinite(value) ? `${signed(value)} USDC` : "—");
const plainPrice = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) && value >= 0 ? fixed(value, priceDigits(value)) : "—";
const price = (value: number | null | undefined) => (value != null && Number.isFinite(value) && value >= 0 ? `${plainPrice(value)} USDC` : "—");
const editablePrice = (value: number) => (Number.isFinite(value) ? value.toFixed(priceDigits(value)) : "");
const number = (value: number, digits = 4) => (Number.isFinite(value) ? new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value) : "—");
const percent = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) ? `${PERCENT.format(value).replace(/^-/, "−")}%` : "—";
const signedPercent = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${percent(value)}` : "—";
const tone = (value: number | null | undefined) => ((value ?? 0) > 0 ? "g" : (value ?? 0) < 0 ? "r" : "");

type Query = Record<string, string | string[] | undefined> | undefined;

// Saved inputs first, then anything the URL carries (a shared trade link wins over what was saved).
function readInitial(query: Query): { inputs: TradeInputs; scenario: string | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") as Partial<TradeInputs>;
    const fromUrl: Record<string, string> = {};
    for (const [key, value] of Object.entries(query ?? {})) {
      const first = Array.isArray(value) ? value[0] : value;
      if (first != null && (key in DEFAULTS || key === "scenario")) fromUrl[key] = first;
    }
    const merged: Record<string, string> = { ...DEFAULTS, ...saved, ...fromUrl };
    let scenario: string | null = null;
    if (fromUrl.scenario != null) {
      scenario = fromUrl.scenario;
      merged.mark = fromUrl.scenario;
      merged.priceMode = "manual";
    }
    delete merged.scenario;
    // A first-time visitor has no fill to enter, so entry follows the live quote instead of a made-up price.
    if (!("entry" in saved) && !("entryMode" in saved) && !("entry" in fromUrl) && !("entryMode" in fromUrl)) merged.entryMode = "live";
    merged.side = merged.side === "long" ? "long" : "short";
    // Only the listed pairs are offered; anything else saved or linked falls back to SOL.
    merged.symbol = (RISK_ASSETS as readonly string[]).includes(normalizeAsset(merged.symbol)) ? normalizeAsset(merged.symbol) : "SOL";
    merged.priceMode = merged.priceMode === "manual" ? "manual" : "live";
    merged.entryMode = merged.entryMode === "live" ? "live" : "manual";
    merged.priceSource = merged.priceSource in PRICE_SOURCES ? merged.priceSource : "binance";
    merged.leverage = normalizeLeverageInput(String(merged.leverage)) || DEFAULTS.leverage;
    return { inputs: merged as unknown as TradeInputs, scenario };
  } catch {
    return { inputs: DEFAULTS, scenario: null };
  }
}

const noop = () => () => {};

/** Saved inputs and the URL only exist in the browser, so the planner itself mounts after hydration. */
export function PerpPlanner({ initialQuery }: { initialQuery?: Query }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? (
    <Planner initialQuery={initialQuery} />
  ) : (
    <section className="view on" id="v-perp-planner">
      <div className="t-intro">
        <h1>Perp Planner</h1>
      </div>
    </section>
  );
}

// The price axis: the losing side of liquidation is hatched, and each price has a pin.
function PriceMap({ trade, scenarioPrice, liquidated }: { trade: Trade; scenarioPrice: number | undefined; liquidated: boolean }) {
  const scen = scenarioPrice && scenarioPrice > 0 ? scenarioPrice : trade.mark;
  const plo = Math.min(trade.liquidation, scen, trade.entry, trade.mark) * 0.97;
  const phi = Math.max(trade.liquidation, scen, trade.entry, trade.mark) * 1.03;
  const pos = (v: number) => Math.max(0, Math.min(100, ((v - plo) / (phi - plo || 1)) * 100));
  const il = pos(trade.liquidation);
  const zone = trade.direction === 1 ? { left: 0, width: `${il}%` } : { left: `${il}%`, right: 0 };
  const pins = [
    { key: "entry", v: trade.entry, cls: "top", color: "var(--t-text)", label: "entry " + plainPrice(trade.entry), skip: false },
    { key: "liq", v: trade.liquidation, cls: "bot", color: "var(--t-red)", label: "liq " + plainPrice(trade.liquidation), skip: false },
    { key: "now", v: trade.mark, cls: "top", color: "var(--t-dim)", label: "now " + plainPrice(trade.mark), skip: Math.abs(pos(trade.mark) - pos(trade.entry)) < 12 },
    {
      key: "scen",
      v: scen,
      cls: "bot dot",
      color: liquidated ? "var(--t-red)" : "var(--t-key)",
      label: "scenario " + plainPrice(scen),
      skip: Math.abs(pos(scen) - il) < 14,
    },
  ];
  const edge = (x: number) => (x < 8 ? "translateX(0)" : x > 92 ? "translateX(-100%)" : "translateX(-50%)");
  return (
    <>
      <div
        className="o-pmap"
        id="pmap"
        role="img"
        aria-label={`Entry ${price(trade.entry)}, current ${price(trade.mark)}, liquidation ${price(trade.liquidation)}, scenario ${price(scen)}`}
      >
        <div className="o-pmap-rail" />
        <div className="o-pmap-zone" style={zone} title="liquidation zone" />
        {pins.map((pin) => {
          const x = pos(pin.v);
          return (
            <div key={pin.key} className={`o-pmap-pin ${pin.cls}`} style={{ left: `${x}%`, color: pin.color }}>
              {pin.skip ? null : <span style={{ transform: edge(x) }}>{pin.label}</span>}
            </div>
          );
        })}
      </div>
      <div className="o-pmap-ends">
        <span>lower price</span>
        <span>higher price</span>
      </div>
    </>
  );
}

function Planner({ initialQuery }: { initialQuery?: Query }) {
  const router = useRouter();
  const first = useMemo(() => readInitial(initialQuery), [initialQuery]);
  const [inputs, setInputs] = useState<TradeInputs>(first.inputs);
  const [scenario, setScenario] = useState<string | null>(first.scenario);
  const [leverageDraft, setLeverageDraft] = useState<string | null>(null);
  const [followEntry, setFollowEntry] = useState(false);
  const [lock, setLock] = useState<{ symbol: string; source: string; text: string } | null>(null);
  // With a live entry the plan starts at zero P&L, so the scenario starts 5% against the side until one is chosen.
  const [seedActive, setSeedActive] = useState(first.scenario === null);
  const [resultVisible, setResultVisible] = useState(true);
  const [marketOpen, setMarketOpen] = useState(() => !window.matchMedia("(max-width: 760px)").matches);
  const [announce, setAnnounce] = useState("");
  const [copied, setCopied] = useState(false);
  const announced = useRef(false);
  const summaryRef = useRef("");
  const [last, setLast] = useState<{ symbol: string; trade: Trade } | null>(null);

  const needsLivePrice = inputs.entryMode === "live" || inputs.priceMode === "live";
  const symbolRef = useRef(inputs.symbol);
  const sourceRef = useRef(inputs.priceSource);
  const lockWanted = useRef(false);
  useEffect(() => {
    symbolRef.current = inputs.symbol;
    sourceRef.current = inputs.priceSource;
    lockWanted.current = inputs.entryMode === "live" && !followEntry;
  });
  // The first quote of a market fixes a live entry, so the plan holds still while prices tick.
  const onQuote = useCallback((priceText: string) => {
    if (!lockWanted.current) return;
    setLock((previous) =>
      previous && previous.symbol === symbolRef.current && previous.source === sourceRef.current
        ? previous
        : { symbol: symbolRef.current, source: sourceRef.current, text: priceText },
    );
  }, []);
  const livePrice = useLivePrice(needsLivePrice, inputs.priceSource, inputs.symbol, onQuote);

  const lockedEntry =
    inputs.entryMode === "live" && !followEntry && lock?.symbol === inputs.symbol && lock?.source === inputs.priceSource ? lock.text : null;
  const effectiveInputs = useMemo(
    () => withBasicScenario(resolveTradePrices(lockedEntry ? { ...inputs, entryMode: "manual", entry: lockedEntry } : inputs, livePrice.priceText)),
    [inputs, lockedEntry, livePrice.priceText],
  );
  const { trade, errors } = useMemo(() => calculateTrade(effectiveInputs), [effectiveInputs]);
  const comparisons = useMemo(() => (trade ? compareLeverages(effectiveInputs) : []), [effectiveInputs, trade]);
  const tvSymbol = tradingViewSymbol(inputs.priceSource, inputs.symbol);
  const fullChart = tvSymbol ? tradingViewChartUrl(tvSymbol) : "https://www.tradingview.com/";

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs));
    } catch {}
  }, [inputs]);

  const update = (name: string, value: string) => setInputs((previous) => ({ ...previous, [name]: value }));
  const stopSeeding = () => setSeedActive(false);
  const setClosingPrice = (value: string) => {
    stopSeeding();
    setScenario(value);
    setInputs((previous) => ({ ...previous, mark: value, priceMode: "manual" }));
  };
  const setClosingMode = (value: "manual" | "live") => {
    if (value === inputs.priceMode) return;
    stopSeeding();
    setScenario(value === "live" ? null : livePrice.priceText || inputs.mark);
    setInputs((previous) => ({
      ...previous,
      priceMode: value,
      mark: value === "manual" ? livePrice.priceText || previous.mark : previous.mark,
    }));
  };
  const setLeverage = (value: number) => {
    setLeverageDraft(null);
    update("leverage", String(Math.max(1, Math.min(MAX_LEVERAGE, Math.round(value)))));
  };
  // Switching to manual keeps the entry you were looking at; switching to live locks at the next quote.
  const setEntryMode = (value: "manual" | "live") => {
    stopSeeding();
    if (value === "live") {
      setFollowEntry(false);
      setLock(null);
    }
    setInputs((previous) => ({
      ...previous,
      entryMode: value,
      ...(value === "manual" && Number(effectiveInputs.entry) > 0 ? { entry: editablePrice(Number(effectiveInputs.entry)) } : {}),
    }));
  };
  const lockNow = () => {
    setFollowEntry(false);
    setLock(livePrice.priceText ? { symbol: inputs.symbol, source: inputs.priceSource, text: livePrice.priceText } : null);
  };
  const share = async () => {
    const url = new URL(window.location.origin + "/perp-planner");
    url.search = new URLSearchParams(inputs as unknown as Record<string, string>).toString();
    const chosen = scenarioText;
    if (chosen !== null && chosen !== "") url.searchParams.set("scenario", chosen);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy your trade link", url.toString());
    }
  };

  const waitingForQuote = needsLivePrice && !livePrice.price;
  // While an input is invalid, keep showing the last valid result for this pair, dimmed, instead of blanking the planner.
  if (trade && (last?.trade !== trade || last.symbol !== inputs.symbol)) setLast({ symbol: inputs.symbol, trade });
  const invalidFields = Object.keys(errors).map((key) => FIELD_LABELS[key as keyof TradeInputs]).filter(Boolean);
  const stale = !trade && !waitingForQuote && invalidFields.length > 0 && last?.symbol === inputs.symbol;
  const shown = trade || (stale ? (last as { trade: Trade }).trade : null);

  const seeding = seedActive && !!trade && !!lockedEntry && inputs.entryMode === "live" && inputs.priceMode === "live";
  const seededText = trade ? editablePrice(trade.entry * (1 + (trade.direction === 1 ? -0.05 : 0.05))) : null;
  const scenarioText = seeding ? seededText : scenario;
  const scenarioValue = scenarioText === null ? shown?.mark : Number(scenarioText);
  const scenarioResult = scenarioText !== "" && shown && scenarioValue !== undefined ? shown.atPrice(scenarioValue) : null;
  const scenarioIsLiquidated =
    !!shown && !!scenarioResult && scenarioValue !== undefined && (shown.direction === 1 ? scenarioValue <= shown.liquidation : scenarioValue >= shown.liquidation);
  // Keep the range fixed while dragging changes the closing price.
  const bounds = shown ? [shown.entry, shown.liquidation].filter((value) => Number.isFinite(value) && value > 0) : [];
  const sliderMin = bounds.length ? Math.min(...bounds) * 0.5 : 0;
  const sliderMax = bounds.length ? Math.max(...bounds) * 1.5 : 1;
  const scenarioMove = shown && scenarioResult && scenarioValue !== undefined ? (scenarioValue / shown.entry - 1) * 100 : null;
  const scenarioVsCurrent = shown && scenarioResult && scenarioValue !== undefined ? (scenarioValue / shown.mark - 1) * 100 : null;
  const warnings = trade
    ? [
        needsLivePrice && livePrice.status !== "live" && "Live price is delayed or disconnected. The last quote may be stale.",
        trade.thresholdReached && "The selected current price has reached the estimated liquidation level.",
      ].filter(Boolean)
    : [];
  const sliderValue = shown ? (scenarioResult && scenarioValue !== undefined ? scenarioValue : shown.mark) : 0;
  const sliderFill = sliderMax > sliderMin ? `${Math.max(0, Math.min(100, ((sliderValue - sliderMin) / (sliderMax - sliderMin)) * 100))}%` : "0%";
  const planDead = !!trade && (scenarioIsLiquidated || trade.thresholdReached);
  const entryShown = lockedEntry ? editablePrice(Number(lockedEntry)) : livePrice.price ? editablePrice(livePrice.price) : "";
  const feedLabel = ({ live: "live", stale: "stale", unavailable: "no quote", invalid: "no quote", reconnecting: "reconnecting" } as Record<string, string>)[livePrice.status] || "connecting";
  const feedTone = livePrice.status === "live" ? "g" : ["stale", "unavailable", "invalid"].includes(livePrice.status) ? "r" : "y";
  const nudgeScenario = (direction: number) =>
    shown && setClosingPrice(editablePrice(Math.max(0.0000000001, (scenarioValue || shown.entry) + shown.entry * 0.01 * direction)));

  const leverageNumber = Number(inputs.leverage);
  const marginNumber = Number(inputs.margin);
  const pairQuote = PRICE_SOURCES[inputs.priceSource as PriceSource]?.quote || "USD";
  const leverageLabel = leverageNumber > 0 ? `${number(leverageNumber, 2)}×` : "—×";
  // Hands the plan to the Arena: pair in the path, side, leverage and margin in the query.
  const paperHref = trade
    ? `/arena/${inputs.symbol}?${new URLSearchParams({ side: inputs.side, lev: String(leverageNumber), margin: String(marginNumber) })}`
    : "/arena";
  const fixFields = invalidFields.length ? invalidFields.join(", ") : "the highlighted fields";

  // Screen readers hear the outcome after the user changes the plan, not on every price tick.
  const summary =
    shown && scenarioResult
      ? `Scenario ${scenarioIsLiquidated ? "liquidated" : `P&L ${signedMoney(scenarioResult.gross)}`}, liquidation at ${price(shown.liquidation)}`
      : "";
  useEffect(() => {
    summaryRef.current = summary;
  });
  const announceKey = [inputs.side, inputs.margin, inputs.leverage, inputs.entry, inputs.mark, scenarioText].join("|");
  useEffect(() => {
    if (!announced.current) {
      announced.current = true;
      return;
    }
    const timer = setTimeout(() => setAnnounce(summaryRef.current), 800);
    return () => clearTimeout(timer);
  }, [announceKey]);

  // On phones a bar keeps P&L and liquidation in view whenever the Result panel is off screen.
  useEffect(() => {
    const node = document.getElementById("panel-2");
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setResultVisible(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;
      if (event.key === "Escape") {
        if (typing) target.blur?.();
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey || typing) return;
      // Shift decides the case, so Caps Lock cannot turn a planning key into a navigation key.
      const key = /^[a-z]$/i.test(event.key) ? (event.shiftKey ? event.key.toUpperCase() : event.key.toLowerCase()) : event.key;
      if (key === "w") document.getElementById("top-acct")?.click();
      if (key === "/") {
        event.preventDefault();
        document.getElementById("field-symbol")?.focus();
      }
      if (key === "l") update("side", "long");
      if (key === "s") update("side", "short");
      if (key === "c") share();
      if (key === "o") window.open(fullChart, "_blank", "noopener");
      if (key === "p" && trade && !planDead) router.push(paperHref);
      if (key === "+" || key === "=") setLeverage(Number(inputs.leverage) + 1);
      if (key === "-") setLeverage(Number(inputs.leverage) - 1);
      if (key === "0") {
        stopSeeding();
        setScenario(null);
      }
      if (/^[1-8]$/.test(key)) {
        if (Number(key) >= 4 && Number(key) <= 6) setMarketOpen(true);
        window.setTimeout(() => document.getElementById(`panel-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
      }
      if (key === "ArrowLeft" || key === "ArrowRight") {
        event.preventDefault();
        nudgeScenario(key === "ArrowRight" ? 1 : -1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  return (
    <section className="view on" id="v-perp-planner">
      <a
        className="t-sr t-skip"
        href="#panel-2"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("field-scenario")?.focus();
          document.getElementById("panel-2")?.scrollIntoView({ block: "start" });
        }}
      >
        Skip to result
      </a>
      <div className="t-intro">
        <h1>Perp Planner</h1>
        <p>
          A perpetual future is a leveraged bet on a price rising or falling. Enter your margin, leverage and entry to see the profit or loss
          at any price and where the position would be liquidated. Fees and funding are not included, and nothing here places an order.
        </p>
      </div>
      <div className="t-sr" role="status" aria-live="polite">
        {announce}
      </div>
      <div className="t-grid t-g-setup">
        <Panel
          id="panel-1"
          title={
            <h2 id="ticket-title">
              <b className="k">[1]</b> Trade setup
            </h2>
          }
          aria-labelledby="ticket-title"
          infoLabel="Trade setup"
          info={
            <>
              Describe the trade: pair, long or short, margin, leverage, entry and current price. The chart and every panel follow the pair (
              <b className="k">/</b> jumps to it). Prices follow the live exchange quote unless you switch them to manual. Nothing here places an order;
              every panel recalculates from these inputs.
            </>
          }
        >
          <div className="t-row t-row-top">
            <label className="d" htmlFor="field-symbol">
              Pair
            </label>
            <select id="field-symbol" name="symbol" className="t-sel" value={inputs.symbol} onChange={(event) => update("symbol", event.target.value)}>
              {RISK_ASSETS.map((asset) => (
                <option key={asset} value={asset}>{`${asset}-${pairQuote}`}</option>
              ))}
            </select>
          </div>
          <div className="t-row">
            <span className="d">Side</span>
            <Opts
              label="Position direction"
              value={inputs.side}
              onChange={(value) => update("side", value)}
              options={[
                { value: "long", label: "↗ Long", className: "long" },
                { value: "short", label: "↘ Short", className: "short" },
              ]}
            />
          </div>
          <div className="t-grid t-pair">
            <Fld label="Margin" name="margin" value={inputs.margin} onChange={update} unit="USDC" error={errors.margin} min="0" />
          </div>
          <div className="t-row t-row-lev">
            <label className="d" htmlFor="field-leverage">
              Leverage
            </label>
            <span className="t-lev">
              <button type="button" className="t-btn" aria-label="Decrease leverage" onClick={() => setLeverage(leverageNumber - 1)} disabled={leverageNumber <= 1}>
                −
              </button>
              <span className="t-lev-v">
                <input
                  id="field-leverage"
                  name="leverage"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  value={leverageDraft ?? inputs.leverage}
                  aria-invalid={!!errors.leverage}
                  className="num"
                  size={Math.max(1, String(leverageDraft ?? inputs.leverage).length)}
                  onChange={(event) => {
                    const raw = event.target.value;
                    if (!/^\d*$/.test(raw)) return;
                    setLeverageDraft(raw);
                    if (raw === "" || Number(raw) <= MAX_LEVERAGE) update("leverage", raw === "" ? "" : String(Math.max(1, Number(raw))));
                  }}
                  onBlur={() => {
                    if (leverageDraft !== null) {
                      update("leverage", normalizeLeverageInput(leverageDraft) ?? "");
                      setLeverageDraft(null);
                    }
                  }}
                />
                ×
              </span>
              <button type="button" className="t-btn" aria-label="Increase leverage" onClick={() => setLeverage(leverageNumber + 1)} disabled={leverageNumber >= MAX_LEVERAGE}>
                +
              </button>
            </span>
          </div>
          <Opts label="Quick leverage" className="t-chips-end" value={leverageNumber} onChange={setLeverage} options={QUICK_LEVERAGE.map((level) => ({ value: level, label: `${level}×` }))} />
          {errors.leverage ? (
            <p className="t-note r">{errors.leverage}</p>
          ) : leverageDraft !== null && Number(leverageDraft) > MAX_LEVERAGE ? (
            <p className="t-note y" role="status">
              Leverage is capped at {MAX_LEVERAGE}× when you leave this field.
            </p>
          ) : (
            <p className="t-note">
              Margin is what you put in.{" "}
              <span className="w">
                {marginNumber > 0 && leverageNumber > 0
                  ? `${money(marginNumber)} at ${number(leverageNumber, 2)}× controls about ${money(marginNumber * leverageNumber, 0)} of position.`
                  : "Position size equals margin × leverage."}
              </span>
            </p>
          )}
          {shown && leverageNumber > 100 ? (
            <p className="t-note y">Above 100× is more than most venues offer, and liquidation sits {percent(shown.distancePercent)} from current.</p>
          ) : null}

          <div className="t-hr" />
          <div className="t-sect">Prices</div>
          {needsLivePrice ? (
            <>
              <div className="t-row">
                <label className="d" htmlFor="price-source">
                  Source
                </label>
                <select
                  id="price-source"
                  className="t-sel"
                  aria-label="Live market source"
                  value={inputs.priceSource}
                  onChange={(event) => update("priceSource", event.target.value)}
                >
                  {Object.entries(PRICE_SOURCES).map(([value, item]) => (
                    <option key={value} value={value}>
                      {item.name} · {item.quote}
                    </option>
                  ))}
                </select>
              </div>
              <div className="t-row t-live">
                <span className={`t-live-price num ${livePrice.price ? "" : "is-waiting"}`}>
                  {livePrice.price ? plainPrice(livePrice.price) : "Waiting for quote…"}
                </span>
                <span>
                  <span className={feedTone}>● {feedLabel}</span>{" "}
                  {livePrice.receivedAt ? <span className="d num">{new Date(livePrice.receivedAt).toTimeString().slice(0, 8)}</span> : null}
                </span>
              </div>
              <p className="t-note t-note-tight">{livePrice.error || "Spot last trade, not a perp mark price."}</p>
            </>
          ) : null}

          <div className="t-row t-row-gap">
            <span className="d">Entry</span>
            <Opts
              label="Entry price mode"
              value={inputs.entryMode === "live" ? "live" : "manual"}
              onChange={setEntryMode}
              options={[
                { value: "manual", label: "Manual" },
                { value: "live", label: "Live" },
              ]}
            />
          </div>
          {inputs.entryMode === "manual" ? (
            <Fld name="entry" value={inputs.entry} onChange={update} unit="your fill price" error={errors.entry} min="0" aria-label="Your entry" />
          ) : (
            <Fld
              name="entry"
              value={entryShown}
              placeholder="waiting for quote"
              readOnly
              unit={lockedEntry ? "locked at first quote" : "live entry"}
              aria-label="Live entry reference"
            />
          )}
          {inputs.entryMode === "live" ? (
            <p className="t-note">
              {lockedEntry ? "Entry is locked so your plan holds still." : "Entry follows every live tick."}{" "}
              <button type="button" className="t-link" onClick={lockedEntry ? () => setFollowEntry(true) : lockNow}>
                {lockedEntry ? "follow live" : "lock at current"}
              </button>
            </p>
          ) : (
            <p className="t-note">For an open position, use your actual fill price.</p>
          )}

          <div className="t-row t-row-gap">
            <span className="d">Current price</span>
            <Opts
              label="Closing price mode"
              value={inputs.priceMode === "live" ? "live" : "manual"}
              onChange={setClosingMode}
              options={[
                { value: "manual", label: "Manual" },
                { value: "live", label: "Live" },
              ]}
            />
          </div>
          {inputs.priceMode === "manual" ? (
            <Fld name="mark" value={inputs.mark} onChange={(_, value) => setClosingPrice(value)} unit="USDC" error={errors.mark} min="0" aria-label="Closing price" />
          ) : (
            <Fld
              name="mark"
              value={livePrice.price ? editablePrice(livePrice.price) : ""}
              placeholder="waiting for quote"
              readOnly
              unit="USDC"
              aria-label="Live current reference"
            />
          )}

          <div className="t-hr" />
          <p className="t-note">Take profit, stop loss, fees, funding and slippage are not modelled yet.</p>
        </Panel>

        <Panel
          id="panel-2"
          className="result-panel"
          title={
            <h2 id="result-title">
              <b className="k">[2]</b> Result
            </h2>
          }
          infoLabel="Result"
          info={
            <>
              Shows what the trade in <b className="k">[1]</b> would do: profit or loss at your scenario price, the estimated liquidation price, and the
              margin and position size behind them. The price map puts entry, the current price, your scenario and liquidation on one scale. Use the arrow
              keys to move the scenario. Liquidation is an estimate that assumes isolated margin and 0.5% maintenance margin; exchange rules can differ.
            </>
          }
          aside={stale ? <span className="y" role="status">last valid result</span> : undefined}
          right={
            <span>
              {inputs.symbol || "ASSET"}-{pairQuote} · {inputs.side} {leverageLabel}
            </span>
          }
          aria-labelledby="result-title"
        >
          {!shown ? (
            <div className="t-empty" role="status">
              <div className="w">{waitingForQuote ? "Waiting for a market quote" : "Fix the setup to see the result"}</div>
              <p className="d">
                {waitingForQuote
                  ? livePrice.error || "The planner will update when a price arrives. You can also switch both price fields to manual."
                  : `Fix ${fixFields} in the trade setup. Margin, leverage, entry and current price are all needed.`}
              </p>
              {waitingForQuote ? (
                <button type="button" className="t-btn" onClick={() => setInputs((previous) => ({ ...previous, entryMode: "manual", priceMode: "manual" }))}>
                  use manual prices
                </button>
              ) : null}
            </div>
          ) : (
            <div className={stale ? "t-stale" : undefined}>
              <div className="t-row t-hero">
                <div>
                  <div className="d">
                    P&amp;L at <span className="w num">{plainPrice(scenarioValue)}</span>
                  </div>
                  {scenarioResult ? (
                    <div className={`t-big num ${scenarioIsLiquidated ? "r" : tone(scenarioResult.gross)}`}>
                      {scenarioIsLiquidated ? (
                        "Liquidated"
                      ) : (
                        <>
                          {signed(scenarioResult.gross)}
                          <span className="t-big-unit"> USDC</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="t-mid d">enter a scenario price</div>
                  )}
                  <div className="d">
                    {scenarioIsLiquidated ? (
                      "the position is liquidated before this price"
                    ) : scenarioResult ? (
                      <>
                        <span className={tone(scenarioResult.roe)}>{signedPercent(scenarioResult.roe)}</span> return on margin, before trading costs
                      </>
                    ) : (
                      "type a price above zero"
                    )}
                  </div>
                </div>
                <div className="t-hero-r">
                  <div className="d">Est. liquidation</div>
                  <div className="t-liq num r">{price(shown.liquidation)}</div>
                  <div className="d">{shown.thresholdReached ? "current price is past this level" : `${fixed(shown.distancePercent)}% from current price`}</div>
                </div>
              </div>

              <div className="t-hr" />
              <div className="t-row">
                <label className="d" htmlFor="field-scenario">
                  Scenario price
                </label>
                <span className="d num">
                  {scenarioMove === null ? "—" : `${signedPercent(scenarioMove)} vs entry · ${signedPercent(scenarioVsCurrent)} vs current`}
                </span>
              </div>
              <Fld
                name="scenario"
                value={scenarioText === null ? editablePrice(shown.mark) : scenarioText}
                onChange={(_, value) => setClosingPrice(value)}
                unit="USDC"
                min="0"
                error={scenarioText !== null && !scenarioResult ? "Enter a price above zero" : undefined}
              />
              <input
                type="range"
                className={`t-range ${scenarioResult ? "" : "t-idle"}`}
                aria-label="Scenario price slider"
                min={sliderMin}
                max={sliderMax}
                step={(sliderMax - sliderMin) / 1000 || 0.0001}
                value={sliderValue}
                style={{ ["--range-fill" as string]: sliderFill }}
                onChange={(event) => setClosingPrice(editablePrice(Number(event.target.value)))}
              />
              <div className="t-row t-row-flush d num">
                <span>{plainPrice(sliderMin)}</span>
                <span>{plainPrice(sliderMax)}</span>
              </div>
              <Opts
                label="Scenario move from entry"
                className="t-chips-pct"
                value={scenarioMove === null ? null : SCENARIO_MOVES.find((move) => Math.abs(move - scenarioMove) < 0.01)}
                onChange={(move) => setClosingPrice(editablePrice(shown.entry * (1 + move / 100)))}
                options={SCENARIO_MOVES.map((move) => ({
                  value: move,
                  label: `${move > 0 ? "+" : move < 0 ? "−" : ""}${Math.abs(move)}%`,
                  className: "num",
                }))}
              />
              {seeding ? <p className="t-note">Starting scenario: 5% against your {inputs.side}. Press 0 to follow the current price.</p> : null}

              <div className="t-stats t-cols-3">
                <div className="t-stat">
                  <div className="t">Margin</div>
                  <div className="v num">{money(shown.margin)}</div>
                  <div className="s">
                    at {leverageLabel} · {inputs.side}
                  </div>
                </div>
                <div className="t-stat">
                  <div className="t">Position size</div>
                  <div className="v num">{money(shown.notional, 0)}</div>
                  <div className="s num">
                    {number(shown.quantity, 5)} {inputs.symbol || "units"}
                  </div>
                </div>
                <div className="t-stat">
                  <div className="t">P&amp;L at current price</div>
                  <div className={`v num ${shown.thresholdReached ? "r" : tone(shown.current.gross)}`}>
                    {shown.thresholdReached ? "Liquidated" : signedMoney(shown.current.gross)}
                  </div>
                  <div className="s">{shown.thresholdReached ? "current price is past liquidation" : `${signedPercent(shown.current.roe)} on margin`}</div>
                </div>
              </div>
              {(() => {
                const left = scenarioIsLiquidated ? 0 : Math.max(0, shown.margin + (scenarioResult?.gross ?? 0));
                const share = Math.min(1, left / (shown.margin || 1));
                return (
                  <div className="o-mbar">
                    <span>Margin left</span>
                    <span className="o-mbar-track">
                      <i className={(scenarioResult?.gross ?? 0) < 0 || scenarioIsLiquidated ? "is-loss" : ""} style={{ width: `${share * 100}%` }} />
                    </span>
                    <b>{money(left)}</b>
                  </div>
                );
              })()}

              <div className="t-row t-row-map">
                <span className="t-sect">Price map</span>
                <span className="d">{shown.thresholdReached ? "current price is past liquidation" : `liquidation is ${fixed(shown.distancePercent)}% away`}</span>
              </div>
              <PriceMap trade={shown} scenarioPrice={scenarioResult?.price} liquidated={scenarioIsLiquidated} />
              {warnings.length > 0 ? (
                <div role="status">
                  {warnings.map((warning) => (
                    <p key={String(warning)} className="t-note">
                      <span className="y">!</span> {warning}
                    </p>
                  ))}
                </div>
              ) : null}
              <div className="t-row t-row-end">
                {planDead ? (
                  <span className="t-note r">This plan is liquidated at the scenario price. Lower the leverage before you practise it.</span>
                ) : (
                  <span className="t-note">
                    {needsLivePrice ? "Spot last trade is a reference; check the perp mark on your exchange." : "Liquidation is an estimate; check your exchange."}
                  </span>
                )}
                <span className="t-actions">
                  {planDead ? (
                    <button type="button" className="t-btn" disabled>
                      Practise in Arena
                    </button>
                  ) : (
                    <Link className="t-btn" id="to-paper" href={paperHref}>
                      Practise in Arena
                    </Link>
                  )}
                  <button type="button" className="t-btn" id="copy-link" onClick={share}>
                    {copied ? "Link copied" : "Copy trade link"}
                  </button>
                </span>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {trade ? (
        <Panel
          id="panel-3"
          infoLabel="Leverage comparison"
          info="Repeats the same trade at other leverage levels, with each one’s liquidation price and result at your scenario. Select a row to use that leverage."
          title={
            <h2>
              <b className="k">[3]</b> Leverage comparison
            </h2>
          }
        >
          <p className="d t-lead">The same margin and scenario price at other leverage levels. Select a row to use it.</p>
          <div className="t-scroll">
            <table className="t-table num" id="levtable">
              <thead>
                <tr>
                  <th className="l t-cur-col" aria-hidden="true" />
                  <th className="l">Leverage</th>
                  <th>Position</th>
                  <th>Liquidation</th>
                  <th>Distance to liq.</th>
                  <th>P&amp;L at scenario</th>
                  <th>Return on margin</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((row) => {
                  const outcome = scenarioValue !== undefined ? row.atPrice(scenarioValue) : null;
                  const liquidated =
                    row.thresholdReached || (!!outcome && scenarioValue !== undefined && (row.direction === 1 ? scenarioValue <= row.liquidation : scenarioValue >= row.liquidation));
                  const isCurrent = row.level === trade.leverage;
                  return (
                    <tr key={row.level} className={isCurrent ? "sel" : undefined} onClick={() => setLeverage(row.level)}>
                      <td className="t-cur">{isCurrent ? "›" : ""}</td>
                      <td className="l">
                        <button
                          type="button"
                          className="t-link num"
                          aria-pressed={isCurrent}
                          aria-label={`Use ${number(row.level, 2)}× leverage`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setLeverage(row.level);
                          }}
                        >
                          {number(row.level, 2)}×
                        </button>
                      </td>
                      <td>{fixed(row.notional, 0)}</td>
                      <td className="r">{plainPrice(row.liquidation)}</td>
                      <td>{row.thresholdReached ? <span className="r">reached</span> : percent(row.distancePercent)}</td>
                      <td className={liquidated ? "r" : tone(outcome?.gross)}>{liquidated ? "liquidated" : signed(outcome?.gross)}</td>
                      <td className={liquidated ? "r" : tone(outcome?.roe)}>{liquidated ? "—" : signedPercent(outcome?.roe)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      <details className="t-details t-market" open={marketOpen} onToggle={(event) => setMarketOpen(event.currentTarget.open)}>
        <summary>
          Market context <span className="d">· chart, news, funding</span>
        </summary>
        <CandleChart asset={inputs.symbol} source={inputs.priceSource} onSourceChange={(value) => update("priceSource", value)} liquidation={shown?.liquidation} />
        <MoveNote key={`move-${inputs.symbol}`} asset={inputs.symbol} />
        <PerpMarkets key={`perps-${inputs.symbol}`} asset={inputs.symbol} side={inputs.side === "long" ? "long" : "short"} />
      </details>

      <div className="t-grid t-g2">
        <Panel
          id="panel-7"
          title={
            <h2>
              <b className="k">[7]</b> Target a liquidation price
            </h2>
          }
          infoLabel="Target a liquidation price"
          info="Work backwards: enter a price and estimate the leverage that would put liquidation near it. Exchange rules and fees can move the real level."
        >
          <p className="d t-lead">Find the leverage that puts the estimated liquidation at your chosen price.</p>
          <div className="t-grid t-pair">
            <Fld label="Desired liquidation" name="desiredLiquidation" value={inputs.desiredLiquidation} onChange={update} unit="USDC" error={errors.desiredLiquidation} min="0" />
            <div>
              <div className="d">Leverage needed</div>
              <div className={`t-mid num ${trade?.requiredLeverage ? "w" : "d"}`}>{trade?.requiredLeverage ? `${number(trade.requiredLeverage, 1)}×` : "—"}</div>
              <p className="t-note">
                {!trade ? (
                  "Complete the trade setup to see the leverage needed."
                ) : trade.requiredLeverage ? (
                  `Use ${Math.floor(trade.requiredLeverage)}× or less to keep liquidation at or beyond ${plainPrice(trade.desired)}.`
                ) : (
                  <span className="y">
                    Pick a price {trade.direction === 1 ? "below" : "above"} entry ({plainPrice(trade.entry)}) that 1–{MAX_LEVERAGE}× can reach.
                  </span>
                )}
              </p>
            </div>
          </div>
        </Panel>
        <Panel
          id="panel-8"
          title={
            <h2>
              <b className="k">[8]</b> How it works
            </h2>
          }
          infoLabel="How it works"
          info="The formulas behind every number on this page, with links to exchange references. Trading fees and funding are left out of P&L."
        >
          <div className="t-formulas">
            <div>
              <span className="w">position</span> = margin × leverage · <span className="w">qty</span> = position ÷ entry
            </div>
            <div>
              <span className="w">p&amp;l</span> = direction × (scenario − entry) × qty <span className="d">· costs excluded</span>
            </div>
            <div>
              <span className="w">liquidation</span> assumes isolated margin, 0.5% maintenance <span className="d">· exchange rules can differ</span>
            </div>
            <div className="t-go">
              <a href="https://www.binance.com/en/support/faq/detail/3a55a23768cb416fb404f06ffedde4b2" target="_blank" rel="noreferrer">
                p&amp;l reference ↗
              </a>
              <a href="https://www.bybit.com/en/help-center/article/UTA-Trading-Rules-Liquidation-Process" target="_blank" rel="noreferrer">
                liquidation reference ↗
              </a>
            </div>
          </div>
        </Panel>
      </div>

      {shown && !resultVisible ? (
        <button type="button" className="t-mobile-bar" onClick={() => document.getElementById("panel-2")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <span>
            <span className="d">P&amp;L</span>{" "}
            <span className={scenarioIsLiquidated ? "r" : tone(scenarioResult?.gross)}>
              {scenarioIsLiquidated ? "liquidated" : signedMoney(scenarioResult?.gross)}
            </span>
          </span>
          <span>
            <span className="d">liq</span> <span className="r">{price(shown.liquidation)}</span>
          </span>
        </button>
      ) : null}
    </section>
  );
}
