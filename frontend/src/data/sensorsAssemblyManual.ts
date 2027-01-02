export type AssemblyVariantId = 'soil_co2' | 'soil_co2_ch4' | 'wetland_float_ch4';

export type PartSubsystem = 'mech' | 'power' | 'sensors' | 'ch4' | 'wetland';

export interface StepPartChip {
  qty: string;
  label: string;
  subsystem: PartSubsystem;
}

export interface HeathkitCheck {
  id: string;
  text: string;
}

export interface ManualStep {
  id: string;
  variants: AssemblyVariantId[];
  title: string;
  timeSkill: string;
  variantTag: string;
  variantTone: 'slate' | 'emerald' | 'amber' | 'cerulean';
  imageSrc: string;
  imageAlt: string;
  caption: string;
  partsTray: StepPartChip[];
  dontCue: string;
  doCue: string;
  actions: string[];
  heathkitChecks: HeathkitCheck[];
  includeTgsSchematic?: boolean;
}

export interface VariantMeta {
  id: AssemblyVariantId;
  label: string;
  shortLabel: string;
  dotColor: string;
  summary: string;
}

export const ASSEMBLY_VARIANTS: VariantMeta[] = [
  {
    id: 'soil_co2',
    label: 'Soil CO₂ Core',
    shortLabel: 'Soil CO₂',
    dotColor: '#1a6b54',
    summary: 'Automated soil CO₂ flux chamber (upland, backyard, forest, crop). 7 visual steps.',
  },
  {
    id: 'soil_co2_ch4',
    label: 'Soil CO₂ + CH₄',
    shortLabel: 'Soil CO₂ + CH₄',
    dotColor: '#a8640b',
    summary: 'Soil collar + charcoal-filtered TGS2611-E00 CH₄ module (compost, rice paddy, damp marsh). 8 visual steps.',
  },
  {
    id: 'wetland_float_ch4',
    label: 'Wetland Floating CO₂ + CH₄',
    shortLabel: 'Wetland Floating',
    dotColor: '#1e6288',
    summary: 'OD 520 mm EVA float raft, 600–800 g 316SS ballast, dry-shore Box 1 & zero-load mooring. 8 visual steps.',
  },
];

export const MANUAL_STEPS: ManualStep[] = [
  {
    id: 'step0_inventory',
    variants: ['soil_co2', 'soil_co2_ch4', 'wetland_float_ch4'],
    title: 'Inventory-First Bench Laydown & Dimension Check',
    timeSkill: '~10 min · Ruler / Caliper + Work Gloves',
    variantTag: 'ALL VARIANTS',
    variantTone: 'slate',
    imageSrc: '/images/sensors/manual/step0_inventory_check.jpg',
    imageAlt:
      'IKEA-style overhead bench inventory grid with 1:1 scale checks: 4x2 mm vs 6x2 mm magnet, flat 3 mm EPDM sheet vs round cord, 1/2 in stainless strap cut at 31 in / 780 mm, 180-degree vs 270/360 servo, M4 nylon-insert locknut, and 300x300 mm Box 1 vs 4x4 in box',
    caption:
      'Plate 0 — Verify these 6 physical dimensions on your table BEFORE opening epoxy or heating the soldering iron.',
    partsTray: [
      { qty: '1×', label: '4×2 mm N35 Magnet', subsystem: 'mech' },
      { qty: '1×', label: 'Flat 3 mm EPDM Sheet', subsystem: 'mech' },
      { qty: '1×', label: '1/2" SS Clamp Strap Kit', subsystem: 'mech' },
      { qty: '1×', label: 'DS3218MG 180° Servo', subsystem: 'mech' },
      { qty: '1×', label: '316SS M3/M4 + Locknuts', subsystem: 'mech' },
      { qty: '1×', label: 'Box 1 (≥300×300 mm)', subsystem: 'power' },
    ],
    dontCue:
      'Do NOT start gluing or drilling if you received a 6×2 mm magnet, round foam cord, 270°/360° servo, plain hex nuts, a tiny 4"×4" Box 1, or ANY silicone gaskets/caulk (silicone fumes permanently poison the gas sensors!).',
    doCue:
      'Check all 6 physical specs against a ruler now, pre-cut your 1/2" stainless clamp strap to ~31 in (780 mm) for US 8" Sch 40 (clamps collar_ring onto your soil collar or wetland skirt — wear work gloves!), and clear all silicone products off the bench.',
    actions: [
      'Measure the disc magnet: exact 4 mm diameter × 2 mm thick (drops cleanly into the 4.3 mm pocket in lid_magnet_ear).',
      'Confirm your insulation & gasket foam is FLAT 3 mm closed-cell EPDM sheet (not round cord) and your lid seal is hollow 6–8 mm EPDM D-bulb — strictly ZERO silicone anywhere (silicone vapors permanently poison gas sensors).',
      'Wearing work gloves, cut ~31 in (780 mm) of 1/2" stainless hose-clamp strap for US 8" Sch 40 (~760 mm SDR-35; ~725 mm EU DN200) and attach one worm fastener (used to clamp collar_ring onto your PVC collar or wetland skirt).',
      'Confirm the DS3218MG servo label says 180° (never 270° or 360°), your 316SS fastener kit includes blue nylon-insert locknuts, and Solar Box 1 is ≥280×190×130 mm (compact CO₂-only solar kit) or ≥300×300×150 mm (full solar / CH₄ / wetland kit).',
    ],
    heathkitChecks: [
      { id: 's0_magnet', text: 'Magnet measures 4×2 mm (drops cleanly into lid_magnet_ear recess)' },
      { id: 's0_epdm', text: 'EPDM sheet is flat 3 mm + hollow D-bulb seal confirmed ZERO silicone' },
      { id: 's0_servo_box', text: 'Servo is 180°, clamp strap cut to ~31" (780 mm), Box 1 fits battery + controller' },
    ],
  },
  {
    id: 'step1_collar',
    variants: ['soil_co2', 'soil_co2_ch4'],
    title: 'Soil Collar Insertion & Airtight Collar-Ring Clamp',
    timeSkill: '~20 min · Trowel + Flat Wood Block + Screwdriver',
    variantTag: 'SOIL VARIANTS',
    variantTone: 'emerald',
    imageSrc: '/images/sensors/manual/step1_collar_seal.jpg',
    imageAlt:
      '3-panel IKEA exploded sequence: pressing 8-in PVC soil collar with flat wood push-block vs crossed-out hammer and measuring collar_height_cm to bare top rim; seating flat 3 mm EPDM strip in collar_ring; tightening 1/2 in stainless clamp strap 1/4 turn with screwdriver vs socket wrench',
    caption:
      'Plate 1 — Insert soil collar ≥24 h before logging, measure collar_height_cm to the BARE top rim first, then clamp collar_ring snug + 1/4 turn.',
    partsTray: [
      { qty: '1×', label: '8" PVC Collar (or Printed)', subsystem: 'mech' },
      { qty: '1×', label: '3D-Printed collar_ring', subsystem: 'mech' },
      { qty: '1×', label: 'Flat 3×6 mm EPDM Strip', subsystem: 'mech' },
      { qty: '1×', label: 'DIY 1/2" SS Clamp (~31")', subsystem: 'mech' },
    ],
    dontCue:
      'NEVER hammer directly onto the collar rim, bevel the inside edge, measure collar_height_cm AFTER slipping collar_ring on (−13–16% volume error!), or crank the clamp with a socket wrench.',
    doCue:
      'Pre-slit the soil with a narrow trowel, press straight down through a flat wooden 2×6 push-block, measure soil-to-bare-top-rim at 4 cardinal points, and tighten the clamp screwdriver-snug + 1/4 turn.',
    actions: [
      'Match your pipe standard (US_8IN_SCH40, US_8IN_SDR35, or EU_DN200_SN4) across CAD and firmware. File a 30–45° bevel on the OUTSIDE bottom edge of your 15–18 cm PVC stub (or wet-sand the top 28 mm of optional soil_collar_printable with 220–400 grit).',
      'Pre-slit a circle in the soil (5 cm deep in clay/turf; 8–10 cm in loam/compost), press straight down using a flat wooden push-block, and let the soil settle ≥24 h before logging.',
      'Measure collar_height_cm from soil surface to the BARE PVC TOP RIM at N/E/S/W and record the average BEFORE fitting collar_ring.',
      'Press the flat 3×6 mm EPDM strip into collar_ring’s inner groove (butt-joint, zero overlap), drop collar_ring onto the pipe until it stops at the internal 28 mm lip, and tighten the 1/2" stainless strap in the recessed middle strap channel on collar_ring snug + 1/4 turn.',
    ],
    heathkitChecks: [
      { id: 's1_height', text: 'Recorded 4-point average collar_height_cm to the BARE collar top rim' },
      { id: 's1_gasket', text: 'Flat 3 mm EPDM strip seated cleanly inside groove without rolling or gaps' },
      { id: 's1_clamp', text: '1/2" SS clamp sits inside the recessed middle channel, screwdriver-snug + 1/4 turn' },
    ],
  },
  {
    id: 'step2_dome_hinge',
    variants: ['soil_co2', 'soil_co2_ch4', 'wetland_float_ch4'],
    title: 'Foil-Wrapped Dome, Keyed Hinge Shaft, 180° Servo & Reed Lift Check',
    timeSkill: '~35 min · Soldering Iron (Inserts) + Hex Keys + Multimeter',
    variantTag: 'ALL VARIANTS',
    variantTone: 'slate',
    imageSrc: '/images/sensors/manual/step2_dome_hinge_reed.jpg',
    imageAlt:
      '3-panel IKEA/LEGO diagram: 20-degree dome wrapped in 3 mm foam and 3M 425 aluminum foil with hollow EPDM D-bulb seal; exploded 6x80 mm shaft through hinge bracket, lid arm, center cheek, and Oldham crank disk mating to 180-degree servo; outboard reed switch with 2.0 mm lift shim check and unhooked storm-park latch',
    caption:
      'Plate 2 — Keep the 6×80 mm shaft flush at the Oldham hub (excess exits the non-servo side), verify reed opens at 2.0 mm lift, and leave the metal servo arm off until Step 8 if you do not have a servo tester.',
    partsTray: [
      { qty: '1×', label: 'Printed lid_dome, collar_ring & Arms', subsystem: 'mech' },
      { qty: '6×', label: 'M4 Brass Heat-Set Inserts', subsystem: 'mech' },
      { qty: '1×', label: '3M 425/3340 Foil + D-Bulb', subsystem: 'mech' },
      { qty: '1×', label: '6×80 mm Shaft + PTFE Bushings', subsystem: 'mech' },
      { qty: '1×', label: 'DS3218MG 180° + Reed + 4×2 Magnet', subsystem: 'sensors' },
    ],
    dontCue:
      'NEVER leave bare plastic unfoiled (+5–15 °C solar heating), let the 6×80 mm shaft stick out into the servo side, force the servo arm on before centering it, or hook the manual front storm-park latch during automated logging!',
    doCue:
      'Seat blind M4 brass inserts flush, wrap dome in 3 mm flat EPDM + burnished 3M 425/3340 foil, hand-sweep 0°→110° smoothly, leave the metal 25-tooth servo arm off until Step 8 (TEST_CLOSE) unless you have a servo tester, and verify the reed trips OPEN (no beep / "OL") at 2.0 mm rim lift.',
    actions: [
      'Press 6× M4 brass heat-set inserts flush into the blind dome pads (230–250 °C soldering tip), wrap the dome exterior in flat 3 mm EPDM foam + 3M 425/3340 pure aluminum foil tape, and press the hollow 6–8 mm EPDM D-bulb into collar_ring’s top groove (tiny drop of superglue on butt-joint, zero silicone).',
      'Bolt hinge_tower_bracket onto the hinge side (+X) of collar_ring and reed_latch_bracket onto the opposite front latch side (−X) with M4 316SS + nylon locknuts. Bolt lid_hinge_arm and lid_magnet_ear to the dome inserts; pot the 4×2 mm N35 magnet flush into lid_magnet_ear with silicone-free epoxy.',
      'Slide the 6×80 mm shaft from the non-servo side (−Y) through the cheek, lid_hinge_arm, center cheek, and oldham_crank_disk — keep the servo-side (+Y) end flush with the Oldham hub so any extra length sticks out the non-servo side away from the servo! Lock with M3 set-screws and hand-sweep 0°→110° smoothly.',
      'Bolt the 180° DS3218MG servo onto the servo-side (+Y) plate. Center it to 0° closed using a servo tester (900 µs) — OR wait until Step 8 (TEST_CLOSE) to press the metal 25-tooth (25T) servo arm with its M4 drive pin onto the servo shaft so you never strip the gears. Adjust the reed switch height until your multimeter switches from BEEP (closed) to no beep / "OL" (open) when you slip a 2.0 mm shim under the front rim.',
    ],
    heathkitChecks: [
      { id: 's2_foil', text: 'Dome fully wrapped in 3 mm foam + 3M 425/3340 aluminum foil (zero silicone)' },
      { id: 's2_sweep', text: 'Hand-sweep 0°→110° is smooth; shaft servo-side end sits flush at Oldham hub' },
      { id: 's2_reed', text: 'Multimeter continuity: CLOSED (BEEP) at 0 mm; trips OPEN (no beep / "OL") with 2.0 mm shim under front rim' },
      { id: 's2_unlatched', text: 'Manual front storm-park latch confirmed UNHOOKED for automated operation' },
    ],
  },
  {
    id: 'step3_xu_internals',
    variants: ['soil_co2', 'soil_co2_ch4', 'wetland_float_ch4'],
    title: 'Xu Anti-Venturi Vent Baffle & Dome Internal Sensors',
    timeSkill: '~20 min · Silicone-Free Epoxy + M2.5/M3 Drivers',
    variantTag: 'ALL VARIANTS',
    variantTone: 'slate',
    imageSrc: '/images/sensors/manual/step3_xu_baffle_internals.jpg',
    imageAlt:
      '3-panel IKEA/LEGO sequence: 60 mm dual-disk Xu vent baffle wrapped in 400-600 um 316SS perimeter mesh vs blocked 4 mm tube tip; smooth downward-draining 150 mm PTFE vent tube vs water-trap U-loop; inverted dome showing tangential 30 mm fan swirl and SCD-41, SHT45 PTFE, BMP580 mounted on EPDM grommets',
    caption:
      'Plate 3 — Use coarse 400–600 µm mesh around the full 60 mm perimeter, slope the 150 mm PTFE tube smoothly downward, and aim the mixing fan tangentially along the dome wall.',
    partsTray: [
      { qty: '2×', label: 'Printed Xu Baffle Disks', subsystem: 'mech' },
      { qty: '1×', label: '400–600 µm 316SS Mesh', subsystem: 'mech' },
      { qty: '1×', label: '150 mm × 4 mm ID PTFE Tube', subsystem: 'mech' },
      { qty: '1×', label: 'Sunon 5V Fan + Diffuser', subsystem: 'sensors' },
      { qty: '3×', label: 'SCD-41, SHT45, BMP580', subsystem: 'sensors' },
    ],
    dontCue:
      'NEVER tape fine 100–200 µm mesh over a 4 mm tube tip (one dew drop creates a 1,920 Pa capillary plug!), leave a sagging U-loop water trap, or aim the mixing fan straight down at the soil.',
    doCue:
      'Wrap 400–600 µm (40-mesh) 316SS screen around the 60 mm × 10 mm Xu baffle perimeter, route the 150 mm PTFE tube in a smooth drainable slope, and mount SCD-41 & fan on dark EPDM grommets.',
    actions: [
      'Cut a 195×12 mm strip of 400–600 µm (40-mesh) 316SS wire screen, seat it inside xu_vent_baffle_lower’s retention lip, and glue xu_vent_baffle_cap onto the 3 pegs with silicone-free epoxy.',
      'Push the 150 mm × 4 mm ID PTFE tube into the baffle bottom socket and into lid_dome’s side vent port (+Y) in a smooth downward-draining slope (zero U-trap).',
      'Mount the Sunon 5 V 30×10 mm fan onto fan_diffuser via EPDM grommets so airflow swirls gently along the curved dome wall (never down at the soil!).',
      'Mount SCD-41 (on EPDM grommets), SHT45 (Adafruit #6174 PTFE or #5665 bench alt — never peel the white PTFE film!), and BMP580 (port sideways/down) inside the dome; snap 100 mm STEMMA QT jumpers and pass the 200 mm Adafruit #4401 lead + fan wires out the hinge-side PG7 gland.',
    ],
    heathkitChecks: [
      { id: 's3_xu', text: 'Xu baffle uses 400–600 µm perimeter screen + smooth drainable PTFE tube (no U-loop)' },
      { id: 's3_fan', text: 'Fan diffuser aims airflow tangentially along dome wall; SCD-41 & fan sit on EPDM grommets' },
      { id: 's3_ptfe', text: 'SHT45 white PTFE membrane intact (Adafruit #6174) and BMP580 port oriented sideways/down' },
    ],
  },
  {
    id: 'step4_box2_power',
    variants: ['soil_co2', 'soil_co2_ch4', 'wetland_float_ch4'],
    title: 'Box 2 Dry Pod: Soldering, Dual-Rail Power, Star Ground & MG 419D Coat',
    timeSkill: '~45 min · Soldering Iron (~15–43 Through-Hole Pins) + Ferrule Crimper',
    variantTag: 'ALL VARIANTS',
    variantTone: 'slate',
    imageSrc: '/images/sensors/manual/step4_box2_power_star.jpg',
    imageAlt:
      '2-panel IKEA/LEGO Box 2 dry pod layout: Panel 1 shows LEGO parts tray, TB-1510 Star Ground with black ferrules only, Pololu #2850 5V -> Wago 221-412 5V RUN -> Feather Wing USB (not BAT/3V), Pololu #2809 + 100k pull-down -> #4092 6V; Panel 2 shows blue masking tape protecting jacks while brushing MG 419D acrylic coat vs crossed-out silicone 422C and gas sensor',
    caption:
      'Plate 4 — Keep TB-1510 strictly BLACK Star Ground (1 crimped ferrule/screw), wire 5V RUN strictly to Feather "USB", and mask all connectors before brushing MG 419D.',
    partsTray: [
      { qty: '1×', label: 'IP65 Box 2 (150×110×70)', subsystem: 'power' },
      { qty: '1×', label: 'TB-1510 Star GND + TB-1506', subsystem: 'power' },
      { qty: '3×', label: 'Pololu #2850, #2809, #4092', subsystem: 'power' },
      { qty: '1×', label: 'DFR0457 (Fan Only) + 100k/220Ω', subsystem: 'power' },
      { qty: '1×', label: 'Wago 221-412 ("5V RUN")', subsystem: 'power' },
      { qty: '1×', label: 'MG 419D Acrylic + Blue Tape', subsystem: 'power' },
    ],
    dontCue:
      'NEVER wire 5.00 V to Feather "BAT" or "3V" (destroys ESP32-S3!), NEVER wire the servo to the DFR0457 fan switch (it is for the small 5 V fan only!), and NEVER use silicone MG 422C or coat any gas sensor.',
    doCue:
      'Solder Pololu & Feather headers (~15–43 large through-hole pins), crimp 1 BLACK ground ferrule per TB-1510 screw, wire #2809 CTRL + 100 kΩ pull-down to Star GND (leave ON/OFF pin unconnected), and brush MG 419D thinly over masked Box 2 PCBs (cure 24 h away from sensors).',
    actions: [
      'Drill 1× PG9 (12 V power in) + 4× PG7 glands (1: dome sensors/fan, 2: servo, 3: reed switch, 4: CH₄ lead or rubber plug) through the BOTTOM face of Box 2, plus 1× M12 ePTFE breather on the upper sidewall. Solder header pins onto Pololu #2850 (5 V), #2809 (switch), #4092 (6 V), and Feather #5323 / Wing #2926 (do NOT plug Feather into Wing yet!).',
      'Install TB-1510 Star Ground (BLACK wires ONLY, 1 crimped bootlace ferrule per screw) and TB-1506 (+12 V bus). Tug-test every single screw terminal.',
      'Wire Rail A: #2850 VOUT (5.00 V) → labeled Wago 221-412 ("5V RUN — OPEN BEFORE PLUGGING USB-C") → Feather Wing "USB" screw terminal (NEVER "BAT" or "3V"!).',
      'Wire Rail B & I/O: +12 V → Pololu #2809 VIN → #2809 VOUT → #4092 VIN → #4092 VOUT (6.00 V) → servo Red (+). Solder external 100 kΩ pull-down from #2809 CTRL to Star GND (leave the ON/OFF pin unconnected!), wire CTRL → Feather D5 (GPIO 5), SERVO_PWM (via 220 Ω resistor) → Feather A0 (GPIO 18), DFR0457 (small 5 V fan ONLY) → Feather D9 (GPIO 9), and Reed Switch → Feather A4 (GPIO 14) + Star GND.',
      'Mask all screw terminals, Feather sockets, USB-C, SD slot, and STEMMA QT jacks with silicone-free blue painter’s/Kapton tape. Brush a thin coat of MG 419D acrylic onto bare Box 2 power/Wing solder joints, peel tape while tacky, and cure 24 h away from gas sensors.',
    ],
    heathkitChecks: [
      { id: 's4_star', text: 'TB-1510 Star Ground holds ONLY black wires (1 crimped ferrule per screw; all pass tug-test)' },
      { id: 's4_usb_pin', text: 'Wago 221-412 ("5V RUN") feeds Feather Wing "USB" terminal (verified NOT "BAT" or "3V")' },
      { id: 's4_pulldown', text: 'External 100 kΩ pull-down on #2809 CTRL (ON/OFF unconnected) + Reed Switch wired to Feather A4 & Star GND' },
      { id: 's4_419d', text: 'MG 419D acrylic cured 24 h away from sensors; zero silicone 422C used anywhere' },
    ],
  },
  {
    id: 'step5_heathkit_mcu',
    variants: ['soil_co2', 'soil_co2_ch4', 'wetland_float_ch4'],
    title: 'Heathkit Multimeter Stop-Gate, Feather MCU, MicroSD & STEMMA QT',
    timeSkill: '~20 min · Digital Multimeter (Mandatory Before Plugging MCU!)',
    variantTag: 'ALL VARIANTS',
    variantTone: 'slate',
    imageSrc: '/images/sensors/manual/step5_heathkit_multimeter_mcu.jpg',
    imageAlt:
      '3-panel Heathkit bench verification: Panel 1 probes Rail A 5.00 V and Rail B 0.00 V / 6.00 V with NO MCU YET; Panel 2 flips orange Wago 221-412 lever OPEN (0.00 V) before plugging USB-C vs crossed-out closed lever; Panel 3 snaps Feather PID 5323 into PID 2926, wires MicroSD PID 4682 strictly to 3V (not 5V), and connects STEMMA QT chain with DS3231 CR1220 + side up',
    caption:
      'Plate 5 — STOP GATE: Verify 5.00 V, 0.00 V/6.00 V, and Wago OPEN (0.00 V) with your multimeter BEFORE seating Feather #5323 or plugging in any sensor.',
    partsTray: [
      { qty: '1×', label: 'Feather ESP32-S3 (Adafruit #5323)', subsystem: 'sensors' },
      { qty: '1×', label: 'MicroSD #4682 + 32 GB SD (FAT32)', subsystem: 'sensors' },
      { qty: '1×', label: 'DS3231 RTC + CR1220 (+ UP)', subsystem: 'sensors' },
      { qty: '4×', label: 'STEMMA QT Cables (#4210/#4401)', subsystem: 'sensors' },
      { qty: '1×', label: '20 g Orange Silica + Spare 220 Ω', subsystem: 'power' },
    ],
    dontCue:
      'NEVER plug Feather #5323 in before passing all voltage checks, NEVER plug USB-C while the Wago 5V RUN lever is closed, and NEVER wire MicroSD #4682 to 5V (destroys the SD card!).',
    doCue:
      'Probe Rail A = 5.00 V & Rail B = 0.00 V OFF / 6.00 V ON with an empty socket first, flip Wago OPEN (0.00 V) for USB-C flashing, wire #4682 strictly to 3V, and seat CR1220 "+" side UP.',
    actions: [
      'With Feather REMOVED and sensors UNPLUGGED, power Box 2 with 12 V (3 A fused). Probe Rail A (#2850) = 5.00 V ± 0.10 V; probe Rail B (#4092) = 0.00 V with CTRL open, and 6.00 V ± 0.15 V when briefly tapping +5 V through a spare 220 Ω (or 1 kΩ) resistor to #2809 CTRL.',
      'Flip the Wago 221-412 ("5V RUN") lever OPEN and confirm Feather Wing "USB" terminal reads 0.00 V. Leave the lever OPEN while assembling and flashing firmware over USB-C.',
      'Remove 12 V power. Seat Feather #5323 into Terminal Wing #2926. Wire MicroSD #4682 strictly to 3V (NEVER 5V!), Star GND, and native SPI: CS=D10(10), SCK=SCK(36), MOSI=MO(35), MISO=MI(37). Insert a FAT32-formatted 32 GB High Endurance microSD card.',
      'Install the CR1220 coin cell ("+" side UP!) into DS3231 inside Box 2, snap the STEMMA QT chain (Feather → DS3231 → dome SCD-41 → SHT45 → BMP580), and drop a 20 g orange silica gel pack inside Box 2.',
    ],
    heathkitChecks: [
      { id: 's5_rail_a', text: 'NO MCU YET: Rail A (#2850) verified 4.90–5.10 V DC' },
      { id: 's5_rail_b', text: 'NO MCU YET: Rail B (#4092) verified 0.00 V (CTRL open) & 5.85–6.15 V (CTRL HIGH)' },
      { id: 's5_wago', text: 'Wago 221-412 lever OPEN reads 0.00 V at Feather Wing "USB" terminal before USB-C' },
      { id: 's5_sd_rtc', text: 'MicroSD #4682 wired strictly to 3V (FAT32 card inserted) and DS3231 CR1220 "+" side UP' },
    ],
  },
  {
    id: 'step6_ch4_module',
    variants: ['soil_co2_ch4', 'wetland_float_ch4'],
    title: 'CH₄ Module: TGS2611-E00 2:1 Tapped Divider & Baffled Apex Pocket',
    timeSkill: '~30 min · Light Through-Hole Soldering + Multimeter',
    variantTag: 'CH₄ VARIANTS ONLY',
    variantTone: 'amber',
    imageSrc: '/images/sensors/manual/step6_ch4_tgs2611_divider.jpg',
    imageAlt:
      '3-panel IKEA/LEGO/Heathkit CH4 module guide: Panel 1 ohmmeter checks TGS2611-E00 heater pins 1-4 = 59 ohm and sense pins 2-3 > 30 kohm (E00 check vs C00 red X); Panel 2 perfboard 4x 4.99k 0.1% 2:1 divider multimeter verification AIN0 <= 2.50 V & AIN1 = 2.50 V before plugging 3.3V ADS1115 (NO 5V red X); Panel 3 baffled 316SS mesh apex pocket spaced >= 80 mm from SHT45',
    caption:
      'Plate 6 — Verify TGS2611-E00 heater pins (59 Ω) with an ohmmeter first, and confirm AIN0 ≤ 2.50 V & AIN1 ≈ 2.50 V BEFORE plugging in the 3.3 V ADS1115.',
    partsTray: [
      { qty: '1×', label: 'Figaro TGS2611-E00 (-E00!)', subsystem: 'ch4' },
      { qty: '4×', label: '4.99 kΩ ±0.1% Metal-Film', subsystem: 'ch4' },
      { qty: '2×', label: '100 nF X7R + 100 Ω Ferrite', subsystem: 'ch4' },
      { qty: '1×', label: 'TO-5 Socket + Perfboard', subsystem: 'ch4' },
      { qty: '1×', label: 'ADS1115 (Adafruit #1085, 3.3V)', subsystem: 'ch4' },
    ],
    dontCue:
      'NEVER use Figaro TGS2611-C00 (unfiltered!), NEVER wire Figaro’s single 10 kΩ datasheet circuit into ADS1115 (over-volts AIN0 to 4.17 V!), and NEVER power ADS1115 at 5 V on an ESP32-S3 I²C bus.',
    doCue:
      'Verify "E00" laser etching and 59 Ω heater pins (1–4) with an ohmmeter, build the 4-resistor 2:1 tapped divider, confirm AIN0 ≤ 2.50 V & AIN1 ≈ 2.50 V with a multimeter, then plug in 3.3 V ADS1115.',
    actions: [
      'Confirm laser etching reads TGS2611-E00 (charcoal-filtered). Use your ohmmeter on the bottom pins BEFORE soldering: Heater Pins 1↔4 read 59 Ω ± 6 Ω; Sense Pins 2↔3 read > 30 kΩ.',
      'Solder the 4× 4.99 kΩ ±0.1% resistors, 2× 100 nF caps, and 100 Ω ferrite bead on perfboard per the 2:1 tapped divider schematic below (dedicated BLACK ground wire straight to TB-1510 Star Ground).',
      'Power Rail A (5.00 V) for 2 minutes with ADS1115 STILL UNPLUGGED. Probe Heater (Pin 4–1) = 4.90–5.10 V, AIN1 = 2.50 V ± 0.05 V, and AIN0 ≤ 2.50 V (typically 0.10–1.50 V in clean air).',
      'Power OFF, snap ADS1115 (Adafruit #1085, default I²C address 0x48 out of the box — no jumper needed!, VDD = 3.3 V via STEMMA QT) into Box 2, connect AIN0/AIN1/GND, and mount the TGS2611-E00 socket inside the baffled 316SS mesh apex pocket ≥ 80 mm downstream of SHT45.',
    ],
    heathkitChecks: [
      { id: 's6_e00', text: 'Verified genuine TGS2611-E00 and ohmmeter confirmed Pins 1↔4 ≈ 59 Ω, Pins 2↔3 > 30 kΩ' },
      { id: 's6_ain', text: 'ADS1115 UNPLUGGED: Multimeter verified AIN1 = 2.45–2.55 V and AIN0 ≤ 2.50 V' },
      { id: 's6_apex', text: 'TGS2611-E00 mounted in baffled 316SS apex pocket ≥ 80 mm downstream of SHT45 (zero silicone)' },
    ],
    includeTgsSchematic: true,
  },
  {
    id: 'step7_wetland_float',
    variants: ['wetland_float_ch4'],
    title: 'Floating Wetland Collar, 600–800 g Ballast & Zero-Load Mooring',
    timeSkill: '~30 min · Hex Keys + Tub Float-Test',
    variantTag: 'WETLAND FLOATING ONLY',
    variantTone: 'cerulean',
    imageSrc: '/images/sensors/manual/step7_wetland_float_mooring.jpg',
    imageAlt:
      '2-panel IKEA/LEGO wetland floating collar guide: Panel 1 exploded OD 520 mm EVA float, 4 rigid quadrant clamp rings below z=0, 180-degree Box 2 counterweight plate, 150 mm skirt with cm waterline ticks, and 600-800 g 316SS ballast ring on 4 M6 rods; Panel 2 sliding vertical PVC guide poles OR 3:1-5:1 Y-bridle mooring with 20-30% slack floating 16 AWG umbilical to dry-shore Box 1, plus red X warnings NO BATTERY ON FLOAT and NEVER PULL POWER CORD',
    caption:
      'Plate 7 — Keep Box 1 strictly on dry upland shore, balance Box 2 at 180° opposite the hinge, and let guide poles or a Y-bridle anchor rope (never the power cord!) carry 100% of wind/flood load.',
    partsTray: [
      { qty: '1×', label: 'OD 520×90 mm EVA Float', subsystem: 'wetland' },
      { qty: '4×', label: 'Printed Quadrant Clamp Rings', subsystem: 'wetland' },
      { qty: '1×', label: '150 mm Skirt + 600–800 g Ballast', subsystem: 'wetland' },
      { qty: '1×', label: '180° Box 2 Counterweight Plate', subsystem: 'wetland' },
      { qty: '1×', label: 'Guide Poles OR Y-Bridle Rope', subsystem: 'wetland' },
    ],
    dontCue:
      'NEVER mount any battery or solar panel on the floating EVA collar (capsize + toxic lead-acid spill!), and NEVER moor or pull the chamber by its 16 AWG power cord (rips the PG9 gland and floods Box 2!).',
    doCue:
      'Clamp the OD 520 mm EVA float strictly below the top lid-seal flange of collar_ring (z = 0) with the 4 rigid quadrant rings, bolt Box 2 at 180° counterweight, hang 600–800 g 316SS ballast below, and moor via sliding guide poles or a Y-bridle rope (3×–5× water depth) with 20–30% cable slack.',
    actions: [
      'Bolt the 4 printed floating_wetland_collar quadrants together strictly below the top lid-seal flange of collar_ring (z = 0, so nothing blocks the lid from sealing flat) around the 150–180 mm skirt, sandwiching the OD 520×90 mm EVA float cleanly on top.',
      'Clamp collar_ring onto the top 28 mm of the skirt with your 1/2" stainless strap (flat 3 mm EPDM inside the groove, snug + 1/4 turn). Bolt box2_counterweight_plate on the front latch side (−X, 180° opposite the hinge) and mount Box 2 onto it (<0.9° calm heel even with the lid open 110°). Drop 4× M6 316SS quick-pins through collar_ring’s diagonal lugs.',
      'Hang the 600–800 g 316SS bottom ballast ring 150 mm below the float via 4× M6 rods/shackles. Float-test in a tub and read collar_height_cm off the internal 1 cm waterline ticks.',
      'Moor via TWO opposite M6 float lugs using either (A) 2 vertical PVC/fiberglass sliding guide poles (best in shallow marshes <1.5 m) OR (B) a Y-shaped UV-polyester/Dyneema anchor rope 3× to 5× longer than the water depth. Clip foam floats along the 16 AWG power cord with 20–30% loose S-loop slack to dry-shore Box 1.',
    ],
    heathkitChecks: [
      { id: 's7_balance', text: 'Tub float-test passes upright (<2° heel with lid open 110°) & waterline collar_height_cm recorded' },
      { id: 's7_dry_shore', text: 'Battery & solar panel confirmed strictly on dry upland shore above peak flood stage' },
      { id: 's7_mooring', text: 'Guide poles or Y-bridle rope carries 100% of tension; 16 AWG umbilical has 20–30% slack S-loops' },
    ],
  },
  {
    id: 'step8_box1_solar',
    variants: ['soil_co2', 'soil_co2_ch4', 'wetland_float_ch4'],
    title: 'Box 1 Shore Solar, 5 cm Drip Loops & Strict 1 → 2 → 3 Commissioning',
    timeSkill: '~25 min · Strict Connect Order + Firmware Flash & Bench Check',
    variantTag: 'ALL VARIANTS',
    variantTone: 'slate',
    imageSrc: '/images/sensors/manual/step8_box1_solar_order.jpg',
    imageAlt:
      '2-panel IKEA/Heathkit shore solar commissioning plate: Panel 1 shows tilted 30-60W solar panel shading white IP65 Box 1 on concrete pavers >= 2.0 m downwind with zoomed M12 ePTFE breather, 2 mm bottom mesh weep hole, and 5 cm U-shaped bottom-entry drip loops vs top-entry rain leaks; Panel 2 shows giant 1->2->3 connect sequence (1 Battery + 10A fuse, 2 Shaded PV, 3 Load + 3A fuse) with red X warnings NEVER PV BEFORE BATTERY and NO LiFePO4 < 0°C',
    caption:
      'Plate 8 — Always connect 1) Battery (10 A fuse) → 2) Shaded PV → 3) Load (3 A fuse), and reverse (3→2→1) to disconnect. Route every cable through bottom glands with 5 cm drip loops.',
    partsTray: [
      { qty: '1×', label: 'IP65 Box 1 + 2–4 Pavers', subsystem: 'power' },
      { qty: '1×', label: '30–60W Panel + Controller', subsystem: 'power' },
      { qty: '1×', label: '12V Battery + 10A/3A Fuses', subsystem: 'power' },
      { qty: '1×', label: 'M12 Breather + 50 g Silica', subsystem: 'power' },
      { qty: '1×', label: '16 AWG UV Cable (5 cm Loops)', subsystem: 'power' },
    ],
    dontCue:
      'NEVER connect the solar panel before the battery (destroys the controller!), NEVER route cables through the top of an enclosure, NEVER charge standard LiFePO₄ below 0 °C, and NEVER seal an AGM battery in an unvented box.',
    doCue:
      'Sit Box 1 on pavers 15–25 cm off wet ground ≥ 2.0 m downwind on the poleward side (North in Northern Hemisphere / South in Southern Hemisphere so the panel never shadows the chamber), drill glands ONLY in the bottom face with 5 cm U-drip loops, and follow strict 1-Battery → 2-PV → 3-Load order.',
    actions: [
      'Site Box 1 ≥ 2.0–3.0 m downwind on the poleward side (North in Northern Hemisphere / South in Southern Hemisphere) on 2–4 concrete pavers directly beneath the staked solar panel. Fit Box 1 with a top-sidewall M12 ePTFE breather, a 2 mm stainless-mesh bottom drain weep hole, a 50 g silica pack, and bottom-entry glands with 5 cm U-shaped drip loops.',
      'STEP 1 — BATTERY FIRST: Connect Battery (−) then Battery (+) via the 10 A ATC fuse (≤ 10 cm from battery + post) to the controller BATT terminals. Verify controller boots and select AGM or LiFePO₄ chemistry.',
      'STEP 2 — SOLAR PANEL SECOND: Lay the panel face-down (shaded), wire PV (−) then PV (+) to controller PV terminals, then stake the panel facing the equator (South in Northern Hemisphere / North in Southern Hemisphere).',
      'STEP 3 — LOAD LAST: Wire controller LOAD (−)/(+) via the 3 A ATC fuse through the 16 AWG umbilical to Box 2 12 V IN. (Wall-brick bench mode skips Steps 1–2: plug a UL 12 V 3 A brick straight into the 3 A fused Box 2 input.)',
      'FINAL FIRMWARE & USB-C CHECK: With Wago 5V RUN lever OPEN, plug USB-C into Feather #5323. Flash firmware via PlatformIO (hardware/gaia-flux-chamber-v1/firmware) or open hardware/gaia-flux-chamber-v1/web/index.html in Chrome/Edge (115200 baud Serial Console). Run STATUS (all sensors = 1), SET_TIME, TEST_CLOSE (if you waited to press the metal 25T servo arm on at 0° closed, fit it now!), TEST_OPEN, and FANTEST. Unplug USB-C, flip Wago 5V RUN CLOSED, and seal Box 2!',
    ],
    heathkitChecks: [
      { id: 's8_drip', text: 'All Box 1 & Box 2 cables enter from the BOTTOM with ≥ 5 cm U-shaped drip loops + M12 breather' },
      { id: 's8_order', text: 'Commissioned in strict 1-Battery (10 A) → 2-PV → 3-Load (3 A) order; Box 2 12 V IN reads 12.2–14.4 V' },
      { id: 's8_status', text: 'Firmware flashed & USB-C STATUS confirms scd41=1 sht45=1 baro=1 ds3231=1 sd=1 (+ ads1115=1 if CH₄) & smooth lid cycle' },
      { id: 's8_run', text: 'Laptop USB-C unplugged, Wago 5V RUN lever flipped CLOSED, Box 2 lid sealed — READY FOR SHAKEDOWN!' },
    ],
  },
];

export function getStepsForVariant(variant: AssemblyVariantId): ManualStep[] {
  return MANUAL_STEPS.filter((step) => step.variants.includes(variant));
}
