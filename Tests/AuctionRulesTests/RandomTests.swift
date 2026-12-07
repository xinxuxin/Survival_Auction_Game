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

    @Test func cosmeticRandomnessCannotChangeAGame() {
        // The engine never reads `.cosmetic`; drawing from it between commands changes nothing.
        var plain = startedGame(seed: 11)
        var noisy = startedGame(seed: 11)
        var cosmetic = GameRandom.stream(seed: 11, purpose: .cosmetic)
        for _ in 0..<30 {
            _ = cosmetic.next()
            step(&plain, Script(bid: { s, seat in min(2, s.players[seat].cash) }))
            step(&noisy, Script(bid: { s, seat in min(2, s.players[seat].cash) }))
        }
        #expect(plain == noisy)
    }
}

enum GoldenValues {
    // Recorded from this implementation (xoshiro256** seeded by SplitMix64).
    static let seed1State0: UInt64 = 0x910A_2DEC_8902_5CC1
    static let shuffleSeed1 = [4, 7, 0, 2, 1, 6, 3, 5]
    static let stream42Lots3: UInt64 = 10_007_211_915_853_125_170
}
