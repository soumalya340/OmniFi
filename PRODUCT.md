# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: active Solana perp traders.** Someone about to open, or already holding, a leveraged perpetual position. They open OmniFi before acting on an exchange to check where they get liquidated and what a price move does to their margin.
- **Secondary: liquidity providers.** Someone deciding where to provide liquidity, comparing pools by fees, volume and TVL across DEXes and chains.

## Product Purpose

OmniFi lets a trader plan a leveraged position and then practise it, without a wallet and without risking funds. Success means a trader can say, before placing a real order, what they make or lose at a given price and where liquidation sits, and can test that idea with a paper call first.

## Positioning

Plan, then practise. One place to size a perp, see its P&L and estimated liquidation price, then paper-trade the same idea on live mark prices. It needs no wallet, places no orders and moves no funds.

## Operating Context

- Used alongside an exchange and a charting tool. TradingView charts are embedded, and the trade link opens the full chart in a new tab.
- Live inputs: Binance (USDC markets) and Coinbase (USD markets) quotes for Risk Calc, and Hyperliquid perpetual mark prices for paper calls. CoinGecko provides market view, move notes, news, perp funding and basis, and pool discovery. GeckoTerminal provides watchlist pools.
- Trade setups are shared as URLs, and inputs persist in browser local storage.
- Built as an entry for the CoinGecko hackathon.

## Capabilities and Constraints

- **Risk Calc:** linear, USDC-margined perpetual. Margin, whole-number leverage, separate entry and current or test price, scenario price, P&L, return on margin, a liquidation estimate (isolated margin, 0.5% maintenance), leverage comparison, target-a-liquidation-price, a "why did it move" note, and perp funding and basis across reviewed DEX venues.
- **Paper trade:** six Hyperliquid perp markets, 5 or 15 minute calls, a $10,000 virtual balance, stop loss and take profit, a 10% paper fee on positive P&L, and history. Stored on the device, with wallet sync when available.
- **LP Toolkit:** finds the DEXes that list a pair. **Watchlist:** compares up to four GeckoTerminal pools side by side.
- **Read-only by fact:** it places no orders, never asks the wallet to sign, and the wallet only identifies the user for paper trades.
- **Hard constraint: CoinGecko hackathon deadline.** CoinGecko data must stay visible and credited, and scope must stay demo-able.
- **Not yet built:** advanced controls in Risk Calc (take profit, stop loss, fees, funding and slippage don't affect results) and paper-trade strategy automation.
- **Terminology:** P&L, estimated liquidation price, scenario price, margin, leverage, paper call, mark price, funding, basis (in bps).

## Brand Commitments

- Name: **OmniFi**. Views: Risk Calc, Paper trade, LP Toolkit, Watchlist.
- Voice: plain, exact and cautionary. Estimates are called estimates. No hype, no exclamation marks, no emoji. Data sources are named and credited.
- Keyboard shortcuts in `[k]` brackets are part of the product's interaction model.

## Evidence on Hand

- Live market data from the sources above. There are no user testimonials, usage numbers or press, so don't invent any.
- Protocol API notes in `Protocol_Details.md`. Product direction notes in `Idea_sketch.md` (RangeLab) and `Idea_Sketch2.md` (LP decision engine ideas). These are ideas, not shipped features.

## Product Principles

1. **Risk before reward.** Liquidation and loss are always as visible as profit.
2. **Plan and practise are one flow.** An idea sized in Risk Calc should carry straight into a paper call.
3. **Say what the number is.** Every figure names its source, its assumptions and what it excludes.
4. **Never touch funds.** Nothing in OmniFi places an order or moves money.
5. **Demo-able at every step.** Each view works on its own, with no wallet, for a first-time visitor.
