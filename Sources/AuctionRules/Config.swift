/// The three supply kinds. Raw values are array indices everywhere in the engine
/// (`stock[kind.rawValue]`) and match the Python reference (0 water, 1 food, 2 fuel).
public enum ResourceKind: Int, Codable, CaseIterable, Sendable, Comparable {
    case water = 0
    case food = 1
    case fuel = 2

    public static func < (a: ResourceKind, b: ResourceKind) -> Bool { a.rawValue < b.rawValue }

    /// Next kind in the water -> food -> fuel -> water ring.
    public var next: ResourceKind { ResourceKind(rawValue: (rawValue + 1) % 3)! }
}

public let kindCount = ResourceKind.allCases.count

/// How the public seat order advances each morning.
public enum SeatRotation: String, Codable, Sendable {
    /// Official rule (RULES-v2): the head of the order moves to the back every day and the
    /// order only rotates among survivors. Equivalently: today's first seat is the next
    /// living seat after yesterday's first seat in the opening ring. In a duel the first
    /// pick therefore alternates every day.
    case survivors
    /// Python reference semantics (`priority = (i - day + 1) % 4`): the head pointer
    /// advances over all four opening seats, dead or alive. Comparison runs only.
    case fixedFour = "fixed4"
}

/// Rule numbers. `RuleConfig.standard` is tuned configuration 52 (`52_holdout`) from
/// `design/reference/validation-configs.json`. A snapshot of the config is stored in
/// every save so an old game keeps playing by the numbers it started with.
public struct RuleConfig: Codable, Equatable, Sendable {
    /// Version of the rule *semantics* implemented by `Engine`. Saves record it and are
    /// rejected when it differs from `RuleConfig.currentRulesVersion`.
    public var rulesVersion: Int
    public var configID: String

    public var playerCount: Int
    public var startingCash: Int
    public var income: Int
    public var startingLife: Int
    public var startingStock: Int
    /// Units of each kind a player may keep overnight.
    public var stockCap: Int
    /// Emergency market: price of the single unit a player may buy per night.
    public var shopPrice: Int

    /// Days 1...openingDeckCards: a public deck of this many cards, `openingDeckBad` bad.
    public var openingDeckCards: Int
    public var openingDeckBad: Int
    /// The following `secondDeckCards` days: bad cards drawn uniformly from the range.
    public var secondDeckCards: Int
    public var secondDeckBadMin: Int
    public var secondDeckBadMax: Int
    /// From this day on every day is bad and "hard" (two kinds +1 each, five units total).
    public var hardDay: Int

    /// Duel packs before `hardDay`: two packs, each kind of the pair this many times.
    public var duelEarlyUnitsPerKind: Int

    public var seatRotation: SeatRotation

    public static let currentRulesVersion = 2

    public static let standard = RuleConfig(
        rulesVersion: currentRulesVersion,
        configID: "52_holdout",
        playerCount: 4,
        startingCash: 18,
        income: 7,
        startingLife: 5,
        startingStock: 1,
        stockCap: 2,
        shopPrice: 5,
        openingDeckCards: 8,
        openingDeckBad: 7,
        secondDeckCards: 9,
        secondDeckBadMin: 0,
        secondDeckBadMax: 9,
        hardDay: 18,
        duelEarlyUnitsPerKind: 2,
        seatRotation: .survivors
    )

    /// Latest day a game can reach (RULES-v2 "结束上界"): from `hardDay` on every night
    /// needs 5 units and a player gains at most 4 (3 from a pack, 1 from the market);
    /// starting that stretch with at most `3 * stockCap` stored units and `startingLife`
    /// life, all players are out after `3 * stockCap + startingLife` nights.
    /// Standard config: 17 + 6 + 5 = 28.
    public var lastDay: Int { hardDay - 1 + kindCount * stockCap + startingLife }

    /// Accepted ranges. Far wider than any tuning needs, and small enough that no sum in the
    /// engine can overflow: cash stays below `maxMoney * (1 + lastDay)`, stock below
    /// `stockCap + 2 * maxUnits + 1`, and the schedule has at most `lastDay + 1` days.
    public static let moneyRange = 0...1_000_000
    public static let priceRange = 1...1_000_000
    public static let lifeRange = 1...1_000
    public static let stockCapRange = 0...1_000
    public static let duelUnitsRange = 1...1_000
    /// Cards per weather deck (so `hardDay` is at most 2 * 1,000 + 1).
    public static let deckCardsRange = 0...1_000

    public func validate() throws(RuleError) {
        func check(_ ok: Bool, _ why: String) throws(RuleError) {
            if !ok { throw RuleError.invalidConfig(why) }
        }
        func check(_ value: Int, in range: ClosedRange<Int>, _ name: String) throws(RuleError) {
            try check(range.contains(value), "\(name) \(value) outside \(range.lowerBound)...\(range.upperBound)")
        }
        try check(rulesVersion == RuleConfig.currentRulesVersion, "unsupported rules version \(rulesVersion)")
        try check(playerCount == 4, "only four players are supported")
        // Ranges first: the cross-field checks below add these numbers.
        try check(startingCash, in: Self.moneyRange, "startingCash")
        try check(income, in: Self.moneyRange, "income")
        try check(shopPrice, in: Self.priceRange, "shopPrice")
        try check(startingLife, in: Self.lifeRange, "startingLife")
        try check(stockCap, in: Self.stockCapRange, "stockCap")
        try check(startingStock, in: 0...stockCap, "startingStock")
        try check(duelEarlyUnitsPerKind, in: Self.duelUnitsRange, "duelEarlyUnitsPerKind")
        try check(openingDeckCards, in: Self.deckCardsRange, "openingDeckCards")
        try check(secondDeckCards, in: Self.deckCardsRange, "secondDeckCards")
        try check(hardDay, in: 1...(2 * Self.deckCardsRange.upperBound + 1), "hardDay")
        try check(0 <= openingDeckBad && openingDeckBad <= openingDeckCards, "opening deck")
        try check(0 <= secondDeckBadMin && secondDeckBadMin <= secondDeckBadMax
                  && secondDeckBadMax <= secondDeckCards, "second deck")
        try check(openingDeckCards + secondDeckCards == hardDay - 1, "decks must cover days before hardDay")
    }
}
