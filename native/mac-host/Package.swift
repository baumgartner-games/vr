// swift-tools-version:6.0
// Der native Host fürs Fernrendern (docs/agents/fernrendern.md, Abschnitt „Native App“).
import PackageDescription

let package = Package(
  name: "bgvr-host",
  platforms: [.macOS(.v14)],
  targets: [
    .executableTarget(
      name: "bgvr-host",
      path: "Sources/bgvr-host",
      swiftSettings: [.swiftLanguageMode(.v5)],
      linkerSettings: [
        .linkedFramework("VideoToolbox"),
        .linkedFramework("CoreMedia"),
        .linkedFramework("CoreVideo"),
        .linkedFramework("Metal"),
        .linkedFramework("ScreenCaptureKit"),
        .linkedFramework("Network"),
      ]
    )
  ]
)
