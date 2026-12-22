# GAIA Tipping Observatory — Native iOS 16+ Field Sync App

> **Status: REV 2.1 · ALPHA PRE-BENCH**
> This native iOS 16+ SwiftUI + CoreBluetooth application implements the GAIA Open Flux Chamber zero-friction, strictly read-only walk-by sync architecture and Editorial Daylight / Orbital Night visual parity with [gaiatippingobservatory.com](https://gaiatippingobservatory.com). Physical ESP32-S3 chamber-to-iPhone bench trials remain pending hardware fabrication.

## Architecture

```text
ios/
├── project.yml                           # XcodeGen manifest (iOS 16.0+, Swift 6, zero remote deps)
├── Packages/GaiaFluxCore/                # Cross-platform SwiftPM core (Linux + iOS + macOS)
│   └── Sources/GaiaFluxCore/             # Wire codecs, CRC-32/16, COSORE CSV, SQLite WAL store, sync coordinator
├── GaiaObservatoryApp/                   # Native iOS 16+ SwiftUI + CoreBluetooth application
│   ├── GaiaObservatoryApp.swift          # @main 3-tab NavigationStack entry point
│   ├── BLE/CoreBluetoothTransport.swift  # Strictly read-only CBCentralManager + CBPeripheral (serial queue)
│   ├── Network/GaiaApiClient.swift       # Ephemeral URLSession, strict api.opensensemap.org allowlist, no redirects
│   ├── Security/KeychainTokenStore.swift # Device-only Keychain for optional openSenseMap access_token
│   ├── Theme/GaiaTheme.swift             # Editorial Daylight & Orbital Night tokens, HIG buttons, Alpha capsule
│   ├── ViewModels/FieldSyncViewModel.swift
│   ├── Views/
│   │   ├── FieldSyncView.swift           # Privacy pre-prompt, walk-by scan, demo chamber, ShareLink CSV
│   │   ├── ChamberDetailSheet.swift      # .sheet detents, Canvas CO2/CH4 + bubble burst sparkline
│   │   ├── ObservatoryTabView.swift      # 44.9% Dispatch hero + Orbital Night 3D Earth switch
│   │   ├── ObservatoryWebView.swift      # Non-persistent WKWebView, zero JS bridges, strict host allowlist
│   │   ├── AboutAlphaView.swift          # Privacy guarantees, Keychain token setup, scientific archive
│   │   └── EpistemicScopeSheet.swift     # Machine-checked Lean 4 math vs pending physical bench scope
│   └── Resources/
│       ├── Info.plist                    # NSBluetoothAlwaysUsageDescription only (zero location, strict ATS)
│       ├── PrivacyInfo.xcprivacy         # Zero tracking, zero collected data types, CA92.1 & C617.1
│       └── Assets.xcassets/
└── Tools/verify_ios_security_gates.py    # Automated Red Team static security & UI hygiene gate
```

## Security, Privacy & Red Team Guarantees

- **Strictly Read-Only CoreBluetooth**: Uses `readValue(for:)` exclusively on allowlisted GAIA service/characteristic UUIDs on a dedicated serial `DispatchQueue`. Zero `writeValue(`, zero `setNotifyValue(true)` (no CCCD writes), zero Bluetooth pairing/bonding, zero BLE OTA, max 1 active connection, and strict byte/CRC bounds.
- **Zero GPS / Zero Location / Zero Hardware ID Persistence**: Zero `CoreLocation` imports, zero `NSLocation*` keys in `Info.plist`, zero `AdSupport`/IDFA, and `CBPeripheral.identifier` is never persisted or uploaded.
- **Zero Debug Leakage in Release**: Any virtual/demo bridge hooks are isolated inside `#if DEBUG`; Release archives contain zero `127.0.0.1` or socket code.
- **Apple Privacy Manifest (`PrivacyInfo.xcprivacy`)**: Declares `NSPrivacyTracking = false`, `NSPrivacyTrackingDomains = []`, `NSPrivacyCollectedDataTypes = []`, and exact required-reason APIs (`CA92.1` for non-sensitive UI preferences, `C617.1` for temporary CSV share files).
- **Device-Only Keychain**: Optional openSenseMap `access_token` is stored strictly in iOS Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`) and never written to `UserDefaults`, SQLite, or logs.
- **Hardened Networking & WebView**:
  - `GaiaApiClient` uses `URLSessionConfiguration.ephemeral` (`urlCache = nil`), strictly allowlists `https://api.opensensemap.org`, and blocks all HTTP redirects (`willPerformHTTPRedirection -> nil`).
  - `ObservatoryWebView` uses `WKWebsiteDataStore.nonPersistent()`, disables JS popups and link previews, registers zero `WKScriptMessageHandler` bridges, and allowlists only `https://gaiatippingobservatory.com`, `https://www.gaiatippingobservatory.com`, and `https://gaiatippingobservatory.org`.

## Transparent Ubuntu vs. macOS Verification Scope

Because development and automated tests in this repository run on Linux (`ubuntu-24.04`) as well as macOS (`macos-15`) CI:

| Verification Layer | Verified on Ubuntu Linux | Verified on macOS 15 + Xcode CI (`.github/workflows/ios-ci.yml`) | Physical iPhone + ESP32-S3 Bench |
| --- | --- | --- | --- |
| `GaiaFluxCore` wire decoders, CRC-32/16, COSORE CSV, SQLite WAL store, sync state machine | `swift test` (Swift 6) | `swift test` | Pending Rev 2.1 hardware |
| Swift 6 syntax parsing of all `ios/GaiaObservatoryApp/**/*.swift` files | `swiftc -parse` | Full `xcodebuild` typecheck & link | Pending physical device |
| Red Team static security gate (`verify_ios_security_gates.py`) & `plistlib` checks | Automated PASS | Automated PASS | N/A |
| SwiftUI + CoreBluetooth + WebKit compilation (`Debug` & `Release` Simulator) | Not available on Linux (Apple SDK frameworks require Xcode/macOS) | Automated `xcodegen` + `xcodebuild` | Pending TestFlight / bench |

## Building Locally on macOS (Xcode 16+)

```bash
brew install xcodegen
cd ios
xcodegen generate --spec project.yml
open GaiaObservatory.xcodeproj
```

To run the automated Red Team security gate locally (macOS or Linux):

```bash
python3 ios/Tools/verify_ios_security_gates.py --ios-dir ios
```
