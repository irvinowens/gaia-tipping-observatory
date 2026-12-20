---
name: ble-virtual-aosp-ux-testing
description: >-
  Virtualize an embedded BLE peripheral (ESP32, nRF52/53, STM32WB, etc.) and an AOSP Android
  mobile app (zero Google Play Services, global/Asia-ready) over a real Bluetooth Core Spec 5.3
  L2CAP/ATT/GATT-over-TCP transport with live fault injection, drive real UI input via headless
  AOSP Native-Skia screenshots, and iterate usability with a lightly-technical user tester and
  UI/UX design swarm until both approve. Use whenever testing BLE discovery, GATT sync,
  fault recovery, or mobile app onboarding/UX without physical hardware or /dev/kvm.
---

# Virtualized BLE L2CAP-over-TCP & AOSP Mobile UX Testing

Use this skill to prove **real end-to-end BLE protocol interoperability, fault recovery, persistence, and human-friendly mobile UX** before buying or flashing physical boards—even on headless cloud VMs without `/dev/kvm` or Bluetooth radios.

## Architecture Overview

1. **Virtual Embedded Peripheral (C/C++/Rust):** Compiles directly against the project's **exact production firmware codecs, CRC, and GATT payload builders**—never mock serialization! Exposes:
   - **Data Socket (`127.0.0.1:9400`):** Framed BLE 5.0 Extended Advertising / BLE 4.2 Legacy beacons + LE-ACL Connect + real **L2CAP CID `0x0004` / ATT / GATT** server.
   - **Control Socket (`127.0.0.1:9401`):** Live deterministic fault injection (`STATUS`, `RSSI`, `MODE EXT50|LEGACY`, `FAULT GATT133 <n>`, `FAULT DROP_AFTER_READ <n>`, `FAULT CLEAR`).
   - Full wire protocol specification: [`references/l2cap_tcp_protocol.md`](./references/l2cap_tcp_protocol.md).
2. **Debug-Only Android L2CAP Client Stack (`src/debug/`):** Sits behind a thin `BleTransportFactory` interface in `src/main/`. Release builds (`src/release/`) stay 100% pure Android BLE with **zero localhost sockets** and **zero Google Play Services** (AOSP/Asia-compatible).
3. **Headless AOSP UI & Screenshot Harness:** Uses **Robolectric 4.14+ (`GraphicsMode.NATIVE`, `@Config(sdk = [33])`)** + Jetpack Compose `createAndroidComposeRule<MainActivity>()` to drive real simulator taps on the real `MainActivity` + SQLite DB + live TCP L2CAP bridge, rendering real Google Skia PNG screenshots in ~20–60s without needing `/dev/kvm`.
   - Full setup & gotchas: [`references/aosp_robolectric_skia.md`](./references/aosp_robolectric_skia.md).
4. **Two-Agent Iterative Usability Loop:** Visually audits every rendered PNG with BOTH a **Lightly-Technical User Tester** and a **UI/UX Design Swarm** until both return `SATISFIED` / `APPROVED`.
   - Reusable subagent prompts & checklists: [`references/ux_review_personas.md`](./references/ux_review_personas.md).

---

## Step-by-Step Procedure

### Phase 1 — Build the Virtual Embedded BLE Peripheral (`:9400` / `:9401`)
1. Read [`references/l2cap_tcp_protocol.md`](./references/l2cap_tcp_protocol.md) for the exact framing (`[1 B LinkType][2 B Len LE][Payload]`), ATT opcodes (`0x02/0x03`, `0x10/0x11`, `0x08/0x09`, `0x0A/0x0B`, `0x0C/0x0D`, write rejection `0x01/0x03`), and control commands.
2. Write the virtual board daemon linking directly against the real firmware headers/libraries (e.g., `g++ -std=c++17 -O2 -Wall -Wextra -Werror -pthread ...`), seeded with realistic multi-page telemetry (including edge-case events such as spikes, alerts, or low battery).
3. Enforce the device's security posture on the virtual ATT server: if the device is **strictly read-only / zero-pairing**, reject `ATT_WRITE_REQ (0x12)` and `ATT_WRITE_CMD (0x52)` with `ATT_ERROR_RSP (0x01)` error `0x03 (WRITE_NOT_PERMITTED)`.
4. Launch the daemon in the background (e.g., `run_command` with `IsDaemon: true`) and smoke-test the control socket using the bundled helper:
   ```bash
   python3 <path/to/skill>/scripts/ble_ctrl.py STATUS
   ```

### Phase 2 — Add Debug-Only Android L2CAP Client Stack (Zero Release Leakage)
1. Define a minimal `BleTransportFactory` interface in `android/app/src/main/...`.
2. Implement `PlatformBleFactory` in **`src/release/`** returning ONLY real Android `BluetoothLeScanner` / `BluetoothGatt` adapters (never referencing `Socket`, `127.0.0.1`, or virtual drivers).
3. Implement `VirtualL2capBleStack` + `PlatformBleFactory` in **`src/debug/`**:
   - Auto-detect the virtual bridge (`127.0.0.1:9400` or configurable host/port) and fall back cleanly to real Android BLE when unreachable.
   - Implement real L2CAP CID `0x0004` framing, ATT MTU exchange (517 B), Primary Service Discovery, Characteristic Discovery, ATT Read, and ATT Read Blob (`0x0C/0x0D`) for payloads larger than `MTU - 1`.
   - Map `0x85` (133) connect failures into the app's real GATT 133 `close()` + backoff retry state machine, and map abrupt socket close into `GATT_CONN_TIMEOUT` / link-loss recovery.
4. Write a fast protocol integration test (`src/testDebug/.../VirtualL2capEndToEndTest.kt`) verifying:
   - Live BLE 5.0 Extended Adv and BLE 4.2 Legacy beacon decoding (`0 s` connect)
   - Write-rejection (`ATT_WRITE_REQ -> 0x03`) if read-only
   - Full multi-page GATT pull + long characteristic Read Blob transfer
   - Live fault injection (`FAULT GATT133 1` auto-recovery and `FAULT DROP_AFTER_READ <k>` partial commit + resume)

### Phase 3 — Capture Full End-to-End AOSP Walkthrough Screenshots
1. Check `/dev/kvm`. **Do not waste time booting QEMU ARM64-on-x86_64 or QEMU TCG Android 13 without `/dev/kvm`** (it trips Android Watchdog timeouts). Follow [`references/aosp_robolectric_skia.md`](./references/aosp_robolectric_skia.md) to configure Robolectric 4.14+ with `@GraphicsMode(GraphicsMode.Mode.NATIVE)` and `@Config(sdk = [33], qualifiers = "w393dp-h851dp-xxhdpi")`.
2. Write an interactive Compose UI walkthrough test (`src/testDebug/.../AospVirtualBoardUiUxTest.kt`) that drives **real touch input** (`performClick`) across every critical user state and saves full-resolution PNG screenshots to `<Artifact Directory>/scratch/aosp_ux/`:
   - `01`: Home / Entry screen
   - `02`: First-time Bluetooth permission onboarding (zero-GPS explainer + empty state / demo option)
   - `03`: Live BLE advertisement discovered (hardware metadata + waiting history)
   - `04`: Transient radio busy fault (`FAULT GATT133 2` -> cooldown & user reassurance)
   - `05`: Mid-transfer signal drop (`FAULT DROP_AFTER_READ 2` -> partial save persisted + exact `Resume (N)` count)
   - `06`: Full GATT sync complete (database row count asserted equal to full board backlog!)
   - `07`: Detail / data visualization / export view (use an in-window modal overlay or popup window compositing so the sheet renders visibly in `decorView.draw`)
3. **Assert both ends at the end of the UI test:**
   - Assert local SQLite/Room database contains 100% of the virtual board's records (catches silent early-break pagination bugs!).
   - Query `ble_ctrl.py STATUS` (or control socket) and assert `adv_sent > 0`, `gatt_sessions > 0`, and `att_pdus > 0`.

### Phase 4 — Run Iterative Usability & Visual Audit Loop
1. Visually inspect every captured PNG yourself with `view_file` first to catch obvious clipping, truncation, or raw enum strings (`snake_case`).
2. Invoke (or message) BOTH subagents defined using [`references/ux_review_personas.md`](./references/ux_review_personas.md):
   - **Lightly-Technical Target User Tester** (everyday volunteer/consumer persona — hunts jargon, scary error codes like `GATT 133`, confusing dual CTAs, contradictory status banners, and broken arithmetic like `Saved 5 ... Resume (7)` -> `All 6 saved`).
   - **UI/UX Design Swarm** (hunts typography/line-height bugs, 360dp–393dp clipping, contrast, hierarchy, and design-system parity).
3. Fix every bug and UX defect uncovered, add unit regression tests for any state-machine/resume bug caught, re-run the live AOSP test, and submit refreshed PNGs via `send_message`.
4. **Repeat until BOTH agents explicitly return `SATISFIED` and `APPROVED`.**

### Phase 5 — Final Verification & Security Gate
1. Run native firmware tests with ASan + UBSan (`-fsanitize=address,undefined -Wall -Wextra -Werror`).
2. Run the full Android build & test matrix (`gradle testDebugUnitTest assembleDebug assembleRelease --no-daemon --rerun-tasks`) so both Debug tests and R8-minified Release APK are verified.
3. Run the bundled Red Team static security gate:
   ```bash
   python3 <path/to/skill>/scripts/verify_ble_security_gates.py \
     --android-dir <path/to/android> \
     --firmware-dir <path/to/firmware>
   ```
   (Add `--allow-ble-writes` or `--allow-play-services` ONLY if the project explicitly requires them.)
4. Stop any temporary virtual board daemon before finishing, and include a clear **epistemic scope note**: virtual L2CAP-over-TCP + AOSP Native-Skia verifies production codecs, GATT state machines, SQLite persistence, fault recovery, and rendered UI pixels, while physical RF antenna range, vendor BLE chip quirks, and real battery life still require validation on physical hardware.
