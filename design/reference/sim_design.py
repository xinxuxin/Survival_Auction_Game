"""Analysis only. Run with Python 3. No dependencies."""
from collections import Counter
from dataclasses import dataclass, field
from itertools import combinations
from random import Random
import argparse
import math
import statistics

PAIRS = [(a, b) for a, b in combinations(range(3), 2)]
ITEMS = [(0, 1), (1, 1), (1, 2), (2, 1), (2, 2)]
BASE = (5, 4, 7, 4, 7)
DRAFT_BAG = [0, 0, 1, 1, 2, 3, 3, 4]
DRAFT_SKY = ["clear"] * 6 + ["rain"] * 2 + ["good", "hot", "cold"]
PROFILES = ("careful", "future", "gambler")
STRATEGIES = ("adaptive", "b0", "b1", "b3", "b5", "b8")
HORIZON = 150


@dataclass
class Person:
    name: int
    policy: str
    cash: int
    life: int = 4
    stock: list[int] = field(default_factory=list)


def new_people(mode, strategy, scenario):
    cash, store = (60, 3) if mode == "draft" else (16, 1)
    life = 4
    if mode == "hybrid":
        cash, store = 20, 1
        life = 5 if scenario == "gentle" else 6
    if mode == "plus":
        cash, store, life = (18, 1, 5)
    return [
        Person(i, policy, cash, life, [store] * 3)
        for i, policy in enumerate((strategy, *PROFILES))
    ]


def make_weather(rng, mode, scenario):
    if mode == "draft":
        deck = DRAFT_SKY.copy()
        if scenario == "dry":
            deck = [w if w != "rain" else "clear" for w in deck]
        elif scenario == "wet":
            deck.extend(["rain"] * 4)
        sky = []
        for day in range(1, HORIZON + 2):
            if day > 1 and (day - 1) % 5 == 0:
                deck.append("hot" if day % 2 else "cold")
            sky.append(rng.choice(deck))
        return sky

    order = []
    sky = []
    weather_days = (4, 6, 8)
    severe_start = hard_start = 10
    if mode in ("hybrid", "plus"):
        weather_days = (4, 7, 9, 11, 12)
        severe_start = hard_start = 14
        if scenario == "fast":
            weather_days = (4, 7, 9, 11)
            severe_start = hard_start = 12
        if scenario in ("bridge", "slope"):
            weather_days = (4, 7, 9)
            severe_start = 11
            hard_start = 18
        if scenario == "mid":
            weather_days = (3, 6, 8)
            severe_start = 10
            hard_start = 18
        if scenario == "slope":
            weather_days = (3, 5, 7)
            severe_start = 9
            hard_start = 18
    for day in range(1, HORIZON + 2):
        if day in weather_days or day >= severe_start:
            if not order:
                order = rng.sample(range(3), 3)
            hazard = order.pop()
            sky.append(hazard + 3 if mode == "plus" and day >= hard_start else hazard)
        else:
            sky.append("clear")
    return sky


def demand(weather):
    units = [1, 1, 1]
    extra = {"hot": 0, "cold": 2}.get(weather, weather)
    if isinstance(extra, int):
        units[extra % 3] += 1
        if extra >= 6:
            units[extra % 3] += 1
        elif extra >= 3:
            units[(extra + 1) % 3] += 1
    return units


def to_lot(item):
    kind, count = ITEMS[item]
    return (kind,) * count


def make_lots(rng, mode, n, weather):
    if mode == "draft":
        return [
            to_lot(rng.choice(DRAFT_BAG)) for _ in range(n - 1 + (weather == "good"))
        ]
    packs = rng.sample(PAIRS, min(3, n))
    if n == 4:
        packs.append(rng.choice(PAIRS))
        rng.shuffle(packs)
    if mode == "plus":
        bonus = rng.randrange(n)
        packs[bonus] += (rng.choice(packs[bonus]),)
    return packs


def gap(stock, need):
    return sum(max(0, target - held) for held, target in zip(stock, need))


def next_coverage(stock, need, tomorrow):
    return sum(
        min(max(0, held - target), future) for held, target, future in zip(stock, need, tomorrow)
    )


def with_lot(stock, lot):
    result = stock.copy()
    for kind in lot:
        result[kind] += 1
    return result


def valuation(p, lot, need, tomorrow):
    """Common valuation, including for the fixed-bid policies after bidding."""
    stock = with_lot(p.stock, lot)
    today_gain = gap(p.stock, need) - gap(stock, need)
    future_gain = next_coverage(stock, need, tomorrow) - next_coverage(p.stock, need, tomorrow)
    urgency, future_weight = {
        "careful": (5, 0.7),
        "future": (4, 3.0),
        "gambler": (5, 1.2),
    }.get(p.policy, (5, 1.8))
    return urgency * today_gain + future_weight * future_gain


def quote(p, lots, need, tomorrow, mode, shop, rng, tune_careful):
    if p.policy.startswith("b"):
        return min(p.cash, int(p.policy[1:]))
    empty = gap(p.stock, need)
    values = sorted(
        (valuation(p, lot, need, tomorrow) for lot in lots), reverse=True
    )
    if not values or values[0] <= 0:
        return 0
    best = values[0]
    margin = best - (values[1] if len(values) > 1 else 0)
    best_gap = min(gap(with_lot(p.stock, lot), need) for lot in lots)

    if mode == "draft":
        life = 3 - p.life
        if p.policy == "careful" and empty == 0:
            return 0
        if p.policy == "gambler":
            return p.cash if rng.random() < .2 else min(p.cash, rng.randint(0, 2))
        useful = p.cash - sum(max(0, want - have) for have, want in zip(p.stock, need)) * 3
        cap = p.cash // (5 if p.policy == "careful" else 3)
        intensity = {"careful": .42, "future": .50, "adaptive": .55}[p.policy]
        raw = int(intensity * best + .25 * margin + (2 if empty >= life else 0))
        return max(0, min(p.cash, cap, max(0, useful), raw + rng.randint(-2, 2)))

    empty_after_shop = max(0, empty - int(p.cash >= shop))
    if empty == 0 and p.policy == "careful":
        return 0
    # Preserve the emergency purchase if it still fills a gap after the best lot.
    cap = p.cash - (shop if best_gap > 0 and p.cash >= shop else 0)
    if cap < 1:
        if empty_after_shop >= p.life and best_gap < empty:
            cap = p.cash
        else:
            return 0
    if p.policy == "careful":
        divisor = 3 if tune_careful and empty_after_shop >= 1 else 5
        cap = min(cap, max(1, p.cash // divisor))
    if empty == 0 and p.cash <= shop + 2:
        return 0
    intensity = {"careful": .28, "future": .39, "gambler": .45, "adaptive": .38}[p.policy]
    danger = 0
    if empty_after_shop >= p.life:
        danger = 4 if p.policy == "gambler" else 2
    if p.policy == "careful" and tune_careful and empty_after_shop >= 1:
        intensity = .40
    raw = 1 + int(intensity * best + .30 * margin) + danger
    if p.policy == "gambler" and margin >= 3 and rng.random() < .25:
        raw += 3
    return min(cap, max(1, raw + rng.randint(-1, 1)))


def bid_and_allocate(people, bids, lots, need, tomorrow, mode, priority):
    if mode == "draft":
        eligible = sorted(people, key=lambda p: (-bids[p.name], p.cash, priority[p.name]))
        for p in eligible:
            p.cash -= bids[p.name]
    else:
        eligible = sorted(
            (p for p in people if bids[p.name] > 0),
            key=lambda p: (-bids[p.name], priority[p.name]),
        )
    awarded = set()
    strong = len(people) - 1
    for rank, p in enumerate(eligible):
        if mode == "hybrid" and rank == strong:
            lots = [(k,) for k in sorted({k for lot in lots for k in lot})]
        if not lots:
            break
        idx = max(range(len(lots)), key=lambda j: valuation(p, lots[j], need, tomorrow))
        p.stock = with_lot(p.stock, lots.pop(idx))
        awarded.add(p.name)
        if mode != "draft":
            p.cash -= bids[p.name]
    return awarded


def draft_shop(p, need, tomorrow, prices):
    """Heuristic buyer. Buy deficits before reserves and retain emergency cash."""
    bought = 0
    while gap(p.stock, need) > 0:
        candidates = []
        current_gaps = [max(0, want - have) for have, want in zip(p.stock, need)]
        cheap = (0, 1, 3)
        for i, (kind, count) in enumerate(ITEMS):
            if current_gaps[kind] == 0 or prices[i] > p.cash:
                continue
            remaining = current_gaps.copy()
            tonight = min(count, remaining[kind])
            remaining[kind] -= tonight
            cover = sum(
                units * prices[cheap[k]] + units * (units - 1) // 2
                for k, units in enumerate(remaining)
            )
            if i == cheap[kind]:
                cover += remaining[kind]
            can_finish = prices[i] + cover <= p.cash
            extra = min(count - tonight, tomorrow[kind])
            weight = .8 if p.policy == "future" else .6
            value = (tonight + weight * extra) / prices[i]
            candidates.append((can_finish, value, tonight, -prices[i], -i, i))
        if not candidates:
            break
        item = max(candidates)[-1]
        kind, count = ITEMS[item]
        p.cash -= prices[item]
        prices[item] += 1
        p.stock[kind] += count
        bought += 1

    if p.policy == "future":
        eligible = [
            i for i, (kind, count) in enumerate(ITEMS)
            if p.stock[kind] < need[kind] + tomorrow[kind]
            and p.cash >= prices[i] + max(10, 2 * prices[0])
        ]
        if eligible:
            item = max(eligible, key=lambda i: min(ITEMS[i][1], tomorrow[ITEMS[i][0]]) / prices[i])
            kind, count = ITEMS[item]
            p.cash -= prices[item]
            prices[item] += 1
            p.stock[kind] += count
            bought += 1
    return bought


def emergency(p, need, price):
    missing = [i for i in range(3) if p.stock[i] < need[i]]
    if not missing or p.cash < price:
        return 0
    # All choices avert exactly one point. Apply a stable label tie break.
    kind = missing[0]
    p.cash -= price
    p.stock[kind] += 1
    return 1


def dusk(p, need, mode):
    missed = gap(p.stock, need)
    p.stock = [max(0, a - b) for a, b in zip(p.stock, need)]
    if mode == "draft":
        p.life = p.life + missed if missed else max(0, p.life - 1)
    else:
        p.life -= missed
        p.stock = [min(2, item) for item in p.stock]
    return missed


def survive(people, mode, missing, tomorrow, priority):
    alive = [p for p in people if p.life < 3] if mode == "draft" else [
        p for p in people if p.life > 0
    ]
    if alive:
        return alive
    if mode == "draft":
        key = lambda p: (-p.life, p.cash, -priority[p.name])
    else:
        key = lambda p: (
            p.life, -missing[p.name],
            next_coverage(p.stock, [0, 0, 0], tomorrow), -priority[p.name],
        )
    return [max(people, key=key)]


def match(seed, mode, strategy, scenario, shop, tune_careful):
    people = new_people(mode, strategy, scenario)
    if mode == "draft":
        for p in people:
            p.life = 0
    env = Random(seed)
    order = env.sample(range(4), 4)
    sky = make_weather(Random(seed + 10**6), mode, scenario)
    prng = [Random(seed + (i + 2) * 10**6) for i in range(4)]
    first = duel_days = 0
    focal_auctions = focal_purchases = focal_days = 0
    premiums = [0] * len(BASE)
    for day in range(1, HORIZON + 1):
        today = sky[day - 1]
        need, tomorrow = demand(today), demand(sky[day])
        priority = {v: (i - day + 1) % 4 for i, v in enumerate(order)}
        for p in people:
            if mode == "draft":
                if today == "rain":
                    p.stock[0] += 1
            else:
                p.cash += {"hybrid": 8, "plus": 7}.get(mode, 6)
        duel_days += len(people) == 2
        lots = make_lots(env, mode, len(people), today)
        bids = {
            p.name: quote(p, lots, need, tomorrow, mode, shop, prng[p.name], tune_careful) for p in people
        }
        awarded = bid_and_allocate(people, bids, lots, need, tomorrow, mode, priority)
        bought = {}
        if mode == "draft":
            day_base = [b + (day - 1) // 3 for b in BASE]
            prices = [a + b for a, b in zip(day_base, premiums)]
            for p in sorted(people, key=lambda p: (p.cash, priority[p.name])):
                bought[p.name] = draft_shop(p, need, tomorrow, prices)
            premiums = [max(0, p - b - 1) for p, b in zip(prices, day_base)]
        else:
            for p in people:
                bought[p.name] = emergency(p, need, shop)

        if 0 in bought:
            focal_days += 1
            focal_auctions += 0 in awarded
            focal_purchases += bought[0]
        missing = {p.name: dusk(p, need, mode) for p in people}
        count_alive = sum(
            (p.life < 3 if mode == "draft" else p.life > 0) for p in people
        )
        decided_by_seat = False
        if count_alive == 0:
            if mode == "draft":
                keys = [(-p.life, p.cash) for p in people]
            else:
                keys = [
                    (p.life, -missing[p.name], next_coverage(p.stock, [0, 0, 0], tomorrow))
                    for p in people
                ]
            decided_by_seat = keys.count(max(keys)) > 1
        people = survive(people, mode, missing, tomorrow, priority)
        if len(people) < 4 and first == 0:
            first = day
        if len(people) == 1:
            return (day, people[0].name, count_alive == 0, first,
                    focal_auctions, focal_purchases, focal_days, duel_days, decided_by_seat)
        if mode == "draft":
            for p in people:
                p.cash += 8 + min(3, p.cash // 10)
    return HORIZON, None, False, first, focal_auctions, focal_purchases, focal_days, duel_days, False


def quantiles(days):
    if not days:
        return (None,) * 4
    ordered = sorted(days)
    return tuple(ordered[math.ceil(x * len(days)) - 1] for x in (.10, .50, .90, 1))


def summarize(records):
    terminal = [r for r in records if r[1] is not None]
    winners = Counter(r[1] for r in records)
    n = len(records)
    wins = "/".join(f"{winners[i] / n:.1%}" for i in range(4))
    ties = sum(r[2] for r in records) / n
    cliff = sum(r[1] is not None and r[3] >= 11 and r[0] - r[3] <= 1 for r in records) / n
    first = statistics.median(r[3] for r in records if r[3]) if any(r[3] for r in records) else None
    days = sum(r[6] for r in records)
    award_rate = sum(r[4] for r in records) / days
    purchases = sum(r[5] for r in records) / days
    duels = [r[7] for r in terminal if r[7]]
    duel_med = statistics.median(duels) if duels else 0
    seat_end = sum(r[8] for r in terminal) / n
    return (
        f"D10/50/90/max={quantiles([r[0] for r in terminal])} first={first} "
        f"wins={wins} all_down={ties:.1%} cliff={cliff:.1%} "
        f"seat_end={seat_end:.1%} duels={len(duels)/n:.1%}/{duel_med} "
        f"focal_lots/day={award_rate:.3f} focal_shop/day={purchases:.3f} censored={winners[None]}"
    )


def self_check():
    priority = {0: 0, 1: 1}
    need = [1, 1, 1]
    poorer = Person(1, "careful", 10, stock=[0, 0, 0])
    richer = Person(0, "future", 11, stock=[0, 0, 0])
    assert bid_and_allocate(
        [richer, poorer], {0: 0, 1: 0}, [(0,)], need, need, "draft", priority
    ) == {1}
    assert bid_and_allocate(
        [richer, poorer], {0: 0, 1: 0}, [(0, 1), (0, 2)], need, need, "independent", priority
    ) == set()
    assert bid_and_allocate(
        [richer, poorer], {0: 1, 1: 1}, [(0, 1), (0, 2)], need, need, "independent", priority
    ) == {0, 1}
    assert (richer.cash, poorer.cash) == (10, 9)
    assert next_coverage([9, 3, 0], need, need) == 2
    independent_sky = make_weather(Random(8), "independent", "base")
    assert all(sum(demand(w)) == 4 for w in independent_sky[9:])
    assert sorted(independent_sky[day - 1] for day in (4, 6, 8)) == [0, 1, 2]
    assert len(survive([poorer, richer], "independent", {0: 1, 1: 1}, need, priority)) == 2
    assert bid_and_allocate(
        [richer, poorer], {0: 1, 1: 1}, [(0, 1), (0, 2)], need, need, "hybrid", priority
    ) == {0, 1}
    assert sum(richer.stock) == 4 and sum(poorer.stock) == 4
    cycle_people = new_people("draft", "b0", "base")
    for p in cycle_people:
        p.life = 0
    cycle = (to_lot(2), to_lot(2), to_lot(4), ())
    for day in range(400):
        for i, p in enumerate(cycle_people):
            p.stock[0] += 1
            p.stock = with_lot(p.stock, cycle[(day + i) % 4])
            dusk(p, need, "draft")
            assert p.life < 3
    poorer.life = richer.life = 0
    assert survive([poorer, richer], "independent", {0: 1, 1: 2}, need, priority) == [richer]
    assert math.floor((4 + (19 - 1) // 3) / 2) - 4 == 1
    assert 10 * 4 - 6 - 10 * 3 == 4
    final_sky = make_weather(Random(8), "plus", "bridge")
    assert all(sum(demand(w)) == 4 for w in final_sky[10:17])
    assert all(sum(demand(w)) == 5 for w in final_sky[17:])
    assert 11 * 5 - 6 - 11 * 4 == 5
    for seed in range(20):
        for n in (2, 3, 4):
            lots = make_lots(Random(seed), "plus", n, "clear")
            assert len(lots) == n
            assert set(map(len, lots)) == {2, 3}
            assert sum(len(lot) == 3 for lot in lots) == 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--games", type=int, default=2500)
    parser.add_argument("--seed-start", type=int, default=0)
    parser.add_argument("--tune-careful", action="store_true")
    parser.add_argument("--self-check", action="store_true")
    parser.add_argument("--hybrid-probe", action="store_true")
    parser.add_argument("--hybrid-final", action="store_true")
    parser.add_argument("--plus-probe", action="store_true")
    parser.add_argument("--plus-final", type=int)
    parser.add_argument("--plus-bridge", action="store_true")
    parser.add_argument("--plus-scenario", default="base")
    args = parser.parse_args()
    self_check()
    if args.self_check:
        print("Bid allocation, settlement, weather, arithmetic and 400-day draft cycle checks passed")
        return
    print(f"games_per_row={args.games}; seeds={args.seed_start}..{args.seed_start + args.games - 1}; "
          f"tune_careful={args.tune_careful}; Python Random")
    settings = [
        ("draft", "base", 5, STRATEGIES),
        ("draft", "dry", 5, ("adaptive", "b0")),
        ("draft", "wet", 5, ("adaptive", "b0")),
        ("independent", "base", 5, STRATEGIES),
        ("independent", "base", 7, ("adaptive", "b0", "b1", "b3", "b5")),
    ]
    if args.hybrid_probe:
        settings = [
            ("hybrid", scenario, price, ("adaptive", "b1", "b3", "b5"))
            for scenario in ("gentle", "base", "fast") for price in (5, 6, 7)
        ]
    if args.hybrid_final:
        settings = [("hybrid", "base", 6, STRATEGIES)]
    if args.plus_probe:
        settings = [
            ("plus", "base", price, ("adaptive", "b1", "b3", "b5", "b8"))
            for price in (4, 5, 6, 7)
        ]
    if args.plus_bridge:
        settings = [
            ("plus", scenario, price, ("adaptive", "b1", "b3", "b5"))
            for scenario in ("bridge", "slope") for price in (5, 6, 7)
        ]
    if args.plus_final:
        settings = [("plus", args.plus_scenario, args.plus_final, STRATEGIES)]
    for mode, scenario, shop, strategies in settings:
        for strategy in strategies:
            records = [
                match(seed, mode, strategy, scenario, shop, args.tune_careful)
                for seed in range(args.seed_start, args.seed_start + args.games)
            ]
            if mode != "draft":
                bound = {"independent": 19, "hybrid": 25, "plus": 24}[mode]
                if scenario in ("bridge", "mid", "slope"):
                    bound = 28
                assert all(r[1] is not None and r[0] <= bound for r in records)
            print(mode, scenario, f"shop={shop}" if mode != "draft" else "",
                  strategy, summarize(records), flush=True)



# Round 2. The legacy entry points above remain available for comparison.
@dataclass(frozen=True)
class Tuning:
    weather: str = "deck"
    bad_low: int = 1
    bad_high: int = 16
    opening_days: int = 0
    opening_bad: int = 0
    closing_clear: int = 0
    hard_shape: str = "split"
    starting_cash: int = 18
    income: int = 7
    shop: int = 5
    duel_shop: int | None = None
    life: int = 5
    starting_stock: int = 1
    duel_lots: int = 2
    duel_upgrades: int = 1
    duel_bias: bool = False
    duel_self_pick: bool = False
    duel_fourth: str = "never"
    ai: str = "balanced"

    def __post_init__(self):
        if not 0 <= self.opening_bad <= self.opening_days:
            raise ValueError("invalid opening deck")
        if not 0 <= self.bad_low <= self.bad_high <= 17 - self.opening_days - self.closing_clear:
            raise ValueError("invalid weather deck")
        if not 1 <= self.duel_upgrades <= self.duel_lots <= 3 or self.duel_lots < 2:
            raise ValueError("invalid duel lot layout")
        if self.duel_fourth not in (
            "never", "always", "before18", "both_before18",
            "both_early_one_late", "both_no_shop_late"
        ):
            raise ValueError("invalid fourth portion schedule")
        if self.duel_fourth != "never" and (
            self.duel_lots != 2 or self.duel_upgrades != 2 or self.duel_self_pick
        ):
            raise ValueError("four portions require two auto-upgraded duel packs")
        if self.duel_self_pick and self.duel_upgrades != self.duel_lots:
            raise ValueError("self-pick requires all duel packs to be upgraded")

    @property
    def last_day(self):
        if self.duel_fourth in ("always", "both_early_one_late"):
            return 16 + 2 * (6 + self.life)
        return 17 + 6 + self.life


def tuned_sky(rng, cfg):
    if cfg.weather == "bridge":
        return make_weather(rng, "plus", "bridge")
    # If configured, the first block has its own public deck.
    days = [True] * cfg.opening_bad + [False] * (cfg.opening_days - cfg.opening_bad)
    rng.shuffle(days)
    bad = rng.randint(cfg.bad_low, cfg.bad_high)
    rest = [True] * bad + [False] * (17 - cfg.opening_days - cfg.closing_clear - bad)
    rng.shuffle(rest)
    days.extend(rest)
    days.extend([False] * cfg.closing_clear)
    days.extend([True] * (cfg.last_day - 16))
    order = []
    sky = []
    hard_offset = 6 if cfg.hard_shape == "focused" else 3
    for day, is_bad in enumerate(days, 1):
        if not is_bad:
            sky.append("clear")
            continue
        if not order:
            order = rng.sample(range(3), 3)
        hazard = order.pop()
        sky.append(hazard + hard_offset if day >= 18 else hazard)
    return sky


def fourth_count(schedule, day):
    early, late = {
        "never": (0, 0),
        "always": (1, 1),
        "before18": (1, 0),
        "both_before18": (2, 0),
        "both_early_one_late": (2, 1),
        "both_no_shop_late": (2, 2),
    }[schedule]
    return early if day < 18 else late


def tuned_lots(rng, cfg, n, weather, day=1):
    if n != 2 or (cfg.duel_lots, cfg.duel_upgrades, cfg.duel_bias) == (2, 1, False):
        return make_lots(rng, "plus", n, weather)
    packs = rng.sample(PAIRS, cfg.duel_lots)
    if cfg.duel_self_pick:
        return packs
    for pos in rng.sample(range(len(packs)), cfg.duel_upgrades):
        pack = packs[pos]
        extra = weather % 3 if cfg.duel_bias and isinstance(weather, int) else None
        packs[pos] += (extra if extra in pack else rng.choice(pack),)
    fourths = fourth_count(cfg.duel_fourth, day)
    for pos in rng.sample(range(len(packs)), fourths) if fourths else ():
        first, second, _ = packs[pos]
        packs[pos] = (first, second, first, second)
    return packs


def tune_valuation(p, pack, need, tomorrow, weights, missing):
    after = 0
    reserve = 0
    for kind in range(3):
        additions = pack.count(kind)
        before = p.stock[kind] - need[kind]
        net = before + additions
        after += max(0, -net)
        reserve += min(max(0, net), tomorrow[kind]) - min(max(0, before), tomorrow[kind])
    return weights[0] * (missing - after) + weights[1] * reserve, after


LEGACY_PROFILES = {
    "adaptive": (5, 1.8, .38, .30),
    "careful": (5, .7, .28, .30),
    "future": (4, 3, .39, .30),
    "gambler": (5, 1.2, .45, .30),
}
BALANCED_PROFILES = {
    "adaptive": (5, 1.8, .38, .30),
    "careful": (5, 1.7, .37, .25),
    "future": (4, 3, .37, .29),
    "gambler": (5, 1.2, .42, .33),
}
AI_PROFILES = {
    "legacy": LEGACY_PROFILES,
    "balanced": BALANCED_PROFILES,
    "prudent": {**BALANCED_PROFILES, "careful": (5, 2.1, .40, .30)},
}


def tune_bid(p, choices, cfg, missing, price, rng):
    if p.policy.startswith("b"):
        return min(p.cash, int(p.policy[1:]))
    _, _, intensity, margin_weight = AI_PROFILES[cfg.ai][p.policy]
    best, second = sorted((score for score, _ in choices), reverse=True)[:2]
    if best <= 0:
        return 0
    best_gap = min(after for _, after in choices)
    unfilled = max(0, missing - (p.cash >= price))
    careful = p.policy == "careful"
    if cfg.ai == "legacy" and careful and not missing:
        return 0
    cap = p.cash - (price if best_gap > 0 and p.cash >= price else 0)
    if cap < 1:
        if unfilled >= p.life and best_gap < missing:
            cap = p.cash
        else:
            return 0
    if careful:
        if cfg.ai == "legacy":
            cap = min(cap, max(1, p.cash // (3 if unfilled else 5)))
            if unfilled:
                intensity = .40
        else:
            cap = min(cap, max(1, p.cash // (3 if missing else 5)))
            if not missing:
                cap = min(cap, 2)
    if not missing and p.cash <= price + 2:
        return 0
    danger = (4 if p.policy == "gambler" else 2) if unfilled >= p.life else 0
    margin = best - second
    raw = 1 + int(intensity * best + margin_weight * margin) + danger
    if p.policy == "gambler" and margin >= 3 and rng.random() < .25:
        raw += 3
    return min(cap, max(1, raw + rng.randint(-1, 1)))


def tuned_match(seed, cfg, strategy):
    people = [
        Person(i, policy, cfg.starting_cash, cfg.life, [cfg.starting_stock] * 3)
        for i, policy in enumerate((strategy, *PROFILES))
    ]
    env = Random(seed)
    order = env.sample(range(4), 4)
    weather = tuned_sky(Random(seed + 10**6), cfg)
    sky = [demand(w) for w in weather]
    prng = [Random(seed + (i + 2) * 10**6) for i in range(4)]
    first = duel_days = focal_auctions = focal_purchases = focal_days = 0
    profiles = AI_PROFILES[cfg.ai]
    for day in range(1, cfg.last_day + 1):
        need, tomorrow = sky[day - 1], sky[day]
        priority = {v: (i - day + 1) % 4 for i, v in enumerate(order)}
        for p in people:
            p.cash += cfg.income
        duel_days += len(people) == 2
        price = cfg.shop
        if len(people) == 2:
            if cfg.duel_shop is not None:
                price = cfg.duel_shop
            if cfg.duel_fourth == "both_no_shop_late" and day >= 18:
                price = math.inf
        lots = tuned_lots(env, cfg, len(people), weather[day - 1], day)
        scores = {}
        bids = {}
        player_lots = {}
        for p in people:
            missing = gap(p.stock, need)
            weights = profiles.get(p.policy, profiles["adaptive"])
            if len(people) == 2 and cfg.duel_self_pick:
                variants = [tuple(pack + (k,) for k in pack) for pack in lots]
                valued = [
                    max((tune_valuation(p, pack, need, tomorrow, weights, missing), pack)
                        for pack in pack_options)
                    for pack_options in variants
                ]
                options = [score for score, _ in valued]
                player_lots[p.name] = [pack for _, pack in valued]
            else:
                options = [tune_valuation(p, pack, need, tomorrow, weights, missing) for pack in lots]
                player_lots[p.name] = lots
            scores[p.name] = [score for score, _ in options]
            bids[p.name] = tune_bid(p, options, cfg, missing, price, prng[p.name])
        eligible = sorted(
            (p for p in people if bids[p.name]), key=lambda p: (-bids[p.name], priority[p.name])
        )
        left = list(range(len(lots)))
        for p in eligible:
            idx = max(left, key=scores[p.name].__getitem__)
            p.cash -= bids[p.name]
            p.stock = with_lot(p.stock, player_lots[p.name][idx])
            left.remove(idx)
        missing = {}
        for p in people:
            bought = emergency(p, need, price)
            if p.name == 0:
                focal_days += 1
                focal_auctions += bool(bids[0])
                focal_purchases += bought
            missing[p.name] = dusk(p, need, "plus")
        alive = [p for p in people if p.life > 0]
        if not alive:
            keys = {
                p.name: (p.life, -missing[p.name], sum(map(min, zip(p.stock, tomorrow))))
                for p in people
            }
            best = max(keys.values())
            contenders = [p for p in people if keys[p.name] == best]
            winner = min(contenders, key=lambda p: priority[p.name])
            return (day, winner.name, True, first or day,
                    focal_auctions, focal_purchases, focal_days, duel_days, len(contenders) > 1)
        if not first and len(alive) < 4:
            first = day
        if len(alive) == 1:
            return (day, alive[0].name, False, first,
                    focal_auctions, focal_purchases, focal_days, duel_days, False)
        people = alive
    raise AssertionError((seed, cfg, strategy, "exceeded proven bound"))


def tuning_stats(records):
    # Keep exact event counts, with thresholds evaluated before display rounding.
    n = len(records)
    winners = Counter(r[1] for r in records)
    duel = [r[7] for r in records if r[7]]
    return {
        "days": quantiles([r[0] for r in records]),
        "cliff": sum(r[3] >= 11 and r[0] - r[3] <= 1 for r in records),
        "first": statistics.median(r[3] for r in records),
        "first_by_10": sum(r[3] <= 10 for r in records),
        "ends_20_or_later": sum(r[0] >= 20 for r in records),
        "all_down_18_or_later": sum(r[0] >= 18 and r[2] for r in records),
        "duel_games": len(duel),
        "duel_median": statistics.median(duel) if duel else None,
        "wins": [winners[i] for i in range(4)],
        "all_down": sum(r[2] for r in records),
        "seat_end": sum(r[8] for r in records),
        "n": n,
    }


def evaluate_tuning(job):
    label, cfg, strategy, size, seed_start = job
    stats = tuning_stats([tuned_match(s, cfg, strategy) for s in range(seed_start, seed_start + size)])
    return label, strategy, stats


def tune_check():
    baseline = Tuning(weather="bridge", ai="legacy")
    for seed in range(30):
        for strategy in STRATEGIES:
            assert tuned_match(seed, baseline, strategy) == match(
                seed, "plus", strategy, "bridge", 5, True
            ), (seed, strategy)
    for seed in range(30):
        for params in [(2, 1, False), (2, 2, True), (3, 3, True)]:
            cfg = Tuning(duel_lots=params[0], duel_upgrades=params[1], duel_bias=params[2])
            sky = tuned_sky(Random(seed), cfg)
            assert cfg.bad_low <= len([w for w in sky[:17] if w != "clear"]) <= cfg.bad_high
            assert all(sum(demand(w)) == 5 for w in sky[17:])
            for n in range(2, 5):
                lots = tuned_lots(Random(seed), cfg, n, 1)
                assert len(lots) == (cfg.duel_lots if n == 2 else n)
                assert all(len(p) in (2, 3) and len(set(p)) == 2 for p in lots)
                assert sum(len(p) == 3 for p in lots) == (cfg.duel_upgrades if n == 2 else 1)


    for shape in ("split", "focused"):
        for schedule in (
            "always", "before18", "both_before18", "both_early_one_late", "both_no_shop_late"
        ):
            cfg = Tuning(duel_upgrades=2, duel_fourth=schedule, hard_shape=shape)
            sky = tuned_sky(Random(10), cfg)
            assert len(sky) >= cfg.last_day + 1
            assert all(sum(demand(w)) == 5 for w in sky[17:])
            for day in (17, 18, cfg.last_day):
                lots = tuned_lots(Random(11), cfg, 2, sky[day - 1], day)
                expected = [3] * (2 - fourth_count(schedule, day)) + [4] * fourth_count(schedule, day)
                assert sorted(map(len, lots)) == expected
                shop_supply = 0 if schedule == "both_no_shop_late" and day >= 18 else 2
                if day >= 18:
                    assert sum(expected) + shop_supply <= 9
    recommended = Tuning(
        opening_days=8, opening_bad=7, bad_low=0, bad_high=9, duel_upgrades=2,
        duel_bias=True, duel_fourth="both_before18",
    )
    assert recommended.last_day == 28
    assert 11 * 5 - 6 - 11 * 4 == recommended.life
    for seed in range(40):
        sky = tuned_sky(Random(seed), recommended)
        assert sum(w != "clear" for w in sky[:8]) == 7
        assert sum(demand(sky[16])) in (3, 4)
        assert sum(demand(sky[17])) == 5
        assert [len(pack) for pack in tuned_lots(Random(seed), recommended, 2, sky[16], 17)] == [4, 4]
        assert [len(pack) for pack in tuned_lots(Random(seed), recommended, 2, sky[17], 18)] == [3, 3]
    for seed in range(30):
        cfg = Tuning(duel_upgrades=2, duel_self_pick=True)
        match_end = tuned_match(seed, cfg, "adaptive")[0]
        assert match_end <= cfg.last_day


def tune_main():
    from concurrent.futures import ProcessPoolExecutor, as_completed
    from dataclasses import asdict
    import json
    import sys

    p = argparse.ArgumentParser()
    p.add_argument("--tune-configs", required=True)
    p.add_argument("--games", type=int, default=3000)
    p.add_argument("--seed-start", type=int, required=True)
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--only", nargs="+")
    args = p.parse_args()
    if args.games < 3000:
        p.error("at least 3000 games per configuration and strategy")
    with open(args.tune_configs) as f:
        configs = {key: Tuning(**value) for key, value in json.load(f).items()}
    if args.only:
        unknown = set(args.only) - configs.keys()
        if unknown:
            p.error("unknown configuration: " + ", ".join(sorted(unknown)))
        configs = {label: configs[label] for label in args.only}
    jobs = [
        (label, cfg, strategy, args.games, args.seed_start)
        for label, cfg in configs.items() for strategy in STRATEGIES
    ]
    print(json.dumps({"seed_start": args.seed_start, "n": args.games,
                      "configs": {k: asdict(v) for k, v in configs.items()}}), flush=True)
    results = {label: {} for label in configs}
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for task in as_completed([pool.submit(evaluate_tuning, job) for job in jobs]):
            label, strategy, stats = task.result()
            rows = results[label]
            rows[strategy] = stats
            if len(rows) != len(STRATEGIES):
                continue
            adaptive = rows["adaptive"]
            fixed = max(STRATEGIES[1:], key=lambda strategy: rows[strategy]["wins"][0])
            n = adaptive["n"]
            print(json.dumps({"label": label, "fixed_best": fixed, "stats": rows}), flush=True)
            print(label, adaptive["days"], f'cliff={adaptive["cliff"]/n:.1%}',
                  f'duel={adaptive["duel_median"]}',
                  'wins=' + "/".join(f"{w/n:.1%}" for w in adaptive["wins"]),
                  f'fixed={rows[fixed]["wins"][0]/n:.1%}',
                  f'all_down={adaptive["all_down"]/n:.1%}', file=sys.stderr, flush=True)

if __name__ == "__main__":
    import sys
    if "--tune-configs" in sys.argv:
        tune_main()
    elif "--tune-check" in sys.argv:
        self_check()
        tune_check()
        print("Legacy parity, deck, duel supply and day-18 ceiling checks passed.")
    else:
        main()
