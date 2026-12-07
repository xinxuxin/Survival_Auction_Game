import AuctionRules

/// Decision policy for a computer-controlled seat.
public enum BotPolicy: Equatable, Sendable {
    case profile(BotProfile)
    /// Bids `min(cash, amount)` every day; picks and shops like the adaptive profile
    /// (Python: fixed strategies value lots with the adaptive weights).
    case fixedBid(Int)

    public init?(_ controller: ControllerKind) {
        switch controller {
        case .human: return nil
        case .careful: self = .profile(.careful)
        case .future: self = .profile(.future)
        case .gambler: self = .profile(.gambler)
        case .adaptive: self = .profile(.adaptive)
        case .fixedBid(let amount): self = .fixedBid(amount)
        }
    }

    var valuationProfile: BotProfile {
        switch self {
        case .profile(let profile): return profile
        case .fixedBid: return .adaptive
        }
    }

    /// Values of all offered lots, from this seat's own view only.
    public func values(_ view: PlayerView) -> [LotValue] {
        let missing = BotBrain.missing(stock: view.stock, need: view.needToday)
        return view.lots.map {
            BotBrain.value(stock: view.stock, lot: $0, need: view.needToday, tomorrow: view.needTomorrow,
                           profile: valuationProfile, missing: missing)
        }
    }

    public func bid(_ view: PlayerView, randomness: BidRandomness) -> Int {
        switch self {
        case .fixedBid(let amount):
            return min(view.cash, amount)
        case .profile(let profile):
            return BotBrain.bid(profile: profile, cash: view.cash, life: view.life,
                                missing: BotBrain.missing(stock: view.stock, need: view.needToday),
                                price: view.shopPrice, values: values(view), randomness: randomness)
        }
    }

    /// Re-values the lots that are still available when it is this seat's turn. (The
    /// seat's own stock cannot change between bidding and picking, so the ranking is the
    /// one the bid was based on.)
    public func pick(_ view: PlayerView) -> Int {
        BotBrain.pick(values: values(view), available: view.availableLots)
    }

    public func market(_ view: PlayerView) -> ResourceKind? {
        BotBrain.marketChoice(stock: view.stock, need: view.needToday, cash: view.cash, price: view.shopPrice)
    }
}

/// Drives computer seats through `Engine.apply`, exactly like a human client would.
public enum Autopilot {
    /// The bot's private random stream for a day. Derived from the game seed by the table,
    /// never shown to the bot itself.
    static func randomness(state: GameState, seat: Int) -> BidRandomness {
        randomness(seed: state.setup.seed, seat: seat, day: state.day)
    }

    /// Same, from the seed (also used by the simulator's trace export).
    static func randomness(seed: UInt64, seat: Int, day: Int) -> BidRandomness {
        var rng = GameRandom.stream(seed: seed, purpose: .bot(seat: seat), index: UInt64(day))
        return BidRandomness.draw(&rng)
    }

    /// Next command for a computer seat whose input the engine is waiting for, or `nil`
    /// if only humans (or nobody) are pending.
    public static func nextCommand(_ state: GameState) -> Command? {
        for seat in state.pendingSeats {
            if let command = command(for: seat, in: state) { return command }
        }
        return nil
    }

    /// What the computer in `seat` would submit now, or `nil` for a human seat or outside
    /// the input phases. The decision reads only `state.view(for: seat)` plus the bot's own
    /// random stream.
    static func command(for seat: Int, in state: GameState) -> Command? {
        guard state.players.indices.contains(seat), let policy = BotPolicy(state.players[seat].controller),
              let view = state.view(for: seat) else {
            return nil
        }
        let action: Action
        switch state.phase {
        case .bidding:
            action = .bid(policy.bid(view, randomness: randomness(state: state, seat: seat)))
        case .picking:
            action = .pick(lot: policy.pick(view))
        case .market:
            action = policy.market(view).map(Action.buy) ?? .passMarket
        case .notStarted, .finished:
            return nil
        }
        return Command.make(action, by: .seat(seat), on: state)
    }

    /// Applies computer commands until a human must act or the game ends. Bids of all
    /// computer seats are therefore sealed as soon as a bidding phase opens, before any
    /// human bid exists.
    public static func run(_ state: inout GameState, onCommand: (Command, [GameEvent]) -> Void = { _, _ in }) {
        while let command = nextCommand(state) {
            do {
                let events = try Engine.apply(command, to: &state)
                onCommand(command, events)
            } catch {
                preconditionFailure("computer produced an illegal command \(command): \(error)")
            }
        }
    }
}
