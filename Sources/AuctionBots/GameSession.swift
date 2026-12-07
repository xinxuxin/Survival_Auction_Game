import AuctionRules
import Foundation

public enum SessionError: Error, Equatable, Sendable {
    case rule(RuleError)
    /// The session only accepts human input for seats controlled by a human.
    case notHumanSeat(Int)
}

/// A game plus its logs, with computer seats played automatically. This is what an app
/// screen holds: it submits the human's commands, the session runs the computers, and the
/// whole thing can be saved and restored at any point.
///
/// Once no human is alive the session plays the rest of the game to the end by itself.
public struct GameSession: Equatable, Sendable {
    public private(set) var state: GameState
    public private(set) var commands: [Command]
    public private(set) var events: [GameEvent]

    public init(setup: GameSetup) throws(RuleError) {
        state = try Engine.newGame(setup)
        commands = []
        events = []
        try record(Command.make(.start, by: .system, on: state))
        runComputers()
    }

    private init(save: GameSave) {
        state = save.state
        commands = save.commands
        events = save.events
    }

    public var setup: GameSetup { state.setup }
    public var humanSeats: [Int] { state.players.filter { $0.controller.isHuman }.map(\.seat) }
    /// Human seats the game is waiting for.
    public var waitingFor: [Int] { state.pendingSeats.filter { state.players[$0].controller.isHuman } }

    /// Submits a human command. Returns every event it caused, including the computers'
    /// replies and any automatic steps, in order.
    @discardableResult
    public mutating func submit(_ command: Command) throws(SessionError) -> [GameEvent] {
        if case .seat(let seat) = command.actor,
           state.players.indices.contains(seat), !state.players[seat].controller.isHuman {
            throw SessionError.notHumanSeat(seat)
        }
        let before = events.count
        do {
            try record(command)
        } catch {
            throw SessionError.rule(error)
        }
        runComputers()
        return Array(events[before...])
    }

    /// Convenience: `action` by `seat` against the current state.
    @discardableResult
    public mutating func submit(_ action: Action, seat: Int) throws(SessionError) -> [GameEvent] {
        try submit(Command.make(action, by: .seat(seat), on: state))
    }

    private mutating func record(_ command: Command) throws(RuleError) {
        let produced = try Engine.apply(command, to: &state)
        commands.append(command)
        events += produced
    }

    private mutating func runComputers() {
        var newCommands: [Command] = []
        var newEvents: [GameEvent] = []
        Autopilot.run(&state) { command, produced in
            newCommands.append(command)
            newEvents += produced
        }
        commands += newCommands
        events += newEvents
    }

    // MARK: - Save / restore

    public func save() -> GameSave {
        GameSave(setup: state.setup, commands: commands, events: events, state: state)
    }

    public func saveData() throws -> Data { try save().encoded() }

    /// Restores a verified save. Computer bids already sealed in the save stay exactly as
    /// they were; nothing is recomputed.
    public static func restore(_ save: GameSave) throws(SaveError) -> GameSession {
        var session = GameSession(save: try save.verified())
        // A save written by a session never has a computer pending; this only matters for
        // hand-made saves. Seats that already acted are not pending, so their commands
        // are never produced again.
        session.runComputers()
        return session
    }

    public static func restore(data: Data) throws(SaveError) -> GameSession {
        try restore(GameSave.decode(data))
    }
}
