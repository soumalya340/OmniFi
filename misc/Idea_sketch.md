# Cover | dump insurance on the perp you just sized

**You are about to long SOL at 10×. Liquidation sits at $X. What does it cost to cover a 15% dump, or a print through that level, over the next 7 days — and is that even insurable?**

From Perp Planner, turn the open setup into a cover quote. Insurable’s engine decides whether the risk can be written, at what premium, or which check failed. Predict’s pm-AMM is the Solana venue that can later hold the claim as YES tokens. Paper cover ships first. Live YES buys wait on an oracle.

This uses the underwriter in [`deps/insurable`](../deps/insurable) and the market engine in [`deps/pm-amm`](../deps/pm-amm) / [`deps/pred.md`](../deps/pred.md). It does not port Hedera policies, Morpho rescue, or linear depeg payouts into OmniFi.

## The sentence

**From the perp you already sized: get a priced yes/no on dump cover, or a named refusal.**

Buying cover is buying YES on “the bad thing happens.”

| Insurable | pm-AMM | What the trader holds |
|---|---|---|
| Cover amount | Number of YES tokens | Cap paid if the trigger hits |
| Premium | USDC paid for those YES tokens (price × size + 2% on the USDC leg) | What they pay now |
| Payout if trigger hits | 1 USDC per winning YES | The cover |
| Term | `end_ts` | Days the quote is good for |
| Underwriter / book | LPs, NO holders, or a bet-vault pot | Who warehouses the other side |
| Quote | Seed price (`initialPriceBps`) or live `priceFromReserves` | The two numbers on screen |

## 1. What the user sees

Start from an open Perp Planner setup: **SOL**, **long**, **10×**, **$500 margin**, live entry. Liquidation is already on screen. Cover inherits the pair, the side, and that liquidation estimate.

Default offer: cover a **15% dump** from entry, or a print through the estimated liquidation price, whichever the trader picks, for **7 days**, cap **equal to the margin**. Allow 24 hours, 7 days and 30 days. Cap is in USDC, whole dollars.

Lead with a sentence that names the trigger, the premium, and the share of cover.

> $500 of cover if SOL prints below $118.40 in the next 7 days. Premium $8 (1.6% of cover). 14 of 2,140 past 7-day windows would have paid. The trigger is not already hit (spot $139.20).

If the request fails a check, name the check and offer one alternative that passes today.

> Stopped at **price at most 25% of cover**: $180 for $500 is 36%. A 25% dump, or a 3-day term, still prices as insurance.

Illustrative ticket. These numbers serve as a test case, not a live quote.

| Field | Value |
|---|---|
| Trigger | SOL/USD, spot, below $118.40 |
| Term | 7 days |
| Cover | $500 |
| History | 14 / 2,140 windows paid; mean payout 0.65% of cover |
| Vol model | 0.9% |
| Floor | max(history, vol, 0.25%) = 0.9% |
| Loading | 1.8× (reviewed crash recipe) |
| **Model premium** | **$8 (1.6% of cover)** |
| pm-AMM YES | 2.1% on a matching market, or “no market yet · venue floor 1%” |
| Outcome | Quoted. Paper cover available. Live buy disabled until a Pyth resolver exists. |

Below the ticket: the same price map as Perp Planner, with the cover strike on it, and a histogram of past windows of this term (hits vs quiet). Changing leverage, margin, or the dump percent recomputes the strike and the quote without a wallet.

Paper cover uses the same Hyperliquid mark OmniFi already samples for paper calls. If the mark prints through the strike before the term ends, the paper policy pays the cap minus a 10% paper fee on positive P&L, matching paper trade. If it does not, the premium is the loss.

## 2. Two numbers, one decision

| Number | Source | Role |
|---|---|---|
| Model premium | Insurable engine: rolling-window backtest + vol barrier × severity + loading, then the 25% cap | Decide whether this is insurance, and the floor OmniFi will quote |
| Venue price | pm-AMM YES, if a market with the same strike and expiry exists | What it would cost to hold the claim on-chain |

Show both. If they disagree, say so. If the model is under 1% and the venue cannot seed below 1% (`initial_price_bps` is `[100, 9900]`), the venue is the floor and the ticket says that.

A live buy is out of scope for the first build. OmniFi still places no orders. The wallet continues to identify the user for paper cover, the same way it does for paper trades.

## 3. What maps onto pm-AMM

These Insurable recipes are already YES/NO questions. They are the only cover OmniFi writes.

- Crypto crash, spot, **fixed** payout: SOL, BTC or ETH below a strike by date T.
- Any other **price** trigger with one threshold, a spot reading, and a 0-or-cap payout.
- The seven checks, in order, stopping at the first failure:
  1. measurable trigger
  2. buyer does not control it
  3. loss can be valued
  4. independent reading
  5. not already triggered
  6. data to price it
  7. capacity (for paper: the virtual book; for live: pool depth at the quoted size)
- The 25% rule: if floor × loading is more than a quarter of cover, refuse and move the strike further from spot or shorten the term.

That slice is also what OmniFi’s users would ask for. Risk Calc already shows estimated liquidation. Cover is the next sentence.

## 4. What stays out of OmniFi

Leave these in `deps/insurable`. They need contracts and chains OmniFi does not run.

| Leave out | Why |
|---|---|
| Morpho `RescueRight` | Sells cbBTC on Uniswap v3 on Base. pm-AMM cannot deleverage that loan. A market on “will this wallet get liquidated?” pays after the loss. |
| Linear depeg payouts | CoverPolicy pays `notional × distance past a reference`. A pm-AMM token pays 0 or 1. A strip of strikes is a later product. |
| Reported-loss payouts | Needs an attester and a loss amount. pm-AMM resolution is a single YES/NO. |
| Average / sustained windows | CoverPolicy averages Pyth samples. pm-AMM is one outcome after `end_ts`. |
| Fully collateralized clones | Each CoverPolicy holds the whole cap at bind. A pm-AMM vault only covers outstanding winning tokens. Thin LP means the buyer cannot fill the quote. |
| Hedera path | x402, HTS policy NFTs, HCS log, ERC-8004, SaucerSwap reserve swap. |

## 5. The venue’s limits, on the ticket

pm-AMM is built for a Gaussian score that wanders toward 50%. Liquidity concentrates there and thins at the extremes:

`V(P) = L · φ(Φ⁻¹(P))`

Crash cover lives at the extremes. Insurable’s BTC example is 2 hits in 3,231 windows, about a 0.7% premium. The program cannot seed below 1%. At 1%, pool value is a small fraction of the 50% pool, so depth is thin exactly where a buyer needs size.

The dynamic form pulls liquidity as expiry nears (`L_t = L_0 √(T−t)`), which is when crash cover is most valuable. The paper also says the curve is a poor fit for one-off jumps. Depegs, liquidations and crashes are jumps.

The 2% USDC-leg fee is 2% of the *premium*, not of cover. That is acceptable. Thin tail liquidity is the constraint the UI has to name.

If you list a live market later, bootstrap depth with a commitment vault rather than assuming the curve will warehouse a $500 policy the way CoverFactory does.

Resolution is the blocker for real USDC. The market creator is the authority today. There is no Pyth path on the program. A keeper that reads Pyth after `end_ts` and calls `resolve_market` is the missing piece. Until it exists, OmniFi only quotes and paper-settles.

## 6. Architecture

Keep Insurable as the brain. Use pm-AMM as an optional venue. Do not clone CoverPolicy onto Solana.

```
Perp Planner setup
        │
        ▼
   Cover intake     pair, side, dump % or liq. strike, term, cap
        │
        ▼
   Recipe           trigger = price / SOL-BTC-ETH, spot, below, fixed payout
        │
        ▼
   Seven checks     deps/insurable/src/engine/checks.ts
        │
        ▼
   Backtest+price   deps/insurable/src/engine/backtest.ts, pricing.ts
        │
        ├──────────────► model premium, or named refusal + one alternative
        │
        └──────────────► matching pm-AMM YES, if any
        │
        ▼
   Paper cover      Hyperliquid mark, same settle rules as paper calls
        │
        ▼
   Live (later)     create or reuse binary market → USDC→YES
                    needs Pyth resolver + vault depth at the strike
```

Reuse, do not rewrite:

| Path | Use |
|---|---|
| `deps/insurable/src/engine/recipe.ts` | Flat recipe, reviewed crash recipe, `recipeId` |
| `deps/insurable/src/engine/checks.ts` | The seven checks |
| `deps/insurable/src/engine/backtest.ts` | Overlapping windows of the term, relative to today’s spot |
| `deps/insurable/src/engine/pricing.ts` | Floor, loading clamp, 25% `priceCheck`, whole-dollar rounding |
| `deps/insurable/src/data/` | Binance history, Deribit vol where it exists |
| `@pm-amm/sdk` | `fetchAllMarkets`, `priceFromReserves`, later `createMarket` / `swap` |
| OmniFi Perp Planner | Pair, leverage, margin, estimated liquidation, price map |
| OmniFi paper trade | Virtual balance, Hyperliquid marks, history, wallet identity |

Feeds OmniFi already quotes: SOL, BTC, ETH (and the other Perp Planner assets once a history series exists). Point the recipe catalog at those, not at Hedera Pyth ids, for the paper path. Live settlement, when it exists, maps each asset onto the matching Pyth price id.

## 7. Defaults and copy

| Control | Default | Bounds |
|---|---|---|
| Strike mode | 15% dump from entry | 5%, 10%, 15%, 25%, or “liquidation estimate” |
| Term | 7 days | 1, 7, 30 days |
| Cap | Margin (whole USD) | $10 .. $10,000 for paper |
| Side | Cover the loss direction of the open setup | Long → below; short → above |
| Loading | 1.8× for the reviewed crash recipe | Code clamp 1.2–3.0×; ≥1.5× if composed |

Voice stays OmniFi: plain, exact, cautionary. Call the liquidation figure an estimate. Name the data source on the ticket (Binance history, Deribit vol, pm-AMM YES). No hype. Estimates are estimates.

Keyboard: from Perp Planner, **C** opens Cover on the current setup, the way paper call already carries pair and side.

## 8. Build sequence and acceptance checks

1. **Intake on the open setup.** From Perp Planner, Cover reads pair, side, entry, margin and estimated liquidation. Changing dump percent moves the strike on the existing price map. Reject a strike already through today’s spot (check 5). Test: SOL long, entry 139.20, 15% dump → strike 118.32, rounded the same way the ticket prints it.

2. **Seven checks, then a ticket.** Wire `checks.ts` and `pricing.ts` behind a server route. A request with no public number stops at measurable trigger. A strike already through spot stops at not already triggered. A 1-day 5% dump that prices above 25% of cover stops at the price check and offers a further strike or a shorter term. Test the 25% rule with the cases in `deps/insurable/test/pricing.test.ts`.

3. **Backtest on the same series the ticket cites.** For each asset, overlapping windows of the chosen term over the history OmniFi can fetch. Price-level triggers are relative to today’s spot, so a 2022 regime does not price today’s 15% dump. Show hits / windows and mean payout. A window that never printed through the relative strike pays 0.

4. **Two prices.** Model premium always. pm-AMM YES when a market with the same asset, strike (within 1%) and expiry (within 1 day) exists; otherwise “no market yet · venue floor 1%”. Never silently replace the model with the venue.

5. **Paper cover.** Same $10,000 virtual balance as paper trade, same Hyperliquid mark, same history tab. Opening a paper policy reserves the premium. It pays the cap if a sampled mark prints through the strike before `end_ts`, else the premium is spent. Positive P&L takes the 10% paper fee. No wallet signature, no on-chain swap.

6. **Hackathon demo.** Size a SOL 10× long in Perp Planner. Open Cover. Show the $500 / 7-day / 15% ticket, the named refusal when the dump is moved to 5%, then buy paper cover. Leave live YES and Morpho rescue off the demo.

The **first milestone** is the quote on the open perp: a ticket or a named refusal, with the strike on the price map, and paper settlement. Live pm-AMM fills and a Pyth resolver are a second milestone, after the product is allowed to move funds.

## 9. Product constraints this has to keep

From [`PRODUCT.md`](../PRODUCT.md):

- Read-only for milestone 1: no orders, no signing, wallet only identifies the user for paper cover.
- Plan and practise stay one flow: a setup sized in Perp Planner carries into Cover the way it already carries into a paper call.
- Risk before reward: liquidation and the premium stay as visible as the cap.
- Every figure names its source, its assumptions and what it excludes (fees on a live fill, funding, slippage, thin YES depth).
- Demo-able without a wallet.

When live fills exist, treat that as an explicit product change, not a silent extra button. Seed with a commitment vault if you need depth at the strike. Do not present pm-AMM as a general insurance AMM.
