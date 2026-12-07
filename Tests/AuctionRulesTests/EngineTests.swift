@testable import AuctionRules
import Testing

@Suite struct FlowTests {
    @Test func startOpensDayOne() throws {
        var state = try Engine.newGame(.standardTable(gameID: 1, seed: 1))
        #expect(state.phase == .notStarted)
        let events = try Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
        guard case .gameStarted(_, 2, "52_holdout", let ring, let opening, _) = events[0] else {
            Issue.record("first event \(events[0])"); return
        }
        #expect(Set(ring) == [0, 1, 2, 3])
        #expect(opening == DeckInfo(firstDay: 1, cards: 8, bad: 7))
        #expect(events[1] == .dayStarted(day: 1, seatOrder: ring))
        #expect(events.filter { if case .incomePaid = $0 { return true } else { return false } }.count == 4)
        #expect(state.phase == .bidding)
        #expect(state.players.allSatisfy { $0.cash == 25 && $0.life == 5 && $0.stock == [1, 1, 1] })
        #expect(state.eventCount == events.count)
        #expect(state.today!.lots.count == 4)
    }

    @Test func bidZeroMeansNoLotAndNoPayment() throws {
        var state = startedGame()
        let order = state.today!.order
        try act(&state, order[0], .bid(3))
        for seat in order.dropFirst() { try act(&state, seat, .bid(0)) }
        #expect(state.phase == .picking)
        #expect(state.today!.pickQueue == [order[0]])
        let lot = state.today!.lots[2]
        let cashBefore = state.players[order[0]].cash
        let stockBefore = state.players[order[0]].stock
        let events = try act(&state, order[0], .pick(lot: 2))
        #expect(state.players[order[0]].cash == cashBefore - 3)
        #expect(state.players[order[0]].stock == zip(stockBefore, lot.units).map(+))
        for seat in order.dropFirst() { #expect(state.players[seat].cash == 25) }
        #expect(events.contains(.lotsDiscarded(lots: [0, 1, 3])))
    }

    @Test func availableLotsFollowThePhase() throws {
        var state = startedGame()
        let order = state.today!.order
        #expect(state.view(for: order[0])!.availableLots == [0, 1, 2, 3], "bidding: everything is on offer")
        try act(&state, order[0], .bid(2))
        try act(&state, order[1], .bid(1))
        for seat in order.dropFirst(2) { try act(&state, seat, .bid(0)) }
        #expect(state.phase == .picking)
        try act(&state, order[0], .pick(lot: 1))
        #expect(state.view(for: order[1])!.availableLots == [0, 2, 3], "picking: only untaken lots")
        try act(&state, order[1], .pick(lot: 3))
        #expect(state.phase == .market)
        for seat in order {
            #expect(state.view(for: seat)!.availableLots.isEmpty, "market: leftovers were discarded")
            #expect(state.view(for: seat)!.lots == state.today!.lots)
        }
    }

    @Test func bidOfWholeBalanceIsAccepted() throws {
        var state = startedGame()
        let seat = state.today!.order[1]
        try act(&state, seat, .bid(state.players[seat].cash))  // must not be blocked
        #expect(state.today!.bids[seat] == 25)
    }

    @Test func zeroBidIsAccepted() throws {
        var state = startedGame()
        try act(&state, 2, .bid(0))  // must not be blocked
        #expect(state.today!.bids[2] == 0)
    }

    @Test func invalidBidsAreRejectedWithoutChangingState() {
        let state = startedGame()
        expectRejected(state, seat: 1, .bid(-1), .negativeBid(-1))
        expectRejected(state, seat: 1, .bid(26), .bidExceedsCash(bid: 26, cash: 25))
    }

    @Test func higherBidPicksFirstAndEqualBidsFollowSeatOrder() throws {
        var state = startedGame(seed: 21)
        let order = state.today!.order
        let bids = [order[0]: 2, order[1]: 4, order[2]: 2, order[3]: 2]
        for seat in order { try act(&state, seat, .bid(bids[seat]!)) }
        #expect(state.today!.pickQueue == [order[1], order[0], order[2], order[3]])
    }

    @Test func allEqualBidsPickInTodaysSeatOrder() throws {
        var state = startedGame(seed: 22)
        makeImmortal(&state)
        finishDay(&state)  // day 2: the order has rotated
        let order = state.today!.order
        for seat in state.pendingSeats { try act(&state, seat, .bid(1)) }
        #expect(state.today!.pickQueue == order)
    }

    @Test func paymentHappensOnlyWhenPicking() throws {
        var state = startedGame()
        let order = state.today!.order
        for seat in order { try act(&state, seat, .bid(5)) }
        // Revealed, nobody has picked yet: nobody has paid.
        #expect(state.players.allSatisfy { $0.cash == 25 })
        try act(&state, order[0], .pick(lot: 0))
        #expect(state.players[order[0]].cash == 20)
        #expect(order.dropFirst().allSatisfy { state.players[$0].cash == 25 })
    }

    @Test func pickingOutOfTurnOrTakenLotIsRejected() throws {
        var state = startedGame()
        let order = state.today!.order
        for seat in order { try act(&state, seat, .bid(1)) }
        expectRejected(state, seat: order[1], .pick(lot: 0), .notYourTurn(seat: order[1], current: order[0]))
        expectRejected(state, seat: order[0], .pick(lot: 9), .invalidLot(9))
        try act(&state, order[0], .pick(lot: 0))
        expectRejected(state, seat: order[1], .pick(lot: 0), .lotAlreadyTaken(0))
    }
}

@Suite struct MarketTests {
    /// Market phase where `seat` is short of water tonight.
    func marketWithShortSeat(cash: Int) -> (GameState, Int) {
        var state = startedGame(seed: 5)
        let seat = state.today!.order[0]
        state.today!.weatherToday = Weather(hazard: .water, hard: false)  // need [2, 1, 1]
        for other in 0..<4 { state.players[other].stock = [2, 1, 1] }
        state.players[seat].stock = [1, 1, 1]
        state.players[seat].cash = cash
        skipToMarket(&state)
        return (state, seat)
    }

    @Test func exactlyFiveCashCanBuy() throws {
        var (state, seat) = marketWithShortSeat(cash: 5)
        #expect(state.phase == .market)
        #expect(state.pendingSeats == [seat])
        let events = try act(&state, seat, .buy(.water))  // must not be blocked
        #expect(events.first == .marketBought(seat: seat, kind: .water, price: 5, cashAfter: 0))
    }

    @Test func fourCashCannotBuy() {
        let (state, seat) = marketWithShortSeat(cash: 4)
        // Nothing affordable: the seat is passed automatically and the night already ran.
        #expect(state.day == 2)
        var market = marketWithShortSeat(cash: 5).0
        market.players[seat].cash = 4
        expectRejected(market, seat: seat, .buy(.water), .cannotAfford(price: 5, cash: 4))
    }

    @Test func marketOnlyCoversTonightsGap() {
        let (state, seat) = marketWithShortSeat(cash: 20)
        expectRejected(state, seat: seat, .buy(.food), .notShortTonight(.food))
    }

    @Test func marketSellsAtMostOneUnitPerNight() throws {
        var (state, seat) = marketWithShortSeat(cash: 20)
        state.players[seat].stock = [0, 0, 1]  // short of water (2) and food (1)
        let events = try act(&state, seat, .buy(.water))
        // Night already settled after the only pending seat bought.
        #expect(state.day == 2)
        let night = try #require(nightReport(events, seat: seat))
        #expect(night.shortage == 2, "need 4, held 1 + 1 bought: short 2")
        #expect(events.first == .marketBought(seat: seat, kind: .water, price: 5, cashAfter: 15))
    }

    @Test func secondPurchaseTheSameNightIsRejected() throws {
        var (state, seat) = marketWithShortSeat(cash: 20)
        // Keep the market open by leaving another seat undecided.
        let other = state.today!.order[1]
        state.players[seat].stock = [0, 0, 1]
        state.today!.marketDone[other] = false
        state.players[other].stock = [0, 1, 1]
        state.players[other].cash = 9
        try act(&state, seat, .buy(.water))
        #expect(state.phase == .market)
        expectRejected(state, seat: seat, .buy(.food), .alreadySubmitted(seat: seat))
        expectRejected(state, seat: seat, .buy(.water), .alreadySubmitted(seat: seat))
    }

    @Test func boughtUnitIsUsedTonightNotStored() throws {
        var (state, seat) = marketWithShortSeat(cash: 5)
        let events = try act(&state, seat, .buy(.water))
        #expect(state.players[seat].stock == [0, 0, 0])
        #expect(nightReport(events, seat: seat)?.shortage == 0)
    }
}

func nightReport(_ events: [GameEvent], seat: Int) -> NightReport? {
    for case .nightSettled(let report) in events where report.seat == seat { return report }
    return nil
}
