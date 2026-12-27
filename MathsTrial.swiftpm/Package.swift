// swift-tools-version: 5.8
import AppleProductTypes
import PackageDescription

let package = Package(
    name: "MathsTrial",
    platforms: [.iOS("16.0")],
    products: [
        .iOSApplication(
            name: "MathsTrial",
            targets: ["AppModule"],
            displayVersion: "1.0",
            bundleVersion: "1",
            supportedDeviceFamilies: [.pad],
            supportedInterfaceOrientations: [.portrait, .landscapeRight, .landscapeLeft]
        )
    ],
    targets: [.executableTarget(name: "AppModule", path: ".")]
)
