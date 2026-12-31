// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PSApp",
    platforms: [
        .iOS(.v17)
    ],
    products: [
        .library(
            name: "PSApp",
            targets: ["PSApp"]
        ),
    ],
    dependencies: [],
    targets: [
        .target(
            name: "PSApp",
            path: "Sources"
        ),
        .testTarget(
            name: "PSAppTests",
            dependencies: ["PSApp"]
        ),
    ]
)

