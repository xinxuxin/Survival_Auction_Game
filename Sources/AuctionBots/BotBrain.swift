import AuctionRules

/// Bidding personality. Numbers are the "balanced" profiles of the Python reference
/// (`BALANCED_PROFILES` in design/reference/sim_design.py) and RULES-v2 "电脑估值".
public struct BotProfile: Equatable, Sendable {
    public var name: String
    /// Weight of tonight's filled gap ("当晚权重").
    public var tonightWeight: Double
    /// Weight of added effective stock for tomorrow night ("明晚权重").
    public var tomorrowWeight: Double
    /// "强度": multiplies the best pack's score.
    public var intensity: Double
    /// "差价系数": multiplies (best score - second score).
    public var marginWeight: Double
    public var isCareful: Bool
    public var isGambler: Bool

    public static let careful = BotProfile(name: "careful", tonightWeight: 5, tomorrowWeight: 1.7,
                                           intensity: 0.37, marginWeight: 0.25, isCareful: true, isGambler: false)
    public static let future = BotProfile(name: "future", tonightWeight: 4, tomorrowWeight: 3,
                                          intensity: 0.37, marginWeight: 0.29, isCareful: false, isGambler: false)
    public static let gambler = BotProfile(name: "gambler", tonightWeight: 5, tomorrowWeight: 1.2,
                                           intensity: 0.42, marginWeight: 0.33, isCareful: false, isGambler: true)
    /// Simulator stand-in for a human who adapts to the situation (seat 0 in the
    /// RULES-v2 simulation table).
    public static let adaptive = BotProfile(name: "adaptive", tonightWeight: 5, tomorrowWeight: 1.8,
                                            intensity: 0.38, marginWeight: 0.30, isCareful: false, isGambler: false)
}

/// The two random inputs of a bid, drawn up front so the formula is a pure function
/// (and can be checked against Python with the randomness fixed).
public struct BidRandomness: Equatable, Sendable {
    /// Uniform [0, 1). The gambler adds 3 when its margin is at least 3 and `roll < 0.25`.
    public var gamblerRoll: Double
    /// -1, 0 or +1 ("±1 随机浮动").
    public var jitter: Int

    public init(gamblerRoll: Double, jitter: Int) {
        self.gamblerRoll = gamblerRoll
        self.jitter = jitter
    }

    /// Draws both values (always both, in this order) from the bot's private stream.
    public static func draw(_ rng: inout Xoshiro256StarStar) -> BidRandomness {
        let roll = rng.nextUnitDouble()
        let jitter = rng.uniform(below: 3) - 1
        return BidRandomness(gamblerRoll: roll, jitter: jitter)
    }
}

public struct LotValue: Equatable, Sendable {
    public var score: Double
    /// Units still missing tonight after taking the lot.
    public var gapAfter: Int
}

/// Formulas ported line by line from `tune_valuation` and `tune_bid` (ai = "balanced").
/// Arithmetic is kept in the same order as Python so the Doubles are bit-identical.
public enum BotBrain {
    public static func missing(stock: [Int], need: [Int]) -> Int {
        (0..<kindCount).reduce(0) { $0 + max(0, need[$1] - stock[$1]) }
    }

    /// Score = (filled gap tonight) * tonightWeight + (added effective stock tomorrow) * tomorrowWeight.
    public static func value(stock: [Int], lot: Lot, need: [Int], tomorrow: [Int],
                             profile: BotProfile, missing: Int) -> LotValue {
        var after = 0
        var reserve = 0
        for kind in 0..<kindCount {
            let before = stock[kind] - need[kind]
            let net = before + lot.units[kind]
            after += max(0, -net)
            reserve += min(max(0, net), tomorrow[kind]) - min(max(0, before), tomorrow[kind])
        }
        // Python: weights[0] * (missing - after) + weights[1] * reserve
        let score = profile.tonightWeight * Double(missing - after) + profile.tomorrowWeight * Double(reserve)
        return LotValue(score: score, gapAfter: after)
    }

    /// Profile bid (`tune_bid`, ai = "balanced"). `values` holds one entry per offered lot
    /// (at least two lots are always offered).
    public static func bid(profile: BotProfile, cash: Int, life: Int, missing: Int, price: Int,
                           values: [LotValue], randomness: BidRandomness) -> Int {
        let sorted = values.map(\.score).sorted(by: >)
        let best = sorted[0]
        let second = sorted.count > 1 ? sorted[1] : 0
        if best <= 0 { return 0 }
        let bestGap = values.map(\.gapAfter).min()!
        let canShop = cash >= price ? 1 : 0
        let unfilled = max(0, missing - canShop)

        // Keep the emergency market money if the best lot still leaves a gap.
        var cap = cash - (bestGap > 0 && cash >= price ? price : 0)
        if cap < 1 {
            // About to go out: allow spending everything if a lot reduces the gap.
            if unfilled >= life && bestGap < missing {
                cap = cash
            } else {
                return 0
            }
        }
        if profile.isCareful {
            // "当晚有缺口时，出价最多约为现金的 1/3"; otherwise at most cash/5 and never above 2.
            cap = min(cap, max(1, cash / (missing > 0 ? 3 : 5)))
            if missing == 0 { cap = min(cap, 2) }
        }
        if missing == 0 && cash <= price + 2 { return 0 }
        // "快出局时加价"
        let danger = unfilled >= life ? (profile.isGambler ? 4 : 2) : 0
        let margin = best - second
        var raw = 1 + Int(profile.intensity * best + profile.marginWeight * margin) + danger
        // "争先型在首选明显更好时随机加价"
        if profile.isGambler && margin >= 3 && randomness.gamblerRoll < 0.25 {
            raw += 3
        }
        // "±1 随机浮动"
        return min(cap, max(1, raw + randomness.jitter))
    }

    /// Lot to take among `available` (indices into `values`). Ties go to the lowest index,
    /// like Python `max(left, key=...)`, which returns the first maximum it meets.
    public static func pick(values: [LotValue], available: [Int]) -> Int {
        var bestIndex = available[0]
        for index in available.dropFirst() where values[index].score > values[bestIndex].score {
            bestIndex = index
        }
        return bestIndex
    }

    /// Emergency market (Python `emergency`): buy one unit of the first short kind in
    /// water, food, fuel order when cash allows. Every choice saves exactly one life point,
    /// so the label order is a fixed tie-break.
    public static func marketChoice(stock: [Int], need: [Int], cash: Int, price: Int) -> ResourceKind? {
        guard cash >= price else { return nil }
        return ResourceKind.allCases.first { stock[$0.rawValue] < need[$0.rawValue] }
    }
}
