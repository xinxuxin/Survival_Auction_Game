@testable import AuctionRules
import Testing

@Suite struct NightTests {
    @Test func stockIsCappedAtTwoPerKindAfterTheNight() throws {
        var state = startedGame(seed: 8)
        let order = state.today!.order
        let seat = order[0]
        state.today!.weatherToday = .clear
        state.today!.lots[0] = Lot(units: [2, 1, 0])
        state.players[seat].stock = [2, 2, 2]  // holding the cap already
        state.players[order[1]].stock = [0, 1, 1]  // leave a market decision pending after the pick
        try act(&state, seat, .bid(1))
        for other in order.dropFirst() { try act(&state, other, .bid(0)) }
        var events = try act(&state, seat, .pick(lot: 0))
        #expect(state.players[seat].stock == [4, 3, 2], "cap only applies overnight")
        while state.phase == .market {
            events += try act(&state, state.pendingSeats.first!, .passMarket)
        }
        let report = try #require(nightReport(events, seat: seat))
        // After consuming [1, 1, 1], the remaining [3, 2, 1] loses one unit to the cap.
        #expect(report.stockAfter == [2, 2, 1])
        #expect(report.discardedByKind == [1, 0, 0])
        #expect(report.discarded == 1)
        #expect(state.players[seat].stock == [2, 2, 1])
    }

    @Test func duelDaysCountsOnlyMorningsWithTwoSurvivors() throws {
        var state = startedGame(seed: 9)
        for (dayIndex, alive) in [4, 3, 2, 2].enumerated() {
            try #require(state.day == dayIndex + 1 && state.aliveSeats.count == alive)
            state.today!.weatherToday = .clear
            for seat in state.aliveSeats { state.players[seat].stock = [1, 1, 1] }
            // One player goes out each night except night 3; the game ends on night 4.
            if state.day != 3 {
                let seat = state.aliveSeats[0]
                state.players[seat].stock = [0, 0, 0]
                state.players[seat].life = 1
            }
            finishDay(&state)
        }
        #expect(state.result?.day == 4)
        #expect(state.stats.duelDays == 2)  // days 3 and 4, not the three-player day 2
    }

    @Test func eachMissingUnitCostsOneLifeAndZeroLifeEliminates() throws {
        var state = startedGame(seed: 9)
        let order = state.today!.order
        state.today!.weatherToday = .clear
        state.players[order[0]].stock = [0, 0, 0]
        state.players[order[0]].life = 3
        state.players[order[0]].cash = 0
        state.players[order[1]].stock = [0, 1, 1]
        state.players[order[1]].life = 3
        state.players[order[1]].cash = 0
        var events: [GameEvent] = []
        for seat in order { events += try act(&state, seat, .bid(0)) }
        while state.day == 1 { events += try act(&state, state.pendingSeats.first!, .passMarket) }
        #expect(nightReport(events, seat: order[0])?.shortage == 3)
        #expect(state.players[order[0]].life == 0)
        #expect(state.players[order[0]].eliminatedOnDay == 1)
        #expect(events.contains(.playerEliminated(seat: order[0], day: 1)))
        #expect(state.players[order[1]].life == 2)
        #expect(state.players[order[1]].isAlive)
        #expect(!state.today!.order.contains(order[0]))
        #expect(state.stats.firstEliminationDay == 1)
    }
}

/// Builds a night where every living player goes down. `setups` gives (life, stock) per
/// seat in today's order. Tomorrow's need is [1, 1, 1].
func allDownNight(_ setups: [(life: Int, stock: [Int])], need: Weather = .clear, seed: UInt64 = 12) throws -> (GameState, [GameEvent]) {
    var state = startedGame(seed: seed)
    let order = state.today!.order
    state.today!.weatherToday = need
    state.today!.weatherTomorrow = .clear
    for (seat, setup) in zip(order, setups) {
        state.players[seat].life = setup.life
        state.players[seat].stock = setup.stock
        state.players[seat].cash = 0  // nothing to buy: the market closes by itself
    }
    var events: [GameEvent] = []
    for seat in order { events += try act(&state, seat, .bid(0)) }
    return (state, events)
}

@Suite struct AllDownTieBreakTests {
    @Test func level1HighestRemainingLifeNotTruncated() throws {
        // Need [1,1,1]. Shortages 2, 3, 3, 3 -> life -1, -2, -2, -2.
        let (state, _) = try allDownNight([(1, [1, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0])])
        let order = state.today!.order
        #expect(state.result == GameResult(winner: order[0], day: 1, allDown: true, decidedBy: .life))
        #expect(state.phase == .finished)
    }

    @Test func level2MostUnitsSatisfiedTonight() throws {
        // Life after: 2-3 = -1 and 1-2 = -1 (tie); satisfied 0 vs 1 -> the second seat wins.
        let (state, _) = try allDownNight([(2, [0, 0, 0]), (1, [1, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0])])
        let order = state.today!.order
        #expect(state.result == GameResult(winner: order[1], day: 1, allDown: true, decidedBy: .satisfiedTonight))
    }

    @Test func level2SatisfiedTonightTakesPriorityOverTomorrowStock() throws {
        // The first two seats both end at 0 life. The first satisfies 2 units vs 1 tonight,
        // but has no stock for tomorrow; the second keeps [2, 0, 0].
        let (state, _) = try allDownNight([(1, [1, 1, 0]), (2, [3, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0])])
        let order = state.today!.order
        #expect(state.result == GameResult(winner: order[0], day: 1, allDown: true, decidedBy: .satisfiedTonight))
    }

    @Test func level3EffectiveStockForTomorrow() throws {
        // The first two seats start at life 2, shortage 2 -> 0. The second keeps [2,0,0]
        // (covers 1 of tomorrow's [1,1,1]); the first keeps nothing. The other two end lower.
        let (state, _) = try allDownNight([(2, [1, 0, 0]), (2, [3, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0])])
        let order = state.today!.order
        #expect(state.result == GameResult(winner: order[1], day: 1, allDown: true, decidedBy: .tomorrowStock))
    }

    @Test func level4TodaysSeatOrder() throws {
        let (state, events) = try allDownNight([(1, [0, 0, 0]), (1, [0, 0, 0]), (2, [0, 0, 0]), (2, [0, 0, 0])])
        let order = state.today!.order
        // Seats 2 and 3 tie on every key; seat 2 is earlier in today's order.
        #expect(state.result == GameResult(winner: order[2], day: 1, allDown: true, decidedBy: .seatOrder))
        #expect(events.last == .gameEnded(state.result!))
    }

    /// Rule 5: at 0 life or less you are out -- the all-down winner too. Rule 6 then names
    /// the winner; `aliveSeats` is empty.
    @Test func allDownEliminatesEveryoneIncludingTheWinner() throws {
        let (state, events) = try allDownNight([(1, [0, 0, 0]), (1, [0, 0, 0]), (2, [0, 0, 0]), (2, [0, 0, 0])])
        let order = state.today!.order
        #expect(state.result?.winner == order[2])
        #expect(state.aliveSeats.isEmpty)
        for seat in order {
            #expect(state.players[seat].eliminatedOnDay == 1)
            #expect(events.contains(.playerEliminated(seat: seat, day: 1)))
        }
    }

    @Test func allDownWinnerEventFollowsTheEliminations() throws {
        let (state, events) = try allDownNight([(1, [0, 0, 0]), (2, [0, 0, 0]), (1, [0, 0, 0]), (1, [0, 0, 0])])
        let result = try #require(state.result)
        #expect(result.allDown && result.decidedBy == .life)
        #expect(Array(events.suffix(6)) == (0..<4).map { GameEvent.playerEliminated(seat: $0, day: 1) } + [
            .allDownWinner(seat: result.winner, day: 1, decidedBy: .life),
            .gameEnded(result),
        ])
    }

    @Test func singleSurvivorWinsWithoutTieBreakEvent() throws {
        var state = startedGame(seed: 12)
        let order = state.today!.order
        state.today!.weatherToday = .clear
        for seat in order.dropFirst() {
            state.players[seat].life = 1
            state.players[seat].stock = [0, 0, 0]
            state.players[seat].cash = 0
        }
        var events: [GameEvent] = []
        for seat in order { events += try act(&state, seat, .bid(0)) }
        while state.phase == .market { events += try act(&state, state.pendingSeats.first!, .passMarket) }
        #expect(state.result == GameResult(winner: order[0], day: 1, allDown: false, decidedBy: nil))
        #expect(state.aliveSeats == [order[0]])
        #expect(!events.contains { if case .allDownWinner = $0 { true } else { false } })
        #expect(events.filter { if case .playerEliminated = $0 { true } else { false } }.count == 3)
    }

    @Test func seatOrderTieBreakUsesTodaysRotatedOrder() throws {
        var state = startedGame(seed: 13)
        makeImmortal(&state)
        finishDay(&state)  // day 2: order rotated by one
        let order = state.today!.order
        #expect(order == Array(state.seatRing[1...] + state.seatRing[..<1]))
        state.today!.weatherToday = .clear
        for seat in order {
            state.players[seat].life = 1
            state.players[seat].stock = [0, 0, 0]
            state.players[seat].cash = 0
        }
        for seat in order { try act(&state, seat, .bid(0)) }
        #expect(state.result?.winner == order[0])
        #expect(state.result?.decidedBy == .seatOrder)
    }
}

@Suite struct SeatOrderTests {
    /// A duel between the seats at ring positions `positions` (others out on night 1).
    func duel(rotation: SeatRotation, positions: [Int], seed: UInt64 = 31) throws -> GameState {
        var state = startedGame(seed: seed, rotation: rotation)
        let duelists = positions.map { state.seatRing[$0] }
        for seat in 0..<4 {
            state.players[seat].cash = 0
            if duelists.contains(seat) {
                state.players[seat].life = 1000
            } else {
                state.players[seat].life = 1
                state.players[seat].stock = [0, 0, 0]
            }
        }
        for seat in state.today!.order { try act(&state, seat, .bid(0)) }
        #expect(state.day == 2)
        #expect(Set(state.today!.order) == Set(duelists))
        return state
    }

    func firstSeats(_ state: inout GameState, days: Int) -> [Int] {
        var heads: [Int] = []
        for _ in 0..<days {
            heads.append(state.today!.order[0])
            finishDay(&state)
        }
        return heads
    }

    @Test(arguments: [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]])
    func duelFirstPickAlternatesEveryDay(positions: [Int]) throws {
        var state = try duel(rotation: .survivors, positions: positions)
        let heads = firstSeats(&state, days: 8)
        for (a, b) in zip(heads, heads.dropFirst()) {
            #expect(a != b, "survivor rotation: first pick must alternate, got \(heads)")
        }
    }

    @Test func fixedFourReproducesPythonPriority() throws {
        // Python: priority = (i - day + 1) % 4 over the opening order, dead or alive.
        var state = try duel(rotation: .fixedFour, positions: [0, 1])
        var python: [Int] = []
        var engine: [Int] = []
        for day in 2...9 {
            let alive = state.today!.order
            let expected = alive.min { a, b in
                let ia = state.seatRing.firstIndex(of: a)!, ib = state.seatRing.firstIndex(of: b)!
                return ((ia - day + 1) % 4 + 4) % 4 < ((ib - day + 1) % 4 + 4) % 4
            }!
            python.append(expected)
            engine.append(alive[0])
            finishDay(&state)
        }
        #expect(engine == python)
        #expect(zip(engine, engine.dropFirst()).contains { $0 == $1 }, "Python semantics repeat the first pick")
    }

    /// RULES-v2 "席序与同价" example: [A,B,C,D] and A goes out -> next day [B,C,D].
    @Test func headSkipsEliminatedSeats() throws {
        // Yesterday's first seat goes out: today starts with the next living seat after it.
        var state = startedGame(seed: 41)
        makeImmortal(&state)
        let ring = state.seatRing
        state.players[ring[0]].life = 1
        state.players[ring[0]].stock = [0, 0, 0]
        state.players[ring[0]].cash = 0
        finishDay(&state)
        #expect(state.today!.order == [ring[1], ring[2], ring[3]])
        finishDay(&state)
        #expect(state.today!.order == [ring[2], ring[3], ring[1]])
    }

    /// RULES-v2 "席序与同价" example: [A,B,C,D], nobody out -> next day [B,C,D,A].
    @Test func fullTableRotatesOneSeatPerDay() {
        var state = startedGame(seed: 42)
        makeImmortal(&state)
        let ring = state.seatRing
        for day in 1...4 {
            #expect(state.today!.order == (0..<4).map { ring[(day - 1 + $0) % 4] })
            finishDay(&state)
        }
    }
}
