"""Distribution-level comparison of the Swift simulator against the Python baseline.

    swift run -c release AuctionSim --seating fixed4 --games 10000 --seed-start 510000 --json > swift.json
    python3 -B design/reference/compare_parity.py swift.json [python-noise-dir]

Limits (fixed in the v2 port brief, not tuned): game-length quantiles within 1 day,
win/cliff/all-down rates within 1.5 percentage points, duel median within 1 day.
`python-noise-dir`, if given, holds py-<seed>-<strategy>.json files from a second Python
seed range; the extra column shows how far Python moves against itself.
"""
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STRATEGIES = ("adaptive", "b0", "b1", "b3", "b5", "b8")
SEATS = ("seat0", "careful", "future", "gambler")


def main():
    with open(os.path.join(HERE, "validation-results.jsonl")) as f:
        lines = [json.loads(line) for line in f]
    py = next(line for line in lines if line.get("label") == "52_holdout")["stats"]
    with open(sys.argv[1]) as f:
        sw = json.load(f)["strategies"]
    noise = {}
    if len(sys.argv) > 2:
        for path in glob.glob(os.path.join(sys.argv[2], "py-*-*.json")):
            with open(path) as f:
                row = json.load(f)
            noise[row["strategy"]] = row["stats"]
    rows, fails = [], []

    def add(strategy, metric, p, s, n, rate, limit):
        diff = s - p
        ok = abs(diff) <= limit + 1e-9
        if not ok:
            fails.append((strategy, metric))
        show = (lambda x: f"{x * 100:.2f}%") if rate else (lambda x: f"{x:g}")
        delta = (lambda x: f"{x * 100:+.2f}pp") if rate else (lambda x: f"{x:+g}")
        extra = f" {delta(n - p)} |" if n is not None else ""
        rows.append(f"| {strategy} | {metric} | {show(p)} | {show(s)} | {delta(diff)} | {'ok' if ok else 'FAIL'} |{extra}")

    for st in STRATEGIES:
        p, s, n = py[st], sw[st], noise.get(st)
        games = p["n"]
        assert s["games"] == games
        for i, q in enumerate(("P10", "P50", "P90", "max")):
            add(st, f"days {q}", p["days"][i], s["days"][i], n and n["days"][i], False, 1)
        add(st, "cliff", p["cliff"] / games, s["cliff"] / games, n and n["cliff"] / games, True, 0.015)
        add(st, "duel median", p["duel_median"], s["duelMedian"], n and n["duel_median"], False, 1)
        for i, seat in enumerate(SEATS):
            add(st, f"win {seat}", p["wins"][i] / games, s["wins"][i] / games, n and n["wins"][i] / games, True, 0.015)
        add(st, "all-down", p["all_down"] / games, s["allDown"] / games, n and n["all_down"] / games, True, 0.015)

    header = "| strategy | metric | Python | Swift | diff | limit |"
    if noise:
        header += " Python vs Python (other seeds) |"
    print(header)
    print("|" + "---|" * (header.count("|") - 1))
    print("\n".join(rows))
    print(f"\nchecks={len(rows)} fails={len(fails)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
