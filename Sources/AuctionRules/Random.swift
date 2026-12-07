/// Explicit, versioned randomness.
///
/// Every random decision in a game is drawn from a *stream* derived from the game seed,
/// a purpose and an index (for example "supply lots, day 7"). Streams are independent:
/// drawing more numbers from one never shifts another, so adding cosmetic randomness to
/// a user interface (purpose `.cosmetic`) can never change how a game plays out.
///
/// Changing anything in this file changes game outcomes for a given seed. If you must,
/// bump `RandomAlgorithm.current` so saves recorded with the old algorithm are rejected.
public enum RandomAlgorithm {
    /// Recorded in every save. `GameSave.restore` refuses saves with a different value.
    public static let current = "xoshiro256**+splitmix64-streams/1"
}

/// SplitMix64 (Steele, Lea, Flood 2014). Used for seeding and stream derivation only.
public struct SplitMix64: Sendable {
    public var state: UInt64

    public init(state: UInt64) { self.state = state }

    public mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}

/// xoshiro256** 1.0 (Blackman, Vigna 2018).
public struct Xoshiro256StarStar: Sendable, Equatable {
    public private(set) var s0: UInt64
    public private(set) var s1: UInt64
    public private(set) var s2: UInt64
    public private(set) var s3: UInt64

    /// Seeds the four state words from SplitMix64, as recommended by the authors.
    public init(seed: UInt64) {
        var sm = SplitMix64(state: seed)
        s0 = sm.next(); s1 = sm.next(); s2 = sm.next(); s3 = sm.next()
        if s0 | s1 | s2 | s3 == 0 { s0 = 1 }  // the all-zero state is a fixed point
    }

    /// Raw state (reference test vectors only).
    init(words: (UInt64, UInt64, UInt64, UInt64)) {
        (s0, s1, s2, s3) = words
    }

    @inline(__always)
    private static func rotl(_ x: UInt64, _ k: UInt64) -> UInt64 { (x << k) | (x >> (64 &- k)) }

    public mutating func next() -> UInt64 {
        let result = Self.rotl(s1 &* 5, 7) &* 9
        let t = s1 << 17
        s2 ^= s0
        s3 ^= s1
        s1 ^= s2
        s0 ^= s3
        s2 ^= t
        s3 = Self.rotl(s3, 45)
        return result
    }

    /// Unbiased integer in `0..<bound` (Lemire's multiply-and-reject method).
    public mutating func uniform(below bound: Int) -> Int {
        precondition(bound > 0, "uniform(below:) needs a positive bound")
        let n = UInt64(bound)
        var m = next().multipliedFullWidth(by: n)
        if m.low < n {
            let threshold = (0 &- n) % n
            while m.low < threshold {
                m = next().multipliedFullWidth(by: n)
            }
        }
        return Int(m.high)
    }

    /// Unbiased integer in the closed range.
    public mutating func uniform(in range: ClosedRange<Int>) -> Int {
        range.lowerBound + uniform(below: range.upperBound - range.lowerBound + 1)
    }

    /// Double in [0, 1) with 53 random bits.
    public mutating func nextUnitDouble() -> Double {
        Double(next() >> 11) * 0x1.0p-53
    }

    /// Stable Fisher-Yates shuffle (walks from the last index down).
    public mutating func shuffle<T>(_ items: inout [T]) {
        guard items.count > 1 else { return }
        var i = items.count - 1
        while i > 0 {
            let j = uniform(below: i + 1)
            if i != j { items.swapAt(i, j) }
            i -= 1
        }
    }

    public mutating func shuffled<T>(_ items: [T]) -> [T] {
        var copy = items
        shuffle(&copy)
        return copy
    }

    /// Uniform element of a non-empty array.
    public mutating func element<T>(of items: [T]) -> T {
        items[uniform(below: items.count)]
    }
}

/// What a random stream is used for. The numeric codes are part of the random algorithm
/// version: never renumber them.
public enum StreamPurpose: Sendable, Equatable {
    case seating
    case weather
    case lots
    /// A computer player's private stream (index = day).
    case bot(seat: Int)
    /// Reserved for presentation-only randomness (animations, flavour text). The engine
    /// never reads it.
    case cosmetic

    var code: UInt64 {
        switch self {
        case .seating: return 1
        case .weather: return 2
        case .lots: return 3
        case .bot(let seat): return 0x100 + UInt64(seat)
        case .cosmetic: return 0x1000
        }
    }
}

public enum GameRandom {
    /// Independent stream for (seed, purpose, index).
    public static func stream(seed: UInt64, purpose: StreamPurpose, index: UInt64 = 0) -> Xoshiro256StarStar {
        var a = SplitMix64(state: seed)
        let k1 = a.next()
        var b = SplitMix64(state: k1 ^ (purpose.code &* 0xD1B5_4A32_D192_ED03))
        let k2 = b.next()
        var c = SplitMix64(state: k2 ^ (index &* 0x8CB9_2BA7_2F3D_8DD7))
        return Xoshiro256StarStar(seed: c.next())
    }
}
