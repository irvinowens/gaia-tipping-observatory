# GAIA Open Flux Chamber v1 (Automated Bastviken Soil & Floating Wetland $\text{CO}_2$ / $\text{CH}_4$ Chamber)

**An open-source, ~\$150–\$190 automated closed accumulation flux chamber designed as a low-cost, high-spatial-replication complement to \$15,000–\$25,000 commercial laser analyzers—built for soil carbon scientists, wetland/permafrost field teams, regenerative agriculture researchers, and citizen ecologists.**

> [!CAUTION]
> **MANDATORY PRE-BENCH & LIFE-SAFETY NOTICE**
> 1. **Pre-Bench Specification:** All mechanical tolerances, flux Minimum Detectable Flux (MDF) envelopes, and TGS2611 humidity-compensation limits in v1.0 are **Pre-Bench Specifications (Pending Physical Bench & Field Co-Location Validation)** until empirical bench and field test logs are published alongside this repository.
> 2. **Not a Life-Safety Device:** This is an outdoor ecological flux research instrument—**NOT** a certified indoor air-safety, $\text{CO}_2$, $\text{CO}$, or explosive-methane alarm. Never rely on it for life safety.
> 3. **Pinch Hazard:** The `DS3218MG` 20 kg·cm lid actuator closes automatically on schedule; keep fingers clear of the lid rim and hinge during power-on and test cycles.

---

## Why a Closed Flux Chamber Succeeds Where Backyard Open-Air Boxes Fail

| Challenge | Open-Air Backyard Box (`gaia-node-v1`) | **GAIA Open Flux Chamber v1 (Bastviken Method)** |
| :--- | :--- | :--- |
| **Signal Magnitude** | `+0.5–3 ppm` regional $\text{CO}_2$ (buried 10–50× below sensor noise) | **`+50 to +2,000 ppm` $\text{CO}_2$** & **`+5 to +5,000 ppm` $\text{CH}_4$** inside sealed `5.4–6.3 L` headspace (**100× higher SNR**); optional `TGS2611-E00` $\text{CH}_4$ floor is **~15–30+ $\mathrm{mg\,C\,m^{-2}\,d^{-1}}$** (`|ΔCH₄| ≥ 3 ppm`, suitable for wetland, peatland, compost, and ebullition hotspots — **not** weak diffusive fluxes or upland soil $\text{CH}_4$ uptake of `-1 to +2 mg C m⁻² d⁻¹`) |
| **Static Zero Drift (`±40 ppm`)** | Fatal — ruins absolute concentration | **Cancels identically** in the OLS slope $\hat{\beta}_1(y + \Delta c_0) = \hat{\beta}_1(y)$ (machine-checked in Lean 4!) |
| **Measured Quantity** | Diluted ambient concentration (confounded by wind & PBL height) | True ecosystem **carbon flux** ($\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$ and $\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$) |
| **Ecosystem Impact** | Educational / local plume awareness only | Directly fills spatial replication gaps in **COSORE** (global soil-respiration chambers) and **BAWLD-CH4** (wetland/aquatic chambers), complementing eddy-covariance flux-tower networks such as **FLUXNET-CH4** |

---

## Key Scientific & Engineering Features

- **Dual-Mode Collar (`DN200` / 8-inch PVC) & Reflective Opaque Shell:** Clips onto a beveled 5 cm **soil collar** OR a ballasted **floating EVA-foam wetland ring** (with 120 mm submerged water-seal skirt & 300 g stainless anti-tipping ballast) for tidal marshes, lakes, and thermokarst ponds. Exterior dome is wrapped in **aluminized Mylar / reflective foil tape** (`albedo > 0.90`) over closed-cell foam to prevent solar greenhouse heating (`|ΔT| ≤ 1.5 °C`).
- **Zero-Power Hold & Mud-Immune Actuation:** `DS3218MG` waterproof metal-gear servo elevated `≥60 mm` above mudline, gated on the `12 V` input of Rail B by an **opto-isolated high-side relay** (solderless beginner build, `0.000 mA` idle) or **Pololu `#2808` high-side MOSFET switch** (expert PCB), with hard 4.0 s stall cutoff, magnetic reed/Hall lid-closed verification, and boot-time brownout lid-open recovery so plots never bake.
- **Zero Silicone Contamination:** Uses soft closed-cell **EPDM** foam gasket + epoxy-potted reed magnet + PTFE/polyurethane Xu et al. (2006) pressure-equilibration vent (`4 mm ID × 150 mm` + wind baffle) so siloxane off-gassing never poisons the `TGS2611-E00`.
- **Acoustic Fan Isolation for `SCD41`:** Ultra-quiet DC-throttled (`39–47 Ω`) or ultrasonic `25 kHz` PWM tangential mixing fan (`< 0.25 m/s`, never aimed at soil) PLUS an automated **Fan-ON vs. Fan-OFF acoustic noise self-test** with automatic **Quiet-Interleave Single-Shot fallback**.
- **Publication-Grade Flux Physics & QA/QC:** Per-sample dry-air $x_{\text{CO}_2}(t)$ WPL conversion, 90 s SCD41 diffusive deadband, centered OLS + closed-form **Hutchinson–Mosier (HMR)** non-linear initial slope, **local-lag robust median + step-jump ebullition mass partitioning** ($F_{\text{total}} = F_{\text{diff}} + F_{\text{ebull}}$), Parkin et al. **`GRADE_A_NEAR_ZERO`** (preventing upward $R^2$ budget bias), BMP581 active `±3 Pa` vent-health monitor, and strict Priority-1 **`REJECTED_HUMIDITY_CONFOUND`** guard on `TGS2611-E00`.
- **100% Solderless & Zero-CLI Ready:** Primary $\text{CO}_2$ build uses pre-soldered `ESP32-S3-DevKitC-1` + Screw-Terminal Shield, Wago `221` lever-nuts, STEMMA QT cables, and an opto-isolated high-side relay (`0.000 mA` idle), paired with an offline-first browser setup, SHA-256 verifier, 60-second self-test, and drag-and-drop MicroSD CSV flux viewer ([`web/index.html`](web/index.html)) — no soldering iron and no command line required!
- **100% Offline Field Ready + Level-0 Raw Archival & Custom-Build Sandbox:** Logs complete 5-second **Level-0 raw un-transformed measurands** (`co2_wet_ppm`, `tgs_v0_v`, `tgs_v1_v`) + **COSORE / BAWLD-CH4** summary CSV with provenance columns (`fw_channel`, `fw_git_sha`, `fw_dirty`, `fw_app_sha256`) to MicroSD + LittleFS stamped by `DS3231` ±2 ppm TCXO RTC (`0x68`), with strict ISRG Root X1/X2 TLS 1.3 sync and zero silent remote OTA. Tinkerer source builds stay 100% unlocked (zero DRM), auto-route to `gaia-flux-v1-sandbox` with `FLUX_QA_CUSTOM_FIRMWARE` (`1 << 13`) and fork-SHA privacy redaction (`fw_git_sha="custom"`), and never touch `GAIA-HSMC` global tipping alerts (see [`FLUX_PHYSICS_AND_CALIBRATION.md` §7](FLUX_PHYSICS_AND_CALIBRATION.md#7-network-data-provenance-custom-builds--3-tier-quarantine-policy)).
- **Zero-Pairing Walk-By BLE 5.0 Sync (`android/`):** Broadcasts the complete 80-byte latest closure summary + provenance + IEEE CRC-32 inside a single unchained 115-byte BLE 5.0 Extended Advertising PDU on a long 4.0 s cycle (`0.0178 Wh/day` RF TX, `< 1%` of CO₂-only budget; machine-checked in Lean 4 Theorems `F7.3–F7.4`), with a BLE 4.2 legacy fallback beacon and strictly read-only indexed GATT backlog/Level-0 pull (zero pairing, zero writes, zero GPS in broadcasts, RF-silenced during sampling & servo strokes, `SET_BLE OFF` available). Paired with the Bitgatt-inspired native Android app in [`android/`](../../android/).

---

## Formal Mathematical Verification (`Lean 4 + Mathlib`)

Every analytical physics, statistical, vent-sizing, solar/battery sizing, and electrical equation in [`DESIGN_AND_BOM.md`](DESIGN_AND_BOM.md) and [`FLUX_PHYSICS_AND_CALIBRATION.md`](FLUX_PHYSICS_AND_CALIBRATION.md) is machine-checked in [`formal_verification/GaiaFormal/FluxChamber_Physics.lean`](../../formal_verification/GaiaFormal/FluxChamber_Physics.lean) with **zero `sorry`s, zero `admit`s, and zero non-standard axioms**.

*Epistemic Scope:* Lean 4 certifies exact real-valued mathematical identities and bounds (WPL cancellation, IUPAC unit multipliers, water-vapor dilution flux bias, OLS offset cancellation, Cauchy–Schwarz $R^2 \in [0, 1]$, HMR ODE/secant/3-point inversion, Hagen–Poiseuille/Fick vent bounds, TGS2611 log-derivative humidity decomposition, $N=9$ I²C sink compliance, and solar/battery/cold-$V_{\text{oc}}$ inequalities). It does **not** certify IEEE-754 floating-point execution on ESP32 silicon, empirical collar lateral diffusion, real-world wind Venturi coefficients, or unit-specific MOX drift.

---

## Directory Structure

```text
hardware/gaia-flux-chamber-v1/
├── README.md                           # Overview & scientific rationale
├── DESIGN_AND_BOM.md                   # 100% solderless BOM, Wago 221 wiring, Global South/NA-EU solar kits, proof gate
├── FLUX_PHYSICS_AND_CALIBRATION.md     # Exact Bastviken/WPL/HMR/ebullition math, QA grades, COSORE CSV & references
├── web/
│   └── index.html                      # Zero-CDN offline SHA-256 verifier, 1-click Web Serial setup & MicroSD CSV viewer
├── enclosure/
│   └── flux_chamber_lid.scad           # Parametric 200 mm clevis-hinged lid, coaxial servo mount, Xu vent baffle & EVA clips
└── firmware/
    ├── platformio.ini                  # Pinned pioarduino ESP-IDF 5.3 (TLS 1.3), 0 third-party lib_deps, zero OTA
    ├── partitions_4mb_factory_lfs.csv  # Immutable 2 MB factory slot + 1.98 MB LittleFS
    ├── Dockerfile.repro                # Digest-pinned deterministic build container
    ├── include/gaia_flux/              # Pure C++17 headers (flux_physics, flux_regression, chamber_fsm, cosore_csv)
    ├── src/                            # ESP32-S3 HAL & production automated flux chamber controller
    └── test/native/test_flux_chamber.cpp  # Comprehensive ASan+UBSan native C++17 unit test suite
```

## Licensing (SPDX-Clean Split)
- **Firmware & Tests (`firmware/`):** [`MIT`](../../LICENSE)
- **Hardware Design, Schematics, CAD & BOM (`enclosure/`, `DESIGN_AND_BOM.md`):** **`CERN-OHL-P-2.0` OR `MIT`**
- **Documentation & Physics Spec (`README.md`, `FLUX_PHYSICS_AND_CALIBRATION.md`):** **`CC-BY-4.0`**
- **Optional Open Telemetry (`openSenseMap.org` / COSORE exports):** **`PDDL-1.0`** / **`CC0-1.0`**

*Made and maintained with Antigravity. Views expressed in this open-source project represent the views of Irvin Owens Jr. and in no way represent the views of his employer.*
