# GAIA Open Flux Chamber v1 (Rev 2 Alpha) — Electro-Mechanical Design, Global BOM & 3-Weekend Field Protocol

**Status:** `Rev 2 Alpha — Pre-Bench Specification (Adversarially Audited CAD/EE/BOM; Pending Physical Bench & Field Co-Location Validation)`  
**Hardware License:** `CERN-OHL-P-2.0 OR MIT` | **Documentation License:** `CC-BY-4.0`

> **Honest Assembly Classification (Minimal Through-Hole Soldering):** Every gas/environmental sensor (`SCD-41`, `SHT45`, `BMP580`, `DS3231`, `ADS1115`) is plug-and-play **STEMMA QT** (zero SMD soldering). However, verified low-quiescent high-voltage regulators (`Pololu #2850`, `#4092`, `#2809`) ship with unsoldered pins, so **Core CO₂ requires ~15–43 large, beginner-friendly through-hole solder joints** (~15 joints on `DevKitC-1` + Screw Shield; ~43 joints on `Adafruit Feather ESP32-S3` + `Terminal Block FeatherWing`), and the **optional CH₄ module adds ~22 perfboard through-hole joints**. An open-source factory-assembled **GAIA Flux Carrier PCB** (`~$6–$9/board`) is **planned for v1.1 (not yet designed or published)** to make future builds screwdriver-only.

---

## 1. Chamber Geometry, Printable Modular CAD & Dual-Mode Mechanical Architecture

![Side-by-side cutaway of Soil Mode and Floating Wetland Mode showing EPDM seal, Xu vent baffle, flotation ring, and shore cable](docs/images/chamber_collar_floating_vent.jpg)

*(Note: Fig. 1 is a conceptual cutaway; for exact Rev 2 tolerances, hollow EPDM D-bulb groove, `20°` conical rain-shedding roof, bolt-on modular hinge/reed brackets, external `60 mm` dual-disk Xu baffle, and `OD 520 mm` floating collar clamp, always use [`enclosure/flux_chamber_lid.scad`](enclosure/flux_chamber_lid.scad).)*

- **Parameterized Pipe Standards (`collar_standard` in [`flux_chamber_lid.scad`](enclosure/flux_chamber_lid.scad)):** PVC pipe standards are **NOT** interchangeable—select the exact standard you buy in both OpenSCAD and firmware (`SET_COLLAR_STD` or `web/index.html` Step 2):
  - **`US_8IN_SCH40` (firmware default):** `OD = 219.1 mm`, `ID = 202.7 mm`, $A = 0.032270\,\mathrm{m}^2$, exact dome-only net volume **`3.893 L`** (`+ 5.0 cm` exposed collar = **`5.506 L`**, $H_{\text{eff}} = 0.171\,\mathrm{m}$).
  - **`US_8IN_SDR35`:** `OD = 213.4 mm`, `ID = 201.2 mm`, $A = 0.031794\,\mathrm{m}^2$, dome-only net volume **`3.828 L`** (`+ 5.0 cm` collar = **`5.418 L`**).
  - **`EU_DN200_SN4`:** `OD = 200.0 mm`, `ID = 190.2 mm`, $A = 0.028413\,\mathrm{m}^2$, dome-only net volume **`3.371 L`** (`+ 5.0 cm` collar = **`4.792 L`**).
  - **Airtight Collar-to-Ring Joint (Non-Overlapping Z-Bands):** `collar_ring()` separates bottom quick-pin lugs (`z = 0..8 mm`), an unobstructed 360° external `13.5 mm` **316SS worm-gear hose-clamp** channel (`z = 9.5..23.0 mm`) centered over an internal radial EPDM gasket groove (`z = 13.0..19.5 mm`) with 4 narrow lower compliance slits (`z = 0..11.5 mm`), and `+X`/`-X` M4 mounting pads (`z = 24..40 mm`)—preserving the exact `12.0 mm` upper cavity height (`3.893 / 3.828 / 3.371 L`).
- **Fits Standard Desktop 3D Printers (`≤ 240 × 240 mm`):** Modular bolt-on `M4` hinge tower (`hinge_tower_bracket()`), keyed lid arm (`lid_hinge_arm()`), keyed `oldham_crank_disk()`, outboard `reed_latch_bracket()`, `lid_magnet_ear()`, and 2-piece support-free Xu baffle keep even the largest `US_8IN_SCH40` parts at `238.1 × 234.1 mm` (`collar_ring`) and `234.7 × 224.7 mm` (`lid_dome`, using blind `5.6 mm` M4 heat-set brass inserts for airtight walls).
- **Opaque Reflective `20°` Rain-Shedding Dome:** `lid_dome()` uses a **`20°` sloped conical roof** (sheds rain during closures) wrapped in **`3 mm` closed-cell PE/EPDM foam** + dead-soft **HVAC UL-181A-P pure aluminum foil tape with silicone-free acrylic adhesive** (e.g., **3M `425`**, albedo `> 0.90`; craft Mylar tape delaminates outdoors).
- **Zero-Silicone Hollow EPDM D-Bulb Seal & Automated vs. Manual Storm-Park Latch (Proved in Lean 4 F7.5):**
  - **Hollow tubular / D-profile closed-cell EPDM bulb seal (`6–8 mm`)** compresses 30% at `2–4 N/m` (**`1.4–2.7 N` total** around `0.674 m` perimeter—well below the **`5.4 N` lid weight**!).
  - Mates with a `2.2 mm` rounded bead (`R = 1.1 mm`) on `lid_dome`. During **automated 36–48 closures/day logging**, seal using the `5.4 N` lid weight plus an optional calibrated **`1.5–2.0 N` magnetic rim catch** (`≤ 0.51 N·m` breakaway + `0.70 N·m` lid gravity = **`1.21 N·m < 2.01 N·m`** `DS3218MG` stall torque, proved in Lean 4 F7.5!).
  - **Manual Storm-Park / Transport Lock ONLY:** The `180°` draw-latch clevis on `reed_latch_bracket()` is strictly for **manual storm-park / transport locking** and **MUST be unlatched during automated logging** (a `12–20 N` draw latch requires `3.1–5.1 N·m` and would stall the servo!).
  - **ZERO silicone rubber, RTV sealant, silicone grease, or silicone conformal coat anywhere** (siloxane vapors permanently poison `TGS2611-E00`).
- **Actuated Lid Kinematics (`< 10 µA` Quiescent Hold) & Rain Operating Envelope:**
  - `lid_hinge_arm()` stays strictly inside the double-shear clevis (`y ∈ [-18, +9]`) keyed via an M3 cross-pin onto a **`6 × 75 mm` 316SS hinge shaft** passing straight through the center bearing cheek (`y ∈ [10, 16]`) to a keyed printable **`oldham_crank_disk()`** inside the open coupler bay (`y ∈ [17.5, 23.0]`)—**zero cheek collision across `0°–180°`** and zero radial servo load! Open-side `DS3218MG` bracket sits at `y ∈ [30, 36]`, with `10 mm` mud clearance, `+8 mm` radial insulation clearance, and centered `110°` backstop.
  - Firmware drives a smooth **`2.5 s` stepped ramp** (`servo_step_toward_pulse_us`), holds `1.5 s` at boot recovery even if a brownout left the lid closed, enforces a hard `4.0 s` stall cutoff, and verifies closure via an **outboard** through-drilled reed switch (`reed_x = -(collar_pad_x + 8.0)`) aligned coaxially with bolt-on **`lid_magnet_ear()`** (`4 × 2 mm` epoxy-potted N35 magnet; bench-verify `HIGH`/open at `≥ 1.5–2.0 mm` rim lift).
  - **Rain-Envelope Honesty:** Because a `110°` flip-back dome tilts its mouth `20°` skyward when open, **Rev 2 Alpha is rated for dry weather and light showers (park lid closed during heavy rainstorms)**. Heavy-monsoon continuous deployment requires a **v2 mouth-down horizontal-swing 4-bar offset mechanism** (LI-COR `LI-8100-104` style, planned post-bench).
- **2-Piece Support-Free External `60 mm` Dual-Disk Xu Anti-Venturi Baffle:** Prints flat without supports (`xu_vent_baffle_lower()` + `xu_vent_baffle_cap()`), connects via drainable `150 mm × 4 mm ID` PTFE/PU tube (`τ_P < 0.26 s`, diffusive CH₄ loss `< 0.022%`, Lean 4 Theorem F5.1), and wraps **`400–600 µm` (30–40 mesh) 316SS screen** around the `~1,885 mm²` `10 mm` disk-gap perimeter (**NEVER** fine `100–200 µm` mesh across a `4 mm` tube tip!).
- **Dual-Mode Field Collar (Extruded PVC OR Optional 3D-Printable Collar):**
  - **Soil Mode (Extruded PVC — Best for Hard/Rocky/Clay Soil):** `15–18 cm` PVC collar (or a zero-sawing pre-cut `6"` hardware-store stub) beveled `30–45°` on the **OUTSIDE** edge, inserted **`5.0 cm` in dense clay/turf** or **`8–10 cm` in porous loam/compost** `≥ 24 h` prior. **Measure `collar_height_cm` from the soil surface to the TOP RIM of the collar BEFORE slipping `collar_ring` on** (measuring to the bottom of `collar_ring` introduces `-13–16%` volume error!).
  - **Optional Zero-Sawing 3D-Printable Collar (`soil_collar_printable` `160 mm` & `wetland_skirt_printable` `180 mm` in [`flux_chamber_lid.scad`](enclosure/flux_chamber_lid.scad)):** Uses exact `collar_od` / `collar_id` (100% identical $A_{\text{collar}}$, firmware dome volumes, and Lean 4 F7.5 math!), prints **top-rim DOWN** (`z = 0` with `0.8 mm × 45°` anti-elephant's-foot outer chamfer, strictly cylindrical inner bore, `0..55 mm` uninterrupted smooth seal/clamp band, support-free `35°` exterior bevel w/ `1.5 mm` blunt nose, internal `1 cm` height/waterline gauge ticks `3..10 cm` from top rim, and `4×` diagonal M6 ballast lugs on the `180 mm` wetland skirt adding `0 mm` XY footprint).
    - **Best Standards to Print:** Choose **`EU_DN200_SN4`** (`4.9 mm` wall, `~485–595 g ASA`) or **`US_8IN_SDR35`** (`6.1 mm`, `~640–780 g ASA`) in OpenSCAD & `SET_COLLAR_STD`. *Warning:* `US_8IN_SCH40` (`8.2 mm` wall) consumes `~0.93–1.25 kg` (>1 spool in PETG or `180 mm` ASA) with ASA warp risk—buy a pre-cut PVC stub for `SCH40`.
    - **Mandatory Print & Material Rules:** **Bright-white ASA** (preferred, enclosed) or **UV-PETG** ONLY (**NO PLA**, **NO SLA resin VOCs**, **NO Nylon**, **NO bare ABS**, **ZERO silicone**). Print **100% solid concentric perimeters** (`ZERO` sparse infill — avoids a `200–450 cm³` virtual-leak gas capacitor!), `0.20 mm` layers, `102%` flow, randomized Z-seam (or wet-sand top `28 mm`), XY shrinkage compensation (`100.5%` ASA / `100.2%` PETG), optional exterior `MG 419D` coat cured `≥ 48 h`.
    - **Field Insertion & Clamp Torque Guard:** Approved for **floating wetlands, backyard turf, compost, mulch, and soft loam ONLY** (hard clay, rocky soil, dense roots, or frozen ground STILL require extruded PVC!). Always **pre-slit a circular groove with a garden trowel**, press straight down using a **flat wooden push-block** across the top rim (**NEVER hammer directly on the printed rim!**), and tighten the `316SS` hose clamp **snug + 1/4 turn (`~1.0–1.5 N·m` screwdriver-tight — never socket-wrench tight!)**.
  - **Upgraded Floating Wetland Mode (Proved in Lean 4 F7.5):** 4-quadrant rigid ASA/HDPE clamping flange positioned strictly below `z = 0` (`z ∈ [-24, 0]`, parameterized to `collar_od`, with exact `[45°, 135°, 225°, 315°]` quick-pin alignment), clamping an **`OD 520 mm × ID 220 mm × 90 mm`** closed-cell EVA float (`> 2.8×` righting stiffness vs. `OD 400 mm`), **`150–180 mm` thin-wall PVC/HDPE or `wetland_skirt_printable` skirt** with internal `cm` waterline gauge, **`600–800 g` 316SS bottom ballast ring**, and bolt-on **`box2_counterweight_plate()`** at `180°` opposite the hinge (`< 0.9°` calm heel).

---

## 2. Complete Honest Single-Unit Street-Price BOM (Rev 2.1 Alpha)

> **Single-Unit vs. Batch Cost & Shipping:** Prices below reflect real single-unit retail street prices (not idealized bulk estimates). Ordering across 3–4 vendors typically adds **`$20–$40` shipping + local tax**; consolidating Adafruit, Pololu, Sunon, Figaro, and passives into a single **DigiKey or Mouser** cart cuts shipping to one box. Building 5 units amortizes shared consumables (`MG Chemicals 419D`, wire, ferrules, foil tape) by `~$35/unit`.

### 2.1 Core Automated $\text{CO}_2$ Flux Chamber (**`~$298`** Primary Solar `Feather S3` | **`~$282`** Budget `DevKitC-1`)

| Slot | Role | Exact Verified SKU (Rev 2.1) | Est. Street Price | Notes |
| :---: | :--- | :--- | :---: | :--- |
| **1** | **MCU + Screw Terminals** | **Primary Solar:** `Adafruit Feather ESP32-S3` (`PID 5477`, `$17.50`) + `Terminal Block FeatherWing` (`PID 2926`, `$14.95`)<br>*(Budget Alt: `ESP32-S3-DevKitC-1` `$10` + `Screw-Terminal Shield` `$7` = `$17`; adds `+2.68 Wh/d` idle floor)* | **`$32.45`**<br>*(`$17.00` alt)* | Feather: wire `+5 V` to **`USB`** terminal (NEVER `BAT`/`3V`!), native USB, `80 MHz`/light-sleep, built-in STEMMA QT (`GPIO 21 & 7 HIGH`). `~28` header pins (`+15` Pololu = `~43` total). *(Seeed XIAO is NOT supported.)* |
| **2** | **$\text{CO}_2$ Sensor** | `Adafruit SCD-41` STEMMA QT (`PID 5190`, `0x62`) | **`$49.50`** | Mount on closed-cell **EPDM** grommets (never silicone!); volatile `ASC=OFF` |
| **3** | **Precision T/RH** | `Adafruit SHT45 PTFE` STEMMA QT (`PID 6174`, `0x44`; alt: `PID 5665` + ePTFE filter) | **`$14.95`** | Factory hydrophobic IP67 PTFE filter (**essential** at `95%+` chamber RH!) |
| **4** | **Barometer / Vent Monitor** | `Adafruit BMP580` (`PID 6411`, `0x47`, `64×` OSR `±0.08 Pa` RMS) or `BMP390` (`PID 4816`, `0x77`) | **`$9.95`** | Firmware sets `OSR_CONFIG=0x70` (`64×`), `ODR_CONFIG=0xF1` (`1 Hz NORMAL`) |
| **5** | **Offline RTC + Coin Cell** | `Adafruit DS3231` STEMMA QT (`PID 5188`, `0x68`, `$13.95`) + **`CR1220` 3 V Cell** (`PID 380`, `$1.50`) | **`$15.45`** | Exact UTC timestamps offline; firmware checks/clears `OSF` & enforces 24-h mode |
| **6** | **3.3 V Passive MicroSD** | `Adafruit MicroSD SPI 3V-Only Breakout` (`PID 4682`, `$3.50`) + `6×` F-M jumpers (`$1.50`) + `16–32 GB` Industrial `-40..+85 °C` SD (`$9.50`) | **`$14.50`** | **Feather S3 native SPI:** `CS=D10(10), SCK=SCK(36), MOSI=MO(35), MISO=MI(37)` *(avoids `D13 LED_BUILTIN`!)* · **DevKitC-1:** `10/11/12/13`. Avoid 5 V Catalex LDO modules! |
| **7** | **STEMMA QT Cables** | `3× Adafruit PID 4210` (`100 mm`) + `1× PID 4401` (`200 mm`, Box 2 → Dome) *(DevKitC-1 swaps `1× PID 4210` for `1× PID 4209` Male/Bare → `3V3` ONLY!)* | **`$3.80`** | **CRITICAL:** `PID 4209` Red wire MUST go to `3V3` ONLY — NEVER `+5 V`! |
| **8** | **Dual-Rail Bucks, Solid-State Switch & Terminal Strips** | `Pololu #2850` (`D24V25F5`, `5 V 2.5 A`, `38 V` max, `$11.95`) + **`Pololu #2809`** (`Mini Pushbutton Switch SV`, `4.5–40 V`, `< 10 µA` OFF, `$6.95`) + **`Pololu #4092`** (`D36V28F6`, `6 V 3.7 A`, `50 V` max, `$14.95`) + **`DFRobot DFR0457`** (Fan N-FET ONLY, `$4.90`) + `TB-1510` 10-pos & `TB-1506` 6-pos barrier strips + busbar + `2× Wago 221-412` + `220 Ω` & **`100 kΩ`** resistors (`$7.75`) | **`$46.50`** | **Zero relays!** Wire `#2809 CTRL → GPIO 5` + external **`100 kΩ` pull-down to Star GND** (leave `ON/OFF` open) = **true hardware fail-safe OFF** on reset/brownout! `DFR0457` is for 2-wire fan ONLY. `~15` through-hole solder pins on Pololu headers. |
| **9** | **Servo, Full-5V Fan & Reed** | `DS3218MG` 20.5 kg·cm IP66 servo + Al horn (`$16`) + **`Sunon MF30070V3-1000U-A99`** (`5 V`, `0.32 W`, `15.5 dBA`, `$6.50`; alt `Noctua NF-A4x10 5V` `$14.95`) + IP67 reed switch (`Littelfuse 59140-010`) + **`4×2 mm` epoxy N35 magnet** (`$4.50`) | **`$27.00`** | Fan runs at **full `5.0 V`** (zero series resistor stall risk!). `4×2 mm` N35 magnet opens reliably at `≥ 1.5–2.0 mm` rim lift. |
| **10** | **Box 2 (Chamber-Side IP65 Electronics Pod)** | White/light-gray IP65 box (`~150×110×70 mm`, `$12`) + `4× PG7` & `1× PG9` bottom glands + `M12 IP68 ePTFE` breather + `20 g` silica gel (`$8.50`) | **`$20.50`** | Houses ALL active electronics safely outside the `95–100% RH` condensing dome! |
| **11** | **Chamber Shell, Collar, Foil, EPDM Bulb & 3D Prints** | 8" (`US_8IN_SCH40`/`SDR35`) or `DN200` white PVC pipe (`15–18 cm` collar), `3 mm` PE/EPDM foam + **HVAC 3M `425` acrylic aluminum foil tape**, **`6–8 mm` hollow EPDM D-bulb seal**, `3 mm` collar-ring EPDM strip + 316SS hose clamp, `150 mm × 4 mm ID` PTFE tube + **`400–600 µm` 316SS mesh**, ~250 g ASA/PETG prints ([`flux_chamber_lid.scad`](enclosure/flux_chamber_lid.scad)) | **`$24.00`** | Add `$45–$100` if outsourcing 3D prints (all parts fit `≤ 240 × 240 mm` beds). Strictly ZERO silicone! |
| **12** | **Fuses, Cables, Ferrules, Conformal Coat & 316SS Hardware** | `2×` inline ATC fuse holders + `10 A`/`3 A` fuses (`$5`) + `5 m` `16 AWG` UV 2-wire cable + `20/18 AWG` tinned wire + F1/F2 battery spades + bootlace ferrules/fork spades + adhesive heat-shrink (`$12`) + **`MG Chemicals 419D` silicone-free acrylic conformal coat** (`$16`) + **`6×75 mm` 316SS keyed hinge shaft**, PTFE bushings, M4 heat-set brass inserts, M3/M4/M6 316SS fasteners, silicone-free epoxy, EPDM grommets (`$6`) | **`$39.00`** | **CRITICAL:** Brush-coat Box 2 PCBs with `419D` (masking jacks/SD slot/sensors); NEVER coat gas sensors or use silicone `422C`! |
| | **Core $\text{CO}_2$ Chamber Total (Single Unit)** | **Complete Hardware-Ready Automated $\text{CO}_2$ Core (Add Wall Brick `$16` or Solar Kit + Box 1 below)** | **`$297.60`**<br>*(`$282.15` DevKitC)* | *(Batch of 5 amortizes shared consumables by `~$35/unit` → `~$247–$263/unit`)* |

### 2.2 Optional Modules (Wetland $\text{CH}_4$ & Upgraded Floating Collar)
- **Optional $\text{CH}_4$ Wetland / Compost Module (`+$48.50`, Requires Light Through-Hole Soldering):** `Adafruit ADS1115` STEMMA QT (`PID 1085`, `0x48`, `VDD = 3.3 V ONLY`, `$14.95`) + genuine **`Figaro TGS2611-E00`** *(strictly `-E00` charcoal-filtered, NEVER `-C00`!*, `$24.00`) + **`4× 4.99 kΩ ±0.1%` axial metal-film resistors (`TE YR1B4K99CC`)** + `2× 100 nF 50 V X7R` caps + `100 Ω` ferrite bead + TO-5 4-pin socket + `30×50 mm` perfboard + `1× PID 4210` + `25 cm` shielded 4-wire cable + `PG7` gland + 316SS baffled apex pocket (`$9.55`).
  - *Scope Honesty:* Estimated pre-bench MDF is **`~15–30+ mg C m⁻² d⁻¹`** (`|ΔCH₄| ≥ 3 ppm`)—suitable for wetlands, peatlands, compost, and ebullition hotspots, **NOT** trace upland soil CH₄ uptake (`−1 to +2 mg C m⁻² d⁻¹`). Firmware flags `FLUX_QA_TGS_WARMUP` for the first 24 h post-boot.
- **Upgraded Floating Wetland Collar Kit (`+$35–$45`):** **`OD 520 mm × ID 220 mm × 90 mm`** closed-cell EVA float + 4-quadrant rigid ASA/HDPE clamp rings (`z ≤ 0`) + `150 mm` thin-wall PVC/HDPE skirt w/ `cm` waterline gauge + **`600–800 g` 316SS bottom ballast ring** + `4×` M6 316SS quick-pins + bolt-on `180°` Box 2 counterweight plate + foam umbilical floats + shore tether.

### 2.3 Required Bench Tools & Shop/Field Materials (Disclosed Upfront)
- **Bench & Electronics Tools:** Temperature-controlled soldering iron (`350 °C`) + `0.8 mm` rosin-core solder (`~15–43` large through-hole pins; zero SMD) · Wire strippers (`28–14 AWG`) & flush cutters · **Bootlace ferrule & insulated spade crimper (`26–10 AWG`)** · `2.5 mm` flathead, `#1/#2` Phillips screwdrivers, `2.0 / 2.5 mm` hex keys · **Digital multimeter** (mandatory pre-power voltage check: `5.00 V` Rail A, `6.00 V` Rail B, `≤ 2.50 V` on `AIN0/AIN1`) · Drill + `4–22 mm` step drill bit + heat gun (for adhesive heat-shrink) · USB-C **data** cable · Access to a `≥ 240 × 240 mm` FDM 3D printer (or local print service).
- **Shop Consumables & Prep Materials:** `90–99%` **isopropyl alcohol (IPA)** + lint-free swabs/wipes (degrease Box 2 PCBs before brushing `MG 419D`) · **Painter's or Kapton masking tape** (strictly silicone-free — masks STEMMA QT jacks, USB-C, SD slot & headers during `419D` coating) · **`220–400` grit wet/dry sandpaper** (smooths printed collar top `28 mm` Z-seam for airtight radial EPDM seating) · *Optional:* PVC cutter/hacksaw + coarse file *(only needed if cutting bulk 8" pipe — skip if buying a pre-cut `6"` stub or printing `soil_collar_printable`)*. *(Wire, ferrules, adhesive heat-shrink, `3M 425` foil, `MG 419D`, silicone-free epoxy & ASA/PETG filament are itemized in BOM Slots 11–12.)*
- **Field Installation Materials:** **Ruler or tape measure** (measure `collar_height_cm` from soil/water to collar top rim before fitting `collar_ring`) · **Narrow garden trowel / soil knife** + **flat wooden push-block** (`2×6` or plywood square — mandatory for non-destructive 3D-printed collar insertion; never hammer printed rims!) · **2–4 concrete pavers/bricks + ground stake/post** (`15–30 cm` elevation) to mount the rainproof solar panel and keep Box 1 above puddles on dry ground.

---

## 3. Electrical Architecture, Unified Pinout, `TGS2611-E00` Schematic & Solar Kits

### 3.1 Exact Unified GPIO Pinout & I²C Pull-Up Verification (Proved in Lean 4 F7.1 & F7.5)
| Function | `Feather ESP32-S3 (PID 5477)` *(Primary Solar)* | `ESP32-S3-DevKitC-1` *(Budget Alt)* | Guard / Notes |
| :--- | :--- | :--- | :--- |
| **`+5.00 V` Input** | **`USB` screw terminal** *(PID 2926 — NEVER `BAT`/`3V`!)* | **`5V` screw terminal** | Via labeled **`5V RUN — OPEN BEFORE PLUGGING USB-C`** `Wago 221-412` |
| **I²C `SDA` / `SCL`** | `GPIO 3` / `GPIO 4` *(built-in STEMMA QT)* | `GPIO 8` / `GPIO 9` *(via `PID 4209`)* | **CRITICAL: `PID 4209` Red wire → `3V3` ONLY! NEVER `5V`!** |
| **I²C Power Gate** | **`GPIO 21` (Rev C) & `GPIO 7` (Rev B) ALWAYS `HIGH`** | Always `3.3 V` | `neopixel_power_pin = -1` (never gate shared STEMMA QT LDO!) |
| **Rail B `CTRL`** | `GPIO 5` (`D5`) | `GPIO 5` | **`Pololu #2809 CTRL`** + **`100 kΩ` pull-down to GND** (leave `ON/OFF` open → hardware fail-safe OFF!) |
| **Servo `PWM`** | `GPIO 18` (`A0`) | `GPIO 4` | `50 Hz`, **`220 Ω`** inline series resistor |
| **Mixing Fan `EN`** | `GPIO 9` (`D9`) | `GPIO 7` | `DFR0457 D` (`HIGH = ON`, `LOW = OFF`, 2-wire fan ONLY) |
| **Reed Seal Switch** | `GPIO 14` (`A4`) | `GPIO 14` | `INPUT_PULLUP` (`LOW = SEALED`); `4×2 mm` N35 magnet |
| **MicroSD SPI** | **`CS=D10(10), SCK=SCK(36), MOSI=MO(35), MISO=MI(37)`** | `CS=10, MOSI=11, SCK=12, MISO=13` | `Adafruit PID 4682` (`3.3 V` passive; avoids Feather `D13 LED_BUILTIN`!) |

- **I²C Sink Current (Lean 4 F7.1 & F7.5):** 5 STEMMA QT breakouts (`SCD-41` 1×10k, `SHT45` 2×10k, `BMP580` 2×10k, `DS3231` 1×10k, `ADS1115` 1×10k = `7 × 10 kΩ`) yield `I_OL = 2.03 mA` on `DevKitC-1`; with `Feather ESP32-S3`'s onboard `5.1 kΩ`, `R_eq = 1116.0 Ω → I_OL = 2.60 mA < 2.61 mA < 3.00 mA` (**PASS — 13% margin**). **NEVER attach an unmodified SparkFun Qwiic `2.2 kΩ` board** (`I_OL = 3.93 mA > 3.00 mA` FAIL unless rear jumper is cut).
- **CPU Frequency & Power Sleep (`main.cpp`):** Firmware explicitly calls `setCpuFrequencyMhz(80)` in `setup()` (works natively in Arduino-ESP32 without `CONFIG_PM_ENABLE`), logs `esp_pm_configure()` status, and enters true `esp_light_sleep_start()` in `kIdleOpen` when BLE is disabled and USB is unplugged (`< 2 mA`).

### 3.2 Unambiguous 2-Box Architecture, Barrier-Strip Star Ground & `TGS2611-E00` Schematic

![Box 2 Dry Pod exact color-coded wiring schematic showing TB-1506 +12V, Pololu #2809 CTRL + 100k fail-safe OFF, single inline Wago 221-412 5V RUN disconnect to Feather USB terminal, STEMMA QT chain, and TB-1510 Star Ground](docs/images/wago_lever_nut_wiring.jpg)

1. **Box 1 — Shore Power Box (`≥ 2.0–3.0 m` poleward & downwind, tucked under tilted panel on pavers):** Contains **ONLY** Battery + **`10 A` ATC fuse (`≤ 10 cm` from `+`)** + Solar Controller + **`3 A` ATC fuse on `LOAD+`**. Outputs **ONLY ONE cable**: `3–5 m` of 2-conductor `16 AWG` outdoor UV `12 V` cable (`≤ 0.26 V` drop at `2.0 A` peak).
2. **Box 2 — Chamber-Side IP65 Dry Electronics Pod (`~150×110×70 mm`, mounted on collar exterior / floating counterweight):** Contains `TB-1510` Star GND (BLACK wires ONLY, 1 crimped wire/screw) + `TB-1506` (`+12 V`) + `5V RUN — OPEN BEFORE PLUGGING USB-C` `Wago 221-412` + `Pololu #2850` (Rail A) + `Pololu #2809` (`CTRL + 100 kΩ`) + `Pololu #4092` (Rail B) + MCU + `DS3231` + `MicroSD PID 4682` + `DFR0457` + (optional) `ADS1115` + `TGS2611` perfboard. All Box 2 PCBs brush-coated with **`MG Chemicals 419D`** (silicone-free acrylic). Short `≤ 25–30 cm` leads pass through bottom PG7 glands into the dome via EPDM grommets.
3. **USB-C Back-Feed & Feather `USB` Pin Rule:** **NEVER use a "$4 USB-C blocker"** (cheap blockers cut `D+/D−` or break USB-C `CC` enumeration!). Connect Rail A `+5.00 V` through the labeled **`5V RUN — OPEN BEFORE PLUGGING USB-C`** `Wago 221-412` lever to the **`USB`** screw terminal on `Feather PID 2926` (**NEVER `BAT` or `3V`!**) or `5V` on `DevKitC-1`, and ALWAYS flip it open before plugging USB (on `DevKitC-1`, plug into the **`UART`** USB-C port!).

#### Exact `TGS2611-E00` 2:1 Tapped Divider Schematic (Dual Single-Ended Ratiometric — Proved Safe in Lean 4 F7.5)
```text
Rail A +5.00 V (Box 2 +5V Bus) ─► [FB1: 100 Ω Ferrite] ─┬─ [C1: 100 nF X7R] ─► GND
                                                        ├─► TGS2611 Pin 4 (H+)   |  Pin 1 (H−) ─► Star GND
                                                        ├─► TGS2611 Pin 3 (S+)   |  Pin 2 (S−) ─► [R1: 4.99k 0.1%] ─┬─► ADS1115 AIN0 (≤2.50 V; ≤2.625 V @ 5.25 V!)
                                                        │                                                            ├─ [C2: 100 nF] ─► GND
                                                        │                                                            └─ [R2: 4.99k 0.1%] ─► Star GND
                                                        └─► [R3: 4.99k 0.1%] ─┬─► ADS1115 AIN1 (V_C / 2 ≈ 2.50 V)
                                                                              └─ [R4: 4.99k 0.1%] ─► Star GND
ADS1115 (PID 1085, VDD = 3.3 V ONLY via STEMMA QT, ADDR = GND [0x48]):
  Dual single-ended readout (AIN0-GND, AIN1-GND) -> R_L = 9,980 Ω -> R_S = R_L · (V_AIN1 / V_AIN0 - 1)
```

### 3.3 Verified Regional Power & Solar Kits (Rev 2 — Exact Loads & Autonomy Proved in Lean 4 F7.5)

> **Real-World MCU Idle Accounting:** Every load below includes `48 closures/day`, `85%` buck efficiency, `0.864 Wh/d` Rail A idle, `0.706 Wh/d` servo moves, full-`5 V` `Sunon MF30070V3` fan, `24/7` `TGS2611` heater (`8.75 Wh/d` in CH₄ mode), AND real MCU idle (`Feather S3`: `8.21 Wh/d` CO₂ / `20.21 Wh/d` CO₂+CH₄; `DevKitC-1`: `10.89 Wh/d` CO₂ / `22.89 Wh/d` CO₂+CH₄). **Wall Brick (`$16`, UL `12 V 3–5 A`, e.g., `Adafruit PID 352`)** powers bench/backyard runs continuously (never use a 5 V USB power bank!).

| Regional Solar Kit *(Includes Box 1 IP65 + Glands + Breather + Silica + Mount)* | Panel & Controller (`Idle`, `Derate`) | Battery (`Usable Wh`) | Est. Kit Cost | Load (`Feather` / `DevKitC`) | Harvest `@ 1.0` / `@ 1.5 PSH` | Zero-Sun Autonomy *(Lean 4 F7.5)* |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Tier G1: Global South (`CO₂-Only`)** | **`30 W`** + `Renogy Wanderer 10 A` (`2.88 Wh/d`, `0.50` PWM) | `12 V 7 Ah` AGM (`42.0 Wh` @ 50% DoD) *(or `12 Ah` = `72 Wh`)* | **`$106`** *(`$114` w/ 12 Ah)* | **`11.09`** / `13.77 Wh/d` | **`15.00`** / **`22.50 Wh/d`** | **`3.79 d`** (`6.50 d` @ 12 Ah) Feather · `3.05 d` (`5.23 d`) DevKitC |
| **Tier G2: Global South (`CO₂+CH₄`)** | **`50 W`** *(`60 W` w/ DevKitC @ 1.0 PSH)* + `Renogy Wanderer 10 A` | `12 V 18 Ah` AGM (`108.0 Wh` @ 50% DoD) *(or `12 Ah` LFP = `122.88 Wh`)* | **`$146`** *(`$154` LFP; `+$10` 60 W)* | **`23.09`** / `25.77 Wh/d` | **`25.00`** / `37.50` *(`60 W`: `30.00`)* | **`4.68 d`** (`5.32 d` LFP) Feather · `4.19 d` (`4.77 d`) DevKitC |
| **Tier W1: Plug-and-Play (`CO₂+CH₄`)** | **`50 W`** + `Victron SmartSolar 75/10` (`7.20 Wh/d`, `0.65` MPPT, `75 V`) | `12.8 V 20 Ah` LiFePO₄ (`204.80 Wh` @ 80% DoD) *(or `12 Ah` = `122.88 Wh`)* | **`$218`** *(`$202` w/ 12 Ah)* | **`27.41`** / `30.09 Wh/d` | **`32.50`** / **`48.75 Wh/d`** | **`7.47 d`** (`4.48 d` @ 12 Ah) Feather · `6.81 d` DevKitC *(5–8+ yr life >0 °C)* |
| **Tier C1: Sub-Zero Cold AGM (`< 0 °C`)** | **`50 W`** (`lat+15°` snow tilt) + `Victron SmartSolar 75/10` | `12 V 20 Ah` AGM (`72.0 Wh` usable @ `-20 °C`, `-40%` cold derated) | **`$202`** *(`$231` w/ 35 Ah)* | **`15.41`** (`CO₂`) / **`27.41`** (`CH₄`) | **`32.50`** / **`48.75 Wh/d`** | **`4.67 d`** (`CO₂`) / **`2.63 d`** (`CH₄`) @ `-20 °C` *(`8.18 d`/`4.60 d` @ 35 Ah)* |

- **Mandatory Solar Commissioning / Shutdown Order:** **Connect:** `1) Battery FIRST` (`10 A` fuse, verify `12 V` & `AGM`/`LiFePO₄` preset) → `2) Solar Panel (PV)` → `3) Chamber Load LAST` (`3 A` fuse). **Disconnect:** Exact reverse (`3 A` Load → `PV` → `10 A` Battery). Disconnecting battery with live PV can damage `Renogy Wanderer 10 A` and expose loads to `25.23 V` cold `V_oc` (`-0.35%/°C` at `-20 °C`).

> [!CAUTION]
> **CRITICAL ENVIRONMENTAL, $\text{H}_2$ SENSOR-INTEGRITY & FLOATING-RAFT RULES**
> 1. **Wetland Lead-Acid Containment & Certified Recycling:** An AGM SLA battery holds `~2.5–6 kg` of toxic lead and sulfuric acid. **NEVER mount any battery or solar panel on the floating wetland EVA collar.** Keep Box 1 on dry upland shore above flood/high-tide stage (feeding `12 V` via floating `16 AWG` umbilical) and **return every spent battery to a certified recycler**.
> 2. **Vented SLA Enclosure `≥ 2.0 m` DOWNWIND (`TGS2611-E00` $\text{H}_2$ Protection!):** Fit Box 1 with a **top-sidewall M12 IP68 hydrophobic `ePTFE` breather plug**, a **`2 mm` mesh bottom drain weep hole**, and a `50 g` silica-gel pack; site Box 1 **`≥ 2.0–3.0 m` poleward and DOWNWIND** of the chamber & Xu baffle so charging $\text{H}_2$ never causes phantom midday $\text{CH}_4$ spikes.
> 3. **NEVER Charge Standard `LiFePO₄` Below `0 °C` (`32 °F`):** Use Tier C1 AGM SLA (or certified low-temp-cutoff / self-heating `LiFePO₄`) below freezing.

### 3.4 Outdoor Dry-Ground Mounting & Weather Limits

![Outdoor dry-ground solar panel and IP65 weatherproof battery enclosure with 5 cm bottom-entry drip loop](docs/images/solar_enclosure_drip_loop.jpg)

- **Solar Panel (Weatherproof — Sits Directly in Rain & Sun):** Stake the rigid `30–60 W` monocrystalline panel `15–30 cm` above ground facing the equator at latitude tilt (`latitude + 15°` / `55–65°` for snow shedding).
- **Box 1 (Shore Power Box):** Tuck white IP65 box directly underneath the tilted panel on garden pavers (`15–25 cm` above puddles), bottom-entry PG9/PG11 glands + **`5 cm` downward drip loops**, top-sidewall M12 `ePTFE` breather, `2 mm` mesh weep hole, `50 g` silica gel, and `1/4"` split loom on ground cables where rodents exist.
- **Weather Envelope:**
  - **Rain:** Rated for **dry weather & light showers** (park lid closed during heavy rainstorms; v2 mouth-down horizontal-swing 4-bar arm planned for continuous monsoon sites).
  - **Snow & Sub-Zero (`< 0 °C`):** Tier C1 AGM only; 3-season lid limit (firmware `4.0 s` stall cutoff protects servo if ice welds lid); cold `V_oc = 25.23 V` at `-20 °C` (`> 24 V` margin on `Pololu #4092`, `> 14.7 V` on `Pololu #2809`).
  - **Coastal Salt Spray & Rainforest Understory:** 316SS hardware + `MG Chemicals 419D` acrylic coat on Box 2 PCBs; closed rainforest floor (`1–5%` open sun) requires pole-mounting in a canopy gap or battery-swap campaigns.

| Maintenance Interval | Est. Time | Field Checklist |
| :--- | :---: | :--- |
| **Every 2–4 Weeks** *(Walk-By Sync)* | **5–10 min** | • Walk-by BLE sync on Android app (post-Alpha); check battery %, QA Grade A/B rate, reed errors, `REJECTED_HUMIDITY_CONFOUND`.<br>• Wipe solar panel glass; brush debris off hollow EPDM D-bulb; check `60 mm` Xu baffle `400–600 µm` perimeter mesh; trim grass inside collar. |
| **Every 3 Months** *(Quarterly)* | **15–20 min** | • Dry/replace silica-gel packs in Box 1 (`50 g`) & Box 2 (`20 g`); verify `ePTFE` breathers & `2 mm` weep hole.<br>• Inspect servo horn, Oldham coupler, PTFE hinge bushings, bottom glands, open-air `SCD-41` (`~420–440 ppm`), `TGS2611` baseline & SD free space; freshwater-wipe coastal units. |
| **Every 6–12 Months** *(Annual)* | **30–45 min** | • Replace hollow EPDM D-bulb if flattened/cracked (silicone-free); patch 3M `425` aluminum foil tape.<br>• Recycle & replace **AGM SLA every 1–2 yr** (tropics) / **2–3 yr** (temperate); **`LiFePO₄` lasts 5–8+ yr** if never charged `< 0 °C`.<br>• Every **2–3 yr**, replace `TGS2611-E00` in high-VOC sites and run fresh-air/co-location check on `SCD-41`. |

---

## 4. Three-Weekend Field Validation Protocol (Rev 2)

| Weekend | Site & Experiment | Expected $\text{CO}_2$ Flux ($\mu\mathrm{mol}\,\mathrm{m}^{-2}\,\mathrm{s}^{-1}$) | Expected $\text{CH}_4$ Flux ($\mathrm{mg\,C}\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$) | Scientific Pass Criterion |
| :---: | :--- | :---: | :---: | :--- |
| **1** | **Dry vs. Watered Soil ("Birch Effect")** — Backyard/lawn, 2 collars (`5–10 cm` deep) installed `≥24 h` prior; water Collar B (`1.5 L`) 1–2 h pre-run | **Dry:** `0.5–2.5`<br>**Watered:** `3.0–9.0` | `-1 to +2` *(below TGS2611 MDF)* | $R^2 \ge 0.96$, $|\Delta T| < 1.5^\circ\mathrm{C}$, clean **`2–4×` wet/dry $\text{CO}_2$ jump**, zero false $\text{CH}_4$ positives (`GRADE_A_NEAR_ZERO`) |
| **2** | **Mature Moist Compost / Mulch (`20–30 °C` Near-Ambient)** — Avoid steaming thermophilic piles (`>35 °C`) that saturate headspace to `100% RH`; 10–12 min closure w/ early-stop enabled | **`10–45`** *(concave HMR curvature)* | **`30–500+`** (`+3–40+ ppm`) | Validates **HMR non-linear curve fit**, early-stop guard, `T - T_d > 0.8 °C`, and `TGS2611-E00` $\text{CH}_4$ ramp + $x_{\text{H}_2\text{O}}$ compensation |
| **3** | **Salinity–Methane Contrast (Floating Ring)** — High-salinity estuary (`25–30 ppt`) vs. freshwater marsh (`<5 ppt`)<br>*(Backyard Permit-Free Twin-Tub Option: two dark sun-warmed tubs with `50%` iron-rich mineral soil + `50%` organic compost/chopped grass inoculated with `0.5–1 L` anoxic black pond/ditch mud, held `≥ 20–25 °C` for `2–3 wk` or `4–6 wk` if `< 18 °C` — Tub A rainwater vs. Tub B `25–30 ppt` marine aquarium salt mix w/ natural sulfate!)* | **Saline:** `-1.0 to +3.0`<br>**Fresh:** `+1.0 to +8.0` | **Saline:** `1–15` *(sulfate-inhibited!)*<br>**Fresh:** **`50–350+`** | Reproduces classic **sulfate-inhibition salinity gradient** (`Fresh ≫ Saline`) and cleanly separates live **`EBULLITION_EVENT`** bubble steps from smooth $\text{CO}_2$ |

> [!IMPORTANT]
> **Public Park & Wetland Research Permits:** Verify local park and wildlife-agency permit rules before deploying floating chambers or inserting collars on public land. Never cut vegetation, disturb wildlife habitat, or leave unpermitted gear unattended.

---

## 5. Multi-Unit Field Proof Gate (Before Public v1.0 Release)

Keep **`ALPHA — Pre-Bench Specification`** intact until **at least 2–3 physical units** complete these milestones and **100% of raw validation logs — unfiltered, including failures, stalls, drift, and `REJECTED_HUMIDITY_CONFOUND` rates (zero cherry-picking)** — are committed under `hardware/gaia-flux-chamber-v1/validation/`:

1. **Mechanical, Solar & Charge-Swing Stability (`≥ 72 h` / `144` closures/unit):** Zero reed false opens, reed bench-verified open at `≥ 1.5–2.0 mm` lift, zero unobstructed servo stalls, `< 10 µA` verified Rail B idle draw, net-positive solar recharge on Tier G1/G2/W1/C1, and `|ΔV_c| ≤ 0.03 V` across `12.2 V ↔ 13.8–14.4 V` solar swing.
2. **Homogeneous Side-by-Side Replicate Precision (2–3 Units, `≥ 24 h`):** Publish raw 5 s CSVs & inter-chamber CV% (target `CO₂ CV ≤ 15%`).
3. **Acoustic, Thermal & Physical BLE Check:** Publish `FANTEST` serial logs (`std_off` vs. `std_on`), midday `|ΔT| ≤ 1.5 °C` with 3M `425` foil wrap, and physical ESP32-S3 ↔ physical Android BLE sync test.
4. **Reference Inter-Comparison (Required for `Reference-Validated Release`):** Co-locate beside a calibrated university/agency LI-COR (`LI-8100A`/`LI-7810`), Picarro CRDS, or certified gas-syringe GC and publish unfiltered Bland–Altman bias & empirical `TGS2611-E00` MDF. *(Gates 1–3 + 5 without Gate 4 graduate strictly to **`Field-Tested Replicate Prototype`**, NOT `Reference-Validated`!)*
5. **Tagged Reproducible Firmware Release (`sensor-v1.0.0`):** Signed git tag publishing double-build-verified factory binaries, `SHA256SUMS.txt`, SLSA Level 3 Sigstore attestations, and exported STLs from `flux_chamber_lid.scad`.
