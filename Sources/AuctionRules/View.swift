/// What one seat is allowed to know: public information plus its own private state.
/// Computer players receive only this (never the seed, the hidden weather deck or other
/// players' sealed bids).
public struct PlayerView: Equatable, Sendable {
    public var seat: Int
    public var day: Int
    public var phase: Phase
    public var cash: Int
    public var life: Int
    public var stock: [Int]
    public var needToday: [Int]
    public var needTomorrow: [Int]
    public var lots: [Lot]
    /// Indices of lots that can still be taken: every untaken lot while bidding and
    /// picking, none once the picks are over (leftovers are discarded, `lotsDiscarded`).
    /// `lots` keeps the whole morning offer for the replay.
    public var availableLots: [Int]
    public var shopPrice: Int
    public var aliveCount: Int
    /// Today's public seat order (living seats).
    public var seatOrder: [Int]
    public var ownBid: Int?

    public init(seat: Int, day: Int, phase: Phase, cash: Int, life: Int, stock: [Int],
                needToday: [Int], needTomorrow: [Int], lots: [Lot], availableLots: [Int],
                shopPrice: Int, aliveCount: Int, seatOrder: [Int], ownBid: Int?) {
        self.seat = seat
        self.day = day
        self.phase = phase
        self.cash = cash
        self.life = life
        self.stock = stock
        self.needToday = needToday
        self.needTomorrow = needTomorrow
        self.lots = lots
        self.availableLots = availableLots
        self.shopPrice = shopPrice
        self.aliveCount = aliveCount
        self.seatOrder = seatOrder
        self.ownBid = ownBid
    }

    /// Units short tonight if nothing more is acquired.
    public var missingTonight: Int {
        (0..<kindCount).reduce(0) { $0 + max(0, needToday[$1] - stock[$1]) }
    }
}

extension GameState {
    /// View for `seat`, or `nil` before the first morning.
    public func view(for seat: Int) -> PlayerView? {
        guard let today, players.indices.contains(seat) else { return nil }
        let player = players[seat]
        let available: [Int]
        switch phase {
        case .bidding, .picking: available = today.takenBy.indices.filter { today.takenBy[$0] == nil }
        case .notStarted, .market, .finished: available = []
        }
        return PlayerView(
            seat: seat, day: today.day, phase: phase, cash: player.cash, life: player.life, stock: player.stock,
            needToday: today.demandToday, needTomorrow: today.demandTomorrow, lots: today.lots,
            availableLots: available,
            shopPrice: config.shopPrice, aliveCount: today.order.count, seatOrder: today.order,
            ownBid: today.bids[seat]
        )
    }
}
