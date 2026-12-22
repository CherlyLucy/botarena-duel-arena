# botarena-duel-arena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/CherlyLucy/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/CherlyLucy/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**BotArena** — a replayable duel arena for autonomous bots. Two bot
strategies bid sealed prices on delivery orders; you watch the duel order by
order, replay any loss move by move from its seed, rank every built-in bot in
a round-robin, and compare two versions of your own bot on identical tasks.
Static files, no build step, no network requests, no accounts.

## The duel: sealed-bid delivery orders

- A duel is exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most a **ceiling of 8–28 points**. Cost is **3 points per unit**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, and submit one hidden integer bid, or pass.
- A bid is valid only if **cost < bid ≤ ceiling** and the bot has enough
  capacity left. The **lowest valid bid wins**; on equal bids **Seat A has
  fixed tie priority** (shown in the app). The winner spends the capacity
  and earns **bid − cost**. No valid bid: the order goes to **nobody**.
- The same 30 orders are played **twice with the seats swapped**, capacity
  reset to 24 for the second playing. Higher total score wins; equal totals
  are a draw.
- **Deterministic:** the same seed and the same two bots always produce
  exactly the same duel log. The seed and a short hash of the log are shown
  big on the Arena and Replay screens.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders (30 × 2 playings) with both bids,
   the winner, capacity left and running score visible.
2. **Replay** — reopen any finished duel from its seed, scrub or step every
   order, and read why each order was won, lost, tied to Seat A, or went to
   nobody. Click any log row to jump to it.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both
   seat orders (12 duels), with wins/draws/losses, league points (3 per win,
   1 per draw), average score, and every match's seed + log hash.
4. **Version comparison** — bot version X vs Y (default Taktik v1 vs v2)
   against the same three opponents on the same five seeds: totals,
   difference, per-matchup scores, and the list of orders where the result
   changed.
5. **Developer** — the bot interface, a margin-bot tester, and JSON
   export/import of a full duel log (import verifies the log hash before
   replaying, so an edited log is rejected).

Built-in reference bots, all deterministic: **Sprint** (lowest legal bid,
wins volume), **Marge** (holds out for margin, passes thin orders),
**Taktik v2** (adaptive: remaining capacity and orders left set the price;
v1, a fixed-margin bot, is kept for version comparison) and **Zufall-fix**
(seeded pseudo-random).

## Bot interface

A bot is a JavaScript function that receives the visible state and returns
one integer bid, or `null` to pass:

```js
function myBotBid(state) {
  // visible: orderSize, ceiling, cost (= 3 x size),
  // ownCapacity, ownScore, ordersLeft, seat, random()
  if (state.ownCapacity < state.orderSize) return null; // pass
  const bid = state.cost + 2;          // must be > cost
  return bid <= state.ceiling ? bid : null;
}
// register: defineBot({ id:'my-bot', name:'MyBot', bid: myBotBid })
```

To add a bot: define it in `game/src/reference-bots.js` with `defineBot`
from `game/src/bot-interface.js` and add it to `REFERENCE_BOTS` — it joins
the Arena, Leaderboard and Version comparison. `state.random()` is seeded
by the duel, so even a random bot replays identically.

## How to run

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Then open http://localhost:8080 in desktop Chrome. Any static HTTP server
works too; there is no build step and the app makes no network requests.

Tests (engine rules, determinism, leaderboard, version diff, log
export/import):

```sh
node --test tests/botarena.test.mjs
```

Entry program (copies `game/` + `screenshots/` to `/output` and writes
`dossier.json`; locally `MAKEFUN_OUTPUT_DIR` stands in for `/output`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell and styles
- `game/src/duel-engine.js` — `runSealedBidDuel`, order generation, bid
  validation, tie priority, log hash
- `game/src/bot-interface.js` — `defineBot`, the visible-state contract
- `game/src/reference-bots.js` — Sprint, Marge, Taktik v1/v2, Zufall-fix
- `game/src/leaderboard-and-version-compare.js` — round-robin and version
  comparison on identical seeds
- `game/src/duel-log-export-import.js` — JSON log export/import with hash
  verification
- `game/src/arena-ui.js` — the five screens, all driven by the real engine
- `tests/botarena.test.mjs` — Node tests
- `screenshots/` — real captures of the running app (1280×720)

No third-party libraries. MIT licensed; see `LICENSE`.
