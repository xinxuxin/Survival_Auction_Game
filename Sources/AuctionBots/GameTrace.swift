import AuctionRules

/// One simulated game as data for the game-by-game Python replay
/// (`design/reference/replay_trace.py`, `AuctionSim --export-trace`): the random inputs
/// Swift drew (seat ring, weather schedule, each day's packs and each computer's bid
/// randomness) and what happened each day, plus the result. The Python side feeds the
/// inputs to the unmodified reference `tuned_match` and compares the rest.
public struct GameTrace: Codable, Equatable, Sendable {
    /// One weather card (`hazard`: `ResourceKind.rawValue`, `nil` = clear).
    public struct Card: Codable, Equatable, Sendable {
        public var hazard: Int?
        public var hard: Bool
    }

    /// The two random inputs of a seat's bid that day (`BidRandomness`), drawn from the
    /// seat's private stream whether or not its policy uses them.
    public struct BidDraw: Codable, Equatable, Sendable {
        public var seat: Int
        /// IEEE-754 bits of `gamblerRoll`, so the Double crosses JSON exactly.
        public var rollBits: UInt64
        public var jitter: Int
    }

    /// A seat after the night: cash, life (not truncated) and stock kept.
    public struct SeatEnd: Codable, Equatable, Sendable {
        public var seat: Int
        public var cash: Int
        public var life: Int
        public var stock: [Int]
    }

    public struct Day: Codable, Equatable, Sendable {
        public var day: Int
        /// Living seats in today's public order (first wins ties).
        public var seatOrder: [Int]
        /// Tonight's need per kind.
        public var need: [Int]
        /// Packs offered, units per kind.
        public var lots: [[Int]]
        public var draws: [BidDraw]
        /// Revealed bid per seat (index = seat, `nil` = not playing today).
        public var bids: [Int?]
        /// Kind bought at the market per seat (index = seat), `nil` if none.
        public var market: [Int?]
        /// After the night, in seat order 0...3 (living seats only).
        public var end: [SeatEnd]
    }

    public struct Result: Codable, Equatable, Sendable {
        public var endDay: Int
        public var winner: Int
        public var allDown: Bool
        public var firstElimination: Int
        public var duelDays: Int
        public var decidedBySeat: Bool
    }

    public var seed: UInt64
    public var strategy: String
    public var seating: String
    public var configID: String
    public var rulesVersion: Int
    public var randomAlgorithm: String
    public var seatRing: [Int]
    /// `weather[d - 1]` is day d, through `lastDay + 1`.
    public var weather: [Card]
    public var days: [Day]
    public var result: Result
}

extension Simulation {
    /// Plays the game exactly like `run` and records it as a `GameTrace`.
    public static func trace(seed: UInt64, strategy: SimStrategy, rotation: SeatRotation) -> GameTrace {
        let setup = setup(seed: seed, strategy: strategy, rotation: rotation)
        var events: [GameEvent] = []
        var state: GameState
        do {
            state = try Engine.newGame(setup)
            events = try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
        } catch {
            preconditionFailure("simulation setup rejected: \(error)")
        }
        Autopilot.run(&state) { _, produced in events += produced }

        let seats = setup.controllers.count
        var days: [GameTrace.Day] = []
        var cash = Array(repeating: setup.config.startingCash, count: seats)
        for event in events {
            switch event {
            case .dayStarted(let day, let order):
                let draws = order.map { seat in
                    let r = Autopilot.randomness(seed: seed, seat: seat, day: day)
                    return GameTrace.BidDraw(seat: seat, rollBits: r.gamblerRoll.bitPattern, jitter: r.jitter)
                }
                days.append(GameTrace.Day(day: day, seatOrder: order, need: [], lots: [], draws: draws,
                                          bids: Array(repeating: nil, count: seats),
                                          market: Array(repeating: nil, count: seats), end: []))
            case .incomePaid(let seat, _, let after), .lotPicked(let seat, _, _, _, let after):
                cash[seat] = after
            case .forecast(_, _, let need, _, _):
                days[days.count - 1].need = need
            case .lotsOffered(_, let lots):
                days[days.count - 1].lots = lots.map(\.units)
            case .bidsRevealed(let bids, _):
                for bid in bids { days[days.count - 1].bids[bid.seat] = bid.amount }
            case .marketBought(let seat, let kind, _, let after):
                cash[seat] = after
                days[days.count - 1].market[seat] = kind.rawValue
            case .nightSettled(let report):
                days[days.count - 1].end.append(GameTrace.SeatEnd(seat: report.seat, cash: cash[report.seat],
                                                                  life: report.lifeAfter, stock: report.stockAfter))
            default:
                break
            }
        }
        let record = record(state)
        return GameTrace(
            seed: seed, strategy: strategy.rawValue, seating: rotation.rawValue,
            configID: setup.config.configID, rulesVersion: state.rulesVersion,
            randomAlgorithm: state.randomAlgorithm, seatRing: state.seatRing,
            weather: state.weather.days.map { GameTrace.Card(hazard: $0.hazard?.rawValue, hard: $0.hard) },
            days: days,
            result: GameTrace.Result(endDay: record.endDay, winner: record.winner, allDown: record.allDown,
                                     firstElimination: record.firstElimination, duelDays: record.duelDays,
                                     decidedBySeat: record.decidedBySeat))
    }
}
