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
        #expect(restored == original)

        // Both continue identically, event for event.
        let a = try original.submit(.bid(3), seat: 0)
        let b = try restored.submit(.bid(3), seat: 0)
        #expect(a == b)
        guard case .bidsRevealed(let bids, _) = a.first(where: { if case .bidsRevealed = $0 { true } else { false } }) else {
            Issue.record("no reveal"); return
        }
        for bid in bids where bid.seat != 0 { #expect(bid.amount == sealed[bid.seat]) }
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

    @Test func computersOnlyUsePublicAndOwnInformation() throws {
        let session = try GameSession(setup: GameSetup(gameID: 9, seed: 9, controllers: [.careful, .future, .gambler, .adaptive]))
        // Computers already acted through the whole game; replay the first day's decisions
        // against states with hidden information altered.
        var state = try Engine.newGame(session.setup)
        try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
        let honest = Autopilot.nextCommand(state)
        var altered = state
        for day in 2..<altered.weather.days.count { altered.weather.days[day] = .clear }  // beyond tomorrow
        #expect(Autopilot.nextCommand(altered) == honest)
        // Other seats' sealed bids are not visible to a computer either.
        var withBid = state
        try Engine.apply(Command.make(.bid(9), by: .seat(3), on: withBid), to: &withBid)
        var withOtherBid = state
        try Engine.apply(Command.make(.bid(0), by: .seat(3), on: withOtherBid), to: &withOtherBid)
        #expect(Autopilot.nextCommand(withBid)?.action == Autopilot.nextCommand(withOtherBid)?.action)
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

    @Test func uiRandomnessDoesNotChangeASimulatedGame() {
        let setup = Simulation.setup(seed: 77, strategy: .adaptive, rotation: .survivors)
        let plain = Simulation.play(setup)
        var cosmetic = GameRandom.stream(seed: 77, purpose: .cosmetic)
        for _ in 0..<1000 { _ = cosmetic.next() }
        #expect(Simulation.play(setup) == plain)
    }
}
