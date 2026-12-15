# RangeLab | LP earnings simulator

**If I had put $10,000 into SOL/USDC 30 days ago, how much would I have earned on Orca versus Raydium? Would holding the tokens have paid more?**

Let someone enter an amount, choose a token pair and drag a price range over a historical chart. Replay the same deposit independently in each pool. Show fees earned, the value of the tokens left in the position and the difference versus holding. No wallet connection or transaction is needed.

This develops the RangeLab idea in [Idea Sketch 2](./Idea_Sketch2.md) for the [CoinGecko hackathon](./Hackathon.md).

## 1. What the user sees

Start with **$10,000**, **SOL/USDC**, **30 days** and a **±10%** range around the opening price. Allow custom dates, an amount in the selected primary asset, a ±X% range, a rebalance on/off switch and editable entry and exit costs. Show dates in UTC. Offer 24 hours, 7 days and 30 days only where history supports them.

Lead with a sentence that distinguishes fee income from profit.

> Your $10,000 would have ended at $9,920. You earned $120 in fees and lost $80 overall. You finished $30 ahead of holding.

Illustrative comparison with the same starting tokens and range in both pools. These numbers serve as a test case.

| Result | Pool A | Pool B |
|---|---:|---:|
| Starting capital | $10,000 | $10,000 |
| Ending token value before fees | $9,810 | $9,810 |
| Your estimated fees | $120 | $70 |
| Entry and exit costs | $10 | $10 |
| **Ending value** | **$9,920** | **$9,870** |
| **Profit or loss** | **−$80 (−0.8%)** | **−$130 (−1.3%)** |
| Holding the original tokens | $9,890 | $9,890 |
| **Difference vs holding** | **+$30** | **−$20** |

Below the comparison, show the price chart with out-of-range periods shaded and a cumulative fee curve for each pool. Hovering over an interval reveals pool fees, the position's assumed share and its earnings. Let the user change the deposit or drag either boundary without refetching the price history.

## 2. Two ways to answer the question

| Mode | Required data | Output |
|---|---|---|
| Quick estimate | Pool fees, current liquidity, fee allocation and deposit | A scenario using today's liquidity. Show the assumptions beside the amount. |
| Historical replay | Prices, historical fee allocation and liquidity share, or valid fee-growth records | Earnings over the selected dates, portfolio value and performance versus holding. |

If only pool totals are available, show them and let the user set a hypothetical liquidity share. Leave personal earnings unavailable until a share is supplied or calculated. Never rank a quick estimate against a historical replay.

## 3. Supported protocols and data sources

Limit pool discovery, selection and simulation to the eight protocol and network combinations in [Protocol Details](./Protocol_Details.md). The table lists pool data verified on 15 December 2026. A 24-hour fee total alone cannot establish a position’s historical earnings.

| Protocol | Public API | Pool TVL | Trading fee rate | Reported pool fees (24h) |
|---|---|---|---|---|
| Uniswap V3 · Ethereum | [Public POST · GetPool](https://liquidity.backend-prod.api.uniswap.org/uniswap.liquidity.v2.LiquidityService/GetPool) | ✅ `tvlUsd` | ✅ `feeTier` (pips) | ✅ `feesUsd1d` |
| Orca Whirlpools · Solana | [✅ Pool](https://api.orca.so/v2/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE) | ✅ `tvlUsdc` | ✅ `feeRate` | ✅ `stats["24h"].fees` |
| Raydium CLMM · Solana | [✅ Pool](https://api-v3.raydium.io/pools/info/ids?ids=3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv) | ✅ `tvl` | ✅ `feeRate` | ✅ `day.volumeFee` |
| Meteora DLMM · Solana | [✅ Pool](https://dlmm.datapi.meteora.ag/pools/EWhJZaM3t89x8d8wUJ5WrP1TMW8CBFJuySF837EBD5Wo) | ✅ `tvl` | ✅ `pool_config.base_fee_pct` + `dynamic_fee_pct` | ✅ `fees["24h"]` |
| Meteora DAMM v2 · Solana | [✅ Pools](https://damm-v2.datapi.meteora.ag/pools?limit=1) | ✅ `tvl` | ✅ `pool_config.base_fee_pct` (base only) | ✅ `fees["24h"]` |
| Bluefin · Sui | [✅ Pools](https://swap.api.sui-prod.bluefin.io/api/v1/pools/info) | ✅ `tvl` | ✅ `feeRate` | ✅ `day.fee` |
| Cetus · Sui | [✅ Pools](https://api-sui.cetus.zone/v2/sui/stats_pools?limit=1) | ✅ `pure_tvl_in_usd` | ✅ `fee` | ✅ `fee_24_h` |
| Turbos · Sui | [✅ Pools](https://api.turbos.finance/pools?limit=1) | ✅ `liquidity_usd` | ✅ `fee` | ✅ `fee_24h_usd` |

Use CoinGecko for discovery and historical prices. Filter discovered pools by network and protocol version before matching tokens. For each pool, retain chain, pool address, both token addresses, pool type, timestamp, period, source link and units. Record whether the reported fee amount is gross, LP-only or unknown.

| Source | Role |
|---|---|
| [CoinGecko token pools](https://docs.coingecko.com/reference/top-pools-contract-address) | Discover candidate pools. Match both token addresses on the same chain and normalize reversed pairs. |
| [CoinGecko pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) | Fetch each pool's price and volume history. Use the same USD marks at entry and exit across pools. |
| [Orca SOL/USDC](https://api.orca.so/v2/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE) and [Raydium SOL/USDC](https://api-v3.raydium.io/pools/info/ids?ids=3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv) | First paired demo. Verify fee units, protocol deductions and active liquidity separately. A rolling daily total supports a daily scenario only. |
| [Meteora DLMM history](https://docs.meteora.ag/api-reference/dlmm/pools/historical-volume) | Match five-minute fee buckets to price candles. Historical bin shares are needed for position earnings. |

Use the listed pool APIs for the initial comparison. If accounting records are missing, limit the result to the supported estimate. Cache completed intervals by pool and UTC timestamp. Keep rolling totals separate so overlapping 24-hour windows are never added together. Show gaps and shorten the comparison to common coverage with the user's consent.

## 4. Calculate earnings from the deposit

### Tick-based concentrated liquidity

Apply the following steps to Uniswap V3, Orca Whirlpools, Raydium CLMM, Bluefin, Cetus and Turbos. Validate each protocol’s tick rules, fee units and liquidity calculations independently.

1. Round the requested bounds to each pool's valid ticks. Display the effective bounds. Convert token prices and decimals to the protocol's ordering.
2. Use the protocol's position math to quote token amounts for one unit of liquidity at entry. Divide the deposit by their combined USD value to get position liquidity. Retain any unused balance as cash. Save the original token quantities for the holding benchmark.
3. Prefer fee growth inside the position's bounds. For each token, multiply the change in fee growth per unit by position liquidity using protocol-specific scaling and rounding. Require valid boundary history and assume a small position that leaves historical prices unchanged.
4. Where only interval data exists, estimate each active interval using the formula below. If competing liquidity is unknown, show explicit share scenarios. Total pool TVL cannot substitute for active liquidity.
5. Recompute the token inventory at exit using the same liquidity and bounds. A position outside its range becomes one-sided and stops earning until price returns.

```text
position share = position liquidity / (existing active liquidity + position liquidity)
estimated interval fees = eligible LP fees × position share
```

Use reported LP fees directly. Deduct protocol fees once if the source reports gross fees. If only fixed-rate volume exists, label volume × fee rate as an estimate. Avoid applying today's dynamic rate to older trades.

For candles crossing a boundary, show two scenarios that exclude or include that candle's fees. These show uncertainty in the price path. With swap-level data, allocate only the portion executed inside the range. See the [concentrated liquidity model](https://uniswap.org/whitepaper-v3.pdf).

### Meteora DLMM

Let the user choose a distribution across bins. Apply each bin's share to fees earned in that bin, then sum. If only pool-level history exists, show fees observed during in-range intervals and withhold a personal replay until historical bin data is available.

### Meteora DAMM v2

Read the pool configuration before offering a range. For a full-range pool with proportional fee sharing, estimate the deposit’s share as `deposit / (existing TVL + deposit)`. For example, a $10,000 deposit into a hypothetical $990,000 pool represents 1%. If LPs earn $2,000 over a day and the share stays constant, the position earns $20 before costs. For other configurations, show pool totals until the applicable position math is verified.

## 5. Store 30 days of history

Keep one `history` array per pool, ordered from oldest to newest. Load the last 30 complete UTC days or a selected 30-day window. Use the same start and end for every pool. Fetch paginated data, remove duplicate timestamps and flag missing intervals. Keep the raw observations unchanged so both strategies replay the same market.

Use five-minute observations where available. A complete window has 8,640 five-minute intervals. Group them into a separate `dailyResults` array with 30 entries per pool and strategy for the chart. Daily closes alone miss intraday range exits.

```js
// Proposed data shape. Each source interval covers [start, end).
const history = [];
const dailyResults = [];
const rebalanceEvents = [];

history.push({
  start, end, open, high, low, close, // token B per token A
  volumeUsd, poolFeesUsd, lpFeesUsd, activeLiquidity,
  tokenAUsd, tokenBUsd, nativeUsd, usdcUsd, // marks at close
  source, coverage
});

dailyResults.push({
  date, mode, lower, upper, tokenAAmount, tokenBAmount,
  inRangeMinutes, feesToday, feesToDate, rebalancesToday,
  rebalanceCount, penaltyToday, lpValue, netValue, pnl, pnlPct
});

rebalanceEvents.push({
  timestamp, price, oldLower, oldUpper, newLower, newUpper,
  valueBefore, penalty, valueAfter, rebalanceCount
});
```

Store the opening conversion prices separately. Preserve fee token quantities where available. Missing fees or prices remain unknown. Never fill a month with today's rolling fees or silently treat missing observations as zero. If only prices are available, display the simulated exits and mark fee P&L unavailable.

## 6. Replay the range with rebalance on or off

The user sets a width `X` between 0 and 100, exclusive. At the opening price `P`, set the range to `[P × (1 − X/100), P × (1 + X/100)]`. Snap the bounds to valid ticks or bins. Start each simulation with zero rebalances. Opening the position is free of rebalance penalties.

| Mode | What happens when the price leaves the range? |
|---|---|
| **Rebalance off** | Keep the original range. Continue marking the inventory to market. Earn zero fees outside and resume earning on re-entry. The counter stays at zero. |
| **Rebalance on** | At each observed exit, close the position, charge 1% of its current value, increment the counter once and reopen with the remaining 99% around the exit price using the same ±X%. |

Apply these rules only to pools that support the selected range. Show full-range pools separately with rebalancing disabled.

1. Process observations in time order. Accrue fees for the portion of the interval active under the existing bounds. Keep earned fees separate from the deployed balance.
2. Use ordered swap prices when available. For candle data, trigger at the first close outside the effective range. Mark this as a close-based simulation because it misses exits followed by re-entry within a candle. Use the protocol's boundary convention. Never apply new bounds retroactively.
3. With rebalancing on, value the withdrawn token quantities at the trigger price. Charge `penalty = 0.01 × valueBefore`. Deduct it immediately, log the event and convert the remaining value into the new range's required token mix. Recompute liquidity and fee share. The penalty is the entire modeled cost of that rebalance.
4. Test the next price against the new bounds. A gap across several old range widths counts as one observed exit. A later exit in either direction counts again. At the end of the window, value the position without reopening it.

**Example with X = 10%.** Start at 100 with bounds 90–110. At 112, the first rebalance resets the bounds to 100.8–123.2. At 115 there is no action. At 99, the second rebalance resets them to 89.1–108.9, before tick rounding. With rebalancing off, 112 and 115 are outside and 99 is back inside the original range.

Show each rebalance on the chart. Compare both modes side by side with time in range, fee income, rebalance count, cumulative penalties, ending value and P&L. Highlight whether extra fees covered the penalties and show the difference in final net value, which also includes changes in token exposure.

## 7. Calculate P&L in the user's primary asset

Accept an amount and one primary asset from **chain native asset, USDC, token A or token B**. Remove duplicate choices. For a WETH/SOL pool, a user can start with 100 USDC even though the pool contains no USDC. Identify tokens by chain and address.

Convert the starting amount into the required pool mix using opening prices. At each observation, value each token in the primary asset using synchronized prices. A token's price in itself is always one. For example, when SOL is the primary asset, divide the portfolio's USD value by the SOL/USD price at that time. Use the USDC market price when USDC is selected.

```text
value in primary units = sum(token quantity × token USD price) / primary asset USD price
LP value = current inventory after all earlier rebalance deductions
net value = LP value + idle cash + separately held fees − unpaid entry and exit costs
P&L = net value − starting primary amount
P&L % = 100 × P&L / starting primary amount
difference vs holding = net value − current value of the original token mix
```

Keep fees in their earned tokens until valuation. Include each fee once, including any fees already embedded in inventory. Report the 1% deductions in primary units at their event times. They have already reduced the deployed balance, so subtracting them again would double-count costs. Exclude incentive rewards and fee reinvestment.

### Worked 30-day example with 100 USDC

Suppose the WETH/SOL position would finish at 85 USDC before rebalance penalties under the same trades, with 1 USDC of separate fees. For this simplified example, assume holdings scale proportionally after each deduction and ignore rounding.

| Item | Value |
|---|---:|
| Starting amount | 100 USDC |
| Rebalances | 2 |
| LP value after both deductions | 85 × 0.99² = 83.3085 USDC |
| Fees earned | +1 USDC |
| **Ending value** | **84.3085 USDC** |
| **P&L** | **−15.6915 USDC (−15.6915%)** |

If 85 USDC is already the LP value **after** both penalties, the final value is 86 USDC including fees. A final value of 80 USDC means a loss of 20 USDC (20%). With 1 USDC in fees and no other balances or costs, that requires a post-penalty LP value of 79 USDC. The simulator uses the event ledger to calculate the actual result.

## 8. Build sequence and acceptance checks

1. **Amount calculator.** Build the input form and comparison table using the example above. Verify that Pool A loses $80 while beating holding by $30. Reject zero or negative deposits and reversed ranges.
2. **Live pool comparison.** Connect Orca Whirlpools and Raydium CLMM first, then add the other six entries. Test that CoinGecko results outside the table never appear in the selector. Show the source, observation time and fee period per row. Verify both token mints and compare only matching windows.
3. **Range simulation.** Add the chart, position quotes and fee scenarios. Test fully inside, fully outside and crossing candles. A position outside for the entire replay must earn zero swap fees.
4. **Historical validation.** Reproduce a known position with unchanged liquidity and known fee collections. Compare fees in each token before USD conversion. Explain differences from rounding, missing records and payout rules before enabling historical ranking.
5. **Rebalance tests.** Replay 100 → 112 → 115 → 99 → 100 with a ±10% range. Expect two resets when on and none when off. With no market change between deductions in a cost-only test, 100 becomes 98.01. Confirm the 30 daily summaries reconcile with the event ledger.
6. **Primary asset tests.** Verify the WETH/SOL example in USDC. Repeat with the native asset, token A and token B. Check that holding 1 unit of the primary asset always returns 1 unit before costs.
7. **Hackathon demo.** Run $10,000 across the two SOL/USDC pools, narrow the range, then change the deposit to $1,000. Explain how the liquidity share changes. Finish with the holding comparison and a visible data-quality label for each result.

The **first milestone** is a working amount-based comparison that can show an honest estimate even when historical liquidity is missing. Enable historical earnings for each pool only when its accounting is verified.
