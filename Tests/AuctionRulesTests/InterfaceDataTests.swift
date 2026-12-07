@testable import AuctionRules
import Testing

/// Data the iOS screens read straight from events and `PlayerView` instead of deriving it.
@Suite struct NightReportByKindTests {
    @Test func reportSplitsNeedUseShortageAndDiscardByKind() throws {
        var state = startedGame(seed: 8)
        let order = state.today!.order
        let seat = order[0]
        state.today!.weatherToday = Weather(hazard: .food, hard: false)  // need [1, 2, 1]
        for player in 0..<4 { state.players[player].cash = 0 }
        state.players[seat].stock = [4, 0, 1]
        var events: [GameEvent] = []
        for player in order { events += try act(&state, player, .bid(0)) }
        let report = try #require(nightReport(events, seat: seat))
        #expect(report.need == [1, 2, 1])
        #expect(report.usedByKind == [1, 0, 1])
        #expect(report.shortageByKind == [0, 2, 0])
        #expect(report.discardedByKind == [1, 0, 0], "4 water - 1 used = 3 left, cap 2")
        #expect(report.stockAfter == [2, 0, 0])
        #expect((report.satisfied, report.shortage, report.discarded) == (2, 2, 1))
    }

    /// Per-kind fields always add up to the totals, over many random games.
    @Test func perKindFieldsSumToTheTotals() {
        var nights = 0
        for seed in UInt64(1)...60 {
            let setup = GameSetup(gameID: seed, seed: seed, controllers: Array(repeating: .human, count: 4))
            var state = try! Engine.newGame(setup)
            var events = try! Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var rng = Xoshiro256StarStar(seed: seed ^ 0x6E16)
            while state.phase != .finished {
                events += try! Engine.apply(randomLegalCommand(state, &rng, eager: seed % 2 == 0), to: &state)
            }
            for case .nightSettled(let r) in events {
                nights += 1
                #expect(r.usedByKind.reduce(0, +) == r.satisfied)
                #expect(r.shortageByKind.reduce(0, +) == r.shortage)
                #expect(r.discardedByKind.reduce(0, +) == r.discarded)
                for kind in 0..<kindCount {
                    #expect(r.usedByKind[kind] + r.shortageByKind[kind] == r.need[kind])
                    #expect(r.discardedByKind[kind] >= 0 && r.stockAfter[kind] <= 2)
                }
            }
        }
        #expect(nights > 500)
    }
}

@Suite struct MarketAutoPassReasonTests {
    @Test func automaticPassSaysWhy() throws {
        var state = startedGame(seed: 19)
        let order = state.today!.order
        state.today!.weatherToday = .clear  // need [1, 1, 1]
        let (covered, broke, both, open) = (order[0], order[1], order[2], order[3])
        state.players[covered].stock = [1, 1, 1]
        state.players[covered].cash = 20
        state.players[broke].stock = [0, 1, 1]
        state.players[broke].cash = 4
        state.players[both].stock = [2, 2, 2]
        state.players[both].cash = 0
        state.players[open].stock = [0, 0, 0]
        state.players[open].cash = 20
        var events: [GameEvent] = []
        for seat in order { events += try act(&state, seat, .bid(0)) }
        #expect(events.contains(.marketPassed(seat: covered, automatic: .notShort)))
        #expect(events.contains(.marketPassed(seat: broke, automatic: .cannotAfford)))
        #expect(events.contains(.marketPassed(seat: both, automatic: .notShortAndCannotAfford)))
        #expect(state.pendingSeats == [open])
        let manual = try act(&state, open, .passMarket)
        #expect(manual.first == .marketPassed(seat: open, automatic: nil), "a pass the player chose has no reason")
    }
}

@Suite struct WeatherDeckViewTests {
    /// Days 1-8 opening deck (8 cards, 7 bad), days 9-17 second deck (9 cards).
    func decks(_ state: GameState) -> [WeatherDeckStatus] { state.view(for: 0)!.weatherDecks }

    func badCount(_ state: GameState, _ days: ClosedRange<Int>) -> Int {
        days.filter { state.weather.weather(day: $0).isBad }.count
    }

    @Test func remainingCardsCountOnlyTheForecastDays() throws {
        var state = startedGame(seed: 7)
        makeImmortal(&state)
        let opening = state.weather.openingDeck, second = state.weather.secondDeck
        // Day 1: today's and tomorrow's cards are shown.
        #expect(decks(state) == [
            WeatherDeckStatus(firstDay: 1, cards: 8, bad: 7, remainingCards: 6,
                              remainingBad: 7 - badCount(state, 1...2)),
            WeatherDeckStatus(firstDay: 9, cards: 9, bad: second.bad, remainingCards: 9, remainingBad: second.bad),
        ])
        while state.day < 8 { finishDay(&state) }
        // Day 8: the opening deck is used up, tomorrow is the second deck's first card.
        #expect(decks(state)[0].remainingCards == 0 && decks(state)[0].remainingBad == 0)
        #expect(decks(state)[1].remainingCards == 8)
        #expect(decks(state)[1].remainingBad == second.bad - badCount(state, 9...9))
        while state.day < 16 { finishDay(&state) }
        #expect(decks(state)[1].remainingCards == 0 && decks(state)[1].remainingBad == 0)
        while state.day < 18 { finishDay(&state) }
        // Hard days come from no deck: both stay empty.
        #expect(decks(state).map(\.remainingCards) == [0, 0])
        #expect(decks(state).map(\.cards) == [opening.cards, second.cards])
    }

    /// Two games that differ only in weather beyond tomorrow must give identical views:
    /// the deck counts may not reveal a card before the forecast does. (Seeds also change
    /// seating and packs, so the second game is the same seed with every hidden card flipped.)
    @Test(arguments: [UInt64(7), 23, 51])
    func viewDoesNotDependOnUnrevealedWeather(seed: UInt64) {
        var state = startedGame(seed: seed)
        makeImmortal(&state)
        var checkedDays = 0
        while state.phase != .finished && state.day <= 19 {
            var flipped = state
            for index in (state.day + 1)..<flipped.weather.days.count {  // days[index] is day index + 1
                let card = flipped.weather.days[index]
                flipped.weather.days[index] = card.isBad ? .clear : Weather(hazard: .fuel, hard: card.hard)
            }
            #expect(flipped.weather.days != state.weather.days)
            for seat in 0..<4 {
                #expect(flipped.view(for: seat) == state.view(for: seat), "seed \(seed) day \(state.day) seat \(seat)")
            }
            checkedDays += 1
            finishDay(&state)
        }
        #expect(checkedDays == 19)
    }
}
