# I would build an LP decision engine.

Since you already provide liquidity yourself, you have an advantage here. You understand the decisions an LP makes after depositing capital, which is where I think the most interesting product opportunity lies.

I went through [Hackathon.md](./Hackathon.md), both project descriptions in `Docs`, and the backtesting implementations inside `deps/insurable` and `deps/trenches.sh`.

The strongest opportunity is to combine three of CoinGecko's suggested ideas.

- LP position planning
- Historical strategy backtesting
- Execution-quality analysis

Build something that answers a question you personally encounter as an LP.

**Am I actually making money providing liquidity, and what should I do with my position next?**

---

# My top 5 hackathon ideas

| Rank | Idea | Core proposition | Originality | Feasibility |
|---|---|---|---|---|
| 1 | **ReRange** | Should I rebalance my LP position or wait? | 9.5/10 | 9/10 |
| 2 | **LP Autopsy** | Where did my LP profits actually disappear? | 9/10 | 8.5/10 |
| 3 | **Underwrite** | What minimum fee income makes this LP worth taking? | 9.5/10 | 8/10 |
| 4 | **FlowLens** | Is this pool's trading volume profitable for LPs? | 9.5/10 | 7/10 |
| 5 | **RangeLab** | Backtest concentrated liquidity strategies across pools | 8.5/10 | 9/10 |
These are my subjective hackathon scores, based on differentiation, implementation difficulty, demo potential and CoinGecko integration.

---

# 1. ReRange — Should I rebalance?

**My strongest recommendation.**

> ReRange helps liquidity providers decide whether to hold, rebalance, widen their range or withdraw by replaying those decisions against historical market data.

### The problem

Imagine you're providing concentrated liquidity on Orca SOL/USDC.

Your position goes out of range.

You now have several options.

- Wait for the price to return.
- Rebalance immediately.
- Open a wider range.
- Move into another pool.
- Withdraw and hold the underlying assets.

Rebalancing can realize losses, introduce swap costs and expose you to another price movement. Waiting means potentially missing fees.

How do you decide?

### The product

Connect a wallet or manually enter an LP position.

ReRange runs historical simulations of different decisions under similar market conditions.

**Illustrative interface using fictional numbers**

```text
SOL / USDC                         ORCA WHIRLPOOLS
──────────────────────────────────────────────────

Position value                         $10,000
Current range                         $135–155
Current price                             $129
Status                            OUT OF RANGE
Time outside range                     14 hours

WHAT IF YOU...

Strategy              7D median PnL    Worst 10%
──────────────────────────────────────────────────
Wait                      +$124          -$380
Rebalance now              +$82          -$610
Widen range               +$156          -$290
Withdraw                    $0              $0

Historical sample                  184 windows

RECOMMENDATION
Widen range

Immediate rebalancing underperformed waiting
in 63% of comparable historical windows.

Estimated rebalance cost               $18.40
Estimated fee recovery time             31 hrs
```

The comparison would use a consistent benchmark, with withdrawal into cash as the baseline in this example.

### The killer feature — Rebalance regret

Take every historical rebalance the user performed and calculate what would have happened had they made another decision.

```text
YOUR LAST 30 DAYS

Rebalances performed                       12
Rebalances that improved returns            5
Rebalances that reduced returns             7

Estimated cost of unnecessary rebalances
                                      $342.80
```

This is something I would personally want to see as an LP.

### CoinGecko integration

- Pool OHLCV for historical price paths.
- Pool volume for fee estimation.
- Top pools for alternative venues.
- Recent trades for market activity.
- Token prices for portfolio valuation.

### Why I like it

It gives the user a concrete decision, has an excellent interactive demo, and directly extends CoinGecko's LP planner example.

It also gives you a reason to open the application every day.

---

# 2. LP Autopsy — Where did my yield go?

> A forensic performance report for every liquidity position you have ever opened.

### The problem

An LP dashboard might show that you earned $500 in fees.

But what happened to your underlying capital? Would holding the tokens have performed better? How much did you spend rebalancing?

### The product

Paste your wallet address and reconstruct the economic performance of each LP position.

```text
SOL / USDC                         CLOSED POSITION
──────────────────────────────────────────────────

Initial capital                        $10,000
Final position value                   $10,420

Trading fees                             +$780
Liquidity incentives                     +$120
Inventory price movement                 +$310
Divergence loss                          -$650
Rebalancing and execution costs          -$140
──────────────────────────────────────────────────
Net profit                               +$420

PASSIVE HOLDING COMPARISON

LP return                                +4.2%
HODL return                              +3.1%
LP advantage                             +1.1%
```

*Illustrative figures.*

### Killer features

- LP versus HODL comparison.
- Realized and unrealized results.
- Fee income versus impermanent loss.
- Rebalancing cost attribution.
- Performance by protocol and pair.
- Best and worst historical decisions.
- An interactive timeline showing when returns deteriorated.

### The interesting extension

Generate a **personal LP performance profile**.

For example, identify whether the user tends to rebalance too frequently, consistently chooses narrow ranges or earns most of their returns through incentives.

### Why this could win

You could demo it using your own wallet and actual LP history.

That creates a much stronger story than demonstrating a hypothetical pool calculator.

**Technical consideration:** Accurate position accounting requires protocol-specific position data and transaction history alongside CoinGecko market data.

---

# 3. Underwrite — An LP risk underwriter

**This is the idea most inspired by Insurable.**

> Tell Underwrite how much capital you want to deploy, which assets you want to LP and how much risk you can tolerate. It calculates the minimum fee income required to justify the position, or explains why it cannot recommend one.

### The problem

Most LP discovery experiences start with advertised APR.

I would reverse the question.

**How much should I demand in fees to accept this risk?**

### How it works

The user enters something like:

> I have $5,000 in SOL and USDC. I want to provide liquidity for 30 days, check my position once a week and limit my downside relative to holding to 5%.

The engine evaluates candidate positions.

```text
LP UNDERWRITING REPORT
──────────────────────────────────────────────────

Pair                              SOL / USDC
Duration                             30 days
Capital                               $5,000

Historical assessment

Median divergence loss                  2.8%
Estimated execution costs               0.4%
Selected risk buffer                    1.2%

Required 30-day fee return              4.4%
Estimated 30-day fee return             3.1%

DECISION                            REJECTED

The estimated fee income does not compensate
for the modeled inventory and execution risk.

COUNTEROFFER

Use a wider range and lower turnover.
```

*Illustrative figures.*

### Seven underwriting checks

Borrowing the decision structure from `deps/insurable`.

| Check | Question |
|---|---|
| Liquidity | Can the position be entered and exited efficiently? |
| History | Is there sufficient historical data? |
| Volatility | How frequently does the range break? |
| Fee coverage | Do modeled fees cover divergence loss? |
| Volume quality | Is trading activity consistent? |
| Token risk | Are there concerning security or concentration signals? |
| Stress test | Does the proposed position satisfy the user's loss tolerance? |

The engine can approve, reject or counteroffer.

### Why this is special

The **refusal** becomes a product feature.

You could demonstrate two attractive-looking pools, have the engine reject one, and replay the historical market conditions that explain its decision.

That is a compelling hackathon narrative.

---

# 4. FlowLens — Is this volume good for LPs?

**My favorite technically ambitious idea.**

> Analyze whether traders in a liquidity pool are generating sustainable fee income or consistently trading against LPs before adverse price movements.

### The problem

Two pools can have identical trading volume and fee tiers while producing very different outcomes for liquidity providers.

Consider two types of activity.

- Users swapping back and forth without significant subsequent price movement.
- Traders buying immediately before a price increase or selling immediately before a price decline.

The second can leave LPs holding a less valuable inventory relative to the market.

### The product

Analyze individual swaps and measure subsequent price movements using **trade markouts**.

For example, after somebody buys SOL from a pool, compare their execution price against an independent reference price after one minute, five minutes and one hour.

```text
POOL FLOW QUALITY

                         Pool A       Pool B
────────────────────────────────────────────
Advertised APR             82%          46%
5-minute markout          -18 bps       -2 bps
Fee tier                   30 bps       30 bps
Fee less markout           12 bps       28 bps
Flow quality               WEAK         GOOD
```

*Illustrative simplified calculation from the LP's perspective.*

### Features

- Adverse selection analysis.
- Buy and sell pressure.
- Trade-size distribution.
- Fee income versus adverse markouts.
- Cross-DEX price divergence.
- Pool quality leaderboard.
- Unusual trading activity alerts.

### Why it stands out

This takes CoinGecko's execution-quality example and looks at it from the **liquidity provider's side of the trade**.

It introduces a market microstructure angle that could differentiate the project technically.

The biggest challenge is getting sufficiently complete historical trade data and reliable independent reference prices for long-tail assets.

---

# 5. RangeLab — TradingView strategy tester for LPs

> Build, simulate and compare concentrated liquidity strategies without deploying capital.

Users select a pool and configure their strategy.

```text
POOL                         SOL / USDC

CAPITAL                         $10,000
BACKTEST                         90 days

RANGE WIDTH
[ ±2% ] [ ±5% ] [ ±10% ] [ ±20% ]

REBALANCE RULE
[ Immediately when out of range     ▾ ]

COMPOUND FEES
[ Every 24 hours                    ▾ ]

EXECUTION COST
[ 0.30%                             ]

              RUN BACKTEST
```

### Supported strategies

- Fixed range.
- Dynamic volatility-based range.
- Immediate rebalancing.
- Delayed rebalancing.
- Periodic rebalancing.
- Asymmetric ranges.
- Fee-triggered rebalancing.
- Passive holding benchmark.

### Results

An interactive chart showing:

- Historical token price.
- Changing liquidity ranges.
- Out-of-range periods.
- Rebalance events.
- Accumulated fees.
- Portfolio value against HODL.
- Maximum drawdown.

### Killer feature — Strategy tournaments

Run the same strategy across multiple pools, including inactive pools where historical data is available.

Discover which strategies survived different market environments.

This combines CoinGecko's first two Trading & Financial Markets suggestions particularly well.

---

# What I learned from your reference projects

Both projects you saved have product patterns worth borrowing.

| Pattern | Insurable | Trenches.sh | Your LP product |
|---|---|---|---|
| User intent | Describe a risk | Choose a strategy | Describe an LP objective |
| Decision engine | Underwriting checks | Trading signals | LP strategy evaluation |
| Historical proof | Rolling-window backtests | Strategy backtests | Position replays |
| Output | Quote or refusal | Trade or pass | Hold, rebalance or exit |
| Explainability | Reason for rejection | Reason for trade | Reason for LP decision |
| Verification | Historical replay | Trade receipts | Reproducible simulations |

I particularly liked these two implementations.

- [Insurable backtesting engine](./deps/insurable/src/engine/backtest.ts) evaluates rolling historical windows and records trigger frequency and severity.
- [Trenches strategy engine](./deps/trenches.sh/src/trade/backtest.ts) represents strategies as reusable rules and calculates performance from historical candles.

You could combine those patterns into one deterministic LP simulation engine. The dashboard and any future MCP integration would use the same calculations.

---

# What CoinGecko can actually power

I checked the CoinGecko API documentation against the complimentary Analyst access mentioned in your hackathon brief.

| Data | Product usage |
|---|---|
| [Top pools by token](https://docs.coingecko.com/reference/top-pools-contract-address) | Discover alternative liquidity venues |
| [Pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) | Historical price paths, volatility, range crossings and volume |
| [Pool trades](https://docs.coingecko.com/reference/pool-trades-contract-address) | Trade direction, activity and recent markouts |
| [Onchain trades and liquidity events](https://docs.coingecko.com/reference/onchain-trades-overview) | Liquidity changes and flow analysis |
| [Onchain analytics](https://docs.coingecko.com/docs/defi-onchain-analytics) | Pool discovery and market monitoring |
| [API endpoint overview](https://docs.coingecko.com/reference/endpoint-overview) | Additional token, wallet, holder and market-data capabilities |

### One important technical distinction

For concentrated liquidity, this calculation alone is insufficient:

```text
Daily fee income = Volume × Fee tier × Position value / TVL
```

Your actual fee share depends on active liquidity at the traded price, your range, protocol fee deductions and the pool's fee mechanics.

For a credible implementation, I would combine:

- **CoinGecko** for market history, price paths, volume, pool discovery and cross-venue comparisons.
- **Solana RPC and protocol SDKs** for position ownership, ticks, active liquidity and accrued fees.
- **Your simulation engine** for inventory changes, hypothetical strategies and performance attribution.

Where historical liquidity distribution is unavailable, display estimated fees with explicit assumptions and sensitivity ranges.

That transparency could itself become a competitive advantage.

---

# What I would actually build for the hackathon

I would combine ideas **1, 2 and 3** into a single focused product.

# ReRange

### A decision engine for concentrated liquidity providers.

> Before you deposit, ReRange tells you whether the fees justify the risk. While you're providing liquidity, it tells you whether rebalancing is worth the cost. After you exit, it shows you what you earned and which decisions helped or hurt.

The product has three core screens.

## 01 — Plan

**Should I enter this pool?**

- Search pools using CoinGecko.
- Enter capital and investment duration.
- Compare liquidity ranges.
- Calculate break-even fee income.
- Backtest historical performance.
- Accept or reject the proposed position.

## 02 — Manage

**What should I do with my position now?**

- Import wallet positions.
- Monitor range status.
- Calculate current inventory.
- Compare wait, rebalance, widen and exit.
- Estimate rebalance recovery time.
- Explain every recommendation.

## 03 — Review

**Did I make the right decisions?**

- Calculate LP versus HODL performance.
- Attribute fees, incentives and losses.
- Replay historical rebalances.
- Calculate rebalance regret.
- Identify recurring mistakes.

---

# The hackathon demo I would present

### Scene 1 — The hook

Open your own LP position.

> I've earned hundreds of dollars in trading fees providing liquidity. But I couldn't tell you whether my last five rebalances actually made me money.

### Scene 2 — Reveal the problem

Import your wallet and display your actual LP performance against holding.

Select a historical rebalance and replay the alternative decision.

Show whether waiting would have improved the outcome.

### Scene 3 — Make a decision

Open an out-of-range position.

Run four simulations.

- Wait.
- Rebalance.
- Widen.
- Withdraw.

Show the historical distribution of outcomes and the cost of each action.

### Scene 4 — The memorable moment

Find an attractive high-APR pool through CoinGecko.

Ask ReRange to evaluate it.

The engine rejects it because modeled fee income is insufficient to compensate for the measured risk.

Open the historical replay proving why.

### Scene 5 — Close

> Every LP dashboard tells you how much you've earned in fees. ReRange tells you whether providing liquidity was worth it.

---

# Suggested MVP scope

I would deliberately keep the first version focused.

| Feature | Priority |
|---|---|
| Solana | P0 |
| Orca Whirlpools | P0 |
| CoinGecko pool discovery | P0 |
| Manual position simulator | P0 |
| Interactive historical range replay | P0 |
| LP versus HODL comparison | P0 |
| Rebalance versus wait simulation | P0 |
| Break-even fee calculator | P0 |
| Read-only wallet import | P1 |
| Historical rebalance regret | P1 |
| Raydium integration | P1 |
| Long-tail token risk checks | P1 |
| MCP server | P2 |
| Automated execution | Future |
| Cross-chain support | Future |

I would start with Orca because the brief is Solana-oriented, then expand once the simulation is reliable.

# Potential names

| Name | Positioning |
|---|---|
| **ReRange** | Concentrated liquidity decision engine |
| **AgainstHODL** | Did your LP position outperform holding? |
| **FeeFloor** | Know the minimum yield your risk deserves |
| **RangeProof** | Verify your liquidity strategy |
| **LPilot** | Your liquidity management copilot |
| **OutOfRange** | What happens after your range breaks? |
| **Rebalance.xyz** | Make better liquidity decisions |
| **WorthLP** | Was providing liquidity worth it? |

My preference is **ReRange** for the overall product, **FeeFloor** for an underwriting-focused product, and **AgainstHODL** for a performance analytics product. I haven't checked name or domain availability.

---

**My final recommendation:** Build ReRange around one distinctive feature — **historical counterfactual replay of LP decisions**.

Make it possible to select any rebalance on a chart, rewind time and see what would have happened if you had waited, widened your range or exited.

That is the feature I would build the entire hackathon submission around. It uses CoinGecko meaningfully, demonstrates financial engineering, solves a problem you personally experience and gives you a visually compelling demo.
