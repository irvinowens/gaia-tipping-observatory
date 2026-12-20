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
**NEVER share one 5 V regulator between a `2 A` servo and the `ESP32-S3`/`TGS2611`!**
- **Rail A (Clean `5.00 V ± 1%` Instrumentation Buck + `470 µF` cap):** Powers `ESP32-S3`, MicroSD, I²C sensors, `TGS2611-E00` heater, and `30 mm` mixing fan.
- **Rail B (Isolated `6.0 V 3 A` Actuator UBEC + `2200 µF 10 V` low-ESR cap + `SMBJ6.5A` TVS):** Feeds `Pololu #2808` MOSFET → `DS3218MG` servo.
- **Mandatory Safe Power-Off Sequence:** Always drive `SERVO_PWM = LOW` (through `1 kΩ` resistor) **10 ms BEFORE** setting `SERVO_PWR = LOW` so ESP32 GPIO never back-powers the servo MCU through ESD clamp diodes. Hard `4.0 s` maximum servo-on timeout prevents stall fire.

### 3.3 Daily Off-Grid Power Budget (48 Closures/Day, 85% Buck Efficiency — Verified in Lean 4)
- **$\text{CO}_2$-Only Chamber:** `~123 mW` avg (**`2.96 Wh/day`**) → `12.8 V (4S) 6 Ah` LiFePO₄ (`76.8 Wh`, 80% DoD = `61.44 Wh` usable) gives **`> 20 days` zero-sun autonomy** (indefinite w/ `10 W` solar).
- **Full $\text{CO}_2$ + $\text{CH}_4$ Chamber:** `~464 mW` avg (**`11.1 Wh/day`**, continuous `290 mW` TGS2611 heater + ADC) → **`12.8 V (4S) 12 Ah` LiFePO₄** (`153.6 Wh`, 80% DoD = `122.88 Wh` usable) gives **`11.0 days` zero-sun autonomy** + **`20 W` solar panel** w/ `0 °C` NTC charge cutoff *(use `12 V 18 Ah` AGM SLA for sub-zero Arctic sites)*.

---

## 4. Three-Weekend Bay Area / Alameda Field Validation Protocol

| Weekend | Site & Experiment | Expected $\text{CO}_2$ Flux ($\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$) | Expected $\text{CH}_4$ Flux ($\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$) | Scientific Pass Criterion |
| :---: | :--- | :---: | :---: | :--- |
| **1** | **Dry vs. Watered Soil ("Birch Effect")** — Backyard/lawn, 2 collars installed `≥24 h` prior; water Collar B (`1.5 L`) 1–2 h pre-run | **Dry:** `0.5–2.5`<br>**Watered:** `3.0–9.0` | `-1 to +2` *(below TGS2611 MDF)* | $R^2 \ge 0.96$, $|\Delta T| < 1.5^\circ\mathrm{C}$, clean **`2–4×` wet/dry $\text{CO}_2$ jump**, zero false $\text{CH}_4$ positives (`GRADE_A_NEAR_ZERO` on $\text{CH}_4$) |
| **2** | **Warm Active Compost / Wet Mulch Pile** — 10–12 min closure w/ early-stop enabled | **`10–45`** *(concave HMR curvature)* | **`30–500+`** (`+3–40+ ppm`) | Validates **HMR non-linear curve fit**, early-stop guard, and `TGS2611-E00` $\text{CH}_4$ ramp + $x_{\text{H}_2\text{O}}$ compensation at `>85% RH` |
| **3** | **Salinity-Methane Contrast (Floating Ring)** — **3A:** High-salinity SF Bay edge (~25–30 ppt, e.g., Crown Beach) vs. **3B:** Freshwater/brackish cove (`<5 ppt`, e.g., Coyote Hills freshwater marsh / Quarry Lakes shallow edge) | **3A:** `-1.0 to +3.0`<br>**3B:** `+1.0 to +8.0` | **3A (Saline):** `1–15` *(sulfate-inhibited!)*<br>**3B (Fresh):** **`50–350+`** | Reproduces classic **sulfate-inhibition salinity gradient** (`3B ≫ 3A`) and cleanly separates live **`EBULLITION_EVENT`** bubble steps from smooth $\text{CO}_2$ |

> [!IMPORTANT]
> **Public Park & Wetland Research Permits:** Verify local park and wildlife-agency permit rules (for example, East Bay Regional Park District research permit requirements at Crown Beach, Coyote Hills, or Quarry Lakes) before deploying floating chambers or inserting soil collars on public land. Never cut vegetation, disturb wildlife habitat, or leave unpermitted equipment unattended in protected marshes.

