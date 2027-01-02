export type MeasurementMode = 'co2_core' | 'co2_ch4_wetland';
export type McuOption = 'feather_s3' | 'devkitc_s3';
export type PowerTierId = 'wall_bench' | 'solar_global_south' | 'solar_plug_play' | 'solar_cold_agm';

export interface VendorLink {
  label: string;
  url: string;
}

export interface BomItem {
  id: string;
  slot: string;
  role: string;
  partName: string;
  sku: string;
  priceMin: number;
  priceMax: number;
  vendorLinks: VendorLink[];
  note: string;
  warningBadge?: string;
  category:
    | 'core'
    | 'mcu_feather'
    | 'mcu_devkitc'
    | 'ch4'
    | 'floating'
    | 'power_wall'
    | 'power_g1'
    | 'power_g2'
    | 'power_g2_50w'
    | 'power_g2_60w'
    | 'power_w1'
    | 'power_cold';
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
  // --- MCU Choices ---
  {
    id: 'mcu_feather_s3',
    slot: '01',
    role: 'Primary Solar MCU + Terminal Wing',
    partName: 'Adafruit Feather ESP32-S3 (8MB Flash · PID 5323) + Terminal Block FeatherWing (PID 2926)',
    sku: 'Adafruit PID 5323 / 1528-5323-ND ($17.50) + PID 2926 ($14.95)',
    priceMin: 32.45,
    priceMax: 32.45,
    vendorLinks: [
      { label: 'Feather S3 PID 5323 (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5323/16376065' },
      { label: 'Feather S3 PID 5323 (Adafruit) ↗', url: 'https://www.adafruit.com/product/5323' },
      { label: 'Terminal Wing (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/2926/5959339' },
      { label: 'Terminal Wing (Adafruit) ↗', url: 'https://www.adafruit.com/product/2926' },
    ],
    note: 'Recommended for solar: native USB (no CP2102N bridge), 80 MHz/light-sleep (<2 mA sleep floor), built-in STEMMA QT (GPIO 21 & 7 HIGH). Wire +5 V to "USB" terminal (NEVER BAT or 3V!). ~28 large 0.1" header joints (+15 on Pololu = ~43 total).',
    category: 'mcu_feather',
  },
  {
    id: 'mcu_devkitc_s3',
    slot: '01',
    role: 'Budget Pre-Soldered MCU + Screw Shield',
    partName: 'Pre-Soldered ESP32-S3-DevKitC-1 + Screw-Terminal Breakout Shield',
    sku: 'ESP32-S3-DevKitC-1 ($10) + Screw Shield ($7)',
    priceMin: 17.0,
    priceMax: 17.0,
    vendorLinks: [
      { label: 'Mouser DevKitC ↗', url: 'https://www.mouser.com/ProductDetail/Espressif-Systems/ESP32-S3-DevKitC-1-N8?qs=Wj%2FVkw3K%252BMCTHFMHLvA1pQ%3D%3D' },
      { label: 'Commodity Shield ↗', url: 'https://www.amazon.com/s?k=ESP32-S3-DevKitC-1+screw+terminal+breakout+shield' },
    ],
    note: 'Sold globally (~15 Pololu solder pins total). Adds +2.68 Wh/d AMS1117+CP2102N idle floor (auto-sizes G2 panel to 60 W!). Wire +5 V to "5V" pin; plug USB-C into UART port only. Seeed XIAO is NOT supported.',
    warningBadge: 'UART PORT · +2.68 Wh/d',
    category: 'mcu_devkitc',
  },

  // --- Shared Core Automated CO2 Flux Chamber Items ---
  {
    id: 'scd41',
    slot: '02',
    role: 'CO₂ Photoacoustic Sensor',
    partName: 'Adafruit SCD-41 STEMMA QT CO₂ Sensor',
    sku: 'Adafruit PID 5190 (I²C 0x62)',
    priceMin: 49.5,
    priceMax: 49.5,
    vendorLinks: [
      { label: 'Adafruit PID 5190 ↗', url: 'https://www.adafruit.com/product/5190' },
      { label: 'DigiKey (PID 5190) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5190/15194670' },
    ],
    note: 'Plug-and-play STEMMA QT. Mount on closed-cell EPDM grommets (never silicone). Volatile ASC disabled in firmware.',
    warningBadge: 'EPDM MOUNT ONLY',
    category: 'core',
  },
  {
    id: 'sht45',
    slot: '03',
    role: 'Precision T / RH Sensor (PTFE)',
    partName: 'Adafruit SHT45 with Factory Hydrophobic PTFE Filter (PID 6174) · Alt: PID 5665 (No PTFE)',
    sku: 'Adafruit PID 6174 ($13.50, 0x44) · In-stock alt: PID 5665 ($12.50)',
    priceMin: 13.5,
    priceMax: 13.5,
    vendorLinks: [
      { label: 'DigiKey (PID 6174) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/6174/25981346' },
      { label: 'Adafruit PID 6174 ↗', url: 'https://www.adafruit.com/product/6174' },
      { label: 'In-Stock Alt PID 5665 (Adafruit) ↗', url: 'https://www.adafruit.com/product/5665' },
      { label: 'In-Stock Alt PID 5665 (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5665/17799640' },
    ],
    note: 'Factory IP67 PTFE membrane (PID 6174) protects long-term >95% RH field runs. If PID 6174 is backordered, Adafruit PID 5665 (no PTFE cap) is a 100% I²C/firmware drop-in for bench & shakedown testing.',
    category: 'core',
  },
  {
    id: 'bmp580',
    slot: '04',
    role: 'Precision Barometer / Vent Monitor',
    partName: 'Adafruit BMP580 (BMP581-compatible) or BMP390 STEMMA QT',
    sku: 'Adafruit PID 6411 (0x47) or PID 4816 (0x77)',
    priceMin: 7.95,
    priceMax: 7.95,
    vendorLinks: [
      { label: 'BMP580 PID 6411 ↗', url: 'https://www.adafruit.com/product/6411' },
      { label: 'BMP390 Alt ↗', url: 'https://www.adafruit.com/product/4816' },
    ],
    note: 'Firmware configures 64× oversampling (OSR_CONFIG=0x70, 1 Hz NORMAL) for true ±0.08 Pa RMS vent-blockage diagnostics. Buy ONLY one (BMP580 or BMP390).',
    category: 'core',
  },
  {
    id: 'ds3231',
    slot: '05',
    role: 'Offline Precision RTC + Coin Cell',
    partName: 'Adafruit DS3231 ±2 ppm TCXO RTC (STEMMA QT) + CR1220 3 V Lithium Cell',
    sku: 'Adafruit PID 5188 (0x68, $13.95) + Panasonic CR1220 ($1.13)',
    priceMin: 15.08,
    priceMax: 15.08,
    vendorLinks: [
      { label: 'DS3231 PID 5188 ↗', url: 'https://www.adafruit.com/product/5188' },
      { label: 'Panasonic CR1220 (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/panasonic-energy/CR1220/269740' },
    ],
    note: 'Exact UTC timestamps offline; firmware checks/clears OSF oscillator-stop flag and enforces 24-hour mode. I²C pull-ups pass Lean 4 F7.5 (<2.61 mA < 3.00 mA across full 5-board chain).',
    category: 'core',
  },
  {
    id: 'microsd',
    slot: '06',
    role: '3.3 V Passive MicroSD Reader + High Endurance Card',
    partName: 'Adafruit MicroSD SPI 3V-Only Breakout (PID 4682) + 6× F-M Jumpers + 32 GB SanDisk High Endurance microSD',
    sku: 'Adafruit PID 4682 ($3.50) + 6× Jumpers + 32 GB High Endurance SD ($10–$12)',
    priceMin: 19.5,
    priceMax: 19.5,
    vendorLinks: [
      { label: 'MicroSD PID 4682 ↗', url: 'https://www.adafruit.com/product/4682' },
      { label: 'F-M Jumper Wires (Amazon) ↗', url: 'https://www.amazon.com/s?k=female+to+male+dupont+jumper+wires+20cm' },
      { label: '32 GB High Endurance SD (Amazon) ↗', url: 'https://www.amazon.com/s?k=SanDisk+32GB+High+Endurance+microSD+card' },
      { label: 'SanDisk Ind. 32 GB -40°C (Mouser) ↗', url: 'https://www.mouser.com/en/ProductDetail/SanDisk/SDSDQAF3-032G-XI?qs=F5EMLAvA7IDuINqXQWsrSg%3D%3D' },
    ],
    note: 'You need BOTH the reader board AND the memory card! Standard SanDisk 32 GB High Endurance (~$10–$12) is plenty for temperate/bench runs (no need to pay ~$36 for MAX Endurance); use Industrial -40..+85 °C only for Tier C1 sub-zero sites. Feather S3 SPI: CS=D10(10), SCK=SCK(36), MOSI=MO(35), MISO=MI(37).',
    category: 'core',
  },
  {
    id: 'stemma_cables',
    slot: '07',
    role: 'STEMMA QT Inter-Board Cable Set',
    partName: '3× Adafruit STEMMA QT 100 mm (PID 4210) + 1× 200 mm (PID 4401) [DevKitC swaps 1× 4210 for PID 4209 Male]',
    sku: 'PID 4210 (×3) + PID 4401 (×1) [+ PID 4209 on DevKitC]',
    priceMin: 3.8,
    priceMax: 3.8,
    vendorLinks: [
      { label: 'PID 4210 100mm (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4210/10230021' },
      { label: 'PID 4401 200mm (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4401/10824265' },
      { label: 'PID 4209 Male (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4209/10230003' },
    ],
    note: 'CRITICAL on DevKitC-1: PID 4209 Red wire MUST connect to 3V3 ONLY—NEVER +5 V (5 V destroys ESP32 I²C pins via ADS1115!).',
    warningBadge: 'RED WIRE -> 3V3 ONLY',
    category: 'core',
  },
  {
    id: 'power_rails_core',
    slot: '08',
    role: 'Dual-Rail Bucks, Solid-State Switch & Terminal Strips',
    partName: 'Pololu #2850 (5V 2.5A, $25.95) + Pololu #2809 (SV 4.5–40V Switch, $4.95) + Pololu #4092 (6V 5.5A, $44.95) + DFRobot DFR0457 (Fan Only) + TB-1510 / TB-1506 Strips + 2× Wago 221-412 + 220 Ω & 100 kΩ Resistors',
    sku: 'Pololu #2850 + #2809 + #4092 (QTY ×1 each) + DFR0457 + TB-1510/1506 + 100kΩ',
    priceMin: 95.15,
    priceMax: 95.15,
    vendorLinks: [
      { label: 'Pololu #2850 (5V) ↗', url: 'https://www.pololu.com/product/2850' },
      { label: 'Pololu #2809 (Switch) ↗', url: 'https://www.pololu.com/product/2809' },
      { label: 'Pololu #4092 (6V) ↗', url: 'https://www.pololu.com/product/4092' },
      { label: 'DFR0457 (DFRobot) ↗', url: 'https://www.dfrobot.com/product-1474.html' },
      { label: 'DFR0457 (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/dfrobot/DFR0457/7087194' },
      { label: 'TB-1510/1506 Strips ↗', url: 'https://www.amazon.com/s?k=TB-1510+TB-1506+dual+row+barrier+terminal+strip' },
      { label: 'Wago 221-412 ↗', url: 'https://www.amazon.com/s?k=Wago+221-412+lever+nut' },
      { label: '220 Ω & 100 kΩ Resistors ↗', url: 'https://www.amazon.com/s?k=220+ohm+100k+ohm+1%2F4W+metal+film+resistor+kit' },
    ],
    note: 'Order QTY ×1 each from Pololu ($75.85 verified Jan 2027). Zero mechanical relays! Wire Pololu #2809 CTRL to GPIO 5 with external 100 kΩ pull-down to Star GND (leave ON/OFF unconnected) for true hardware fail-safe OFF on reset/brownout (<10 µA). ~15 beginner through-hole solder pins on Pololu headers.',
    warningBadge: 'MINIMAL SOLDERING (~15 PINS)',
    category: 'core',
  },
  {
    id: 'servo_fan_reed',
    slot: '09',
    role: 'Waterproof Servo, Full-5V Quiet Fan & Reed Interlock',
    partName: 'DS3218MG / ANNIMOS 20 kg 180° IP66 Servo + Sunon MF30100V2-1000U-A99 (5 V 30×10 mm) + Littelfuse 59140-010 Reed + 4×2 mm N35 Magnet',
    sku: 'DS3218MG (180°) + Sunon MF30100V2-1000U-A99 + 59140-010 + 4×2mm N35',
    priceMin: 38.13,
    priceMax: 38.13,
    vendorLinks: [
      { label: 'DS3218MG 180° Servo (Amazon) ↗', url: 'https://www.amazon.com/s?k=DS3218MG+20kg+180+degree+waterproof+servo' },
      { label: 'Sunon 30mm 5V Fan (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/sunon-fans/MF30100V2-1000U-A99/10441404' },
      { label: 'Littelfuse 59140-010 (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/littelfuse-inc/59140-010/43977' },
      { label: '4×2 mm N35 Magnet (Amazon) ↗', url: 'https://www.amazon.com/s?k=4mm+x+2mm+N35+neodymium+disc+magnet' },
    ],
    note: 'Fan runs at full 5.0 V via DFR0457 (zero series-resistor cold-start stall trap!). Lid recess is 4.3 mm dia × 2.6 mm deep for a standard 4×2 mm N35/N42 axially magnetized disc magnet (do NOT use 6×2 mm magnets like Comus M1219-4); opens reliably at ≥1.5–2.0 mm rim lift.',
    warningBadge: 'DFR0457 = FAN ONLY',
    category: 'core',
  },
  {
    id: 'box2_electronics_pod',
    slot: '10',
    role: 'Box 2: Chamber-Side IP65 Dry Electronics Pod',
    partName: '1) White IP65 Junction Box (~150×110×70 mm) + 2) 4× PG7 & 1× PG9 Bottom Cable Glands + 3) M12 IP68 ePTFE Breather + 4) 20 g Silica Gel Packs',
    sku: '1) IP65 150×110×70 mm · 2) PG7/PG9 Glands · 3) M12 ePTFE · 4) 20 g Silica',
    priceMin: 29.1,
    priceMax: 29.1,
    vendorLinks: [
      { label: '1. IP65 Box 150×110×70 ↗', url: 'https://www.amazon.com/s?k=IP65+white+junction+box+150x110x70mm+solid+lid' },
      { label: '2. PG7/PG9 Gland Kit (Amazon) ↗', url: 'https://www.amazon.com/s?k=PG7+PG9+IP68+nylon+cable+gland+kit' },
      { label: '2a. PG7 Gland (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/phoenix-contact/1424495/7557542' },
      { label: '2b. PG9 Gland (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/phoenix-contact/1424496/7557555' },
      { label: '3. M12 ePTFE Breather ↗', url: 'https://www.digikey.com/en/products/detail/amphenol-ltw/VENT-PS1NBK-N8001/7898283' },
      { label: '4. 20 g Silica Gel ↗', url: 'https://www.amazon.com/s?k=20g+orange+indicating+silica+gel+desiccant+packets' },
    ],
    note: 'Mounts on chamber collar exterior (or 180° counterweight in floating mode), keeping MCU, MicroSD, bucks & switches bone-dry outside the condensing dome. Note: Amazon PG7/PG9 kits include locknuts + EPDM sealing washers; DigiKey Phoenix Contact glands need separate PG7/PG9 locknuts if the box wall is unthreaded.',
    category: 'core',
  },
  {
    id: 'chamber_shell',
    slot: '11',
    role: 'Chamber Dome, Collar, 3M 425/3340 Foil, EPDM Seal & DIY Hose Clamp Strap',
    partName: '1) 8-in (Sch 40/SDR-35) or DN200 PVC Collar (15–18 cm) + 2) FLAT 3 mm EPDM Foam Sheet (NOT cord!) + 3) HVAC 3M 425 or 3340 Foil Tape + 4) 6–8 mm EPDM Lid Seal (ZERO silicone!) + 5) DIY Cut-to-Length 1/2" Stainless Hose Clamp Strap Kit + 6) 4 mm ID PTFE Vent Tubing + 7) 400–600 µm (40-Mesh) 316SS Wire Screen + 8) White ASA Filament (3D Prints)',
    sku: '1) PVC Collar · 2) Flat 3 mm EPDM · 3) 3M 425/3340 · 4) EPDM Seal · 5) DIY 1/2" SS Clamp Strap · 6) PTFE Vent · 7) 40-Mesh · 8) White ASA',
    priceMin: 32.0,
    priceMax: 32.0,
    vendorLinks: [
      { label: '1. 8" PVC Collar Stub ↗', url: 'https://www.amazon.com/s?k=8+inch+schedule+40+PVC+pipe+1+foot' },
      { label: '2. FLAT 3 mm EPDM Sheet ↗', url: 'https://www.amazon.com/s?k=3mm+closed+cell+EPDM+foam+sheet+roll+non+adhesive' },
      { label: '3. 3M 425/3340 Foil Tape ↗', url: 'https://www.amazon.com/s?k=3M+425+aluminum+foil+tape+2+inch' },
      { label: '4. EPDM Lid Seal (No Silicone!) ↗', url: 'https://www.amazon.com/s?k=hollow+EPDM+D+bulb+weather+stripping+seal+6mm+8mm' },
      { label: '5. DIY 1/2" SS Clamp Strap Kit ↗', url: 'https://www.amazon.com/s?k=cut+to+length+stainless+steel+hose+clamp+kit+1%2F2+inch' },
      { label: '6. 4 mm ID PTFE Vent Tubing ↗', url: 'https://www.amazon.com/s?k=4mm+ID+6mm+OD+PTFE+tubing+1m' },
      { label: '7. 400–600 µm (40-Mesh) 316SS Screen ↗', url: 'https://www.amazon.com/s?k=316+stainless+steel+wire+mesh+40+mesh+sheet' },
      { label: '8. White ASA Filament ↗', url: 'https://www.amazon.com/s?k=white+ASA+1.75mm+filament' },
    ],
    note: 'All CAD parts fit ≤240×240 mm beds (add $45–$100 if outsourcing prints). Don’t want to saw PVC? Buy a pre-cut 6" stub OR print optional soil_collar_printable (160 mm) / wetland_skirt_printable (180 mm) in flux_chamber_lid.scad (100% solid white ASA/UV-PETG, best in EU_DN200_SN4 or US_8IN_SDR35; soft soil/wetlands only with trowel pre-slit—hard clay/rocky ground still needs PVC). Strictly ZERO silicone!',
    warningBadge: 'ZERO SILICONE · 400–600 µm MESH',
    category: 'core',
  },
  {
    id: 'hardware_coat_cables',
    slot: '12',
    role: 'Fuses, 16 AWG Cable, Ferrules, Conformal Coat & 316SS Fasteners',
    partName: '1) 2× Inline ATC Fuse Holders (10 A / 3 A) + 2) 5 m 16 AWG UV Cable + 3) 20 AWG PVC Hookup Wire + 4) Bootlace Ferrules & Battery Terminals + 5) MG Chemicals 419D Acrylic Conformal Coat ($24.66) + 6) 6×80 mm 316SS Hinge Shaft + 7) Exact 6×8×6 mm PTFE Bushings + 8) M4 Heat-Set Inserts + 9) 316SS M3/M4 Screws & Nylon-Insert Locknuts + 10) Silicone-Free Epoxy',
    sku: '1) ATC 10A/3A · 2) 16 AWG · 3) 20 AWG PVC · 4) Ferrules/Lugs · 5) MG 419D ($24.66) · 6) 6 mm Shaft · 7) 6×8×6 PTFE · 8) M4 Inserts · 9) 316SS + Locknuts · 10) Epoxy',
    priceMin: 74.66,
    priceMax: 74.66,
    vendorLinks: [
      { label: '1. ATC Fuse Holders ↗', url: 'https://www.amazon.com/s?k=inline+ATC+fuse+holder+16AWG+waterproof' },
      { label: '2. 16 AWG UV Cable ↗', url: 'https://www.amazon.com/s?k=16+AWG+2+conductor+UV+outdoor+cable' },
      { label: '3. 20 AWG PVC Hookup Wire ↗', url: 'https://www.amazon.com/s?k=20+AWG+stranded+PVC+hookup+wire+kit' },
      { label: '4. Ferrules & Spades/Ring Lugs ↗', url: 'https://www.amazon.com/s?k=bootlace+ferrule+and+insulated+spade+terminal+kit' },
      { label: '5. MG Chemicals 419D ($24.66) ↗', url: 'https://www.digikey.com/en/products/detail/mg-chemicals/419D-55ML/9657990' },
      { label: '6. 6 mm 316SS Shaft ↗', url: 'https://www.amazon.com/s?k=6mm+316+stainless+steel+round+rod+shaft' },
      { label: '7. 6×8×6 mm PTFE Bushings ↗', url: 'https://www.amazon.com/s?k=6mm+ID+8mm+OD+6mm+PTFE+sleeve+bearing+bushing' },
      { label: '8. M4 Heat-Set Inserts ↗', url: 'https://www.amazon.com/s?k=M4+brass+heat+set+threaded+inserts' },
      { label: '9. 316SS M3/M4 + Locknuts ↗', url: 'https://www.amazon.com/s?k=M3+M4+316+stainless+steel+socket+head+screw+locknut+assortment+kit' },
      { label: '10. Silicone-Free Epoxy ↗', url: 'https://www.amazon.com/s?k=JB+Weld+ClearWeld+2-part+epoxy' },
    ],
    note: 'Brush-coat Box 2 PCBs with silicone-free MG 419D ($24.66; flammable ground-only US shipping—non-US builders source locally; mask jacks/SD slot/sensors—NEVER coat gas sensors or use silicone 422C). Check battery terminal style (M5/M6 ring lugs for LiFePO₄ vs. F1/F2 spades for AGM), buy exact 6×8×6 mm PTFE bushings (avoid 10 mm oiled bronze unless degreased w/ IPA), and verify nylon-insert locknuts are included.',
    warningBadge: 'SILICONE-FREE 419D ONLY',
    category: 'core',
  },

  // --- Optional CH4 Wetland / Compost Module (+$48.50) ---
  {
    id: 'ads1115',
    slot: 'M1',
    role: '16-Bit ADC (Dual Single-Ended Ratiometric)',
    partName: 'Adafruit ADS1115 16-Bit ADC (STEMMA QT, VDD = 3.3 V ONLY)',
    sku: 'Adafruit PID 1085 (I²C 0x48) + 1× PID 4210 Cable',
    priceMin: 15.9,
    priceMax: 15.9,
    vendorLinks: [
      { label: 'Adafruit PID 1085 ↗', url: 'https://www.adafruit.com/product/1085' },
      { label: 'PID 4210 100mm (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4210/10230021' },
    ],
    note: 'Reads dual single-ended channels AIN0 (V_RL/2 ≤ 2.50 V) and AIN1 (Vc/2 ≈ 2.50 V) so Rs = 9,980·(V_AIN1/V_AIN0 − 1) cancels rail drift.',
    warningBadge: 'VDD = 3.3 V ONLY',
    category: 'ch4',
  },
  {
    id: 'tgs2611_e00',
    slot: 'M2',
    role: 'Charcoal-Filtered CH₄ Sensor & 2:1 Divider Kit',
    partName: '1) Figaro TGS2611-E00 + 2) 4× 4.99 kΩ ±0.1% Axial Metal-Film Resistors (TE YR1B4K99CC) + 3) 2× 100 nF X7R Caps + 4) 100 Ω Ferrite Bead + 5) TO-5 4-Pin Socket + 6) Perfboard PCB + 7) Shielded 4-Cond Lead',
    sku: '1) TGS2611-E00 (-E00 ONLY!) · 2) 4.99k 0.1% · 3) 100 nF · 4) 100 Ω Ferrite · 5) TO-5 · 6) Perfboard · 7) Shielded Lead',
    priceMin: 32.6,
    priceMax: 32.6,
    vendorLinks: [
      { label: '1a. TGS2611-E00 (Octopart) ↗', url: 'https://octopart.com/part/figaro/TGS2611-E00' },
      { label: '1b. TGS2611-E00 (RS) ↗', url: 'https://uk.rs-online.com/web/p/environmental-sensor-ics/1346647' },
      { label: '2. 4.99k 0.1% YR1B4K99CC ↗', url: 'https://www.digikey.com/en/products/detail/te-connectivity-passive-product/YR1B4K99CC/2390883' },
      { label: '3. 100 nF X7R Caps ↗', url: 'https://www.amazon.com/s?k=100nF+0.1uF+X7R+ceramic+capacitor+through+hole' },
      { label: '4. 100 Ω Ferrite Beads ↗', url: 'https://www.amazon.com/s?k=100+ohm+axial+ferrite+bead+through+hole' },
      { label: '5. TO-5 4-Pin Socket ↗', url: 'https://www.amazon.com/s?k=TO-5+4+pin+IC+socket' },
      { label: '6. Perfboard PCB ↗', url: 'https://www.amazon.com/s?k=2.54mm+double+sided+perfboard+prototype+PCB' },
      { label: '7. Shielded 4-Cond Cable ↗', url: 'https://www.amazon.com/s?k=22+AWG+4+conductor+shielded+cable' },
    ],
    note: 'Requires ~22 perfboard solder joints (v1.1 Carrier PCB planned, NOT yet published). Pre-bench MDF ~15–30+ mg C m⁻² d⁻¹ (wetland/compost hotspots—NOT upland soil CH₄ uptake). 24 h warmup flag enforced in firmware.',
    warningBadge: 'REQUIRES SOLDERING · -E00 ONLY',
    category: 'ch4',
  },

  // --- Optional Upgraded Floating Wetland Collar Kit (+$35-$45) ---
  {
    id: 'floating_ring',
    slot: 'F1',
    role: 'Upgraded OD 520 mm Floating Wetland Collar & Ballast',
    partName: '1) OD 520 × ID 220 × 90 mm Closed-Cell EVA Float + 2) 600–800 g 316SS Ballast Bars + 3) 4× M6 316SS Pins/Bolts + 4) UV Polyester Tether Rope (+ 3D-Printed Clamp Rings & Skirt)',
    sku: '1) Closed-Cell EVA Float · 2) 600–800 g 316SS Ballast · 3) M6 316SS Pins · 4) UV Tether',
    priceMin: 35.0,
    priceMax: 45.0,
    vendorLinks: [
      { label: '1. Closed-Cell EVA Foam ↗', url: 'https://www.amazon.com/s?k=high+density+closed+cell+EVA+foam+sheet+block' },
      { label: '2. 316SS Ballast Bars ↗', url: 'https://www.amazon.com/s?k=316+stainless+steel+flat+bar' },
      { label: '3. M6 316SS Pins/Bolts ↗', url: 'https://www.amazon.com/s?k=M6+316+stainless+steel+hex+bolts+nuts+washers' },
      { label: '4. UV Polyester Tether Rope ↗', url: 'https://www.amazon.com/s?k=4mm+UV+resistant+polyester+cord+rope' },
    ],
    note: 'Enlarged OD 520 mm collar delivers >2.8× righting stiffness vs OD 400 mm (Lean 4 F7.5); mount Box 2 at 180° opposite hinge as counterweight. Battery stays on dry shore! NEVER moor by the 16 AWG power cord — moor via the M6 float-clamp lugs (sliding guide poles or 3:1–5:1 Y-bridle rope) and route the power cable with 20–30% slack.',
    warningBadge: 'DRY-SHORE BATTERY · DEDICATED MOORING',
    category: 'floating',
  },

  // --- Power Tier: Wall / Bench ($16) ---
  {
    id: 'wall_brick',
    slot: 'P0',
    role: 'Bench / Backyard UL Wall Power Supply',
    partName: 'UL-Listed 12 V 5 A DC Power Supply (Adafruit PID 352 or UL 12 V 3–5 A)',
    sku: 'Adafruit PID 352 (12 V 5 A)',
    priceMin: 16.0,
    priceMax: 24.95,
    vendorLinks: [{ label: 'Adafruit PID 352 ↗', url: 'https://www.adafruit.com/product/352' }],
    note: 'Feeds Box 2 12 V input through the 3 A inline fuse. Keep wall brick in a weatherproof outlet cover outdoors. Never use a 5 V USB power bank!',
    category: 'power_wall',
  },

  // --- Power Tier G1: Global South CO2-Only Solar ($106-$122 incl Box 1) ---
  {
    id: 'solar_30w_g1',
    slot: 'P1',
    role: '30 W Outdoor Solar Panel (Tier G1)',
    partName: '30 W 12 V Monocrystalline Rigid Solar Panel (Tempered Glass, IP65 J-Box)',
    sku: 'Renogy RNG-30D-SS (30 W 12 V)',
    priceMin: 34.0,
    priceMax: 40.0,
    vendorLinks: [
      { label: 'Renogy 30 W (Amazon) ↗', url: 'https://www.amazon.com/s?k=Renogy+30W+12V+monocrystalline+solar+panel' },
      { label: 'Renogy 30 W Spec ↗', url: 'https://www.renogy.com/pages/30w-monocrystalline-solar-rigid-panels-rng-30d-ss-html' },
    ],
    note: 'Lives uncovered outdoors in rain & sun on a ground stake 15–30 cm high; harvests 15.00 Wh/d @ 1.0 PSH PWM (clears both Feather 11.09 & DevKitC 13.77 Wh/d).',
    category: 'power_g1',
  },
  {
    id: 'renogy_g1',
    slot: 'P2',
    role: 'Solar Charge Controller (Built-In LVD)',
    partName: 'Renogy Wanderer 10 A PWM Controller (Screw Terminals + Built-In LVD)',
    sku: 'Renogy RNG-CTRL-WND10',
    priceMin: 22.0,
    priceMax: 24.0,
    vendorLinks: [
      { label: 'Renogy Wanderer 10 A ↗', url: 'https://www.renogy.com/products/wanderer-10a-pwm-charge-controller' },
      { label: 'Wanderer 10 A (Amazon) ↗', url: 'https://www.amazon.com/s?k=Renogy+Wanderer+10A+PWM+charge+controller' },
    ],
    note: 'Connect Battery FIRST, PV second, Load LAST. Avoid $8 backlit-LCD blue PWM bricks (7.2 Wh/d idle waste).',
    category: 'power_g1',
  },
  {
    id: 'box1_g1',
    slot: 'P3',
    role: 'Box 1: 7–12 Ah AGM SLA + Vented Shore IP65 Enclosure',
    partName: 'Local 12 V 7 Ah (or 12 Ah) AGM SLA Battery + White IP65 Box (280×190×130 mm) + PG9/11 Glands + M12 ePTFE Breather + 50 g Silica Gel',
    sku: '12 V 7 Ah AGM (~$20) + Shore IP65 Box (~$30 w/ hardware)',
    priceMin: 50.0,
    priceMax: 58.0,
    vendorLinks: [
      { label: '12V 7Ah AGM Battery ↗', url: 'https://www.amazon.com/s?k=12V+7Ah+AGM+SLA+battery' },
      { label: 'IP65 Shore Box ↗', url: 'https://www.amazon.com/s?k=IP65+weatherproof+junction+box+280x190x130' },
      { label: 'PG9/PG11 Gland Kit (Amazon) ↗', url: 'https://www.amazon.com/s?k=PG9+PG11+IP68+nylon+cable+gland+kit' },
      { label: 'M12 ePTFE Breather ↗', url: 'https://www.digikey.com/en/products/detail/amphenol-ltw/VENT-PS1NBK-N8001/7898283' },
      { label: '50 g Silica Gel (Amazon) ↗', url: 'https://www.amazon.com/s?k=50g+indicating+silica+gel+desiccant+packets' },
    ],
    note: 'Tuck directly underneath tilted panel on pavers ≥2.0–3.0 m poleward & downwind. 3.79 d buffer on 7 Ah (6.50 d on 12 Ah). Recycle spent Pb.',
    warningBadge: 'VENTED BOX · RECYCLE Pb',
    category: 'power_g1',
  },

  // --- Power Tier G2: Global South CO2+CH4 Solar ($146-$172 Feather 50W | $156-$178 DevKitC 60W) ---
  {
    id: 'solar_50w_g2',
    slot: 'P1',
    role: '50 W Outdoor Solar Panel (Tier G2 · Feather S3)',
    partName: '50 W 12 V Monocrystalline Rigid Solar Panel (Tempered Glass, IP65 J-Box)',
    sku: 'Renogy RNG-50D-SS (50 W 12 V)',
    priceMin: 52.0,
    priceMax: 64.0,
    vendorLinks: [
      { label: 'Renogy 50 W (Amazon) ↗', url: 'https://www.amazon.com/s?k=Renogy+50W+12V+monocrystalline+solar+panel' },
      { label: 'Renogy 50 W (Direct) ↗', url: 'https://www.renogy.com/50-watt-12-volt-monocrystalline-solar-panel/' },
    ],
    note: 'Auto-sized for Feather S3 + 24/7 CH₄ heater: 50 W harvests 25.00 Wh/d > 23.09 Wh/d load @ 1.0 PSH (Lean 4 F7.5).',
    category: 'power_g2_50w',
  },
  {
    id: 'solar_60w_g2',
    slot: 'P1',
    role: '60 W Outdoor Solar Panel (Tier G2 · DevKitC-1)',
    partName: '60 W 12 V Monocrystalline Rigid Solar Panel (Required for DevKitC-1 + CH₄ @ 1.0 PSH)',
    sku: '60 W 12 V Monocrystalline Rigid Panel (IP65 J-Box)',
    priceMin: 62.0,
    priceMax: 70.0,
    vendorLinks: [
      { label: '60 W Rigid Panel (Commodity) ↗', url: 'https://www.amazon.com/s?k=60W+12V+monocrystalline+rigid+solar+panel' },
      { label: 'Renogy Panels ↗', url: 'https://www.renogy.com/solar-panels/' },
    ],
    note: 'Auto-upgraded to 60 W for DevKitC-1 (+2.68 Wh/d idle floor): harvests 30.00 Wh/d > 25.77 Wh/d load @ 1.0 PSH (a 50 W panel would be net-negative!).',
    warningBadge: '60 W REQUIRED FOR DEVKITC',
    category: 'power_g2_60w',
  },
  {
    id: 'renogy_g2',
    slot: 'P2',
    role: 'Solar Charge Controller (Built-In LVD)',
    partName: 'Renogy Wanderer 10 A PWM Controller (Screw Terminals + Built-In LVD)',
    sku: 'Renogy RNG-CTRL-WND10',
    priceMin: 22.0,
    priceMax: 24.0,
    vendorLinks: [
      { label: 'Renogy Wanderer 10 A ↗', url: 'https://www.renogy.com/products/wanderer-10a-pwm-charge-controller' },
      { label: 'Wanderer 10 A (Amazon) ↗', url: 'https://www.amazon.com/s?k=Renogy+Wanderer+10A+PWM+charge+controller' },
    ],
    note: '2.88 Wh/d quiescent draw; 0.50 PWM derating machine-checked in Lean 4 F7.5.',
    category: 'power_g2',
  },
  {
    id: 'box1_g2',
    slot: 'P3',
    role: 'Box 1: 18 Ah AGM SLA (or 12 Ah LFP) + Vented Shore IP65 Box',
    partName: 'Local 12 V 18 Ah AGM SLA (108 Wh @ 50% DoD) or 12.8 V 12 Ah LiFePO₄ + White IP65 Box (320×240×150 mm) + Glands + M12 ePTFE Breather + Silica Gel',
    sku: '12 V 18 Ah AGM (~$38) + Shore IP65 Box (~$34 w/ hardware)',
    priceMin: 72.0,
    priceMax: 84.0,
    vendorLinks: [
      { label: '12V 18Ah AGM (Commodity) ↗', url: 'https://www.amazon.com/s?k=12V+18Ah+AGM+SLA+battery' },
      { label: 'IP65 Shore Box 320×240 ↗', url: 'https://www.amazon.com/s?k=IP65+weatherproof+junction+box+320x240x150' },
      { label: 'PG9/PG11 Gland Kit (Amazon) ↗', url: 'https://www.amazon.com/s?k=PG9+PG11+IP68+nylon+cable+gland+kit' },
      { label: 'M12 ePTFE Breather ↗', url: 'https://www.digikey.com/en/products/detail/amphenol-ltw/VENT-PS1NBK-N8001/7898283' },
      { label: '50 g Silica Gel (Amazon) ↗', url: 'https://www.amazon.com/s?k=50g+indicating+silica+gel+desiccant+packets' },
    ],
    note: '4.68 d zero-sun buffer on 18 Ah AGM (5.32 d on 12 Ah LFP). Keep dry-shore ≥2.0 m downwind; recycle Pb.',
    warningBadge: 'VENTED BOX · RECYCLE Pb',
    category: 'power_g2',
  },

  // --- Power Tier W1: Plug-and-Play LiFePO4 Solar ($218 incl Box 1) ---
  {
    id: 'solar_50w_w1',
    slot: 'P1',
    role: '50 W Outdoor Solar Panel (Tier W1)',
    partName: '50 W 12 V Monocrystalline Rigid Solar Panel (Tempered Glass, IP65 J-Box)',
    sku: 'Renogy RNG-50D-SS (50 W 12 V)',
    priceMin: 54.0,
    priceMax: 62.0,
    vendorLinks: [
      { label: 'Renogy 50 W (Amazon) ↗', url: 'https://www.amazon.com/s?k=Renogy+50W+12V+monocrystalline+solar+panel' },
      { label: 'Renogy 50 W (Direct) ↗', url: 'https://www.renogy.com/50-watt-12-volt-monocrystalline-solar-panel/' },
    ],
    note: 'Shades Box 1 tucked underneath; harvests 32.50 Wh/d @ 1.0 PSH MPPT and 48.75 Wh/d @ 1.5 PSH.',
    category: 'power_w1',
  },
  {
    id: 'victron_w1',
    slot: 'P2',
    role: 'MPPT Solar Controller (75 V Max, App Presets)',
    partName: 'Victron SmartSolar MPPT 75/10 (1-Tap LiFePO₄/AGM Presets + Built-In LVD)',
    sku: 'Victron SCC075010060R (75/10)',
    priceMin: 64.0,
    priceMax: 68.0,
    vendorLinks: [
      { label: 'Victron 75/10 (Amazon) ↗', url: 'https://www.amazon.com/s?k=Victron+SmartSolar+MPPT+75%2F10' },
      { label: 'Victron 75/10 Spec ↗', url: 'https://www.victronenergy.com/solar-charge-controllers/smartsolar-mppt-75-10-75-15-100-15-100-20' },
    ],
    note: 'House inside Box 1 (terminals are IP22/IP43, not rainproof). Connect Battery FIRST, PV second, Load LAST.',
    category: 'power_w1',
  },
  {
    id: 'box1_w1',
    slot: 'P3',
    role: 'Box 1: 20 Ah LiFePO₄ + Shore IP65 Enclosure',
    partName: '12.8 V (4S) 20 Ah LiFePO₄ (204.8 Wh @ 80% DoD) + White IP65 Box (320×240×150 mm) + PG9/11 Glands + M12 ePTFE Breather + 50 g Silica',
    sku: '12.8 V 20 Ah LiFePO₄ (~$65) + Shore IP65 Box (~$35)',
    priceMin: 100.0,
    priceMax: 112.0,
    vendorLinks: [
      { label: '12.8V 20Ah LiFePO4 ↗', url: 'https://www.amazon.com/s?k=12.8V+20Ah+LiFePO4+battery' },
      { label: 'IP65 Shore Box 320×240 ↗', url: 'https://www.amazon.com/s?k=IP65+weatherproof+junction+box+320x240x150' },
      { label: 'PG9/PG11 Gland Kit (Amazon) ↗', url: 'https://www.amazon.com/s?k=PG9+PG11+IP68+nylon+cable+gland+kit' },
      { label: 'M12 ePTFE Breather ↗', url: 'https://www.digikey.com/en/products/detail/amphenol-ltw/VENT-PS1NBK-N8001/7898283' },
      { label: '50 g Silica Gel (Amazon) ↗', url: 'https://www.amazon.com/s?k=50g+indicating+silica+gel+desiccant+packets' },
    ],
    note: '7.47 d zero-sun buffer (Feather CO₂+CH₄), zero lead, 5–8+ yr life. STRICTLY > 0 °C charging only!',
    warningBadge: 'NEVER CHARGE < 0 °C',
    category: 'power_w1',
  },

  // --- Power Tier C1: Sub-Zero Cold Climate AGM ($202-$231 incl Box 1) ---
  {
    id: 'solar_50w_cold',
    slot: 'P1',
    role: '50 W Steep-Tilt Snow-Shed Solar Panel (Tier C1)',
    partName: '50 W 12 V Monocrystalline Panel Mounted @ Latitude + 15° (55–65° Snow Tilt)',
    sku: 'Renogy RNG-50D-SS (Cold Voc 25.23 V @ -20 °C)',
    priceMin: 54.0,
    priceMax: 62.0,
    vendorLinks: [
      { label: 'Renogy 50 W (Amazon) ↗', url: 'https://www.amazon.com/s?k=Renogy+50W+12V+monocrystalline+solar+panel' },
      { label: 'Renogy 50 W (Direct) ↗', url: 'https://www.renogy.com/50-watt-12-volt-monocrystalline-solar-panel/' },
    ],
    note: 'Cold Voc rises to 25.23 V @ -20 °C (-0.35%/°C)—safe on Victron 75/10, Pololu #2809 (40 V), #2850 (38 V), and #4092 (50 V).',
    category: 'power_cold',
  },
  {
    id: 'victron_cold',
    slot: 'P2',
    role: 'Cold-Rated MPPT Solar Controller (75 V Max)',
    partName: 'Victron SmartSolar MPPT 75/10 (AGM Preset + Built-In LVD)',
    sku: 'Victron SCC075010060R (75/10)',
    priceMin: 64.0,
    priceMax: 68.0,
    vendorLinks: [
      { label: 'Victron 75/10 (Amazon) ↗', url: 'https://www.amazon.com/s?k=Victron+SmartSolar+MPPT+75%2F10' },
      { label: 'Victron 75/10 Spec ↗', url: 'https://www.victronenergy.com/solar-charge-controllers/smartsolar-mppt-75-10-75-15-100-15-100-20' },
    ],
    note: 'House inside elevated white Box 1 with 5 cm bottom-entry drip loops.',
    category: 'power_cold',
  },
  {
    id: 'box1_cold',
    slot: 'P3',
    role: 'Box 1: Sub-Zero 20 Ah AGM SLA + Vented Shore IP65 Box',
    partName: '12 V 20 Ah Deep-Cycle AGM SLA (72 Wh usable @ -20 °C, -40% derated; opt 35 Ah) + White IP65 Box + M12 ePTFE Breather + 50 g Silica',
    sku: '12 V 20 Ah AGM (~$48) + Shore IP65 Box (~$36)',
    priceMin: 84.0,
    priceMax: 102.0,
    vendorLinks: [
      { label: '12V 20Ah AGM (Commodity) ↗', url: 'https://www.amazon.com/s?k=12V+20Ah+AGM+SLA+battery' },
      { label: 'IP65 Shore Box 320×240 ↗', url: 'https://www.amazon.com/s?k=IP65+weatherproof+junction+box+320x240x150' },
      { label: 'PG9/PG11 Gland Kit (Amazon) ↗', url: 'https://www.amazon.com/s?k=PG9+PG11+IP68+nylon+cable+gland+kit' },
      { label: 'M12 ePTFE Breather ↗', url: 'https://www.digikey.com/en/products/detail/amphenol-ltw/VENT-PS1NBK-N8001/7898283' },
      { label: '50 g Silica Gel (Amazon) ↗', url: 'https://www.amazon.com/s?k=50g+indicating+silica+gel+desiccant+packets' },
    ],
    note: 'Safe to charge below 0 °C. 4.67 d CO₂ / 2.63 d CO₂+CH₄ buffer at -20 °C (8.18 d / 4.60 d w/ 35 Ah). 3-season lid limit.',
    warningBadge: 'VENTED BOX · RECYCLE Pb',
    category: 'power_cold',
  },
];

export function getPowerTiers(mode: MeasurementMode, mcu: McuOption): PowerTierSpec[] {
  const isCh4 = mode === 'co2_ch4_wetland';
  const isDev = mcu === 'devkitc_s3';
  const baseChamber = isCh4 ? (isDev ? 22.89 : 20.21) : isDev ? 10.89 : 8.21;

  return [
    {
      id: 'wall_bench',
      code: 'BENCH / AC',
      title: 'Wall / Backyard Brick',
      subtitle: 'Best for 3-weekend bench & backyard shakedown',
      panelSpec: 'None (AC wall outlet)',
      controllerSpec: 'UL 12 V 3–5 A brick → 3 A fuse → Box 2',
      batterySpec: 'None (continuous mains power)',
      priceMin: 16,
      priceMax: 25,
      loadWhDay: baseChamber,
      harvest1PshWhDay: null,
      harvest15PshWhDay: null,
      autonomyText: 'Continuous AC · Unlimited',
      climateNote: 'Keep wall brick in a weatherproof outdoor outlet cover; never use a 5 V USB power bank (auto-shutoff).',
      safetyPills: ['Never use 5 V USB power bank (auto-shutoff)', '3 A inline load fuse + flip open 5V RUN lever before USB-C'],
    },
    {
      id: 'solar_global_south',
      code: isCh4 ? 'TIER G2 · AUTO-SIZED' : 'TIER G1 · SOLAR',
      title: isCh4
        ? `Global South Solar (Tier G2 · ${isDev ? '60 W' : '50 W'})`
        : 'Global South Solar (Tier G1 · 30 W)',
      subtitle: isCh4
        ? `Auto-sized ${isDev ? '60 W' : '50 W'} + 18 Ah AGM for 24/7 CH₄ heater`
        : '30 W + Renogy 10 A PWM + local 7–12 Ah AGM + Box 1',
      panelSpec: isCh4 ? (isDev ? '60 W 12 V mono' : '50 W 12 V mono') : '30 W 12 V mono',
      controllerSpec: 'Renogy Wanderer 10 A PWM (2.88 Wh/d)',
      batterySpec: isCh4 ? '12 V 18 Ah AGM (108 Wh) or 12 Ah LFP' : '12 V 7 Ah AGM (42 Wh; 12 Ah = 72 Wh)',
      priceMin: isCh4 ? (isDev ? 156 : 146) : 106,
      priceMax: isCh4 ? (isDev ? 178 : 172) : 122,
      loadWhDay: Number((baseChamber + 2.88).toFixed(2)),
      harvest1PshWhDay: isCh4 ? (isDev ? 30.0 : 25.0) : 15.0,
      harvest15PshWhDay: isCh4 ? (isDev ? 45.0 : 37.5) : 22.5,
      autonomyText: isCh4
        ? isDev
          ? '4.19 d AGM (4.77 d LFP) zero-sun buffer'
          : '4.68 d AGM (5.32 d LFP) zero-sun buffer'
        : isDev
          ? '3.05 d (5.23 d @ 12 Ah) zero-sun buffer'
          : '3.79 d (6.50 d @ 12 Ah) zero-sun buffer',
      climateNote: 'Includes Shore Box 1 IP65 + glands + ePTFE breather + silica. Net-positive at 1.0 PSH (Lean 4 F7.5).',
      safetyPills: ['Connect Battery FIRST, PV second, Load LAST', 'Vent Box 1 ≥2.0 m downwind + recycle Pb'],
    },
    {
      id: 'solar_plug_play',
      code: 'TIER W1 · MPPT',
      title: 'Plug-and-Play Solar (Tier W1 · 50 W LiFePO₄)',
      subtitle: '50 W + Victron 75/10 app presets + 20 Ah zero-lead LiFePO₄ + Box 1',
      panelSpec: '50 W 12 V monocrystalline',
      controllerSpec: 'Victron SmartSolar MPPT 75/10 (7.20 Wh/d max)',
      batterySpec: '12.8 V 20 Ah LiFePO₄ (204.8 Wh @ 80% DoD)',
      priceMin: 218,
      priceMax: 242,
      loadWhDay: Number((baseChamber + 7.2).toFixed(2)),
      harvest1PshWhDay: 32.5,
      harvest15PshWhDay: 48.75,
      autonomyText: isCh4
        ? isDev
          ? '6.81 d worst-case zero-sun buffer'
          : '7.47 d worst-case zero-sun buffer'
        : isDev
          ? '11.32 d worst-case zero-sun buffer'
          : '13.29 d worst-case zero-sun buffer',
      climateNote: 'Includes Shore Box 1 IP65. 5–8+ yr LiFePO₄ lifespan and zero lead if never charged below 0 °C.',
      safetyPills: ['NEVER charge standard LiFePO₄ below 0 °C', 'Connect Battery FIRST, PV second, Load LAST'],
    },
    {
      id: 'solar_cold_agm',
      code: 'TIER C1 · SUB-ZERO',
      title: 'Cold-Climate Solar (< 0 °C · 50 W AGM)',
      subtitle: '50 W @ 55–65° snow tilt + Victron 75/10 + 20 Ah AGM (-40% @ -20 °C)',
      panelSpec: '50 W 12 V @ latitude + 15° (snow tilt)',
      controllerSpec: 'Victron SmartSolar MPPT 75/10 (75 V cold Voc safe)',
      batterySpec: '12 V 20 Ah AGM (72 Wh usable @ -20 °C)',
      priceMin: 202,
      priceMax: 232,
      loadWhDay: Number((baseChamber + 7.2).toFixed(2)),
      harvest1PshWhDay: 32.5,
      harvest15PshWhDay: 48.75,
      autonomyText: isCh4
        ? isDev
          ? '2.39 d @ -20 °C (4.19 d w/ 35 Ah AGM)'
          : '2.63 d @ -20 °C (4.60 d w/ 35 Ah AGM)'
        : isDev
          ? '3.98 d @ -20 °C (6.97 d w/ 35 Ah AGM)'
          : '4.67 d @ -20 °C (8.18 d w/ 35 Ah AGM)',
      climateNote: 'Includes Shore Box 1 IP65. Safe to charge below 0 °C; 3-season lid limit (stall-cutoff protects iced servo).',
      safetyPills: ['Vent Box 1 ≥2.0 m downwind + recycle Pb', 'Connect Battery FIRST, PV second, Load LAST'],
    },
  ];
}

export const TGS2611_ASCII_SCHEMATIC = `Rail A +5.00 V (Box 2 +5V Bus) ─► [FB1: 100 Ω Ferrite] ─┬─ [C1: 100 nF X7R] ─► GND
                                                        ├─► TGS2611 Pin 4 (H+)   |  Pin 1 (H−) ─► Star GND
                                                        ├─► TGS2611 Pin 3 (S+)   |  Pin 2 (S−) ─► [R1: 4.99k 0.1%] ─┬─► ADS1115 AIN0 (≤2.50 V; ≤2.625 V @ 5.25 V!)
                                                        │                                                            ├─ [C2: 100 nF] ─► GND
                                                        │                                                            └─ [R2: 4.99k 0.1%] ─► Star GND
                                                        └─► [R3: 4.99k 0.1%] ─┬─► ADS1115 AIN1 (V_C / 2 ≈ 2.50 V)
                                                                              └─ [R4: 4.99k 0.1%] ─► Star GND
ADS1115 (PID 1085, VDD = 3.3 V ONLY via STEMMA QT, ADDR = GND [0x48]):
  Dual single-ended readout (AIN0-GND, AIN1-GND) -> R_L = 9,980 Ω -> R_S = R_L · (V_AIN1 / V_AIN0 - 1)`;

export const REQUIRED_TOOLS: string[] = [
  'Temperature-controlled soldering iron (350 °C) + 0.8 mm rosin-core solder (~15–43 large through-hole pins; zero SMD)',
  'Wire strippers (28–14 AWG), flush cutters, and a bootlace ferrule + insulated spade crimper (26–10 AWG)',
  '2.5 mm flathead & #1/#2 Phillips screwdrivers + 2.0 / 2.5 mm hex keys',
  'Digital multimeter (mandatory pre-power check: 5.00 V Rail A, 6.00 V Rail B, ≤2.50 V on AIN0/AIN1 before plugging MCU/sensors)',
  'Drill + 4–22 mm step drill bit (bottom-entry PG7/PG9 glands, M12 breather & 2 mm weep hole) + heat gun for adhesive heat-shrink',
  'USB-C data cable + access to a ≥240×240 mm FDM 3D printer (or local print service); PVC cutter/hacksaw + file optional if buying a pre-cut 6" stub or printing soil_collar_printable',
  'Shop prep materials: 90–99% isopropyl alcohol + lint-free swabs (clean PCBs before MG 419D), silicone-free painter’s/Kapton masking tape (mask jacks/SD slot during coating), and 220–400 grit sandpaper (smooth printed collar top 28 mm Z-seam)',
  'Field install materials: ruler/tape measure (for collar_height_cm to collar top rim), narrow garden trowel + flat wooden push-block (non-destructive 3D-printed collar insertion), 2–4 pavers/bricks + ground stake for Box 1 & solar panel, and (floating wetland mode) 1–2 vertical PVC/fiberglass/316SS guide poles OR 3–5 mm UV-polyester/Dyneema Y-bridle rope + shore T-post/deadweight anchor + UV zip ties/Velcro straps',
];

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
    body: 'Never use silicone gaskets, RTV sealant, silicone grease, or silicone conformal coat (422C) anywhere on the chamber or Box 2. Outgassing siloxane vapors irreversibly poison the heated SnO₂ sensor. Use hollow closed-cell EPDM D-bulb seals, silicone-free 3M 425 acrylic foil tape, MG Chemicals 419D acrylic conformal coat, and PTFE/PU vent tubing only.',
  },
  {
    id: 'wetland_pb',
    severity: 'terracotta',
    title: '2. Dry-Shore Box 1 Only + Vent SLA ≥2.0 m Downwind + Certified Pb Recycling',
    body: 'An AGM SLA battery holds ~2.5–6 kg of toxic lead and sulfuric acid. Never mount any battery or solar panel on the floating wetland collar. Keep Box 1 on dry upland shore above flood stage, fit a top-sidewall M12 ePTFE breather + 2 mm bottom weep hole sited ≥2.0–3.0 m poleward & DOWNWIND (prevents charging H₂ buildup and phantom CH₄ spikes), and return every spent battery to a certified recycler.',
  },
  {
    id: 'lifepo4_cold',
    severity: 'amber',
    title: '3. NEVER Charge Standard LiFePO₄ Below 0 °C (32 °F) & Follow Solar Connect Order',
    body: 'Sub-zero charging causes permanent lithium plating—use Tier C1 AGM SLA (or certified low-temp-cutoff LiFePO₄) below freezing. Always commission solar in strict order: 1) Battery FIRST (10 A fuse) → 2) Solar Panel (PV) → 3) Load LAST (3 A fuse); reverse to disconnect so live PV never surges 25.23 V into the controller or bucks.',
  },
  {
    id: 'servo_highside',
    severity: 'cerulean',
    title: '4. High-Side Solid-State Servo Switch Only (Pololu #2809 CTRL + 100 kΩ) + Dual Fuses',
    body: 'Never low-side switch the DS3218MG servo with DFR0457 (fan only!)—it back-feeds 6 V through SERVO_PWM and destroys ESP32 GPIO. Wire Pololu #2809 CTRL to GPIO 5 with an external 100 kΩ pull-down to Star GND (leave ON/OFF unconnected) for true hardware fail-safe OFF on reset/brownout (<10 µA) upstream of Pololu #4092, add a 220 Ω inline PWM resistor, install both ATC fuses (10 A ≤10 cm from battery +; 3 A on LOAD+), and keep fingers clear of the 20.5 kg·cm lid.',
  },
  {
    id: 'usbc_backfeed',
    severity: 'amber',
    title: '5. Mandatory USB-C Back-Feed, Feather "USB" Pin & 3.3 V STEMMA QT Protection',
    body: 'Never use a "$4 USB-C blocker" (cheap blockers cut data lines or break USB-C enumeration). Connect Rail A +5.00 V through the labeled "5V RUN — OPEN BEFORE PLUGGING USB-C" Wago 221-412 lever to the "USB" screw terminal on Feather PID 2926 (NEVER "BAT" or "3V"!) or "5V" on DevKitC-1, and ALWAYS flip it open before plugging USB (on DevKitC-1 use UART port, and wire PID 4209 Red to 3V3 ONLY!).',
  },
  {
    id: 'permits_non_safety',
    severity: 'cerulean',
    title: '6. Public-Park Permits & Non-Life-Safety Notice',
    body: 'Verify local park and wildlife-agency research permits before inserting collars or floating chambers on public land; never cut vegetation or disturb habitat (use the permit-free backyard twin-tub protocol for Weekend 3). This is an outdoor ecological research prototype—NEVER rely on it as an indoor air-quality, CO₂, CO, or explosive-methane life-safety alarm.',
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
    phaseLabel: 'PHASE 1 · MECHANICAL & PRINTABLE CAD',
    title: 'Parameterized Collar, 20° Rain-Shedding Dome & Hollow EPDM D-Bulb Seal',
    badge: 'Fits ≤240×240 mm 3D Printers',
    imageSrc: '/images/sensors/chamber_collar_floating_vent.jpg',
    imageAlt: 'Rev 2 cutaway of Soil Mode and Floating Wetland Mode showing 20-degree dome, hollow EPDM D-bulb seal, external 60 mm dual-disk Xu baffle with 400-600 um perimeter mesh, OD 520 mm EVA float, 15 cm skirt, 600-800 g ballast, and collar-mounted Box 2 dry pod',
    caption: 'Fig 1 — Rev 2 Soil Mode (left) vs. Floating Wetland Mode (right): 20° sloped dome with 3M 425 foil tape, hollow EPDM D-bulb seal, external 60 mm dual-disk Xu baffle (400–600 µm perimeter mesh), collar-mounted Box 2 dry pod, OD 520 mm EVA float with rigid clamp rings, 15 cm skirt, and 600–800 g 316SS ballast.',
    steps: [
      'Select your exact pipe standard in flux_chamber_lid.scad and firmware (SET_COLLAR_STD): US_8IN_SCH40 (OD 219.1, dome 3.893 L), US_8IN_SDR35 (OD 213.4, dome 3.828 L), or EU_DN200_SN4 (OD 200.0, dome 3.371 L). Either bevel the OUTSIDE bottom edge of a 15–18 cm PVC collar (best for hard clay/rocky soil) OR print optional zero-sawing soil_collar_printable (160 mm) / wetland_skirt_printable (180 mm) top-rim down in 100% solid bright-white ASA/UV-PETG (best in EU_DN200_SN4 or US_8IN_SDR35; soft soil/wetlands ONLY via trowel pre-slit + flat wood push-block — never hammer printed rims!). Insert ≥24 h prior and measure collar_height_cm from soil/water to the collar TOP RIM BEFORE slipping collar_ring on.',
      'Seat the 3 mm radial EPDM gasket inside collar_ring() and tighten the 316SS worm-gear hose clamp in its dedicated z = 9.5–23.0 mm band snug + 1/4 turn (~1.0–1.5 N·m screwdriver-tight — never socket-wrench tight!) so the collar-to-ring joint is completely airtight without creeping PETG.',
      'Wrap the 20° conical dome in 3 mm PE/EPDM foam + dead-soft HVAC UL-181A-P 3M 425 pure aluminum foil tape (silicone-free acrylic adhesive, >0.90 albedo). Install M4 heat-set brass inserts into the dome pads.',
      'Install the 6–8 mm hollow tubular EPDM D-bulb seal (1.4–2.7 N compression < 5.4 N lid weight), key lid_hinge_arm() and oldham_crank_disk() onto the 6×75 mm 316SS shaft, bolt on the outboard reed bracket + lid_magnet_ear(), and verify the reed switch opens (HIGH) at ≥1.5–2.0 mm rim lift. Keep the manual 180° storm-park lock UNLATCHED during automated logging (use lid weight + optional calibrated ≤2.0 N magnetic rim catch only!).',
      'Print the 2-piece support-free 60 mm dual-disk Xu baffle, wrap 400–600 µm (30–40 mesh) 316SS screen around its 10 mm perimeter gap (never fine mesh across a 4 mm tube tip!), and connect via drainable 150 mm × 4 mm ID PTFE tubing. For wetlands, clamp the OD 520×90 mm EVA float below z = 0 with 600–800 g 316SS ballast and bolt Box 2 onto the 180° counterweight plate.',
    ],
  },
  {
    id: 'phase_wiring',
    phaseLabel: 'PHASE 2 · BOX 2 DRY POD & MINIMAL SOLDERING',
    title: 'Barrier-Strip Star Ground, Pololu #2809 CTRL & Plug-In STEMMA QT',
    badge: '~15–43 Large Through-Hole Pins (Zero SMD)',
    imageSrc: '/images/sensors/wago_lever_nut_wiring.jpg',
    imageAlt: 'Rev 2.1 Box 2 Dry Pod wiring schematic showing Red +12 V bus (TB-1506, Pololu #2850, Pololu #2809 CTRL + 100 kOhm pull-down, Pololu #4092), Amber +5 V bus with inline Wago 221-412 5V RUN disconnect to Feather USB terminal, Green STEMMA QT sensor chain, and Black TB-1510 10-position Star Ground strip',
    caption: 'Fig 2 — Exact Rev 2.1 Box 2 Dry Pod schematic: Red (+12 V) on TB-1506, Pololu #2809 CTRL + 100 kΩ pull-down (hardware fail-safe OFF), single inline Wago 221-412 ("5V RUN — OPEN BEFORE PLUGGING USB-C") feeding Feather "USB" (+5 V) terminal, plug-in STEMMA QT chain, and Black Star Ground ONLY on TB-1510 (1 crimped wire/screw).',
    steps: [
      'Solder the included header/terminal pins onto Pololu #2850 (5 V Rail A), Pololu #2809 (SV 4.5–40 V switch), and Pololu #4092 (6 V Rail B), plus the inline 220 Ω servo PWM resistor and 100 kΩ CTRL pull-down (~15 large through-hole pins; +28 pins if soldering Feather headers).',
      'Mount all active electronics inside Box 2 (~150×110×70 mm IP65 pod) and brush-coat Box 2 PCBs with MG Chemicals 419D silicone-free acrylic conformal coat (masking USB, SD slot, STEMMA QT jacks, terminals—never coat gas sensors!).',
      'Terminate ALL Black ground wires strictly 1 wire/screw on TB-1510 Star Ground (ZERO red/amber wires on TB-1510!). Feed Rail A +5.00 V through the labeled Wago 221-412 ("5V RUN — OPEN BEFORE PLUGGING USB-C") to the "USB" screw terminal on Feather PID 2926 (NEVER "BAT" or "3V"!) or "5V" on DevKitC-1. Verify 5.00 V & 6.00 V with a multimeter BEFORE connecting the MCU!',
      'Wire Pololu #2809 CTRL → GPIO 5 (+ 100 kΩ to Star GND; leave ON/OFF open), SERVO_PWM (via 220 Ω) → GPIO 18 (Feather A0) / GPIO 4 (DevKitC), DFR0457 Fan (full 5.0 V Sunon MF30070V3) → GPIO 9 (Feather D9) / GPIO 7 (DevKitC), Reed → GPIO 14 (A4), and MicroSD PID 4682 SPI → Feather native CS=D10(10), SCK=SCK(36), MOSI=MO(35), MISO=MI(37) [DevKitC-1: 10/11/12/13].',
      'Snap the STEMMA QT sensor chain together (SCD-41 → SHT45 → BMP580 inside dome via bottom PG7 gland + EPDM grommet; DS3231 + optional ADS1115 inside Box 2). Firmware drives both Feather Rev B/C STEMMA QT power pins (GPIO 7 & 21) HIGH. On DevKitC-1, wire PID 4209 Red to 3V3 ONLY! Never attach unmodified SparkFun 2.2 kΩ boards.',
    ],
  },
  {
    id: 'phase_outdoor',
    phaseLabel: 'PHASE 3 · BOX 1 SHORE SOLAR & WEATHERPROOFING',
    title: 'Dry-Ground Solar Panel, Shaded Shore Box 1 & 5 cm Bottom-Entry Drip Loops',
    badge: '2-Box Architecture · No Custom Shed Needed',
    imageSrc: '/images/sensors/solar_enclosure_drip_loop.jpg',
    imageAlt: 'Tilted rainproof solar panel on ground stake shading white IP65 Box 1 on pavers 15 to 25 cm above ground, with top-sidewall ePTFE breather and zoomed 5 cm bottom-entry drip loop',
    caption: 'Fig 3 — Box 1 (Shore Power Box) sits directly beneath the rainproof solar panel on pavers ≥2.0–3.0 m poleward and downwind, sending ONLY 2-wire 16 AWG 12 V DC to Box 2 at the chamber.',
    steps: [
      'Stake the rigid 30–60 W monocrystalline solar panel 15–30 cm above ground facing the equator at latitude tilt (or latitude + 15° / 55–65° where snow falls), ≥2.0–3.0 m poleward and downwind of the collar.',
      'Place white IP65 Box 1 (battery + 10 A fuse + solar controller + 3 A fuse ONLY) directly beneath the tilted panel on garden pavers 15–25 cm above puddles.',
      'Drill PG9/PG11 nylon cable glands ONLY through the bottom face of both Box 1 and Box 2 and form a 5 cm downward drip loop on every wire so rainwater drips off instead of wicking inside.',
      'Install a top-sidewall M12 IP68 hydrophobic ePTFE breather plug, a 2 mm stainless-mesh bottom drain weep hole, and a 50 g silica-gel pack in Box 1 (20 g in Box 2); sleeve ground cables in 1/4" split loom where rodents exist.',
      'Commission in strict order: 1) Connect Battery FIRST (insert 10 A fuse, select AGM or LiFePO₄ preset) → 2) Connect Solar Panel (PV) → 3) Insert 3 A Load fuse LAST feeding the 2-wire 16 AWG umbilical to Box 2.',
      'Floating Wetland Mooring (NEVER Load the Power Cord!): Moor via two opposite M6 float-clamp lugs (at or below the waterline, never on the lid or Box 2) using either 1–2 vertical PVC/fiberglass/316SS guide poles (chamber slides up/down with floods while blocking wind drift) OR a 3–5 mm UV-polyester/Dyneema Y-bridle anchored ashore/to bottom deadweight with 3:1–5:1 scope. Keep Box 1 above the flood line and clip the 16 AWG cable loosely along the tether with 20–30% slack S-loops so the rope—never the wire—takes all wind/flood tension.',
    ],
  },
];

export const WEATHER_LIMITS = [
  {
    title: 'Rain & Showers (Honest Alpha Envelope)',
    status: 'Dry & Light Showers',
    tone: 'amber' as const,
    text: '20° sloped dome sheds rain during closures, but a 110° flip-back lid tilts its mouth 20° skyward when open—park lid closed (using the manual storm-park lock if high winds threaten, and remember to unlatch it before resuming automated logging!). A v2 mouth-down horizontal-swing 4-bar arm is planned for continuous monsoon sites.',
  },
  {
    title: 'Snow & Sub-Zero (< 0 °C)',
    status: '3-Season Lid · Tier C1 AGM',
    tone: 'amber' as const,
    text: 'Never charge standard LiFePO₄ < 0 °C—use Tier C1 20 Ah AGM SLA. Servo stall-cutoff protects the motor if freezing rain welds the lid; cold Voc (25.23 V @ -20 °C) is safely within Victron 75/10 & Pololu #2809/#2850/#4092 ratings.',
  },
  {
    title: 'Wind, Flooding & Coastal Salt Spray',
    status: 'Sheltered Wetlands · 316SS + 419D',
    tone: 'cerulean' as const,
    text: '5.4 N lid weight + optional calibrated ≤2.0 N magnetic rim catch resists light gusts; use 316SS hardware & MG 419D acrylic coat near salt water (zero silicone). In floating mode, moor via sliding guide poles or a 3:1–5:1 Y-bridle rope on the M6 clamp lugs (never load the 16 AWG power cord), and pull ashore ahead of severe onshore gales or debris-laden flash floods.',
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
    subtitle: 'Walk-By BLE Sync (Post-Alpha)',
    duration: '5–10 min',
    items: [
      'Walk-by BLE sync on Android (once validated on physical hardware); check battery %, QA Grade A/B rate, reed errors, and REJECTED_HUMIDITY_CONFOUND.',
      'Wipe dust, pollen, bird droppings, or coastal salt film off the solar panel glass.',
      'Brush leaves/mud off the hollow EPDM D-bulb seal and check that the 60 mm Xu baffle 400–600 µm perimeter mesh is clear.',
      'Trim tall grass or weeds inside the soil collar (living foliage inside a dark chamber distorts CO₂ respiration).',
    ],
  },
  {
    interval: 'Every 3 Months',
    subtitle: 'Quarterly Field Check',
    duration: '15–20 min',
    items: [
      'Replace or oven-dry silica-gel packs in Box 1 (50 g) and Box 2 (20 g); verify M12 ePTFE breathers and bottom 2 mm weep hole.',
      'Inspect DS3218MG servo horn, Oldham crank coupler, PTFE hinge bushings, and bottom cable glands.',
      'Spot-check open-air SCD-41 baseline (~420–440 ppm), TGS2611-E00 zero-drift trend, and microSD free space; freshwater-wipe coastal exteriors.',
    ],
  },
  {
    interval: 'Every 6–12 Months',
    subtitle: 'Annual Refresh',
    duration: '30–45 min',
    items: [
      'Replace hollow EPDM D-bulb seal if flattened or cracked (strictly silicone-free); patch 3M 425 aluminum foil tape.',
      'Battery lifecycle: recycle & replace AGM SLA every 1–2 yr (hot tropics) or 2–3 yr (temperate); LiFePO₄ lasts 5–8+ yr if never charged < 0 °C.',
      'Every 2–3 yr, replace TGS2611-E00 in high-VOC environments (charcoal filter saturation) and run a fresh-air/co-location check on SCD-41.',
    ],
  },
];

export const VALIDATION_WEEKENDS = [
  {
    weekend: 'Weekend 1',
    title: 'Dry vs. Watered Soil ("Birch Effect")',
    setup: 'Backyard or lawn; install 2 collars (5–10 cm deep, outer-beveled) ≥24 h prior; water Collar B with 1.5 L 1–2 h before logging.',
    co2Expected: 'Dry 0.5–2.5 → Watered 3.0–9.0 µmol m⁻² s⁻¹',
    ch4Expected: '−1 to +2 mg C m⁻² d⁻¹ (below TGS2611 MDF)',
    passCriteria: 'R² ≥ 0.96, |ΔT| < 1.5 °C, clean 2–4× wet/dry CO₂ jump, zero false CH₄ positives (GRADE_A_NEAR_ZERO).',
  },
  {
    weekend: 'Weekend 2',
    title: 'Mature Moist Compost / Mulch (20–30 °C Near-Ambient)',
    setup: '10–12 min closure over near-ambient (20–30 °C) mature moist compost with early-stop enabled—avoid steaming >35 °C thermophilic piles that saturate headspace to 100% RH.',
    co2Expected: '10–45 µmol m⁻² s⁻¹ (concave HMR curvature)',
    ch4Expected: '30–500+ mg C m⁻² d⁻¹ (+3–40+ ppm)',
    passCriteria: 'Validates non-linear HMR curve fit, T − T_d > 0.8 °C, early-stop guard, and TGS2611-E00 CH₄ ramp + water-vapor compensation.',
  },
  {
    weekend: 'Weekend 3',
    title: 'Salinity–Methane Contrast (Floating Ring)',
    setup: 'High-salinity estuary (25–30 ppt) vs. freshwater marsh (<5 ppt)—or permit-free Backyard Twin-Tub Mesocosm: two dark sun-warmed tubs with 50% iron-rich mineral soil + 50% compost/chopped grass inoculated with 0.5–1 L anoxic black pond/ditch mud, held ≥20–25 °C for 2–3 wk (4–6 wk if <18 °C) — rainwater vs. 25–30 ppt marine aquarium salt mix.',
    co2Expected: 'Saline −1.0 to +3.0 · Fresh +1.0 to +8.0 µmol m⁻² s⁻¹',
    ch4Expected: 'Saline 1–15 (sulfate-inhibited) vs. Fresh 50–350+ mg C m⁻² d⁻¹',
    passCriteria: 'Reproduces classic sulfate-inhibition salinity gradient (Fresh ≫ Saline) and separates live EBULLITION_EVENT bubble steps from smooth CO₂.',
  },
];
