# OmniFi

OmniFi is a React and Vite app for exploring leveraged crypto positions. Use **Perp Planner** to test a linear, USDC-margined perpetual position, **Paper trade** to make timed virtual calls, **LP Toolkit** to find the DEXes that list a pair, or **Watchlist** to compare up to four pools side by side. All of them work without a wallet. OmniFi places no real orders and moves no funds.

Use the terminal navigation at the top to switch views. Perp Planner opens by default. The URL fragments `#risk-calc`, `#strategies`, `#lp-toolkit` and `#watchlist` open each view directly. Press `?` for keyboard shortcuts and `T` to switch between monochrome and violet themes.

## Product purpose

OmniFi lets a trader plan a leveraged position and then practise it, without a wallet and without risking funds. Success means a trader can say, before placing a real order, what they make or lose at a given price and where liquidation sits, and can test that idea with a paper call first.

Positioning: Plan, then practise. One place to size a perp, see its P&L and estimated liquidation price, then paper-trade the same idea on live mark prices. It needs no wallet, places no orders and moves no funds.

Platform: web.

Users:
- Primary: active Solana perp traders. Someone about to open, or already holding, a leveraged perpetual position. They open OmniFi before acting on an exchange to check where they get liquidated and what a price move does to their margin.
- Secondary: liquidity providers. Someone deciding where to provide liquidity, comparing pools by fees, volume and TVL across DEXes and chains.

## Perp Planner

### Set up a position

1. Pick a pair from the dropdown at the top of **Trade setup** (SOL, HYPE, ZEC, BTC, ETH or SUI, quoted in the selected exchange's currency), choose **Long** or **Short**, and enter the USDC margin you want to commit. A first visit starts with the entry price following the live quote.
2. Enter whole-number leverage or use **−** and **+** to adjust it one step at a time.
3. Set **Entry** and **Current / test price** independently. Use a manual entry and live current price to follow an existing position. Use two manual prices to reproduce a scenario. If both fields are live, they follow the same quote.
4. For live prices, select Binance (the asset's USDC market) or Coinbase (its USD market). The TradingView chart follows the selected asset and exchange and can open in a separate tab.

### Explore the outcome

**Result** shows the P&L at your scenario price next to the estimated liquidation price and its distance from the current price, then the margin, position size and a margin-left bar. The price map puts entry, current price, scenario and liquidation on the same scale.

The scenario starts at the current price. Drag the slider, type a positive price, or select **−10%, −5%, 0%, +5% or +10%** relative to entry.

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

## Paper trade

Open **Paper trade** from the navigation, or from Perp Planner's **Make a paper call** button, which carries over the pair, leverage (up to 30×) and margin and highlights the call that matches your side.

1. **Pick an asset and duration.** The lobby shows six Hyperliquid perpetual markets. Choose a 5 or 15 minute call.
2. **Make a call.** Set margin, leverage, stop loss and take profit, then choose up or down. The starting virtual balance is $10,000 and calls reserve margin until settled.
3. **Review calls.** Open calls settle at the first fresh sampled mark quote after the timer, or sooner when a sampled quote reaches the stop loss or take profit. You can close a call early. The **History** tab lists completed trades with entry, exit, outcome and net P&L. Positive P&L has a 10% paper fee; losses do not. Balances and calls are stored on this device, with wallet sync when available.

This is a virtual exercise with no exchange execution. **Strategy automation is coming soon.**

## LP Toolkit and Watchlist

**LP Toolkit** finds the DEXes that list a pair.

Open **Watchlist** (`#watchlist`, or press `W`) to compare up to four pools from any chain that GeckoTerminal indexes. Paste a GeckoTerminal pool link, which sets the network, or a pool address with the network chosen beside it. You can also press **+ watch** on any pool in the LP Toolkit results.

**Side by side** shows TVL, volume over 24h, 6h and 1h, volume / TVL, estimated 24h fees (24h volume × fee tier, before any protocol cut), fee tier, trades, 24h price change and pool age, and marks the highest value in each row. **Volume, last 7 days** charts daily volume per pool, with a table view.

## Operating context

- Used alongside an exchange and a charting tool. TradingView charts are embedded, and the trade link opens the full chart in a new tab.
- Live inputs: Binance (USDC markets) and Coinbase (USD markets) quotes for Risk Calc, and Hyperliquid perpetual mark prices for paper calls. CoinGecko provides market view, move notes, news, perp funding and basis, and pool discovery. GeckoTerminal provides watchlist pools.
- Trade setups are shared as URLs, and inputs persist in browser local storage.
- Built as an entry for the CoinGecko hackathon.

## Constraints

- **Read-only by fact:** it places no orders, never asks the wallet to sign, and the wallet only identifies the user for paper trades.
- **Not yet built:** advanced controls in Risk Calc (take profit, stop loss, fees, funding and slippage don't affect results) and paper-trade strategy automation.

## Brand commitments

- Name: **OmniFi**. Views: Risk Calc, Paper trade, LP Toolkit, Watchlist.
- Voice: plain, exact and cautionary. Estimates are called estimates. No hype, no exclamation marks, no emoji. Data sources are named and credited.
- Keyboard shortcuts in `[k]` brackets are part of the product's interaction model.

## Product principles

1. **Risk before reward.** Liquidation and loss are always as visible as profit.
2. **Plan and practise are one flow.** An idea sized in Risk Calc should carry straight into a paper call.
3. **Say what the number is.** Every figure names its source, its assumptions and what it excludes.
4. **Never touch funds.** Nothing in OmniFi places an order or moves money.
5. **Demo-able at every step.** Each view works on its own, with no wallet, for a first-time visitor.

## Design (Night Desk Terminal)

OmniFi looks like a trader's terminal at a desk late at night: near-black ink, thin ruled boxes, monospaced figures and one violet light that marks where your keys go.

- Ink Black `#0c0c0e`
- Cursor Violet `#ab9dff` — the only accent
- Gain Green `#4cc38a` — profit, long
- Loss Red `#ff6369` — loss, short, liquidation
- Paper White `#ececef`
- JetBrains Mono
- Square corners, hairline borders, no glow, no hue gradients
