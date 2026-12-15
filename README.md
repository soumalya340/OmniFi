# OmniFi

OmniFi is a React and Vite app for exploring leveraged crypto positions. Use **Risk Calc** to test a linear, USDC-margined perpetual position, **Strategies** to paper trade a rule on Perps, or **LP management** to plan a concentrated-liquidity position. All three work without a wallet. OmniFi places no real orders and moves no funds.

Use the terminal navigation at the top to switch views. Risk Calc opens by default. The URL fragments `#risk-calc`, `#strategies`, `#lp-toolkit` and `#lp` open each view directly. Press `?` for keyboard shortcuts and `T` to switch between monochrome and violet themes.

## Risk Calc

### Set up a position

1. Enter an asset symbol such as `SOL`, choose **Long** or **Short**, and enter the USDC margin you want to commit.
2. Enter whole-number leverage or use **−** and **+** to adjust it one step at a time.
3. Set **Entry** and **Current / test price** independently. Use a manual entry and live current price to follow an existing position. Use two manual prices to reproduce a scenario. If both fields are live, they follow the same quote.
4. For live prices, select Binance or Coinbase. The exchange must list the asset against USDC. The TradingView chart follows the selected asset and exchange and can open in a separate tab.

### Explore the outcome

**Position outlook** shows the margin, position size and estimated liquidation level. The price ladder puts entry, current price, scenario and liquidation on the same scale.

The scenario starts at the current price. Drag the slider, type a positive price, or select **−20%, −10%, 0%, +10% or +20%** relative to entry. Changing the scenario leaves the trade setup intact.

- **Your margin** shows how the move affects profit and loss (P&L) and return on the margin committed.
- **Leverage comparison** holds margin and scenario price constant. Compare exposure, liquidation price, distance from the current price, P&L and return across leverage levels. **Liq. first** flags a position that reaches its estimated liquidation threshold before the modeled outcome.
- **Target a liquidation price** works backward from a desired level. Enter a price below entry for a long or above entry for a short. OmniFi rounds the estimated leverage down to a whole number when the result falls within 1×–250×.

### Check the math

| Quantity | Calculation |
| --- | --- |
| Position size (notional) | Margin × leverage |
| Asset quantity | Position size ÷ entry price |
| Long P&L | (Scenario price − entry price) × quantity |
| Short P&L | (Entry price − scenario price) × quantity |
| Return on margin | P&L ÷ margin × 100% |

For example, a long with 100 USDC margin at 5× controls 500 USDC. At an entry price of 100 USDC, that buys exposure to five units. A scenario price of 102 produces a 10 USDC gain, or 10% on margin. A short with the same inputs loses 10 USDC.

Liquidation assumes isolated margin and 0.5% maintenance. Exchange risk tiers, mark prices and partial liquidation rules can change the actual threshold. **Advanced controls** are disabled. Take profit, stop loss, fees, funding and slippage have no effect on Risk Calc results.

### Market view and move context

The selected token shows a simple **Bullish**, **Bearish** or **Sideways** market view based on CoinGecko's 1-hour and 24-hour price changes. Bullish requires at least +0.25% over one hour and +1% over 24 hours. Bearish requires at most −0.25% and −1%, respectively. Sideways covers smaller or mixed moves. The panel also shows the 7-day change. If the market timestamp is missing or more than ten minutes old, the view says **Unavailable** and marks the data stale. This is a momentum summary, not a forecast.

### Why did it move?

Risk Calc checks the selected asset's CoinGecko 24-hour price change. Moves of 5% or more produce a short, sourced note using recent CoinGecko news, any recent Coin Insight, matching category move, top gainers or losers placement, and matching pools in CoinGecko's current new-pool sample. Recent coin-specific news headlines link directly to the publisher and appear even below the 5% threshold. The note refreshes every five minutes while the view is open. Missing paid-plan data is omitted, and the note describes observed context rather than asserting a proven cause. Notes are shown in OmniFi and are not sent to external channels.

### Compare perpetual markets

**Perp funding & basis** follows the asset and direction in Trade setup. Only decentralized and hybrid venues on the server’s [reviewed list](server/perps.js) appear. The list uses exact exchange IDs from [CoinGecko’s perpetual DEX directory](https://www.coingecko.com/en/exchanges/derivatives/decentralized). Unknown venues stay hidden until reviewed. This filter applies to the comparison only.

The panel ranks the lowest reported funding rates first for longs and the highest first for shorts. The side column shows who pays or receives at that rate. Contracts traded within the last 15 minutes appear ahead of older or undated contracts. A dash means a value is unavailable.

Sort by absolute basis to find the smallest reported gap to the index, or compare open interest and 24-hour volume in USD. Basis uses basis points (100 bps = 1%). Select **Show all** to expand beyond five contracts. Funding intervals, contract specifications, fees and spreads vary, so this ranking alone cannot determine total cost. The comparison leaves scenario P&L unchanged.

The panel requests [CoinGecko derivatives tickers](https://docs.coingecko.com/reference/derivatives-tickers) every minute. Coverage is limited to recently traded markets for the resolved CoinGecko asset. Check the displayed coin ID for ambiguous symbols. The server uses the six Solo coin IDs when available and otherwise looks up the top matching symbol.

### Save and share

OmniFi saves trade inputs in browser local storage. **Copy trade link** includes the setup and any explicitly selected scenario price in the URL. Anyone with the link can read those values. Live fields fetch new quotes when the link opens. Use manual prices to share a reproducible example.

## Strategies

Open **Strategies** from the menu or Risk Calc's **Paper trade a strategy** button.

1. **Pick a token.** The perps table shows each Hyperliquid market's mark price, 24-hour change, hourly funding, open interest, volume and maximum leverage, refreshed every 30 seconds. Search by name or symbol and click a column header to sort.
2. **Paper trade.** Pick SMA 15/50, SMA 50/100, EMA 50/100, Bollinger 20 or CRT, a candle timeframe (**5 min**, **15 min**, **30 min**, **1 hour** or **24 hours**) and 2×, 3×, 5× or 10× leverage.

Each run replays the last 500 closed Binance USDT candles at the chosen timeframe with $10,000 in virtual funds. The first 100 candles warm up the indicators. The page shows the ending paper balance, whether the rule is long or flat as of the latest closed candle, the return against buying and holding, max drawdown and every paper trade. Each entry reinvests the full balance at a candle close, and any open trade settles at the final close. Fees, slippage and funding are excluded. Binance spot candles stand in for perp prices: if a later candle low reaches Risk Calc's estimated liquidation price, the run ends with a full loss of margin.

URLs follow the flow: `#strategies/SOL/perps/bollinger/15m` opens a specific setup.

## LP management

Open **LP management** (`#lp`) and choose SOL/USDC, SOL/USDT, cbBTC/USDC or whETH/USDC. Filter by pool address or fee tier. The Orca list shows up to ten pools with at least $10,000 TVL. The CoinGecko section matches both mints against the top pools for the base token. Each Orca planner has a link such as `#lp/SOL-USDC/<pool address>`.

Enter the current value of the principal and choose relative or fixed bounds. Relative presets move with the live pool price. Editing either bound locks both prices. **Import an Orca position** reads individual, nonempty position NFTs at a public mainnet wallet address for the selected pool. The lookup sends the public address to the server and RPC provider. It requires no signature. It imports a snapshot of principal and ticks. It excludes position bundles, uncollected rewards, accrued fees and historical transactions.

| Tool | What to inspect |
| --- | --- |
| Plan | Fee floor, risk buffer, downside against holding, seven checks, centered range comparisons, deposit split and scenarios. |
| Manage | Current inventory and consecutive closes outside the range. Compare waiting, recentering, widening or withdrawing to cash over 1, 3, 7 or 14 days. |
| Review | Inventory changes, divergence, fees, incentives, costs, net return and the cost of rebalancing compared with waiting. |
| RangeLab | Fixed, immediate, delayed, periodic, volatility and fee-triggered rules on the same price path. Select a rule, then a dot on the chart for a replay. |
| FlowLens | Recent swaps, directional volume and size distribution. The LP markout measures subsequent price moves at 1, 5 and 60 minutes using Binance minute closes. Unmatched trades are omitted from each markout. |
| Rotation | Apply one rule to Orca and eligible fixed-fee Raydium CLMM pools. Compare migration charges, drawdowns and estimated break-even days. |

### How the replay works

The simulator uses up to 90 days of completed hourly pool candles. Each run maps the chosen bounds relative to the first close. It tracks the same initial tokens as the hold benchmark. Rebalancing deploys the remaining capital after the configured cost. Scheduled compounding applies that rate to reinvested fees. Uninvested fees are held in cash. Fee estimates use hourly volume, the current fee tier, the protocol deduction and the position’s fraction of current active liquidity. Change the fee estimate to check sensitivity. The pool list displays gross annualized 24-hour fees over TVL.

Manage replays overlapping daily starts scaled to today’s price. Actions use the same starting principal and one change at most. The decision ranking compares median outcomes subject to a historical 10th-percentile loss limit. Recovery time uses fee income alone. The event replay compares alternatives through the next reset or final close without additional resets or scheduled compounding. Summed shortfalls are local comparisons and do not compound. Rotation applies each venue’s own constant 24-hour fee pace to the same price path.

All results are estimates. Today's liquidity, fee tier and token authorities can differ from historical conditions. The model assumes stablecoin parity and excludes intrahour crossings, actual tick distributions, rent and taxes. Authority checks do not assess holder concentration. Active pools introduce survivorship bias.

### Recorded position review

Under **Review → Review my recorded position**, paste one comma-separated row per holding interval in UTC order, without a header. Use `YYYY-MM-DDTHH` for each time or `open` for the final end. Each row contains start, end, starting principal, minimum price, maximum price, ending inventory value, fees, incentives and costs. Use USD, exclude external transfers and keep fees, incentives and costs separate from inventory. Adjacent intervals allow the app to compare a recorded change with retaining the previous range. Entries stay in memory while you remain on that pool.

## Market data and connectivity

- **LP management** reads Orca pools every minute. The server uses the configured CoinGecko key or GeckoTerminal for discovery, history and trades. Binance USDT closes and a flat fee estimate provide a fallback if pool history fails. Solana reads use the public mainnet RPC or the optional server variable `SOLANA_MAINNET_RPC_URL`. Raydium pool metadata is combined with verified CLMM account liquidity.
- **Risk Calc** uses public WebSocket last trades for Binance `ASSETUSDC` or Coinbase `ASSET-USDC`. The feed flags quotes older than 30 seconds as stale and retries disconnected streams with increasing delays. If a market has no quote, switch exchanges or enter both prices manually. Spot prices can differ from perpetual mark prices.
- **TradingView** loads its own data through an external script and iframe. Risk Calc charts the selected USDC spot market. Chart prices can differ from the prices used for calculations and settlement. If the chart is blank, check whether the browser allows TradingView embeds.

## Optional Solana wallet

Select **Connect wallet** to choose a detected Solana Wallet Standard wallet, such as Phantom, Solflare or Backpack. Once connected, the header shows a shortened address. Open the wallet menu to disconnect. The app enables automatic reconnection. Connecting a wallet does not fund the paper balance or save positions.

## Run locally

Install Node.js and npm, then run the following from the repository root.

```bash
npm install
npm run dev
```

Open the URL printed by Vite. CoinGecko works without a key, subject to public API limits.

### Optional configuration

Copy `.env.example` to `.env` and set the variables you need. Restart Vite after changes.

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | Server-side CoinGecko Pro key. Also accepts `COINGECKO_PRO_API_KEY`. |
| `COINGECKO_DEMO_API_KEY` | Server-side Demo key as an alternative to Pro |
| `VITE_SOLANA_RPC_URL` | Browser-visible Solana RPC endpoint. Defaults to `https://api.devnet.solana.com`. |

Keep CoinGecko keys on the server. Never give them a `VITE_` prefix or include them in client code.

### Test, build and deploy

```bash
npm test
npm run build
npm run preview
```

The tests cover calculator math, live feeds, chart symbols, rendering, paper positions, settlement and market data handling. The production build writes the frontend to `dist/`.

**Move notes and perp comparisons need the API routes.** Vite preview and static hosting of `dist/` alone do not include the development middleware. On Vercel, deploy the repository with [api/move-note.js](api/move-note.js) and [api/perps.js](api/perps.js) and set any CoinGecko key in the project environment. Other hosts need to serve the same requests using the [move note handler](server/moveNotes.js) and [perps handler](server/perps.js).

| Request | Response |
| --- | --- |
| `GET /api/move-note?asset=SOL` | Sourced price-move note and available context |
| `GET /api/perps?asset=SOL` | Perpetual funding, basis, open interest, volume and last trade times |
