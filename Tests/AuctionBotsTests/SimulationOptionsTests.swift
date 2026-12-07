@testable import AuctionBots
import AuctionRules
import Testing

@Suite struct SimulationOptionsTests {
    func parse(_ arguments: [String]) throws(SimulationOptionsError) -> SimulationOptions? {
        try SimulationOptions.parse(arguments, defaultJobs: 4)
    }

    @Test func defaultsAreTheOfficialBaselineRun() throws {
        let options = try #require(try parse([]))
        #expect(options.games == 10_000 && options.seedStart == 510_000)
        #expect(options.strategies == SimStrategy.allCases)
        #expect(options.rotation == .survivors && options.jobs == 4 && !options.json && options.exportTrace == nil)
        #expect(try parse(["--help"]) == nil)
    }

    @Test func strategiesAreKeptInTheGivenOrder() throws {
        let options = try #require(try parse(["--strategy", "b3", "--strategy", "adaptive"]))
        #expect(options.strategies == [.b3, .adaptive])
    }

    /// Review finding 5: a repeated strategy crashed the report (duplicate dictionary key).
    @Test(arguments: [["--strategy", "b3", "--strategy", "b3"], ["--strategy", "all", "--strategy", "b8"]])
    func repeatedStrategyIsRejected(arguments: [String]) {
        #expect(throws: SimulationOptionsError.self) { try parse(arguments) }
    }

    /// Review finding 5: seeds S..S+N-1 must fit in UInt64.
    @Test func seedRangePastUInt64IsRejected() throws {
        #expect(throws: SimulationOptionsError.self) {
            try parse(["--seed-start", String(UInt64.max), "--games", "2"])
        }
        #expect(throws: SimulationOptionsError.self) {
            try parse(["--seed-start", String(UInt64.max - 5), "--games", "7"])
        }
        // The last representable seed is fine.
        let last = try #require(try parse(["--seed-start", String(UInt64.max - 5), "--games", "6"]))
        #expect(last.seedStart == UInt64.max - 5 && last.games == 6)
    }

    /// Full review (low): `--games` had no upper bound (`Int.max` was accepted).
    @Test func gamesAreCappedAt10To8() throws {
        #expect(SimulationOptions.maxGames == 100_000_000)
        let most = try #require(try parse(["--games", "100000000"]))
        #expect(most.games == 100_000_000)
        for games in ["100000001", String(Int.max)] {
            #expect(throws: SimulationOptionsError("--games must be at most 100000000")) {
                try parse(["--games", games, "--seed-start", "0"])
            }
        }
    }

    @Test func exportTraceTakesAPath() throws {
        let options = try #require(try parse(["--export-trace", "out.jsonl", "--seating", "fixed4"]))
        #expect(options.exportTrace == "out.jsonl" && options.rotation == .fixedFour)
        #expect(throws: SimulationOptionsError("missing value for --export-trace")) { try parse(["--export-trace"]) }
    }

    @Test func badValuesAreRejected() {
        for arguments in [["--games", "0"], ["--games", "x"], ["--seating", "round"], ["--strategy", "b4"],
                          ["--seed-start", "-1"], ["--jobs"], ["--frobnicate"]] {
            #expect(throws: SimulationOptionsError.self, "\(arguments)") { try parse(arguments) }
        }
    }
}
