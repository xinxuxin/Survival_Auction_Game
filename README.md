# Survival Auction v2

A four-player survival auction (you against three computer players), being rebuilt as an
iPhone game. This repository currently holds the shared Swift rules package, the computer
opponents, a command-line simulator and the tests. The iOS interface comes next.

The final rules are in [`design/RULES-v2.zh.md`](design/RULES-v2.zh.md) (Chinese). The
Python analysis simulator they were tuned with is in `design/reference/`.

## How to play (the six rules)

1. **Same start.** Four players, each with 18 coins, 5 life and one unit each of water,
   food and fuel. Every morning each living player receives 7 coins.
2. **Two-day forecast.** Every day shows tonight's and tomorrow night's needs. Normally
   one unit of each kind; bad weather adds one unit of one kind. From day 18 every night
   needs 5 units and it only gets harder.
3. **One sealed bid for supply packs.** There is one pack per living player; each holds
   one unit of two kinds and one random pack holds one extra. In a two-player duel there
   are two packs of 4 units (3 units from day 18). Everyone secretly bids a whole number
   (0 = pass). The highest bid picks first; you only pay your bid when you take a pack.
4. **The market is for emergencies.** After the auction each player may spend 5 coins on
   one unit of a kind that is short tonight. It is used up the same night.
5. **Each missing unit costs one life.** Everybody settles at night at the same time. At
   most 2 units of each kind are kept overnight. At 0 life or less you are out.
6. **Last one standing wins.** If everybody left goes down on the same night, the winner
   is decided by remaining life (not capped at 0), then units satisfied that night, then
   stock usable tomorrow night, then today's seat order. Money never breaks ties.

A game always ends by day 28 (see "结束上界" in the rules document).

## Layout

| Path | What |
|---|---|
| `Sources/AuctionRules` | Rules engine: state, phases, `Engine.apply(command)`, events, typed errors, `RuleConfig.standard` (config `52_holdout`, rules version 2), seeded random streams (xoshiro256** + SplitMix64), Codable saves with replay verification. Standard library + Foundation only. |
| `Sources/AuctionBots` | Computer players (careful, future, gambler, plus the adaptive and fixed-bid stand-ins used by the simulator), `Autopilot`, `GameSession` (what an app screen holds), simulation metrics. |
| `Sources/AuctionSim` | Command-line batch simulator. |
| `Tests/` | Swift Testing suites (`import Testing`; XCTest is not part of the Command Line Tools). |
| `design/` | Rules, Python reference simulator, parity data and `baseline-v2.json`. |
| `legacy/` | The original 2023 Python/Tkinter game, kept for reference. |
| `prototype/web/` | Static pixel-art web mock of the iPhone screens (two original world skins, icon PNG export for iOS). Open `index.html`; see its README (Chinese). |

Every input goes through one entry point: `Engine.apply(_:to:)` takes a `Command`
(game ID, expected event count, actor, action) and returns the new state plus ordered
events, or throws a `RuleError` and leaves the state untouched. Human taps, computer
players, the simulator and save replays all use it.

An app screen holds a `GameSession`. Every new game and every restore starts a new branch
(`branchID`); build human commands with `session.command(_:seat:)` (or call
`submit(_:seat:)`), because `submit(_ command:)` refuses a command from another branch --
for example one built on another session restored from the same save -- with
`SessionError.wrongBranch`. The branch is not part of the save. `GameSession` is a value
type: copying it preserves the `branchID`, so diverging copies cannot use that ID to
reject each other's commands. Keep one live copy in the app; to fork play, restore from
a save to get a new branch.

What a seat may know is `GameState.view(for:)` (`PlayerView`) plus the events:

- `availableLots` lists the packs that can still be taken (all while bidding, the untaken
  ones while picking, none afterwards); `lots` keeps the morning offer.
- `weatherDecks` gives, per weather deck, how many cards and bad cards are still face down,
  counted from the announced totals and the forecast (days up to tomorrow) only.
- `nightSettled` reports need, use, shortage and discards per kind, plus the totals.
- `marketPassed(seat:automatic:)` says why the market skipped a seat (`notShort`,
  `cannotAfford`, `notShortAndCannotAfford`), or `nil` if the player chose to pass.
- On an all-down night every seat gets `playerEliminated` (the winner too, rule 5), then
  `allDownWinner(seat:day:decidedBy:)` names the tie-break winner (rule 6), then `gameEnded`.

Saves (`GameSave`) are JSON with a format number (currently 2). Loading reads that number
first; any other format is refused with `unsupportedFormat` (no migrations yet).

`Tests/AuctionBotsTests/GoldenGameTests.swift` pins five fixed-seed games by a hash of their
event log, and `Tests/AuctionBotsTests/Fixtures/` holds a real format-2 save that must load
and play on to one of them. A change to the rules, to which random numbers are drawn or in
what order, or to the save layout must bump `RuleConfig.currentRulesVersion`,
`RandomAlgorithm.current` or `GameSave.currentFormat` in the same change, and update those
constants and the fixture (`GOLDEN_WRITE_FIXTURE=1 scripts/test.sh --filter GoldenGameTests`).

## Build, test, simulate

Requires Swift 6 (Xcode 16+ or the Command Line Tools).

```sh
swift build
scripts/test.sh          # swift test; also works with only the Command Line Tools
swift run -c release AuctionSim                       # 10,000 games x 6 strategies, official seating
swift run -c release AuctionSim --seating fixed4      # Python reference semantics, comparison only
swift run -c release AuctionSim --games 2000 --seed-start 1 --strategy adaptive --strategy b3 --jobs 8 --json
```

Simulator options: `--games N` (at most 100,000,000), `--seed-start S`,
`--strategy all|adaptive|b0|b1|b3|b5|b8` (repeatable, each strategy at most once),
`--seating survivor|fixed4`, `--jobs J`, `--json`, `--export-trace FILE` (every game as a
JSON line for the game-by-game Python replay). Seeds S..S+N-1 must fit in 64 bits.
`AuctionSim` holds all per-game records for a strategy in memory while computing its
metrics. `--export-trace` also buffers a strategy's encoded traces before writing them.
For large runs, split the seed range into smaller batches to limit memory use.

Replay Swift games through the unmodified Python reference with Swift's random draws
injected (layer (d) of [`design/parity-v2.md`](design/parity-v2.md)):

```sh
swift run -c release AuctionSim --games 500 --seating survivor --export-trace survivor.jsonl > /dev/null
swift run -c release AuctionSim --games 500 --seating fixed4 --export-trace fixed4.jsonl > /dev/null
python3 -B design/reference/replay_trace.py survivor.jsonl fixed4.jsonl
```

Regenerate the bot formula cases used by the parity test (Python 3, no dependencies):

```sh
python3 -B design/reference/export_formula_cases.py > design/reference/formula-cases.json
```

## Baseline (rules v2, official survivor seating)

`swift run -c release AuctionSim --games 10000 --seed-start 510000 --seating survivor --json`
(stored in [`design/baseline-v2.json`](design/baseline-v2.json)). Seat 0 plays the given
strategy against careful, future and gambler.

| Strategy | Days P10/P50/P90/max | Cliff | Duel median | Wins seat0 / careful / future / gambler | All down |
|---|---|---|---|---|---|
| adaptive | 10/14/20/23 | 7.14% | 5 | 27.34% / 18.55% / 30.25% / 23.86% | 13.89% |
| b0 | 10/18/21/24 | 0.00% | 9 | 0.00% / 20.94% / 41.90% / 37.16% | 13.19% |
| b1 | 10/17/20/24 | 6.26% | 7 | 0.27% / 20.47% / 42.62% / 36.64% | 12.40% |
| b3 | 10/17/21/24 | 4.75% | 7 | 4.36% / 19.99% / 41.62% / 34.03% | 13.67% |
| b5 | 10/16/21/24 | 2.22% | 7 | 4.15% / 16.06% / 39.58% / 40.21% | 15.28% |
| b8 | 8/11/20/23 | 0.00% | 7 | 2.57% / 24.96% / 28.20% / 44.27% | 14.77% |

"Cliff" = nobody out in the first 10 days and the game ends on the first elimination
night or the following night. This baseline meets all six
[playability targets in RULES-v2](design/RULES-v2.zh.md#模拟结果与可玩性目标).

## Legacy

The 2023 Python 2 + Tkinter version of the game lives in [`legacy/`](legacy/README.md).
