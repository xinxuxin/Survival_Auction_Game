@testable import AuctionBots
@testable import AuctionRules
import Foundation
import Testing

@Suite struct SessionTests {
    func newSession(seed: UInt64 = 101) throws -> GameSession {
        try GameSession(setup: .standardTable(gameID: seed + 1, seed: seed))
    }

    @Test func computersLockTheirBidsBeforeTheHumanBids() throws {
        let session = try newSession()
        let today = try #require(session.state.today)
        #expect(session.state.phase == .bidding)
        #expect(session.waitingFor == [0])
        #expect(today.bids[0] == nil)
        #expect([1, 2, 3].allSatisfy { today.bids[$0] != nil })
        #expect(!today.revealed)
    }

    @Test func savingDuringBiddingKeepsComputerBids() throws {
        var original = try newSession(seed: 202)
        let sealed = original.state.today!.bids
        let data = try original.saveData()
        var restored = try GameSession.restore(data: data)

        #expect(restored.state.today!.bids == sealed)
        #expect(restored.commands == original.commands, "restore must not add or redo computer commands")
        #expect(restored.state == original.state && restored.events == original.events)
        #expect(restored.save() == original.save())

        // Both continue identically, event for event.
        let a = try original.submit(.bid(3), seat: 0)
        let b = try restored.submit(.bid(3), seat: 0)
        #expect(a == b)
        guard case .bidsRevealed(let bids, _) = a.first(where: { if case .bidsRevealed = $0 { true } else { false } }) else {
            Issue.record("no reveal"); return
        }
        for bid in bids where bid.seat != 0 { #expect(bid.amount == sealed[bid.seat]) }
    }

    @Test func restoreRejectsTamperedSaveData() throws {
        var save = try newSession().save()
        save.state.players[0].cash += 1
        let data = try save.encoded()
        #expect(throws: SaveError.replayMismatch("state differs from replay")) {
            try GameSession.restore(data: data)
        }
    }

    @Test func restoreRejectsOldRulesVersion() throws {
        var save = try newSession().save()
        let current = RuleConfig.currentRulesVersion
        save.rulesVersion = current - 1
        #expect(throws: SaveError.unsupportedRulesVersion(found: current - 1, supported: current)) {
            try GameSession.restore(save)
        }
    }

    @Test func restoredComputerBidCannotBeRecomputed() throws {
        let session = try newSession(seed: 203)
        let restored = try GameSession.restore(data: try session.saveData())
        // Whatever a bot would bid now, its sealed bid stands.
        let state = restored.state
        var copy = state
        for seat in 1...3 {
            #expect(throws: RuleError.alreadySubmitted(seat: seat)) {
                try Engine.apply(Command.make(.bid(0), by: .seat(seat), on: state), to: &copy)
            }
        }
        #expect(Autopilot.nextCommand(state) == nil, "no computer is pending after restore")
    }

    /// Regression (review finding 2): after the picks the leftover packs are discarded, so
    /// the market screen must not offer them. Seed 2: the human passes the auction on day 1
    /// and lands in the market.
    @Test func noLotIsAvailableInTheMarketAfterTheHumanPassed() throws {
        var session = try GameSession(setup: .standardTable(gameID: 3, seed: 2))
        let offered = try #require(session.state.view(for: 0)).lots
        #expect(try #require(session.state.view(for: 0)).availableLots == Array(offered.indices))
        let produced = try session.submit(.bid(0), seat: 0)
        #expect(session.state.phase == .market)
        #expect(session.state.day == 1)
        #expect(session.waitingFor == [0])
        #expect(produced.contains { if case .lotsDiscarded = $0 { true } else { false } })
        let view = try #require(session.state.view(for: 0))
        #expect(view.availableLots.isEmpty)
        #expect(view.lots == offered, "the original offer stays visible for the replay")
    }

    /// Full review (low): two sessions restored from one save share the game ID and the
    /// event count, so before branch IDs a command built on branch A was applied to branch B.
    /// Seed 1: bidding all cash puts the human first in the pick queue on day 1.
    @Test func commandFromAnotherBranchOfTheSameSaveIsRejected() throws {
        var original = try GameSession(setup: .standardTable(gameID: 1, seed: 1))
        try original.submit(.bid(original.state.players[0].cash), seat: 0)
        try #require(original.state.phase == .picking && original.waitingFor == [0])
        let data = try original.saveData()
        var a = try GameSession.restore(data: data)
        var b = try GameSession.restore(data: data)
        #expect(Set([original.branchID, a.branchID, b.branchID]).count == 3, "every restore is a new branch")
        #expect(a.state.eventCount == b.state.eventCount)

        let pickOnA = a.command(.pick(lot: 0), seat: 0)
        let untouched = b
        #expect(throws: SessionError.wrongBranch(expected: b.branchID, got: a.branchID)) { try b.submit(pickOnA) }
        #expect(throws: SessionError.wrongBranch(expected: b.branchID, got: original.branchID)) {
            try b.submit(original.command(.pick(lot: 0), seat: 0))
        }
        // A command bound to no branch is refused as well: it could come from anywhere.
        #expect(throws: SessionError.wrongBranch(expected: b.branchID, got: nil)) {
            try b.submit(Command.make(.pick(lot: 0), by: .seat(0), on: b.state))
        }
        #expect(b == untouched)

        // Each branch accepts its own commands, and the two now differ.
        try a.submit(pickOnA)
        try b.submit(.pick(lot: 1), seat: 0)
        #expect(a.events != b.events)
        // Logged commands carry no branch: the save does not depend on the session.
        #expect(a.commands.allSatisfy { $0.branchID == nil } && b.commands.allSatisfy { $0.branchID == nil })
        #expect(try GameSession.restore(data: try a.saveData()).state == a.state)
    }

    @Test func everyNewGameIsANewBranch() throws {
        let one = try newSession(seed: 7)
        let two = try newSession(seed: 7)
        #expect(one.state == two.state && one.branchID != two.branchID)
        var three = two
        #expect(throws: SessionError.wrongBranch(expected: three.branchID, got: one.branchID)) {
            try three.submit(one.command(.bid(1), seat: 0))
        }
    }

    @Test func humanCannotActForAComputerSeat() throws {
        var session = try newSession()
        #expect(throws: SessionError.notHumanSeat(2)) { try session.submit(.bid(1), seat: 2) }
    }

    @Test func gameRunsToTheEndAfterTheHumanIsOut() throws {
        var session = try newSession(seed: 404)
        var guardDays = 0
        while session.state.players[0].isAlive && session.state.phase != .finished {
            // A human who never bids and never shops.
            #expect(session.waitingFor == [0])
            switch session.state.phase {
            case .bidding: try session.submit(.bid(0), seat: 0)
            case .market: try session.submit(.passMarket, seat: 0)
            default: Issue.record("unexpected phase \(session.state.phase)"); return
            }
            guardDays += 1
            #expect(guardDays < 200)
        }
        #expect(session.state.phase == .finished, "the session finishes the game without the human")
        #expect(session.waitingFor.isEmpty)
        let result = try #require(session.state.result)
        #expect(result.day <= 28)
        #expect(session.events.last == .gameEnded(result))
        #expect(throws: SessionError.rule(.gameOver)) { try session.submit(.bid(0), seat: 0) }
    }

    @Test func sameSeedAndCommandsGiveTheSameGame() throws {
        var a = try newSession(seed: 505)
        var b = try newSession(seed: 505)
        while a.state.phase != .finished {
            guard a.state.players[0].isAlive else { break }
            let action: Action
            switch a.state.phase {
            case .bidding: action = .bid(min(2, a.state.players[0].cash))
            case .picking: action = .pick(lot: a.state.view(for: 0)!.availableLots.last!)
            default: action = .passMarket
            }
            try a.submit(action, seat: 0)
            try b.submit(action, seat: 0)
        }
        #expect(a.events == b.events)
        let replay = try GameSave.replay(setup: a.setup, commands: a.commands)
        #expect(replay.events == a.events)
        #expect(replay.state == a.state)
    }

    /// Computers decide from `view(for:)` and their own random stream only. In 24 games
    /// (three tables, both seatings), at every decision of every computer seat, the hidden
    /// information is replaced -- every weather card after tomorrow, and while bidding the
    /// other seats' sealed bids -- in four ways, and the command must not change.
    /// Mutation check (full review): a bot that reads the weather of the day after tomorrow
    /// fails this test.
    @Test func computersOnlyUsePublicAndOwnInformation() throws {
        var decisions = 0
        var biddingDecisions = 0
        for game in 0..<24 {
            let seed = UInt64(900 + game)
            let setup: GameSetup
            switch game % 3 {
            case 0: setup = Simulation.setup(seed: seed, strategy: .adaptive, rotation: .survivors)
            case 1: setup = GameSetup(gameID: seed, seed: seed, controllers: [.careful, .future, .gambler, .adaptive])
            default: setup = Simulation.setup(seed: seed, strategy: .b3, rotation: .fixedFour)
            }
            var state = try Engine.newGame(setup)
            try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var rng = Xoshiro256StarStar(seed: seed)
            while let next = Autopilot.nextCommand(state) {
                for seat in state.pendingSeats {
                    let honest = try #require(Autopilot.command(for: seat, in: state))
                    for variant in 0..<4 {
                        let hidden = Self.replacingHiddenInformation(of: seat, in: state, variant: variant, rng: &rng)
                        #expect(Autopilot.command(for: seat, in: hidden) == honest,
                                "game \(game) day \(state.day) \(state.phase) seat \(seat) variant \(variant)")
                    }
                    decisions += 1
                    if state.phase == .bidding { biddingDecisions += 1 }
                }
                try Engine.apply(next, to: &state)
            }
            #expect(state.phase == .finished)
        }
        #expect(decisions > 2000 && biddingDecisions > 1000, "\(decisions) decisions, \(biddingDecisions) bids")
    }

    /// `state` with what `seat` must not know replaced: the weather of every day after
    /// tomorrow and, while bidding, the other seats' sealed bids (present or not).
    static func replacingHiddenInformation(of seat: Int, in state: GameState, variant: Int,
                                           rng: inout Xoshiro256StarStar) -> GameState {
        var altered = state
        let cards = [Weather.clear] + ResourceKind.allCases.flatMap {
            [Weather(hazard: $0, hard: false), Weather(hazard: $0, hard: true)]
        }
        // `days[d - 1]` is day d: index `day + 1` is the day after tomorrow.
        for index in (state.day + 1)..<state.weather.days.count {
            let card = state.weather.days[index]
            switch variant {
            case 0: altered.weather.days[index] = .clear
            case 1: altered.weather.days[index] = Weather(hazard: card.hazard?.next ?? .water, hard: !card.hard)
            default: altered.weather.days[index] = rng.element(of: cards)
            }
        }
        if state.phase == .bidding, let today = state.today {
            for other in today.order where other != seat {
                let cash = state.players[other].cash
                switch variant {
                case 0: altered.today!.bids[other] = nil
                case 1: altered.today!.bids[other] = cash
                default: altered.today!.bids[other] = rng.uniform(below: 2) == 0 ? nil : rng.uniform(in: 0...cash)
                }
            }
        }
        return altered
    }
}

@Suite struct BotGameTests {
    @Test(arguments: [SeatRotation.survivors, .fixedFour])
    func realComputersFinishEveryGameByDay28(rotation: SeatRotation) {
        for seed in UInt64(0)..<2000 {
            for strategy in [SimStrategy.adaptive, .b3] {
                let state = Simulation.play(Simulation.setup(seed: seed, strategy: strategy, rotation: rotation))
                #expect(state.phase == .finished)
                #expect((state.result?.day ?? 99) <= 28)
                #expect(state.players.allSatisfy { $0.cash >= 0 })
            }
        }
    }

    /// `Simulation.trace` (the input of design/reference/replay_trace.py) describes the
    /// same game as `Simulation.run`, day by day.
    @Test(arguments: [(UInt64(510_000), SimStrategy.adaptive, SeatRotation.survivors), (510_001, .b3, .fixedFour)])
    func traceRecordsTheSimulatedGame(seed: UInt64, strategy: SimStrategy, rotation: SeatRotation) {
        let trace = Simulation.trace(seed: seed, strategy: strategy, rotation: rotation)
        let record = Simulation.run(seed: seed, strategy: strategy, rotation: rotation)
        #expect(trace.result == GameTrace.Result(endDay: record.endDay, winner: record.winner, allDown: record.allDown,
                                                 firstElimination: record.firstElimination, duelDays: record.duelDays,
                                                 decidedBySeat: record.decidedBySeat))
        #expect(trace.seating == rotation.rawValue && trace.strategy == strategy.rawValue)
        #expect(trace.weather.count == RuleConfig.standard.lastDay + 1)
        #expect(trace.days.map(\.day) == Array(1...record.endDay))
        for day in trace.days {
            #expect(day.draws.map(\.seat) == day.seatOrder)
            #expect(day.lots.count == day.seatOrder.count)
            #expect((0..<4).allSatisfy { (day.bids[$0] != nil) == day.seatOrder.contains($0) })
            #expect(day.end.map(\.seat) == day.seatOrder.sorted())
        }
    }

    @Test func metricsFollowThePythonDefinitions() {
        func record(_ end: Int, first: Int, duel: Int = 0, winner: Int = 0, allDown: Bool = false) -> GameRecord {
            GameRecord(endDay: end, winner: winner, allDown: allDown, firstElimination: first,
                       duelDays: duel, decidedBySeat: false)
        }
        // Python: quantiles(ordered)[ceil(x * n) - 1]; cliff = first >= 11 and end - first <= 1.
        let records = (1...10).map { record($0 + 9, first: $0 + 8, duel: $0 % 3, winner: $0 % 4, allDown: $0 == 3) }
        let m = SimMetrics(records: records)
        #expect(m.days == [10, 14, 18, 19])
        #expect(m.cliff == 8)  // first = 11...18, all end one day later
        #expect(m.duelGames == 7)  // duel days 1,2,1,2,1,2,1 -> median 1
        #expect(m.duelMedian == 1)
        #expect(m.wins == [2, 3, 3, 2])
        #expect(m.allDown == 1)
        let even = SimMetrics(records: [record(10, first: 5, duel: 2), record(12, first: 5, duel: 5)])
        #expect(even.duelMedian == 3.5)
    }

    /// A computer-only game stepped command by command, with 0, 1, 7 or 1,000 cosmetic
    /// draws (from a new cosmetic stream each step) between commands, ends exactly like
    /// `Simulation.play`: the computers' private streams and the lots stream are not
    /// shifted by interface randomness. (Full review: the old test drew from a cosmetic
    /// copy between two identical calls, which could not fail.)
    @Test(arguments: [SimStrategy.adaptive, .b3])
    func cosmeticDrawsDoNotChangeASimulatedGame(strategy: SimStrategy) throws {
        let setup = Simulation.setup(seed: 77, strategy: strategy, rotation: .survivors)
        let plain = Simulation.play(setup)
        for draws in [0, 1, 7, 1000] {
            var state = try Engine.newGame(setup)
            try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var step: UInt64 = 0
            while let command = Autopilot.nextCommand(state) {
                var cosmetic = GameRandom.stream(seed: 77, purpose: .cosmetic, index: step)
                for _ in 0..<draws { _ = cosmetic.next() }
                step += 1
                try Engine.apply(command, to: &state)
            }
            #expect(state == plain, "\(draws) cosmetic draws per step changed the game")
        }
    }
}
