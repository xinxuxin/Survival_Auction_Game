import AuctionRules
import Foundation

public enum SessionError: Error, Equatable, Sendable {
    case rule(RuleError)
    /// The session only accepts human input for seats controlled by a human.
    case notHumanSeat(Int)
    /// The command was not built on this session's branch (`GameSession.command`): it
    /// comes from another session restored from the same save, from the session that wrote
    /// the save, or it carries no branch at all.
    case wrongBranch(expected: UInt64, got: UInt64?)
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
    /// Identifies this branch of play. Every new game and every `restore` draws a fresh one
    /// (system randomness, never the game's random streams), so two sessions restored from
    /// one save -- which share game ID and event count -- refuse each other's commands.
    /// Not saved: a restored session always starts a new branch.
    public let branchID: UInt64

    public init(setup: GameSetup) throws(RuleError) {
        state = try Engine.newGame(setup)
        commands = []
        events = []
        branchID = GameSession.newBranchID()
        try record(Command.make(.start, by: .system, on: state))
        runComputers()
    }

    private init(save: GameSave) {
        state = save.state
        commands = save.commands
        events = save.events
        branchID = GameSession.newBranchID()
    }

    private static func newBranchID() -> UInt64 { UInt64.random(in: .min ... .max) }

    public var setup: GameSetup { state.setup }
    public var humanSeats: [Int] { state.players.filter { $0.controller.isHuman }.map(\.seat) }
    /// Human seats the game is waiting for.
    public var waitingFor: [Int] { state.pendingSeats.filter { state.players[$0].controller.isHuman } }

    /// Submits a human command. Returns every event it caused, including the computers'
    /// replies and any automatic steps, in order.
    @discardableResult
    public mutating func submit(_ command: Command) throws(SessionError) -> [GameEvent] {
        guard command.branchID == branchID else {
            throw SessionError.wrongBranch(expected: branchID, got: command.branchID)
        }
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
        try submit(command(action, seat: seat))
    }

    /// Command for `action` by `seat` against the current state, on this branch. This is
    /// how an interface builds the command it submits later.
    public func command(_ action: Action, seat: Int) -> Command {
        Command.make(action, by: .seat(seat), on: state, branch: branchID)
    }

    /// Applies and logs `command`. The log never holds a branch (see `Command.branchID`),
    /// so a save does not depend on which session wrote it.
    private mutating func record(_ command: Command) throws(RuleError) {
        let produced = try Engine.apply(command, to: &state)
        var logged = command
        logged.branchID = nil
        commands.append(logged)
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
