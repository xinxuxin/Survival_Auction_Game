// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SurvivalAuction",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [
        .library(name: "AuctionRules", targets: ["AuctionRules"]),
        .library(name: "AuctionBots", targets: ["AuctionBots"]),
        .executable(name: "AuctionSim", targets: ["AuctionSim"]),
    ],
    targets: [
        // Pure rules engine: Swift standard library + Foundation (Codable/JSON only).
        // No Apple-only frameworks, so it can also build on Linux later.
        .target(name: "AuctionRules"),
        .target(name: "AuctionBots", dependencies: ["AuctionRules"]),
        .executableTarget(name: "AuctionSim", dependencies: ["AuctionRules", "AuctionBots"]),
        // Tests use Swift Testing (`import Testing`): it ships with the Command Line Tools,
        // XCTest does not.
        .testTarget(name: "AuctionRulesTests", dependencies: ["AuctionRules"]),
        // Fixtures are read through #filePath (see GoldenGameTests), not as bundle resources.
        .testTarget(name: "AuctionBotsTests", dependencies: ["AuctionRules", "AuctionBots"], exclude: ["Fixtures"]),
    ],
    swiftLanguageModes: [.v6]
)
