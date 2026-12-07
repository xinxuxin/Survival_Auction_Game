@testable import AuctionRules
import Foundation
import Testing

/// Out-of-phase, unauthorised, duplicate, stale and post-elimination commands.
@Suite struct CommandValidationTests {
    @Test func duplicateBidInTheSameRoundIsRejected() throws {
        var state = startedGame()
        try act(&state, 1, .bid(2))
        expectRejected(state, seat: 1, .bid(3), .alreadySubmitted(seat: 1))
        #expect(state.today!.bids[1] == 2)
    }

    @Test func duplicateMarketDecisionIsRejected() throws {
        var state = startedGame(seed: 17)
        for seat in 0..<4 {
            state.players[seat].stock = [0, 0, 0]
            state.players[seat].cash = 20
        }
        skipToMarket(&state)
        #expect(state.pendingSeats.count == 4)
        try act(&state, 0, .passMarket)
        expectRejected(state, seat: 0, .passMarket, .alreadySubmitted(seat: 0))
        expectRejected(state, seat: 0, .buy(.water), .alreadySubmitted(seat: 0))
    }

    @Test func actionsInTheWrongPhaseAreRejected() throws {
        var state = startedGame()
        expectRejected(state, seat: 0, .pick(lot: 0), .wrongPhase(phase: .bidding, action: "pick"))
        expectRejected(state, seat: 0, .passMarket, .wrongPhase(phase: .bidding, action: "passMarket"))
        expectRejected(state, seat: 0, .buy(.fuel), .wrongPhase(phase: .bidding, action: "buy"))
        expectRejected(state, Command.make(.start, by: .system, on: state), .wrongPhase(phase: .bidding, action: "start"))
        for seat in state.today!.order { try act(&state, seat, .bid(1)) }
        expectRejected(state, seat: 0, .bid(1), .wrongPhase(phase: .picking, action: "bid"))
        let fresh = try Engine.newGame(.standardTable(gameID: 5, seed: 5))
        expectRejected(fresh, seat: 0, .bid(0), .wrongPhase(phase: .notStarted, action: "bid"))
    }

    @Test func actorMustMatchTheAction() throws {
        let state = startedGame()
        expectRejected(state, Command.make(.bid(1), by: .system, on: state), .actorNotAllowed(actor: .system, action: "bid"))
        let fresh = try Engine.newGame(.standardTable(gameID: 5, seed: 5))
        expectRejected(fresh, Command.make(.start, by: .seat(0), on: fresh), .actorNotAllowed(actor: .seat(0), action: "start"))
        expectRejected(state, seat: 4, .bid(0), .unknownSeat(4))
        expectRejected(state, seat: -1, .bid(0), .unknownSeat(-1))
    }

    @Test func commandForAnotherGameIsRejected() {
        let state = startedGame(seed: 1)
        let other = startedGame(seed: 2)
        let command = Command.make(.bid(1), by: .seat(0), on: other)
        var forged = command
        forged.expectedEventCount = state.eventCount
        expectRejected(state, forged, .wrongGame(expected: state.gameID, got: other.gameID))
    }

    @Test func staleCommandFromEarlierInTheDayIsRejected() throws {
        var state = startedGame()
        let early = Command.make(.bid(4), by: .seat(2), on: state)
        try act(&state, 1, .bid(1))  // the game moved on
        expectRejected(state, early, .staleCommand(expectedEventCount: state.eventCount, got: early.expectedEventCount))
    }

    @Test func commandFromThePreviousDayIsRejected() throws {
        var state = startedGame(seed: 3)
        makeImmortal(&state)
        let order = state.today!.order
        for seat in order { try act(&state, seat, .bid(2)) }
        let yesterdayPick = Command.make(.pick(lot: 0), by: .seat(order[0]), on: state)
        finishDay(&state)
        #expect(state.day == 2)
        expectRejected(state, yesterdayPick,
                       .staleCommand(expectedEventCount: state.eventCount, got: yesterdayPick.expectedEventCount))
        // Even with a current token the old pick is out of phase on the new day.
        var refreshed = yesterdayPick
        refreshed.expectedEventCount = state.eventCount
        expectRejected(state, refreshed, .wrongPhase(phase: .bidding, action: "pick"))
    }

    @Test func eliminatedPlayerCannotAct() throws {
        var state = startedGame(seed: 9)
        makeImmortal(&state)
        let out = state.today!.order[0]
        state.players[out].life = 1
        state.players[out].stock = [0, 0, 0]
        state.players[out].cash = 0
        finishDay(&state)
        #expect(!state.players[out].isAlive)
        expectRejected(state, seat: out, .bid(0), .playerEliminated(seat: out))
        skipToMarket(&state)
        expectRejected(state, seat: out, .passMarket, .playerEliminated(seat: out))
    }

    @Test func nothingIsAcceptedAfterTheGameEnds() throws {
        let (state, _) = try allDownNight([(1, [0, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0])])
        #expect(state.phase == .finished)
        let winner = state.result!.winner
        expectRejected(state, seat: winner, .bid(0), .gameOver)
    }
}

@Suite struct ReplayAndSaveTests {
    /// Random legal play, recording every command.
    func randomGame(seed: UInt64, stopAfter: Int = .max) -> (GameSetup, [Command], [GameEvent], GameState) {
        let setup = GameSetup(gameID: seed, seed: seed, controllers: Array(repeating: .human, count: 4))
        var state = try! Engine.newGame(setup)
        var commands = [Command.make(.start, by: .system, on: state)]
        var events = try! Engine.apply(commands[0], to: &state)
        var rng = Xoshiro256StarStar(seed: seed ^ 0xABCD)
        while state.phase != .finished && commands.count < stopAfter {
            let command = randomLegalCommand(state, &rng)
            events += try! Engine.apply(command, to: &state)
            commands.append(command)
        }
        return (setup, commands, events, state)
    }

    @Test func seedPlusCommandsReplaysEventForEvent() throws {
        for seed in UInt64(1)...25 {
            let (setup, commands, events, state) = randomGame(seed: seed)
            let replay = try GameSave.replay(setup: setup, commands: commands)
            #expect(replay.events == events)
            #expect(replay.state == state)
        }
    }

    @Test func saveRoundTripsThroughJSONAtAnyPoint() throws {
        for stop in [1, 5, 9, 40, 200] {
            let (setup, commands, events, state) = randomGame(seed: 77, stopAfter: stop)
            let save = GameSave(setup: setup, commands: commands, events: events, state: state)
            let loaded = try GameSave.decode(try save.encoded()).verified()
            #expect(loaded == save)
        }
    }

    @Test func saveFromAnotherRulesVersionIsRejected() throws {
        let (setup, commands, events, state) = randomGame(seed: 78, stopAfter: 10)
        var save = GameSave(setup: setup, commands: commands, events: events, state: state)
        save.rulesVersion = 1
        #expect(throws: SaveError.unsupportedRulesVersion(found: 1, supported: 2)) { try save.verified() }

        // The config snapshot carries the version too; a mismatch there is rejected as well.
        var snapshot = GameSave(setup: setup, commands: commands, events: events, state: state)
        snapshot.setup.config.rulesVersion = 3
        #expect(throws: SaveError.unsupportedRulesVersion(found: 3, supported: 2)) { try snapshot.verified() }

        // Same through JSON, as an app would see it.
        var json = try JSONSerialization.jsonObject(with: try save.encoded()) as! [String: Any]
        json["rulesVersion"] = 99
        let data = try JSONSerialization.data(withJSONObject: json)
        #expect(throws: SaveError.unsupportedRulesVersion(found: 99, supported: 2)) {
            try GameSave.decode(data).verified()
        }
    }

    @Test func saveFromAnotherRandomAlgorithmIsRejected() {
        let (setup, commands, events, state) = randomGame(seed: 79, stopAfter: 10)
        var save = GameSave(setup: setup, commands: commands, events: events, state: state)
        save.randomAlgorithm = "mt19937/1"
        #expect(throws: SaveError.unsupportedRandomAlgorithm(found: "mt19937/1", supported: RandomAlgorithm.current)) {
            try save.verified()
        }
    }

    @Test func futureSaveFormatIsReportedAsUnsupportedFormat() {
        // Only the version header is read before deciding; the body of a newer format may
        // look like anything.
        let future = GameSave.currentFormat + 1
        let data = Data(#"{"format":\#(future),"payload":[]}"#.utf8)
        #expect(throws: SaveError.unsupportedFormat(found: future, supported: GameSave.currentFormat)) {
            try GameSave.decode(data)
        }
    }

    @Test func previousSaveFormatIsRejectedByVersion() throws {
        // Format 2 changed the event log (all-down eliminations, per-kind night report,
        // market auto-pass reason). A format-1 save is refused by its header.
        #expect(GameSave.currentFormat == 2)
        let (setup, commands, events, state) = randomGame(seed: 81, stopAfter: 10)
        let save = GameSave(setup: setup, commands: commands, events: events, state: state)
        var json = try JSONSerialization.jsonObject(with: try save.encoded()) as! [String: Any]
        json["format"] = 1
        let data = try JSONSerialization.data(withJSONObject: json)
        #expect(throws: SaveError.unsupportedFormat(found: 1, supported: 2)) { try GameSave.decode(data) }
    }

    @Test func saveWithoutAVersionHeaderIsADecodingError() {
        for text in [#"{}"#, #"{"format":"2"}"#, #"[]"#, "not json"] {
            #expect(throws: SaveError.self) { try GameSave.decode(Data(text.utf8)) }
            do {
                _ = try GameSave.decode(Data(text.utf8))
            } catch {
                guard case .decoding = error else { Issue.record("\(text): \(error)"); continue }
            }
        }
    }

    @Test func tamperedSaveIsRejected() {
        let (setup, commands, events, state) = randomGame(seed: 80, stopAfter: 12)
        var save = GameSave(setup: setup, commands: commands, events: events, state: state)
        save.state.players[0].cash += 100
        #expect(throws: SaveError.replayMismatch("state differs from replay")) { try save.verified() }
        var edited = GameSave(setup: setup, commands: commands, events: events, state: state)
        edited.events.removeLast()
        #expect(throws: SaveError.replayMismatch("event log differs from replay")) { try edited.verified() }
    }
}

/// A random legal command for a pending seat. `eager` players always bid at least 1, take
/// the lot that fills most of tonight's gap and always shop: they survive as long as the
/// supply allows, which pushes games towards the day-28 bound.
func randomLegalCommand(_ state: GameState, _ rng: inout Xoshiro256StarStar, eager: Bool = false) -> Command {
    let seat = rng.element(of: state.pendingSeats)
    let view = state.view(for: seat)!
    let action: Action
    switch state.phase {
    case .bidding:
        if eager {
            action = .bid(view.cash == 0 ? 0 : rng.uniform(in: 1...view.cash))
        } else {
            action = .bid(rng.uniform(below: 3) == 0 ? 0 : rng.uniform(in: 0...view.cash))
        }
    case .picking:
        if eager {
            func filled(_ lot: Int) -> Int {
                (0..<3).reduce(0) { $0 + min(view.lots[lot].units[$1], max(0, view.needToday[$1] - view.stock[$1])) }
            }
            action = .pick(lot: view.availableLots.max { filled($0) < filled($1) }!)
        } else {
            action = .pick(lot: rng.element(of: view.availableLots))
        }
    case .market:
        let short = ResourceKind.allCases.filter { view.stock[$0.rawValue] < view.needToday[$0.rawValue] }
        let shop = eager || rng.uniform(below: 4) > 0
        action = shop && !short.isEmpty ? .buy(rng.element(of: short)) : .passMarket
    case .notStarted, .finished:
        preconditionFailure("no pending seat")
    }
    return Command.make(action, by: .seat(seat), on: state)
}

@Suite struct EndOfGameBoundTests {
    /// Property test: random starting positions (any cash, life 1...5, stock 0...2 per kind)
    /// and random legal play from 2,000 seeds always end by day 28 with exactly one winner;
    /// cash never goes negative and nobody keeps more than 2 of a kind overnight.
    @Test(arguments: [SeatRotation.survivors, .fixedFour])
    func everyGameEndsByDay28(rotation: SeatRotation) throws {
        var endDays: [Int: Int] = [:]
        for seed in UInt64(0)..<2000 {
            var config = RuleConfig.standard
            config.seatRotation = rotation
            var state = try Engine.newGame(GameSetup(gameID: seed, seed: seed, config: config,
                                                     controllers: Array(repeating: .human, count: 4)))
            try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var rng = Xoshiro256StarStar(seed: seed &* 31 &+ 7)
            for seat in 0..<4 {
                state.players[seat].cash = rng.uniform(in: 0...400)
                state.players[seat].life = rng.uniform(in: 1...5)
                state.players[seat].stock = (0..<3).map { _ in rng.uniform(in: 0...2) }
            }
            while state.phase != .finished {
                try Engine.apply(randomLegalCommand(state, &rng, eager: seed % 2 == 0), to: &state)
                for player in state.players { #expect(player.cash >= 0) }
                if state.phase == .bidding {
                    for seat in state.aliveSeats { #expect(state.players[seat].stock.allSatisfy { $0 <= 2 }) }
                }
            }
            let result = try #require(state.result)
            #expect(result.day <= 28)
            #expect(state.aliveSeats == (result.allDown ? [] : [result.winner]))
            endDays[result.day, default: 0] += 1
        }
        #expect(endDays.filter { $0.key >= 18 }.values.reduce(0, +) >= 100, "\(endDays.sorted { $0.key < $1.key })")
    }

    /// Property test aimed at the bound itself: random positions entering day 18 (2-4
    /// players left, life 1...5, 0...2 of each kind, any cash) played greedily to the end.
    @Test(arguments: [SeatRotation.survivors, .fixedFour])
    func randomDay18PositionsEndByDay28(rotation: SeatRotation) throws {
        var endDays: [Int: Int] = [:]
        for seed in UInt64(0)..<2000 {
            var config = RuleConfig.standard
            config.seatRotation = rotation
            var state = try Engine.newGame(GameSetup(gameID: seed, seed: seed, config: config,
                                                     controllers: Array(repeating: .human, count: 4)))
            try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var rng = Xoshiro256StarStar(seed: seed ^ 0x5EED)
            makeImmortal(&state)
            while state.day < 17 { finishDay(&state) }
            // Day 17: send 0-2 players out tonight.
            let leaving = Array(rng.shuffled(state.today!.order).prefix(rng.uniform(in: 0...2)))
            for seat in leaving {
                state.players[seat].life = 1
                state.players[seat].stock = [0, 0, 0]
                state.players[seat].cash = 0
            }
            finishDay(&state)
            #expect(state.day == 18 && state.today!.order.count == 4 - leaving.count)
            for seat in state.today!.order {
                state.players[seat].life = rng.uniform(in: 1...5)
                state.players[seat].stock = (0..<3).map { _ in rng.uniform(in: 0...2) }
                state.players[seat].cash = rng.uniform(in: 0...300)
            }
            while state.phase != .finished {
                try Engine.apply(randomLegalCommand(state, &rng, eager: true), to: &state)
            }
            let result = try #require(state.result)
            #expect(result.day <= 28)
            #expect(state.aliveSeats == (result.allDown ? [] : [result.winner]))
            endDays[result.day, default: 0] += 1
        }
        // Coverage check: positions really play deep into the hard days (28 is a worst-case
        // bound; greedy play from these positions has reached 24 at most).
        #expect(endDays.keys.max()! >= 22, "\(endDays.sorted { $0.key < $1.key })")
    }

    @Test func lastDayIsDerivedFromTheRules() {
        #expect(RuleConfig.standard.lastDay == 28)
        // 11 hard nights need at least 55 units; 6 stored + 11 * 4 gained leaves 5 = starting life.
        #expect(11 * 5 - 6 - 11 * 4 == RuleConfig.standard.startingLife)
    }
}
