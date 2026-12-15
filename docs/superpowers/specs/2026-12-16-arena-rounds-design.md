# Arena: paper prediction rounds (short design)

## Intent
Add Solana prediction markets to OmniFi so that a trader can practise them before risking money. Paper trade gains a **Rounds** mode that is priced and settled by Jupiter's live 5- and 15-minute BTC up/down markets. The section is renamed **Arena**. A real-money toggle comes later, and paper results should match what real money would have done.

## Goals
- A Calls | Rounds switch inside Arena. Calls is the existing leveraged paper calls, unchanged.
- Rounds shows the live Jupiter BTC round (5m or 15m) with its UP and DOWN prices, a countdown and the open price.
- You stake from the same $10,000 paper balance. Contracts = stake / side price, and each contract pays $1 if the side wins.
- The round settles from Jupiter's own result for that market.
- History and stats include rounds.

## Non-goals (for now)
- No real-money orders and no wallet signing. The 5m real toggle is a later step.
- No LP Toolkit changes (hedging and earning on idle cash are parked).
- No pm-AMM integration.

## Anti-goals
- Paper outcomes that differ from Jupiter's real outcome for the same round.
- Breaking existing Calls, saved paper state or wallet sync.

## Constraints
- Jupiter offers short rounds only for BTC, on mainnet, through `https://api.jup.ag/prediction/v1`, which is in beta. Rounds are found with `provider=bisonfi`, `category=crypto`, tag `5m`/`15m` and `filter=live`. Check the `tag` vs `tags` parameter name against the OpenAPI spec.
- An API key is needed (`x-api-key`). The keyless tier allows only 0.5 req/s.
- CoinGecko data must stay visible and credited (hackathon constraint).

## Approaches
1. **Server proxy (chosen):** a new `server/jupRounds.js` plus `api/jup-rounds.js`, wired into `vite.config.js` like the other `/api/*` handlers. The server keeps the key in `JUPITER_API_KEY`, caches for a few seconds, and returns a small normalized shape.
2. Browser calls Jupiter directly: this would expose the key and hit rate limits. Rejected.
3. Simulate rounds from the Hyperliquid BTC price with no Jupiter data: odds would not match the real market. Rejected.

## Decided
- The section is named **Arena** in the nav and title. Calls stays as is.
- Rounds is BTC only, and the screen says so.
- There's no OmniFi fee on rounds, because Jupiter's price already includes its spread.
- Rounds use the same balance and stored state as Calls.

## My calls (correct me if wrong)
- The URL hash stays `#strategies` so existing shared links keep working. Only the label changes.
- A round is stored in the same `calls` list with `kind: 'round'` (marketId, side, price paid, contracts, closeTime). The server's paper-trade sync validation (`server/paperTrades.js`) is extended to accept it.
- The minimum stake is $1 and the maximum is the balance. A stake is accepted only while the round is open (`openTime` ≤ now < `closeTime`).
- If Jupiter is unreachable, the key is missing, or there is no live round, Rounds shows that state, and Calls still works.
- Settlement: after `closeTime`, poll the market until it has a result. Winner gets contracts × $1, loser gets $0.

## Left to the builder
- Exact response normalization and cache TTL.
- Layout details inside the existing terminal panel style.
