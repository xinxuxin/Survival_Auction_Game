/// Who decides for a seat. The engine only records it; `AuctionBots` interprets it.
public enum ControllerKind: Codable, Equatable, Hashable, Sendable {
    case human
    case careful
    case future
    case gambler
    /// The "adaptive" stand-in for a human used by the simulator (Python strategy "adaptive").
    case adaptive
    /// Always bids `min(cash, amount)` (Python strategies b0/b1/b3/b5/b8).
    case fixedBid(Int)

    public var isHuman: Bool { self == .human }
}

/// Everything needed to start (and later replay) a game.
public struct GameSetup: Codable, Equatable, Sendable {
    public var gameID: UInt64
    public var seed: UInt64
    public var config: RuleConfig
    /// One entry per seat (seat = index).
    public var controllers: [ControllerKind]

    public init(gameID: UInt64, seed: UInt64, config: RuleConfig = .standard, controllers: [ControllerKind]) {
        self.gameID = gameID
        self.seed = seed
        self.config = config
        self.controllers = controllers
    }

    /// Standard table: the human in seat 0 against careful, future and gambler.
    public static func standardTable(gameID: UInt64, seed: UInt64) -> GameSetup {
        GameSetup(gameID: gameID, seed: seed, controllers: [.human, .careful, .future, .gambler])
    }
}

public enum Phase: String, Codable, Sendable {
    /// Created, `start` not applied yet.
    case notStarted
    /// Every living player submits one sealed bid.
    case bidding
    /// Bidders pick packs one at a time (highest bid first, ties by today's seat order).
    case picking
    /// Every living player may buy one unit for tonight or pass.
    case market
    case finished
}

public struct PlayerState: Codable, Equatable, Sendable {
    public let seat: Int
    public let controller: ControllerKind
    public internal(set) var cash: Int
    /// Not truncated at zero: the all-down tie-break compares the raw value.
    public internal(set) var life: Int
    /// Units per kind (index = `ResourceKind.rawValue`).
    public internal(set) var stock: [Int]
    public internal(set) var eliminatedOnDay: Int?

    public var isAlive: Bool { eliminatedOnDay == nil }
}

/// State of the current day.
public struct DayState: Codable, Equatable, Sendable {
    public internal(set) var day: Int
    /// Living seats in today's public order (first = wins ties).
    public internal(set) var order: [Int]
    public internal(set) var weatherToday: Weather
    public internal(set) var weatherTomorrow: Weather
    public internal(set) var lots: [Lot]
    /// Seat that took each lot, if any.
    public internal(set) var takenBy: [Int?]
    /// Sealed bids, index = seat. Hidden from other players until revealed.
    public internal(set) var bids: [Int?]
    public internal(set) var revealed: Bool
    /// Seats still to pick, in picking order.
    public internal(set) var pickQueue: [Int]
    /// Market decision per seat (`true` once bought or passed).
    public internal(set) var marketDone: [Bool]

    public var demandToday: [Int] { weatherToday.demand }
    public var demandTomorrow: [Int] { weatherTomorrow.demand }
}

/// Which level of the all-down tie-break decided the winner.
public enum TieBreakLevel: String, Codable, Sendable {
    /// Highest remaining life (not truncated at zero).
    case life
    /// Most units satisfied tonight.
    case satisfiedTonight
    /// Most effective stock for tomorrow night: sum over kinds of min(stock, tomorrow's need).
    case tomorrowStock
    /// Earliest in today's seat order.
    case seatOrder
}

public struct GameResult: Codable, Equatable, Sendable {
    public var winner: Int
    public var day: Int
    /// Everybody still alive went down on the final night. Then every player, the winner
    /// included, is eliminated (`aliveSeats` is empty) and the tie-break picked `winner`.
    public var allDown: Bool
    /// Set when `allDown` (`nil` if only one player went down on that night).
    public var decidedBy: TieBreakLevel?
}

/// Bookkeeping used by the simulator metrics (Python `tuned_match` record fields).
public struct GameStats: Codable, Equatable, Sendable {
    /// First day that ended with fewer than `playerCount` players alive.
    public internal(set) var firstEliminationDay: Int?
    /// Days that started with exactly two players alive.
    public internal(set) var duelDays: Int
}

public struct GameState: Codable, Equatable, Sendable {
    public let setup: GameSetup
    public let rulesVersion: Int
    public let randomAlgorithm: String
    public internal(set) var phase: Phase
    public internal(set) var players: [PlayerState]
    /// Opening seat ring, drawn once (stream `.seating`).
    public internal(set) var seatRing: [Int]
    /// Index into `seatRing` of today's first seat.
    public internal(set) var headIndex: Int
    /// Hidden full schedule. Interfaces must only show `today`'s two forecast days.
    public internal(set) var weather: WeatherSchedule
    public internal(set) var today: DayState?
    /// Number of events emitted so far. Every command must quote it (`expectedEventCount`).
    public internal(set) var eventCount: Int
    public internal(set) var result: GameResult?
    public internal(set) var stats: GameStats

    public var config: RuleConfig { setup.config }
    public var gameID: UInt64 { setup.gameID }
    public var day: Int { today?.day ?? 0 }
    /// Seats not eliminated. After the game: `[winner]`, or empty after an all-down night.
    public var aliveSeats: [Int] { players.filter(\.isAlive).map(\.seat) }

    /// Seats whose input the engine is waiting for (empty when finished or not started).
    public var pendingSeats: [Int] {
        guard let today else { return [] }
        switch phase {
        case .bidding:
            return today.order.filter { today.bids[$0] == nil }.sorted()
        case .picking:
            return today.pickQueue.first.map { [$0] } ?? []
        case .market:
            return today.order.filter { !today.marketDone[$0] }.sorted()
        case .notStarted, .finished:
            return []
        }
    }
}
