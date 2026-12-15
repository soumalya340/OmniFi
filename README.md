# OmniFi

OmniFi is a React and Vite app for exploring leveraged crypto positions. Use **Perp Planner** to test a linear, USDC-margined perpetual position, **Paper trade** to make timed virtual calls, **LP Toolkit** to find the DEXes that list a pair, or **Watchlist** to compare up to four pools side by side. All of them work without a wallet. OmniFi places no real orders and moves no funds.

Use the terminal navigation at the top to switch views. Perp Planner opens by default. The URL fragments `#risk-calc`, `#strategies`, `#lp-toolkit` and `#watchlist` open each view directly. Press `?` for keyboard shortcuts and `T` to switch between monochrome and violet themes.

## Perp Planner

### Set up a position

1. Pick a pair from the dropdown at the top of **Trade setup** (SOL, HYPE, ZEC, BTC, ETH or SUI, quoted in the selected exchange's currency), choose **Long** or **Short**, and enter the USDC margin you want to commit. A first visit starts with the entry price following the live quote.
2. Enter whole-number leverage or use **−** and **+** to adjust it one step at a time.
3. Set **Entry** and **Current / test price** independently. Use a manual entry and live current price to follow an existing position. Use two manual prices to reproduce a scenario. If both fields are live, they follow the same quote.
4. For live prices, select Binance (the asset's USDC market) or Coinbase (its USD market). The TradingView chart follows the selected asset and exchange and can open in a separate tab.

### Explore the outcome

**Result** shows the P&L at your scenario price next to the estimated liquidation price and its distance from the current price, then the margin, position size and a margin-left bar. The price map puts entry, current price, scenario and liquidation on the same scale. If an input becomes invalid, the last valid result stays on screen, dimmed, and the Result title reads "last valid result" while the field shows what to fix. With a live entry the scenario starts 5% against your side, so the first result shows a real loss or gain. **0** follows the current price again. A live entry locks at the first quote so your plan holds still; use **follow live** to let it drift. On phones a bar keeps P&L and liquidation in view while you edit the setup, and the chart, news and funding sit in a collapsible **market context** group.

The scenario starts at the current price. Drag the slider, type a positive price, or select **−10%, −5%, 0%, +5% or +10%** relative to entry. The arrow keys move it by 1% of entry, and **0** makes it follow the current price again. Changing the scenario leaves the trade setup intact.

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

Liquidation assumes isolated margin and 0.5% maintenance. Exchange risk tiers, mark prices and partial liquidation rules can change the actual threshold. Take profit, stop loss, fees, funding and slippage have no effect on Perp Planner results.

### Market view and move context

The selected token shows a simple **Bullish**, **Bearish** or **Sideways** market view based on CoinGecko's 1-hour and 24-hour price changes. Bullish requires at least +0.25% over one hour and +1% over 24 hours. Bearish requires at most −0.25% and −1%, respectively. Sideways covers smaller or mixed moves. The panel also shows the 7-day change. If the market timestamp is missing or more than ten minutes old, the view says **Unavailable** and marks the data stale. This is a momentum summary, not a forecast.

### Why did it move?

Perp Planner checks the selected asset's CoinGecko 24-hour price change. Moves of 5% or more produce a short, sourced note using recent CoinGecko news, any recent Coin Insight, matching category move, top gainers or losers placement, and matching pools in CoinGecko's current new-pool sample. Recent coin-specific news headlines link directly to the publisher and appear even below the 5% threshold. The note refreshes every five minutes while the view is open. Missing paid-plan data is omitted, and the note describes observed context rather than asserting a proven cause. Notes are shown in OmniFi and are not sent to external channels.

### Compare perpetual markets

**Perp funding & basis** follows the asset and direction in Trade setup. Only decentralized and hybrid venues on the server’s [reviewed list](server/perps.js) appear. The list uses exact exchange IDs from [CoinGecko’s perpetual DEX directory](https://www.coingecko.com/en/exchanges/derivatives/decentralized). Unknown venues stay hidden until reviewed. This filter applies to the comparison only.

The panel ranks the lowest reported funding rates first for longs and the highest first for shorts. The side column shows who pays or receives at that rate. Contracts traded within the last 15 minutes appear ahead of older or undated contracts. A dash means a value is unavailable.

Sort by absolute basis to find the smallest reported gap to the index, or compare open interest and 24-hour volume in USD. Basis uses basis points (100 bps = 1%). Select **Show all** to expand beyond five contracts. Funding intervals, contract specifications, fees and spreads vary, so this ranking alone cannot determine total cost. The comparison leaves scenario P&L unchanged.

The panel requests [CoinGecko derivatives tickers](https://docs.coingecko.com/reference/derivatives-tickers) every minute. Coverage is limited to recently traded markets for the resolved CoinGecko asset. Check the displayed coin ID for ambiguous symbols. The server uses the six Solo coin IDs when available and otherwise looks up the top matching symbol.

### Save and share

OmniFi saves trade inputs in browser local storage. **Copy trade link** includes the setup and any explicitly selected scenario price in the URL. Anyone with the link can read those values. Live fields fetch new quotes when the link opens. Use manual prices to share a reproducible example.

## Paper trade

Open **Paper trade** from the navigation, or from Perp Planner's **Make a paper call** button, which carries over the pair, leverage (up to 30×) and margin and highlights the call that matches your side.

1. **Pick an asset and duration.** The lobby shows six Hyperliquid perpetual markets. Choose a 5 or 15 minute call.
2. **Make a call.** Set margin, leverage, stop loss and take profit, then choose up or down. The starting virtual balance is $10,000 and calls reserve margin until settled.
3. **Review calls.** Open calls settle at the first fresh sampled mark quote after the timer, or sooner when a sampled quote reaches the stop loss or take profit. You can close a call early. The **History** tab lists completed trades with entry, exit, outcome and net P&L. Positive P&L has a 10% paper fee; losses do not. Balances and calls are stored on this device, with wallet sync when available.

Prices refresh about every 15 seconds. Fast price moves between samples can be missed, and an expired call waits for a fresh quote if the feed is unavailable. Each asset opens with a TradingView chart of its Binance USDT spot market; the chart can be switched to Hyperliquid trade candles. Calls use Hyperliquid mark quotes, so chart and settlement prices can differ. This is a virtual exercise with no exchange execution. **Strategy automation is coming soon.**

`#strategies` opens the asset lobby; `#strategies/history` opens trade history; `#strategies/SOL` opens the SOL arena.

## Watchlist

Open **Watchlist** (`#watchlist`, or press `W`) to compare up to four pools from any chain that GeckoTerminal indexes. Paste a GeckoTerminal pool link, which sets the network, or a pool address with the network chosen beside it. You can also press **+ watch** on any pool in the LP Toolkit results.

**Side by side** shows TVL, volume over 24h, 6h and 1h, volume / TVL, estimated 24h fees (24h volume × fee tier, before any protocol cut), fee tier, trades, 24h price change and pool age, and marks the highest value in each row. **Volume, last 7 days** charts daily volume per pool, with a table view. The list is saved in this browser and syncs across open tabs.

## Market data and connectivity

- **Watchlist** reads each pool and its daily volume through the server every minute, using the configured CoinGecko key or the keyless GeckoTerminal API. The server caches a list for 60 seconds.
- **Perp Planner** uses public WebSocket last trades for Binance `ASSETUSDC` or Coinbase `ASSET-USDC`. The feed flags quotes older than 30 seconds as stale and retries disconnected streams with increasing delays. If a market has no quote, switch exchanges or enter both prices manually. Spot prices can differ from perpetual mark prices.
- **TradingView** loads its own data through an external script and iframe. Perp Planner charts the selected USDC spot market. Chart prices can differ from the prices used for calculations and settlement. If the chart is blank, check whether the browser allows TradingView embeds.

## Optional Solana wallet

Select **Connect wallet** to choose a detected Solana Wallet Standard wallet, such as Phantom, Solflare or Backpack. Once connected, the header shows a shortened address. Open the wallet menu to disconnect. The app enables automatic reconnection. Connecting a wallet does not fund the paper balance or save positions. With `DATABASE_URL` set, paper trades sync to the connected wallet after it signs a free message (no transaction, no funds).

## Run locally

Install Node.js and npm, then run the following from the repository root.

```bash
npm install
npm run dev
```

Open the **Local** URL Vite prints (`http://localhost:5173`).

### Optional configuration

Copy `.env.example` to `.env` and set the variables you need. Restart Vite after changes.

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | Server-side CoinGecko Pro key. Also accepts `COINGECKO_PRO_API_KEY`. |
| `COINGECKO_DEMO_API_KEY` | Server-side Demo key as an alternative to Pro |
| `SOLANA_MAINNET_RPC_URL` | Optional server-side mainnet RPC for the header's latency reading. Defaults to `https://api.mainnet-beta.solana.com`, which only accepts server requests. |
| `DATABASE_URL` | Neon Postgres connection string, used to save paper trades for a connected wallet. |
| `VITE_SOLANA_RPC_URL` | Optional public mainnet RPC for the browser wallet connection. Devnet and testnet URLs are ignored. |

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
