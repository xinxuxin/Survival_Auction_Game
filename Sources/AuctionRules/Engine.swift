/// The rules state machine.
///
///     start -> morning (income, two-day forecast, lots) -> sealed bids
///           -> reveal; picks by bid then seat order; pay on pick
///           -> market -> simultaneous night -> eliminations / end of game -> next morning
///
/// `apply` is the only way to change a game. It validates the whole command first and
/// either throws a `RuleError` (state untouched) or returns the new state and the
/// ordered events it produced. Steps that need no input (morning, reveal, night) run
/// inside the `apply` call that completes the previous step.
public enum Engine {
    public static func newGame(_ setup: GameSetup) throws(RuleError) -> GameState {
        let config = setup.config
        try config.validate()
        guard setup.controllers.count == config.playerCount else {
            throw RuleError.invalidConfig("expected \(config.playerCount) controllers, got \(setup.controllers.count)")
        }
        for case .fixedBid(let amount) in setup.controllers where amount < 0 {
            throw RuleError.invalidConfig("fixed bid must be non-negative")
        }
        let players = setup.controllers.enumerated().map { seat, controller in
            PlayerState(seat: seat, controller: controller, cash: config.startingCash, life: config.startingLife,
                        stock: Array(repeating: config.startingStock, count: kindCount), eliminatedOnDay: nil)
        }
        var seating = GameRandom.stream(seed: setup.seed, purpose: .seating)
        let ring = seating.shuffled(Array(0..<config.playerCount))
        return GameState(
            setup: setup,
            rulesVersion: RuleConfig.currentRulesVersion,
            randomAlgorithm: RandomAlgorithm.current,
            phase: .notStarted,
            players: players,
            seatRing: ring,
            headIndex: 0,
            weather: WeatherSchedule.draw(config: config, seed: setup.seed),
            today: nil,
            eventCount: 0,
            result: nil,
            stats: GameStats(firstEliminationDay: nil, duelDays: 0)
        )
    }

    /// Value-returning form.
    public static func apply(_ command: Command, to state: GameState) throws(RuleError) -> (state: GameState, events: [GameEvent]) {
        var next = state
        let events = try apply(command, to: &next)
        return (next, events)
    }

    /// In-place form. On error `state` is not modified.
    @discardableResult
    public static func apply(_ command: Command, to state: inout GameState) throws(RuleError) -> [GameEvent] {
        try validate(command, state)
        var events: [GameEvent] = []
        perform(command, &state, &events)
        state.eventCount += events.count
        return events
    }

    /// Throws the error `apply` would throw, without changing anything.
    public static func validate(_ command: Command, _ state: GameState) throws(RuleError) {
        guard command.gameID == state.gameID else {
            throw RuleError.wrongGame(expected: state.gameID, got: command.gameID)
        }
        guard command.expectedEventCount == state.eventCount else {
            throw RuleError.staleCommand(expectedEventCount: state.eventCount, got: command.expectedEventCount)
        }
        if state.phase == .finished { throw RuleError.gameOver }

        let action = command.action
        if case .start = action {
            guard command.actor == .system else {
                throw RuleError.actorNotAllowed(actor: command.actor, action: action.name)
            }
            guard state.phase == .notStarted else { throw RuleError.wrongPhase(phase: state.phase, action: action.name) }
            return
        }
        guard case .seat(let seat) = command.actor else {
            throw RuleError.actorNotAllowed(actor: command.actor, action: action.name)
        }
        guard state.players.indices.contains(seat) else { throw RuleError.unknownSeat(seat) }
        let player = state.players[seat]
        guard player.isAlive else { throw RuleError.playerEliminated(seat: seat) }
        guard let today = state.today else { throw RuleError.wrongPhase(phase: state.phase, action: action.name) }

        switch action {
        case .start:
            return  // handled above
        case .bid(let amount):
            guard state.phase == .bidding else { throw RuleError.wrongPhase(phase: state.phase, action: action.name) }
            guard today.bids[seat] == nil else { throw RuleError.alreadySubmitted(seat: seat) }
            guard amount >= 0 else { throw RuleError.negativeBid(amount) }
            guard amount <= player.cash else { throw RuleError.bidExceedsCash(bid: amount, cash: player.cash) }
        case .pick(let lot):
            guard state.phase == .picking else { throw RuleError.wrongPhase(phase: state.phase, action: action.name) }
            guard let current = today.pickQueue.first, current == seat else {
                throw RuleError.notYourTurn(seat: seat, current: today.pickQueue.first ?? -1)
            }
            guard today.lots.indices.contains(lot) else { throw RuleError.invalidLot(lot) }
            guard today.takenBy[lot] == nil else { throw RuleError.lotAlreadyTaken(lot) }
        case .buy(let kind):
            guard state.phase == .market else { throw RuleError.wrongPhase(phase: state.phase, action: action.name) }
            guard !today.marketDone[seat] else { throw RuleError.alreadySubmitted(seat: seat) }
            guard player.stock[kind.rawValue] < today.demandToday[kind.rawValue] else {
                throw RuleError.notShortTonight(kind)
            }
            guard player.cash >= state.config.shopPrice else {
                throw RuleError.cannotAfford(price: state.config.shopPrice, cash: player.cash)
            }
        case .passMarket:
            guard state.phase == .market else { throw RuleError.wrongPhase(phase: state.phase, action: action.name) }
            guard !today.marketDone[seat] else { throw RuleError.alreadySubmitted(seat: seat) }
        }
    }

    // MARK: - Transitions (only called after `validate` succeeded)

    private static func perform(_ command: Command, _ state: inout GameState, _ events: inout [GameEvent]) {
        switch (command.action, command.actor) {
        case (.start, _):
            events.append(.gameStarted(gameID: state.gameID, rulesVersion: state.rulesVersion,
                                       configID: state.config.configID, seatRing: state.seatRing,
                                       openingDeck: state.weather.openingDeck, secondDeck: state.weather.secondDeck))
            startDay(1, &state, &events)

        case (.bid(let amount), .seat(let seat)):
            state.today!.bids[seat] = amount
            events.append(.bidSealed(seat: seat))
            if state.today!.order.allSatisfy({ state.today!.bids[$0] != nil }) {
                reveal(&state, &events)
            }

        case (.pick(let lot), .seat(let seat)):
            let price = state.today!.bids[seat]!
            let units = state.today!.lots[lot].units
            state.players[seat].cash -= price
            for kind in 0..<kindCount { state.players[seat].stock[kind] += units[kind] }
            state.today!.takenBy[lot] = seat
            state.today!.pickQueue.removeFirst()
            events.append(.lotPicked(seat: seat, lot: lot, units: units, paid: price, cashAfter: state.players[seat].cash))
            if state.today!.pickQueue.isEmpty { openMarket(&state, &events) }

        case (.buy(let kind), .seat(let seat)):
            let price = state.config.shopPrice
            state.players[seat].cash -= price
            state.players[seat].stock[kind.rawValue] += 1
            state.today!.marketDone[seat] = true
            events.append(.marketBought(seat: seat, kind: kind, price: price, cashAfter: state.players[seat].cash))
            closeMarketIfDone(&state, &events)

        case (.passMarket, .seat(let seat)):
            state.today!.marketDone[seat] = true
            events.append(.marketPassed(seat: seat, automatic: nil))
            closeMarketIfDone(&state, &events)

        default:
            preconditionFailure("validated command reached an impossible branch: \(command)")
        }
    }

    private static func startDay(_ day: Int, _ state: inout GameState, _ events: inout [GameEvent]) {
        let config = state.config
        let n = state.seatRing.count
        if day == 1 {
            state.headIndex = 0
        } else {
            switch config.seatRotation {
            case .survivors:
                // Next living seat after yesterday's first seat.
                var index = state.headIndex
                repeat { index = (index + 1) % n } while !state.players[state.seatRing[index]].isAlive
                state.headIndex = index
            case .fixedFour:
                state.headIndex = (state.headIndex + 1) % n
            }
        }
        let order = (0..<n).map { state.seatRing[(state.headIndex + $0) % n] }.filter { state.players[$0].isAlive }
        if order.count == 2 { state.stats.duelDays += 1 }
        events.append(.dayStarted(day: day, seatOrder: order))

        for seat in order {
            state.players[seat].cash += config.income
            events.append(.incomePaid(seat: seat, amount: config.income, cashAfter: state.players[seat].cash))
        }
        let today = state.weather.weather(day: day)
        let tomorrow = state.weather.weather(day: day + 1)
        events.append(.forecast(day: day, today: today, needToday: today.demand,
                                tomorrow: tomorrow, needTomorrow: tomorrow.demand))
        let lots = LotDealer.deal(config: config, seed: state.setup.seed, day: day, alive: order.count, today: today)
        events.append(.lotsOffered(day: day, lots: lots))
        state.today = DayState(
            day: day, order: order, weatherToday: today, weatherTomorrow: tomorrow, lots: lots,
            takenBy: Array(repeating: nil, count: lots.count),
            bids: Array(repeating: nil, count: n), revealed: false, pickQueue: [],
            marketDone: Array(repeating: false, count: n)
        )
        state.phase = .bidding
    }

    private static func reveal(_ state: inout GameState, _ events: inout [GameEvent]) {
        let today = state.today!
        let bids = today.order.map { SeatBid(seat: $0, amount: today.bids[$0]!) }
        // Highest bid first; equal bids keep today's seat order (stable sort over `order`).
        let queue = bids.enumerated()
            .filter { $0.element.amount > 0 }
            .sorted { ($0.element.amount, -$0.offset) > ($1.element.amount, -$1.offset) }
            .map(\.element.seat)
        state.today!.revealed = true
        state.today!.pickQueue = queue
        state.phase = .picking
        events.append(.bidsRevealed(bids: bids, pickOrder: queue))
        if queue.isEmpty { openMarket(&state, &events) }
    }

    /// True when the seat could legally buy something tonight.
    public static func canBuy(_ player: PlayerState, need: [Int], price: Int) -> Bool {
        autoPassReason(player, need: need, price: price) == nil
    }

    /// Why the market skips this seat tonight, or `nil` if it may buy.
    public static func autoPassReason(_ player: PlayerState, need: [Int], price: Int) -> MarketAutoPassReason? {
        let short = (0..<kindCount).contains { player.stock[$0] < need[$0] }
        let affordable = player.cash >= price
        switch (short, affordable) {
        case (true, true): return nil
        case (true, false): return .cannotAfford
        case (false, true): return .notShort
        case (false, false): return .notShortAndCannotAfford
        }
    }

    private static func openMarket(_ state: inout GameState, _ events: inout [GameEvent]) {
        let today = state.today!
        let leftover = today.takenBy.indices.filter { today.takenBy[$0] == nil }
        if !leftover.isEmpty { events.append(.lotsDiscarded(lots: leftover)) }
        state.phase = .market
        for seat in today.order.sorted() {
            guard let reason = autoPassReason(state.players[seat], need: today.demandToday,
                                              price: state.config.shopPrice) else { continue }
            state.today!.marketDone[seat] = true
            events.append(.marketPassed(seat: seat, automatic: reason))
        }
        closeMarketIfDone(&state, &events)
    }

    private static func closeMarketIfDone(_ state: inout GameState, _ events: inout [GameEvent]) {
        let today = state.today!
        guard today.order.allSatisfy({ today.marketDone[$0] }) else { return }
        night(&state, &events)
    }

    private static func night(_ state: inout GameState, _ events: inout [GameEvent]) {
        let config = state.config
        let today = state.today!
        let need = today.demandToday
        var shortage = Array(repeating: 0, count: state.players.count)
        var satisfied = Array(repeating: 0, count: state.players.count)

        // Everybody settles at the same time.
        for seat in today.order.sorted() {
            var player = state.players[seat]
            var used = [Int](repeating: 0, count: kindCount)
            var short = [Int](repeating: 0, count: kindCount)
            var kept = [Int](repeating: 0, count: kindCount)
            var thrown = [Int](repeating: 0, count: kindCount)
            for kind in 0..<kindCount {
                used[kind] = min(player.stock[kind], need[kind])
                short[kind] = need[kind] - used[kind]
                let left = player.stock[kind] - used[kind]
                kept[kind] = min(config.stockCap, left)
                thrown[kind] = left - kept[kind]
            }
            satisfied[seat] = used.reduce(0, +)
            shortage[seat] = short.reduce(0, +)
            player.stock = kept
            player.life -= shortage[seat]
            state.players[seat] = player
            events.append(.nightSettled(NightReport(
                seat: seat, need: need, usedByKind: used, shortageByKind: short, discardedByKind: thrown,
                satisfied: satisfied[seat], shortage: shortage[seat],
                lifeAfter: player.life, stockAfter: kept, discarded: thrown.reduce(0, +))))
        }

        let survivors = today.order.filter { state.players[$0].life > 0 }
        if survivors.count < config.playerCount && state.stats.firstEliminationDay == nil {
            state.stats.firstEliminationDay = today.day
        }

        var result: GameResult?
        var allDownLevel: TieBreakLevel?
        if survivors.isEmpty {
            // Decided before anybody is marked out: the keys only read tonight's numbers.
            let (winner, level) = allDownWinner(state, order: today.order, satisfied: satisfied)
            result = GameResult(winner: winner, day: today.day, allDown: true, decidedBy: level)
            allDownLevel = level
        } else if survivors.count == 1 {
            result = GameResult(winner: survivors[0], day: today.day, allDown: false, decidedBy: nil)
        }

        // Rule 5: everybody at 0 life or less is out -- on an all-down night the winner too.
        for seat in today.order.sorted() where state.players[seat].life <= 0 {
            state.players[seat].eliminatedOnDay = today.day
            events.append(.playerEliminated(seat: seat, day: today.day))
        }

        if let result {
            if let allDownLevel {
                // Rule 6: the tie-break names the single winner among the fallen.
                events.append(.allDownWinner(seat: result.winner, day: today.day, decidedBy: allDownLevel))
            }
            state.result = result
            state.phase = .finished
            events.append(.gameEnded(result))
            return
        }
        // RULES-v2 "结束上界": nobody can survive the night of `lastDay` (proof in RuleConfig.lastDay).
        precondition(today.day < config.lastDay,
                     "game \(state.gameID) still has \(survivors.count) players after day \(today.day)")
        startDay(today.day + 1, &state, &events)
    }

    /// All-down tie-break (RULES-v2 rule 6): remaining life (not truncated), units satisfied
    /// tonight, effective stock for tomorrow night, then today's seat order.
    static func allDownWinner(_ state: GameState, order: [Int], satisfied: [Int]) -> (Int, TieBreakLevel) {
        let tomorrow = state.today!.demandTomorrow
        func tomorrowStock(_ seat: Int) -> Int {
            (0..<kindCount).reduce(0) { $0 + min(state.players[seat].stock[$1], tomorrow[$1]) }
        }
        let keys: [(TieBreakLevel, (Int) -> Int)] = [
            (.life, { state.players[$0].life }),
            (.satisfiedTonight, { satisfied[$0] }),
            (.tomorrowStock, tomorrowStock),
        ]
        var contenders = order
        for (level, key) in keys {
            let best = contenders.map(key).max()!
            contenders = contenders.filter { key($0) == best }
            if contenders.count == 1 { return (contenders[0], level) }
        }
        return (contenders[0], .seatOrder)  // `contenders` keeps today's order
    }
}
