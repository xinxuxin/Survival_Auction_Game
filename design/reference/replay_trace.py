"""Game-by-game replay of Swift simulator games through the unmodified Python reference.

    AuctionSim --games 500 --seed-start 510000 --seating survivor --export-trace survivor.jsonl > /dev/null
    AuctionSim --games 500 --seed-start 510000 --seating fixed4 --export-trace fixed4.jsonl > /dev/null
    python3 -B design/reference/replay_trace.py survivor.jsonl fixed4.jsonl
    python3 -B design/reference/replay_trace.py --self-test survivor.jsonl

Each line of a trace (`GameTrace`, written by `AuctionSim --export-trace`) holds one Swift
game: the random inputs Swift drew (seat ring, weather schedule, each day's packs, each
computer's two bid random numbers) and what happened (daily seat order, bids, market
purchases, cash/life/stock after the night, the result).

For every game this script runs `sim_design.tuned_match` (config `52_holdout`) itself,
unchanged, with only its randomness replaced by Swift's draws:

- `Random(seed)` (`env`): `sample(range(4), 4)` returns Swift's seat ring;
- `tuned_sky` returns Swift's weather schedule (hard days as hazard + 3, `hard_shape` split);
- `tuned_lots` returns Swift's packs for that day;
- `Random(seed + (i + 2) * 10**6)` (computer i): `random()` and `randint(-1, 1)` return
  Swift's gambler roll and jitter for that seat and day.

`tune_bid`, `emergency` and `dusk` are wrapped only to record their results. Python has no
survivor seating (`priority = (i - day + 1) % 4` walks over all four opening seats), so for
`seating: survivors` the `order` object hands `tuned_match`, on each day's
`enumerate(order)`, the ring rotated so that this formula yields the survivor order
(RULES-v2: today's first seat is the next living seat after yesterday's first seat), computed
here from the ring and the deaths of Python's own replay. `fixed4` uses the ring as is.

Compared per day: seat order, tonight's need, number of packs, every bid, every market
purchase, every seat's cash, life and stock after the night; per game: the number of days
and the record (end day, winner, all-down, first elimination, duel days, decided by seat
order). Prints the number of differences per trace file; exit 1 if any.

`--self-test FILE` checks that the comparison is not vacuous: one corrupted input (a
computer's jitter) and one corrupted outcome (a seat's cash) must each be reported.
"""
import argparse
import copy
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sim_design as sd  # noqa: E402

LABEL = "52_holdout"
RULES_VERSION = 2
RANDOM_ALGORITHM = "xoshiro256**+splitmix64-streams/1"
HARD_OFFSET = 3  # tuned_sky: hazard + 3 on hard days when hard_shape is "split"

with open(os.path.join(HERE, "validation-configs.json")) as f:
    CFG = sd.Tuning(**json.load(f)[LABEL])
assert CFG.hard_shape == "split" and CFG.weather != "bridge"

ORIGINAL = {name: getattr(sd, name) for name in ("Random", "tuned_sky", "tuned_lots", "tune_bid", "emergency", "dusk")}


def as_double(bits):
    return struct.unpack("<d", struct.pack("<Q", bits))[0]


class Replay:
    """Swift inputs for one game, and what the Python replay did with them."""

    def __init__(self, trace):
        self.trace = trace
        self.ring = trace["seatRing"]
        self.survivors = trace["seating"] == "survivors"
        self.sky = [HARD_OFFSET * card["hard"] + card["hazard"] if card.get("hazard") is not None else "clear"
                    for card in trace["weather"]]
        self.swift_days = {d["day"]: d for d in trace["days"]}
        self.draws = {(d["day"], draw["seat"]): (as_double(draw["rollBits"]), draw["jitter"])
                      for d in trace["days"] for draw in d["draws"]}
        self.day = 0
        self.head = 0  # index into ring of today's first seat (survivor seating)
        self.alive = set(range(4))
        self.days = {}  # day -> {"order", "lots", "bids", "market", "end"}

    # --- the injected randomness ---------------------------------------------------
    def order_for_today(self):
        """Called by `enumerate(order)` once at the start of every day."""
        self.day += 1
        day = self.day
        if self.survivors and day > 1:
            index = self.head
            while True:
                index = (index + 1) % 4
                if self.ring[index] in self.alive:
                    break
            self.head = index
        if not self.survivors:
            self.head = (day - 1) % 4
        rotated = [self.ring[(self.head + k) % 4] for k in range(4)]
        if self.survivors:
            # Position i gets priority (i - day + 1) % 4 in tuned_match.
            listed = [None] * 4
            for rank, seat in enumerate(rotated):
                listed[(rank + day - 1) % 4] = seat
        else:
            listed = list(self.ring)
        # What tuned_match will compute from `listed` (its formula), for the report only.
        priority = {v: (i - day + 1) % 4 for i, v in enumerate(listed)}
        self.days[day] = {"order": sorted(self.alive, key=priority.__getitem__),
                          "bids": [None] * 4, "market": [None] * 4, "end": [], "lots": None}
        return listed

    def lots(self, n, weather, day):
        if day != self.day:
            raise AssertionError(f"tuned_lots for day {day} during day {self.day}")
        if weather != self.sky[day - 1]:
            raise AssertionError(f"day {day}: weather {weather!r} is not the injected {self.sky[day - 1]!r}")
        swift = self.swift_days.get(day)
        if swift is None:
            raise AssertionError(f"Python plays day {day}, the Swift game ended on day {len(self.swift_days)}")
        lots = [tuple(k for k in range(3) for _ in range(units[k])) for units in swift["lots"]]
        self.days[day]["lots"] = len(lots)
        self.days[day]["n"] = n
        return lots

    def draw(self, seat):
        key = (self.day, seat)
        if key not in self.draws:
            raise AssertionError(f"day {self.day}: no Swift bid randomness for seat {seat}")
        return self.draws[key]


CURRENT = None


class InjectedOrder:
    """`order` of tuned_match: every iteration is one day's priority list."""

    def __iter__(self):
        return iter(CURRENT.order_for_today())


class InjectedRandom:
    """Replaces `random.Random` inside sim_design. tuned_match is called with seed 0, so
    seed // 10**6 is the role: 0 env, 1 weather, 2..5 computer seat 0..3."""

    def __init__(self, seed):
        self.role = seed // 10**6

    def sample(self, population, k):
        if self.role != 0 or list(population) != [0, 1, 2, 3] or k != 4:
            raise AssertionError(f"unexpected sample({population!r}, {k}) on role {self.role}")
        return InjectedOrder()

    def random(self):
        return CURRENT.draw(self.role - 2)[0]

    def randint(self, a, b):
        if (a, b) != (-1, 1):
            raise AssertionError(f"unexpected randint({a}, {b})")
        return CURRENT.draw(self.role - 2)[1]

    def __getattr__(self, name):
        raise AssertionError(f"tuned_match drew {name} from role {self.role}: not injected")


def tune_bid(p, choices, cfg, missing, price, rng):
    bid = ORIGINAL["tune_bid"](p, choices, cfg, missing, price, rng)
    CURRENT.days[CURRENT.day]["bids"][p.name] = bid
    return bid


def emergency(p, need, price):
    before = list(p.stock)
    bought = ORIGINAL["emergency"](p, need, price)
    if bought:
        CURRENT.days[CURRENT.day]["market"][p.name] = next(k for k in range(3) if p.stock[k] != before[k])
    return bought


def dusk(p, need, mode):
    missed = ORIGINAL["dusk"](p, need, mode)
    today = CURRENT.days[CURRENT.day]
    today["end"].append({"seat": p.name, "cash": p.cash, "life": p.life, "stock": list(p.stock)})
    today.setdefault("need", list(need))
    if p.life <= 0:
        CURRENT.alive.discard(p.name)
    return missed


def install():
    sd.Random = InjectedRandom
    sd.tuned_sky = lambda rng, cfg: list(CURRENT.sky)
    sd.tuned_lots = lambda rng, cfg, n, weather, day=1: CURRENT.lots(n, weather, day)
    sd.tune_bid = tune_bid
    sd.emergency = emergency
    sd.dusk = dusk


def replay(trace):
    """Differences between the Swift game and the Python replay (list of strings)."""
    global CURRENT
    problems = []
    for field, want in (("configID", LABEL), ("rulesVersion", RULES_VERSION), ("randomAlgorithm", RANDOM_ALGORITHM)):
        if trace.get(field) != want:
            return [f"{field} is {trace.get(field)!r}, this replay is for {want!r}"]
    if trace["seating"] not in ("survivors", "fixed4"):
        return [f"unknown seating {trace['seating']!r}"]
    for day, card in enumerate(trace["weather"], 1):
        if card["hard"] != (day >= 18 and card.get("hazard") is not None):
            problems.append(f"weather day {day}: hard={card['hard']} (Python marks bad days from 18 on)")
    CURRENT = Replay(trace)
    stopped = None
    try:
        record = sd.tuned_match(0, CFG, trace["strategy"])
    except Exception as error:  # a diverged replay can run out of Swift inputs
        record, stopped = None, f"replay stopped: {type(error).__name__}: {error}"
        CURRENT.days.pop(CURRENT.day, None)  # the day it stopped in is incomplete
    swift_days = CURRENT.swift_days
    if sorted(CURRENT.days) != sorted(swift_days):
        problems.append(f"days: Python played {len(CURRENT.days)}, Swift {len(swift_days)}")
    for day in sorted(set(CURRENT.days) & set(swift_days)):
        py, sw = CURRENT.days[day], swift_days[day]
        if py["order"] != sw["seatOrder"]:
            problems.append(f"day {day} seat order: Python {py['order']}, Swift {sw['seatOrder']}")
        if py.get("need") != sw["need"]:
            problems.append(f"day {day} need: Python {py.get('need')}, Swift {sw['need']}")
        if py["n"] != len(sw["lots"]):
            problems.append(f"day {day}: Python deals for {py['n']} players, Swift offered {len(sw['lots'])} packs")
        for seat in range(4):
            if py["bids"][seat] != sw["bids"][seat]:
                problems.append(f"day {day} seat {seat} bid: Python {py['bids'][seat]}, Swift {sw['bids'][seat]}")
            if py["market"][seat] != sw["market"][seat]:
                problems.append(f"day {day} seat {seat} market: Python {py['market'][seat]}, Swift {sw['market'][seat]}")
        py_end = sorted(py["end"], key=lambda e: e["seat"])
        if py_end != sw["end"]:
            problems.append(f"day {day} after the night: Python {py_end}, Swift {sw['end']}")
    if stopped:
        return problems + [stopped]
    r = trace["result"]
    swift_record = (r["endDay"], r["winner"], r["allDown"], r["firstElimination"], r["duelDays"], r["decidedBySeat"])
    python_record = (record[0], record[1], record[2], record[3], record[7], record[8])
    if python_record != swift_record:
        problems.append(f"record (end, winner, allDown, first, duelDays, seatDecided): Python {python_record}, Swift {swift_record}")
    return problems


def check_file(path, show=5):
    games = days = differences = bad_games = 0
    seatings, strategies = set(), set()
    with open(path) as f:
        for line in f:
            trace = json.loads(line)
            games += 1
            days += len(trace["days"])
            seatings.add(trace["seating"])
            strategies.add(trace["strategy"])
            problems = replay(trace)
            if problems:
                bad_games += 1
                differences += len(problems)
                for problem in problems[:show]:
                    print(f"{path}: seed {trace['seed']} {trace['strategy']} {trace['seating']}: {problem}")
    print(f"{path}: seating {'/'.join(sorted(seatings))}, strategies {','.join(sorted(strategies))}: "
          f"{games} games, {days} days replayed, {bad_games} games with differences, {differences} differences")
    return games, differences


def self_test(path):
    with open(path) as f:
        trace = json.loads(f.readline())
    failures = []
    if replay(trace):
        failures.append(f"the unmodified first game differs: {replay(trace)}")
    corrupt_input = copy.deepcopy(trace)
    # A profile computer's jitter on day 1 (every profile bid uses it unless it bids 0).
    day1 = corrupt_input["days"][0]
    target = next(d for d in day1["draws"] if day1["bids"][d["seat"]] and d["seat"] != 0)
    target["jitter"] = 1 if target["jitter"] < 1 else -1
    corrupt_outcome = copy.deepcopy(trace)
    corrupt_outcome["days"][0]["end"][0]["cash"] += 1
    for name, doc in (("corrupted jitter", corrupt_input), ("corrupted cash", corrupt_outcome)):
        problems = replay(doc)
        print(f"{'ok' if problems else 'FAIL'}: {name}: {problems[0] if problems else 'not detected'}")
        if not problems:
            failures.append(name)
    print(f"self-test {'failed' if failures else 'passed'}")
    return 1 if failures else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("traces", nargs="+", help="AuctionSim --export-trace files (JSON lines)")
    parser.add_argument("--self-test", action="store_true", help="check that differences are detected")
    args = parser.parse_args()
    install()
    if args.self_test:
        return self_test(args.traces[0])
    total_games = total_differences = 0
    for path in args.traces:
        games, differences = check_file(path)
        total_games += games
        total_differences += differences
    print(f"total: {total_games} games, {total_differences} differences")
    return 1 if total_differences or not total_games else 0


if __name__ == "__main__":
    sys.exit(main())
