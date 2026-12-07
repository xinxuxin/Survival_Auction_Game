import AuctionRules

/// Command-line options of the `AuctionSim` batch simulator. Parsing lives here (not in the
/// executable) so it can be tested.
public struct SimulationOptions: Equatable, Sendable {
    public var games = 10_000
    public var seedStart: UInt64 = 510_000
    public var strategies: [SimStrategy] = SimStrategy.allCases
    public var rotation: SeatRotation = .survivors
    public var jobs: Int
    public var json = false
    /// `--export-trace FILE`: also write every game as one `GameTrace` JSON line.
    public var exportTrace: String?

    /// Largest `--games` value (10^8 games per strategy, far beyond any useful run). It
    /// keeps every per-strategy count and index sum far from `Int` overflow.
    public static let maxGames = 100_000_000

    public init(jobs: Int) {
        self.jobs = jobs
    }

    public static let usage = """
    Usage: AuctionSim [--games N] [--seed-start S] [--strategy all|adaptive|b0|b1|b3|b5|b8]...
                      [--seating survivor|fixed4] [--jobs J] [--json] [--export-trace FILE]

    Plays N games per strategy (seeds S..S+N-1) with the strategy in seat 0 against the
    careful, future and gambler computers, and prints the RULES-v2 playability metrics.
    N is at most 100000000.
      --seating survivor   official rule: seat order rotates among survivors (default)
      --seating fixed4     Python reference semantics, for comparison runs only
      --json               print one JSON document instead of the table
      --export-trace FILE  also write each game as a JSON line (seat ring, weather, packs,
                           bid randomness, daily bids/market/night, result) for
                           design/reference/replay_trace.py
    """

    /// Parses the arguments after the program name. Returns `nil` for `--help`.
    public static func parse(_ arguments: [String], defaultJobs: Int) throws(SimulationOptionsError) -> SimulationOptions? {
        var options = SimulationOptions(jobs: defaultJobs)
        var chosen: [SimStrategy] = []
        var i = 0
        func value() throws(SimulationOptionsError) -> String {
            i += 1
            guard i < arguments.count else { throw SimulationOptionsError("missing value for \(arguments[i - 1])") }
            return arguments[i]
        }
        func require<T>(_ parsed: T?, _ message: String) throws(SimulationOptionsError) -> T {
            guard let parsed else { throw SimulationOptionsError(message) }
            return parsed
        }
        while i < arguments.count {
            switch arguments[i] {
            case "--games": options.games = try require(Int(try value()), "--games needs an integer")
            case "--seed-start": options.seedStart = try require(UInt64(try value()), "--seed-start needs an integer")
            case "--jobs": options.jobs = max(1, try require(Int(try value()), "--jobs needs an integer"))
            case "--strategy":
                let name = try value()
                if name == "all" {
                    chosen += SimStrategy.allCases
                } else {
                    chosen.append(try require(SimStrategy(rawValue: name), "unknown strategy \(name)"))
                }
            case "--seating":
                switch try value() {
                case "survivor", "survivors": options.rotation = .survivors
                case "fixed4": options.rotation = .fixedFour
                case let other: throw SimulationOptionsError("unknown seating \(other)")
                }
            case "--json": options.json = true
            case "--export-trace": options.exportTrace = try value()
            case "-h", "--help": return nil
            default: throw SimulationOptionsError("unknown argument \(arguments[i])")
            }
            i += 1
        }
        // Each strategy once: the report is keyed by strategy.
        var seen = Set<SimStrategy>()
        for strategy in chosen {
            guard seen.insert(strategy).inserted else {
                throw SimulationOptionsError("strategy \(strategy.rawValue) given more than once (\"all\" includes every strategy)")
            }
        }
        if !chosen.isEmpty { options.strategies = chosen }
        if options.games < 1 { throw SimulationOptionsError("--games must be positive") }
        if options.games > maxGames { throw SimulationOptionsError("--games must be at most \(maxGames)") }
        // Seeds seedStart ... seedStart + games - 1 must all exist.
        if UInt64(options.games - 1) > UInt64.max - options.seedStart {
            throw SimulationOptionsError("--seed-start \(options.seedStart) + --games \(options.games) runs past the largest seed \(UInt64.max)")
        }
        return options
    }
}

public struct SimulationOptionsError: Error, Equatable, Sendable, CustomStringConvertible {
    public var message: String
    public init(_ message: String) { self.message = message }
    public var description: String { message }
}
