# OmniFi Perp Calculator

A Vite + React calculator for a linear USDC-margined perpetual position. It estimates position size, price-move P&L, isolated liquidation price, and outcomes at different leverage levels. Entry and current prices can each be entered manually or sourced from a public WebSocket stream. The scenario slider shows P&L and return on the margin committed.

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite.

## Verify and build

```bash
npm test
npm run build
```

The production output is in `dist/`. Trade inputs are saved locally and can be shared with **Copy trade link**. Live mode uses Binance Spot `ASSETUSDC` or Coinbase Exchange `ASSET-USDC`. A quote is available only for USDC markets listed by the selected exchange. If a stream disconnects, the calculator reconnects with increasing delays and marks old quotes as stale.

Leverage is entered as a whole number from 1× to 250×. The − and + buttons change it one step at a time.

The market chart embeds TradingView's Advanced Real-Time Chart for the selected asset's Binance or Coinbase USDC spot pair. It follows the calculator's market source and light/dark theme, and can be opened on TradingView. The widget loads its own market data from TradingView; its displayed price can differ from the calculator's WebSocket last-trade price. The chart also needs access to TradingView's external widget script and iframe.

Use the hamburger menu to switch between Risk Calc and Paper Trade. Paper Trade opens on Solo, a paper market game for SOL, SUI, ETH, BTC, HYPE, and ZEC with 5, 15 or 30 minute or 1 hour calls. Each call commits up to $10,000 of paper margin, selects whole-number leverage from 1x to 30x with a slider, and sets stop loss and take profit as percentages of that margin. P&L scales with leverage, is capped at the selected targets, and pays a 10% fee only on positive settlement P&L. The account starts with $10,000 in virtual funds and resets when leaving Paper Trade or reloading the page. The embedded TradingView chart shows the selected Binance USDT spot pair; paper calls and market signals use CoinGecko USD prices, so chart prices can differ. CoinGecko quotes refresh every 30 seconds and history points are roughly five minutes apart. Calls and balances remain simulated, and no real orders are placed. New calls and settlement pause when a quote is unavailable or over two minutes old. The Basket tab is disabled and marked Coming soon.

Paper Trade uses `/api/paper-market` to keep API credentials on the server. `npm run dev` serves this route locally, and Vercel serves `api/paper-market.js` on deployment. It works with CoinGecko's keyless API for local use. To use a paid Pro key, copy `.env.example` to `.env`, set `COINGECKO_API_KEY`, and add the same variable to the Vercel project environment. A Demo key can be set as `COINGECKO_DEMO_API_KEY` instead. Never prefix either key with `VITE_`.

## Calculation scope

Margin is the user's own USDC committed to the position; position notional is margin × leverage. P&L is the price move × position quantity, before fees, funding, and slippage. Take-profit, stop-loss, and cost inputs remain in a disabled section for future use; their saved values have no effect on the active calculation. Liquidation assumes isolated margin and 0.5% maintenance. Live spot last-trade prices are reference prices, not perpetual mark prices. Exchange-specific risk tiers, partial liquidation, other margin modes, and actual fill prices can change the result.
