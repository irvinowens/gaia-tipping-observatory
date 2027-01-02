# GAIA Open Flux Chamber v1 (Rev 2 Alpha — Automated Bastviken Soil & Floating Wetland $\text{CO}_2$ / $\text{CH}_4$ Chamber)

**An open-source, ~\$336–\$351 CO₂ core (~\$385–\$400 CO₂+CH₄, verified Jan 2027 single-unit street price pre-tax/shipping, including dual-rail Pololu power, 2nd IP65 electronics pod, cables & conformal coat — see [`DESIGN_AND_BOM.md`](DESIGN_AND_BOM.md) for Build #1 pack-size & S&H notes) automated closed accumulation flux chamber designed as a low-cost, high-spatial-replication complement to \$15,000–\$30,000 commercial laser analyzers—built for soil carbon scientists, wetland/permafrost field teams, regenerative agriculture researchers, and citizen ecologists.**

> **Quick Links:** [**Illustrated Step-by-Step Assembly Manual (IKEA · LEGO · Heathkit Style, All 3 Variants)**](ASSEMBLY_MANUAL.md) · [**Verified BOM, Pinout & Solar Kits**](DESIGN_AND_BOM.md) · [**Parametric CAD (`flux_chamber_lid.scad`)**](enclosure/flux_chamber_lid.scad)

> [!CAUTION]
> **MANDATORY ALPHA PRE-BENCH & LIFE-SAFETY NOTICE**
> 1. **Alpha Pre-Bench Specification:** All mechanical tolerances, flux Minimum Detectable Flux (MDF) envelopes, and TGS2611 humidity-compensation limits in v1.0 are **Alpha Pre-Bench Specifications (Pending Physical Bench & Field Co-Location Validation)** until empirical bench and field test logs are published alongside this repository.
> 2. **Not a Life-Safety Device:** This is an outdoor ecological flux research instrument—**NOT** a certified indoor air-safety, $\text{CO}_2$, $\text{CO}$, or explosive-methane alarm. Never rely on it for life safety.
> 3. **Pinch Hazard:** The `DS3218MG` 20.5 kg·cm lid actuator closes automatically on schedule; keep fingers clear of the lid rim and hinge during power-on and test cycles.

---

## Why a Closed Flux Chamber Succeeds Where Backyard Open-Air Boxes Fail

| Challenge | Open-Air Backyard Box (`gaia-node-v1`) | **GAIA Open Flux Chamber v1 (Bastviken Method)** |
| :--- | :--- | :--- |
| **Signal Magnitude** | `+0.5–3 ppm` regional $\text{CO}_2$ (buried 10–50× below sensor noise) | **`+50 to +2,000 ppm` $\text{CO}_2$** & **`+5 to +5,000 ppm` $\text{CH}_4$** inside sealed `4.8–5.5 L` headspace (**100× higher SNR**); optional `TGS2611-E00` $\text{CH}_4$ floor is **~15–30+ $\mathrm{mg\,C\,m^{-2}\,d^{-1}}$** (`|ΔCH₄| ≥ 3 ppm`, suitable for wetland, peatland, compost, and ebullition hotspots — **not** weak diffusive fluxes or upland soil $\text{CH}_4$ uptake of `-1 to +2 mg C m⁻² d⁻¹`) |
| **Static Zero Drift (`±40 ppm`)** | Fatal — ruins absolute concentration | **Cancels identically** in the OLS slope $\hat{\beta}_1(y + \Delta c_0) = \hat{\beta}_1(y)$ (machine-checked in Lean 4!) |
| **Measured Quantity** | Diluted ambient concentration (confounded by wind & PBL height) | **Surface carbon flux under an opaque dome** (mainly respiration; not full net ecosystem exchange; $\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$ and $\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$) |
| **Ecosystem Impact** | Educational / local plume awareness only | Directly fills spatial replication gaps in **COSORE** (global soil-respiration chambers) and **BAWLD-CH4** (wetland/aquatic chambers), complementing eddy-covariance flux-tower networks such as **FLUXNET-CH4** |

---

## How Ground Chambers Complement Satellites (and What They Don't Measure)

**What this chamber measures:**
- **CO₂ (core, `SCD-41`):** *dark* surface–atmosphere CO₂ flux under a ~0.02–0.04 m² dome (depending on collar). Because the Rev 2 dome is opaque and reflective, plants inside cannot photosynthesize, so readings measure soil/ecosystem respiration (R_s / R_eco: soil, root, sediment, and enclosed-plant respiration) and, over water, CO₂ outgassing from supersaturated water, not daytime net ecosystem exchange (NEE). Net uptake can still appear over CO₂-undersaturated water or alkaline soils, and negative CO₂ fluxes are kept signed rather than clipped.
- **CH₄ (optional, `TGS2611-E00`):** strong wetland, marsh, and compost emission hotspots only (pre-bench floor ~15–30+ mg C m⁻² d⁻¹). It cannot resolve the methane *uptake* of ordinary upland soils. This is a sensor-sensitivity limit: upland uptake of roughly −1 to −2 mg C m⁻² d⁻¹ is far below the TGS2611 floor; the firmware's ebullition partitioning also floors the robust diffusive slope at zero, so negative CH₄ values should be treated as noise, not uptake.
- **N₂O (nitrous oxide): not measured.** We are not aware of any low-cost sensor adequate for soil N₂O fluxes, which typically need laser spectrometers or gas chromatography. The design does not include or claim an N₂O channel.

| | Satellites (top-down) | GAIA flux chamber (bottom-up) |
|---|---|---|
| **What is sensed** | Column-averaged dry-air mole fraction (XCO₂, XCH₄), e.g., OCO-2/3 (XCO₂), Sentinel-5P TROPOMI (XCH₄), GOSAT-2 (both), plus targeted sub-km CH₄ imagers (EMIT, Carbon Mapper / Tanager-1) | Rate of change of dry-air mole fraction inside a closed, pressure-vented dome, giving local surface flux directly |
| **Footprint** | ~25–60 m pixels for point-source imagers (e.g., GHGSat, Carbon Mapper / Tanager-1, EMIT) up to ~1.3–10.5 km for OCO-2/3, TROPOMI, GOSAT; regional to global coverage | ~0.02–0.04 m² (depending on collar), a single spot |
| **How flux is obtained** | Inferred via atmospheric transport inversion (or plume mass-balance) models using wind fields and flux priors | Measured directly from `dC_dry/dt` (with WPL dry-air correction) |
| **Timing** | Daytime, clear-sky overpasses only: near-daily swath for TROPOMI; 3–16+ day repeat or irregular targeting for GOSAT, OCO-2, OCO-3 (ISS, ≤ ±52°), and plume imagers | Every ~30 min by design, day and night and under cloud (parked in storms/freezing; pre-bench) |
| **Blind spots** | Diffuse or small sources below detection limits, persistent cloud/aerosols, nighttime & polar winter, sub-pixel patchiness | Cannot scale up alone; site-selection bias; low-cost sensor limits; chamber artefacts (pressure/temperature disturbance, collar insertion) |
| **Best at** | Where, and how much, in aggregate | Why: moisture pulses (Birch effect), ebullition, salinity and temperature responses |

**Why they are complementary:** satellite inversions start from prior estimates of soil and wetland fluxes, usually produced by process models and upscaling products that are built and checked against ground observations, including chamber syntheses such as COSORE and BAWLD-CH4 (boreal–Arctic) and eddy-covariance networks such as FLUXNET-CH4. Those ground datasets are sparse in many tropical, coastal, and permafrost regions, so well-calibrated chambers could help fill gaps and explain the processes behind what satellites and towers see. **Honest limit:** a few chambers do not validate a satellite pixel; that requires many replicated sites with reference co-location (LI-COR / Picarro / GC) and published bias.

### When does the GAIA model use chamber data?

**Today: never.** `GAIA-HSMC` tipping probabilities and alerts use only authoritative primary feeds (NOAA GML, NASA GISTEMP, MERRA-2).

1. **Alpha (now):** no physical units built and no upload endpoint active. Nothing reaches any GAIA model.
2. **Flux-chamber Tier 0 (Sandbox) & Tier 1 (Community Raw-Verified):** visible to builders and, for Tier 1, as an exploratory community layer. Zero input to `GAIA-HSMC`.
3. **Flux-chamber Tier 2 (Reference-Calibrated):** eligible for submission to open, peer-reviewed syntheses (COSORE, BAWLD-CH4) and regional ecosystem-model validation. Still not a direct `GAIA-HSMC` input.
4. **Indirect route only:** if published syntheses improve the priors used by authoritative atmospheric-inversion flux products (including satellite-constrained inversions), and those products ever pass the 5-gate data review in [`backend/data/DATA_LICENSES.md`](../../backend/data/DATA_LICENSES.md), chamber science could influence the model at arm's length, through independent peer review rather than raw community uploads.
5. **Any direct use would be a separate, public decision:** it would require, at minimum, the 5-gate review in `DATA_LICENSES.md` (including a human-approved Draft PR and paper update) plus Lean 4 verification of any new equations. No such change is planned.

> Note: the open-air GAIA Node v1 uses a separate tier numbering in which "Tier 2" denotes authoritative feeds (NOAA/NASA); flux chambers never enter that tier.

See [`FLUX_PHYSICS_AND_CALIBRATION.md` §7](FLUX_PHYSICS_AND_CALIBRATION.md#7-network-data-provenance-custom-builds--3-tier-quarantine-policy) for the full tier policy.

---

## Key Scientific & Engineering Features (Rev 2 Alpha)

- **Parameterized Dual-Mode Collar (`US_8IN_SCH40`, `US_8IN_SDR35`, `EU_DN200_SN4`) & `20°` Rain-Shedding Dome:** Fits standard `≤ 240 × 240 mm` desktop 3D printers via bolt-on `M4` modular hinge/reed brackets, seals airtight to either extruded PVC or the optional zero-sawing **`soil_collar_printable` (`160 mm`) / `wetland_skirt_printable` (`180 mm`)** (100% solid ASA/UV-PETG, top-rim down, built-in `35°` bevel & internal `1 cm` ruler ticks — best printed in `EU_DN200_SN4` or `US_8IN_SDR35` for soft soil/floating wetlands; hard clay/rocky ground still uses extruded PVC) via an internal radial EPDM gasket + unobstructed 360° 316SS worm-gear hose clamp, and wraps in `3 mm` PE/EPDM foam + **HVAC UL-181A-P 3M `425` pure aluminum foil tape** (`albedo > 0.90`). Floating Wetland Mode upgrades to an **`OD 520 × ID 220 × 90 mm`** EVA collar sandwiched in rigid ASA/HDPE clamp rings (`z ≤ 0`) + `150–180 mm` skirt + `600–800 g` 316SS ballast + bolt-on `180°` Box 2 counterweight (`> 2.8×` righting stiffness!).
- **Hardware Fail-Safe Solid-State Switching & Smooth Ramp (`< 10 µA` Idle):** `DS3218MG` IP66 metal-gear servo aligned coaxial along the `-Y` keyed `6 × 75 mm` 316SS hinge shaft via a separate coupler-bay `oldham_crank_disk()`, gated upstream of `Pololu #4092` (`50 V` 6 V buck) by a 3.3 V-native **`Pololu #2809` SV (`4.5–40 V`)** wired via `CTRL + 100 kΩ` pull-down to Star GND (true hardware fail-safe OFF on reset/brownout/sleep, zero relay contact welding), with `2.5 s` smooth stepped ramping, `1.5 s` boot recovery hold, hard `4.0 s` stall cutoff, and outboard `4 × 2 mm` N35 magnetic reed verification (`≥ 1.5–2.0 mm` open check).
- **Zero Silicone Contamination & Hollow EPDM D-Bulb Seal:** Uses a **6–8 mm hollow tubular EPDM D-bulb** (`1.4–2.7 N` @ 30% compression `< 5.4 N` lid weight + optional calibrated `≤ 2.0 N` magnetic rim catch yielding `≤ 1.21 N·m < 2.01 N·m` servo stall; manual `180°` draw-latch is strictly for storm-park/transport!) + silicone-free epoxy + 2-piece support-free external `60 mm` dual-disk Xu et al. (2006) anti-Venturi baffle (`4 mm ID × 150 mm` PTFE tube + `400–600 µm` perimeter mesh) + **`MG Chemicals 419D`** silicone-free acrylic conformal coating on Box 2 PCBs.
- **Full-`5 V` Quiet Fan & Acoustic Self-Test:** Uses `Sunon MF30070V3-1000U-A99` (`0.32 W`, `15.5 dBA`; alt `Noctua NF-A4x10 5V`) at full `5.0 V` via `DFR0457` (zero series-resistor cold-start stall risk!) PLUS an automated **Fan-ON vs. Fan-OFF acoustic noise self-test** (`FANTEST`, logging `std_off` vs `std_on`) with a fixed `4.0 s`-mix **Quiet-Interleave Single-Shot fallback**.
- **Publication-Grade Flux Physics & QA/QC:** Per-sample dry-air $x_{\text{CO}_2}(t)$ WPL conversion, 90 s SCD41 diffusive deadband, centered OLS + closed-form **Hutchinson–Mosier (HMR)** non-linear initial slope, **local-lag robust median + step-jump ebullition mass partitioning** ($F_{\text{total}} = F_{\text{diff}} + F_{\text{ebull}}$), Parkin et al. **`GRADE_A_NEAR_ZERO`**, BMP580 `64×` OSR (`±0.08 Pa` RMS) vent monitor, `FLUX_QA_TGS_WARMUP` 24-h heater burn-in guard, and strict Priority-1 **`REJECTED_HUMIDITY_CONFOUND`** guard on `TGS2611-E00`.
- **Minimal Through-Hole Soldering + 2-Box Weatherproof Architecture:** All 4–5 I²C sensors remain plug-and-play **STEMMA QT** (zero SMD soldering); Core CO₂ requires only ~15–43 large through-hole pins on Pololu regulators/Feather headers, housed cleanly inside **Box 2 (chamber-side IP65 dry electronics pod)** fed over 2-wire `16 AWG` `12 V` from **Box 1 (shore battery/solar IP65 box)**, paired with an offline browser flasher, SHA-256 verifier, and CSV viewer ([`web/index.html`](web/index.html)).
- **100% Offline Field Ready + Level-0 Raw Archival & 3-Tier Quarantine:** Logs complete 5-second **Level-0 raw measurands** + **COSORE / BAWLD-CH4** summary CSV with provenance columns (`fw_channel`, `fw_git_sha`, `fw_dirty`, `fw_app_sha256`) to `3.3 V` passive MicroSD (`PID 4682`, Feather native SPI `SCK=36/MO=35/MI=37/CS=10`) + LittleFS stamped by `DS3231` ±2 ppm TCXO RTC (`0x68`, with `OSF` oscillator-stop guard), with strict ISRG Root X1/X2 TLS 1.3 sync and zero silent remote OTA. Tinkerer builds stay 100% unlocked (zero DRM) under `Tier 0: SANDBOX / CUSTOM` (`COMMUNITY_CUSTOM_UNVERIFIED`) and never touch `GAIA-HSMC` global tipping alerts (see [`FLUX_PHYSICS_AND_CALIBRATION.md` §7](FLUX_PHYSICS_AND_CALIBRATION.md#7-network-data-provenance-custom-builds--3-tier-quarantine-policy)).
- **Zero-Pairing Walk-By BLE 5.0 Sync (`android/` & `ios/` — Pending Physical Testing):** Broadcasts the 80-byte latest closure summary + provenance + IEEE CRC-32 inside a single 115-byte BLE 5.0 Extended Advertising PDU on a 4.0 s cycle (`0.0178 Wh/d` RF TX; Lean 4 `F7.3–F7.4`), with BLE 4.2 fallback and strictly read-only GATT pull, paired with native Android ([`android/`](../../android/)) and iOS ([`ios/`](../../ios/)) companion apps.

---

## Formal Mathematical Verification (`Lean 4 + Mathlib`)

Every analytical physics, statistical, vent-sizing, Rev 2 solar/battery autonomy, ADC ceiling, hollow EPDM seal, breakaway torque, floating-collar stiffness, and I²C equation in [`DESIGN_AND_BOM.md`](DESIGN_AND_BOM.md) and [`FLUX_PHYSICS_AND_CALIBRATION.md`](FLUX_PHYSICS_AND_CALIBRATION.md) is machine-checked in [`formal_verification/GaiaFormal/FluxChamber_Physics.lean`](../../formal_verification/GaiaFormal/FluxChamber_Physics.lean) (**17** flux-chamber theorems; **91** total across 5 modules) with **zero `sorry`s, zero `admit`s, and zero non-standard axioms**.

*Epistemic Scope:* Lean 4 certifies exact real-valued mathematical identities and bounds (WPL cancellation, IUPAC unit multipliers, water-vapor dilution flux bias, OLS offset cancellation, Cauchy–Schwarz $R^2 \in [0, 1]$, HMR ODE/secant/3-point inversion, Hagen–Poiseuille/Fick vent bounds, TGS2611 log-derivative humidity decomposition & 2:1 ADC ceiling, $I_{\text{OL}}$ compliance, Rev 2 solar/battery autonomy, hollow EPDM bulb force, magnetic-catch breakaway torque, and floating-ring stiffness ratios). It does **not** certify IEEE-754 floating-point execution on ESP32 silicon, empirical collar lateral diffusion, real-world wind Venturi coefficients, or unit-specific MOX drift.

---

## Directory Structure

```text
hardware/gaia-flux-chamber-v1/
├── README.md                           # Overview & scientific rationale (Rev 2.1 Alpha)
├── DESIGN_AND_BOM.md                   # Rev 2.1 Alpha honest BOM, 2-box wiring, TGS2611 schematic, solar kits, proof gate
├── FLUX_PHYSICS_AND_CALIBRATION.md     # Exact Bastviken/WPL/HMR/ebullition math, QA grades, 3-tier quarantine & references
├── web/
│   └── index.html                      # Zero-CDN offline SHA-256 verifier, 1-click Web Serial setup & MicroSD CSV viewer
├── enclosure/
│   └── flux_chamber_lid.scad           # Modular ≤240mm CAD: Sch40/SDR35/DN200, keyed Oldham disk, 20° roof, 2-pc Xu baffle, OD520 float & optional printable collars
└── firmware/
    ├── platformio.ini                  # Pinned pioarduino ESP-IDF 5.3 (default: adafruit_feather_esp32s3; DevKitC-1 & QT Py supported)
    ├── partitions_4mb_factory_lfs.csv  # Immutable 2 MB factory slot + 1.98 MB LittleFS
    ├── Dockerfile.repro                # Digest-pinned deterministic build container
    ├── include/gaia_flux/              # Pure C++17 headers (flux_physics, flux_regression, chamber_fsm, cosore_csv)
    ├── src/                            # ESP32-S3 HAL (Pololu #2809 CTRL + 100k PD, 80 MHz + light sleep, smooth ramp) & controller
    └── test/native/test_flux_chamber.cpp  # Comprehensive ASan+UBSan native C++17 unit test suite
```

## Licensing (SPDX-Clean Split)
- **Firmware & Tests (`firmware/`):** [`MIT`](../../LICENSE)
- **Hardware Design, Schematics, CAD & BOM (`enclosure/`, `DESIGN_AND_BOM.md`):** **`CERN-OHL-P-2.0` OR `MIT`**
- **Documentation & Physics Spec (`README.md`, `FLUX_PHYSICS_AND_CALIBRATION.md`):** **`CC-BY-4.0`**
- **Optional Open Telemetry (`openSenseMap.org` / COSORE exports):** **`PDDL-1.0`** / **`CC0-1.0`**

*Made and maintained with Antigravity. Views expressed in this open-source project represent the views of Irvin Owens Jr. and in no way represent the views of his employer.*
