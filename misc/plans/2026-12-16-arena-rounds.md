# Arena Rounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename Paper trade to Arena and add a Rounds mode that paper-trades live 5/15-minute up/down markets from Polymarket, served through Jupiter's prediction API. Each round is priced and settled by the real market.

**Architecture:** A server proxy (`server/rounds.js`) normalizes Jupiter's `/prediction/v1` responses into a small Round shape, with a 5 s cache. Pure state logic (`src/rounds.js`) opens and settles round calls inside the existing paper state (`{ balance, calls }`), so storage, wallet sync and stats are reused. A new `src/Rounds.jsx` panel is reached from a Rounds tab in the Arena lobby.

**Tech Stack:** React 19, Vite 7 middleware plus Vercel `api/*` handlers, `node:test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-16-arena-rounds-design.md`

## Global Constraints

- Upstream base: `https://api.jup.ag/prediction/v1`. Send `x-api-key: <JUPITER_API_KEY>` only when that env var is set.
- Live list: `GET /events?provider=polymarket&category=crypto&filter=live&includeMarkets=true&start=<n>&end=<n+20>`. Follow `pagination.hasNext`, up to 5 pages.
- Event fields used: `eventId`, `tags` (contains `"5m"` or `"15m"`), `beginAt` (string, unix seconds = round start), `metadata.title` (`"<Name> Up or Down - …"`), `markets[]`.
- Market fields used: `marketId`, `title` (`"Up"` / `"Down"`), `status` (`"open"` | `"closed"` | `"cancelled"`), `result` (`null` | `"yes"` | `"no"`), `closeTime` (unix seconds = round end), `pricing.buyYesPriceUsd` and `pricing.sellYesPriceUsd` (micro-USD: 1,000,000 = $1).
- Single market: `GET /markets/{marketId}`, which returns the same market fields.
- Assets: OmniFi `TOKENS` entries whose `name` has rounds, matched by title prefix `"${name} Up or Down"`. In practice that's BTC (Bitcoin), ETH (Ethereum), SOL (Solana) and HYPE (Hyperliquid).
- Paper fill at the chosen side's `buyYesPriceUsd / 1e6`. A fill is allowed only for prices from 0.01 to 0.99. Stake ≥ $1 and ≤ balance. contracts = stake / price.
- A win pays contracts × $1. A loss pays $0. There's no OmniFi fee on rounds.
- The URL hash stays `#strategies`. Rounds lives at `#strategies/rounds`. The nav label is `[A] Arena`, and `P` still routes there.
- Copy: the section title is "Arena". Rounds copy names the source as "Polymarket via Jupiter" and says that paper rounds place no orders.

## Review Focus

1. **A round resolves late, or never resolves** (Polymarket can take minutes). The call stays open showing "awaiting result", and the balance is untouched until a result arrives. It's never auto-lost. Pinned in Task 2.
2. **A stake is placed at the last second, or when the price is 0¢ or 100¢.** It's refused with a message. Pinned in Task 2.
3. **Existing saved leveraged calls have no `kind` field.** They still settle exactly as before, and round calls are never touched by `settlePaperCalls`. Pinned in Task 2.
4. **Jupiter returns 429 or is down.** The API answers 503/502 with a generic message and no upstream details, and the Rounds panel says "unavailable" while Calls keeps working. Pinned in Task 1.
5. **A wallet-synced state that contains round calls** passes the server's existing `validState`. Pinned in Task 2, in `server/paperTrades.test.js`.

Unverified upstream detail: which `result` value a resolved Up market reports when Up wins. Settlement treats Up as the winner if Up's result is `"yes"` **or** Down's is `"no"`. Check one live settled round during Task 3's manual check.

---

### Task 1: Rounds API proxy

**Files:**
- Create: `server/rounds.js`, `server/rounds.test.js`, `api/rounds.js`
- Modify: `vite.config.js` (import `roundsResponse`, add `'/api/rounds'` to the handler chain, add `'JUPITER_'` to the `loadEnv` prefixes)

**Interfaces:**
- Produces:
  - `type RoundSide = { marketId: string, buy: number|null, sell: number|null }` (dollars)
  - `type Round = { eventId: string, asset: string, minutes: 5|15, title: string, startsAt: number /*ms*/, endsAt: number /*ms*/, open: boolean, up: RoundSide, down: RoundSide }`
  - `normalizeRound(event): Round | null`. Returns null when the title prefix matches no token, the tags have neither 5m nor 15m, or there's no Up or no Down market. `open` = both markets have `status === 'open'`.
  - `roundsResponse(requestUrl: string, env = process.env, fetchImpl = fetch): Promise<Response>`
    - `GET /api/rounds?asset=BTC&minutes=5` → `200 { round: Round | null }`. When several events match, pick the one with the earliest `endsAt` that is still in the future.
    - `GET /api/rounds?markets=ID1,ID2` (1–2 ids, each matching `/^POLY-\d+-\d+$/`) → `200 { markets: [{ marketId, status, result }] }`
    - Bad params → 400. Upstream 429 → `503 { error: 'Prediction markets are busy. Try again shortly.' }`. Any other failure → `502 { error: 'Prediction markets are unavailable.' }`.
    - Identical request URLs share one upstream call and a 5 s cache (same pattern as `server/perps.js`).
  - `api/rounds.js` is a Vercel handler that mirrors `api/perps.js`.

- [ ] **Step 1: Write failing tests in `server/rounds.test.js`**

Build fixtures from the real shape (copy the field names in Global Constraints). Name the tests and assert as follows:
- `normalizeRound maps a Bitcoin 5m event`: event with title `"Bitcoin Up or Down - December 15, 3:15PM-3:20PM ET"`, tags `['crypto','5m']`, `beginAt: '1797365700'`, markets Up (`buyYesPriceUsd: 760000`, `sellYesPriceUsd: 750000`, `closeTime: 1797366000`, status open) and Down (`250000`/`240000`). Expect `{ asset: 'BTC', minutes: 5, startsAt: 1797365700000, endsAt: 1797366000000, open: true, up: { buy: 0.76, sell: 0.75 }, down: { buy: 0.25, sell: 0.24 } }` (plus the ids).
- `normalizeRound rejects unknown assets and missing sides`: `"BNB Up or Down …"` → null. An event with only the Up market → null. Tags `['crypto','1h']` → null.
- `asset query pages through live events and picks the soonest open round`: page 1 has `hasNext: true` and a non-matching event, page 2 holds two BTC 5m rounds ending at t+60 s and t+360 s. Expect the t+60 s one. Assert the request URL has `provider=polymarket`, `filter=live` and `includeMarkets=true`, and that `x-api-key` is sent only when `JUPITER_API_KEY` is set.
- `markets query returns status and result per id`
- `bad params are rejected`: `asset=DOGE`, `minutes=10`, `markets=abc`, and three ids → all 400.
- `upstream errors are sanitized`: a 429 upstream → 503 with the busy message. A thrown `Error('secret')` → 502, and the body doesn't match `/secret/`.
- `identical requests share one upstream call`: two parallel calls → fetch called once.

- [ ] **Step 2: Run and confirm failure**

Run: `node --test server/rounds.test.js`
Expected: FAIL (`Cannot find module './rounds.js'`).

- [ ] **Step 3: Implement `server/rounds.js`, `api/rounds.js` and the `vite.config.js` wiring**

Import `TOKENS` from `../src/tokens.js` as `server/perps.js` does. Convert prices with `Number(x) / 1e6`, giving `null` when the value isn't finite or is ≤ 0.

- [ ] **Step 4: Run the tests to confirm they pass**

Run: `node --test server/rounds.test.js`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add server/rounds.js server/rounds.test.js api/rounds.js vite.config.js
git commit -m "Add Jupiter prediction rounds API proxy"
```

---

### Task 2: Round call state logic

**Files:**
- Create: `src/rounds.js`, `src/rounds.test.js`
- Modify: `src/paperTrade.js` (`settlePaperCalls`: return round calls untouched), `src/paperTrade.test.js`, `server/paperTrades.test.js`

**Interfaces:**
- Consumes: `Round` from Task 1 (as JSON from `/api/rounds`).
- Produces:
  - `type RoundCall = { id, kind: 'round', asset, minutes, direction: 'up'|'down', margin /*stake*/, price, contracts, eventId, upMarketId, downMarketId, openedAt, expiresAt /*= round.endsAt*/, status: 'open'|'settled', settledAt?, pnl?, winner?: 'up'|'down', reason?: 'round result' }`
  - `roundRefusal(state, round, direction, stake, now): string | null`. Returns null when allowed, otherwise the user-facing message:
    - no round or `!round.open` → `'No open round right now.'`
    - `now >= round.endsAt` → `'This round has ended. Wait for the next one.'`
    - side price null or outside 0.01–0.99 → `'This side has no tradable price right now.'`
    - stake not finite, below 1, or above balance → `'Stake must be between $1 and your available paper balance.'`
  - `openRound(state, round, direction, stake, now = Date.now()): state`. Returns `state` unchanged when `roundRefusal` gives a message. Otherwise it deducts the stake and prepends a RoundCall (id built like `openPaperCall`'s).
  - `roundsAwaitingResult(calls, now): RoundCall[]`. Open round calls with `now >= expiresAt`.
  - `settleRounds(state, results /* { [marketId]: { status, result } } */, now = Date.now()): state`. Up wins if `results[up].result === 'yes' || results[down].result === 'no'`. Down wins if the mirror holds. Otherwise the call is left open. A winning call adds `contracts` to the balance with `pnl = contracts - margin`. A losing call has `pnl = -margin`. Returns the same `state` object when nothing changed.

- [ ] **Step 1: Write failing tests**

In `src/rounds.test.js`, with `round = { eventId:'POLY-1', asset:'BTC', minutes:5, startsAt: 0, endsAt: 300_000, open:true, up:{marketId:'POLY-7-0', buy:0.5, sell:0.49}, down:{marketId:'POLY-7-1', buy:0.52, sell:0.5} }` and `state = { balance: 100, calls: [] }`:
- `opening a $25 up stake at 50¢ buys 50 contracts`: balance 75, call `{ kind:'round', direction:'up', margin:25, price:0.5, contracts:50, expiresAt:300_000, status:'open' }`.
- `refusals name the reason`: each of the four messages above. Cases: `open:false`; `now = 300_000`; `up.buy = 1`; `stake 0.5` and `stake 101`. For each, `openRound` returns the same state object.
- `an up win pays contracts`: settle with `{ 'POLY-7-0': {result:'yes'}, 'POLY-7-1': {result:'no'} }` → balance 125, `pnl 25`, `winner 'up'`, `reason 'round result'`.
- `a down loss for an up call`: Down result `'yes'` only → balance 75, `pnl -25`.
- `no result keeps the call open and the balance untouched`: results with `result: null`, or missing entirely → returns the same state object.
- `roundsAwaitingResult lists only ended open round calls`.

In `src/paperTrade.test.js`:
- `settlePaperCalls leaves round calls alone`: a state holding one open RoundCall and one leveraged call with a fresh quote past its timer. The leveraged call settles, and the round call is deep-equal to before.

In `server/paperTrades.test.js`:
- `validState accepts round calls`: export `validState`, or test it through `paperTradesResponse` the same way the existing tests do. A state holding open and settled RoundCalls is valid.

- [ ] **Step 2: Run and confirm failure**

Run: `node --test src/rounds.test.js src/paperTrade.test.js server/paperTrades.test.js`
Expected: FAIL on the new tests only.

- [ ] **Step 3: Implement `src/rounds.js` and the `settlePaperCalls` guard** (`if (call.status !== 'open' || call.kind === 'round') return call;`)

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/rounds.js src/rounds.test.js src/paperTrade.js src/paperTrade.test.js server/paperTrades.js server/paperTrades.test.js
git commit -m "Add paper round call open and settle logic"
```

---

### Task 3: Arena rename and Rounds UI

**Files:**
- Create: `src/Rounds.jsx`
- Modify: `src/Strategies.jsx` (title "Arena", lobby tab "Rounds" at `#strategies/rounds`, render `<Rounds>`, settlement polling, round rows in `TradeHistory`), `src/App.jsx` (views label `'Arena'`, nav `[A] Arena`, route key `A` → `'strategies'` and `P` kept), `src/render.test.js`, `src/styles.css` or `src/terminal.css` only if new classes are needed

**Interfaces:**
- Consumes: `/api/rounds` (Task 1), plus `openRound`, `roundRefusal`, `roundsAwaitingResult` and `settleRounds` (Task 2).
- Produces: `Rounds({ paper, setPaper, now, ready })`, a default export. `ready` is Strategies' `!!syncReady`.

Behavior:
- **Panel layout:** an asset chip row (BTC ETH SOL HYPE), a 5 min / 15 min chip row, then the live round. The round shows its title, a countdown to `endsAt` (reuse the `remaining` formatter), and UP and DOWN buttons with the buy price in ¢. Below that are a stake input with $10 / $25 / $100 presets, the payout line ("pays $X if UP" = stake / price), and a list of open round calls with "awaiting result" once `now >= expiresAt`.
- **Polling:** poll `/api/rounds?asset=&minutes=` every 5 s while the panel is visible. When `round === null`, show "No live {asset} {n}m round right now." When fetching fails, show "Prediction markets unavailable" and the API's error text.
- **Settlement polling lives in `Strategies`,** so rounds settle on any Arena screen. Every 15 s, for each `roundsAwaitingResult` call, fetch `/api/rounds?markets=up,down`, then `setPaper(prev => settleRounds(prev, results, Date.now()))`.
- **Lobby tabs** become `Assets | Rounds | History`. `#strategies/rounds` renders the Rounds panel inside the lobby layout, not the asset arena.
- **History:** a round row shows `{asset} {minutes}m round`, `↑ up` / `↓ down`, the stake under "margin", "—" for leverage, `{price×100}¢` for entry, `won`/`lost` for exit, then P&L and result "· round result". The note under the table adds: "Rounds have no OmniFi fee."
- **Source note under the panel:** "Polymarket rounds via Jupiter · prices refresh every 5 seconds · paper rounds place no orders".

- [ ] **Step 1: Extend `src/render.test.js` (failing)**

- Assert that the nav renders `Arena` and no longer renders `>Paper trade<`.
- With `location.hash = '#strategies'`, assert `href="#strategies/rounds"`.
- Add a settled round call to the `paperHistory` fixture: `{ id:'round1', kind:'round', asset:'BTC', minutes:5, direction:'up', margin:25, price:0.5, contracts:50, status:'settled', pnl:25, winner:'up', reason:'round result', openedAt:1730200000000, settledAt:1730200300000, expiresAt:1730200300000 }`. On `#strategies/history`, assert the HTML matches `/BTC 5m round/` and `/50¢/`.
- With `location.hash = '#strategies/rounds'`, assert the HTML matches `/Polymarket rounds via Jupiter/` and contains the `BTC` / `5 min` chips. SSR renders before any fetch, so no network is needed.

- [ ] **Step 2: Run and confirm failure**

Run: `node --test src/render.test.js`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement `src/Rounds.jsx` and the edits to `Strategies.jsx` and `App.jsx`**

- [ ] **Step 4: Run the full suite**

Run: `npm test`
Expected: all PASS.

- [ ] **Step 5: Manual check against live data**

Run `npm run dev`, open `#strategies/rounds`, choose BTC 5 min, and stake $25 UP. Confirm the price and countdown match the live round. Wait for the round to end and confirm it settles within about a minute of Polymarket resolving. Record which `result` value the winning market reported. If it contradicts the Task 2 rule, fix `settleRounds` and its test.

- [ ] **Step 6: Commit**

```bash
git add src/Rounds.jsx src/Strategies.jsx src/App.jsx src/render.test.js src/styles.css src/terminal.css
git commit -m "Rename Paper trade to Arena and add live prediction Rounds"
```
