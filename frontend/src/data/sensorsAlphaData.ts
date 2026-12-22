export type MeasurementMode = 'co2_core' | 'co2_ch4_wetland';
export type PowerTierId = 'wall_bench' | 'solar_global_south' | 'solar_plug_play' | 'solar_cold_agm';

export interface BomItem {
  id: string;
  slot: string;
  role: string;
  partName: string;
  sku: string;
  priceMin: number;
  priceMax: number;
  vendorLabel: string;
  vendorUrl: string;
  note: string;
  warningBadge?: string;
  category: 'core' | 'ch4' | 'floating' | 'power_wall' | 'power_g1' | 'power_g2' | 'power_w1' | 'power_cold';
}

export interface PowerTierSpec {
  id: PowerTierId;
  code: string;
  title: string;
  subtitle: string;
  panelSpec: string;
  controllerSpec: string;
  batterySpec: string;
  priceMin: number;
  priceMax: number;
  loadWhDay: number;
  harvest1PshWhDay: number | null;
  harvest15PshWhDay: number | null;
  autonomyText: string;
  climateNote: string;
  safetyPills: string[];
}

export const BOM_ITEMS: BomItem[] = [
  // --- Core 100% Solderless Automated CO2 Flux Chamber (~$154.35) ---
  {
    id: 'mcu_shield',
    slot: '01',
    role: 'MCU + Screw-Terminal Shield',
    partName: 'Pre-Soldered ESP32-S3-DevKitC-1 + Screw-Terminal Breakout Shield',
    sku: 'ESP32-S3-DevKitC-1 (pre-soldered) + Breakout Shield',
    priceMin: 14.0,
    priceMax: 14.0,
    vendorLabel: 'DigiKey / Mouser ↗',
    vendorUrl: 'https://www.digikey.com/en/products/filter/rf-evaluation-and-development-kits-boards/859?s=N4IgTCBcDaICoHUBSAxAFgGwHYCMAGBAwgJICCA0mQOoAylKQA',
    note: 'Screwdriver-only wiring (GPIO 4/5/6/7/10, I²C 8/9). Compact alt: Pre-soldered Seeed XIAO ESP32S3 + Expansion Base (~$25).',
    category: 'core',
  },
  {
    id: 'scd41',
    slot: '02',
    role: 'CO₂ Photoacoustic Sensor',
    partName: 'Adafruit SCD-41 STEMMA QT + STEMMA QT-to-Female Jumper',
    sku: 'Adafruit PID 5190 (0x62) + PID 4397',
    priceMin: 51.45,
    priceMax: 51.45,
    vendorLabel: 'Adafruit ↗',
    vendorUrl: 'https://www.adafruit.com/product/5190',
    note: 'Mount on soft closed-cell EPDM grommets (never silicone). Firmware disables volatile ASC for chamber closures.',
    warningBadge: 'EPDM MOUNT ONLY',
    category: 'core',
  },
  {
    id: 'sht45',
    slot: '03',
    role: 'Precision T / RH Sensor',
    partName: 'Adafruit SHT45 with Factory PTFE Filter (STEMMA QT)',
    sku: 'Adafruit PID 6174 (0x44) · Alt: PID 5665 + ePTFE filter',
    priceMin: 13.5,
    priceMax: 13.5,
    vendorLabel: 'Adafruit ↗',
    vendorUrl: 'https://www.adafruit.com/product/6174',
    note: 'Hydrophobic IP67 PTFE membrane is essential at >95% chamber humidity. Check DigiKey/Mouser if PID 6174 is temporarily out of stock.',
    category: 'core',
  },
  {
    id: 'bmp580',
    slot: '04',
    role: 'Precision Barometer / Vent Guard',
    partName: 'Adafruit BMP580 (BMP581-compatible) or BMP390 STEMMA QT',
    sku: 'Adafruit PID 6411 (0x47) or PID 4816 (0x77)',
    priceMin: 9.95,
    priceMax: 9.95,
    vendorLabel: 'Adafruit ↗',
    vendorUrl: 'https://www.adafruit.com/product/6411',
    note: 'Tracks live pressure (±0.08 Pa RMS) to pressure-compensate SCD-41 and verify the Xu vent tube is unobstructed.',
    category: 'core',
  },
  {
    id: 'ds3231',
    slot: '05',
    role: 'Offline Precision RTC',
    partName: 'Adafruit DS3231 ±2 ppm TCXO RTC (STEMMA QT) + CR1220 cell',
    sku: 'Adafruit PID 5188 (0x68)',
    priceMin: 13.95,
    priceMax: 13.95,
    vendorLabel: 'Adafruit ↗',
    vendorUrl: 'https://www.adafruit.com/product/5188',
    note: 'Maintains exact UTC timestamps in remote marshes without Wi-Fi. Brings total I²C pull-ups to N=9 (2.61 mA < 3.00 mA — PASS).',
    category: 'core',
  },
  {
    id: 'microsd',
    slot: '06',
    role: 'Industrial MicroSD Logger',
    partName: 'Pre-Soldered 3.3 V SPI MicroSD Module + 16–32 GB Industrial Card',
    sku: '3.3V SPI MicroSD + -40..+85°C Industrial SD',
    priceMin: 10.0,
    priceMax: 10.0,
    vendorLabel: 'DigiKey / Mouser ↗',
    vendorUrl: 'https://www.digikey.com/en/products/filter/memory-cards/511',
    note: 'Logs raw 5-second closure CSVs and COSORE / BAWLD-CH4 summary records locally for offline backup.',
    category: 'core',
  },
  {
    id: 'servo',
    slot: '07',
    role: 'Waterproof Lid Servo',
    partName: 'DS3218MG 20.5 kg·cm IP66 Metal-Gear Servo + Aluminum Horn',
    sku: 'DS3218MG (4.8–6.8 V)',
    priceMin: 12.0,
    priceMax: 12.0,
    vendorLabel: 'Amazon / Robotics ↗',
    vendorUrl: 'https://www.amazon.com/s?k=DS3218MG+waterproof+servo+20kg',
    note: 'High-side switched on the 12 V input of Rail B for 0.000 mA quiescent hold. Mounted ≥60 mm above mud/waterline.',
    warningBadge: 'HIGH-SIDE RELAY ONLY',
    category: 'core',
  },
  {
    id: 'actuators_wago',
    slot: '08',
    role: 'Zero-Solder Relay, Fan FET & Wago 221 Kit',
    partName: '1-Ch Opto-Isolated Relay + DFRobot DFR0457 (Fan Only) + Wago 221 Lever-Nuts + Resistors',
    sku: 'Opto-Relay + DFR0457 + Wago 221 + 1 kΩ & 39–47 Ω 0.5 W',
    priceMin: 10.5,
    priceMax: 10.5,
    vendorLabel: 'DFRobot / Hardware ↗',
    vendorUrl: 'https://www.dfrobot.com/product-1474.html',
    note: 'Opto-relay air-gaps Rail B 12 V input. DFR0457 switches ONLY the 2-wire mixing fan—NEVER a servo!',
    warningBadge: 'DFR0457 = FAN ONLY',
    category: 'core',
  },
  {
    id: 'fan_reed',
    slot: '09',
    role: 'Quiet Mixing Fan & Magnetic Interlock',
    partName: '5 V 30×30×7 mm Brushless Fan (Sunon MF30070V2) + Potted Reed Switch + N52 Magnet',
    sku: 'Sunon MF30070V2 + Waterproof Reed + N52 Magnet',
    priceMin: 7.5,
    priceMax: 7.5,
    vendorLabel: 'DigiKey ↗',
    vendorUrl: 'https://www.digikey.com/en/products/detail/sunon-fans/MF30070V2-1000U-A99/6198744',
    note: 'Series 39–47 Ω resistor (clamped in Wago 221) runs fan quietly at ~3.0 V DC with zero PWM hum into SCD-41.',
    category: 'core',
  },
  {
    id: 'chamber_shell',
    slot: '10',
    role: 'Chamber Dome, Collar, Vent & EPDM Seal',
    partName: '8-in (DN200) PVC Pipe/Bucket + Aluminized Mylar Foil Tape + 10×6 mm Closed-Cell EPDM + 4 mm ID Vent Tube + 3D-Printed Parts',
    sku: 'DN200 PVC + Mylar >0.90 Albedo + EPDM 2A1 + PTFE/PU 4mm ID',
    priceMin: 11.5,
    priceMax: 11.5,
    vendorLabel: 'Local Hardware ↗',
    vendorUrl: 'https://www.mcmaster.com/products/epdm-foam-gaskets/',
    note: 'Wrap dome completely in aluminized Mylar over 3 mm foam to prevent +5..+15 °C solar heating. Add 100–200 µm stainless bug mesh on Xu vent tip.',
    warningBadge: 'ZERO SILICONE',
    category: 'core',
  },
  {
    id: 'power_rails_core',
    slot: '11',
    role: 'Dual-Rail Buck Regulators & Dual Inline Fuses',
    partName: 'Pololu #2831 (D24V10F5 5V 1A) or #2850 (5V 2.5A) + Pololu #4092 (6V 50V-max) or IP67 6V 3A Buck + 10 A & 3 A Inline Blade Fuses + USB-C Data-Only Blocker',
    sku: 'Pololu #2831 / #2850 + Pololu #4092 + ATC 10A/3A Fuses',
    priceMin: 26.0,
    priceMax: 34.0,
    vendorLabel: 'Pololu ↗',
    vendorUrl: 'https://www.pololu.com/product/2831',
    note: 'Never share one 5 V rail between the 2 A servo and ESP32/TGS2611. Pololu #4092 (50 V max) handles cold -20 °C solar Voc (25.23 V) with >24 V margin.',
    warningBadge: 'DUAL FUSES REQUIRED',
    category: 'core',
  },

  // --- Optional CH4 Wetland / Compost Module (+$37-$41) ---
  {
    id: 'ads1115',
    slot: 'M1',
    role: '16-Bit ADC for CH₄ Bridge',
    partName: 'Adafruit ADS1115 16-Bit ADC (STEMMA QT, VDD = 3.3 V)',
    sku: 'Adafruit PID 1085 (0x48)',
    priceMin: 14.95,
    priceMax: 14.95,
    vendorLabel: 'Adafruit ↗',
    vendorUrl: 'https://www.adafruit.com/product/1085',
    note: 'Reads differential bridge voltage from TGS2611-E00 with 16-bit resolution.',
    category: 'ch4',
  },
  {
    id: 'tgs2611_e00',
    slot: 'M2',
    role: 'Charcoal-Filtered CH₄ Sensor',
    partName: 'Figaro TGS2611-E00 Methane Sensor + 4× 4.99 kΩ ±0.1% Resistors + 100 nF Caps + Ferrite Bead',
    sku: 'Figaro TGS2611-E00 (STRICTLY -E00, NEVER -C00!)',
    priceMin: 22.5,
    priceMax: 26.5,
    vendorLabel: 'DigiKey / Mouser ↗',
    vendorUrl: 'https://www.digikey.com/en/products/detail/figaro-usa-inc/TGS2611-E00/5767806',
    note: 'Pre-bench MDF ~15–30+ mg C m⁻² d⁻¹ (wetlands, peatlands, compost hotspots—NOT upland soil uptake). Optional JLCPCB GAIA Carrier PCB (~$6–$9/ea in 5-packs) makes CH₄ solderless.',
    warningBadge: 'MUST BE -E00 · NO SILICONE',
    category: 'ch4',
  },

  // --- Optional Floating Wetland Collar Kit (+$6) ---
  {
    id: 'floating_ring',
    slot: 'F1',
    role: 'Floating Wetland Collar & Ballast',
    partName: 'Closed-Cell EVA Flotation Donut (OD 400 × ID 215 × 70 mm) + 120 mm PVC Skirt + 300 g 316SS Ballast Ring + Tether',
    sku: 'EVA Foam Donut + 316 Stainless Ballast + 16 AWG Umbilical',
    priceMin: 6.0,
    priceMax: 10.0,
    vendorLabel: 'Local Hardware / Marine ↗',
    vendorUrl: 'https://www.mcmaster.com/products/316-stainless-steel/',
    note: '300 g bottom ballast prevents tipping when lid opens 110°. Keep battery & solar panel on dry shore ≥2 m away.',
    warningBadge: 'DRY-SHORE BATTERY ONLY',
    category: 'floating',
  },

  // --- Power Tier: Wall / Bench ($12) ---
  {
    id: 'wall_brick',
    slot: 'P0',
    role: 'Bench / Backyard Wall Supply',
    partName: 'UL-Listed 12 V 3 A – 5 A DC Power Supply (e.g., Adafruit PID 352)',
    sku: 'Adafruit PID 352 (12 V 5 A) or UL 12 V 3 A',
    priceMin: 12.0,
    priceMax: 24.95,
    vendorLabel: 'Adafruit ↗',
    vendorUrl: 'https://www.adafruit.com/product/352',
    note: 'Feeds Wago A (+12 V) and Wago B (GND) directly. Never use a standard 5 V USB power bank (auto-shutoff during 30-min rest).',
    category: 'power_wall',
  },

  // --- Power Tier G1: Global South CO2-Only Solar ($54-$66 + $18-$28 IP65 box) ---
  {
    id: 'solar_20w_g1',
    slot: 'P1',
    role: '20 W Outdoor Solar Panel (Tier G1)',
    partName: '20 W 12 V Monocrystalline Rigid Solar Panel (Tempered Glass, IP65 J-Box)',
    sku: '20 W 12 V Monocrystalline (18 Vmp)',
    priceMin: 18.0,
    priceMax: 24.0,
    vendorLabel: 'Renogy / Local Solar ↗',
    vendorUrl: 'https://www.renogy.com/search.php?search_query=20w+solar+panel',
    note: 'Sits directly outdoors in rain & sun on a ground stake 15–30 cm above soil—no shed needed.',
    category: 'power_g1',
  },
  {
    id: 'renogy_g1',
    slot: 'P2',
    role: 'Zero-Solder Solar Controller (Built-In LVD)',
    partName: 'Renogy Wanderer 10 A PWM Controller (Screw Terminals + Built-In LVD)',
    sku: 'Renogy RNG-CTRL-WND10',
    priceMin: 22.0,
    priceMax: 24.0,
    vendorLabel: 'Renogy ↗',
    vendorUrl: 'https://www.renogy.com/wanderer-10a-12v-24v-pwm-negative-ground-charge-controller/',
    note: 'Screwdriver wiring with built-in load disconnect and SLA/LiFePO₄ selector. Avoid $8 backlit-LCD blue PWM bricks (7.2 Wh/d idle waste).',
    category: 'power_g1',
  },
  {
    id: 'sla_7ah_g1',
    slot: 'P3',
    role: 'Locally Sourced Battery + Vented IP65 Box',
    partName: '12 V 7 Ah AGM SLA Battery (42 Wh @ 50% DoD) + White IP65 Box + PG9/11 Glands + M12 ePTFE Breather + Silica Gel',
    sku: '12 V 7 Ah AGM SLA + IP65 Box (280×190×130 mm) + M12 ePTFE',
    priceMin: 32.0,
    priceMax: 48.0,
    vendorLabel: 'Local UPS / Hardware ↗',
    vendorUrl: 'https://www.amazon.com/s?k=IP65+weatherproof+junction+box+280x190x130',
    note: 'Tuck box under tilted solar panel on pavers 15–25 cm high, ≥2.0 m downwind. Certified Pb recycling required (1–2 yr hot tropics / 2–3 yr temperate).',
    warningBadge: 'VENTED BOX · RECYCLE Pb',
    category: 'power_g1',
  },

  // --- Power Tier G2: Global South CO2+CH4 Solar ---
  {
    id: 'solar_30w_g2',
    slot: 'P1',
    role: '30 W Outdoor Solar Panel (Tier G2)',
    partName: '30 W 12 V Monocrystalline Rigid Solar Panel (Tempered Glass, IP65 J-Box)',
    sku: '30 W 12 V Monocrystalline (18 Vmp)',
    priceMin: 26.0,
    priceMax: 34.0,
    vendorLabel: 'Renogy / Local Solar ↗',
    vendorUrl: 'https://www.renogy.com/30-watt-12-volt-monocrystalline-solar-panel/',
    note: 'Auto-sized to 30 W to keep CH₄ heater net-positive (15.00 > 14.84 Wh/d) even at 1.0 PSH overcast.',
    category: 'power_g2',
  },
  {
    id: 'renogy_g2',
    slot: 'P2',
    role: 'Zero-Solder Solar Controller (Built-In LVD)',
    partName: 'Renogy Wanderer 10 A PWM Controller (Screw Terminals + Built-In LVD)',
    sku: 'Renogy RNG-CTRL-WND10',
    priceMin: 22.0,
    priceMax: 24.0,
    vendorLabel: 'Renogy ↗',
    vendorUrl: 'https://www.renogy.com/wanderer-10a-12v-24v-pwm-negative-ground-charge-controller/',
    note: '2.88 Wh/d quiescent draw; 0.50 PWM derating verified in Lean 4 Theorem F7.2.',
    category: 'power_g2',
  },
  {
    id: 'sla_12ah_g2',
    slot: 'P3',
    role: '12 Ah Battery + Vented IP65 Box',
    partName: '12 V 12 Ah AGM SLA (72 Wh @ 50% DoD) or 12.8 V 12 Ah LiFePO₄ + White IP65 Box + Glands + M12 ePTFE Breather',
    sku: '12 V 12 Ah AGM SLA (~$25) or LiFePO₄ (~$42) + IP65 Box (~$22)',
    priceMin: 40.0,
    priceMax: 70.0,
    vendorLabel: 'Local UPS / Hardware ↗',
    vendorUrl: 'https://www.amazon.com/s?k=12V+12Ah+AGM+SLA+battery',
    note: '~4.8 d zero-sun buffer on AGM (~8.3 d on LiFePO₄). Keep dry-shore ≥2.0 m downwind; never charge LiFePO₄ < 0 °C.',
    warningBadge: 'VENTED BOX · RECYCLE Pb',
    category: 'power_g2',
  },

  // --- Power Tier W1: Plug-and-Play Solar (NA / EU) ---
  {
    id: 'solar_30w_w1',
    slot: 'P1',
    role: '30 W Outdoor Solar Panel (Tier W1)',
    partName: '30 W 12 V Monocrystalline Rigid Solar Panel (Tempered Glass, IP65 J-Box)',
    sku: '30 W 12 V Monocrystalline (18 Vmp)',
    priceMin: 30.0,
    priceMax: 38.0,
    vendorLabel: 'Renogy ↗',
    vendorUrl: 'https://www.renogy.com/30-watt-12-volt-monocrystalline-solar-panel/',
    note: 'Sits uncovered outdoors on stake 15–30 cm above ground; shades the IP65 battery box tucked underneath.',
    category: 'power_w1',
  },
  {
    id: 'victron_w1',
    slot: 'P2',
    role: 'MPPT Solar Controller (Phone App Presets)',
    partName: 'Victron SmartSolar MPPT 75/10 (75 V Max, Screw Terminals, Built-In LVD)',
    sku: 'Victron SCC075010060R (75/10)',
    priceMin: 62.0,
    priceMax: 68.0,
    vendorLabel: 'Victron / Amazon ↗',
    vendorUrl: 'https://www.victronenergy.com/solar-charge-controllers/smartsolar-75-10-75-15-100-15-100-20',
    note: '1-tap LiFePO₄ / AGM app presets; 0.65 MPPT derating yields 19.50 Wh/d @ 1.0 PSH and 29.25 Wh/d @ 1.5 PSH. Must go inside IP65 box.',
    category: 'power_w1',
  },
  {
    id: 'lfp_12ah_w1',
    slot: 'P3',
    role: 'Long-Life LiFePO₄ Battery + IP65 Enclosure',
    partName: '12.8 V (4S) 12 Ah LiFePO₄ (122.88 Wh @ 80% DoD) + White IP65 Box + PG9/11 Glands + M12 ePTFE Breather + Silica Gel',
    sku: '12.8 V 12 Ah LiFePO₄ + IP65 Box (280×190×130 mm)',
    priceMin: 60.0,
    priceMax: 70.0,
    vendorLabel: 'Amazon / Bioenno ↗',
    vendorUrl: 'https://www.amazon.com/s?k=12.8V+12Ah+LiFePO4+battery',
    note: '5–8+ yr lifespan (2,000–4,000 cycles) and zero lead. STRICTLY ABOVE 0 °C (32 °F) charging only—choose Cold Climate AGM below freezing!',
    warningBadge: 'NEVER CHARGE < 0 °C',
    category: 'power_w1',
  },

  // --- Power Tier Cold: Sub-Zero Cold Climate AGM ---
  {
    id: 'solar_30w_cold',
    slot: 'P1',
    role: '30 W Steep-Tilt Snow-Shed Solar Panel',
    partName: '30 W 12 V Monocrystalline Panel Mounted at Latitude + 15° (55–65° Snow-Shed Angle)',
    sku: '30 W 12 V Monocrystalline (Cold Voc ~25.23 V @ -20 °C)',
    priceMin: 30.0,
    priceMax: 38.0,
    vendorLabel: 'Renogy ↗',
    vendorUrl: 'https://www.renogy.com/30-watt-12-volt-monocrystalline-solar-panel/',
    note: 'Steep 55–65° mount helps snow slide off. Cold Voc rises to 25.23 V at -20 °C (-0.35%/°C tempco)—fully safe on Victron 75/10 & Pololu #4092.',
    category: 'power_cold',
  },
  {
    id: 'victron_cold',
    slot: 'P2',
    role: 'Cold-Rated MPPT Solar Controller (75 V Max)',
    partName: 'Victron SmartSolar MPPT 75/10 (Configured for AGM Absorption/Float)',
    sku: 'Victron SCC075010060R (75/10)',
    priceMin: 62.0,
    priceMax: 68.0,
    vendorLabel: 'Victron / Amazon ↗',
    vendorUrl: 'https://www.victronenergy.com/solar-charge-controllers/smartsolar-75-10-75-15-100-15-100-20',
    note: 'Handles cold Voc spikes effortlessly. House inside elevated white IP65 box with bottom-entry drip loops.',
    category: 'power_cold',
  },
  {
    id: 'agm_18ah_cold',
    slot: 'P3',
    role: 'Sub-Zero 18 Ah AGM SLA + Vented IP65 Box',
    partName: '12 V 18 Ah Deep-Cycle AGM SLA (108 Wh @ 50% DoD; -30..-50% Cold Derated) + White IP65 Box + M12 ePTFE Breather + Silica Gel',
    sku: '12 V 18 Ah AGM SLA + IP65 Box + M12 ePTFE Breather',
    priceMin: 56.0,
    priceMax: 74.0,
    vendorLabel: 'Local Battery / Hardware ↗',
    vendorUrl: 'https://www.amazon.com/s?k=12V+18Ah+AGM+SLA+battery',
    note: 'Safe to charge below 0 °C (unlike standard LiFePO₄). 3-season lid limit: servo stall-cutoff safely pauses cycles if freezing rain welds lid shut.',
    warningBadge: 'VENTED BOX · RECYCLE Pb',
    category: 'power_cold',
  },
];

export function getPowerTiers(mode: MeasurementMode): PowerTierSpec[] {
  const isCh4 = mode === 'co2_ch4_wetland';
  return [
    {
      id: 'wall_bench',
      code: 'BENCH / AC',
      title: 'Wall / Backyard Brick',
      subtitle: 'Best for 3-weekend bench & backyard shakedown',
      panelSpec: 'None (AC wall outlet)',
      controllerSpec: 'UL-listed 12 V 3–5 A brick into Wago A/B',
      batterySpec: 'None (continuous mains power)',
      priceMin: 12,
      priceMax: 25,
      loadWhDay: isCh4 ? 11.96 : 3.82,
      harvest1PshWhDay: null,
      harvest15PshWhDay: null,
      autonomyText: 'Continuous AC · Unlimited',
      climateNote: 'Keep wall brick in a weatherproof outdoor outlet cover; never use a 5 V USB power bank.',
      safetyPills: ['Never use 5 V USB power bank (auto-shutoff)', 'Dual inline fuses (10 A / 3 A) + USB-C blocker'],
    },
    {
      id: 'solar_global_south',
      code: isCh4 ? 'TIER G2 · AUTO-SIZED' : 'TIER G1 · SOLAR',
      title: isCh4 ? 'Global South Solar (Tier G2 · 30 W)' : 'Global South Solar (Tier G1 · 20 W)',
      subtitle: isCh4
        ? 'Auto-upgraded to 30 W / 12 Ah for CH₄ heater (100% solderless)'
        : 'Locally sourceable AGM SLA + Renogy 10 A PWM (100% solderless)',
      panelSpec: isCh4 ? '30 W 12 V monocrystalline' : '20 W 12 V monocrystalline',
      controllerSpec: 'Renogy Wanderer 10 A PWM (built-in LVD)',
      batterySpec: isCh4 ? 'Local 12 V 12 Ah AGM SLA (72 Wh) or LiFePO₄' : 'Local 12 V 7 Ah AGM SLA (42 Wh @ 50% DoD)',
      priceMin: isCh4 ? 88 : 72,
      priceMax: isCh4 ? 128 : 96,
      loadWhDay: isCh4 ? 14.84 : 6.7,
      harvest1PshWhDay: isCh4 ? 15.0 : 10.0,
      harvest15PshWhDay: isCh4 ? 22.5 : 15.0,
      autonomyText: isCh4 ? '~4.8 d AGM (~8.3 d LFP) zero-sun buffer' : '~6.3 d zero-sun buffer',
      climateNote: isCh4
        ? 'Includes IP65 box (~$22). Razor-thin +0.16 Wh/d margin at 1.0 PSH; comfortable 22.5 Wh/d at 1.5 PSH.'
        : 'Includes IP65 box (~$22). Comfortable +3.30 Wh/d surplus even at 1.0 PSH monsoon overcast.',
      safetyPills: ['Vent IP65 box ≥2.0 m downwind (SLA H₂)', 'Dry shore only + certified Pb recycling'],
    },
    {
      id: 'solar_plug_play',
      code: 'TIER W1 · MPPT',
      title: 'Plug-and-Play Solar (Tier W1 · LiFePO₄)',
      subtitle: 'Victron 75/10 app presets + 5–8+ yr zero-lead LiFePO₄',
      panelSpec: '30 W 12 V monocrystalline',
      controllerSpec: 'Victron SmartSolar MPPT 75/10 (75 V max)',
      batterySpec: '12.8 V 12 Ah LiFePO₄ (122.88 Wh @ 80% DoD)',
      priceMin: 152,
      priceMax: 176,
      loadWhDay: isCh4 ? 19.16 : 11.02,
      harvest1PshWhDay: 19.5,
      harvest15PshWhDay: 29.25,
      autonomyText: isCh4 ? '~6.4 d worst-case zero-sun buffer' : '~11.1 d worst-case zero-sun buffer',
      climateNote: 'Includes IP65 box (~$22). Zero lead; 5–8+ yr battery life if never charged below 0 °C.',
      safetyPills: ['NEVER charge standard LiFePO₄ below 0 °C', 'Tuck IP65 box under panel + 5 cm drip loops'],
    },
    {
      id: 'solar_cold_agm',
      code: 'SUB-ZERO · AGM',
      title: 'Cold-Climate Solar (< 0 °C AGM)',
      subtitle: 'Safe below freezing + 55–65° snow-shed tilt',
      panelSpec: '30 W 12 V @ latitude + 15° (55–65° tilt)',
      controllerSpec: 'Victron SmartSolar MPPT 75/10 (cold Voc safe)',
      batterySpec: '12 V 18 Ah AGM SLA (108 Wh @ 50% DoD)',
      priceMin: 148,
      priceMax: 180,
      loadWhDay: isCh4 ? 19.16 : 11.02,
      harvest1PshWhDay: 19.5,
      harvest15PshWhDay: 29.25,
      autonomyText: isCh4 ? '~3–4 d cold-derated buffer (-20 °C)' : '~5–7 d cold-derated buffer (-20 °C)',
      climateNote: 'Includes IP65 box (~$22). 3-season lid limit: firmware pauses safely if ice welds lid; polar night (<0.5 PSH) requires battery swaps.',
      safetyPills: ['Vent IP65 box ≥2.0 m downwind + recycle Pb', '3-season lid: stall-cutoff protects iced servo'],
    },
  ];
}

export interface SafetyRule {
  id: string;
  severity: 'terracotta' | 'amber' | 'cerulean';
  title: string;
  body: string;
}

export const HARD_SAFETY_RULES: SafetyRule[] = [
  {
    id: 'zero_silicone',
    severity: 'terracotta',
    title: '1. ZERO Silicone Anywhere Near TGS2611-E00',
    body: 'Never use silicone gaskets, RTV sealant, or silicone dielectric grease anywhere on the chamber or box. Outgassing siloxane vapors irreversibly poison the heated SnO₂ methane sensor. Use closed-cell EPDM foam gaskets, epoxy-potted magnets, and PTFE/PU vent tubing only.',
  },
  {
    id: 'wetland_pb',
    severity: 'terracotta',
    title: '2. Dry-Shore Battery Only + Vent SLA Boxes ≥2.0 m Downwind + Certified Pb Recycling',
    body: 'A 12 V 12 Ah AGM SLA battery holds ~2.5 kg of toxic lead and sulfuric acid. Never mount any battery or solar panel on the floating wetland ring (capsizes collar, pollutes marshes, causes 2–5× wave-pumping artifacts). Keep power boxes on dry upland shore above flood stage, fit a top-sidewall M12 ePTFE breather + 2 mm bottom weep hole sited ≥2.0 m DOWNWIND (prevents charging H₂ buildup and phantom CH₄ spikes), and return every spent battery to a certified recycler.',
  },
  {
    id: 'lifepo4_cold',
    severity: 'amber',
    title: '3. NEVER Charge Standard LiFePO₄ Below 0 °C (32 °F)',
    body: 'Charging standard lithium iron phosphate cells below freezing causes permanent lithium plating and internal cell damage. In freezing climates, use a 12 V 18 Ah AGM SLA battery or a certified low-temperature-cutoff / self-heating LiFePO₄ pack.',
  },
  {
    id: 'servo_highside',
    severity: 'cerulean',
    title: '4. High-Side Servo Switching Only (DFR0457 = Fan Only!) + Dual Fuses & Pinch Guard',
    body: 'Never low-side switch the DS3218MG servo with DFR0457—it back-feeds 6 V through SERVO_PWM and destroys ESP32-S3 GPIO. Always air-gap the 12 V input of the dedicated 6 V servo buck via the opto-isolated relay. Install both inline automotive fuses (10 A ≤10 cm from battery +; 3 A on LOAD+) and keep fingers clear of the 20.5 kg·cm automated lid.',
  },
  {
    id: 'usbc_backfeed',
    severity: 'amber',
    title: '5. Mandatory USB-C Back-Feed Protection',
    body: 'Never plug a laptop USB-C cable into the ESP32-S3 while Rail A +5 V is powering the board. Either keep a $4 inline USB-C Data-Only Power Blocker on your setup cable OR flip open the labeled "5V RUN / FLIP OPEN FOR USB-SETUP" Wago 221 lever first.',
  },
  {
    id: 'permits_non_safety',
    severity: 'cerulean',
    title: '6. Public-Park Permits & Non-Life-Safety Notice',
    body: 'Verify local park and wildlife-agency research permits before inserting collars or floating chambers on public land or protected marshes; never cut vegetation or disturb habitat (use the permit-free backyard twin-tub test for Weekend 3). This is an outdoor ecological research prototype—NEVER rely on it as an indoor air-quality, CO₂, CO, or explosive-methane life-safety alarm.',
  },
];

export interface AssemblyPhase {
  id: string;
  phaseLabel: string;
  title: string;
  badge: string;
  imageSrc: string;
  imageAlt: string;
  caption: string;
  steps: string[];
}

export const ASSEMBLY_PHASES: AssemblyPhase[] = [
  {
    id: 'phase_chamber',
    phaseLabel: 'PHASE 1 · MECHANICAL',
    title: 'Chamber Dome, Reflective Wrap & Dual-Mode Collar',
    badge: 'Soil & Floating Wetland Modes',
    imageSrc: '/sensors/chamber_collar_floating_vent.jpg',
    imageAlt: 'Side-by-side cutaway of Soil Mode and Floating Wetland Mode showing reflective dome, EPDM seal, inverted-J Xu vent tube with stainless bug mesh, flotation ring, ballast, and dry-shore power cable',
    caption: 'Fig 1 — Soil Mode (left) vs. Floating Wetland Mode (right). Both share the same reflective 5.4–6.3 L dome, zero-silicone EPDM gasket, 110° gravity-open hinge, and inverted-J 4 mm ID Xu vent tube.',
    steps: [
      'Cut an 8-inch (DN200, ID 200–202.7 mm) white PVC collar 10–12 cm tall, bevel the bottom edge 30–45°, and press it 5.0 cm into soil ≥24 h before logging so severed-root disturbance settles.',
      'Wrap the white dome exterior completely in 3 mm closed-cell foam + aluminized Mylar foil tape (albedo > 0.90) to block near-infrared solar heating (+5..+15 °C on bare plastic).',
      'Seat the 10×6 mm closed-cell EPDM sponge gasket (strictly silicone-free) around the rim and epoxy-pot the N52 magnet opposite the waterproof reed switch (LOW = SEALED).',
      'Fit the 150 mm × 4 mm ID PTFE/PU Xu vent tube pointing downward in an inverted-J under the dome rim with 100–200 µm stainless mesh over the tip (pressure τ_P < 0.26 s, diffusive CH₄ loss < 0.022%).',
      'For Floating Wetland Mode, clip the collar into a closed-cell EVA foam donut with a 120 mm submerged PVC water-seal skirt and 300 g 316 stainless bottom ballast ring, tethered loosely to a bank stake.',
    ],
  },
  {
    id: 'phase_wiring',
    phaseLabel: 'PHASE 2 · ZERO-SOLDER WIRING',
    title: 'Color-Coded Wago 221 Star Ground & Snap-In STEMMA QT',
    badge: 'Zero Soldering (CO₂ Core)',
    imageSrc: '/sensors/wago_lever_nut_wiring.jpg',
    imageAlt: 'Three-step Wago 221 lever-nut tutorial alongside color-coded Red +12 V, Black GND star ground, Yellow +5 V distribution blocks and snap-in STEMMA QT sensor chain',
    caption: 'Fig 2 — Solderless wiring workflow: flip the orange Wago 221 lever UP, insert 11 mm of stripped wire, snap DOWN, and tug-test. Sensors daisy-chain with keyed snap-in STEMMA QT cables.',
    steps: [
      'Wago Block A (Red +12 V): Controller LOAD+ → 3 A inline blade fuse → Rail A 5 V buck IN+ and Opto-Relay COM. Wire Opto-Relay NO → Rail B 6 V servo buck IN+ (0.000 mA idle standby).',
      'Wago Block B (Black GND 5-Port Star): Join Controller LOAD−, Rail A IN−/OUT−, Rail B IN−/OUT−, ESP32 GND, Opto-Relay GND, Fan FET GND, and Servo − at one clean star point.',
      'Wago Block C (Yellow +5 V): Rail A 5.00 V OUT+ → Opto-Relay VCC, Fan FET V+, optional TGS2611-E00 5 V, and a clearly labeled "5V RUN / FLIP OPEN FOR USB-SETUP" lever to ESP32 5 V.',
      'Clamp the 39–47 Ω 0.5 W resistor inline with the Sunon 30 mm mixing fan using a 2-port Wago 221 so the fan runs whisper-quiet at ~3.0 V DC (zero PWM acoustic hum into SCD-41).',
      'Snap the STEMMA QT chain together (ESP32 → SCD-41 → SHT45 → BMP580 → DS3231 → optional ADS1115). Never attach an unmodified SparkFun Qwiic 2.2 kΩ board (pushes I_OL to 3.93 mA > 3.00 mA).',
    ],
  },
  {
    id: 'phase_outdoor',
    phaseLabel: 'PHASE 3 · OUTDOOR SOLAR & WEATHERPROOFING',
    title: 'Dry-Ground Solar Mounting, Shaded IP65 Box & 5 cm Drip Loops',
    badge: 'No Custom Shed Needed',
    imageSrc: '/sensors/solar_enclosure_drip_loop.jpg',
    imageAlt: 'Tilted rainproof solar panel mounted on ground stake shading a white IP65 weatherproof battery box on pavers 15 to 25 cm above ground, with top-sidewall ePTFE breather and zoomed 5 cm bottom-entry cable drip loop',
    caption: 'Fig 3 — The solar panel lives uncovered in rain and sun; the battery, charge controller, and buck regulators sit inside a white IP65 box tucked right underneath on pavers with bottom-entry 5 cm drip loops.',
    steps: [
      'Stake the rigid 20–30 W monocrystalline solar panel 15–30 cm above ground (blocks mud splash) facing the equator at your latitude angle (or latitude + 15° / 55–65° where snow falls).',
      'Place the white/light-gray IP65 hinged box directly beneath the tilted panel (free rain umbrella + sunshade) elevated 15–25 cm on garden pavers above puddles, sited ≥2.0–3.0 m poleward and downwind of the collar.',
      'Install the 10 A inline ATC blade fuse within 10 cm of the battery + terminal before connecting to the charge controller BATT+/− screws.',
      'Drill PG9/PG11 nylon cable glands ONLY through the bottom face of the IP65 box and form a 5 cm downward drip loop on every wire so rainwater drips off instead of wicking inside.',
      'Install a top-sidewall M12 IP68 hydrophobic ePTFE breather plug, a 2 mm stainless-mesh bottom drain weep hole, and a 50 g silica-gel pack inside the box; sleeve ground cables in 1/4" split loom where rodents exist.',
    ],
  },
];

export const WEATHER_LIMITS = [
  {
    title: 'Rain & Monsoons',
    status: 'Designed For',
    tone: 'emerald' as const,
    text: '110° open lid lets natural rain wet the collar soil; reflective dome sheds rain during 8–15 min closures. Inverted-J Xu vent with 100–200 µm stainless mesh blocks raindrops and spiders.',
  },
  {
    title: 'Snow & Sub-Zero (< 0 °C)',
    status: '3-Season Lid · AGM Only',
    tone: 'amber' as const,
    text: 'Swap LiFePO₄ for 18 Ah AGM SLA below 0 °C. The 20.5 kg·cm servo cannot break freezing-rain ice welds or >5–10 cm snowpack—firmware 4.0 s stall-cutoff protects the motor and safely skips frozen cycles.',
  },
  {
    title: 'Wind & Coastal Salt Spray',
    status: '316SS Hardware',
    tone: 'cerulean' as const,
    text: 'Use 316 stainless hardware and ballast near salt water, keep electronics inside the vented IP65 box, freshwater-wipe exteriors quarterly, and never use silicone dielectric grease.',
  },
  {
    title: 'Closed Rainforest Understory',
    status: 'Canopy Gap Required',
    tone: 'amber' as const,
    text: 'Dense rainforest floor receives only 1–5% of open-sky sun (~0.05–0.25 PSH/day), too dark for small panels. Pole-mount the panel in a canopy gap or run periodic battery-swap campaigns.',
  },
];

export const MAINTENANCE_CADENCE = [
  {
    interval: 'Every 2–4 Weeks',
    subtitle: 'Walk-By BLE Sync',
    duration: '5–10 min',
    items: [
      'Walk-by BLE sync on Android (once out of Alpha); check battery %, QA Grade A/B rate, reed-switch errors, and REJECTED_HUMIDITY_CONFOUND rate.',
      'Wipe dust, pollen, bird droppings, or coastal salt film off the solar panel glass.',
      'Brush leaves/mud off the closed-cell EPDM gasket and check that the Xu vent bug mesh is clear.',
      'Trim tall grass or weeds growing inside the soil collar (living foliage inside a dark chamber distorts CO₂ respiration).',
    ],
  },
  {
    interval: 'Every 3 Months',
    subtitle: 'Quarterly Field Check',
    duration: '15–20 min',
    items: [
      'Replace or oven-dry the 50 g silica-gel pack in the power box; verify M12 ePTFE breather and bottom 2 mm weep hole are unobstructed.',
      'Inspect DS3218MG servo horn screws, PTFE hinge bushings, and bottom cable glands.',
      'Spot-check open-air SCD-41 baseline (~420–440 ppm), TGS2611-E00 zero-drift trend, and microSD free space; freshwater-wipe coastal units.',
    ],
  },
  {
    interval: 'Every 6–12 Months',
    subtitle: 'Annual Refresh',
    duration: '30–45 min',
    items: [
      'Replace closed-cell EPDM lid gasket if flattened or cracked (~$3, strictly silicone-free).',
      'Patch or re-wrap weathered aluminized Mylar foil tape to keep albedo > 0.90.',
      'Battery lifecycle: recycle & replace AGM SLA every 1–2 yr (hot tropics) or 2–3 yr (temperate); LiFePO₄ lasts 5–8+ yr if never charged < 0 °C.',
      'Every 2–3 yr, replace TGS2611-E00 in high-VOC environments (charcoal filter saturation) and run a fresh-air/co-location check on SCD-41.',
    ],
  },
];

export const VALIDATION_WEEKENDS = [
  {
    weekend: 'Weekend 1',
    title: 'Dry vs. Watered Soil ("Birch Effect")',
    setup: 'Backyard or lawn; install 2 collars ≥24 h prior; water Collar B with 1.5 L 1–2 h before logging.',
    co2Expected: 'Dry 0.5–2.5 → Watered 3.0–9.0 µmol m⁻² s⁻¹',
    ch4Expected: '−1 to +2 mg C m⁻² d⁻¹ (below TGS2611 MDF)',
    passCriteria: 'R² ≥ 0.96, |ΔT| < 1.5 °C, clean 2–4× wet/dry CO₂ jump, zero false CH₄ positives (GRADE_A_NEAR_ZERO).',
  },
  {
    weekend: 'Weekend 2',
    title: 'Warm Active Compost / Wet Mulch Pile',
    setup: '10–12 min closure over warm active compost with early-stop saturation guard enabled.',
    co2Expected: '10–45 µmol m⁻² s⁻¹ (concave HMR curvature)',
    ch4Expected: '30–500+ mg C m⁻² d⁻¹ (+3–40+ ppm)',
    passCriteria: 'Validates non-linear HMR curve fit, early-stop guard, and TGS2611-E00 CH₄ ramp + water-vapor compensation at >85% RH.',
  },
  {
    weekend: 'Weekend 3',
    title: 'Salinity–Methane Contrast (Floating Ring)',
    setup: 'High-salinity estuary (~25–30 ppt) vs. freshwater marsh (<5 ppt)—or permit-free Backyard Paired-Tub Mesocosm (two sunlit tubs with 10–15 cm submerged soil+compost equilibrated 2–3 weeks: rainwater vs. 25–30 ppt marine aquarium salt mix).',
    co2Expected: 'Saline −1.0 to +3.0 · Fresh +1.0 to +8.0 µmol m⁻² s⁻¹',
    ch4Expected: 'Saline 1–15 (sulfate-inhibited) vs. Fresh 50–350+ mg C m⁻² d⁻¹',
    passCriteria: 'Reproduces classic sulfate-inhibition salinity gradient (Fresh ≫ Saline) and separates live EBULLITION_EVENT bubble steps from smooth CO₂.',
  },
];
