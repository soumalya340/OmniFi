# Arena: paper prediction rounds (short design)

## Intent
Add Solana prediction markets to OmniFi so that a trader can practise them before risking money. Paper trade gains a **Rounds** mode that is priced and settled by live 5- and 15-minute up/down markets, Polymarket's rounds served through Jupiter's prediction API. The section is renamed **Arena**. A real-money toggle comes later, and paper results should match what real money would have done.

## Goals
- A Calls | Rounds switch inside Arena. Calls is the existing leveraged paper calls, unchanged.
- Rounds shows the live round for the chosen asset (BTC, ETH, SOL or HYPE) and length (5m or 15m), with its UP and DOWN prices and a countdown.
- You stake from the same $10,000 paper balance. Contracts = stake / side price, and each contract pays $1 if the side wins.
- The round settles from the market's own result (Chainlink TWAP at the end ≥ at the start → Up).
- History and stats include rounds.

## Non-goals (for now)
- No real-money orders and no wallet signing. The 5m real toggle is a later step.
- No LP Toolkit changes (hedging and earning on idle cash are parked).
- No pm-AMM integration.

## Anti-goals
- Paper outcomes that differ from Jupiter's real outcome for the same round.
- Breaking existing Calls, saved paper state or wallet sync.

## Constraints
- Source: `https://api.jup.ag/prediction/v1` (beta). Jupiter's own Forecast rounds (`provider=bisonfi`) were checked on 2026-12-15 and are dormant (three stale BTC 15m rounds stuck "resolving", no prices), so they're not used.
- Live rounds come from `GET /events?provider=polymarket&category=crypto&filter=live&includeMarkets=true` (paged by `start`/`end`, `pagination.hasNext`). Each event is titled "<Name> Up or Down - …", has `tags` containing `5m` or `15m`, `beginAt` (round start, unix seconds as a string) and two markets: `title` "Up" and "Down". Each market has `marketId`, `closeTime` (round end, unix seconds), `status`, `result` (null until resolved, then "yes"/"no") and `pricing.buyYesPriceUsd`/`sellYesPriceUsd` in micro-USD (1,000,000 = $1).
- Assets offered are OmniFi's tokens that have rounds: BTC, ETH, SOL, HYPE (matched by `tokens.js` name: Bitcoin, Ethereum, Solana, Hyperliquid).
- `x-api-key` is sent when `JUPITER_API_KEY` is set. Without it, the keyless tier (0.5 req/s) is used, which the server cache keeps us under for a demo.
- CoinGecko data must stay visible and credited (hackathon constraint).

## Approaches
1. **Server proxy (chosen):** a new `server/rounds.js` plus `api/rounds.js`, wired into `vite.config.js` like the other `/api/*` handlers. The server keeps the key in `JUPITER_API_KEY`, caches for a few seconds, and returns a small normalized shape.
2. Browser calls Jupiter directly: this would expose the key and hit rate limits. Rejected.
3. Simulate rounds from the Hyperliquid BTC price with no Jupiter data: odds would not match the real market. Rejected.

## Decided
- The section is named **Arena** in the nav and title. Calls stays as is.
- Rounds covers BTC, ETH, SOL and HYPE. Assets with no live round show "no live round".
- There's no OmniFi fee on rounds, because Jupiter's price already includes its spread.
- Rounds use the same balance and stored state as Calls.

## My calls (correct me if wrong)
- The URL hash stays `#strategies` so existing shared links keep working. Only the label changes.
- A round is stored in the same `calls` list with `kind: 'round'`. The stake is stored as `margin`, so the server's existing sync validation and `paperStats` accept it unchanged. Leveraged-call settlement skips round calls.
- The nav reads "[A] Arena". The old P shortcut still works.
- The minimum stake is $1 and the maximum is the balance. A stake is accepted only while the round's markets are `open` and now < round end (`closeTime`). Staking mid-round is allowed, at the current price.
- If Jupiter is unreachable or rate-limited, or there is no live round, Rounds shows that state, and Calls still works.
- Fills are paper-filled at `buyYesPriceUsd` of the chosen side, and only for prices from 1¢ to 99¢.
- Settlement: after the round ends, poll both markets until one has a result. Up wins if the Up market's result is "yes" (or the Down market's is "no"). The winner gets contracts × $1, the loser $0.

## Left to the builder
- Exact response normalization and cache TTL.
- Layout details inside the existing terminal panel style.
