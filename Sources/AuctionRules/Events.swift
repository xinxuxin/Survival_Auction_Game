public struct SeatBid: Codable, Equatable, Sendable {
    public var seat: Int
    public var amount: Int
}

public struct NightReport: Codable, Equatable, Sendable {
    public var seat: Int
    public var need: [Int]
    /// Units of need that were covered.
    public var satisfied: Int
    /// Units of need that were not covered (= life lost).
    public var shortage: Int
    public var lifeAfter: Int
    /// Stock kept after the night (capped at `stockCap` per kind).
    public var stockAfter: [Int]
    /// Units thrown away because of the cap.
    public var discarded: Int
}

/// Ordered, Codable game log. `Engine.apply` returns the events it produced; their
/// running count is `GameState.eventCount`.
public enum GameEvent: Codable, Equatable, Sendable {
    case gameStarted(gameID: UInt64, rulesVersion: Int, configID: String, seatRing: [Int],
                     openingDeck: DeckInfo, secondDeck: DeckInfo)
    case dayStarted(day: Int, seatOrder: [Int])
    case incomePaid(seat: Int, amount: Int, cashAfter: Int)
    case forecast(day: Int, today: Weather, needToday: [Int], tomorrow: Weather, needTomorrow: [Int])
    case lotsOffered(day: Int, lots: [Lot])
    /// A bid was locked in; the amount stays secret until `bidsRevealed`.
    case bidSealed(seat: Int)
    /// All bids in today's seat order, followed by the resulting pick order.
    case bidsRevealed(bids: [SeatBid], pickOrder: [Int])
    case lotPicked(seat: Int, lot: Int, units: [Int], paid: Int, cashAfter: Int)
    case lotsDiscarded(lots: [Int])
    case marketBought(seat: Int, kind: ResourceKind, price: Int, cashAfter: Int)
    /// `automatic`: the seat had nothing to buy or could not afford it.
    case marketPassed(seat: Int, automatic: Bool)
    case nightSettled(NightReport)
    /// Life at 0 or below after the night (rule 5). On an all-down night this includes the
    /// winner, so every fallen seat gets one, followed by `allDownWinner`.
    case playerEliminated(seat: Int, day: Int)
    /// Everybody still in went down on the same night; the rule-6 tie-break picked `seat`
    /// at level `decidedBy`. Comes after that night's `playerEliminated` events and right
    /// before `gameEnded`.
    case allDownWinner(seat: Int, day: Int, decidedBy: TieBreakLevel)
    case gameEnded(GameResult)
}
