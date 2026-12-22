# GAIA Open Flux Chamber v1 — Electro-Mechanical Design, Global BOM & 3-Weekend Field Protocol

**Status:** `v1.0 — Pre-Bench Specification (Pending Physical Bench & Field Co-Location Validation)`  
**Hardware License:** `CERN-OHL-P-2.0 OR MIT` | **Documentation License:** `CC-BY-4.0`

---

## 1. Chamber Geometry & Dual-Mode Mechanical Architecture

![Side-by-side cutaway of Soil Mode and Floating Wetland Mode showing EPDM seal, inverted-J vent tube with bug mesh, flotation ring, and shore cable](docs/images/chamber_collar_floating_vent.jpg)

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

## 2. Complete Bill of Materials (BOM) — 100% Solderless Beginner Core

> **Zero-Soldering Promise:** The complete automated **$\text{CO}_2$ Flux Chamber** below requires **ZERO soldering** — every wire fastens with a small screwdriver, **Wago `221` lever-nuts**, or snap-in **STEMMA QT** cables. *(Note: standard Adafruit Feather/QT Py boards ship with un-soldered headers, so the primary zero-soldering MCU below is the factory pre-soldered **`ESP32-S3-DevKitC-1` + Screw-Terminal Shield**, available globally; Feather/QT Py remain supported for makers who solder or buy pre-soldered!)*

### 2.1 Core Automated $\text{CO}_2$ Flux Chamber — 100% Solderless (**~\$154 Complete**)

| Slot | Role | Exact Part / SKU (Zero Soldering!) | Est. Price | Notes |
| :---: | :--- | :--- | :---: | :--- |
| **1** | **MCU + Screw Shield** | **Pre-Soldered `ESP32-S3-DevKitC-1`** (\$8) snapped into **Screw-Terminal Breakout Shield** (\$6) *(Compact alt: Pre-Soldered `Seeed XIAO ESP32S3` + `XIAO Expansion Base` \$25 w/ built-in MicroSD+RTC; Maker alt: `QT Py`/`Feather ESP32-S3`)* | **\$14.00** | Screwdriver-only wiring (`GPIO4/5/6/7/10`, `8/9` I²C) — sold in nearly every country! |
| **2** | **$\text{CO}_2$ Sensor** | **Adafruit SCD-41** STEMMA QT (`PID 5190`, I²C `0x62`) + **STEMMA QT-to-Female-Jumper (`PID 4397`)** | **\$51.45** | Mount on soft **EPDM** grommets (never silicone!); volatile `ASC=OFF` |
| **3** | **Precision T/RH** | **Adafruit SHT45 PTFE** STEMMA QT (`PID 6174`, I²C `0x44`; alt: `PID 5665` + adhesive ePTFE filter) | **\$13.50** | Factory hydrophobic IP67 PTFE filter (**essential** at 95%+ chamber RH!) |
| **4** | **Barometer / Vent Monitor** | **Adafruit BMP580** (`PID 6411`, `0x47`, `BMP581`-compatible) or **BMP390** (`PID 4816`, `0x77`) | **\$9.95** | Tracks live `P` (`±0.08 Pa` RMS) to verify Xu vent health & pressure-compensate SCD41 |
| **5** | **Precision Offline RTC** | **Adafruit DS3231** STEMMA QT (`PID 5188`, `±2 ppm` TCXO, I²C `0x68`) + CR1220 cell | **\$13.95** | Exact UTC timestamps in remote marshes with zero Wi-Fi (auto-synced by [web/index.html](web/index.html)!) |
| **6** | **MicroSD Logger** | **Pre-Soldered 3.3 V SPI MicroSD Module** (\$3) + 16–32 GB industrial `-40..+85°C` MicroSD (\$7) | **\$10.00** | Stores full 5-second raw closure CSV + COSORE/BAWLD-CH4 summary CSV |
| **7** | **Waterproof Lid Servo** | **`DS3218MG`** 20 kg·cm IP66 metal-gear servo + aluminum horn | **\$12.00** | 4.8–6.8 V; switched on **high-side 12 V buck input** (`0.00 mA` idle!) |
| **8** | **Zero-Solder Actuators & Lever-Nuts** | **1-Ch Opto-Isolated Screw-Terminal Relay Module** (`COM`/`NO`, `H/L` trigger, \$3) + **DFRobot Gravity `DFR0457`** (or generic low-side N-FET module, \$3 — **for 2-wire FAN ONLY, NEVER servo!**) + **Wago `221` lever-nut assortment** (\$4) + through-hole `1 kΩ` & `39–47 Ω 0.5 W` resistors (clamped inside Wago `221-412`!) | **\$10.50** | **CRITICAL:** NEVER low-side switch a servo with `DFR0457` (damages ESP32 GPIO!). The opto-relay air-gaps the `12 V` input of the `6 V` servo buck (`0.000 mA` idle, `100k+` cycles = ~3+ yr!). *(Advanced soldered alt: `Pololu #2808` high-side MOSFET.)* |
| **9** | **Mixing Fan & Reed Switch** | `5 V` `30×30×7 mm` brushless fan (Sunon `MF30070V2`) + potted waterproof reed switch + N52 magnet | **\$7.50** | Runs whisper-quiet at `~3.0 V DC` via `39–47 Ω` resistor clamped in Wago `221` (zero PWM hum into SCD41!) |
| **10** | **Chamber, Collar, Vent & Seal** | 8-inch (`200 mm`) white PVC pipe/bucket (`25 cm`), aluminized Mylar foil tape, `10×6 mm` **closed-cell EPDM** gasket, `150 mm × 4 mm ID` PTFE/PU vent tube, 3D-printed parts ([flux_chamber_lid.scad](enclosure/flux_chamber_lid.scad)), STEMMA QT cables | **\$11.50** | Zero silicone anywhere! Add \$6 EVA foam ring + 300 g SS ballast for floating wetland mode |
| | **Core $\text{CO}_2$ Total** | **100% Solderless Automated Soil/Wetland $\text{CO}_2$ Flux Chamber** | **~\$154.35** | *(Add dual-rail power/solar tier below — zero soldering!)* |

### 2.2 Optional $\text{CH}_4$ Wetland / Compost Module (**+\$37–\$41**) & Community-Hub Carrier PCB
- **Parts:** **Adafruit ADS1115 STEMMA QT** (`PID 1085`, `0x48`, `VDD = 3.3 V`, \$14.95) + **Figaro TGS2611-E00** *(MUST be `-E00` charcoal-filtered!*, \$18–\$22) + 4× `4.99 kΩ ± 0.1%` resistors + 2× `100 nF` caps + `100 Ω` ferrite bead (\$4.50). Mount in a baffled stainless-mesh pocket `≥ 80 mm` downstream of `SHT45` near dome apex.
- **Zero-Soldering Path for Hubs, NGOs & Schools ("GAIA Flux Carrier PCB"):** While the $\text{CO}_2$-only core is 100% solderless with off-the-shelf modules, regional hubs or universities deploying $\text{CH}_4$ units can order a single 2-layer open-source **GAIA Flux Carrier PCB** factory-assembled via JLCPCB/PCBWay PCBA (~\$6–\$9/board in packs of 5) containing the plug-in `TGS2611-E00` socket, 4× `0.1%` precision divider, `100 nF` + `100 Ω` ferrite EMI filter, high-side servo MOSFET + `1 kΩ`, low-side fan FET, `SMBJ18A`/`SMBJ6.5A` TVS, `1N5819` USB diode, and `5.08 mm` screw terminals — turning even the full $\text{CO}_2+\text{CH}_4$ build into a 15-minute screwdriver assembly!

---

## 3. Electrical Architecture, Zero-Solder Wago Wiring & Regional Solar Kits

### 3.1 I²C Pull-Up Sink-Current Verification (With `DS3231` Added — Proved in Lean 4)
Adding Adafruit `DS3231` (`PID 5188`, `1 × 10 kΩ`) brings total parallel `10 kΩ` resistors on the `3.3 V` `100 kHz` bus to **$N = 9$**:
$$R_{\text{pu,chamber}} = \frac{10\,000}{9} = 1111.\overline{1}\,\Omega \implies I_{\text{OL}} = \frac{3.3 - 0.4}{1111.\overline{1}} = \mathbf{2.61\text{ mA}} < 3.00\text{ mA}\quad(\textbf{PASS — 13\% margin})$$
- **Never attach an unmodified SparkFun Qwiic `2.2 kΩ` board** (`I_OL` spikes to **`3.93 mA > 3.0 mA` — FAIL** unless rear pull-up jumper is cut).

### 3.2 100% Solderless Dual-Rail Power & Protection (Screwdriver + Wago `221` Lever-Nuts Only!)

![Solderless wiring with Wago 221 lever-nuts and snap-in STEMMA QT sensor cables](docs/images/wago_lever_nut_wiring.jpg)

**NEVER share one 5 V regulator between a `2 A` servo and the `ESP32-S3`/`TGS2611`, and NEVER power from a standard 5 V USB power bank (auto-shutoff during 30-min `IDLE_OPEN` rest!).**
- **Two-Stage Pre-Wired Automotive Blade Fuses:**
  1. Pre-wired **`10 A` inline ATC blade fuse holder** (`5 A` w/ `CN3722`) **within `10 cm` of battery `+`** protecting battery-to-charger wiring.
  2. Pre-wired **`3 A` inline ATC blade fuse holder** on the solar controller `LOAD+` output feeding Rail A + Rail B.
- **Rail A (`5.00 V` Clean Logic/Sensors):** Verified **low-quiescent (`≤ 3 mA` idle, `≤ 0.86 Wh/d`) `8–36 V → 5 V` synchronous buck** (`Pololu #2831` `D24V10F5` `5 V 1 A` or `Pololu #2850` `D24V25F5` `5 V 2.5 A` on screw-terminal header, or verified `≤ 3 mA` IP67 potted `8–36 V → 5 V` module) clipped into **Wago `221`**. *(Advanced soldered builds add `470 µF + 10 µF + 100 nF` X7R + `100 Ω` ferrite + `SMBJ18A` + `1N5819`.)*
- **Rail B (`6.0 V 3 A` Servo Rail — `0.000 mA` Idle!):** Wire a pre-wired **IP67 epoxy-potted `8–36 V → 6 V 3 A` buck** (or **`Pololu #4092`** `50 V` max) **DOWNSTREAM of the opto-isolated relay's `COM–NO` contacts on its `12 V` INPUT!** That cuts Rail B's standby draw to **EXACTLY `0.000 mA`**, survives cold `-20 °C` `25.2 V` solar `V_oc` (`> 10–24 V` margin!), and provides galvanic isolation. Firmware waits `50 ms` for buck wake-up before pulsing `DS3218MG`, pulls `SERVO_PWM = LOW` `10 ms` before opening the relay, and enforces a hard `4.0 s` stall cutoff. *(Cheaper `Hobbywing 3A UBEC` `26 V` max is strictly bench/wall-brick only.)*
- **Zero-Solder USB-C Back-Feed Protection:** Either plug a **\$4 inline USB-C Data-Only "Power Blocker"** onto your laptop cable (zero human error!) OR label the Wago `221` lever on Rail A's `+5 V → ESP32` wire **`5V RUN / FLIP OPEN FOR USB-SETUP`**.
- **Color-Coded Wago `221` Single-Point Star Ground:** *"Flip orange lever UP → push bare wire in `11 mm` → snap DOWN → tug test."*
  - **Wago A (`+12 V`):** Controller `LOAD+` → `3 A` fuse → Rail A `IN+` + Opto-Relay `COM` (Relay `NO` → Rail B `IN+`).
  - **Wago B (`GND` 5-port Star Point):** Controller `LOAD−` + Rail A `IN−/OUT−` + Rail B `IN−/OUT−` + ESP32 `GND` + Relay `GND` + Fan FET `GND` + Servo `−`.
  - **Wago C (`+5 V`):** Rail A `OUT+` → Relay `VCC` + Fan FET `V+` + (optional `TGS2611` `5V`) + labeled lever to ESP32 `5V`.

### 3.3 Regional Zero-Solder Power & Solar Kits (48 Closures/Day — Verified in Lean 4)

- **Daily Loads (85% Buck Efficiency + `≤ 0.86 Wh/d` Rail A Idle):**
  - **Bench / Backyard (Wall Power):** Plug any UL-listed **`12 V 3 A`** (or **Adafruit `PID 352` `12 V 5 A`**) wall brick (\$12) straight into `Wago A/B`.
  - **Zero-Solder Solar (Built-In LVD + Reverse-Polarity — Zero Discrete Soldering!):**
    - **`Renogy Wanderer 10 A` PWM (~\$22, screw terminals, push-button SLA/LiFePO₄ selector, built-in `LOAD` LVD):** `2.88 Wh/d` idle (`0.50` PWM derating) → `CO₂-only` `6.70 Wh/d < 10.0 Wh/d` on **`20 W` panel @ `1.0 PSH`**; `CO₂+CH₄` `14.84 Wh/d < 15.0 Wh/d` on **`30 W` panel @ `1.0 PSH`**!
    - **`Victron SmartSolar MPPT 75/10` (~\$65, screw terminals, 1-tap phone app presets, `75 V` max, built-in LVD):** `7.20 Wh/d` max idle (`0.65` MPPT derating) → `CO₂+CH₄` `19.16 Wh/d < 19.50 Wh/d` on **`30 W` panel @ `1.0 PSH`**!
  - **Advanced Maker Low-Cost MPPT (`CN3722` `13.6–13.8 V` SLA / `14.4 V` LFP or `CN3767` + `< 1 mA` solid-state LVD):** `0.72 Wh/d` idle → cuts panel size to `10 W` ($\text{CO}_2$-only) or `20 W` ($\text{CO}_2+\text{CH}_4$). **NEVER use `CN3791` (1S 4.2 V Li-ion — burns on 12 V!), \$8 backlit-LCD blue PWM bricks (`25 mA = 7.2 Wh/d`), or relay+LED `XH-M609` LVD modules (`35–50 mA`)!**
- **Locally Sourceable (No Air-Freight) Global South Batteries & Lifespan Honesty:** Commodity **`12 V 7 Ah` / `12 Ah` AGM SLA** alarm/UPS/motorcycle batteries are sold in nearly every town worldwide (**\$14–\$28**). At `35–45 °C` tropical heat, AGM SLA lasts **`~1–2 yr` (`200–400` cycles @ 50% DoD)** vs. **`5–8+ yr` (`2,000–4,000` cycles @ 80% DoD)** for `LiFePO₄`.

| Regional Zero-Solder Kit | Solar Panel (`12 V` / `18 Vmp`) | Screw-Terminal Controller (Built-In LVD) | Battery (Conservative DoD) | Est. Kit Cost | Verified Autonomy (Lean 4 Checked) |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **Tier G1: Global South Zero-Solder ($\text{CO}_2$-Only)** | **`20 W` 12 V monocrystalline** (~\$18–\$24) | **`Renogy Wanderer 10 A`** (screw terminals + built-in LVD + polarity guard, ~\$22) | Local **`12 V 7 Ah` AGM SLA** (`42 Wh` @ 50% DoD, ~\$14–\$20) | **~\$54–\$66** | **`~6.3 d`** zero-sun buffer; **`10.0 > 6.70 Wh/d`** even at **`1.0 PSH` open-sky monsoon overcast / forest clearing** *(zero soldering!)* |
| **Tier G2: Global South Zero-Solder ($\text{CO}_2$ + $\text{CH}_4$)** | **`30 W` 12 V monocrystalline** (~\$26–\$34) | **`Renogy Wanderer 10 A`** (built-in LVD, ~\$22) *(Advanced MPPT alt: `CN3722` + `< 1 mA` LVD w/ `20 W` panel)* | Local **`12 V 12 Ah` AGM SLA** (`72 Wh` @ 50% DoD, ~\$22–\$28) *or* **`12.8 V 12 Ah` LiFePO₄** (~\$42) | **~\$70–\$100** | **`~4.8 d` AGM (`~8.3 d` LFP)** zero-sun buffer; **`15.0 > 14.84 Wh/d`** net-positive even at **`1.0 PSH` open-sky overcast** |
| **Tier W1: Wealthier Plug-and-Play (NA / EU — $\text{CO}_2$ + $\text{CH}_4$)** | **`30 W` 12 V monocrystalline** (~\$30–\$38) | **`Victron SmartSolar MPPT 75/10`** (phone-app 1-tap `LiFePO₄`/`AGM` preset + built-in LVD + `75 V` max, ~\$65) | **`12.8 V (4S) 12 Ah` LiFePO₄** (`122.88 Wh` @ 80% DoD, ~\$42) *(use `12 V 18 Ah` AGM SLA below `0 °C`; `-30 to -50%` cold derating at `-20 °C`)* | **~\$135–\$145** | **`~6.4 d`** worst-case zero-sun buffer; **`19.50 > 19.16 Wh/d`** at `1.0 PSH` and **`29.25 Wh/d` (`1.53×`)** at `1.5 PSH` *(polar night `< 0.5 PSH` requires battery swaps or disabling `TGS2611` heater)* |

> [!CAUTION]
> **CRITICAL ENVIRONMENTAL, $\text{H}_2$ SENSOR-INTEGRITY & FLOATING-RAFT RULES**
> 1. **Wetland Lead-Acid Containment & Certified Recycling:** A `12 V 12 Ah` AGM SLA battery contains **~2.5 kg of toxic lead ($\text{Pb}/\text{PbO}_2$) and sulfuric acid** — it is **NOT** zero-hazmat! **NEVER mount an AGM SLA battery OR solar panel on the floating wetland EVA collar** (a `20–30 W` panel + battery exceeds the `~3.0 kg` ring payload, capsizes the chamber, acts as a wind sail, and induces `2–5×` artificial gas-transfer / ebullition wave-pumping!). For floating marshes/lakes, keep batteries and panels **on dry upland shore well above flood/high-tide stage** (or on a separate moored buoy `≥ 2 m` downwind for open water, using non-lead `LiFePO₄`), feeding `12 V` via a lightweight floating `2–5 m` `16 AWG` umbilical zipped to small foam floats. **Retrieve every spent battery and return it to a certified recycler** — informal lead-acid disposal causes severe community and child lead poisoning.
> 2. **Vented SLA Enclosure `≥ 2.0 m` DOWNWIND (`TGS2611-E00` $\text{H}_2$ Protection!):** AGM SLA batteries vent trace **$\text{H}_2$** and acidic mist during warm charging; `TGS2611-E00`'s charcoal filter does **NOT** scrub $\text{H}_2$, causing phantom midday $\text{CH}_4$ spikes — and sealing a charging SLA in an airtight IP65 box risks $\text{H}_2$ accumulation and diurnal condensation! Fit every battery box with a **top-sidewall M12 IP68 hydrophobic `ePTFE` breather plug**, a **`2 mm` mesh bottom drain weep hole**, and a `50 g` silica-gel pack; separate or conformal-coat electronics from SLA terminals; cap non-temp-compensated hot-climate SLA chargers at **`13.6–13.8 V` float-only**; and site the shaded white box **`≥ 2.0 m` DOWNWIND** of the chamber & Xu vent.
> 3. **Poleward & Downwind Panel Placement (Canopy & Wake Guard):** Stake the solar panel **poleward** of the collar (**due North** in NH, **due South** in SH; near the equator $\pm 23.5^\circ$, low `< 0.5 m` mount **`≥ 2.5 m` away** offset opposite seasonal declination) AND **`≥ 5×` panel height (`~2.5–3 m`) downwind** of prevailing wind so neither low-angle shadows nor turbulent Venturi wake perturb the collar or Xu vent. Note that **closed tropical rainforest understory receives only `1–5%` of open-sky sun (`~0.05–0.25 PSH/day`)** and cannot sustain small solar panels — pole-mount in a canopy gap or run periodic battery-swap campaigns.

### 3.4 Outdoor Dry-Ground Mounting (Solar Panel vs. Battery/Controller Box)

![Outdoor dry-ground solar panel and IP65 weatherproof battery enclosure with 5 cm bottom-entry drip loop](docs/images/solar_enclosure_drip_loop.jpg)

No custom shed or carpentry is required, because the solar panel and battery box have different weather ratings:

- **Solar Panel (Weatherproof — Sits Directly in Rain & Sun):** A rigid `20–30 W` monocrystalline panel (tempered glass, anodized aluminum frame, IP54/IP65 rear junction box) is **designed to live outdoors in normal rain, showers, and sun**. Mount it on a simple angled ground stake, aluminum L-bracket, or T-post `15–30 cm` above the ground (prevents mud splash on lower cells), facing the equator at your **latitude angle** (or **`latitude + 15°`** / `55–65°` in snowy climates so snow slides off).
- **Battery + Charge Controller + Buck Regulators (MUST Be Enclosed):** Neither `Renogy Wanderer 10 A`, `Victron SmartSolar 75/10` (IP43/IP22 terminals), nor battery posts are rainproof. House them inside a **white/light-gray off-the-shelf IP65/NEMA-4X hinged plastic junction box or gasketed battery box** (`~$18–$28`, e.g., `280 × 190 × 130 mm`), **tucked directly underneath the tilted solar panel** (which serves as a free sunshade and rain umbrella!) and elevated `15–25 cm` on pavers or a short stake above puddles/runoff.
- **4 Mandatory Box-Mounting Details:**
  1. **Bottom-Entry Cable Glands Only:** Drill PG9/PG11 nylon cable glands **only through the bottom face** of the box and leave a `5 cm` downward drip loop on every wire so rainwater drips off instead of wicking inside.
  2. **Hydrophobic Breather + Bottom Weep Hole:** Fit a **top-sidewall M12 IP68 `ePTFE` breather plug**, a **`2 mm` stainless-mesh bottom drain hole**, and a `50 g` silica-gel pack to prevent condensation and safely vent trace `H₂` from SLA batteries.
  3. **Downwind Separation:** Place the panel + shaded box **`≥ 2.0–3.0 m` poleward and downwind** of the flux collar and Xu vent.
  4. **Conduit Where Wildlife/Rodents Exist:** Slip the `16 AWG` `12 V` cable to the chamber inside inexpensive `1/4"` split corrugated loom.

### 3.5 Weather Limits (Rain, Snow, Cold, Wind, Salt) & Field Maintenance Schedule

- **Rain & Monsoons:** Open `110°` lid lets rain wet the collar soil naturally; reflective dome sheds rain during `8–15 min` closures. Point the `4 mm ID` Xu vent tube downward in an inverted-J drip loop under the dome rim with `100–200 µm` stainless mesh over the tip (blocks both raindrops and spiders).
- **Snow, Freezing Rain & Sub-Zero Cold (`< 0 °C`):**
  - **NEVER charge standard `LiFePO₄` below `0 °C`** (causes permanent lithium plating). Below freezing, use **`12 V 18 Ah` AGM SLA** (or a self-heating / low-temp-cutoff `LiFePO₄` pack).
  - **3-Season Lid Limit:** The `20 kg·cm` servo cannot break through freezing-rain ice welds or `> 5–10 cm` snowpack; the firmware's `4.0 s` stall cutoff and reed switch protect the motor and safely skip cycles until thawed.
  - Cold solar `V_oc` rises at conservative `-0.35%/°C` (**`25.23 V` at `-20 °C`**, Lean 4 Theorem F7.2); always use the specified `≥ 50 V` `Pololu #4092` / `Victron 75/10` components (`> 24 V` margin).
- **Wind & Coastal Salt Spray:** Use **316 stainless** hardware and ballast near salt water; keep electronics in the vented enclosure; **never use silicone dielectric grease** anywhere near `TGS2611-E00`.

| Maintenance Interval | Est. Time | Field Checklist |
| :--- | :---: | :--- |
| **Every 2–4 Weeks** *(Walk-By Sync)* | **5–10 min** | • Walk-by BLE sync on Android app; check battery %, QA Grade A/B rate, reed-switch errors, and `REJECTED_HUMIDITY_CONFOUND` rate.<br>• Wipe solar panel glass (dust, pollen, bird droppings, salt film).<br>• Brush leaves/mud off EPDM gasket; verify Xu vent mesh is clear of mud/spiders.<br>• Trim any tall grass/weeds growing inside the soil collar (living foliage inside a dark chamber distorts `CO₂` respiration). |
| **Every 3 Months** *(Quarterly)* | **15–20 min** | • Replace or oven-dry the `50 g` silica-gel pack in the power box; verify `ePTFE` breather and bottom `2 mm` weep hole are unobstructed.<br>• Inspect `DS3218MG` servo horn screws, PTFE hinge bushings, and cable glands.<br>• Check open-air `SCD-41` baseline (`~420–440 ppm`) and `TGS2611-E00` zero-drift trend in CSVs; confirm microSD free space; freshwater-wipe exterior in coastal sites. |
| **Every 6–12 Months** *(Annual)* | **30–45 min** | • Replace closed-cell EPDM lid gasket if flattened/cracked (`~$3`, strictly silicone-free).<br>• Patch or re-wrap weathered aluminized Mylar foil tape (`albedo > 0.90`).<br>• Battery check: recycle & replace **AGM SLA every 1–2 yr** (hot tropics) / **2–3 yr** (temperate); **`LiFePO₄` lasts 5–8+ yr** if never charged below `0 °C`.<br>• Every **2–3 yr**, replace `TGS2611-E00` in high-VOC environments (charcoal filter saturation) and perform a fresh-air/co-location check on `SCD-41`. |

---

## 4. Three-Weekend Bay Area / Alameda Field Validation Protocol

| Weekend | Site & Experiment | Expected $\text{CO}_2$ Flux ($\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$) | Expected $\text{CH}_4$ Flux ($\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$) | Scientific Pass Criterion |
| :---: | :--- | :---: | :---: | :--- |
| **1** | **Dry vs. Watered Soil ("Birch Effect")** — Backyard/lawn, 2 collars installed `≥24 h` prior; water Collar B (`1.5 L`) 1–2 h pre-run | **Dry:** `0.5–2.5`<br>**Watered:** `3.0–9.0` | `-1 to +2` *(below TGS2611 MDF)* | $R^2 \ge 0.96$, $|\Delta T| < 1.5^\circ\mathrm{C}$, clean **`2–4×` wet/dry $\text{CO}_2$ jump**, zero false $\text{CH}_4$ positives (`GRADE_A_NEAR_ZERO` on $\text{CH}_4$) |
| **2** | **Warm Active Compost / Wet Mulch Pile** — 10–12 min closure w/ early-stop enabled | **`10–45`** *(concave HMR curvature)* | **`30–500+`** (`+3–40+ ppm`) | Validates **HMR non-linear curve fit**, early-stop guard, and `TGS2611-E00` $\text{CH}_4$ ramp + $x_{\text{H}_2\text{O}}$ compensation at `>85% RH` |
| **3** | **Salinity-Methane Contrast (Floating Ring)** — **3A:** High-salinity SF Bay edge (~25–30 ppt, e.g., Crown Beach) vs. **3B:** Freshwater/brackish cove (`<5 ppt`, e.g., Coyote Hills freshwater marsh / Quarry Lakes shallow edge)<br>*(Backyard Permit-Free Option: two outdoor plastic tubs with `10–15 cm` submerged soil+compost equilibrated 2–3 weeks in sun — Tub A rainwater vs. Tub B `25–30 ppt` marine aquarium salt mix w/ natural sulfate!)* | **3A:** `-1.0 to +3.0`<br>**3B:** `+1.0 to +8.0` | **3A (Saline):** `1–15` *(sulfate-inhibited!)*<br>**3B (Fresh):** **`50–350+`** | Reproduces classic **sulfate-inhibition salinity gradient** (`3B ≫ 3A`) and cleanly separates live **`EBULLITION_EVENT`** bubble steps from smooth $\text{CO}_2$ |

> [!IMPORTANT]
> **Public Park & Wetland Research Permits:** Verify local park and wildlife-agency permit rules (for example, East Bay Regional Park District research permit requirements at Crown Beach, Coyote Hills, or Quarry Lakes) before deploying floating chambers or inserting soil collars on public land. Never cut vegetation, disturb wildlife habitat, or leave unpermitted equipment unattended in protected marshes.

---

## 5. Multi-Unit Field Proof Gate (Before Public v1.0 Release & Wide Sharing)

Keep the `Pre-Bench Specification` label intact until **at least 2–3 physical units** complete these real-world milestones and **100% of raw validation logs — unfiltered, including rejected cycles, stall/drift events, `REJECTED_HUMIDITY_CONFOUND` rates, and failed trials (zero cherry-picking!)** — are committed under `hardware/gaia-flux-chamber-v1/validation/`:

1. **Mechanical, Solar Recharge & Charge-Swing Stability Log (≥ 72 h / 144 Closures per Unit):** Zero reed-switch false opens, zero servo stall-cutoffs on unobstructed collars, `0 mA` verified idle servo draw, net-positive solar recharge on Tier G1/G2/W1, AND verified `TGS2611-E00` rail stability (`|ΔV_c| ≤ 0.03 V` between nighttime `12.2 V` battery and midday `13.8–14.4 V` solar charging).
2. **Homogeneous Side-by-Side Replicate Precision (2–3 Units):** Because natural soil spatial variance can exceed `20–30%` within `1 m`, co-locate 2–3 units over a **homogeneous bench/compost test bed** (or paired dual-collar swap) for ≥ 24 h; publish inter-chamber CV% (target `CO₂ CV ≤ 15%`) and raw 5-second CSVs.
3. **SCD41 Acoustic & Solar-Heating Bench Check:** Publish `FANTEST` serial logs (`std_off` vs. `std_on`) and full-sun midday `t_delta_c` (`≤ 1.5 °C` with aluminized Mylar exterior).
4. **Reference Inter-Comparison (Required for `Reference-Validated` Status):** Co-locate one unit beside a university/agency LI-COR `LI-8100A`/`LI-7810` or Picarro analyzer (or certified gas-syringe GC pull) and publish Bland–Altman slope/offset bias and empirical `TGS2611-E00` MDF. *(Completing Gates 1–3 + 5 without Gate 4 upgrades status strictly to **`Field-Tested Replicate Prototype`**, NOT `Reference-Validated Absolute Accuracy`!)*
5. **Tagged Reproducible Firmware Release (`sensor-v1.0.0`):** Push signed git tag so `.github/workflows/firmware-release.yml` publishes double-build-verified `gaia-flux-chamber-*-factory.bin`, `SHA256SUMS.txt`, and SLSA Level 3 Sigstore attestations alongside STL exports rendered from `flux_chamber_lid.scad`.



