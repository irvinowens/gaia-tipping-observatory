# GAIA Open Flux Chamber v1 (Rev 2.1) — Illustrated IKEA · LEGO · Heathkit Assembly Manual

> **Visual-First, Zero-Mistake Build Guide** covering all three hardware variants:
> - **`[ALL]`** Shared Core Steps (**Soil CO₂ Core** · **Soil CO₂ + CH₄** · **Wetland Floating CO₂ + CH₄**)
> - **`[SOIL]`** Soil Collar Installation (**Soil CO₂ Core** & **Soil CO₂ + CH₄**)
> - **`[+CH₄]`** Methane Add-On (**Soil CO₂ + CH₄** & **Wetland Floating CO₂ + CH₄**)
> - **`[WETLAND]`** Floating Wetland Raft & Zero-Load Mooring (**Wetland Floating CO₂ + CH₄** only)

Each step follows the **IKEA BILLY** (visual-first exploded plates + ❌ DON'T / ✅ DO cues), **LEGO** (parts-for-this-step tray), and **Heathkit** (mandatory Go/No-Go multimeter & mechanical checkboxes) methodology.

---

## Step 00 `[ALL]` — Inventory-First Bench Laydown & Physical Dimension Check
*Time: ~10 min · Tools: Ruler / Caliper + Work Gloves + Tin Snips*

![Plate 0 — Inventory-First Bench Laydown & Dimension Check](docs/images/manual/step0_inventory_check.jpg)

**Parts for This Step:** `1×` 4×2 mm N35 magnet · `1×` FLAT 3 mm EPDM foam sheet · `1×` 1/2" stainless hose-clamp strap kit · `1×` DS3218MG 180° servo · `1×` 316SS M3/M4 + nylon locknuts · `1×` Solar Box 1 (≥300×300 mm)

- **❌ DON'T:** Start gluing or drilling if you received a `6×2 mm` magnet, round foam cord, `270°`/`360°` servo, plain hex nuts, a tiny `4"×4"` Box 1, or **ANY** silicone gaskets/caulk *(silicone fumes permanently poison the gas sensors!)*.
- **✅ DO:** Verify all 6 dimensions on your bench first, pre-cut `~31 in (780 mm)` of `1/2"` stainless strap for `US_8IN_SCH40` (`~760 mm` SDR-35; `~725 mm` EU DN200) wearing work gloves *(clamps `collar_ring` onto your soil collar or wetland skirt)*, and clear all silicone products off the bench.

**Step-by-Step Actions:**
1. Measure the disc magnet: exact `4 mm` diameter × `2 mm` thick (drops cleanly into the `4.3 mm` pocket in `lid_magnet_ear`).
2. Confirm your insulation & gasket foam is **FLAT `3 mm` closed-cell EPDM sheet** (not round cord) and your lid seal is hollow `6–8 mm` EPDM D-bulb — strictly **ZERO silicone** anywhere.
3. Wearing work gloves, cut `~31 in (780 mm)` of `1/2"` stainless hose-clamp strap for `US_8IN_SCH40` (`~760 mm` SDR-35; `~725 mm` EU DN200) and attach one worm fastener.
4. Confirm the `DS3218MG` servo label says **`180°`** (never `270°`/`360°`), your 316SS kit includes blue nylon-insert locknuts, and Solar Box 1 is `≥280×190×130 mm` (compact CO₂-only solar kit) or `≥300×300×150 mm` (full solar / CH₄ / wetland kit).

**Heathkit Go/No-Go Gate:**
- [ ] Magnet measures `4×2 mm` (drops cleanly into `lid_magnet_ear` recess)
- [ ] EPDM sheet is flat `3 mm` + hollow `6–8 mm` D-bulb seal confirmed **ZERO silicone**
- [ ] Servo label says **`180°`**, clamp strap cut to `~31" (780 mm)`, Box 1 fits battery + solar controller

---

## Step 01 `[SOIL]` — Soil Collar Insertion & Airtight Collar-Ring Clamp
*Skip to Step 02 if building `[WETLAND]` · Time: ~20 min · Tools: Narrow Trowel + Flat Wood Push-Block + Screwdriver*

![Plate 1 — Soil Collar Insertion & Airtight Collar-Ring Clamp](docs/images/manual/step1_collar_seal.jpg)

**Parts for This Step:** `1×` 8" PVC collar (or `soil_collar_printable`) · `1×` 3D-printed `collar_ring` · `1×` flat `3×6 mm` EPDM strip · `1×` DIY `1/2"` SS clamp (`~31"`)

- **❌ DON'T:** Hammer directly onto the collar rim, bevel the inside edge, measure `collar_height_cm` AFTER slipping `collar_ring` on (`−13–16%` volume error!), or crank the clamp with a socket wrench.
- **✅ DO:** Pre-slit the soil with a trowel, press straight down through a flat wooden `2×6` push-block, measure soil-to-bare-top-rim at 4 cardinal points, and tighten the clamp screwdriver-snug + `1/4` turn.

**Step-by-Step Actions:**
1. Match your pipe standard (`US_8IN_SCH40`, `US_8IN_SDR35`, or `EU_DN200_SN4`) across CAD and firmware. File a `30–45°` bevel on the **OUTSIDE** bottom edge of your `15–18 cm` PVC stub (or wet-sand the top `28 mm` of optional `soil_collar_printable` with `220–400` grit).
2. Pre-slit a circle in the soil (`5 cm` deep in clay/turf; `8–10 cm` in loam/compost), press straight down using a flat wooden push-block, and let the soil settle `≥ 24 h` before logging.
3. Measure `collar_height_cm` from soil surface to the **BARE PVC TOP RIM** at N/E/S/W and record the average **BEFORE** fitting `collar_ring`.
4. Press the flat `3×6 mm` EPDM strip into `collar_ring`'s inner groove (butt-joint, zero overlap), drop `collar_ring` onto the pipe until it stops at the internal `28 mm` lip, and tighten the `1/2"` stainless strap in the **recessed middle strap channel on `collar_ring`** snug + `1/4` turn.

**Heathkit Go/No-Go Gate:**
- [ ] Recorded 4-point average `collar_height_cm` to the **BARE collar top rim** (insert `≥ 24 h` prior)
- [ ] Flat `3 mm` EPDM strip seated cleanly in `collar_ring` inner groove (zero rolling or gaps)
- [ ] `1/2"` SS clamp sits inside the recessed middle channel, screwdriver-snug + `1/4` turn

---

## Step 02 `[ALL]` — Foil-Wrapped Dome, Keyed Hinge Shaft, `180°` Servo & Reed Lift Check
*Time: ~35 min · Tools: Soldering Iron (Heat-Set Inserts) + Hex Keys + Digital Multimeter*

![Plate 2 — Foil-Wrapped Dome, Keyed Hinge Shaft, 180-Degree Servo & Reed Lift Check](docs/images/manual/step2_dome_hinge_reed.jpg)

**Parts for This Step:** `1×` printed `lid_dome`, `collar_ring` & arms · `6×` M4 brass heat-set inserts · `3M 425/3340` foil + hollow D-bulb · `1×` `6×80 mm` shaft + PTFE bushings · `1×` `DS3218MG 180°` + reed + `4×2 mm` magnet

- **❌ DON'T:** Leave bare plastic unfoiled (`+5–15 °C` solar heating), let the `6×80 mm` shaft stick out into the servo side, force the servo arm on before centering it, or hook the manual front storm-park latch during automated logging!
- **✅ DO:** Seat blind M4 brass inserts flush, wrap dome in `3 mm` flat EPDM + burnished `3M 425/3340` foil, keep the shaft servo-side end flush at the Oldham hub, leave the metal 25-tooth (`25T`) servo arm off until Step 8 (`TEST_CLOSE`) unless you have a servo tester, and verify reed trips **OPEN (no beep / "OL")** at `2.0 mm` rim lift.

**Step-by-Step Actions:**
1. Press `6×` M4 brass heat-set inserts flush into the blind dome pads (`230–250 °C` soldering tip), wrap the dome exterior in flat `3 mm` EPDM foam + `3M 425/3340` pure aluminum foil tape, and press the hollow `6–8 mm` EPDM D-bulb into `collar_ring`'s top groove (tiny drop of superglue on butt-joint, zero silicone).
2. Bolt `hinge_tower_bracket` onto the **hinge side (`+X`)** of `collar_ring` and `reed_latch_bracket` onto the opposite **front latch side (`−X`)** with M4 316SS + nylon locknuts. Bolt `lid_hinge_arm` and `lid_magnet_ear` to the dome inserts; pot the `4×2 mm` N35 magnet flush into `lid_magnet_ear` with silicone-free epoxy.
3. Slide the `6×80 mm` shaft from the **non-servo side (`−Y`)** through the cheek, `lid_hinge_arm`, center cheek, and `oldham_crank_disk` — keep the **servo-side (`+Y`)** end flush with the Oldham hub so any extra length sticks out the non-servo side away from the servo! Lock with M3 set-screws and hand-sweep `0°→110°` smoothly.
4. Bolt the `180° DS3218MG` servo onto the servo-side (`+Y`) plate. Center it to `0°` closed using a servo tester (`900 µs`) — **OR wait until Step 8 (`TEST_CLOSE`)** to press the metal 25-tooth (`25T`) servo arm with its M4 drive pin onto the shaft so you never strip the gears. Adjust reed switch height until your multimeter switches from `BEEP` (closed) to **no beep / `"OL"`** (open) with a `2.0 mm` shim under the front rim.

**Heathkit Go/No-Go Gate:**
- [ ] Dome fully wrapped in `3 mm` foam + `3M 425/3340` aluminum foil (zero silicone)
- [ ] Hand-sweep `0°→110°` smooth; `6×80 mm` shaft servo-side end sits flush at Oldham hub
- [ ] Multimeter continuity: `CLOSED (BEEP)` at `0 mm`; trips **`OPEN (no beep / "OL")`** with `2.0 mm` shim under front rim
- [ ] Manual front storm-park latch confirmed **UNHOOKED** for automated operation

---

## Step 03 `[ALL]` — Xu Anti-Venturi Vent Baffle & Dome Internal Sensors
*Time: ~20 min · Tools: Silicone-Free Epoxy + M2.5/M3 Drivers*

![Plate 3 — Xu Anti-Venturi Vent Baffle & Dome Internal Sensors](docs/images/manual/step3_xu_baffle_internals.jpg)

**Parts for This Step:** `2×` printed Xu baffle disks · `1×` `400–600 µm` (40-mesh) 316SS screen · `1×` `150 mm × 4 mm ID` PTFE tube · `1×` Sunon 5V fan + diffuser · `3×` `SCD-41`, `SHT45`, `BMP580`

- **❌ DON'T:** Tape fine `100–200 µm` mesh over a `4 mm` tube tip (one dew drop creates a `1,920 Pa` capillary plug!), leave a sagging U-loop water trap, or aim the mixing fan straight down at the soil.
- **✅ DO:** Wrap `400–600 µm` 316SS screen around the `60 mm × 10 mm` Xu baffle perimeter, slope the `150 mm` PTFE tube smoothly downward, and mount `SCD-41` & fan on dark EPDM grommets aiming tangentially along the dome wall.

**Step-by-Step Actions:**
1. Cut a `195×12 mm` strip of `400–600 µm` (40-mesh) 316SS wire screen, seat it inside `xu_vent_baffle_lower`'s retention lip, and glue `xu_vent_baffle_cap` onto the 3 pegs with silicone-free epoxy.
2. Push the `150 mm × 4 mm ID` PTFE tube into the baffle bottom socket and into `lid_dome`'s side vent port (`+Y`) in a smooth downward-draining slope (zero U-trap).
3. Mount the Sunon `5 V` `30×10 mm` fan onto `fan_diffuser` via EPDM grommets so airflow swirls gently along the curved dome wall (never down at the soil!).
4. Mount `SCD-41` (on EPDM grommets), `SHT45` (Adafruit `#6174` PTFE or `#5665` bench alt — never peel the white PTFE film!), and `BMP580` (port sideways/down) inside the dome; snap `100 mm` STEMMA QT jumpers and pass the `200 mm` Adafruit `#4401` lead + fan wires out the hinge-side `PG7` gland.

**Heathkit Go/No-Go Gate:**
- [ ] Xu baffle uses `400–600 µm` perimeter screen + smooth drainable PTFE tube (zero U-loop)
- [ ] Fan diffuser aims tangentially along dome wall; `SCD-41` & fan sit on EPDM grommets
- [ ] `SHT45` white PTFE membrane intact (`Adafruit #6174`) and `BMP580` port oriented sideways/down

---

## Step 04 `[ALL]` — Box 2 Dry Pod: Soldering, Dual-Rail Power, Star Ground & `MG 419D` Coat
*Time: ~45 min · Tools: Soldering Iron (`~15–43` Through-Hole Pins) + Ferrule Crimper + Step Drill*

![Plate 4 — Box 2 Dry Pod Soldering, Dual-Rail Power, Star Ground & MG 419D Masking](docs/images/manual/step4_box2_power_star.jpg)

**Parts for This Step:** `1×` IP65 Box 2 (`150×110×70 mm`) · `TB-1510` Star GND + `TB-1506` · `Pololu #2850`, `#2809`, `#4092` · `DFR0457` (Fan Only) + `100 kΩ` & `220 Ω` · `Wago 221-412` (`5V RUN`) · `MG 419D` acrylic + blue masking tape

- **❌ DON'T:** Wire `5.00 V` to Feather `BAT` or `3V` (destroys ESP32-S3!), wire the servo to the `DFR0457` fan switch (it is for the small 5 V fan only!), or use silicone `MG 422C` / coat any gas sensor.
- **✅ DO:** Crimp `1` BLACK ground ferrule per `TB-1510` screw, wire `5V RUN` Wago strictly to Feather **`USB`**, add external `100 kΩ` pull-down on `#2809 CTRL` (leave `ON/OFF` pin unconnected!), and brush `MG 419D` thinly over masked Box 2 PCBs (cure `24 h` away from sensors).

**Step-by-Step Actions:**
1. Drill `1× PG9` (`12 V` power in) + `4× PG7` glands (`1`: dome sensors/fan, `2`: servo, `3`: reed switch, `4`: CH₄ lead or rubber plug) through the **BOTTOM** face of Box 2, plus `1× M12` ePTFE breather on the upper sidewall. Solder header pins onto `Pololu #2850` (`5 V`), `#2809` (switch), `#4092` (`6 V`), and Feather `#5323` / Wing `#2926` (**do NOT plug Feather into Wing yet!**).
2. Install `TB-1510` Star Ground (**BLACK wires ONLY**, `1` crimped bootlace ferrule per screw) and `TB-1506` (`+12 V` bus). Tug-test every screw terminal.
3. Wire Rail A: `#2850 VOUT` (`5.00 V`) → labeled `Wago 221-412` (`"5V RUN — OPEN BEFORE PLUGGING USB-C"`) → Feather Wing **`USB`** screw terminal (NEVER `BAT` or `3V`!).
4. Wire Rail B & I/O: `+12 V` → `Pololu #2809 VIN` → `#2809 VOUT` → `#4092 VIN` → `#4092 VOUT` (`6.00 V`) → servo Red (`+`). Solder external **`100 kΩ` pull-down** from `#2809 CTRL` to Star GND (**leave `ON/OFF` pin unconnected!**), wire `CTRL → Feather D5 (GPIO 5)`, `SERVO_PWM` (via `220 Ω`) `→ Feather A0 (GPIO 18)`, `DFR0457` (small `5 V` fan ONLY) `→ Feather D9 (GPIO 9)`, and **Reed Switch `→ Feather A4 (GPIO 14)` + Star GND**.
5. Mask all screw terminals, Feather sockets, USB-C, SD slot, and STEMMA QT jacks with silicone-free blue painter's/Kapton tape. Brush a thin coat of `MG 419D` acrylic onto bare Box 2 power/Wing solder joints, peel tape while tacky, and **cure 24 h away from gas sensors**.

**Heathkit Go/No-Go Gate:**
- [ ] `TB-1510` Star Ground holds ONLY black wires (`1` crimped ferrule per screw; all pass tug-test)
- [ ] `Wago 221-412` (`5V RUN`) feeds Feather Wing **`USB`** terminal (verified NOT `BAT` or `3V`)
- [ ] External `100 kΩ` pull-down on `#2809 CTRL` (`ON/OFF` unconnected) + Reed Switch wired to `Feather A4` & Star GND
- [ ] `MG 419D` acrylic cured `24 h` away from sensors; zero silicone `422C` used anywhere

---

## Step 05 `[ALL]` — Heathkit Multimeter Stop-Gate, Feather MCU, MicroSD & STEMMA QT
*Time: ~20 min · Tools: Digital Multimeter (Mandatory BEFORE Plugging In Feather!)*

![Plate 5 — Heathkit Multimeter Stop-Gate, Feather MCU, MicroSD & STEMMA QT](docs/images/manual/step5_heathkit_multimeter_mcu.jpg)

**Parts for This Step:** `1×` `Feather ESP32-S3 (Adafruit #5323)` · `1×` `MicroSD #4682` + `32 GB` High Endurance SD (`FAT32`) · `1×` `DS3231` + `CR1220` (`+` UP) · `4×` STEMMA QT cables (`#4210`/`#4401`) · `1×` `20 g` orange silica + spare `220 Ω` test resistor

- **❌ DON'T:** Plug `Feather #5323` in before passing all voltage checks, plug USB-C while the Wago `5V RUN` lever is closed, or wire `MicroSD #4682` to `5V` (destroys the SD card!).
- **✅ DO:** Probe Rail A = `5.00 V` & Rail B = `0.00 V OFF / 6.00 V ON` with an empty socket first, flip Wago **OPEN (`0.00 V`)** before USB-C, wire `#4682` strictly to **`3V`** (`CS=D10/10, SCK=36, MOSI=35, MISO=37`), and seat `CR1220` `+` side UP.

**Step-by-Step Actions:**
1. With Feather **REMOVED** and sensors **UNPLUGGED**, power Box 2 with `12 V` (`3 A` fused). Probe Rail A (`#2850`) = `5.00 V ± 0.10 V`; probe Rail B (`#4092`) = `0.00 V` with `CTRL` open, and `6.00 V ± 0.15 V` when briefly tapping `+5 V` through a spare `220 Ω` (or `1 kΩ`) resistor to `#2809 CTRL`.
2. Flip the `Wago 221-412` (`5V RUN`) lever **OPEN** and confirm Feather Wing `USB` terminal reads `0.00 V`. Leave the lever **OPEN** while assembling and flashing firmware over USB-C.
3. Remove `12 V` power. Seat `Feather #5323` into `Terminal Wing #2926`. Wire `MicroSD #4682` strictly to **`3V`** (NEVER `5V`!), Star GND, and native SPI (`CS=D10(10), SCK=SCK(36), MOSI=MO(35), MISO=MI(37)`). Insert a **`FAT32`-formatted** `32 GB` High Endurance microSD card.
4. Install the `CR1220` coin cell (**`+` side UP!**) into `DS3231` inside Box 2, snap the STEMMA QT chain (`Feather → DS3231 → dome SCD-41 → SHT45 → BMP580`), and drop a `20 g` orange silica gel pack inside Box 2.

**Heathkit Go/No-Go Gate:**
- [ ] **NO MCU YET:** Rail A (`#2850`) verified `4.90–5.10 V` DC
- [ ] **NO MCU YET:** Rail B (`#4092`) verified `0.00 V` (`CTRL` open) & `5.85–6.15 V` (`CTRL` HIGH)
- [ ] `Wago 221-412` lever **OPEN** reads `0.00 V` at Feather Wing `USB` terminal before USB-C
- [ ] `MicroSD #4682` wired strictly to **`3V`** (`FAT32` card inserted) and `DS3231` `CR1220` installed `+` side UP

---

## Step 06 `[+CH₄]` — CH₄ Module: `TGS2611-E00` 2:1 Tapped Divider & Baffled Apex Pocket
*Soil CO₂ + CH₄ & Wetland Floating CO₂ + CH₄ ONLY · Time: ~30 min · Tools: Soldering Iron + Multimeter*

![Plate 6 — CH4 Module TGS2611-E00 Ohmmeter Check, 2:1 Divider & Baffled Apex Pocket](docs/images/manual/step6_ch4_tgs2611_divider.jpg)

**Parts for This Step:** `1×` `Figaro TGS2611-E00` (`-E00` ONLY!) · `4×` `4.99 kΩ ±0.1%` resistors · `2×` `100 nF` X7R + `100 Ω` ferrite · `1×` TO-5 socket + perfboard · `1×` `ADS1115 (Adafruit #1085, 3.3V)`

- **❌ DON'T:** Use `TGS2611-C00` (unfiltered!), wire Figaro's single `10 kΩ` datasheet circuit into `ADS1115` (`4.17 V` over-voltage!), or power `ADS1115` at `5 V` on an ESP32-S3 I²C bus.
- **✅ DO:** Verify `E00` etching and `59 Ω` heater pins (`1↔4`) with an ohmmeter, build the 4-resistor 2:1 tapped divider, confirm `AIN0 ≤ 2.50 V` & `AIN1 ≈ 2.50 V` with a multimeter, then plug in `3.3 V` `ADS1115`.

**Exact 2:1 Tapped Divider Schematic:**
```text
Rail A +5.00 V ─► [FB1: 100 Ω Ferrite] ─┬─ [C1: 100 nF X7R] ─► Star GND
                                        ├─► TGS2611 Pin 4 (H+)   |  Pin 1 (H−) ─► Star GND
                                        ├─► TGS2611 Pin 3 (S+)   |  Pin 2 (S−) ─► [R1: 4.99k 0.1%] ─┬─► ADS1115 AIN0 (≤2.50 V)
                                        │                                                            ├─ [C2: 100 nF] ─► Star GND
                                        │                                                            └─ [R2: 4.99k 0.1%] ─► Star GND
                                        └─► [R3: 4.99k 0.1%] ─┬─► ADS1115 AIN1 (V_C / 2 ≈ 2.50 V)
                                                              └─ [R4: 4.99k 0.1%] ─► Star GND
```

**Step-by-Step Actions:**
1. Confirm laser etching reads `TGS2611-E00` (charcoal-filtered). Use your ohmmeter on the bottom pins BEFORE soldering: Heater Pins `1↔4` read `59 Ω ± 6 Ω`; Sense Pins `2↔3` read `> 30 kΩ`.
2. Solder the `4× 4.99 kΩ ±0.1%` resistors, `2× 100 nF` caps, and `100 Ω` ferrite bead on perfboard per the schematic above (dedicated BLACK ground wire straight to `TB-1510` Star Ground).
3. Power Rail A (`5.00 V`) for 2 minutes with `ADS1115` **STILL UNPLUGGED**. Probe Heater (`Pin 4–1`) = `4.90–5.10 V`, `AIN1` = `2.50 V ± 0.05 V`, and `AIN0 ≤ 2.50 V` (typically `0.10–1.50 V` in clean air).
4. Power OFF, snap `ADS1115` (`Adafruit #1085`, default I²C address `0x48` out of the box — no jumper needed!, `VDD = 3.3 V` via STEMMA QT) into Box 2, connect `AIN0`/`AIN1`/`GND`, and mount the `TGS2611-E00` socket inside the baffled 316SS mesh apex pocket `≥ 80 mm` downstream of `SHT45`.

**Heathkit Go/No-Go Gate:**
- [ ] Verified genuine `TGS2611-E00` and ohmmeter confirmed Pins `1↔4 ≈ 59 Ω`, Pins `2↔3 > 30 kΩ`
- [ ] **`ADS1115` UNPLUGGED:** Multimeter verified `AIN1 = 2.45–2.55 V` and `AIN0 ≤ 2.50 V`
- [ ] `TGS2611-E00` mounted in baffled 316SS apex pocket `≥ 80 mm` downstream of `SHT45` (zero silicone)

---

## Step 07 `[WETLAND]` — Floating Wetland Collar, `600–800 g` Ballast & Zero-Load Mooring
*Wetland Floating CO₂ + CH₄ ONLY · Time: ~30 min · Tools: Hex Keys + Tub Float-Test*

![Plate 7 — Floating Wetland Collar, Ballast, Counterweight & Zero-Load Mooring](docs/images/manual/step7_wetland_float_mooring.jpg)

**Parts for This Step:** `1×` `OD 520×90 mm` EVA float · `4×` printed quadrant clamp rings · `1×` `150 mm` skirt + `600–800 g` 316SS ballast · `1×` `180°` Box 2 counterweight plate · sliding guide poles OR Y-bridle anchor rope

- **❌ DON'T:** Mount any battery or solar panel on the floating EVA collar (capsize + toxic Pb spill!), or moor/pull the chamber by its `16 AWG` power cord (rips PG9 gland & floods Box 2!).
- **✅ DO:** Clamp the `OD 520 mm` EVA float strictly below the top lid-seal flange of `collar_ring` (`z = 0`), bolt Box 2 at `180°` counterweight, hang `600–800 g` 316SS ballast below, and moor via 2 sliding vertical guide poles or a Y-shaped anchor rope `3×–5×` longer than the water depth with `20–30%` slack S-loops on the buoyant `16 AWG` umbilical.

**Step-by-Step Actions:**
1. Bolt the 4 printed `floating_wetland_collar` quadrants together strictly below the top lid-seal flange of `collar_ring` (`z = 0`, so nothing blocks the lid from sealing flat) around the `150–180 mm` skirt, sandwiching the `OD 520×90 mm` EVA float cleanly on top.
2. Clamp `collar_ring` onto the top `28 mm` of the skirt with your `1/2"` stainless strap (flat `3 mm` EPDM inside groove, snug + `1/4` turn). Bolt `box2_counterweight_plate` on the front latch side (`−X`, `180°` opposite the hinge) and mount Box 2 onto it (`< 0.9°` calm heel even with lid open `110°`). Drop `4×` M6 316SS quick-pins through `collar_ring`'s diagonal lugs.
3. Hang the `600–800 g` 316SS bottom ballast ring `150 mm` below the float via `4×` M6 rods/shackles. Float-test in a tub and read `collar_height_cm` off the internal `1 cm` waterline ticks.
4. Moor via TWO opposite M6 float lugs using either **(A)** 2 vertical PVC/fiberglass sliding guide poles (best in shallow marshes `< 1.5 m`) **OR (B)** a Y-shaped UV-polyester/Dyneema anchor rope `3× to 5×` longer than the water depth. Clip foam floats along the `16 AWG` power cord with `20–30%` loose S-loop slack to dry-shore Box 1.

**Heathkit Go/No-Go Gate:**
- [ ] Tub float-test passes upright (`< 2°` heel with lid open `110°`) & waterline `collar_height_cm` recorded
- [ ] Battery & solar panel confirmed strictly on dry upland shore above peak flood stage
- [ ] Guide poles or Y-bridle anchor rope carries 100% of tension; `16 AWG` umbilical has `20–30%` slack S-loops

---

## Step 08 `[ALL]` — Box 1 Shore Solar, `5 cm` Drip Loops & Strict `1 → 2 → 3` Commissioning
*Time: ~25 min · Tools: Multimeter + USB-C Data Cable*

![Plate 8 — Box 1 Shore Solar, 5 cm Drip Loops & Strict 1-2-3 Commissioning Sequence](docs/images/manual/step8_box1_solar_order.jpg)

**Parts for This Step:** `1×` IP65 Box 1 + `2–4` pavers · `30–60 W` panel + solar controller · `12 V` battery + `10 A / 3 A` ATC fuses · `M12` breather + `50 g` silica · `16 AWG` UV cable

- **❌ DON'T:** Connect the solar panel before the battery (destroys the controller!), route cables through the top of an enclosure, charge standard `LiFePO₄` below `0 °C`, or seal an AGM battery in an unvented box.
- **✅ DO:** Sit Box 1 on pavers `15–25 cm` off wet ground `≥ 2.0 m` downwind on the poleward side (North in Northern Hemisphere / South in Southern Hemisphere so the panel never shadows the chamber), drill glands ONLY in the bottom face with `5 cm` U-drip loops, and follow strict **`1-Battery (10 A) → 2-PV (shaded) → 3-Load (3 A)`** order (exact reverse `3→2→1` to disconnect!).

**Step-by-Step Actions:**
1. Site Box 1 `≥ 2.0–3.0 m` downwind on the poleward side (North in Northern Hemisphere / South in Southern Hemisphere) on `2–4` concrete pavers directly beneath the staked solar panel. Fit Box 1 with a top-sidewall `M12` ePTFE breather, a `2 mm` stainless-mesh bottom drain weep hole, a `50 g` silica pack, and bottom-entry glands with `5 cm` U-shaped drip loops.
2. **STEP 1 — BATTERY FIRST:** Connect Battery (`−`) then Battery (`+`) via the `10 A` ATC fuse (`≤ 10 cm` from battery `+` post) to the controller `BATT` terminals. Verify controller boots and select AGM or `LiFePO₄` chemistry.
3. **STEP 2 — SOLAR PANEL SECOND:** Lay the panel face-down (shaded), wire `PV (−)` then `PV (+)` to controller `PV` terminals, then stake the panel facing the equator (South in Northern Hemisphere / North in Southern Hemisphere).
4. **STEP 3 — LOAD LAST:** Wire controller `LOAD (−)/(+)` via the `3 A` ATC fuse through the `16 AWG` umbilical to Box 2 `12 V IN`. *(Wall-brick bench mode skips Steps 1–2: plug a UL `12 V 3 A` brick straight into the `3 A` fused Box 2 input.)*
5. **FINAL FIRMWARE & USB-C CHECK:** With Wago `5V RUN` lever **OPEN**, plug USB-C into Feather `#5323`. Flash firmware via PlatformIO (`firmware/`) or open `web/index.html` in Chrome/Edge (`115200` baud Serial Console). Run `STATUS` (all sensors `= 1`), `SET_TIME`, `TEST_CLOSE` *(if you waited to press the metal `25T` servo arm on at `0°` closed, fit it now!)*, `TEST_OPEN`, and `FANTEST`. Unplug USB-C, flip Wago `5V RUN` **CLOSED**, and seal Box 2!

**Heathkit Go/No-Go Gate:**
- [ ] All Box 1 & Box 2 cables enter from the **BOTTOM** with `≥ 5 cm` U-shaped drip loops + `M12` breather
- [ ] Commissioned in strict `1-Battery (10 A) → 2-PV → 3-Load (3 A)` order; Box 2 `12 V IN` reads `12.2–14.4 V`
- [ ] Firmware flashed & USB-C `STATUS` (Wago **OPEN**) confirms `scd41=1 sht45=1 baro=1 ds3231=1 sd=1` (+ `ads1115=1` if CH₄) & smooth lid cycle
- [ ] Laptop USB-C unplugged, Wago `5V RUN` lever flipped **CLOSED**, Box 2 lid sealed — **READY FOR SHAKEDOWN!**
