# Web game engine

`engine.js` ports the standard table (`52_holdout`) from [`AuctionRules`](../../../Sources/AuctionRules) and [`AuctionBots`](../../../Sources/AuctionBots). The game contract remains [`RULES-v2.zh.md`](../../../design/RULES-v2.zh.md); this file describes the JS interface. `RULES_VERSION` is `2`, `RANDOM_ALGORITHM` is `xoshiro256**+splitmix64-streams/1`, and `CONFIG_ID` is `52_holdout`.

## Start and play

Load `<script src="js/engine.js"></script>` and use `window.SA.engine`, or use `const engine = require('./js/engine.js')` from Node (relative to `prototype/web`). No dependencies or build step. The script uses BigInt and modern JavaScript syntax.

```js
const session = SA.engine.newGame({ seed: '18446744073709551615', humanSeat: 0 });
render(session.view, session.events); // Initial events include the day 1 forecast and sealed bot bids.
const { view, eventCount } = session;
// Capture the count with the rendered view if the handler may run later.
const delta = session.submit({ type: 'bid', amount: Math.min(3, view.cash) }, eventCount);
// Animate delta in order; the session now holds the next input point or the result.
render(session.view, delta);
```

- `newGame({ seed, humanSeat = 0, gameID = 0 })` starts day 1 and advances through all pending computer inputs. Seats are `0..3`. The three remaining seats in ascending numeric order are careful, future and gambler. `seed` is required; it and `gameID` accept a `bigint`, decimal string, or nonnegative safe integer, restricted to UInt64. Use a string or BigInt above `Number.MAX_SAFE_INTEGER`. `gameID` is a caller-chosen label and does not affect play.
- `session.view` is a read-only snapshot for the human seat. `session.events` is a fresh array of read-only public events already emitted, including the opening batch; `session.eventCount` is its length. Render intermediate screens or a replay from events: a single submit may settle a night, start another day, or finish several bot-only days.
- `session.waitingForHuman` is `true` exactly when the engine needs input from the human. Once the human is eliminated it immediately resolves the remaining game; no further submit, timer, or retry is required. `session.result` is `null` until finished, then `{ winner, day, allDown, decidedBy }`. On an all-down night the winner is eliminated too; `decidedBy` is `life`, `satisfiedTonight`, `tomorrowStock`, or `seatOrder`. Otherwise `decidedBy` is `null`.
- `session.submit(action[, expectedEventCount])` returns **only** the new public events, including bot responses and automatic steps. It throws a `RuleError` with a `.code` on invalid input (e.g. `invalidBid`, `bidExceedsCash`, `wrongPhase`, `lotAlreadyTaken`, `notShortTonight`, `gameOver`), with no change to state or log. An explicit count rejects stale input with `staleCommand`; the count is local to the session, so an old handler must retain its old session instance as well. Omitting the count submits against the current state.

| Phase | Action | Input |
| --- | --- | --- |
| `bidding` | `{ type: 'bid', amount }` | Integer in `0..view.cash`; `0` means not bidding |
| `bidding` | `{ type: 'skipBid' }` | Alias for a zero bid |
| `picking` | `{ type: 'pick', lot }` | Zero-based index in `view.availableLots` |
| `market` | `{ type: 'buy', kind }` | One unit of a missing kind; costs `view.shopPrice` |
| `market` | `{ type: 'passMarket' }` | Skip this night's purchase |

### Human view and visibility

```text
seat, day, phase, cash, life, stock,
needToday, needTomorrow, lots, availableLots, shopPrice,
aliveCount, seatOrder, ownBid, weatherDecks, missingTonight
```

Resource indices are `0` water, `1` food, `2` fuel, including in `stock`, demands, and `lots[i].units`. `lots` retains the full day's offer; `availableLots` is empty once picking is over. `ownBid` is `null` when not submitted. `seatOrder` and `aliveCount` refer to seats at the **start of the displayed day**, including on `finished`; apply `playerEliminated` events for post-night standings. Each weather deck has `{ firstDay, cards, bad, remainingCards, remainingBad }`; tomorrow's forecast already counts as shown.

The web mock folds only these public events into its table state ([`table.js`](table.js)) and reads `view` for phase, available lots and the input point; it never needs the sealed bids or later weather. The view contains no other seat's private state or sealed bid. The only weather cards available to the UI are in forecast events: today's and tomorrow's, never a later day until announced. A bid can be known to have been placed (`bidSealed` carries only a seat); its amount becomes public only at `bidsRevealed`. This is a local presentation boundary, not multiplayer secrecy: anyone with the seed and rules can replay or compute future draws.

### Public events

Events are ordered and tagged by `type`. Field names follow Swift except for the flat tag and the named `report` / `result` payloads. Weather cards are `{ hazard: kindOrNull, hard }`.

| `type` | Other fields |
| --- | --- |
| `gameStarted` | `gameID` (decimal string), `rulesVersion`, `configID`, `seatRing`, `openingDeck`, `secondDeck` (each `{ firstDay, cards, bad }`) |
| `dayStarted` | `day`, `seatOrder` |
| `incomePaid` | `seat`, `amount`, `cashAfter` |
| `forecast` | `day`, `today`, `needToday`, `tomorrow`, `needTomorrow` |
| `lotsOffered` | `day`, `lots` (each `{ units }`) |
| `bidSealed` | `seat` |
| `bidsRevealed` | `bids` (each `{ seat, amount }`), `pickOrder` |
| `lotPicked` | `seat`, `lot`, `units`, `paid`, `cashAfter` |
| `lotsDiscarded` | `lots` (indices) |
| `marketBought` | `seat`, `kind`, `price`, `cashAfter` |
| `marketPassed` | `seat`, `automatic` (`null`, `notShort`, `cannotAfford`, or `notShortAndCannotAfford`) |
| `nightSettled` | `report`: `seat`, `need`, `usedByKind`, `shortageByKind`, `discardedByKind`, `satisfied`, `shortage`, `lifeAfter`, `stockAfter`, `discarded` |
| `playerEliminated` | `seat`, `day` |
| `allDownWinner` | `seat`, `day`, `decidedBy` |
| `gameEnded` | `result` (same shape as `session.result`) |

The Node export also has `simulate({ seed, strategy, seating = 'survivors' })` for offline tooling: `strategy` is `adaptive`, `b0`, `b1`, `b3`, `b5`, or `b8` (seat 0); `seating` is `survivors` or `fixed4`. It returns `{ events, trace }` with the complete simulation data, including private random draws and future weather. **Not a UI API**; it is not exported on `SA.engine`. The JS session does not implement Swift save/restore or arbitrary custom rule configs.

## Verification

With Node 22+ (tested on Node 26.12.1), no Swift or packages required:

```sh
cd prototype/web
node tools/engine-parity.mjs
```

The default fixture is the first eight games per strategy, extracted verbatim from the Swift survivor export (`510000..510007`), 385,373 bytes. The second fixture records three independent scripted-human event hashes generated by `tools/engine-reference.swift`, including two nonzero human seats and `UInt64.max`. The checker also pins all five `GoldenGameTests.swift` event hashes. The checker compares the Swift JSON trace schema field by field, including `rollBits` losslessly, and reports seed, strategy and path for differences. It never injects Swift random values into JS. `GameTrace` does not record every pick or event separately; the golden hashes cover those details for the pinned games.

From the repository root to verify all 3,000 games (`510000..510499` for each strategy):

```sh
swift run -c release AuctionSim --games 500 --seating survivor --export-trace "${TMPDIR}/survivor.jsonl"
node prototype/web/tools/engine-parity.mjs --full "${TMPDIR}/survivor.jsonl"
```

If SwiftPM cannot write its manifest/module caches in a sandbox, compile the same sources directly (commands used on macOS arm64, Swift 6.4):

```sh
build=$(mktemp -d "${TMPDIR%/}/auction-build.XXXXXX")
swiftc -O -swift-version 6 -module-cache-path "$build/cache" \
  -emit-library -static -emit-module -module-name AuctionRules \
  Sources/AuctionRules/*.swift -o "$build/libAuctionRules.a"
swiftc -O -swift-version 6 -module-cache-path "$build/cache" \
  -emit-library -static -emit-module -module-name AuctionBots \
  -I "$build" Sources/AuctionBots/*.swift -o "$build/libAuctionBots.a"
swiftc -O -swift-version 6 -module-cache-path "$build/cache" \
  -I "$build" -L "$build" -lAuctionBots -lAuctionRules \
  Sources/AuctionSim/main.swift -o "$build/AuctionSim"
"$build/AuctionSim" --games 500 --seating survivor --export-trace "${TMPDIR}/survivor.jsonl"
node prototype/web/tools/engine-parity.mjs --full "${TMPDIR}/survivor.jsonl"

# To regenerate the extra human-game fixture:
swiftc -O -swift-version 6 -parse-as-library -module-cache-path "$build/cache" \
  -I "$build" -L "$build" -lAuctionBots -lAuctionRules \
  prototype/web/tools/engine-reference.swift -o "$build/EngineReference"
"$build/EngineReference" > prototype/web/tools/fixtures/scripted-events.jsonl
```

Observed: 3,000 survivor games / 44,751 days, **0 differences**; offline sample 48 games / 743 days, **0 differences**; all eight full event hashes match. Two separate mutations in disposable copies of `engine.js` were rejected by the default offline check (exit 1): advancing the head only once instead of skipping dead seats yielded 1,909 field differences (e.g. adaptive seed 510000, day 12 seat order); treating day 18 as an early duel (`day <= HARD_DAY`) yielded 217 differences, including `trace.days[17].lots` in adaptive seed 510001. Neither mutation is present in the source.
