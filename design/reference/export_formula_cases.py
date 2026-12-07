"""Export bot formula cases from the Python reference for the Swift parity test.

Calls the unmodified `sim_design.py` functions (`tune_valuation`, `tune_bid`, the pick
expression of `tuned_match`, `emergency`) on random positions. The two random inputs
of a bid (the gambler's `rng.random()` and the `rng.randint(-1, 1)` jitter) are fixed
per case through a stub RNG and exported, so the Swift side can recompute every value
exactly.

    python3 -B design/reference/export_formula_cases.py > design/reference/formula-cases.json
"""
import copy
import json
import os
import struct
import sys
from random import Random

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim_design as sd  # noqa: E402

CASES = 1200
SEED = 20261206
POLICIES = ("careful", "future", "gambler", "adaptive", "b0", "b1", "b3", "b5", "b8")
WEATHERS = ("clear", 0, 1, 2, 3, 4, 5)  # 3..5: day-18+ "hard" weather (hazard + 3)


class FixedRng:
    """Stands in for the bot's Random. Records whether random() was consumed."""

    def __init__(self, roll, jitter):
        self.roll, self.jitter, self.rolled = roll, jitter, False

    def random(self):
        self.rolled = True
        return self.roll

    def randint(self, a, b):
        assert (a, b) == (-1, 1), (a, b)
        return self.jitter


def bits(x):
    return struct.unpack("<Q", struct.pack("<d", float(x)))[0]


def counts(pack):
    return [pack.count(k) for k in range(3)]


def main():
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "validation-configs.json")) as f:
        cfg = sd.Tuning(**json.load(f)["52_holdout"])
    profiles = sd.AI_PROFILES[cfg.ai]
    rng = Random(SEED)
    cases = []
    for index in range(CASES):
        policy = POLICIES[index % len(POLICIES)]
        stock = [rng.choice((0, 0, 0, 1, 1, 1, 2, 2, 3, 4)) for _ in range(3)]
        cash = rng.choice((rng.randint(0, 9), rng.randint(0, 45)))
        life = rng.randint(1, 5)
        today, tomorrow = rng.choice(WEATHERS), rng.choice(WEATHERS)
        if today in (3, 4, 5):
            tomorrow = rng.choice((3, 4, 5))
        need, need_tomorrow = sd.demand(today), sd.demand(tomorrow)
        n = rng.choice((2, 3, 4))
        if rng.random() < 0.7:
            day = rng.randint(18, 28) if today in (3, 4, 5) else rng.randint(1, 17)
            lots = sd.tuned_lots(Random(rng.getrandbits(32)), cfg, n, today, day)
        else:
            lots = [tuple(k for k in range(3) for _ in range(rng.randint(0, 3))) for _ in range(n)]
        available = sorted(rng.sample(range(n), rng.randint(1, n)))
        roll = rng.random()
        jitter = rng.choice((-1, 0, 1))
        price = cfg.shop

        p = sd.Person(0, policy, cash, life, stock.copy())
        missing = sd.gap(p.stock, need)
        weights = profiles.get(p.policy, profiles["adaptive"])
        options = [sd.tune_valuation(p, pack, need, need_tomorrow, weights, missing) for pack in lots]
        scores = [score for score, _ in options]
        fixed = FixedRng(roll, jitter)
        bid = sd.tune_bid(p, options, cfg, missing, price, fixed)
        # tuned_match: idx = max(left, key=scores[p.name].__getitem__)
        pick = max(available, key=scores.__getitem__)
        shopper = copy.deepcopy(p)
        bought = sd.emergency(shopper, need, price)
        market = next(k for k in range(3) if shopper.stock[k] != p.stock[k]) if bought else None

        cases.append({
            "policy": policy, "stock": stock, "cash": cash, "life": life, "price": price,
            "need": need, "tomorrow": need_tomorrow, "lots": [counts(pack) for pack in lots],
            "available": available, "roll": roll, "rollBits": bits(roll), "jitter": jitter,
            "missing": missing,
            "scores": [float(s) for s in scores], "scoreBits": [bits(s) for s in scores],
            "gapAfter": [after for _, after in options],
            "bid": bid, "rolled": fixed.rolled, "pick": pick, "market": market,
        })
    json.dump({"source": "design/reference/sim_design.py (ai=balanced, config 52_holdout)",
               "seed": SEED, "cases": cases}, sys.stdout, indent=None, separators=(",", ":"))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
