public enum Actor: Codable, Equatable, Hashable, Sendable {
    /// The table itself (only `start`).
    case system
    case seat(Int)
}

public enum Action: Codable, Equatable, Sendable {
    /// Draw the seat order and weather, then open day 1.
    case start
    /// Sealed bid, 0...cash. 0 means "not bidding".
    case bid(Int)
    /// Take the lot at this index (only the seat at the head of the pick queue).
    case pick(lot: Int)
    /// Buy one unit of a kind that is short for tonight.
    case buy(ResourceKind)
    /// Skip the market tonight.
    case passMarket

    public var name: String {
        switch self {
        case .start: return "start"
        case .bid: return "bid"
        case .pick: return "pick"
        case .buy: return "buy"
        case .passMarket: return "passMarket"
        }
    }
}

/// The single input type of `Engine.apply`. Human taps, computer players, the CLI and
/// save replays all go through it.
public struct Command: Codable, Equatable, Sendable {
    public var gameID: UInt64
    /// Optimistic concurrency token: must equal `GameState.eventCount`. A command built
    /// from an older view of the game (an earlier day, phase or another player's move) is
    /// rejected as stale instead of being applied to a state it was not meant for.
    public var expectedEventCount: Int
    public var actor: Actor
    public var action: Action
    /// Branch of play the command was built on (`GameSession.branchID`). Two sessions
    /// restored from the same save share the game ID and the event count, so
    /// `expectedEventCount` alone cannot tell them apart; `GameSession.submit` refuses a
    /// command whose branch is not its own (`SessionError.wrongBranch`). The engine does
    /// not read this field, and sessions log commands without it, so saves and replays
    /// never contain a branch.
    public var branchID: UInt64?

    public init(gameID: UInt64, expectedEventCount: Int, actor: Actor, action: Action, branchID: UInt64? = nil) {
        self.gameID = gameID
        self.expectedEventCount = expectedEventCount
        self.actor = actor
        self.action = action
        self.branchID = branchID
    }

    /// Command against the current state (`branch`: see `branchID`).
    public static func make(_ action: Action, by actor: Actor, on state: GameState, branch: UInt64? = nil) -> Command {
        Command(gameID: state.gameID, expectedEventCount: state.eventCount, actor: actor, action: action,
                branchID: branch)
    }
}

public enum RuleError: Error, Equatable, Codable, Sendable {
    case invalidConfig(String)
    case wrongGame(expected: UInt64, got: UInt64)
    case staleCommand(expectedEventCount: Int, got: Int)
    case wrongPhase(phase: Phase, action: String)
    /// `start` must come from the system; player actions from a seat.
    case actorNotAllowed(actor: Actor, action: String)
    case unknownSeat(Int)
    case playerEliminated(seat: Int)
    case alreadySubmitted(seat: Int)
    case notYourTurn(seat: Int, current: Int)
    case negativeBid(Int)
    case bidExceedsCash(bid: Int, cash: Int)
    case invalidLot(Int)
    case lotAlreadyTaken(Int)
    case notShortTonight(ResourceKind)
    case cannotAfford(price: Int, cash: Int)
    case gameOver
}
