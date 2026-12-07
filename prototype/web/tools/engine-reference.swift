// Offline fixture exporter. Link the real AuctionRules and AuctionBots modules (ENGINE.md).
import AuctionBots
import AuctionRules
import Foundation

@main struct EngineReference {
    struct Golden: Encodable {
        var seed: String
        var humanSeat: Int
        var eventHash: String
        var events: Int
        var endDay: Int
        var winner: Int
        var allDown: Bool
    }

    static func main() throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        for (seed, humanSeat): (UInt64, Int) in [(3, 0), (0, 2), (UInt64.max, 3)] {
            var controllers: [ControllerKind] = [.careful, .future, .gambler]
            controllers.insert(.human, at: humanSeat)
            var session = try GameSession(setup: GameSetup(gameID: seed, seed: seed, controllers: controllers))
            while !session.waitingFor.isEmpty {
                let view = session.state.view(for: humanSeat)!
                // Same script as GoldenGameTests, reading only the human view.
                let action: Action
                switch view.phase {
                case .bidding:
                    action = .bid(min(view.cash, 2 + view.day % 3))
                case .picking:
                    var best = view.availableLots[0]
                    for lot in view.availableLots where view.lots[lot].total > view.lots[best].total { best = lot }
                    action = .pick(lot: best)
                case .market:
                    let kind = ResourceKind.allCases.first { view.stock[$0.rawValue] < view.needToday[$0.rawValue] }
                    if let kind, view.cash >= view.shopPrice { action = .buy(kind) }
                    else { action = .passMarket }
                default:
                    preconditionFailure("Unexpected human input phase: \(view.phase)")
                }
                try session.submit(action, seat: humanSeat)
            }
            let result = session.state.result!
            var hash: UInt64 = 0xCBF2_9CE4_8422_2325
            for byte in try encoder.encode(session.events) {
                hash ^= UInt64(byte)
                hash &*= 0x0000_0100_0000_01B3
            }
            let record = Golden(seed: String(seed), humanSeat: humanSeat,
                                eventHash: String(hash, radix: 16), events: session.events.count,
                                endDay: result.day, winner: result.winner, allDown: result.allDown)
            print(String(decoding: try encoder.encode(record), as: UTF8.self))
        }
    }
}
