"""Distribution-level comparison of the Swift simulator against the Python baseline.

    swift run -c release AuctionSim --seating fixed4 --games 10000 --seed-start 510000 --json > swift.json
    python3 -B design/reference/compare_parity.py swift.json [python-noise-dir]
    python3 -B design/reference/compare_parity.py --self-test

Before comparing, the Swift report's header must describe the same experiment as the
Python baseline (`validation-results.jsonl`): rules version 2 and random algorithm
`xoshiro256**+splitmix64-streams/1` (the engine this parity is for), seating `fixed4`
(Python seat-order semantics), config `52_holdout`, the same first seed, the same number
of games per strategy and all six strategies. Anything else is an error (exit 2), so for example the
official survivor-seating baseline (`design/baseline-v2.json`) cannot pass as a parity run.
`--other-seeds` relaxes only the first-seed check, for the independent-seed robustness run.

Limits (fixed in the v2 port brief, not tuned): game-length quantiles within 1 day,
win/cliff/all-down rates within 1.5 percentage points, duel median within 1 day.
`python-noise-dir`, if given, holds py-<seed>-<strategy>.json files from a second Python
seed range; the extra column shows how far Python moves against itself.

`--self-test` checks the header validation itself: `design/baseline-v2.json` must be
rejected, and a fixed4 copy of it with one header field changed at a time must be
rejected for exactly that field.
"""
import argparse
import copy
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BASELINE = os.path.join(HERE, "..", "baseline-v2.json")
STRATEGIES = ("adaptive", "b0", "b1", "b3", "b5", "b8")
SEATS = ("seat0", "careful", "future", "gambler")
LABEL = "52_holdout"
SEATING = "fixed4"
# The Swift engine this parity was established for (`RuleConfig.currentRulesVersion`,
# `RandomAlgorithm.current`). A report from another rules version or random algorithm is a
# different experiment: redo the parity run and update these together with parity-v2.md.
RULES_VERSION = 2
RANDOM_ALGORITHM = "xoshiro256**+splitmix64-streams/1"


def python_baseline():
    """(meta, stats) of the committed Python run: meta has seed_start and n."""
    with open(os.path.join(HERE, "validation-results.jsonl")) as f:
        lines = [json.loads(line) for line in f]
    meta = next(line for line in lines if "seed_start" in line)
    if LABEL not in meta.get("configs", {}):
        raise SystemExit(f"error: validation-results.jsonl has no config {LABEL}")
    stats = next(line for line in lines if line.get("label") == LABEL)["stats"]
    return meta, stats


def header_problems(sw, meta, py, other_seeds=False):
    """Reasons why the Swift report `sw` is not comparable with the Python run."""
    problems = []
    if sw.get("rulesVersion") != RULES_VERSION:
        problems.append(f"rulesVersion is {sw.get('rulesVersion')!r}, this parity is for rules version {RULES_VERSION}")
    if sw.get("randomAlgorithm") != RANDOM_ALGORITHM:
        problems.append(f"randomAlgorithm is {sw.get('randomAlgorithm')!r}, this parity is for {RANDOM_ALGORITHM!r}")
    if sw.get("seating") != SEATING:
        problems.append(f"seating is {sw.get('seating')!r}, parity needs {SEATING!r} (Python seat-order semantics)")
    if sw.get("configID") != LABEL:
        problems.append(f"configID is {sw.get('configID')!r}, the Python baseline is {LABEL!r}")
    if not other_seeds and sw.get("seedStart") != meta["seed_start"]:
        problems.append(f"seedStart is {sw.get('seedStart')!r}, the Python baseline starts at {meta['seed_start']}"
                        " (use --other-seeds for an independent-seed run)")
    if sw.get("games") != meta["n"]:
        problems.append(f"games is {sw.get('games')!r}, the Python baseline has {meta['n']} per strategy")
    strategies = sw.get("strategies") or {}
    missing = [st for st in STRATEGIES if st not in strategies]
    if missing:
        problems.append(f"strategies missing: {', '.join(missing)}")
    for st in STRATEGIES:
        if st in strategies and strategies[st].get("games") != py[st]["n"]:
            problems.append(f"{st}: {strategies[st].get('games')!r} games, the Python baseline has {py[st]['n']}")
    return problems


def compare(sw, py, noise):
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


def self_test():
    meta, py = python_baseline()
    with open(BASELINE) as f:
        official = json.load(f)
    failures = []

    problems = header_problems(official, meta, py)
    if not any(p.startswith("seating") for p in problems):
        failures.append(f"baseline-v2.json (survivor seating) was not rejected for its seating: {problems}")
    else:
        print(f"ok: baseline-v2.json rejected: {problems[0]}")

    good = copy.deepcopy(official)
    good["seating"] = SEATING
    if header_problems(good, meta, py):
        failures.append(f"a fixed4 copy of the baseline header was rejected: {header_problems(good, meta, py)}")
    else:
        print("ok: matching fixed4 header accepted")

    def changed(field, edit):
        doc = copy.deepcopy(good)
        edit(doc)
        problems = header_problems(doc, meta, py)
        if len(problems) == 1 and field in problems[0]:
            print(f"ok: {field} mismatch rejected: {problems[0]}")
        else:
            failures.append(f"{field} mismatch: expected one {field} problem, got {problems}")

    changed("rulesVersion", lambda d: d.update(rulesVersion=1))
    changed("randomAlgorithm", lambda d: d.update(randomAlgorithm="xoshiro256**+splitmix64-streams/0"))
    changed("rulesVersion", lambda d: d.pop("rulesVersion"))
    changed("configID", lambda d: d.update(configID="54_holdout"))
    changed("seedStart", lambda d: d.update(seedStart=610000))
    changed("games", lambda d: d.update(games=2000))
    changed("strategies missing", lambda d: d["strategies"].pop("b8"))
    changed("b3:", lambda d: d["strategies"]["b3"].update(games=9999))
    other = copy.deepcopy(good)
    other["seedStart"] = 610000
    if header_problems(other, meta, py, other_seeds=True):
        failures.append("--other-seeds did not accept another first seed")
    else:
        print("ok: --other-seeds accepts another first seed")

    for failure in failures:
        print(f"FAIL: {failure}")
    print(f"self-test {'failed' if failures else 'passed'}")
    return 1 if failures else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("swift_json", nargs="?", help="AuctionSim --json report (fixed4 seating)")
    parser.add_argument("noise_dir", nargs="?", help="directory with py-<seed>-<strategy>.json files")
    parser.add_argument("--other-seeds", action="store_true",
                        help="allow a first seed different from the Python baseline")
    parser.add_argument("--self-test", action="store_true", help="check the header validation and exit")
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    if not args.swift_json:
        parser.error("swift_json is required")

    meta, py = python_baseline()
    with open(args.swift_json) as f:
        sw = json.load(f)
    problems = header_problems(sw, meta, py, args.other_seeds)
    if problems:
        for problem in problems:
            print(f"error: {args.swift_json}: {problem}", file=sys.stderr)
        return 2
    noise = {}
    if args.noise_dir:
        for path in glob.glob(os.path.join(args.noise_dir, "py-*-*.json")):
            with open(path) as f:
                row = json.load(f)
            noise[row["strategy"]] = row["stats"]
    if args.other_seeds and sw["seedStart"] != meta["seed_start"]:
        print(f"note: Swift seeds start at {sw['seedStart']}, Python at {meta['seed_start']} (--other-seeds)\n")
    return compare(sw["strategies"], py, noise)


if __name__ == "__main__":
    sys.exit(main())
