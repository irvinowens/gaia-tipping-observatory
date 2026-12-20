# GAIA Tipping Observatory — Native Android App (`android/`)

Native Kotlin + Jetpack Compose Android application combining the **GAIA Tipping Observatory** (`Editorial Daylight` & `Orbital Night` design parity with `gaiatippingobservatory.com`) and **walk-by read-only BLE 5.0 Extended Advertising + Read-Only GATT data-mule sync** for **GAIA Open Flux Chamber v1**.

## Architecture (Inspired by Irvin Owens Jr.'s Bitgatt)

Built on a strict three-tier separation of concerns so Android Bluetooth stack quirks never leak into protocol math or UI logic:

1. **Tier 1 — Transport & Scanner (`ble/transport/`)**
   - **Single-Threaded Per-Peripheral Serialized Queue (`PeripheralConnectionQueue`):** Strictly 1 GATT operation in flight per peripheral so Android's `client_if` / OS GATT queue never fills or wedges across reconnects.
   - **Explicit Read-Only State Machine (`GattStateMachine`):** Zero write, zero CCCD notification-write, and zero bonding/pairing states. `Composite` sessions unconditionally run `gatt.close()` in `finally`.
   - **OEM Quirk Strategy Pattern (`BleStrategyProvider`):** Isolates Android 14+ auto-MTU 517, MediaTek 128-bit software UUID scan filtering (`mt*`), and Samsung API 26–30 post-connect timing quirks cleanly outside core logic.
   - **Shared Scanner Hygiene (`BleScannerController`):** Enforces a 4-starts-per-30s sliding window (1-slot safety buffer below Android's silent 5/30s scan cutoff), uses BLE 5.0 Extended Advertising (`setLegacy(false)`, `PHY_LE_ALL_SUPPORTED`) with automatic BLE 4.2 Legacy fallback, and deep-copies every scan record & characteristic byte array synchronously off Binder threads.
   - **User Control (`BluetoothStateMonitor`):** Never toggles Bluetooth behind the user's back; cleanly cancels in-flight transactions and calls `gatt.close()` on `STATE_OFF`.

2. **Tier 2 — Pure-Kotlin Wire Protocol & CSV (`ble/protocol/`, ZERO `android.*` imports)**
   - Exact bit-for-bit match with [`hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp`](../hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp) (verified by shared C++17 → Kotlin 80-byte `EXT80` & 20-byte `LEG20` golden vectors!).
   - Zero-Trust binary decoding: magic/version, IEEE-802.3 CRC-32, CRC-16-CCITT, physical plausibility bounds, and OWASP CSV formula-injection neutralization (`GaiaCsvExporter`).

3. **Tier 3 — Offline Data-Mule & Runtime Mocking (`ble/sync/`, `ble/mock/`, `data/`)**
   - **Broadcast-First (0 s connect):** Captures the full latest closure summary directly from the 115-byte BLE 5.0 Extended Advertising PDU with zero GATT handshake.
   - **Selective Read-Only GATT Pull:** Connects only when missed closures (`backlogCount > 1`) or full Level-0 raw 5 s closure logs (`co2_wet_ppm`, `tgs_v0_v`, `tgs_v1_v`) are needed, committing every verified chunk immediately to WAL-mode SQLite (`SqliteFluxMuleStore`) so out-of-range drops resume seamlessly.
   - **Runtime Mocking (`MockBleEngine`):** Powers both fast pure-JVM fault-injection tests (GATT 133, mid-transfer drop, BT-off, bad CRC flood) and the in-app **Demo Chamber Simulator**.

## Privacy & Security Guarantees (Red Team Audited)
- **Zero Location Tracking:** Android 12+ requests `BLUETOOTH_SCAN` with `android:usesPermissionFlags="neverForLocation"` (`ACCESS_FINE_LOCATION` strictly capped at `maxSdkVersion="30"`).
- **Zero PII in BLE:** Zero GPS coordinates, Wi-Fi SSIDs, operator names, or custom fork commit SHAs are ever broadcast.
- **Strictly Read-Only BLE:** Zero pairing/bonding, zero writable GATT characteristics, zero BLE OTA.
- **Hardened Networking & WebView:** `usesCleartextTraffic="false"`, `allowBackup="false"`, zero `@JavascriptInterface`, strict `gaiatippingobservatory.com` WebView host allowlist, and disabled HTTP redirects on uploads.

## Build & Test

```bash
cd android
gradle testDebugUnitTest assembleDebug
```

*Made and maintained with Antigravity. © 2027 Irvin Owens Jr. — The views expressed represent the views of Irvin Owens Jr. and in no way represent the views of his employer.*
