# OmniFi

OmniFi is a React and Vite app for exploring leveraged crypto positions. Use **Risk Calc** to test a linear, USDC-margined perpetual position or **Paper Trade** to practice timed market calls with virtual funds. Use **Strategies** to paper trade a rule on Perps. All three work without a wallet. OmniFi places no real orders and moves no funds.

Open the menu in the upper left to switch views. Risk Calc opens by default. The URL fragments `#risk-calc`, `#strategies` and `#paper-trade` open each view directly.

| Feature | Risk Calc | Paper Trade · Solo |
| --- | --- | --- |
| Direction | Long or short | Up or down |
| Leverage | 1×–250× | 1×–30× |
| Price used for results | Manual input or Binance/Coinbase USDC spot quote | CoinGecko USD quote |
| Outcome | Scenario P&L, return on margin and estimated liquidation | Timed settlement, stop loss, take profit or early close |
| What persists | Trade inputs in this browser, scenarios via shared links | Balance and positions only while Paper Trade stays open |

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

Each run replays the last 500 closed Binance USDT candles at the chosen timeframe with $10,000 in virtual funds. The first 100 candles warm up the indicators. The page shows the ending paper balance, whether the rule is long or flat as of the latest closed candle, the return against buying and holding, max drawdown and every paper trade. Each entry reinvests the full balance at a candle close, and any open trade settles at the final close. Fees, slippage and funding are excluded. Binance spot candles stand in for perp prices: if a later candle low reaches Risk Calc's estimated liquidation price, the run ends with a full loss of margin. These runs are separate from the Paper Trade balance.

URLs follow the flow: `#strategies/SOL/perps/bollinger/15m` opens a specific setup.

## Paper Trade

**Solo** starts with **$10,000 in virtual funds**. **Change market** keeps the balance and positions active while you select another asset or duration. Switching views or reloading the page clears the session, including open calls and settled results. **Basket** is marked *Coming soon* and is disabled.

### Open a call

1. Pick **SOL, SUI, ETH, BTC, HYPE or ZEC** and a duration of **5, 15, 30 or 60 minutes**. Select **Enter arena**.
2. Review the USD quote and TradingView chart. Once 20 history points are available, **Market signals** summarizes the overall price move, trend, price versus the 20-point average, and shorter and longer moves. The count shows how many of these five comparisons point up.
3. Set the following controls and review the displayed exposure, worst-case loss and take-profit amount after fees.

   | Control | Allowed values |
   | --- | --- |
   | Leverage | Whole numbers from 1× to 30× |
   | Margin | $0.50 up to the smaller of $10,000 and the available balance. **Max** selects that limit. |
   | Stop loss | 5%–50% of margin in 5-point steps |
   | Take profit | 5%–100% of margin in 5-point steps |

4. Choose **Will go up** or **Will go down**. OmniFi records the current quote as the entry price, reserves the margin from the paper balance and starts the countdown. You can open additional calls with the remaining balance.

### Monitor and settle

**Your positions** shows each call’s direction, terms, remaining time, entry price, current price and P&L. Open P&L is before fees. **Preview settlement** shows the result after fees at the latest usable quote without closing the call. **Close early** settles immediately at that quote.

OmniFi checks stop loss and take profit when quotes arrive. Otherwise, the call settles at expiry using the latest fresh quote. If the quote is too old, the position shows **Awaiting price** until a new quote arrives. Settled cards show the exit price, reason and final P&L.

The simulator multiplies the percentage price move by margin and leverage, reversing the sign for down calls. It caps the result at the selected loss and profit limits, even if a quote jumps past a target. It then deducts **10% of positive P&L** and credits the reserved margin plus net P&L back to the balance. Losses and break-even calls incur no fee.

For example, a $100 up call at 5× with a 15% stop and 30% take profit has $500 exposure. A 6% rise reaches the $30 profit cap. After a $3 fee, $127 returns to the balance. A 3% fall reaches the $15 stop and returns $85.

## Market data and connectivity

- **Risk Calc** uses public WebSocket last trades for Binance `ASSETUSDC` or Coinbase `ASSET-USDC`. The feed flags quotes older than 30 seconds as stale and retries disconnected streams with increasing delays. If a market has no quote, switch exchanges or enter both prices manually. Spot prices can differ from perpetual mark prices.
- **Paper Trade** polls CoinGecko USD quotes about every 30 seconds and refreshes history every five minutes. New calls, previews and manual closes require a quote no more than two minutes old and pause on quote request errors. Price moves between polls may go unobserved.
- **TradingView** loads its own data through an external script and iframe. Risk Calc charts the selected USDC spot market. Paper Trade charts Binance USDT spot pairs. Chart prices can differ from the prices used for calculations and settlement. If the chart is blank, check whether the browser allows TradingView embeds.

## Optional Solana wallet

Select **Connect wallet** to choose a detected Solana Wallet Standard wallet, such as Phantom, Solflare or Backpack. Once connected, the header shows a shortened address. Open the wallet menu to disconnect. The app enables automatic reconnection. Connecting a wallet does not fund the paper balance or save positions.

## Run locally

Install Node.js and npm, then run the following from the repository root.

```bash
npm install
npm run dev
```

Open the URL printed by Vite. The development server includes the paper market API. CoinGecko works without a key, subject to public API limits.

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

**Move notes, perp comparisons and Paper Trade need the API routes.** Vite preview and static hosting of `dist/` alone do not include the development middleware. On Vercel, deploy the repository with [api/move-note.js](api/move-note.js), [api/perps.js](api/perps.js) and [api/paper-market.js](api/paper-market.js) and set any CoinGecko key in the project environment. Other hosts need to serve the same requests using the [move note handler](server/moveNotes.js), [perps handler](server/perps.js) and [paper market handler](server/coingeckoPaper.js).

| Request | Response |
| --- | --- |
| `GET /api/move-note?asset=SOL` | Sourced price-move note and available context |
| `GET /api/perps?asset=SOL` | Perpetual funding, basis, open interest, volume and last trade times |
| `GET /api/paper-market?type=quotes` | USD quotes and timestamps for supported tokens |
| `GET /api/paper-market?type=history&token=SOL` | Historical price points for the requested token |
