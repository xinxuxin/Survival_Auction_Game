@testable import AuctionRules
import Testing

/// `RuleConfig.validate()` bounds: every number stays in a range in which no sum or
/// product inside the engine can overflow.
@Suite struct ConfigTests {
    @Test func standardConfigIsValid() throws {
        try RuleConfig.standard.validate()
    }

    /// Values the old validation let through and that trap later in the engine (cash +
    /// income, stock + lot, `lastDay`, the weather schedule length...).
    static let overflowing: [(String, @Sendable (inout RuleConfig) -> Void)] = [
        ("startingCash", { $0.startingCash = .max }),
        ("income", { $0.income = .max }),
        ("shopPrice", { $0.shopPrice = .max }),
        ("stockCap", { $0.stockCap = .max }),
        ("startingStock", { $0.stockCap = .max; $0.startingStock = .max }),
        ("startingLife", { $0.startingLife = .max }),
        ("duelEarlyUnitsPerKind", { $0.duelEarlyUnitsPerKind = .max }),
        ("days", { $0.openingDeckCards = .max - 10; $0.openingDeckBad = 0; $0.hardDay = .max }),
    ]

    @Test(arguments: overflowing.map(\.0))
    func overflowingValueIsRejected(field: String) {
        var config = RuleConfig.standard
        Self.overflowing.first { $0.0 == field }!.1(&config)
        do {
            try config.validate()
            Issue.record("\(field): validate() accepted \(config)")
        } catch {
            guard case .invalidConfig = error else { Issue.record("\(field): \(error)"); return }
        }
    }

    /// Every number at the top of its range: random legal play still finishes without an
    /// arithmetic trap.
    @Test func configAtTheUpperBoundsPlaysToTheEnd() throws {
        var config = RuleConfig.standard
        config.startingCash = RuleConfig.moneyRange.upperBound
        config.income = RuleConfig.moneyRange.upperBound
        config.shopPrice = RuleConfig.priceRange.upperBound
        config.stockCap = RuleConfig.stockCapRange.upperBound
        config.startingStock = config.stockCap
        config.startingLife = 3  // keeps the game short; life is only ever decremented
        config.duelEarlyUnitsPerKind = RuleConfig.duelUnitsRange.upperBound
        config.openingDeckCards = RuleConfig.deckCardsRange.upperBound
        config.openingDeckBad = config.openingDeckCards
        config.secondDeckCards = RuleConfig.deckCardsRange.upperBound
        config.secondDeckBadMax = config.secondDeckCards
        config.hardDay = config.openingDeckCards + config.secondDeckCards + 1
        try config.validate()
        for seed in UInt64(1)...3 {
            var state = try Engine.newGame(GameSetup(gameID: seed, seed: seed, config: config,
                                                     controllers: Array(repeating: .human, count: 4)))
            try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var rng = Xoshiro256StarStar(seed: seed)
            for _ in 0..<200_000 where state.phase != .finished {
                try Engine.apply(randomLegalCommand(state, &rng), to: &state)
            }
            #expect(state.phase == .finished)
            #expect(state.players.allSatisfy { $0.cash >= 0 })
        }
    }
}
