@testable import AuctionRules
import Testing

@Suite struct WeatherTests {
    let config = RuleConfig.standard

    @Test func twoDecksHaveTheRightCardCounts() {
        var secondDeckBadSeen = Set<Int>()
        for seed in UInt64(0)..<2000 {
            let schedule = WeatherSchedule.draw(config: config, seed: seed)
            #expect(schedule.days.count == 29)  // days 1...28 plus "tomorrow" of day 28
            let opening = schedule.days[0..<8]
            let second = schedule.days[8..<17]
            #expect(opening.filter(\.isBad).count == 7)
            #expect(schedule.openingDeck == DeckInfo(firstDay: 1, cards: 8, bad: 7))
            #expect(schedule.secondDeck.cards == 9 && schedule.secondDeck.firstDay == 9)
            #expect(second.filter(\.isBad).count == schedule.secondDeck.bad)
            #expect((0...9).contains(schedule.secondDeck.bad))
            secondDeckBadSeen.insert(schedule.secondDeck.bad)
            #expect(schedule.days[0..<17].allSatisfy { !$0.hard })
            #expect(schedule.days[17...].allSatisfy { $0.isBad && $0.hard })
        }
        #expect(secondDeckBadSeen == Set(0...9))
    }

    @Test func badWeatherKindRotatesInShuffledTriplesAcrossDecks() {
        var tripleSpanningDecks = 0
        for seed in UInt64(0)..<2000 {
            let schedule = WeatherSchedule.draw(config: config, seed: seed)
            let badDays = schedule.days.enumerated().filter(\.element.isBad)
            let kinds = badDays.map { $0.element.hazard! }
            for start in stride(from: 0, to: kinds.count - 2, by: 3) {
                #expect(Set(kinds[start..<start + 3]) == Set(ResourceKind.allCases),
                        "seed \(seed): bad weathers \(start)...\(start + 2) must hit each kind once")
                let days = badDays[start..<start + 3].map { $0.offset + 1 }
                if days.first! <= 8 && days.last! >= 9 { tripleSpanningDecks += 1 }
                if days.first! <= 17 && days.last! >= 18 { tripleSpanningDecks += 1 }
            }
        }
        // The counter is not reset at deck boundaries: triples regularly straddle them.
        #expect(tripleSpanningDecks > 500)
    }

    @Test func demandPerWeather() {
        #expect(Weather.clear.demand == [1, 1, 1])
        #expect(Weather(hazard: .food, hard: false).demand == [1, 2, 1])
        // Day 18+: the hazard kind and the next kind in the water -> food -> fuel ring.
        #expect(Weather(hazard: .water, hard: true).demand == [2, 2, 1])
        #expect(Weather(hazard: .food, hard: true).demand == [1, 2, 2])
        #expect(Weather(hazard: .fuel, hard: true).demand == [2, 1, 2])
    }

    @Test func day17To18Switch() {
        for seed in UInt64(0)..<500 {
            let schedule = WeatherSchedule.draw(config: config, seed: seed)
            #expect([3, 4].contains(schedule.weather(day: 17).demand.reduce(0, +)))
            #expect(schedule.weather(day: 18).demand.reduce(0, +) == 5)
            #expect(schedule.weather(day: 28).demand.reduce(0, +) == 5)
        }
    }
}

@Suite struct LotTests {
    let config = RuleConfig.standard
    let pairSets: Set<[Int]> = [[1, 1, 0], [1, 0, 1], [0, 1, 1]]

    func kinds(_ lot: Lot) -> [Int] { lot.units.map { $0 > 0 ? 1 : 0 } }

    @Test func fourPlayerLots() {
        for seed in UInt64(0)..<1000 {
            let lots = LotDealer.deal(config: config, seed: seed, day: Int(seed % 28) + 1, alive: 4, today: .clear)
            #expect(lots.count == 4)
            #expect(lots.allSatisfy { pairSets.contains(kinds($0)) })
            #expect(Set(lots.map(kinds)) == pairSets, "all three pairs plus one repeat")
            #expect(lots.map(\.total).sorted() == [2, 2, 2, 3])
        }
    }

    @Test func threePlayerLots() {
        for seed in UInt64(0)..<1000 {
            let lots = LotDealer.deal(config: config, seed: seed, day: Int(seed % 28) + 1, alive: 3, today: .clear)
            #expect(lots.count == 3)
            #expect(Set(lots.map(kinds)) == pairSets)
            #expect(lots.map(\.total).sorted() == [2, 2, 3])
        }
    }

    @Test func duelLotsHaveFourUnitsThroughDay17AndThreeFromDay18() {
        for seed in UInt64(0)..<1000 {
            for day in [1, 9, 17] {
                let lots = LotDealer.deal(config: config, seed: seed, day: day, alive: 2,
                                          today: Weather(hazard: .water, hard: false))
                #expect(lots.count == 2)
                #expect(Set(lots.map(kinds)).count == 2, "two different pairs")
                #expect(lots.allSatisfy { $0.total == 4 && $0.units.allSatisfy { [0, 2].contains($0) } },
                        "day \(day): each kind of the pair twice")
            }
            for day in [18, 23, 28] {
                let main = ResourceKind.allCases[Int(seed % 3)]
                let lots = LotDealer.deal(config: config, seed: seed, day: day, alive: 2,
                                          today: Weather(hazard: main, hard: true))
                #expect(lots.count == 2)
                #expect(Set(lots.map(kinds)).count == 2)
                #expect(lots.allSatisfy { $0.total == 3 }, "day \(day): three units per duel pack")
                for lot in lots where lot.units[main.rawValue] > 0 {
                    #expect(lot.units[main.rawValue] == 2, "pack with the main kind gets the extra unit of it")
                }
            }
        }
    }

    @Test func duelPackSizeSwitchesBetweenDay17And18InAGame() {
        // End-to-end: a duel that crosses day 17 -> 18.
        var state = startedGame(seed: 3)
        let duelists = [state.seatRing[0], state.seatRing[2]]
        for seat in 0..<4 where !duelists.contains(seat) { state.players[seat].eliminatedOnDay = 0 }
        for seat in duelists { state.players[seat].life = 1000 }
        state.today!.order = state.today!.order.filter(duelists.contains)
        var sizes: [Int: [Int]] = [:]
        while state.day < 19 {
            finishDay(&state)
            sizes[state.day] = state.today!.lots.map(\.total)
        }
        #expect(sizes[17] == [4, 4])
        #expect(sizes[18] == [3, 3])
    }
}
