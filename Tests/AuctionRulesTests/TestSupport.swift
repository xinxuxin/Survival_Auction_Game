@testable import AuctionRules
import Testing

/// A started game with four seats driven by the test (no computer logic in this module).
func startedGame(seed: UInt64 = 7, rotation: SeatRotation = .survivors) -> GameState {
    var config = RuleConfig.standard
    config.seatRotation = rotation
    var state = try! Engine.newGame(GameSetup(gameID: 1000 + seed, seed: seed, config: config,
                                              controllers: Array(repeating: .human, count: 4)))
    try! Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
    return state
}

@discardableResult
func act(_ state: inout GameState, _ seat: Int, _ action: Action) throws(RuleError) -> [GameEvent] {
    try Engine.apply(Command.make(action, by: .seat(seat), on: state), to: &state)
}

/// Applies `command` and checks it fails with exactly `error` and leaves the state untouched.
func expectRejected(_ state: GameState, _ command: Command, _ error: RuleError,
                    sourceLocation: SourceLocation = #_sourceLocation) {
    var copy = state
    #expect(throws: error, sourceLocation: sourceLocation) { try Engine.apply(command, to: &copy) }
    #expect(copy == state, "rejected command changed the state", sourceLocation: sourceLocation)
}

func expectRejected(_ state: GameState, seat: Int, _ action: Action, _ error: RuleError,
                    sourceLocation: SourceLocation = #_sourceLocation) {
    expectRejected(state, Command.make(action, by: .seat(seat), on: state), error, sourceLocation: sourceLocation)
}

/// Scripted decisions for driving a game in rule tests.
struct Script {
    var bid: (GameState, Int) -> Int = { _, _ in 0 }
    var pick: (GameState, Int) -> Int = { state, _ in state.view(for: 0)!.availableLots[0] }
    var market: (GameState, Int) -> Action = { _, _ in .passMarket }
}

/// Applies one pending action. Returns false when nothing is pending.
@discardableResult
func step(_ state: inout GameState, _ script: Script) -> Bool {
    guard let seat = state.pendingSeats.first else { return false }
    let action: Action
    switch state.phase {
    case .bidding: action = .bid(script.bid(state, seat))
    case .picking: action = .pick(lot: script.pick(state, seat))
    case .market: action = script.market(state, seat)
    case .notStarted, .finished: return false
    }
    do {
        try act(&state, seat, action)
    } catch {
        Issue.record("script produced illegal action \(action) for seat \(seat): \(error)")
        return false
    }
    return true
}

/// Plays until the day number changes or the game ends.
func finishDay(_ state: inout GameState, _ script: Script = Script()) {
    let day = state.day
    while state.phase != .finished && state.day == day {
        if !step(&state, script) { return }
    }
}

/// Moves to the market of the current day with everybody bidding 0.
func skipToMarket(_ state: inout GameState) {
    while state.phase == .bidding, let seat = state.pendingSeats.first {
        try! act(&state, seat, .bid(0))
    }
}

/// Gives every seat so much life that nobody goes out during multi-day tests.
func makeImmortal(_ state: inout GameState) {
    for seat in 0..<state.players.count { state.players[seat].life = 1000 }
}
