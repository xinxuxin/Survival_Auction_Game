@testable import AuctionRules
import Testing

@Suite struct RandomTests {
    @Test func splitMix64MatchesReferenceVector() {
        // Reference: SplitMix64 seeded with 0 (Vigna's splitmix64.c).
        var sm = SplitMix64(state: 0)
        #expect(sm.next() == 0xE220_A839_7B1D_CDAF)
        #expect(sm.next() == 0x6E78_9E6A_A1B9_65F4)
    }

    @Test func xoshiroMatchesReferenceVector() {
        // Reference: xoshiro256** with state {1, 2, 3, 4} (Blackman & Vigna's C code).
        var rng = Xoshiro256StarStar(words: (1, 2, 3, 4))
        #expect((0..<4).map { _ in rng.next() } == [11520, 0, 1_509_978_240, 1_215_971_899_390_074_240])
    }

    @Test func algorithmIsPinnedByGoldenValues() {
        // If this fails the random algorithm changed: bump RandomAlgorithm.current.
        var rng = GameRandom.stream(seed: 42, purpose: .lots, index: 3)
        let first = (0..<4).map { _ in rng.next() }
        var again = GameRandom.stream(seed: 42, purpose: .lots, index: 3)
        #expect((0..<4).map { _ in again.next() } == first)
        #expect(first[0] == GoldenValues.stream42Lots3)
        var shuffleRng = Xoshiro256StarStar(seed: 1)
        #expect(shuffleRng.shuffled(Array(0..<8)) == GoldenValues.shuffleSeed1)
        #expect(Xoshiro256StarStar(seed: 1).s0 == GoldenValues.seed1State0)
    }

    @Test func uniformIsUnbiasedAndInRange() {
        var rng = Xoshiro256StarStar(seed: 99)
        var counts = Array(repeating: 0, count: 7)
        for _ in 0..<70_000 { counts[rng.uniform(below: 7)] += 1 }
        // Expected 10,000 each; 5 sigma is about 460.
        for count in counts { #expect(abs(count - 10_000) < 460) }
        for _ in 0..<1000 {
            let value = rng.uniform(in: 0...9)
            #expect((0...9).contains(value))
        }
    }

    @Test func streamsAreIndependentByPurposeAndIndex() {
        var a = GameRandom.stream(seed: 5, purpose: .weather)
        var b = GameRandom.stream(seed: 5, purpose: .lots, index: 0)
        var c = GameRandom.stream(seed: 5, purpose: .lots, index: 1)
        var d = GameRandom.stream(seed: 5, purpose: .bot(seat: 1), index: 1)
        let values = [a.next(), b.next(), c.next(), d.next()]
        #expect(Set(values).count == 4)
    }

    /// Every stream a game reads (seating, weather, lots, each computer seat, for every
    /// index up to the last day + 1) and every cosmetic stream an interface may use starts
    /// with a different number, for several seeds: no purpose shares another's stream.
    /// (Full review: the old test only drew from a cosmetic copy, which nothing reads.)
    @Test func everyPurposeHasItsOwnStream() {
        let codes = [StreamPurpose.seating, .weather, .lots, .cosmetic] + (0..<4).map { StreamPurpose.bot(seat: $0) }
        #expect(Set(codes.map(\.code)).count == codes.count, "purpose codes must be distinct")
        let lastIndex = UInt64(RuleConfig.standard.lastDay + 1)
        for seed: UInt64 in [0, 1, 11, 510_000, .max] {
            var seen: [UInt64: String] = [:]
            for purpose in codes {
                for index in 0...lastIndex {
                    var rng = GameRandom.stream(seed: seed, purpose: purpose, index: index)
                    let first = rng.next()
                    #expect(seen[first] == nil, "seed \(seed): \(purpose)/\(index) repeats \(seen[first] ?? "")")
                    seen[first] = "\(purpose)/\(index)"
                }
            }
            #expect(seen.count == codes.count * Int(lastIndex + 1))
        }
    }

    /// The same game is played with 0, 1, 7 and 1,000 cosmetic draws (from a new cosmetic
    /// stream each step) between commands; events and final state must not change. This
    /// holds because a stream is a pure function of (seed, purpose, index): a shared
    /// per-seed generator, or a stream derivation that depends on earlier streams or
    /// draws, fails it.
    @Test func cosmeticDrawsDoNotChangeTheGame() {
        func play(cosmeticDraws: Int) -> (GameState, [GameEvent]) {
            var state = try! Engine.newGame(GameSetup(gameID: 11, seed: 11, controllers: Array(repeating: .human, count: 4)))
            var events = try! Engine.apply(Command.make(.start, by: .system, on: state), to: &state)
            var step: UInt64 = 0
            while let seat = state.pendingSeats.first {
                var cosmetic = GameRandom.stream(seed: 11, purpose: .cosmetic, index: step)
                for _ in 0..<cosmeticDraws { _ = cosmetic.next() }
                step += 1
                let action: Action
                switch state.phase {
                case .bidding: action = .bid(min(Int(step % 4), state.players[seat].cash))
                case .picking: action = .pick(lot: state.view(for: seat)!.availableLots.last!)
                default: action = .passMarket
                }
                events += try! Engine.apply(Command.make(action, by: .seat(seat), on: state), to: &state)
            }
            return (state, events)
        }
        let plain = play(cosmeticDraws: 0)
        #expect(plain.0.phase == .finished)
        for draws in [1, 7, 1000] {
            let noisy = play(cosmeticDraws: draws)
            #expect(noisy.0 == plain.0 && noisy.1 == plain.1, "\(draws) cosmetic draws per step changed the game")
        }
    }
}

enum GoldenValues {
    // Recorded from this implementation (xoshiro256** seeded by SplitMix64).
    static let seed1State0: UInt64 = 0x910A_2DEC_8902_5CC1
    static let shuffleSeed1 = [4, 7, 0, 2, 1, 6, 3, 5]
    static let stream42Lots3: UInt64 = 10_007_211_915_853_125_170
}
