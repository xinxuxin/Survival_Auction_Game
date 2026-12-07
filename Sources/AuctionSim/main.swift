import AuctionBots
import AuctionRules
import Foundation

typealias Options = SimulationOptions

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("error: \(message)\n\n\(SimulationOptions.usage)\n".utf8))
    exit(2)
}

func parse(_ arguments: [String]) -> Options {
    do {
        guard let options = try SimulationOptions.parse(arguments, defaultJobs: ProcessInfo.processInfo.activeProcessorCount) else {
            print(SimulationOptions.usage)
            exit(0)
        }
        return options
    } catch {
        fail(error.message)
    }
}

func simulate(_ strategy: SimStrategy, _ options: Options) async -> SimMetrics {
    let chunks = max(1, min(options.jobs, options.games))
    // Ceiling division without forming `games + chunks - 1`.
    let size = options.games / chunks + (options.games % chunks == 0 ? 0 : 1)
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

/// Writes every game of every strategy as one `GameTrace` JSON line (strategies in the
/// given order, seeds ascending).
func exportTraces(to file: FileHandle, _ options: Options) async {
    let chunks = max(1, min(options.jobs, options.games))
    let size = options.games / chunks + (options.games % chunks == 0 ? 0 : 1)
    for strategy in options.strategies {
        let lines = await withTaskGroup(of: (Int, Data).self) { group in
            for chunk in 0..<chunks {
                let lower = chunk * size
                let upper = min(options.games, lower + size)
                if lower >= upper { continue }
                let seedStart = options.seedStart
                let rotation = options.rotation
                group.addTask {
                    let encoder = JSONEncoder()
                    encoder.outputFormatting = [.sortedKeys]
                    var data = Data()
                    for offset in lower..<upper {
                        let trace = Simulation.trace(seed: seedStart + UInt64(offset), strategy: strategy, rotation: rotation)
                        data += try! encoder.encode(trace)
                        data.append(0x0A)
                    }
                    return (chunk, data)
                }
            }
            var parts: [(Int, Data)] = []
            for await part in group { parts.append(part) }
            return parts.sorted { $0.0 < $1.0 }.map(\.1)
        }
        for data in lines { file.write(data) }
    }
}

/// Creates (or truncates) the trace file before any game is played.
func openTraceFile(_ path: String) -> FileHandle {
    do {
        try Data().write(to: URL(fileURLWithPath: path))
        return try FileHandle(forWritingTo: URL(fileURLWithPath: path))
    } catch {
        fail("cannot write \(path): \(error.localizedDescription)")
    }
}

let options = parse(Array(CommandLine.arguments.dropFirst()))
let traceFile = options.exportTrace.map(openTraceFile)
var results: [(SimStrategy, SimMetrics)] = []
let clock = ContinuousClock()
let started = clock.now
for strategy in options.strategies {
    results.append((strategy, await simulate(strategy, options)))
}
if let traceFile {
    await exportTraces(to: traceFile, options)
    try traceFile.close()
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
    print("seating=\(options.rotation.rawValue) games=\(options.games) seeds=\(options.seedStart)..\(options.seedStart + (UInt64(options.games) - 1)) config=\(RuleConfig.standard.configID) rules=v\(RuleConfig.currentRulesVersion)")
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
