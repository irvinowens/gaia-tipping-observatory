# GAIA Open GHG Ground Node v1

**An open-source, globally sourceable, <\$100 outdoor greenhouse-gas ground monitoring node designed for citizen scientists, schools, field researchers, and frontline communities.**

> [!CAUTION]
> **MANDATORY SCIENTIFIC SCOPE & LIFE-SAFETY NOTICE**
> 1. **Educational & Local-Plume Reference Prototype (Not a Planetary Tipping-Point Sensor):** Following an adversarial review by our atmospheric physics, biogeochemistry, statistics, and ethics swarms, open-air suburban backyard `SCD41`/`TGS2611` monitoring is **NOT** recommended for global GHG tipping-point detection (regional ambient anomalies are 10–500× below sensor noise/drift and nocturnal boundary-layer clutter). Keep this node strictly for **STEM education, indoor/urban dome literacy, or local fenceline plume screening**—and for **publishable ecosystem $\text{CO}_2$/$\text{CH}_4$ carbon-flux science (100× higher SNR)**, build our recommended **[GAIA Open Flux Chamber v1](../gaia-flux-chamber-v1/)** instead!
> 2. **Not a Life-Safety Device:** This is an open environmental monitoring prototype. It is **NOT** a certified indoor air-quality, carbon-dioxide, carbon-monoxide, or explosive-methane safety alarm. Never rely on it for life safety or flammable-gas leak protection.
> 3. **Pre-Bench Specification Badge:** Hardware accuracy envelopes in v1.0 are **Pre-Bench Specifications (Pending Physical Bench & Outdoor Co-Location Validation)** until initial physical prototype bench and outdoor co-location logs are published openly alongside this design.

---

## 5-Step Zero-Friction Setup Flow

1. **Snap Together (~3 min, Zero Soldering for Tier 1):**
   Daisy-chain 4 plug-and-play STEMMA QT / Qwiic boards in exact thermal/power order:
   `ESP32-S3 Controller` → `(50 mm)` → `SCD41 CO₂` → `(50 mm)` → `BMP581/390 Pressure` → `(100 mm thermal break)` → `SHT45 PTFE T/RH`.
   *(Pin 1 Black = GND, Pin 2 Red = 3.3V, Pin 3 Blue = SDA, Pin 4 Yellow = SCL — polarized JST-SH connectors cannot be plugged in backwards.)*
2. **1-Click Verified Browser Flash (~2 min, Zero IDE Install):**
   Plug USB-C into desktop Chrome or Edge, open [`web-flasher/index.html`](web-flasher/index.html), select your board, verify the green **`✓ SHA-256 Verified in Browser`** badge, and click **`Flash GAIA Node`**.
3. **Zero-RF USB Provisioning (or Physical-Button WPA2 SoftAP):**
   Configure 2.4 GHz Wi-Fi, **latitude-normalized privacy grid** (default `0.02°` ≈ 2.2 km + one-time persisted TRNG jitter, elevation omitted), and your free [`openSenseMap.org`](https://opensensemap.org/) Box ID (`grouptag: ["gaia-ghg-v1"]`, `useAuth: true`) directly over USB Web Serial—or hold the physical **BOOT** button for 5 seconds to open a per-device TRNG-passcode WPA2-PSK setup portal (`GAIA-Node-XXXX`, auto-terminates after 10 minutes).
4. **Verify Live Sensors & Status LED:**
   Confirm `SCD41 ✓`, `SHT45 ✓`, `BMP ✓` on the serial console and check the colorblind-safe status LED cadence (table below).
5. **Mount Outdoors in the Stevenson Radiation Shield:**
   Print [`enclosure/stevenson_shield.scad`](enclosure/stevenson_shield.scad) in bright-white ASA/PETG (or build the \$5 white PVC-saucer alternative in [`DESIGN_AND_BOM.md`](DESIGN_AND_BOM.md)), mount `1.5–2.0 m` above ground in unobstructed shade with a `≥5 cm` downward USB-C drip loop, run 72 hours for NOAA MBL afternoon anchoring, and confirm live public-domain (`PDDL-1.0`) telemetry.

---

## Accessible Status LED & Cadence Legend

Every state pairs a distinct NeoPixel color with a distinct blink cadence (so single-color LED boards like XIAO S3/C3 and colorblind builders read every state unambiguously; dimmed to 15% outdoors):

| Node State | NeoPixel Color | Mono-LED Blink Cadence | Meaning / Action |
| :--- | :--- | :--- | :--- |
| **Boot / Self-Test** | White → Green | Solid 2 s → 3 quick blinks | Power-on, Sensirion CRC-8 & authentic variant check passed |
| **Setup Mode** | Blue | Smooth slow breathe (1 Hz) | USB Serial or button-triggered `GAIA-Node-XXXX` setup active (auto-off in 10 min) |
| **Warm-Up (<15 min)** | Amber | 1 short blink every 5 s | Stabilizing $\text{CO}_2$ optical cavity (`QA_WARMUP_ACTIVE`) |
| **Online & Syncing** | Emerald Green | 1 gentle heartbeat every 10 s | Healthy, dry-air $x_{\text{CO}_2}$ syncing over strict TLS 1.3 |
| **Offline Buffering** | Violet / Cyan | 2 short blinks every 10 s | Wi-Fi offline; safely storing to 72-hour LittleFS ring buffer |
| **Fault / Quarantine** | Red | 3 short blinks every 5 s | Missing/counterfeit sensor, indoor-gate block, or TLS/auth error — check USB Serial logs |

---

## Verifiable Open-Source Binaries ("Zero Blind Trust")

Every hosted prebuilt `.bin` binary follows a **zero-trust reproducible build chain** so anyone can independently prove the binary contains **100% public open-source code and nothing else**:

1. **Built in Public (SLSA Level 3 / Sigstore Rekor):** Release `.bin` files are compiled exclusively by GitHub Actions ([`.github/workflows/firmware-release.yml`](../../.github/workflows/firmware-release.yml)) inside a digest-pinned hermetic container ([`firmware/Dockerfile.repro`](firmware/Dockerfile.repro)), passing a **double-build bit-for-bit equality gate** before emitting `SHA256SUMS.txt` and cryptographic `actions/attest-build-provenance` attestations.
2. **Client-Side Browser Verification:** [`web-flasher/index.html`](web-flasher/index.html) computes `crypto.subtle.digest('SHA-256', bin)` in your browser on every binary before enabling Web Serial flashing—aborting immediately on any mismatch.
3. **Verify It Yourself Locally:** Run [`firmware/verify_binary.sh`](firmware/verify_binary.sh) (`--rebuild`) to check GitHub SLSA provenance AND rebuild from public source inside Docker to verify bit-for-bit SHA-256 identity.
4. **Zero Silent Remote OTA / Zero C2 Surface:** Remote OTA (`esp_https_ota`, `HTTPUpdate`, `ArduinoOTA`) is **physically compiled out** (`#define GAIA_ENABLE_REMOTE_OTA 0`) and excluded from the partition table. Devices perform strictly one-way outbound HTTPS `POST` telemetry with zero open inbound ports after setup—eliminating fleet takeover risk even under total server compromise.

---

## Directory Structure

```text
hardware/gaia-node-v1/
├── README.md                            # Quick-start overview & security summary
├── DESIGN_AND_BOM.md                    # Tier-1 & Tier-2 BOM, wiring, calibration, physics
├── OPEN_NETWORK_AND_COST_ANALYSIS.md    # openSenseMap vs Sensor.Community vs AirGradient vs GCP cost model
├── enclosure/
│   └── stevenson_shield.scad            # Parametric 125 mm 8-plate 3D-printable Stevenson shield
├── web-flasher/
│   └── index.html                       # Self-contained Web Serial flasher + SubtleCrypto SHA-256 gate + USB Provisioner
└── firmware/
    ├── platformio.ini                   # Pinned pioarduino ESP-IDF 5.x (TLS 1.3), 0 third-party lib_deps, 5 board envs
    ├── partitions_4mb_factory_lfs.csv   # Immutable 2 MB factory slot + 1.98 MB LittleFS (zero remote OTA slot)
    ├── Dockerfile.repro                 # Deterministic hermetic build container
    ├── verify_binary.sh                 # SLSA attestation + SHA-256 + local reproducible rebuild verifier
    ├── scripts/                         # Deterministic compiler flags & esptool merge_bin scripts
    ├── include/gaia/                    # Pure C++17 headers (physics, CRC-8, QA/QC, privacy grid, ring buffer, payload)
    ├── src/                             # ESP32-S3/C3 HAL, drivers, NVS/LittleFS storage, TLS 1.3 sync, USB/SoftAP setup
    └── test/native/test_gaia_node.cpp   # Native g++ -std=c++17 -Wall -Wextra -Werror unit test suite
```

---

## Formal Mathematical Verification (`Lean 4 + Mathlib`)

All analytical equations in [`DESIGN_AND_BOM.md`](DESIGN_AND_BOM.md) and [`OPEN_NETWORK_AND_COST_ANALYSIS.md`](OPEN_NETWORK_AND_COST_ANALYSIS.md)—including dry-air $x_{\text{CO}_2}$ conversion, WMO CIMO-8 Magnus–Tetens vapor pressure & dew-point inversion/subsumption, I²C pull-up sink-current bounds, TGS2611 ratiometric 2:1 overvoltage safety & maximum power transfer, latitude-normalized privacy-grid bounds, and closed-form GCP scaling cost inequalities—are formally machine-checked in [`formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean`](../../formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean) with **zero `sorry`s and zero non-standard axioms**.

*Epistemic Scope:* Lean 4 certifies exact real-valued mathematical identities and bounds; it does **not** certify IEEE-754 floating-point runtime equivalence on ESP32 silicon, empirical sensor drift/aging, cross-sensitivities, or future cloud list-price revisions.

---

## Licensing (SPDX-Clean Split)

- **Firmware, Unit Tests, Flasher & Build Scripts (`firmware/`, `web-flasher/`):** [`MIT`](../../LICENSE)
- **Hardware Design, Schematics, Enclosure CAD & BOM (`enclosure/`, `DESIGN_AND_BOM.md`):** **`CERN-OHL-P-2.0` OR `MIT`**
- **Documentation & Cost Analysis (`README.md`, `OPEN_NETWORK_AND_COST_ANALYSIS.md`):** **`CC-BY-4.0`**
- **Public Telemetry Submitted to `openSenseMap.org`:** **`PDDL-1.0`** *(Open Data Commons Public Domain Dedication and License)*

*Made and maintained with Antigravity. Views expressed in this open-source project represent the views of Irvin Owens Jr. and in no way represent the views of his employer.*
