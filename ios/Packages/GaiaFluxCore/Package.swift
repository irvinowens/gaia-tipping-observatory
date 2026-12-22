// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "GaiaFluxCore",
    platforms: [
        .iOS(.v16),
        .macOS(.v13)
    ],
    products: [
        .library(
            name: "GaiaFluxCore",
            targets: ["GaiaFluxCore"]
        ),
        .executable(
            name: "GaiaIosSimCli",
            targets: ["GaiaIosSimCli"]
        )
    ],
    targets: [
        .systemLibrary(
            name: "CSQLite",
            pkgConfig: "sqlite3",
            providers: [
                .apt(["libsqlite3-dev"])
            ]
        ),
        .target(
            name: "GaiaFluxCore",
            dependencies: [
                .target(name: "CSQLite", condition: .when(platforms: [.linux]))
            ]
        ),
        .executableTarget(
            name: "GaiaIosSimCli",
            dependencies: ["GaiaFluxCore"]
        ),
        .testTarget(
            name: "GaiaFluxCoreTests",
            dependencies: ["GaiaFluxCore"]
        )
    ]
)
