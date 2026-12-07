/// One day's weather card.
public struct Weather: Codable, Equatable, Sendable {
    /// `nil` = clear. Otherwise the main kind the bad weather hits.
    public var hazard: ResourceKind?
    /// Days from `hardDay` on: the hazard kind and the next kind in the ring both need +1.
    public var hard: Bool

    public static let clear = Weather(hazard: nil, hard: false)

    public var isBad: Bool { hazard != nil }

    /// Units of each kind needed that night (index = `ResourceKind.rawValue`).
    /// Mirrors Python `demand()` for the weathers `tuned_sky` produces:
    /// clear [1,1,1]; bad h: +1 on h; hard h: +1 on h and +1 on h.next (5 in total).
    public var demand: [Int] {
        var units = [1, 1, 1]
        if let h = hazard {
            units[h.rawValue] += 1
            if hard { units[h.next.rawValue] += 1 }
        }
        return units
    }
}

/// Public facts about one weather deck, announced at the start of the game.
public struct DeckInfo: Codable, Equatable, Sendable {
    public var firstDay: Int
    public var cards: Int
    public var bad: Int
}

/// Full weather schedule, drawn once at game start from the `.weather` stream.
/// Only today's and tomorrow's cards are public (see `PlayerView`).
public struct WeatherSchedule: Codable, Equatable, Sendable {
    /// `days[d - 1]` is day d. Covers days 1...(lastDay + 1) so "tomorrow" exists on lastDay.
    public var days: [Weather]
    public var openingDeck: DeckInfo
    public var secondDeck: DeckInfo

    /// Python `tuned_sky` for the deck configuration:
    /// opening deck shuffled, second deck with a uniform number of bad cards shuffled,
    /// then every day from `hardDay` bad. The hazard kind follows a shuffled
    /// water/food/fuel order that is redrawn after every three bad days; the count carries
    /// across both decks and the hard days.
    public static func draw(config: RuleConfig, seed: UInt64) -> WeatherSchedule {
        var rng = GameRandom.stream(seed: seed, purpose: .weather)
        var opening = Array(repeating: true, count: config.openingDeckBad)
            + Array(repeating: false, count: config.openingDeckCards - config.openingDeckBad)
        rng.shuffle(&opening)
        let secondBad = rng.uniform(in: config.secondDeckBadMin...config.secondDeckBadMax)
        var second = Array(repeating: true, count: secondBad)
            + Array(repeating: false, count: config.secondDeckCards - secondBad)
        rng.shuffle(&second)
        let hardDays = config.lastDay + 1 - (config.hardDay - 1)
        let flags = opening + second + Array(repeating: true, count: hardDays)

        var order: [ResourceKind] = []
        var days: [Weather] = []
        days.reserveCapacity(flags.count)
        for (offset, isBad) in flags.enumerated() {
            let day = offset + 1
            guard isBad else { days.append(.clear); continue }
            if order.isEmpty { order = rng.shuffled(ResourceKind.allCases) }
            let hazard = order.removeLast()
            days.append(Weather(hazard: hazard, hard: day >= config.hardDay))
        }
        return WeatherSchedule(
            days: days,
            openingDeck: DeckInfo(firstDay: 1, cards: config.openingDeckCards, bad: config.openingDeckBad),
            secondDeck: DeckInfo(firstDay: config.openingDeckCards + 1, cards: config.secondDeckCards, bad: secondBad)
        )
    }

    public func weather(day: Int) -> Weather { days[day - 1] }
}

/// A supply pack: units per kind (index = `ResourceKind.rawValue`).
public struct Lot: Codable, Equatable, Sendable {
    public var units: [Int]

    public init(units: [Int]) { self.units = units }

    public var total: Int { units.reduce(0, +) }

    public static func pair(_ a: ResourceKind, _ b: ResourceKind) -> Lot {
        var units = [0, 0, 0]
        units[a.rawValue] += 1
        units[b.rawValue] += 1
        return Lot(units: units)
    }
}

/// The three two-kind combinations, in Python `PAIRS` order.
public let supplyPairs: [(ResourceKind, ResourceKind)] = [(.water, .food), (.water, .fuel), (.food, .fuel)]

public enum LotDealer {
    /// Packs offered on `day` with `alive` players (stream `.lots`, index = day).
    ///
    /// Three or four players (Python `make_lots`, mode "plus"): the three pairs without
    /// replacement; with four players one pair is repeated at random and the four are
    /// shuffled. One random pack gets +1 of one of its two kinds (random).
    ///
    /// Duel (Python `tuned_lots`, config 52): two different pairs. Before `hardDay` each
    /// pack holds `duelEarlyUnitsPerKind` of both kinds (4 units). From `hardDay` on each
    /// pack holds 3: +1 of today's main hazard kind if the pack has it, otherwise +1 of one
    /// of its two kinds at random.
    public static func deal(config: RuleConfig, seed: UInt64, day: Int, alive: Int, today: Weather) -> [Lot] {
        precondition(alive >= 2 && alive <= 4, "lots are only dealt with 2-4 players alive")
        var rng = GameRandom.stream(seed: seed, purpose: .lots, index: UInt64(day))
        if alive == 2 {
            let pairs = Array(rng.shuffled(supplyPairs.indices.map { $0 }).prefix(2))
            return pairs.map { index in
                let (a, b) = supplyPairs[index]
                var lot = Lot.pair(a, b)
                if day < config.hardDay {
                    lot.units[a.rawValue] = config.duelEarlyUnitsPerKind
                    lot.units[b.rawValue] = config.duelEarlyUnitsPerKind
                } else {
                    let extra: ResourceKind
                    if let main = today.hazard, main == a || main == b {
                        extra = main
                    } else {
                        extra = rng.uniform(below: 2) == 0 ? a : b
                    }
                    lot.units[extra.rawValue] += 1
                }
                return lot
            }
        }
        var indices = rng.shuffled([0, 1, 2])
        if alive == 4 {
            indices.append(rng.uniform(below: 3))
            rng.shuffle(&indices)
        }
        var lots = indices.map { Lot.pair(supplyPairs[$0].0, supplyPairs[$0].1) }
        let bonus = rng.uniform(below: lots.count)
        let (a, b) = supplyPairs[indices[bonus]]
        let extra = rng.uniform(below: 2) == 0 ? a : b
        lots[bonus].units[extra.rawValue] += 1
        return lots
    }
}
