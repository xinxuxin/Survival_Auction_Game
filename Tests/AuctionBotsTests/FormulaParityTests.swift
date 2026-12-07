@testable import AuctionBots
import AuctionRules
import Foundation
import Testing

/// Layer (a) of the Python comparison: valuation, bid, pick and market choice for every
/// case exported by `design/reference/export_formula_cases.py`, compared exactly (scores
/// by IEEE-754 bit pattern).
@Suite struct FormulaParityTests {
    struct Case: Decodable {
        var policy: String
        var stock: [Int]
        var cash: Int
        var life: Int
        var price: Int
        var need: [Int]
        var tomorrow: [Int]
        var lots: [[Int]]
        var available: [Int]
        var rollBits: UInt64
        var jitter: Int
        var missing: Int
        var scoreBits: [UInt64]
        var gapAfter: [Int]
        var bid: Int
        var rolled: Bool
        var pick: Int
        var market: Int?
    }

    struct File: Decodable { var cases: [Case] }

    static func load() throws -> [Case] {
        let root = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let url = root.appendingPathComponent("design/reference/formula-cases.json")
        return try JSONDecoder().decode(File.self, from: Data(contentsOf: url)).cases
    }

    func policy(_ name: String) -> BotPolicy {
        switch name {
        case "careful": return .profile(.careful)
        case "future": return .profile(.future)
        case "gambler": return .profile(.gambler)
        case "adaptive": return .profile(.adaptive)
        default: return .fixedBid(Int(name.dropFirst())!)
        }
    }

    @Test func everyExportedCaseMatchesPythonExactly() throws {
        let cases = try Self.load()
        #expect(cases.count >= 500)
        var mismatches: [String] = []
        for (index, c) in cases.enumerated() {
            let policy = policy(c.policy)
            let view = PlayerView(
                seat: 0, day: 1, phase: .bidding, cash: c.cash, life: c.life, stock: c.stock,
                needToday: c.need, needTomorrow: c.tomorrow, lots: c.lots.map(Lot.init(units:)),
                availableLots: c.available, shopPrice: c.price, aliveCount: c.lots.count,
                seatOrder: [0], ownBid: nil)
            let values = policy.values(view)
            let randomness = BidRandomness(gamblerRoll: Double(bitPattern: c.rollBits), jitter: c.jitter)
            let bid = policy.bid(view, randomness: randomness)
            let pick = policy.pick(view)
            let market = policy.market(view)?.rawValue

            if BotBrain.missing(stock: c.stock, need: c.need) != c.missing { mismatches.append("\(index) missing") }
            if values.map(\.score.bitPattern) != c.scoreBits {
                mismatches.append("\(index) scores \(values.map(\.score)) vs \(c.scoreBits.map(Double.init(bitPattern:)))")
            }
            if values.map(\.gapAfter) != c.gapAfter { mismatches.append("\(index) gapAfter") }
            if bid != c.bid { mismatches.append("\(index) \(c.policy) bid \(bid) vs \(c.bid)") }
            if pick != c.pick { mismatches.append("\(index) pick \(pick) vs \(c.pick)") }
            if market != c.market { mismatches.append("\(index) market \(String(describing: market)) vs \(String(describing: c.market))") }
        }
        #expect(mismatches.isEmpty, "\(mismatches.count) mismatches: \(mismatches.prefix(10))")
    }

    @Test func casesCoverTheInterestingBranches() throws {
        let cases = try Self.load()
        let profileCases = cases.filter { !$0.policy.hasPrefix("b") }
        #expect(profileCases.contains { $0.bid == 0 })
        #expect(profileCases.filter { $0.bid > 0 }.count > 300)
        #expect(cases.contains { $0.policy == "gambler" && $0.rolled && Double(bitPattern: $0.rollBits) < 0.25 },
                "gambler raise branch")
        #expect(cases.contains { $0.policy == "careful" && $0.missing == 0 && $0.bid > 0 }, "careful reserve bid")
        #expect(cases.contains { $0.cash < $0.price && $0.bid > 0 && !$0.policy.hasPrefix("b") }, "danger: spend all")
        #expect(Set(cases.compactMap(\.market)) == [0, 1, 2])
    }
}
