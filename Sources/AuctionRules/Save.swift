import Foundation

public enum SaveError: Error, Equatable, Sendable {
    case unsupportedFormat(found: Int, supported: Int)
    /// The save was written by a different rules version. There is no migration yet:
    /// replaying old commands under new rules would silently change the game.
    case unsupportedRulesVersion(found: Int, supported: Int)
    case unsupportedRandomAlgorithm(found: String, supported: String)
    /// Header fields disagree with each other (for example the config snapshot says
    /// another rules version than the header).
    case inconsistentHeader(String)
    /// Replaying the recorded commands from the setup failed or did not reproduce the
    /// saved state and events.
    case replayMismatch(String)
    case decoding(String)
}

/// A saved game: header (versions + config snapshot), the command log, the event log
/// and the current state. Loading replays the commands from the setup and requires the
/// result to match the saved state and events exactly, so a save is both a snapshot and
/// a proof of how the game got there.
public struct GameSave: Codable, Equatable, Sendable {
    /// Save layout version. Older and newer formats are refused by their header; there are
    /// no migrations (no released app yet).
    /// - 1: first v2 engine.
    /// - 2: all-down night eliminates the winner too (`allDownWinner` event), per-kind night
    ///   report, reason for automatic market passes.
    public static let currentFormat = 2

    public var format: Int
    public var rulesVersion: Int
    public var randomAlgorithm: String
    public var setup: GameSetup
    public var commands: [Command]
    public var events: [GameEvent]
    public var state: GameState

    public init(setup: GameSetup, commands: [Command], events: [GameEvent], state: GameState) {
        self.format = GameSave.currentFormat
        self.rulesVersion = state.rulesVersion
        self.randomAlgorithm = state.randomAlgorithm
        self.setup = setup
        self.commands = commands
        self.events = events
        self.state = state
    }

    public func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        return try encoder.encode(self)
    }

    /// Only the version header, so any format can be identified before its body is read.
    private struct Header: Decodable {
        var format: Int
    }

    /// Reads the format header first: another format is `.unsupportedFormat` whatever its
    /// body looks like; only the current format's body is decoded.
    public static func decode(_ data: Data) throws(SaveError) -> GameSave {
        let decoder = JSONDecoder()
        let header: Header
        do {
            header = try decoder.decode(Header.self, from: data)
        } catch {
            throw SaveError.decoding(String(describing: error))
        }
        guard header.format == currentFormat else {
            throw SaveError.unsupportedFormat(found: header.format, supported: currentFormat)
        }
        do {
            return try decoder.decode(GameSave.self, from: data)
        } catch {
            throw SaveError.decoding(String(describing: error))
        }
    }

    /// Checks versions, replays and verifies. Returns the verified save.
    public func verified() throws(SaveError) -> GameSave {
        guard format == GameSave.currentFormat else {
            throw SaveError.unsupportedFormat(found: format, supported: GameSave.currentFormat)
        }
        for found in [rulesVersion, setup.config.rulesVersion, state.rulesVersion]
        where found != RuleConfig.currentRulesVersion {
            throw SaveError.unsupportedRulesVersion(found: found, supported: RuleConfig.currentRulesVersion)
        }
        for found in [randomAlgorithm, state.randomAlgorithm] where found != RandomAlgorithm.current {
            throw SaveError.unsupportedRandomAlgorithm(found: found, supported: RandomAlgorithm.current)
        }
        guard state.setup == setup else { throw SaveError.inconsistentHeader("state.setup differs from setup") }

        let replayed = try GameSave.replay(setup: setup, commands: commands)
        guard replayed.events == events else {
            throw SaveError.replayMismatch("event log differs from replay")
        }
        guard replayed.state == state else {
            throw SaveError.replayMismatch("state differs from replay")
        }
        return self
    }

    /// "Seed + command list" replay.
    public static func replay(setup: GameSetup, commands: [Command]) throws(SaveError) -> (state: GameState, events: [GameEvent]) {
        do {
            var state = try Engine.newGame(setup)
            var events: [GameEvent] = []
            for command in commands {
                events += try Engine.apply(command, to: &state)
            }
            return (state, events)
        } catch {
            throw SaveError.replayMismatch("command rejected during replay: \(error)")
        }
    }
}
