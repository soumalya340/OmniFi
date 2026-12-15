# OmniFi · plan, then practise

## Overview

OmniFi is a web terminal for exploring leveraged crypto positions. A trader sizes a perp, sees P&L and an estimated liquidation price, then practises the idea as a paper call — with no wallet, no orders, and no funds moved.

## Learning Objectives

The viewer will understand:
1. What OmniFi is for, and that it places no real orders
2. What Perp Planner, Paper trade, LP Toolkit and Watchlist each do
3. The worked math, the liquidation estimate, and what the numbers exclude

---

## Section 1: What it is

**Key Concept**: Plan a leveraged position, then practise it, without a wallet and without risking funds.

**Content**:
- OmniFi is a React and Vite app for exploring leveraged crypto positions.
- "Plan, then practise. One place to size a perp, see its P&L and estimated liquidation price, then paper-trade the same idea on live mark prices."
- "It needs no wallet, places no orders and moves no funds."
- "All of them work without a wallet."
- Platform: web. Built as an entry for the CoinGecko hackathon.
- Primary users: active Solana perp traders. Secondary: liquidity providers.

**Visual Element**:
- Type: wordmark + one-line positioning
- Subject: pixel-grid OMNIFI with a violet slash; night-desk terminal
- Treatment: title block, not a phone mockup

**Text Labels**:
- Headline: "OmniFi"
- Subhead: "plan, then practise"
- Labels: "no wallet", "no orders", "no funds moved"

---

## Section 2: Perp Planner

**Key Concept**: Size a linear, USDC-margined perpetual and read P&L next to an estimated liquidation price.

**Content**:
- Pairs: SOL, HYPE, ZEC, BTC, ETH or SUI. Long or Short. USDC margin. Whole-number leverage.
- Live prices: Binance (USDC) or Coinbase (USD).
- Result shows P&L at the scenario price next to the estimated liquidation price and its distance from the current price.
- Scenario chips: −10%, −5%, 0%, +5% or +10% relative to entry.
- Leverage comparison holds margin and scenario price constant. Liq. first flags a position that reaches the estimated liquidation threshold before the modeled outcome.
- Target a liquidation price works backward. Estimated leverage is rounded down to a whole number when the result falls within 1×–250×.

**Visual Element**:
- Type: diagram of trade setup → result
- Subject: slider, P&L figure, liquidation figure side by side
- Treatment: loss and liquidation as visible as profit

**Text Labels**:
- Headline: "[R] Perp Planner"
- Labels: "P&L", "est. liquidation", "scenario", "liq. first"

---

## Section 3: The math (verbatim)

**Key Concept**: Position size is margin × leverage; P&L is price change × quantity; return is P&L ÷ margin.

**Content**:
- Position size (notional): Margin × leverage
- Asset quantity: Position size ÷ entry price
- Long P&L: (Scenario price − entry price) × quantity
- Short P&L: (Entry price − scenario price) × quantity
- Return on margin: P&L ÷ margin × 100%
- Example: a long with 100 USDC margin at 5× controls 500 USDC. At an entry price of 100 USDC, that buys exposure to five units. A scenario price of 102 produces a 10 USDC gain, or 10% on margin. A short with the same inputs loses 10 USDC.
- Liquidation assumes isolated margin and 0.5% maintenance.
- Take profit, stop loss, fees, funding and slippage have no effect on Perp Planner results.

**Visual Element**:
- Type: formula stack + worked example
- Subject: 100 USDC × 5× → 500 USDC → five units → ±10 USDC
- Treatment: tabular figures, not decorative charts

**Text Labels**:
- Headline: "Check the math"
- Main numbers: "100 USDC", "5×", "500 USDC", "10 USDC", "10%"
- Note: "isolated margin · 0.5% maintenance · estimate"

---

## Section 4: Paper trade

**Key Concept**: Carry the setup into a timed virtual call on Hyperliquid mark prices.

**Content**:
- Make a paper call carries over the pair, leverage (up to 30×) and margin.
- Six Hyperliquid perpetual markets. 5 or 15 minute call.
- Starting virtual balance is $10,000. Calls reserve margin until settled.
- Stop loss and take profit. Choose up or down.
- Open calls settle at the first fresh sampled mark quote after the timer, or sooner when a sampled quote reaches the stop loss or take profit.
- Positive P&L has a 10% paper fee; losses do not.
- Stored on this device, with wallet sync when available.
- This is a virtual exercise with no exchange execution. Strategy automation is coming soon.

**Visual Element**:
- Type: lobby strip
- Subject: $10,000, 5 min / 15 min, up / down
- Treatment: timer + virtual balance, not an order ticket

**Text Labels**:
- Headline: "[P] Paper trade"
- Labels: "$10,000 virtual", "5 min", "15 min", "10% paper fee on gains"

---

## Section 5: LP Toolkit and Watchlist

**Key Concept**: Find the DEXes that list a pair, then compare up to four pools side by side.

**Content**:
- LP Toolkit finds the DEXes that list a pair.
- Watchlist compares up to four pools from any chain that GeckoTerminal indexes.
- Paste a GeckoTerminal pool link, or a pool address with the network chosen beside it. Press + watch on any pool in the LP Toolkit results.
- Side by side shows TVL, volume over 24h, 6h and 1h, volume / TVL, estimated 24h fees (24h volume × fee tier, before any protocol cut), fee tier, trades, 24h price change and pool age, and marks the highest value in each row.
- Volume, last 7 days charts daily volume per pool.

**Visual Element**:
- Type: two-pool comparison bars
- Subject: TVL vs 24h volume
- Treatment: side-by-side metrics, highest value marked

**Text Labels**:
- Headline: "[L] LP Toolkit  ·  [W] Watchlist"
- Labels: "up to four pools", "TVL", "volume 24h", "fees 24h, est."

---

## Section 6: Data sources and keys

**Key Concept**: Live feeds are named; keyboard shortcuts are part of the product.

**Content**:
- Binance (USDC markets) and Coinbase (USD markets) quotes for Risk Calc.
- Hyperliquid perpetual mark prices for paper calls.
- CoinGecko: market view, move notes, news, perp funding and basis, pool discovery.
- GeckoTerminal: watchlist pools.
- TradingView charts are embedded.
- Press `?` for keyboard shortcuts and `T` to switch between monochrome and violet themes.
- Views: `[R]` Risk Calc / Perp Planner, `[P]` Paper trade, `[L]` LP Toolkit, `[W]` Watchlist.

**Visual Element**:
- Type: keycap row + named sources
- Subject: `[R] [P] [L] [W] [T] [?]`
- Treatment: Cursor Violet keycaps only

**Text Labels**:
- Headline: "named sources · [k] keys"
- Labels: "Binance", "Coinbase", "Hyperliquid", "CoinGecko", "GeckoTerminal", "TradingView"

---

## Section 7: Principles and limits

**Key Concept**: Risk before reward; never touch funds; estimates are estimates.

**Content**:
- Risk before reward. Liquidation and loss are always as visible as profit.
- Plan and practise are one flow.
- Say what the number is. Every figure names its source, its assumptions and what it excludes.
- Never touch funds.
- Demo-able at every step. Each view works on its own, with no wallet, for a first-time visitor.
- Read-only by fact: it places no orders, never asks the wallet to sign, and the wallet only identifies the user for paper trades.
- Not yet built: advanced controls in Risk Calc (take profit, stop loss, fees, funding and slippage don't affect results) and paper-trade strategy automation.
- Voice: plain, exact and cautionary. No hype, no exclamation marks, no emoji.

**Visual Element**:
- Type: five principle lines
- Subject: risk, practise, named numbers, no funds, demo-able
- Treatment: quiet list, not badges

**Text Labels**:
- Headline: "principles"
- Labels: "risk before reward", "never touch funds", "estimates only"

---

## Data Points (Verbatim)

### Statistics
- "100 USDC margin at 5× controls 500 USDC"
- "entry price of 100 USDC"
- "scenario price of 102 produces a 10 USDC gain, or 10% on margin"
- "isolated margin and 0.5% maintenance"
- "starting virtual balance is $10,000"
- "10% paper fee" on positive P&L
- "up to four pools"
- "1×–250×"
- "leverage (up to 30×)" for paper call carry-over
- "5 or 15 minute call"
- "six Hyperliquid perpetual markets"
- "estimated 24h fees (24h volume × fee tier, before any protocol cut)"

### Quotes
- "Plan, then practise."
- "Risk before reward. Liquidation and loss are always as visible as profit."
- "Never touch funds."
- "OmniFi places no real orders and moves no funds."

### Key Terms
- **P&L**: result at scenario price
- **estimated liquidation price**: isolated margin, 0.5% maintenance
- **scenario price**: slider / −10% −5% 0% +5% +10% relative to entry
- **paper call**: timed virtual call on Hyperliquid mark quotes
- **basis**: in bps (100 bps = 1%)

---

## Design Instructions

### Style Preferences
- Night Desk Terminal: Ink Black `#0c0c0e`, Paper White `#ececef`, Cursor Violet `#ab9dff` (only accent), Gain Green `#4cc38a`, Loss Red `#ff6369`
- JetBrains Mono / monospace
- Square corners, hairline rules, no glow, no hue gradients, no emoji, no exclamation marks
- Keyword shortcut notes (if craft-handmade): Minimalist: clean canvas, ample whitespace, no complex background textures. Simple cartoon elements and icons only.

### Layout Preferences
- Keyword auto-select: `bento-grid`
- Four views as tiles; math and principles as supporting modules
- Liquidation always as visible as P&L

### Other Requirements
- Product infographic for OmniFi (follows a product-video request)
- English
- CoinGecko data must stay visible and credited
- Do not invent testimonials, usage numbers or press
