import AuctionRules

/// Seat 0 strategies of the Python reference (`STRATEGIES`).
public enum SimStrategy: String, CaseIterable, Sendable {
    case adaptive, b0, b1, b3, b5, b8

    public var controller: ControllerKind {
        switch self {
        case .adaptive: return .adaptive
        case .b0: return .fixedBid(0)
        case .b1: return .fixedBid(1)
        case .b3: return .fixedBid(3)
        case .b5: return .fixedBid(5)
        case .b8: return .fixedBid(8)
        }
    }
}

/// One finished game, with the fields of the Python `tuned_match` record that the
/// metrics use.
public struct GameRecord: Equatable, Sendable {
    public var endDay: Int
    public var winner: Int
    public var allDown: Bool
    /// Python `first`: first day that ended with fewer than four alive (end day if all
    /// went down together on the first elimination night).
    public var firstElimination: Int
    public var duelDays: Int
    public var decidedBySeat: Bool
}

public enum Simulation {
    /// Python table: seat 0 = strategy, then careful, future, gambler.
    public static func setup(seed: UInt64, strategy: SimStrategy, rotation: SeatRotation) -> GameSetup {
        var config = RuleConfig.standard
        config.seatRotation = rotation
        return GameSetup(gameID: seed, seed: seed, config: config,
                         controllers: [strategy.controller, .careful, .future, .gambler])
    }

    /// Plays a game with computers only, through the same `Engine.apply` entry point.
    public static func play(_ setup: GameSetup) -> GameState {
        do {
            var state = try Engine.newGame(setup)
            try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            Autopilot.run(&state)
            return state
        } catch {
            preconditionFailure("simulation setup rejected: \(error)")
        }
    }

    public static func record(_ state: GameState) -> GameRecord {
        guard let result = state.result else { preconditionFailure("game not finished") }
        return GameRecord(endDay: result.day, winner: result.winner, allDown: result.allDown,
                          firstElimination: state.stats.firstEliminationDay ?? result.day,
                          duelDays: state.stats.duelDays, decidedBySeat: result.decidedBy == .seatOrder)
    }

    public static func run(seed: UInt64, strategy: SimStrategy, rotation: SeatRotation) -> GameRecord {
        record(play(setup(seed: seed, strategy: strategy, rotation: rotation)))
    }
}

/// Same definitions as Python `tuning_stats` / `quantiles`.
public struct SimMetrics: Codable, Equatable, Sendable {
    public var games: Int
    /// Game length P10 / P50 / P90 / max (Python: `ordered[ceil(x * n) - 1]`).
    public var days: [Int]
    /// "Cliff": nobody out in the first 10 days (`first >= 11`) and the game ends within
    /// one day of the first elimination (`end - first <= 1`).
    public var cliff: Int
    public var duelGames: Int
    /// Median duel length over games that had a duel (Python `statistics.median`).
    public var duelMedian: Double?
    /// Wins per seat (0 = strategy, 1 careful, 2 future, 3 gambler).
    public var wins: [Int]
    public var allDown: Int
    public var seatDecided: Int

    public init(records: [GameRecord]) {
        games = records.count
        let ordered = records.map(\.endDay).sorted()
        days = [0.10, 0.50, 0.90, 1.0].map { x in
            ordered.isEmpty ? 0 : ordered[Int((x * Double(ordered.count)).rounded(.up)) - 1]
        }
        cliff = records.filter { $0.firstElimination >= 11 && $0.endDay - $0.firstElimination <= 1 }.count
        let duels = records.map(\.duelDays).filter { $0 > 0 }.sorted()
        duelGames = duels.count
        if duels.isEmpty {
            duelMedian = nil
        } else if duels.count % 2 == 1 {
            duelMedian = Double(duels[duels.count / 2])
        } else {
            duelMedian = Double(duels[duels.count / 2 - 1] + duels[duels.count / 2]) / 2
        }
        wins = (0..<4).map { seat in records.filter { $0.winner == seat }.count }
        allDown = records.filter(\.allDown).count
        seatDecided = records.filter(\.decidedBySeat).count
    }

    public func rate(_ count: Int) -> Double { games == 0 ? 0 : Double(count) / Double(games) }
}

/// RULES-v2 playability targets, evaluated on the simulation table (adaptive player in
/// seat 0 against the three computers) plus the fixed-bid strategies.
public struct PlayabilityCheck: Codable, Equatable, Sendable {
    public var name: String
    public var value: String
    public var target: String
    public var pass: Bool
}

public enum Playability {
    /// `results` must contain all six strategies.
    public static func evaluate(_ results: [SimStrategy: SimMetrics]) -> [PlayabilityCheck] {
        guard let a = results[.adaptive], SimStrategy.allCases.allSatisfy({ results[$0] != nil }) else { return [] }
        func pct(_ x: Double) -> String { String(format: "%.2f%%", x * 100) }
        let wins = a.wins.map(a.rate)
        let fixed = SimStrategy.allCases.dropFirst().map { ($0, results[$0]!.rate(results[$0]!.wins[0])) }
        let bestFixed = fixed.max { $0.1 < $1.1 }!
        return [
            PlayabilityCheck(name: "game length P10 <= 12 and P90 >= 20",
                             value: "P10 \(a.days[0]), P90 \(a.days[2])", target: "P10 <= 12, P90 >= 20",
                             pass: a.days[0] <= 12 && a.days[2] >= 20),
            PlayabilityCheck(name: "cliff rate", value: pct(a.rate(a.cliff)), target: "< 10%",
                             pass: a.rate(a.cliff) < 0.10),
            PlayabilityCheck(name: "duel median days", value: a.duelMedian.map { String($0) } ?? "-", target: ">= 2",
                             pass: (a.duelMedian ?? 0) >= 2),
            PlayabilityCheck(name: "each computer wins >= 15%, adaptive <= 45%",
                             value: wins.map(pct).joined(separator: " / "), target: "careful/future/gambler >= 15%, adaptive <= 45%",
                             pass: wins[1...].allSatisfy { $0 >= 0.15 } && wins[0] <= 0.45),
            PlayabilityCheck(name: "no fixed bid beats adaptive",
                             value: "best \(bestFixed.0.rawValue) \(pct(bestFixed.1)) vs adaptive \(pct(wins[0]))",
                             target: "every fixed bid <= adaptive", pass: fixed.allSatisfy { $0.1 <= wins[0] }),
            PlayabilityCheck(name: "all-down rate", value: pct(a.rate(a.allDown)), target: "<= 15%",
                             pass: a.rate(a.allDown) <= 0.15),
        ]
    }
}
