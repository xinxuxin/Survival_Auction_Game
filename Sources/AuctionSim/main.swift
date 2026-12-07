import AuctionBots
import AuctionRules
import Foundation

let usage = """
Usage: AuctionSim [--games N] [--seed-start S] [--strategy all|adaptive|b0|b1|b3|b5|b8]...
                  [--seating survivor|fixed4] [--jobs J] [--json]

Plays N games per strategy (seeds S..S+N-1) with the strategy in seat 0 against the
careful, future and gambler computers, and prints the RULES-v2 playability metrics.
  --seating survivor   official rule: seat order rotates among survivors (default)
  --seating fixed4     Python reference semantics, for comparison runs only
  --json               print one JSON document instead of the table
"""

struct Options {
    var games = 10_000
    var seedStart: UInt64 = 510_000
    var strategies: [SimStrategy] = SimStrategy.allCases
    var rotation: SeatRotation = .survivors
    var jobs = ProcessInfo.processInfo.activeProcessorCount
    var json = false
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("error: \(message)\n\n\(usage)\n".utf8))
    exit(2)
}

func require<T>(_ value: T?, _ message: String) -> T {
    guard let value else { fail(message) }
    return value
}

func parse(_ arguments: [String]) -> Options {
    var options = Options()
    var chosen: [SimStrategy] = []
    var i = 0
    func value() -> String {
        i += 1
        guard i < arguments.count else { fail("missing value for \(arguments[i - 1])") }
        return arguments[i]
    }
    while i < arguments.count {
        switch arguments[i] {
        case "--games": options.games = require(Int(value()), "--games needs an integer")
        case "--seed-start": options.seedStart = require(UInt64(value()), "--seed-start needs an integer")
        case "--jobs": options.jobs = max(1, require(Int(value()), "--jobs needs an integer"))
        case "--strategy":
            let name = value()
            if name == "all" {
                chosen += SimStrategy.allCases
            } else {
                chosen.append(require(SimStrategy(rawValue: name), "unknown strategy \(name)"))
            }
        case "--seating":
            switch value() {
            case "survivor", "survivors": options.rotation = .survivors
            case "fixed4": options.rotation = .fixedFour
            case let other: fail("unknown seating \(other)")
            }
        case "--json": options.json = true
        case "-h", "--help": print(usage); exit(0)
        default: fail("unknown argument \(arguments[i])")
        }
        i += 1
    }
    if !chosen.isEmpty { options.strategies = chosen }
    if options.games < 1 { fail("--games must be positive") }
    return options
}

func simulate(_ strategy: SimStrategy, _ options: Options) async -> SimMetrics {
    let chunks = max(1, min(options.jobs, options.games))
    let size = (options.games + chunks - 1) / chunks
    let records = await withTaskGroup(of: (Int, [GameRecord]).self) { group in
        for chunk in 0..<chunks {
            let lower = chunk * size
            let upper = min(options.games, lower + size)
            if lower >= upper { continue }
            let seedStart = options.seedStart
            let rotation = options.rotation
            group.addTask {
                (chunk, (lower..<upper).map {
                    Simulation.run(seed: seedStart + UInt64($0), strategy: strategy, rotation: rotation)
                })
            }
        }
        var parts: [(Int, [GameRecord])] = []
        for await part in group { parts.append(part) }
        return parts.sorted { $0.0 < $1.0 }.flatMap(\.1)
    }
    return SimMetrics(records: records)
}

func percent(_ value: Double) -> String { String(format: "%.2f%%", value * 100) }

struct Report: Codable {
    var rulesVersion: Int
    var configID: String
    var randomAlgorithm: String
    var seating: String
    var games: Int
    var seedStart: UInt64
    var strategies: [String: SimMetrics]
    /// RULES-v2 targets (only when all six strategies ran).
    var playability: [PlayabilityCheck]
    var command: String
}

let options = parse(Array(CommandLine.arguments.dropFirst()))
var results: [(SimStrategy, SimMetrics)] = []
let clock = ContinuousClock()
let started = clock.now
for strategy in options.strategies {
    results.append((strategy, await simulate(strategy, options)))
}
let elapsed = clock.now - started
let checks = Playability.evaluate(Dictionary(uniqueKeysWithValues: results.map { ($0.0, $0.1) }))

if options.json {
    let report = Report(
        rulesVersion: RuleConfig.currentRulesVersion, configID: RuleConfig.standard.configID,
        randomAlgorithm: RandomAlgorithm.current, seating: options.rotation.rawValue,
        games: options.games, seedStart: options.seedStart,
        strategies: Dictionary(uniqueKeysWithValues: results.map { ($0.0.rawValue, $0.1) }),
        playability: checks,
        command: "swift run -c release AuctionSim " + CommandLine.arguments.dropFirst().joined(separator: " "))
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    print(String(decoding: try encoder.encode(report), as: UTF8.self))
} else {
    print("seating=\(options.rotation.rawValue) games=\(options.games) seeds=\(options.seedStart)..\(options.seedStart + UInt64(options.games) - 1) config=\(RuleConfig.standard.configID) rules=v\(RuleConfig.currentRulesVersion)")
    print("strategy  days P10/P50/P90/max  cliff    duel(med)  wins seat0/careful/future/gambler      all-down")
    for (strategy, m) in results {
        let days = m.days.map(String.init).joined(separator: "/")
        let wins = m.wins.map { percent(m.rate($0)) }.joined(separator: "/")
        let duel = m.duelMedian.map { String(format: "%.1f", $0) } ?? "-"
        print(strategy.rawValue.padding(toLength: 10, withPad: " ", startingAt: 0)
              + days.padding(toLength: 21, withPad: " ", startingAt: 0)
              + percent(m.rate(m.cliff)).padding(toLength: 9, withPad: " ", startingAt: 0)
              + duel.padding(toLength: 11, withPad: " ", startingAt: 0)
              + wins.padding(toLength: 37, withPad: " ", startingAt: 0)
              + percent(m.rate(m.allDown)))
    }
    if let adaptive = results.first(where: { $0.0 == .adaptive })?.1 {
        let fixed = results.filter { $0.0 != .adaptive }
        if let best = fixed.max(by: { $0.1.wins[0] < $1.1.wins[0] }) {
            print("best fixed bid: \(best.0.rawValue) \(percent(best.1.rate(best.1.wins[0]))) (adaptive \(percent(adaptive.rate(adaptive.wins[0]))))")
        }
    }
    for check in checks {
        print("\(check.pass ? "PASS" : "FAIL")  \(check.name): \(check.value) (target \(check.target))")
    }
    FileHandle.standardError.write(Data("elapsed \(elapsed)\n".utf8))
}
