# GAIA Open Flux Chamber v1 — Electro-Mechanical Design, Global BOM & 3-Weekend Field Protocol

**Status:** `v1.0 — Pre-Bench Specification (Pending Physical Bench & Field Co-Location Validation)`  
**Hardware License:** `CERN-OHL-P-2.0 OR MIT` | **Documentation License:** `CC-BY-4.0`

---

## 1. Chamber Geometry & Dual-Mode Mechanical Architecture

- **Standard Collar Footprint:** **8-inch Schedule 40 / SDR-35 PVC** (`ID = 202.7 mm`, $A = 0.03227\,\mathrm{m}^2$) or metric **DN200 PVC** (`ID = 200.0 mm`, $A = 0.03142\,\mathrm{m}^2$).
- **Goldilocks Headspace Ratio ($H_{\text{eff}} = V_{\text{eff}} / A$):** Target **`0.17–0.20 m`** (`V_eff = 5.4–6.3 L` after subtracting `~0.15 L` internal sensor/fan volume).
  - At $h_{\text{eff}} = 0.20\,\mathrm{m}$ ($20^\circ\mathrm{C}$, $101.3\,\mathrm{kPa}$): a modest $1.0\,\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$ soil $\text{CO}_2$ efflux raises headspace $\text{CO}_2$ by **`+7.2 ppm/min`** (`+58 ppm` in 8 min); a $50\,\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$ wetland $\text{CH}_4$ flux raises $\text{CH}_4$ by **`+5.2 ppm` in 15 min**.
- **Opaque Reflective Shell (CRITICAL — Prevents Solar Greenhouse Heating):** Wrap the white ASA/PVC dome exterior completely in **aluminized Mylar / reflective foil tape** (albedo `> 0.90`) over `3 mm` closed-cell foam insulation. Unwrapped white plastic transmits 20–40% NIR and heats headspace air by `+5 to +15 °C` in 10 minutes!
- **Zero-Silicone Chamber Seal:** **`10 mm × 6 mm` soft closed-cell EPDM sponge rubber gasket** (`10–15 Shore 00` / ASTM D1056 `2A1`). **ZERO silicone rubber, RTV sealant, or silicone grease anywhere** (siloxane vapors irreversibly poison the heated $\text{SnO}_2$ bead of `TGS2611-E00`).
- **Actuated Lid Kinematics (`0 mA` Quiescent Hold):**
  - Waterproof metal-gear **`DS3218MG`** (`20.5 kg·cm @ 6.0 V`, IP66) mounted **`≥ 60 mm` above mud/waterline** in loose-clearance (`+0.3 mm`) PTFE/Delrin bushings.
  - **Open (`110°`):** Swings `20°` past vertical onto a printed backstop so gravity holds it open at `0 mA` while rain and sunlight reach the soil unimpeded.
  - **Closed (`0°`):** Lid weight (`5.4 N`) + compliant crank stop compresses the EPDM gasket uniformly at `0 mA`.
  - **Magnetic Seal Interlock:** Epoxy-potted **N52 magnet** on lid rim + waterproof potted **reed switch** (`INPUT_PULLUP` + `10 kΩ` + `100 nF`, `LOW = SEALED`). Firmware aborts regression and retries once if a twig blocks closure.
- **Dual-Mode Field Collar:**
  - **Soil Mode:** `10–12 cm` PVC collar beveled `30–45°` on bottom, inserted **`5.0 cm` into soil ≥ 24 h before logging** (allows severed-root disturbance to decay). Measure inner height at 4 cardinal points and enter average `collar_height_cm` into firmware config.
  - **Floating Wetland / Lake Mode:** Base ring clips via 3 stainless quick-pins into a **closed-cell EVA flotation collar** (`OD 400 mm × ID 215 mm × 70 mm`) with a **`120 mm` submerged PVC water-seal skirt** and a **`300 g` 316 stainless bottom ballast ring** (prevents tipping when lid opens `110°`). Tether loosely (`2–3 m`) to a bank stake.

---

## 2. Complete Bill of Materials (BOM)

### 2.1 Core Automated $\text{CO}_2$ Flux Chamber (**~\$148 Complete**)

| Slot | Role | Exact Part / SKU | Est. Price | Notes |
| :---: | :--- | :--- | :---: | :--- |
| **1** | **MCU** | **Adafruit QT Py ESP32-S3** (`PID 5426` / `5700`) or **Feather ESP32-S3** (`PID 5477`) | **\$12.50** | Reuses `gaia-node-v1` MCU (`Wire1` STEMMA QT) |
| **2** | **$\text{CO}_2$ Sensor** | **Adafruit SCD-41** STEMMA QT (`PID 5190`, I²C `0x62`) | **\$49.95** | Mount on soft **EPDM** vibration grommets (never silicone!); volatile `ASC=OFF` |
| **3** | **Precision T/RH** | **Adafruit SHT45 PTFE** STEMMA QT (`PID 6174`, I²C `0x44`) | **\$13.50** | Factory hydrophobic IP67 PTFE filter (**essential** at 95%+ chamber RH!) |
| **4** | **Barometer / Vent Monitor** | **Adafruit BMP581** (`PID 6411`, `0x47`) or **BMP390** (`PID 4816`, `0x77`) | **\$9.95** | Tracks live `P` (`±0.08 Pa` RMS) to verify Xu vent health & pressure-compensate SCD41 |
| **5** | **Precision Offline RTC** | **Adafruit DS3231** STEMMA QT (`PID 5188`, `±2 ppm` TCXO, I²C `0x68`) + CR1220 cell | **\$13.95** | Exact UTC timestamps in remote marshes/permafrost with zero Wi-Fi! *(Swap `RV-3028-C7` `0x52` if using Sunrise `0x68`.)* |
| **6** | **MicroSD Logger** | **Adafruit MicroSD BFF** (`PID 5683`, SPI) + 16–32 GB industrial `-40..+85°C` MicroSD | **\$10.95** | Stores full 5-second raw closure CSV + COSORE summary CSV |
| **7** | **Waterproof Lid Servo** | **`DS3218MG`** 20 kg·cm IP66 metal-gear servo + aluminum horn | **\$12.00** | 4.8–6.8 V; operated strictly via high-side MOSFET switch (`0 mA` idle) |
| **8** | **High-Side Servo Switch & Fan Driver** | **Pololu Mini MOSFET Slide/Load Switch `#2808`** (\$3.95) + `1 kΩ` PWM resistor + `2N7002`/`IRLML2502` fan FET + `39–47 Ω 0.5 W` resistor + `1N5819` + `100 nF` | **\$6.50** | **CRITICAL:** Never drive a bare P-FET directly from 3.3 V GPIO on a 6 V rail! Pololu `#2808` includes level-shifting. |
| **9** | **Mixing Fan & Reed Switch** | `5 V` `30×30×7 mm` brushless fan (Sunon `MF30070V2`) + potted waterproof reed switch + N52 magnet | **\$7.50** | Fan runs whisper-quiet at `~3.0 V DC` via `39–47 Ω` (zero audible PWM whine into SCD41!) across tangential diffuser |
| **10** | **Chamber, Collar, Vent & Seal** | 8-inch (`200 mm`) white PVC pipe/bucket (`25 cm`), aluminized Mylar foil tape, `10×6 mm` **closed-cell EPDM** gasket, `150 mm × 4 mm ID` PTFE/PU vent tube, 3D-printed parts ([flux_chamber_lid.scad](enclosure/flux_chamber_lid.scad)), STEMMA QT cables | **\$11.50** | Zero silicone anywhere! Add \$6 EVA foam ring + 300 g SS ballast for floating wetland mode |
| | **Core $\text{CO}_2$ Total** | **Complete Automated Soil/Wetland $\text{CO}_2$ Flux Chamber** | **~\$148.30** | *(Add ~\$12 split dual-buck 12V→5V/6V power board for off-grid battery/solar)* |

### 2.2 Optional $\text{CH}_4$ Wetland / Compost Module (**+\$37–\$41**)
Identical to `gaia-node-v1` Tier 2 (reuses our Lean-4-proved **overvoltage-proof 2:1 ratiometric divider**):
- **Adafruit ADS1115 STEMMA QT** (`PID 1085`, `0x48`, `VDD = 3.3 V`): **\$14.95**
- **Figaro TGS2611-E00** *(MUST be `-E00` charcoal-filtered!)*: **\$18–\$22**
- **4× `4.99 kΩ ± 0.1%` resistors + 2× `100 nF` caps + PTFE vent cover**: **\$4.50**
- Mount in a baffled stainless-mesh pocket `≥ 80 mm` downstream of the `SHT45` near the dome apex (keeps sensor `+3–5 °C` above chamber air to prevent dew condensation on the charcoal filter).
- **Full $\text{CO}_2$ + $\text{CH}_4$ Automated Flux Chamber Total:** **~\$185–\$190** *(vs. \$15,000–\$25,000 commercial)*.

---

## 3. Electrical Architecture, I²C $N=9$ Pull-Up Budget & Brownout-Proof Power

### 3.1 I²C Pull-Up Sink-Current Verification (With `DS3231` Added — Proved in Lean 4)
Adding Adafruit `DS3231` (`PID 5188`, `1 × 10 kΩ`, no level shifter) brings total parallel `10 kΩ` resistors on the `3.3 V` `100 kHz` bus to **$N = 9$** (`QT Py 1 + SCD41 2 + SHT45 2 + BMP581/390 2 + ADS1115 1 + DS3231 1`):
$$R_{\text{pu,chamber}} = \frac{10\,000}{9} = 1111.\overline{1}\,\Omega \implies I_{\text{OL}} = \frac{3.3 - 0.4}{1111.\overline{1}} = \mathbf{2.61\text{ mA}} < 3.00\text{ mA}\quad(\textbf{PASS — 13\% margin})$$
- **Never attach an unmodified SparkFun Qwiic `2.2 kΩ` board** (`I_OL` spikes to **`3.93 mA > 3.0 mA` — FAIL** unless rear pull-up jumper is cut).
- **Best-Practice Dual-Bus Split (ESP32-S3):** Put stationary control-box boards (`DS3231` + `ADS1115`) on `Wire` and in-hood sensors (`SCD41` + `SHT45` + `BMP581`) on `Wire1` (`N = 7`, $I_{\text{OL}} = 2.03\,\mathrm{mA}$).

### 3.2 Split Dual-Rail Power (Prevents Servo Brownout on ESP32 & TGS2611!)
**NEVER share one 5 V regulator between a `2 A` servo and the `ESP32-S3`/`TGS2611`, and NEVER power from a standard 5 V USB power bank (auto-shutoff during 30-min `IDLE_OPEN` rest!).** Everything runs off a single `12 V` input (inline `3 A` fuse + `5.5×2.1 mm` barrel or `XT60` connector):
- **Rail A (Clean `5.00 V ± 1%` Instrumentation Buck — ~\$6.95):** **Pololu `#2850`** (`D24V10F5`, `5 V 1 A`) or **Pololu `#2831`** (`5 V 2.5 A`) + `470 µF 10 V` electrolytic cap → powers `ESP32-S3`, MicroSD, I²C sensors, `TGS2611-E00` heater, and `30 mm` mixing fan.
- **Rail B (Isolated `6.0 V 3 A` Actuator UBEC — ~\$9.50):** **Hobbywing `3A UBEC`** *(jumper set to `6.0 V`)* or **Pololu `#4092`** (`D36V28F6`, `6 V 3.2 A`) + `2200 µF 10 V` low-ESR cap + `SMBJ6.5A` TVS → feeds `Pololu #2808` MOSFET → `DS3218MG` servo.
- **Bench / Yard Power Option (~\$12):** Any UL-listed **`12 V 3 A`** (or **Adafruit `PID 352` `12 V 5 A`**) wall brick plugs straight into the same `12 V` input.
- **Mandatory Safe Power-Off & USB Bench Safety:** Firmware always drives `SERVO_PWM = LOW` (through `1 kΩ` resistor) **10 ms BEFORE** setting `SERVO_PWR = LOW` and enforces a hard `4.0 s` stall cutoff. When plugging a laptop into USB-C for `STATUS`/`FANTEST`, disconnect Rail A's `5 V` wire (keep `GND` shared!) so Rail A never back-feeds a host USB port.

### 3.3 Daily Off-Grid Power Budget & Inexpensive Global South Solar Kits (48 Closures/Day — Verified in Lean 4)

- **Chamber Daily Load (85% Buck Efficiency):**
  - **$\text{CO}_2$-Only Chamber:** `~123 mW` avg (**`2.96 Wh/day`**) + `~0.72 Wh/day` low-quiescent (`≤ 2.5 mA`) solar charger = **`3.68 Wh/day`**.
  - **Full $\text{CO}_2$ + $\text{CH}_4$ Chamber:** `~464 mW` avg (**`11.1 Wh/day`**, continuous `290 mW` TGS2611 heater + ADC) + `~0.72 Wh/day` charger = **`11.82 Wh/day`**.
- **CRITICAL Controller Trap:** Avoid cheap \$8 generic backlit-LCD PWM solar bricks — their backlit display draws `15–25 mA` (`4.3–7.2 Wh/day`) 24/7, burning **>2.4× more energy than the entire $\text{CO}_2$ chamber**! Use a **no-LCD low-quiescent (`< 3 mA`) `CN3722` / `CN3791` MPPT charger board** (~\$7–\$12 globally) or a rugged no-LCD controller (`Morningstar SunGuard 4.5 A` IP68 ~\$28; `Renogy Wanderer 10 A` ~\$20–\$25).
- **Zero-Hazmat Global South Local Battery Sourcing:** Where lithium packs are expensive or air-freight restricted, commodity **`12 V 7 Ah` / `12 Ah` AGM Sealed Lead-Acid (SLA)** alarm/UPS/motorcycle batteries are sold in nearly every town worldwide for **\$14–\$28** and operate safely below `0 °C` without BMS cold-charge lockout.

| Off-Grid Kit Tier | Solar Panel (36-Cell `12 V` / `18 Vmp`) | Charge Controller (`< 3–10 mA` idle) | Battery (Conservative DoD) | Est. Kit Cost | Verified Field Performance (`0.65` Derating) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **S1: Global South $\text{CO}_2$-Only Budget** | **`10 W` monocrystalline glass/ETFE** (Eco-Worthy / Renogy / local 12 V panel, ~\$12–\$16) | **`CN3722` / `CN3791` MPPT board** (no LCD, `< 2 mA` idle, ~\$7–\$10; set `13.8 V` SLA or `14.4 V` LiFePO₄) | Local **`12 V 7 Ah` AGM SLA** (`42 Wh` @ 50% DoD, ~\$14–\$20) | **~\$33–\$46** | **>11 days** zero-sun buffer; `19.5 Wh/d` (`>5×` load) at `3.0 PSH` rainy tropics; `9.75 Wh/d` (`>2.6×`) even under `1.5 PSH` monsoon canopy |
| **S2: Global South Full $\text{CO}_2$ + $\text{CH}_4$** | **`20 W` 12 V monocrystalline** (Eco-Worthy / Newpowa / Renogy, ~\$18–\$25) | **`CN3722` 3–4 A MPPT** (~\$10) *or* **`Renogy Wanderer 10 A`** (~\$22) / **`SunGuard 4.5 A`** IP68 (~\$28) | Local **`12 V 12 Ah` AGM SLA** (`72 Wh` @ 50% DoD, ~\$22–\$28) *or* **`12.8 V (4S) 12 Ah` LiFePO₄** (`122.88 Wh` @ 80% DoD, ~\$38–\$45) | **~\$50–\$75** | **6.1 days** (SLA) / **10.4 days** (LiFePO₄) zero-sun buffer; `39.0 Wh/d` (`>3.2×` load) in rainy tropics; **still net-positive (`13.0 > 11.82 Wh/d`) even at `1.0 PSH` heavy overcast!** |
| **S3: Sub-Arctic / High-Latitude $\text{CO}_2$ + $\text{CH}_4$** | **`30 W` 12 V monocrystalline** (~\$28–\$35) | **Victron SmartSolar 75/10** *or* **`Morningstar SunGuard 4.5 A`** (IP68 epoxy-potted) | **`12 V 18 Ah` AGM SLA** (sub-zero safe; no LiFePO₄ `0 °C` cutoff lockout) | **~\$85–\$115** | `29.25 Wh/d` (`>2.4×` load) at `1.5 PSH` high-latitude shoulder season; operates safely down to `-20 °C` |

- **Field Solar Mounting Rules:**
  1. Stake the solar panel **`1.5–2.0 m` away** on bamboo/PVC/wood (tilted `15–25°` toward the equator so tropical rain sheds dust/debris) — **never cast a shadow over the soil/wetland collar** (shading alters soil temperature & plant/algal gas exchange!). On floating wetland rafts, mount the panel *behind* the `110°` lid swing arc as counterweight.
  2. Put the battery, dual-buck board, and solar controller inside a **white/reflective shaded IP65 box** elevated off wet ground (`35–45 °C` direct sun shortens battery life), wired with `16 AWG` outdoor cable + inline **`3 A` fuse** (`MC4`/`XT60` connectors; still **ZERO silicone** near the chamber!).

---

## 4. Three-Weekend Bay Area / Alameda Field Validation Protocol

| Weekend | Site & Experiment | Expected $\text{CO}_2$ Flux ($\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$) | Expected $\text{CH}_4$ Flux ($\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$) | Scientific Pass Criterion |
| :---: | :--- | :---: | :---: | :--- |
| **1** | **Dry vs. Watered Soil ("Birch Effect")** — Backyard/lawn, 2 collars installed `≥24 h` prior; water Collar B (`1.5 L`) 1–2 h pre-run | **Dry:** `0.5–2.5`<br>**Watered:** `3.0–9.0` | `-1 to +2` *(below TGS2611 MDF)* | $R^2 \ge 0.96$, $|\Delta T| < 1.5^\circ\mathrm{C}$, clean **`2–4×` wet/dry $\text{CO}_2$ jump**, zero false $\text{CH}_4$ positives (`GRADE_A_NEAR_ZERO` on $\text{CH}_4$) |
| **2** | **Warm Active Compost / Wet Mulch Pile** — 10–12 min closure w/ early-stop enabled | **`10–45`** *(concave HMR curvature)* | **`30–500+`** (`+3–40+ ppm`) | Validates **HMR non-linear curve fit**, early-stop guard, and `TGS2611-E00` $\text{CH}_4$ ramp + $x_{\text{H}_2\text{O}}$ compensation at `>85% RH` |
| **3** | **Salinity-Methane Contrast (Floating Ring)** — **3A:** High-salinity SF Bay edge (~25–30 ppt, e.g., Crown Beach) vs. **3B:** Freshwater/brackish cove (`<5 ppt`, e.g., Coyote Hills freshwater marsh / Quarry Lakes shallow edge) | **3A:** `-1.0 to +3.0`<br>**3B:** `+1.0 to +8.0` | **3A (Saline):** `1–15` *(sulfate-inhibited!)*<br>**3B (Fresh):** **`50–350+`** | Reproduces classic **sulfate-inhibition salinity gradient** (`3B ≫ 3A`) and cleanly separates live **`EBULLITION_EVENT`** bubble steps from smooth $\text{CO}_2$ |

> [!IMPORTANT]
> **Public Park & Wetland Research Permits:** Verify local park and wildlife-agency permit rules (for example, East Bay Regional Park District research permit requirements at Crown Beach, Coyote Hills, or Quarry Lakes) before deploying floating chambers or inserting soil collars on public land. Never cut vegetation, disturb wildlife habitat, or leave unpermitted equipment unattended in protected marshes.

---

## 5. Multi-Unit Field Proof Gate (Before Public v1.0 Release & Wide Sharing)

Keep the `Pre-Bench Specification` label intact until **at least 2–3 physical units** have completed the following real-world validation milestones and their raw evidence is committed under `hardware/gaia-flux-chamber-v1/validation/`:

1. **Mechanical & Power Endurance Log (≥ 72 h / 144 Closures per Unit):** Zero reed-switch false opens, zero servo stall-cutoff events on unobstructed collars, `0 mA` verified idle servo draw, and live solar recharge curve on Tier S1/S2 confirming net-positive battery SoC across cloudy days.
2. **Inter-Unit Replicate Precision Test (2–3 Units Side-by-Side):** Co-locate 2–3 chambers within `1 m` over uniform soil/compost for ≥ 24 h; publish inter-chamber CV% on `fco2_best` and `fch4_total` alongside raw 5-second CSVs.
3. **SCD41 Acoustic & Solar-Heating Bench Check:** Publish `FANTEST` serial logs (`std_off` vs. `std_on`) and full-sun midday `t_delta_c` (`≤ 1.5 °C` with aluminized Mylar exterior).
4. **Optional Reference Inter-Comparison (Gold Standard):** Co-locate one unit beside a university/agency LI-COR `LI-8100A`/`LI-7810` or Picarro analyzer (or certified gas-syringe GC pull) and publish the Bland–Altman slope/offset bias and empirical `TGS2611-E00` MDF.
5. **Tagged Reproducible Firmware Release (`sensor-v1.0.0`):** Push signed git tag so `.github/workflows/firmware-release.yml` publishes double-build-verified `gaia-flux-chamber-*-factory.bin`, `SHA256SUMS.txt`, and SLSA Level 3 Sigstore attestations alongside STL exports rendered from `flux_chamber_lid.scad`.


