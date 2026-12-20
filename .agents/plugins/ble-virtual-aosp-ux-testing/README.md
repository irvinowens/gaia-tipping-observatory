# `ble-virtual-aosp-ux-testing` — Antigravity Plugin & Skill

A general-purpose, hardware-free engineering plugin for testing **any embedded BLE peripheral** (ESP32-S3, nRF52/53, RP2040-W, STM32WB, etc.) together with **any Android/AOSP mobile app** (zero Google Play Services, global & Asia-ready) over a **real Bluetooth Core Spec 5.3 L2CAP/ATT/GATT transport over TCP**, paired with headless AOSP Native-Skia UI screenshot capture and iterative usability testing by a lightly-technical user persona + UI/UX design swarm.

## What's Inside

- [`plugin.json`](./plugin.json) — Native Antigravity plugin manifest.
- [`skills/ble-virtual-aosp-ux-testing/SKILL.md`](./skills/ble-virtual-aosp-ux-testing/SKILL.md) — Complete 6-phase engineering runbook.
- [`skills/ble-virtual-aosp-ux-testing/references/l2cap_tcp_protocol.md`](./skills/ble-virtual-aosp-ux-testing/references/l2cap_tcp_protocol.md) — Wire specification for BLE 5.0 Extended Adv, BLE 4.2 Legacy fallback, L2CAP CID `0x0004`, ATT opcodes, and live fault-injection control socket (`:9400` / `:9401`).
- [`skills/ble-virtual-aosp-ux-testing/references/aosp_robolectric_skia.md`](./skills/ble-virtual-aosp-ux-testing/references/aosp_robolectric_skia.md) — Headless AOSP 13 (`GraphicsMode.NATIVE`) + Compose simulator setup, KVM-less cloud pod guidance, and hard-won gotchas.
- [`skills/ble-virtual-aosp-ux-testing/references/ux_review_personas.md`](./skills/ble-virtual-aosp-ux-testing/references/ux_review_personas.md) — Ready-to-use subagent prompts for the Lightly-Technical User Tester and UI/UX Design Swarm.
- [`skills/ble-virtual-aosp-ux-testing/scripts/verify_ble_security_gates.py`](./skills/ble-virtual-aosp-ux-testing/scripts/verify_ble_security_gates.py) — Parameterized Red Team static security gate (zero release localhost sockets, zero Play Services, `neverForLocation`, `usesCleartextTraffic="false"`, zero BLE writes/pairing in read-only mode).
- [`skills/ble-virtual-aosp-ux-testing/scripts/ble_ctrl.py`](./skills/ble-virtual-aosp-ux-testing/scripts/ble_ctrl.py) — CLI helper to drive live fault injection (`GATT133`, `DROP_AFTER_READ`, `RSSI`, `MODE`) against any virtual BLE peripheral daemon.

## Installation & Reuse

- **In this repository:** Automatically discovered by Antigravity from `.agents/plugins/ble-virtual-aosp-ux-testing/`.
- **In any other project:** Copy `.agents/plugins/ble-virtual-aosp-ux-testing/` into `<other-repo>/.agents/plugins/` or install globally under `~/.gemini/config/plugins/`. The `ble-virtual-aosp-ux-testing` skill is also registered globally in your Antigravity account.
