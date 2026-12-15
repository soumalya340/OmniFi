---
title: "OmniFi: plan, then practise"
topic: "product / trading terminal"
data_type: "overview / product system"
complexity: "moderate"
point_count: 7
source_language: "en"
user_language: "en"
---

## Main Topic

OmniFi is a web terminal for exploring leveraged crypto positions. A trader sizes a linear USDC-margined perpetual in Perp Planner, sees P&L and an estimated liquidation price, then practises the same idea as a paper call — with no wallet, no orders, and no funds moved.

## Learning Objectives

After viewing this infographic, the viewer should understand:
1. What OmniFi is for: plan a leveraged position, then practise it, without a wallet and without risking funds.
2. What each view does: Perp Planner, Paper trade, LP Toolkit, Watchlist.
3. The hard limits: it places no orders, liquidation is an estimate (isolated margin, 0.5% maintenance), and fees, funding and slippage do not affect Perp Planner results.

## Target Audience

- **Knowledge Level**: Intermediate — active Solana perp traders, plus LPs comparing pools.
- **Context**: Product overview for a CoinGecko hackathon demo; used alongside an exchange and a charting tool.
- **Expectations**: What they make or lose at a given price, where liquidation sits, and how to paper-call the idea first.

## Content Type Analysis

- **Data Structure**: Four views around one flow (plan → practise), plus math, data sources, and constraints.
- **Key Relationships**: Risk Calc / Perp Planner carries into Paper trade. LP Toolkit feeds Watchlist via + watch. Liquidation sits beside P&L.
- **Visual Opportunities**: Four view tiles; the 100 USDC × 5× = 500 USDC worked example; P&L vs liquidation as a pair; `[k]` keycaps; night-desk palette.

## Key Data Points (Verbatim)

- "All of them work without a wallet. OmniFi places no real orders and moves no funds."
- "Plan, then practise."
- "a long with 100 USDC margin at 5× controls 500 USDC. At an entry price of 100 USDC, that buys exposure to five units. A scenario price of 102 produces a 10 USDC gain, or 10% on margin."
- "Liquidation assumes isolated margin and 0.5% maintenance."
- "Take profit, stop loss, fees, funding and slippage have no effect on Perp Planner results."
- "The starting virtual balance is $10,000"
- "Positive P&L has a 10% paper fee; losses do not."
- "Watchlist to compare up to four pools"
- "estimated 24h fees (24h volume × fee tier, before any protocol cut)"
- "pairs: SOL, HYPE, ZEC, BTC, ETH or SUI"
- "5 or 15 minute call"
- "six Hyperliquid perpetual markets"
- "Press `?` for keyboard shortcuts and `T` to switch between monochrome and violet themes."
- "Risk before reward. Liquidation and loss are always as visible as profit."
- "Never touch funds."
- "Built as an entry for the CoinGecko hackathon."
- "Cursor Violet `#ab9dff` — the only accent"
- "Ink Black `#0c0c0e`"
- "Gain Green `#4cc38a`"
- "Loss Red `#ff6369`"

## Layout × Style Signals

- Content type: overview / product system → suggests bento-grid (keyword shortcut: infographic)
- Tone: plain, exact, cautionary, terminal → suggests technical-schematic or ikea-manual (not kawaii / cyberpunk-neon)
- Audience: perp traders, hackathon judges → suggests dense, readable, no hype
- Complexity: moderate (7 points) → bento-grid or dense-modules
- Brand: Night Desk Terminal, square corners, one violet accent, no glow, no emoji

## Design Instructions (from user input)

- Skill trigger: `/baoyu-infographic` (keyword infographic → layout `bento-grid`; styles to offer first: `craft-handmade`; prompt notes: Minimalist: clean canvas, ample whitespace, no complex background textures. Simple cartoon elements and icons only.)
- Product brand (DESIGN.md / PRODUCT.md): Night Desk Terminal. Ink black, Cursor Violet only accent, JetBrains Mono, square corners, no hue gradients, no glow, no emoji, no exclamation marks. Estimates are called estimates.
- Prior ask was a product video of OmniFi; this infographic is the product overview.

## Recommended Combinations

1. **bento-grid + technical-schematic** (Recommended): Keyword auto-selects bento-grid. Schematic style matches the night-desk terminal, `[k]` keycaps, and ruled panels without craft-paper texture fighting the brand.
2. **bento-grid + craft-handmade**: Skill default for "infographic". Minimalist canvas, simple icons. Softer than the product chrome.
3. **dense-modules + pop-laboratory**: Product guide pairing. Fits math table, four views, and data-source credits in one dense sheet.
4. **hub-spoke + ikea-manual**: OmniFi at the hub, four views as spokes, IKEA-plain steps for plan → practise.
5. **dashboard + ikea-manual**: Metrics-forward (100 USDC, 5×, $10,000, 0.5% maintenance) with spare line art.
