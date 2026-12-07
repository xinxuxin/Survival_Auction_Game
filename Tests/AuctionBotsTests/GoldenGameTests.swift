@testable import AuctionBots
@testable import AuctionRules
import Foundation
import Testing

/// Golden games: whole games for fixed seeds pinned by a hash of their event log, plus a
/// real save of the current format committed under `Fixtures/`.
///
/// When these fail, a seed now plays differently (or a save no longer loads). That is only
/// allowed together with a version bump in the same change:
/// - rules change -> bump `RuleConfig.currentRulesVersion`;
/// - any change in which random numbers are drawn or in what order -> bump
///   `RandomAlgorithm.current`;
/// - save layout change -> bump `GameSave.currentFormat`;
/// then update the constants below (the failure message prints the new values) and
/// regenerate the fixture save with
/// `GOLDEN_WRITE_FIXTURE=1 scripts/test.sh --filter GoldenGameTests`.
/// A computer-behaviour change also moves the hashes; say so in the commit.
@Suite struct GoldenGameTests {
    struct Golden: Equatable, CustomStringConvertible {
        var eventHash: UInt64
        var events: Int
        var endDay: Int
        var winner: Int
        var allDown: Bool

        var description: String {
            "Golden(eventHash: 0x\(String(eventHash, radix: 16, uppercase: true)), events: \(events), "
                + "endDay: \(endDay), winner: \(winner), allDown: \(allDown))"
        }
    }

    enum Table: CustomStringConvertible {
        /// `GameSetup.standardTable`: the scripted human in seat 0 (`HumanScript`).
        case standard(seed: UInt64)
        /// `Simulation.setup`: computers only, survivor seating.
        case simulated(seed: UInt64, strategy: SimStrategy)

        var description: String {
            switch self {
            case .standard(let seed): return "standard table, seed \(seed)"
            case .simulated(let seed, let strategy): return "simulation \(strategy.rawValue), seed \(seed)"
            }
        }
    }

    /// Recorded from rules version 2, random algorithm "xoshiro256**+splitmix64-streams/1",
    /// save format 2. See the type comment before changing any of them.
    static let games: [(Table, Golden)] = [
        (.standard(seed: 1), Golden(eventHash: 0x6542_38F9_16E1_0AED, events: 244, endDay: 11, winner: 3, allDown: false)),
        (.standard(seed: 2), Golden(eventHash: 0x58EC_B856_D8E3_40A9, events: 384, endDay: 18, winner: 3, allDown: true)),
        (.simulated(seed: 510_000, strategy: .adaptive), Golden(eventHash: 0x1D55_8B91_BB37_0C41, events: 378, endDay: 17, winner: 0, allDown: false)),
        (.simulated(seed: 510_001, strategy: .b3), Golden(eventHash: 0xF568_6359_A544_1AD9, events: 366, endDay: 19, winner: 3, allDown: false)),
        (.simulated(seed: 510_002, strategy: .b8), Golden(eventHash: 0x0E25_933E_9851_3CAC, events: 187, endDay: 8, winner: 3, allDown: false)),
    ]

    /// The fixture is game 0 (standard table, seed 1) saved on this morning, the human to bid.
    static let fixtureDay = 5
    static let fixtureName = "standard-table-seed1-day5.json"

    /// A deterministic human: bids 2-4 (at most its cash), takes the pack with the most
    /// units (lowest index on ties), buys the first short kind when it can.
    static func humanAction(_ session: GameSession) -> Action {
        let view = session.state.view(for: 0)!
        switch view.phase {
        case .bidding:
            return .bid(min(view.cash, 2 + view.day % 3))
        case .picking:
            var best = view.availableLots[0]
            for lot in view.availableLots where view.lots[lot].total > view.lots[best].total { best = lot }
            return .pick(lot: best)
        default:
            let short = ResourceKind.allCases.first { view.stock[$0.rawValue] < view.needToday[$0.rawValue] }
            if let short, view.cash >= view.shopPrice { return .buy(short) }
            return .passMarket
        }
    }

    /// Plays the scripted human until `stop` is true or the game ends.
    static func playHuman(_ session: inout GameSession, until stop: (GameSession) -> Bool = { _ in false }) throws {
        while !session.waitingFor.isEmpty && !stop(session) {
            try session.submit(humanAction(session), seat: 0)
        }
    }

    static func events(of table: Table) throws -> [GameEvent] {
        switch table {
        case .standard(let seed):
            var session = try GameSession(setup: .standardTable(gameID: seed, seed: seed))
            try playHuman(&session)
            return session.events
        case .simulated(let seed, let strategy):
            let setup = Simulation.setup(seed: seed, strategy: strategy, rotation: .survivors)
            var state = try Engine.newGame(setup)
            var events = try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            Autopilot.run(&state) { _, produced in events += produced }
            return events
        }
    }

    static func golden(_ events: [GameEvent]) throws -> Golden {
        guard case .gameEnded(let result) = events.last else { throw GoldenError.unfinished }
        return Golden(eventHash: try eventHash(events), events: events.count, endDay: result.day,
                      winner: result.winner, allDown: result.allDown)
    }

    enum GoldenError: Error { case unfinished }

    /// FNV-1a (64 bit) of the JSON encoding (sorted keys) of the event log.
    static func eventHash(_ events: [GameEvent]) throws -> UInt64 {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        var hash: UInt64 = 0xCBF2_9CE4_8422_2325
        for byte in try encoder.encode(events) {
            hash ^= UInt64(byte)
            hash &*= 0x0000_0100_0000_01B3
        }
        return hash
    }

    static var fixtureURL: URL {
        URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("Fixtures").appendingPathComponent(fixtureName)
    }

    /// The fixture save as the current code writes it.
    static func freshFixtureSession() throws -> GameSession {
        guard case .standard(let seed) = games[0].0 else { preconditionFailure("game 0 is the standard table") }
        var session = try GameSession(setup: .standardTable(gameID: seed, seed: seed))
        try playHuman(&session) { $0.state.day == fixtureDay && $0.state.phase == .bidding }
        return session
    }

    @Test func versionsTheGoldenValuesWereRecordedWith() {
        // Bumping one of these invalidates the golden games and the fixture: update them too.
        #expect(RuleConfig.currentRulesVersion == 2)
        #expect(RandomAlgorithm.current == "xoshiro256**+splitmix64-streams/1")
        #expect(GameSave.currentFormat == 2)
    }

    @Test(arguments: 0..<games.count)
    func goldenGamePlaysExactlyAsRecorded(index: Int) throws {
        let (table, expected) = Self.games[index]
        let events = try Self.events(of: table)
        let actual = try Self.golden(events)
        #expect(actual == expected, "\(table): got \(actual)")
        // The log replays to the same game.
        if case .standard(let seed) = table {
            var session = try GameSession(setup: .standardTable(gameID: seed, seed: seed))
            try Self.playHuman(&session)
            #expect(try GameSave.replay(setup: session.setup, commands: session.commands).events == events)
        }
    }

    @Test func committedSaveLoadsAndReplaysToTheGoldenGame() throws {
        let fresh = try Self.freshFixtureSession()
        if ProcessInfo.processInfo.environment["GOLDEN_WRITE_FIXTURE"] == "1" {
            try FileManager.default.createDirectory(at: Self.fixtureURL.deletingLastPathComponent(),
                                                    withIntermediateDirectories: true)
            try fresh.saveData().write(to: Self.fixtureURL)
        }
        let data = try Data(contentsOf: Self.fixtureURL)
        // Loading checks format, rules version and random algorithm, then replays every
        // command and requires the saved events and state.
        var restored = try GameSession.restore(data: data)
        #expect(restored.state.day == Self.fixtureDay && restored.state.phase == .bidding)
        #expect(restored.waitingFor == [0])
        #expect(try GameSave.decode(data) == fresh.save(), "the current code writes a different save for this game")
        // Played on, it is golden game 0.
        try Self.playHuman(&restored)
        #expect(try Self.golden(restored.events) == Self.games[0].1)
    }
}
