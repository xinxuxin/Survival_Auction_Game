# Swift port vs Python reference (rules v2, config 52_holdout)

Evidence that the Swift engine and computer players reproduce `design/reference/sim_design.py`.
The Swift simulator uses its own random generator (xoshiro256**), so the same seed gives a
different game in Python; layers (b) and (c) compare distributions, and layer (d) replays
Swift's games in Python with Swift's random draws injected.

## (a) Formula level — exact

`design/reference/export_formula_cases.py` runs the unmodified Python `tune_valuation`,
`tune_bid`, the pick expression of `tuned_match` and `emergency` on 1,200 random positions
(all nine policies, 2–4 lots, clear/bad/hard weather, cash 0–45, life 1–5), with the two
random inputs of a bid (gambler roll, ±1 jitter) fixed per case. The Swift test
`FormulaParityTests.everyExportedCaseMatchesPythonExactly` recomputes every lot score
(compared by IEEE-754 bit pattern), gap after the lot, bid, pick and market choice:
1,200 / 1,200 cases identical.

## (b) Distribution level — `--seating fixed4` (Python seat-order semantics)

Swift: `AuctionSim --seating fixed4 --games 10000 --seed-start 510000`. Python: the committed
`validation-results.jsonl` (seeds 510000–519999, reproduced exactly by rerunning
`sim_design.py`). Last column: Python against itself on seeds 610000–619999, i.e. the
sampling noise at 10,000 games. Limits: quantiles ≤ 1 day, rates ≤ 1.5 pp, duel median ≤ 1 day.
Produced by `python3 -B design/reference/compare_parity.py swift.json noise-dir`.

The script first checks that the Swift report describes the same experiment as the Python
baseline: rules version 2 and random algorithm `xoshiro256**+splitmix64-streams/1` (the
engine this parity was established for), seating `fixed4`, config `52_holdout`, first seed
510000, 10,000 games for each of the six strategies. Any mismatch is an error (exit 2) before a single metric is compared;
for example the survivor-seating baseline is refused:

```
$ python3 -B design/reference/compare_parity.py design/baseline-v2.json
error: design/baseline-v2.json: seating is 'survivors', parity needs 'fixed4' (Python seat-order semantics)
```

`python3 -B design/reference/compare_parity.py --self-test` checks this validation
(baseline-v2.json rejected; a fixed4 header accepted; rules version, random algorithm,
configID, first seed, game count and missing-strategy mismatches each rejected). A new rules
version or random algorithm needs a new parity run before `RULES_VERSION` /
`RANDOM_ALGORITHM` in the script are updated.

| strategy | metric | Python | Swift | diff | limit | Python vs Python (other seeds) |
|---|---|---|---|---|---|---|
| adaptive | days P10 | 10 | 10 | +0 | ok | +0 |
| adaptive | days P50 | 14 | 14 | +0 | ok | +0 |
| adaptive | days P90 | 20 | 20 | +0 | ok | +0 |
| adaptive | days max | 23 | 23 | +0 | ok | +0 |
| adaptive | cliff | 7.46% | 7.14% | -0.32pp | ok | +0.19pp |
| adaptive | duel median | 5 | 5 | +0 | ok | +0 |
| adaptive | win seat0 | 27.88% | 27.61% | -0.27pp | ok | +0.54pp |
| adaptive | win careful | 17.78% | 18.64% | +0.86pp | ok | +0.41pp |
| adaptive | win future | 30.96% | 29.90% | -1.06pp | ok | -0.82pp |
| adaptive | win gambler | 23.38% | 23.85% | +0.47pp | ok | -0.13pp |
| adaptive | all-down | 13.84% | 14.14% | +0.30pp | ok | +0.30pp |
| b0 | days P10 | 10 | 10 | +0 | ok | +0 |
| b0 | days P50 | 18 | 18 | +0 | ok | +0 |
| b0 | days P90 | 21 | 21 | +0 | ok | +0 |
| b0 | days max | 24 | 24 | +0 | ok | +0 |
| b0 | cliff | 0.00% | 0.00% | +0.00pp | ok | +0.00pp |
| b0 | duel median | 9 | 9 | +0 | ok | -1 |
| b0 | win seat0 | 0.00% | 0.00% | +0.00pp | ok | +0.00pp |
| b0 | win careful | 20.29% | 20.80% | +0.51pp | ok | +0.85pp |
| b0 | win future | 41.52% | 41.66% | +0.14pp | ok | -0.04pp |
| b0 | win gambler | 38.19% | 37.54% | -0.65pp | ok | -0.81pp |
| b0 | all-down | 13.32% | 13.40% | +0.08pp | ok | -0.32pp |
| b1 | days P10 | 10 | 10 | +0 | ok | +0 |
| b1 | days P50 | 17 | 17 | +0 | ok | +0 |
| b1 | days P90 | 20 | 20 | +0 | ok | +0 |
| b1 | days max | 23 | 24 | +1 | ok | +0 |
| b1 | cliff | 6.76% | 6.26% | -0.50pp | ok | +0.47pp |
| b1 | duel median | 7 | 7 | +0 | ok | +0 |
| b1 | win seat0 | 0.27% | 0.26% | -0.01pp | ok | +0.06pp |
| b1 | win careful | 20.50% | 20.57% | +0.07pp | ok | +1.39pp |
| b1 | win future | 41.62% | 42.11% | +0.49pp | ok | -1.17pp |
| b1 | win gambler | 37.61% | 37.06% | -0.55pp | ok | -0.28pp |
| b1 | all-down | 11.54% | 12.75% | +1.21pp | ok | +1.00pp |
| b3 | days P10 | 10 | 10 | +0 | ok | +0 |
| b3 | days P50 | 18 | 18 | +0 | ok | +0 |
| b3 | days P90 | 21 | 21 | +0 | ok | +0 |
| b3 | days max | 23 | 24 | +1 | ok | +0 |
| b3 | cliff | 4.30% | 4.75% | +0.45pp | ok | +0.41pp |
| b3 | duel median | 7 | 7 | +0 | ok | +0 |
| b3 | win seat0 | 4.32% | 4.49% | +0.17pp | ok | -0.02pp |
| b3 | win careful | 19.52% | 19.80% | +0.28pp | ok | +1.38pp |
| b3 | win future | 41.13% | 41.32% | +0.19pp | ok | -0.77pp |
| b3 | win gambler | 35.03% | 34.39% | -0.64pp | ok | -0.59pp |
| b3 | all-down | 13.11% | 13.89% | +0.78pp | ok | +0.28pp |
| b5 | days P10 | 10 | 10 | +0 | ok | +0 |
| b5 | days P50 | 16 | 16 | +0 | ok | +0 |
| b5 | days P90 | 21 | 21 | +0 | ok | +0 |
| b5 | days max | 23 | 24 | +1 | ok | +0 |
| b5 | cliff | 2.29% | 2.22% | -0.07pp | ok | +0.15pp |
| b5 | duel median | 7 | 7 | +0 | ok | +0 |
| b5 | win seat0 | 4.21% | 4.22% | +0.01pp | ok | -0.28pp |
| b5 | win careful | 15.76% | 16.14% | +0.38pp | ok | +0.29pp |
| b5 | win future | 39.13% | 39.57% | +0.44pp | ok | -0.25pp |
| b5 | win gambler | 40.90% | 40.07% | -0.83pp | ok | +0.24pp |
| b5 | all-down | 14.77% | 15.24% | +0.47pp | ok | -0.07pp |
| b8 | days P10 | 8 | 8 | +0 | ok | +0 |
| b8 | days P50 | 11 | 11 | +0 | ok | +0 |
| b8 | days P90 | 20 | 20 | +0 | ok | +0 |
| b8 | days max | 22 | 23 | +1 | ok | +1 |
| b8 | cliff | 0.00% | 0.00% | +0.00pp | ok | +0.00pp |
| b8 | duel median | 8 | 7 | -1 | ok | +0 |
| b8 | win seat0 | 2.94% | 2.52% | -0.42pp | ok | -0.15pp |
| b8 | win careful | 25.09% | 24.95% | -0.14pp | ok | -0.26pp |
| b8 | win future | 28.61% | 28.22% | -0.39pp | ok | -1.12pp |
| b8 | win gambler | 43.36% | 44.31% | +0.95pp | ok | +1.53pp |
| b8 | all-down | 14.10% | 14.56% | +0.46pp | ok | -0.21pp |

checks=66 fails=0

A second Swift run on seeds 610000–619999 also passes all 66 checks
(`compare_parity.py --other-seeds swift-610000.json`: the flag relaxes only the first-seed check).

The b8 duel median (Python 8, Swift 7) sits on a flat part of the distribution: share of
duels lasting ≤ 7 days is 49.4% in Python and 50.4% in Swift; the cumulative distributions
differ by at most 1.6 pp at any length.

## (c) Official baseline — `--seating survivor`

See `design/baseline-v2.json` and the README table. All six RULES-v2 playability targets pass.

## (d) Game by game — Swift's random draws injected into the Python reference

Layers (a) and (b) leave a gap: the formulas match case by case and the distributions match,
but nothing checks that a whole Swift game is the game Python would play with the same
random inputs. `AuctionSim --export-trace FILE` writes every simulated game as one JSON line
(`GameTrace`): the random inputs Swift drew (seat ring, weather schedule, each day's packs,
each computer's gambler roll and ±1 jitter) and what happened (daily seat order, need, bids,
market purchases, cash/life/stock after the night, the record).
`design/reference/replay_trace.py` runs the unmodified `sim_design.tuned_match` for each game
with only its randomness replaced by Swift's draws (`Random`, `tuned_sky`, `tuned_lots`
injected; `tune_bid`, `emergency`, `dusk` wrapped to record their results) and compares all
of the above day by day. Python has no survivor seating, so for survivor traces the script
hands `tuned_match` a seat list that makes its own priority formula produce the RULES-v2
survivor order, computed from the ring and the deaths of Python's own replay.

```sh
AuctionSim --games 500 --seed-start 510000 --seating survivor --export-trace survivor.jsonl > /dev/null
AuctionSim --games 500 --seed-start 510000 --seating fixed4 --export-trace fixed4.jsonl > /dev/null
python3 -B design/reference/replay_trace.py survivor.jsonl fixed4.jsonl
python3 -B design/reference/replay_trace.py --self-test survivor.jsonl
```

Result (rules v2, 2 seatings × 6 strategies × seeds 510000–510499):

```
survivor.jsonl: seating survivors, strategies adaptive,b0,b1,b3,b5,b8: 3000 games, 44751 days replayed, 0 games with differences, 0 differences
fixed4.jsonl: seating fixed4, strategies adaptive,b0,b1,b3,b5,b8: 3000 games, 44801 days replayed, 0 games with differences, 0 differences
total: 6000 games, 0 differences
```

The comparison is not vacuous: `--self-test` corrupts one computer's jitter and one seat's
cash and both are reported; replaying the survivor traces as `fixed4` reports differences in
2,135 of 3,000 games; and a Swift build whose gambler raises at `roll < 0.3` instead of
`0.25` differs from Python in 333 of 3,000 survivor games.
