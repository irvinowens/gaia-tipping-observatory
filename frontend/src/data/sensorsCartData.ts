import { McuOption, MeasurementMode, PowerTierId, VendorLink } from './sensorsAlphaData';

export type StoreId = 'digikey' | 'pololu' | 'amazon' | 'specialty_ch4';

export interface CartLineItem {
  id: string;
  slot: string;
  store: StoreId;
  name: string;
  qty: number;
  unitLabel?: string;
  mpn?: string; // Exact Manufacturer Part Number
  dkpn?: string; // Exact DigiKey Part Number (-ND, MOQ 1 / Cut Tape) for 1-click CSV upload
  asin?: string; // Verified US Amazon ASIN (B0...) for dynamic 1-click multi-item Cart URL
  url: string;
  pickSpec?: string; // Plain-English "Pick this exact option" guardrail for beginners
  note?: string;
  warningBadge?: string;
  priceMin: number;
  priceMax: number;
  backupLinks?: VendorLink[];
}

export interface StoreCartMeta {
  id: StoreId;
  cartNumber: number;
  title: string;
  subtitle: string;
  badge: string;
  tip: string;
}

export const MAINTAINER_AMAZON_REFERENCE_LIST_URL =
  'https://www.amazon.com/hz/wishlist/ls/2106KLD4L7MFP?ref_=wl_share';

export const STORE_CART_META: Record<StoreId, StoreCartMeta> = {
  digikey: {
    id: 'digikey',
    cartNumber: 1,
    title: 'Cart 1 · DigiKey (All Sensors & Precision Electronics)',
    subtitle: 'One single checkout replaces separate Adafruit, DFRobot, and Mouser orders.',
    badge: '1-Click CSV Import Supported',
    tip: 'Tip: Click "Download DigiKey Cart CSV" above, upload it at digikey.com/en/mylists (Upload a File), and click "Add to Cart". Every row uses an exact single-unit DigiKey part number (-ND) so auto-matching works cleanly.',
  },
  pololu: {
    id: 'pololu',
    cartNumber: 2,
    title: 'Cart 2 · Pololu (3 Power Boards)',
    subtitle: 'Verified Jan 2027 direct pricing ($75.85 for qty 1 each, pre-tax/shipping).',
    badge: '3 Small Boards · Qty 1 Each',
    tip: 'Order QTY ×1 of each board (all 3 include unsoldered header pins — ~15 large through-hole solder joints total).',
  },
  amazon: {
    id: 'amazon',
    cartNumber: 3,
    title: 'Cart 3 · Amazon (or Local Hardware Store)',
    subtitle: 'Enclosures, cables, servo, fasteners, SD card, chamber shell & power kit.',
    badge: 'Read the "Pick:" Chip Before Clicking Add to Cart',
    tip: 'First-build heads-up: minimum Amazon pack sizes (screws, magnets, glands, foil tape, silica, wire) add ~$120–$200 upfront on Build #1 (enough spares for 3–10 future chambers), plus ~15–25% for shipping, tax & tariffs. Buying 8" PVC pipe and hardware locally saves $30–$60.',
  },
  specialty_ch4: {
    id: 'specialty_ch4',
    cartNumber: 4,
    title: 'Cart 4 · Specialty Methane Sensor (CH₄ Hotspot Mode Only)',
    subtitle: 'The charcoal-filtered Figaro TGS2611-E00 is a specialty gas sensor not sold on Amazon.',
    badge: 'CH₄ Mode Only · Strictly -E00 Variant',
    tip: 'Use the Octopart stock checker to pick an in-stock distributor in your country (US/EU/Asia). Do NOT buy the unfiltered TGS2611-C00!',
  },
};

export interface CartConfig {
  mode: MeasurementMode;
  mcu: McuOption;
  powerTierId: PowerTierId;
  floatingKit: boolean;
  has3dPrinter: boolean;
}

export function buildShoppingCartItems(cfg: CartConfig): CartLineItem[] {
  const isCh4 = cfg.mode === 'co2_ch4_wetland';
  const isFeather = cfg.mcu === 'feather_s3';
  const isWall = cfg.powerTierId === 'wall_bench';
  const isSolar = !isWall;

  // Auto-summed cross-slot quantities so the builder never under-orders!
  // PID 4210 (100 mm STEMMA QT):
  //   Feather CO2 Core: 3x (SCD-41, SHT45, BMP580/DS3231 chain)
  //   DevKitC CO2 Core: 2x (swaps 1x 4210 for PID 4209 Male)
  //   +1x when CH4 mode adds ADS1115
  const stemma100Qty = (isFeather ? 3 : 2) + (isCh4 ? 1 : 0);

  // M12 IP68 ePTFE Breather: 1x for Box 2 (Wall) or 2x (Box 2 + Box 1 on Solar)
  const breatherQty = isSolar ? 2 : 1;

  const items: CartLineItem[] = [];

  // =========================================================================
  // CART 1: DIGIKEY (All Boards, Sensors, Cables, Passives, Fan, Reed, Breather, 419D)
  // =========================================================================
  if (isFeather) {
    items.push(
      {
        id: 'dk_feather_s3',
        slot: '01',
        store: 'digikey',
        name: 'Adafruit Feather ESP32-S3 Microcontroller (8MB Flash · PID 5323)',
        qty: 1,
        mpn: '5323',
        dkpn: '1528-5323-ND',
        url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5323/16376065',
        note: 'Exact board our firmware targets (8 MB Flash, no PSRAM needed, <2 mA light-sleep). Wire +5 V to "USB" terminal (never BAT or 3V). PID 5477 (4MB/2MB PSRAM) also works identically if in stock.',
        priceMin: 17.5,
        priceMax: 17.5,
        backupLinks: [
          { label: 'Adafruit PID 5323 ↗', url: 'https://www.adafruit.com/product/5323' },
          { label: 'PID 5477 Alt (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5477/16583982' },
        ],
      },
      {
        id: 'dk_terminal_wing',
        slot: '01',
        store: 'digikey',
        name: 'Adafruit Terminal Block Breakout FeatherWing (PID 2926)',
        qty: 1,
        mpn: '2926',
        dkpn: '1528-1627-ND',
        url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/2926/5959339',
        note: 'Gives labeled screw terminals for the Feather S3 (~28 large through-hole header pins to solder).',
        priceMin: 14.95,
        priceMax: 14.95,
        backupLinks: [{ label: 'Adafruit Direct ↗', url: 'https://www.adafruit.com/product/2926' }],
      }
    );
  } else {
    items.push({
      id: 'dk_devkitc_s3',
      slot: '01',
      store: 'digikey',
      name: 'Pre-Soldered ESP32-S3-DevKitC-1-N8 (Budget MCU)',
      qty: 1,
      mpn: 'ESP32-S3-DEVKITC-1-N8',
      dkpn: '1965-ESP32-S3-DEVKITC-1-N8-ND',
      url: 'https://www.digikey.com/en/products/detail/espressif-systems/ESP32-S3-DEVKITC-1-N8/15199021',
      note: 'Zero MCU header soldering. Adds +2.68 Wh/d idle draw (auto-sizes G2 panel to 60 W). Plug USB-C into UART port only.',
      warningBadge: 'UART PORT · +2.68 Wh/d',
      priceMin: 10.0,
      priceMax: 11.0,
      backupLinks: [
        {
          label: 'Mouser Backup ↗',
          url: 'https://www.mouser.com/ProductDetail/Espressif-Systems/ESP32-S3-DevKitC-1-N8?qs=Wj%2FVkw3K%252BMCTHFMHLvA1pQ%3D%3D',
        },
        {
          label: 'Amazon Backup ↗',
          url: 'https://www.amazon.com/s?k=ESP32-S3-DevKitC-1+N8+pre-soldered',
        },
      ],
    });
  }

  items.push(
    {
      id: 'dk_scd41',
      slot: '02',
      store: 'digikey',
      name: 'Adafruit SCD-41 CO₂ Sensor (STEMMA QT · PID 5190)',
      qty: 1,
      mpn: '5190',
      dkpn: '1528-5190-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5190/15194670',
      note: 'Plug-and-play CO₂ photoacoustic sensor. Mount with closed-cell EPDM foam pads (never silicone).',
      warningBadge: 'ZERO SILICONE',
      priceMin: 49.5,
      priceMax: 49.5,
      backupLinks: [{ label: 'Adafruit Direct ↗', url: 'https://www.adafruit.com/product/5190' }],
    },
    {
      id: 'dk_sht45',
      slot: '03',
      store: 'digikey',
      name: 'Adafruit SHT45 Temp/RH Sensor w/ PTFE Filter (PID 6174)',
      qty: 1,
      mpn: '6174',
      dkpn: '1528-6174-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/6174/25981346',
      note: 'Factory hydrophobic PTFE membrane protects against >95% chamber humidity. If backordered, PID 5665 (1528-5665-ND, no PTFE cap) is a drop-in bench/shakedown substitute.',
      priceMin: 13.5,
      priceMax: 13.5,
      backupLinks: [
        { label: 'SHT45 No-PTFE In-Stock (1528-5665-ND) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5665/17831054' },
        { label: 'Adafruit PID 6174 ↗', url: 'https://www.adafruit.com/product/6174' },
      ],
    },
    {
      id: 'dk_bmp580',
      slot: '04',
      store: 'digikey',
      name: 'Adafruit BMP580 Precision Barometer (STEMMA QT · PID 6411)',
      qty: 1,
      mpn: '6411',
      dkpn: '1528-6411-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/6411/27545867',
      note: 'Detects clogged chamber vent tubes at ±0.08 Pa resolution. (Buy ONLY this — no need to also buy BMP390.)',
      priceMin: 7.95,
      priceMax: 9.95,
      backupLinks: [
        { label: 'Adafruit PID 6411 ↗', url: 'https://www.adafruit.com/product/6411' },
        { label: 'BMP390 Alt (DigiKey) ↗', url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4816/13543385' },
      ],
    },
    {
      id: 'dk_ds3231',
      slot: '05',
      store: 'digikey',
      name: 'Adafruit DS3231 Precision Offline Clock (STEMMA QT · PID 5188)',
      qty: 1,
      mpn: '5188',
      dkpn: '1528-5188-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/5188/15189155',
      note: 'Keeps exact UTC timestamps offline for months.',
      priceMin: 13.95,
      priceMax: 13.95,
      backupLinks: [{ label: 'Adafruit Direct ↗', url: 'https://www.adafruit.com/product/5188' }],
    },
    {
      id: 'dk_cr1220',
      slot: '05',
      store: 'digikey',
      name: 'Panasonic CR1220 3 V Lithium Coin Cell (for DS3231 Clock)',
      qty: 1,
      mpn: 'CR1220',
      dkpn: 'P033-ND',
      url: 'https://www.digikey.com/en/products/detail/panasonic-energy/CR1220/269740',
      note: 'Required backup battery for the DS3231 clock board.',
      priceMin: 1.5,
      priceMax: 1.5,
    },
    {
      id: 'dk_microsd_breakout',
      slot: '06',
      store: 'digikey',
      name: 'Adafruit 3.3 V Passive MicroSD Card Reader Breakout (PID 4682)',
      qty: 1,
      mpn: '4682',
      dkpn: '1528-4682-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4682/12822319',
      note: 'You need BOTH this reader board AND the MicroSD memory card (in Cart 3 Amazon).',
      priceMin: 3.5,
      priceMax: 3.5,
      backupLinks: [{ label: 'Adafruit Direct ↗', url: 'https://www.adafruit.com/product/4682' }],
    },
    {
      id: 'dk_stemma_100',
      slot: isCh4 ? '07+M1' : '07',
      store: 'digikey',
      name: 'Adafruit STEMMA QT 100 mm Sensor Cable (PID 4210)',
      qty: stemma100Qty,
      mpn: '4210',
      dkpn: '1528-4210-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4210/10230021',
      note: `Quantity auto-summed to ×${stemma100Qty} for your selected board${isCh4 ? ' + ADS1115 CH₄ module' : ''}.`,
      priceMin: Number((0.95 * stemma100Qty).toFixed(2)),
      priceMax: Number((0.95 * stemma100Qty).toFixed(2)),
    },
    {
      id: 'dk_stemma_200',
      slot: '07',
      store: 'digikey',
      name: 'Adafruit STEMMA QT 200 mm Sensor Cable (PID 4401)',
      qty: 1,
      mpn: '4401',
      dkpn: '1528-4401-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4401/10824265',
      note: 'Connects Box 2 to the dome sensor chain through the bottom PG7 gland.',
      priceMin: 0.95,
      priceMax: 0.95,
    }
  );

  if (!isFeather) {
    items.push({
      id: 'dk_stemma_4209',
      slot: '07',
      store: 'digikey',
      name: 'Adafruit STEMMA QT to Male Header Cable (PID 4209 · DevKitC Only)',
      qty: 1,
      mpn: '4209',
      dkpn: '1528-4209-ND',
      url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/4209/10230003',
      note: 'CRITICAL: Wire Red to 3V3 ONLY — NEVER +5 V!',
      warningBadge: 'RED WIRE -> 3V3 ONLY',
      priceMin: 0.95,
      priceMax: 0.95,
    });
  }

  items.push(
    {
      id: 'dk_dfr0457',
      slot: '08',
      store: 'digikey',
      name: 'DFRobot DFR0457 MOSFET Switch (Fan Control Only)',
      qty: 1,
      mpn: 'DFR0457',
      dkpn: '1738-1297-ND',
      url: 'https://www.digikey.com/en/products/detail/dfrobot/DFR0457/7087194',
      note: 'Switches the 5 V mixing fan only — NEVER use for the servo.',
      warningBadge: 'FAN ONLY',
      priceMin: 4.5,
      priceMax: 4.9,
      backupLinks: [{ label: 'DFRobot Direct ↗', url: 'https://www.dfrobot.com/product-1474.html' }],
    },
    {
      id: 'dk_res_220',
      slot: '08',
      store: 'digikey',
      name: 'Yageo 220 Ω 1% 1/4W Axial Resistor (Servo PWM Protection)',
      qty: 2,
      mpn: 'MFR-25FRF52-220R',
      dkpn: '13-MFR-25FRF52-220RCT-ND',
      url: 'https://www.digikey.com/en/products/detail/yageo/MFR-25FRF52-220R/9138942',
      note: '1 needed + 1 spare ($0.10 each, Cut Tape MOQ 1). Goes inline on the servo signal wire.',
      priceMin: 0.2,
      priceMax: 0.2,
    },
    {
      id: 'dk_res_100k',
      slot: '08',
      store: 'digikey',
      name: 'Yageo 100 kΩ 1% 1/4W Axial Resistor (Servo Fail-Safe Pull-Down)',
      qty: 2,
      mpn: 'MFR-25FRF52-100K',
      dkpn: '13-MFR-25FRF52-100KCT-ND',
      url: 'https://www.digikey.com/en/products/detail/yageo/MFR-25FRF52-100K/14630',
      note: '1 needed + 1 spare ($0.10 each, Cut Tape MOQ 1). Pulls Pololu #2809 CTRL safely OFF on brownout/reset.',
      priceMin: 0.2,
      priceMax: 0.2,
    },
    {
      id: 'dk_sunon_fan',
      slot: '09',
      store: 'digikey',
      name: 'Sunon MF30100V2-1000U-A99 Quiet 5 V 30×10 mm Mixing Fan',
      qty: 1,
      mpn: 'MF30100V2-1000U-A99',
      dkpn: 'MF30100V2-1000U-A99-ND',
      url: 'https://www.digikey.com/en/products/detail/sunon-fans/MF30100V2-1000U-A99/10441404',
      note: 'Runs at full 5.0 V via DFR0457 for reliable cold starts and gentle headspace mixing.',
      priceMin: 11.0,
      priceMax: 13.0,
    },
    {
      id: 'dk_reed_switch',
      slot: '09',
      store: 'digikey',
      name: 'Littelfuse 59140-010 Waterproof Reed Switch (Lid-Closed Sensor)',
      qty: 1,
      mpn: '59140-010',
      dkpn: '59140-010-ND',
      url: 'https://www.digikey.com/en/products/detail/littelfuse-inc/59140-010/43977',
      note: 'Confirms lid is tightly sealed before starting each flux measurement.',
      priceMin: 4.5,
      priceMax: 5.5,
    },
    {
      id: 'dk_breather',
      slot: isSolar ? '10+P3' : '10',
      store: 'digikey',
      name: 'Amphenol LTW M12 IP68 ePTFE Breather Vent Plug',
      qty: breatherQty,
      mpn: 'VENT-PS1NBK-N8001',
      dkpn: '1754-1228-ND',
      url: 'https://www.digikey.com/en/products/detail/amphenol-ltw/VENT-PS1NBK-N8001/7898283',
      note: isSolar
        ? 'Quantity auto-summed to ×2: 1 for Box 2 (chamber pod) + 1 for Box 1 (shore battery box).'
        : 'Prevents condensation inside Box 2 while keeping rain out.',
      priceMin: Number((4.5 * breatherQty).toFixed(2)),
      priceMax: Number((5.5 * breatherQty).toFixed(2)),
    },
    {
      id: 'dk_mg419d',
      slot: '12',
      store: 'digikey',
      name: 'MG Chemicals 419D Silicone-Free Acrylic Conformal Coat (55 mL)',
      qty: 1,
      mpn: '419D-55ML',
      dkpn: '473-1388-ND',
      url: 'https://www.digikey.com/en/products/detail/mg-chemicals/419D-55ML/9657990',
      note: 'Brush onto Box 2 PCBs (mask jacks/SD/sensors). NEVER use silicone 422C! One bottle coats 5+ builds. Note: flammable liquid (ground-only US shipping — non-US builders: remove from DigiKey cart and buy silicone-free acrylic coat locally).',
      warningBadge: 'SILICONE-FREE ONLY',
      priceMin: 24.66,
      priceMax: 24.66,
    }
  );

  if (isCh4) {
    items.push(
      {
        id: 'dk_ads1115',
        slot: 'M1',
        store: 'digikey',
        name: 'Adafruit ADS1115 16-Bit ADC (STEMMA QT · PID 1085)',
        qty: 1,
        mpn: '1085',
        dkpn: '1528-1085-ND',
        url: 'https://www.digikey.com/en/products/detail/adafruit-industries-llc/1085/5761229',
        note: 'Reads ratiometric CH₄ sensor voltage (VDD = 3.3 V ONLY via STEMMA QT).',
        warningBadge: 'VDD = 3.3 V ONLY',
        priceMin: 14.95,
        priceMax: 14.95,
        backupLinks: [{ label: 'Adafruit Direct ↗', url: 'https://www.adafruit.com/product/1085' }],
      },
      {
        id: 'dk_res_4k99',
        slot: 'M2',
        store: 'digikey',
        name: 'TE 4.99 kΩ ±0.1% Precision Axial Resistor (YR1B4K99CC)',
        qty: 4,
        mpn: 'YR1B4K99CC',
        dkpn: '1712-YR1B4K99CCCT-ND',
        url: 'https://www.digikey.com/en/products/detail/te-connectivity-passive-product/YR1B4K99CC/2390883',
        note: 'Exact Qty ×4 required (Cut Tape MOQ 1) for the ratiometric 2:1 voltage divider.',
        priceMin: 2.0,
        priceMax: 2.5,
      },
      {
        id: 'dk_cap_100nf',
        slot: 'M2',
        store: 'digikey',
        name: 'Vishay 100 nF 50 V X7R Through-Hole Ceramic Capacitor',
        qty: 2,
        mpn: 'K104K15X7RF53H5G',
        dkpn: '56-K104K15X7RF53H5G-ND',
        url: 'https://www.digikey.com/en/products/detail/vishay-beyschlag-draloric-bc-components/K104K15X7RF53H5G/13279844',
        note: 'Exact Qty ×2 for CH₄ heater & ADC input decoupling.',
        priceMin: 1.6,
        priceMax: 1.6,
      },
      {
        id: 'dk_ferrite_100',
        slot: 'M2',
        store: 'digikey',
        name: 'Fair-Rite 100 Ω Axial Through-Hole Ferrite Bead',
        qty: 1,
        mpn: '2773004111',
        dkpn: '1934-2773004111-ND',
        url: 'https://www.digikey.com/en/products/detail/fair-rite-products-corp/2773004111/8599455',
        note: 'Filters high-frequency switching noise on the CH₄ sensor 5 V line.',
        priceMin: 0.4,
        priceMax: 0.6,
      },
      {
        id: 'dk_to5_socket',
        slot: 'M2',
        store: 'digikey',
        name: 'Mill-Max TO-5 4-Pin Gold Through-Hole Socket (for TGS2611-E00)',
        qty: 1,
        mpn: '917-47-104-41-005000',
        dkpn: 'ED11271-ND',
        url: 'https://www.digikey.com/en/products/detail/mill-max-manufacturing-corp/917-47-104-41-005000/7364146',
        note: 'Lets you plug in the TGS2611-E00 without soldering directly to its delicate sensor pins.',
        priceMin: 3.0,
        priceMax: 4.0,
      }
    );
  }

  // =========================================================================
  // CART 2: POLOLU (3 Power Boards — Verified Jan 2027 Direct Prices)
  // =========================================================================
  items.push(
    {
      id: 'pololu_2850',
      slot: '08',
      store: 'pololu',
      name: 'Pololu #2850 — 5 V 2.5 A Step-Down Regulator (Rail A: MCU & Sensors)',
      qty: 1,
      mpn: '2850',
      url: 'https://www.pololu.com/product/2850',
      note: 'Powers the ESP32, sensors, fan, and optional CH₄ heater cleanly from 12 V.',
      priceMin: 25.95,
      priceMax: 25.95,
    },
    {
      id: 'pololu_2809',
      slot: '08',
      store: 'pololu',
      name: 'Pololu #2809 — Mini Pushbutton Power Switch SV (4.5–40 V, Servo Cutoff)',
      qty: 1,
      mpn: '2809',
      url: 'https://www.pololu.com/product/2809',
      note: 'High-side solid-state switch cuts servo power to <10 µA between closures (zero mechanical relays).',
      priceMin: 4.95,
      priceMax: 4.95,
    },
    {
      id: 'pololu_4092',
      slot: '08',
      store: 'pololu',
      name: 'Pololu #4092 — 6 V 5.5 A Step-Down Regulator (Rail B: Lid Servo)',
      qty: 1,
      mpn: '4092',
      url: 'https://www.pololu.com/product/4092',
      note: 'Dedicated 6 V rail handles 2.5 A lid-lift torque spikes without browning out the MCU.',
      priceMin: 44.95,
      priceMax: 44.95,
    }
  );

  // =========================================================================
  // CART 3: AMAZON (or Local Hardware Store)
  // =========================================================================
  if (!isFeather) {
    items.push({
      id: 'amz_devkitc_shield',
      slot: '01',
      store: 'amazon',
      name: 'ESP32-S3-DevKitC-1 Screw-Terminal Breakout Shield',
      qty: 1,
      url: 'https://www.amazon.com/s?k=ESP32-S3-DevKitC-1+screw+terminal+breakout+shield',
      pickSpec: 'Pick: 44-pin shield matching ESP32-S3-DevKitC-1 (dual-row 22×2 pins)',
      priceMin: 7.0,
      priceMax: 9.0,
    });
  }

  items.push(
    {
      id: 'amz_sd_card',
      slot: '06',
      store: 'amazon',
      name: 'Industrial / High-Endurance 32 GB MicroSD Card (-25..+85 °C)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=SanDisk+High+Endurance+32GB+microSD+card',
      pickSpec: 'Pick: 32 GB SanDisk High Endurance (~$10–$12; no need to pay $36 for MAX Endurance unless you want extra life; use Industrial -40 °C for Tier C1 sub-zero sites)',
      note: 'You need BOTH this memory card AND the Adafruit MicroSD reader board (in Cart 1 DigiKey).',
      priceMin: 9.0,
      priceMax: 12.0,
      backupLinks: [
        {
          label: 'SanDisk Ind. -40 °C (Mouser) ↗',
          url: 'https://www.mouser.com/en/ProductDetail/SanDisk/SDSDQAF3-032G-XI?qs=F5EMLAvA7IDuINqXQWsrSg%3D%3D',
        },
      ],
    },
    {
      id: 'amz_fm_jumpers',
      slot: '06',
      store: 'amazon',
      name: 'Female-to-Male 20 cm Jumper Wires (for MicroSD SPI)',
      qty: 1,
      unitLabel: '1 pack (need 6 wires)',
      url: 'https://www.amazon.com/s?k=female+to+male+dupont+jumper+wires+20cm',
      pickSpec: 'Pick: 20 cm (8 in) Female-to-Male ribbon pack (40-pin strip)',
      priceMin: 5.0,
      priceMax: 6.0,
    },
    {
      id: 'amz_terminal_strips',
      slot: '08',
      store: 'amazon',
      name: 'TB-1510 (10-Pos) & TB-1506 (6-Pos) Barrier Terminal Strips',
      qty: 1,
      unitLabel: '1 of each',
      url: 'https://www.amazon.com/s?k=TB-1510+TB-1506+15A+dual+row+barrier+terminal+strip',
      pickSpec: 'Pick: 15 A rated — 1× 10-position (Star GND) + 1× 6-position (+12 V bus) with clear covers',
      priceMin: 8.0,
      priceMax: 10.0,
    },
    {
      id: 'amz_wago_221',
      slot: '08',
      store: 'amazon',
      name: 'Wago 221-412 2-Port Lever Nuts (5V RUN USB Disconnect)',
      qty: 1,
      unitLabel: '1 small pack (need 2)',
      url: 'https://www.amazon.com/s?k=Wago+221-412+lever+nut+10+pack',
      pickSpec: 'Pick: Genuine Wago 221-412 (2-port, 24–12 AWG), 10-pack',
      priceMin: 6.0,
      priceMax: 8.0,
    },
    {
      id: 'amz_ds3218mg',
      slot: '09',
      store: 'amazon',
      name: 'DS3218MG 20 kg Waterproof Metal-Gear Servo (180°)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=DS3218MG+20kg+180+degree+waterproof+servo',
      pickSpec: 'Pick: 180° version (NOT 270° or 360° continuous), waterproof with 25T aluminum horn',
      priceMin: 12.0,
      priceMax: 15.0,
    },
    {
      id: 'amz_magnet_4x2',
      slot: '09',
      store: 'amazon',
      name: '4 mm × 2 mm N35/N42 Neodymium Disc Magnets (Lid Reed Trigger)',
      qty: 1,
      unitLabel: '1 small pack (need 1)',
      url: 'https://www.amazon.com/s?k=4mm+x+2mm+neodymium+disc+magnets',
      pickSpec: 'Pick: Exact 4 mm diameter × 2 mm thick (N35, N42, or N52 all work; do NOT buy 6×2 mm!)',
      priceMin: 6.0,
      priceMax: 8.0,
    },
    {
      id: 'amz_box2',
      slot: '10',
      store: 'amazon',
      name: 'Box 2 — White IP65 Weatherproof Junction Box (~150×110×70 mm)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=IP65+white+ABS+junction+box+150x110x70mm+solid+lid',
      pickSpec: 'Pick: Solid opaque white/gray lid (NEVER clear lid — sun bakes electronics!)',
      priceMin: 9.0,
      priceMax: 12.0,
    },
    {
      id: 'amz_pg_glands',
      slot: isSolar ? '10+P3' : '10',
      store: 'amazon',
      name: isSolar
        ? 'IP68 Nylon Cable Gland Kit (PG7, PG9 & PG11 w/ Locknuts & Gaskets)'
        : 'IP68 Nylon Cable Gland Kit (PG7 & PG9 w/ Locknuts & Gaskets)',
      qty: 1,
      unitLabel: '1 assortment kit',
      url: 'https://www.amazon.com/s?k=PG7+PG9+PG11+IP68+nylon+cable+gland+kit+with+locknuts',
      pickSpec: 'Pick: Kit that includes locknuts + rubber gaskets (need 4× PG7 + 1× PG9 for Box 2)',
      priceMin: 8.0,
      priceMax: 10.0,
    },
    {
      id: 'amz_silica',
      slot: isSolar ? '10+P3' : '10',
      store: 'amazon',
      name: isSolar ? 'Indicating Silica Gel Desiccant Packets (20 g + 50 g)' : 'Indicating Silica Gel Desiccant Packets (20 g)',
      qty: 1,
      unitLabel: '1 pack',
      url: 'https://www.amazon.com/s?k=20g+orange+indicating+silica+gel+desiccant+packets',
      pickSpec: 'Pick: Orange-to-green indicating (non-toxic; avoid blue cobalt-chloride packets). Use 2–3× 20 g in Box 1 if solar.',
      priceMin: 8.0,
      priceMax: 11.0,
    },
    {
      id: 'amz_pvc_collar',
      slot: '11',
      store: 'amazon',
      name: '8-in (Sch 40 / SDR-35) PVC Pipe Collar (15–18 cm tall)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=8+inch+schedule+40+PVC+pipe+1+foot',
      pickSpec: 'Tip: Local hardware/plumbing stores often sell a 1-ft 8" PVC offcut for $5–$10 (much cheaper than Amazon). Or skip PVC and 3D-print soil_collar_printable for soft soil!',
      priceMin: 6.0,
      priceMax: 15.0,
    },
    {
      id: 'amz_epdm_foam',
      slot: '11',
      store: 'amazon',
      name: '3 mm Closed-Cell EPDM Foam Sheet (Dome Insulation, Collar Strip & SCD-41 Pads)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=3mm+closed+cell+EPDM+foam+sheet+roll+non+adhesive',
      pickSpec: 'Pick: FLAT 3 mm sheet (~30×100 cm) — NOT round cord! Strictly ZERO silicone. (For indoor/bench shakedown you can also wrap bright-white ASA directly with 3M 425/3340 foil tape.)',
      warningBadge: 'ZERO SILICONE',
      priceMin: 9.0,
      priceMax: 12.0,
    },
    {
      id: 'amz_3m425',
      slot: '11',
      store: 'amazon',
      name: '3M 425 (or 3M 3340) Pure Aluminum Foil Tape (Acrylic Adhesive)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=3M+425+aluminum+foil+tape+2+inch',
      pickSpec: 'Pick: 2-in 3M 425 or 2.5-in 3M 3340 (4.0 mil UL-181A-P) pure aluminum HVAC tape with acrylic adhesive (zero silicone, reflects >90% solar heat)',
      priceMin: 12.0,
      priceMax: 24.0,
    },
    {
      id: 'amz_epdm_dbulb',
      slot: '11',
      store: 'amazon',
      name: '6–8 mm Hollow EPDM D-Bulb (or 8 mm Soft EPDM Sponge) Lid Rim Gasket',
      qty: 1,
      url: 'https://www.amazon.com/s?k=hollow+EPDM+D+profile+weather+stripping+6mm+8mm',
      pickSpec: 'CRITICAL: Amazon search mixes in silicone strips! Check the material line says EPDM (NEVER silicone!). Hollow 6–8 mm EPDM D-bulb or soft closed-cell 8 mm EPDM sponge cord both work.',
      warningBadge: 'ZERO SILICONE',
      priceMin: 8.0,
      priceMax: 12.0,
    },
    {
      id: 'amz_worm_clamp',
      slot: '11',
      store: 'amazon',
      name: 'DIY Cut-to-Length 1/2" Stainless Hose Clamp Strap Kit (or Exact SAE #152)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=cut+to+length+stainless+steel+hose+clamp+kit+1%2F2+inch',
      pickSpec: 'Pick: 1/2" (12.7 mm) band DIY cut-to-length stainless strap + worm fasteners (cut ~31 in / 780 mm to fit our 231.3 mm CAD collar groove cleanly — avoids 10" duct clamps that bottom out at 235–251 mm too loose! Use 316SS for saltwater; 304SS is fine for inland soil).',
      priceMin: 8.0,
      priceMax: 12.0,
    },
    {
      id: 'amz_ptfe_tube',
      slot: '11',
      store: 'amazon',
      name: '4 mm ID × 6 mm OD PTFE Vent Tubing (1 m)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=4mm+ID+6mm+OD+PTFE+tubing+1m',
      pickSpec: 'Pick: 4 mm inner diameter (6 mm outer diameter) white PTFE tubing — cut 150 mm length',
      priceMin: 6.0,
      priceMax: 8.0,
    },
    {
      id: 'amz_40mesh',
      slot: '11',
      store: 'amazon',
      name: '400–600 µm (30–40 Mesh) 316SS Wire Screen (Xu Vent Baffle)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=316+stainless+steel+wire+mesh+40+mesh+sheet',
      pickSpec: 'Pick: 30-mesh or 40-mesh 316 stainless steel woven wire sheet (keeps bugs out without blocking airflow)',
      priceMin: 7.0,
      priceMax: 10.0,
    }
  );

  if (cfg.has3dPrinter) {
    items.push({
      id: 'amz_asa_filament',
      slot: '11',
      store: 'amazon',
      name: 'Bright-White ASA 1.75 mm 3D Printer Filament (1 kg Spool)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=white+ASA+1.75mm+filament+1kg',
      pickSpec: 'Pick: Bright white ASA (or UV-stabilized white PETG if your printer is not enclosed)',
      priceMin: 22.0,
      priceMax: 28.0,
    });
  } else {
    items.push({
      id: 'outsource_3d_prints',
      slot: '11',
      store: 'amazon',
      name: 'Outsourced 3D Prints (Upload STLs from GitHub hardware/enclosure/)',
      qty: 1,
      url: 'https://github.com/irvinowens/gaia-tipping-observatory/tree/main/hardware/gaia-flux-chamber-v1/enclosure',
      pickSpec: 'Order in bright-white ASA (or UV-PETG), 40% infill, from Craftcloud / PCBWay / local library makerspace (~$45–$100)',
      priceMin: 45.0,
      priceMax: 100.0,
    });
  }

  items.push(
    {
      id: 'amz_fuses',
      slot: '12',
      store: 'amazon',
      name: isSolar
        ? '2× Waterproof Inline ATC Fuse Holders + 10 A & 3 A Blade Fuses'
        : '1× Waterproof Inline ATC Fuse Holder + 3 A Blade Fuse',
      qty: 1,
      unitLabel: '1 kit w/ fuses',
      url: 'https://www.amazon.com/s?k=waterproof+inline+ATC+fuse+holder+16AWG+with+3A+10A+fuses',
      pickSpec: isSolar
        ? 'Pick: 16 AWG waterproof holders + assorted ATC blade fuses that INCLUDE 3 A and 10 A'
        : 'Pick: 16 AWG waterproof holder + assorted ATC blade fuses that INCLUDE 3 A',
      priceMin: 8.0,
      priceMax: 11.0,
    },
    {
      id: 'amz_16awg_cable',
      slot: '12',
      store: 'amazon',
      name: '16 AWG Stranded 2-Conductor UV Outdoor Power Cable (5 m / 16 ft)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=16+AWG+2+conductor+stranded+UV+outdoor+cable+25ft',
      pickSpec: 'Pick: Stranded copper (NOT CCA aluminum), 2-conductor (Red/Black), UV-rated jacket',
      priceMin: 10.0,
      priceMax: 14.0,
    },
    {
      id: 'amz_20awg_wire',
      slot: '12',
      store: 'amazon',
      name: '20 AWG Stranded PVC Hookup Wire Kit (Red, Black, Yellow/Blue)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=20+AWG+stranded+PVC+hookup+wire+kit+assorted+colors',
      pickSpec: 'Pick: PVC insulation (NOT silicone-jacketed wire!), stranded 20 AWG multi-color kit',
      warningBadge: 'PVC ONLY · NO SILICONE WIRE',
      priceMin: 10.0,
      priceMax: 14.0,
    },
    {
      id: 'amz_ferrules_spades',
      slot: '12',
      store: 'amazon',
      name: isSolar
        ? 'Bootlace Ferrules (22–14 AWG) + Insulated F1/F2 Battery Spades'
        : 'Bootlace Ferrules Kit (22–14 AWG, for Screw Terminals)',
      qty: 1,
      url: isSolar
        ? 'https://www.amazon.com/s?k=bootlace+ferrule+and+insulated+spade+terminal+kit'
        : 'https://www.amazon.com/s?k=bootlace+wire+ferrule+kit+22+to+14+AWG',
      pickSpec: 'Pick: Kit covering 20 AWG & 16 AWG wires. Check your battery terminals: LiFePO₄ 20 Ah batteries often use M5/M6 screw bolts (use ring lugs), while 7–18 Ah AGM batteries use F1/F2 spades.',
      priceMin: 8.0,
      priceMax: 12.0,
    },
    {
      id: 'amz_hinge_pin',
      slot: '12',
      store: 'amazon',
      name: '6 mm × 80 mm 316SS Hinge Shaft Pin (Pre-Cut — No Metal Sawing!)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=6mm+x+80mm+316+stainless+steel+dowel+clevis+pin',
      pickSpec: 'Pick: Exact 6 mm diameter × 80 mm long 316SS dowel or clevis pin (fits 6.3 mm CAD hinge bore cleanly)',
      priceMin: 6.0,
      priceMax: 9.0,
    },
    {
      id: 'amz_ptfe_bushings',
      slot: '12',
      store: 'amazon',
      name: '6 mm ID × 8 mm OD × 6 mm Long PTFE Sleeve Bushings (×2)',
      qty: 1,
      unitLabel: '1 small pack (need 2)',
      url: 'https://www.amazon.com/s?k=6mm+ID+8mm+OD+6mm+PTFE+sleeve+bearing+bushing',
      pickSpec: 'Pick: Exact 6 mm ID × 8 mm OD × 6 mm long PTFE (avoid 10 mm oil-impregnated bronze bearings unless you degrease with IPA and check hinge clearance)',
      priceMin: 6.0,
      priceMax: 9.0,
    },
    {
      id: 'amz_m4_inserts',
      slot: '12',
      store: 'amazon',
      name: 'M4 × 6 mm × 6 mm OD Brass Heat-Set Threaded Inserts',
      qty: 1,
      unitLabel: '1 pack (need ~10)',
      url: 'https://www.amazon.com/s?k=M4+x+6mm+brass+heat+set+threaded+inserts',
      pickSpec: 'Pick: M4 thread, 6 mm length, 6 mm outer diameter (presses into dome pads with soldering iron)',
      priceMin: 7.0,
      priceMax: 9.0,
    },
    {
      id: 'amz_316_screws',
      slot: '12',
      store: 'amazon',
      name: 'M3 & M4 316SS Socket-Head Screws + Locknuts Assortment',
      qty: 1,
      url: 'https://www.amazon.com/s?k=M3+M4+316+stainless+steel+socket+head+screw+nut+kit',
      pickSpec: 'Pick: 316SS kit containing M4×12 mm, M4×20 mm, M3×12 mm screws AND nylon-insert locknuts (verify locknuts are included, not just plain hex nuts)',
      priceMin: 12.0,
      priceMax: 16.0,
    },
    {
      id: 'amz_epoxy',
      slot: '12',
      store: 'amazon',
      name: 'J-B Weld ClearWeld 2-Part Epoxy (Silicone-Free)',
      qty: 1,
      url: 'https://www.amazon.com/s?k=JB+Weld+ClearWeld+2-part+epoxy',
      pickSpec: 'Pick: 2-part clear epoxy syringe (strictly silicone-free; pots the 4×2 mm lid magnet)',
      warningBadge: 'ZERO SILICONE',
      priceMin: 6.0,
      priceMax: 8.0,
    }
  );

  // CH4 Amazon-only mechanical/wiring items (passives & socket already moved to Cart 1 DigiKey!)
  if (isCh4) {
    items.push(
      {
        id: 'amz_perfboard',
        slot: 'M2',
        store: 'amazon',
        name: 'Double-Sided 2.54 mm Perfboard PCB (5×7 cm)',
        qty: 1,
        unitLabel: '1 small pack (need 1)',
        url: 'https://www.amazon.com/s?k=5x7cm+double+sided+2.54mm+perfboard+prototype+PCB',
        pickSpec: 'Pick: 5×7 cm green/blue plated-through-hole FR4 perfboard (~22 solder joints)',
        priceMin: 6.0,
        priceMax: 8.0,
      },
      {
        id: 'amz_shielded_cable',
        slot: 'M2',
        store: 'amazon',
        name: '22 AWG 4-Conductor Shielded Cable (10 ft / 3 m)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=22+AWG+4+conductor+shielded+cable+10ft',
        pickSpec: 'Pick: Short 10–25 ft length (not a 100 ft spool!), PVC jacket (not silicone)',
        priceMin: 8.0,
        priceMax: 12.0,
      }
    );
  }

  // Optional Floating Wetland Collar (Amazon)
  if (cfg.floatingKit) {
    items.push(
      {
        id: 'amz_eva_float',
        slot: 'F1',
        store: 'amazon',
        name: 'Closed-Cell EVA Swim/Kayak Float Block or Thick Pad (stack to 90 mm)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=closed+cell+EVA+foam+block+2+inch+thick+buoyancy',
        pickSpec: 'Pick: Rigid high-density closed-cell EVA/PE foam ≥25–50 mm thick (stack 2–3 layers for 90 mm OD 520 mm ring — NOT thin 5 mm craft foam!)',
        priceMin: 18.0,
        priceMax: 24.0,
      },
      {
        id: 'amz_ballast_bars',
        slot: 'F1',
        store: 'amazon',
        name: '316SS Flat Bar or Heavy Washers (600–800 g Total Ballast)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=316+stainless+steel+flat+bar+1+inch+wide',
        pickSpec: 'Pick: ~600–800 g total 316SS weight (flat bar or large 316SS fender washers bolted evenly under float)',
        priceMin: 10.0,
        priceMax: 14.0,
      },
      {
        id: 'amz_m6_bolts',
        slot: 'F1',
        store: 'amazon',
        name: '4× M6 × 110 mm 316SS Bolts, Washers & Locknuts (Float Clamp)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=M6+x+110mm+316+stainless+steel+hex+bolts+locknuts',
        pickSpec: 'Pick: M6 × 100–120 mm length (clamps through 90 mm foam + top/bottom printed rings)',
        priceMin: 7.0,
        priceMax: 10.0,
      },
      {
        id: 'amz_tether_rope',
        slot: 'F1',
        store: 'amazon',
        name: '4 mm UV-Resistant Polyester Mooring Cord (50 ft)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=4mm+UV+resistant+polyester+cord+rope+50ft',
        pickSpec: 'Pick: 4 mm braided UV-polyester or Dyneema cord for Y-bridle mooring (NEVER moor by the power cable!)',
        warningBadge: 'DEDICATED MOORING',
        priceMin: 7.0,
        priceMax: 10.0,
      }
    );
  }

  // Power Tier Items (All on Amazon!)
  if (cfg.powerTierId === 'wall_bench') {
    items.push(
      {
        id: 'amz_wall_brick',
        slot: 'P0',
        store: 'amazon',
        name: 'UL-Listed 12 V 5 A DC Wall Power Supply (5.5×2.1 mm Barrel)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=UL+listed+12V+5A+DC+power+supply+5.5x2.1mm',
        pickSpec: 'Pick: UL-listed 12 V 5 A (60 W) adapter with standard 5.5×2.1 mm center-positive barrel plug',
        note: 'Never use a 5 V USB power bank (auto-shutoff kills overnight logging).',
        priceMin: 14.0,
        priceMax: 20.0,
        backupLinks: [{ label: 'Adafruit PID 352 ↗', url: 'https://www.adafruit.com/product/352' }],
      },
      {
        id: 'amz_dc_barrel_adapter',
        slot: 'P0',
        store: 'amazon',
        name: '5.5×2.1 mm Female DC Barrel Jack to Screw-Terminal Adapter',
        qty: 1,
        unitLabel: '1 small pack (need 1)',
        url: 'https://www.amazon.com/s?k=5.5x2.1mm+female+DC+power+jack+screw+terminal+adapter',
        pickSpec: 'Pick: Female 5.5×2.1 mm jack with + / − screw terminals — lets you connect the wall brick with ZERO cord cutting!',
        priceMin: 5.0,
        priceMax: 7.0,
      }
    );
  } else if (cfg.powerTierId === 'solar_global_south') {
    if (!isCh4) {
      items.push(
        {
          id: 'amz_solar_30w',
          slot: 'P1',
          store: 'amazon',
          name: 'Renogy 30 W 12 V Monocrystalline Rigid Solar Panel',
          qty: 1,
          url: 'https://www.amazon.com/s?k=Renogy+30W+12V+monocrystalline+solar+panel',
          pickSpec: 'Pick: Rigid aluminum-frame tempered-glass 30 W 12 V panel (lives outdoors in rain/sun)',
          priceMin: 34.0,
          priceMax: 40.0,
          backupLinks: [{ label: 'Renogy Spec ↗', url: 'https://www.renogy.com/pages/30w-monocrystalline-solar-rigid-panels-rng-30d-ss-html' }],
        },
        {
          id: 'amz_wanderer_10a',
          slot: 'P2',
          store: 'amazon',
          name: 'Renogy Wanderer 10 A PWM Solar Charge Controller',
          qty: 1,
          url: 'https://www.amazon.com/s?k=Renogy+Wanderer+10A+PWM+charge+controller',
          pickSpec: 'Pick: Renogy Wanderer 10 A (NOT cheap $8 backlit-LCD blue PWM bricks!)',
          priceMin: 22.0,
          priceMax: 24.0,
          backupLinks: [{ label: 'Renogy Direct ↗', url: 'https://www.renogy.com/products/wanderer-10a-pwm-charge-controller' }],
        },
        {
          id: 'amz_agm_7ah',
          slot: 'P3',
          store: 'amazon',
          name: '12 V 7 Ah (or 12 Ah) AGM SLA Battery (Box 1 Shore Power)',
          qty: 1,
          url: 'https://www.amazon.com/s?k=12V+7Ah+AGM+SLA+battery+F1+F2',
          pickSpec: 'Pick: 12 V 7 Ah AGM SLA (3.8 days zero-sun buffer; or 12 Ah for 6.5 days). Recycle spent Pb!',
          warningBadge: 'RECYCLE Pb',
          priceMin: 20.0,
          priceMax: 26.0,
        },
        {
          id: 'amz_box1_g1',
          slot: 'P3',
          store: 'amazon',
          name: 'Box 1 — White IP65 Shore Battery Enclosure (280×190×130 mm)',
          qty: 1,
          url: 'https://www.amazon.com/s?k=IP65+white+junction+box+280x190x130+solid+lid',
          pickSpec: 'Pick: Solid white/gray lid, ≥280×190×130 mm interior to fit battery + Wanderer 10 A',
          priceMin: 24.0,
          priceMax: 30.0,
        }
      );
    } else {
      const panelW = isFeather ? '50 W' : '60 W';
      items.push(
        {
          id: isFeather ? 'amz_solar_50w_g2' : 'amz_solar_60w_g2',
          slot: 'P1',
          store: 'amazon',
          name: `${panelW} 12 V Monocrystalline Rigid Solar Panel (Tier G2 CH₄)`,
          qty: 1,
          url: isFeather
            ? 'https://www.amazon.com/s?k=Renogy+50W+12V+monocrystalline+solar+panel'
            : 'https://www.amazon.com/s?k=60W+12V+monocrystalline+rigid+solar+panel',
          pickSpec: `Pick: Rigid tempered-glass ${panelW} 12 V panel (auto-sized for 24/7 CH₄ heater + ${isFeather ? 'Feather' : 'DevKitC'})`,
          priceMin: isFeather ? 52.0 : 62.0,
          priceMax: isFeather ? 64.0 : 70.0,
        },
        {
          id: 'amz_wanderer_10a_g2',
          slot: 'P2',
          store: 'amazon',
          name: 'Renogy Wanderer 10 A PWM Solar Charge Controller',
          qty: 1,
          url: 'https://www.amazon.com/s?k=Renogy+Wanderer+10A+PWM+charge+controller',
          pickSpec: 'Pick: Renogy Wanderer 10 A (NOT cheap $8 backlit-LCD blue PWM bricks!)',
          priceMin: 22.0,
          priceMax: 24.0,
        },
        {
          id: 'amz_agm_18ah',
          slot: 'P3',
          store: 'amazon',
          name: '12 V 18 Ah AGM SLA Battery (Box 1 Shore Power)',
          qty: 1,
          url: 'https://www.amazon.com/s?k=12V+18Ah+AGM+SLA+battery',
          pickSpec: 'Pick: 12 V 18 Ah AGM SLA (4.7 days zero-sun buffer). Keep dry-shore ≥2 m downwind & recycle Pb!',
          warningBadge: 'RECYCLE Pb',
          priceMin: 38.0,
          priceMax: 45.0,
        },
        {
          id: 'amz_box1_g2',
          slot: 'P3',
          store: 'amazon',
          name: 'Box 1 — White IP65 Shore Battery Enclosure (320×240×150 mm)',
          qty: 1,
          url: 'https://www.amazon.com/s?k=IP65+white+junction+box+320x240x150+solid+lid',
          pickSpec: 'Pick: Solid white/gray lid, ≥300×300×150 mm (11.8×11.8×5.9 in) or ≥320×240×150 mm interior to fit battery + charge controller (NEVER buy a small 4"×4" box!)',
          priceMin: 28.0,
          priceMax: 35.0,
        }
      );
    }
  } else if (cfg.powerTierId === 'solar_plug_play') {
    items.push(
      {
        id: 'amz_solar_50w_w1',
        slot: 'P1',
        store: 'amazon',
        name: 'Renogy 50 W 12 V Monocrystalline Rigid Solar Panel',
        qty: 1,
        url: 'https://www.amazon.com/s?k=Renogy+50W+12V+monocrystalline+solar+panel',
        pickSpec: 'Pick: Rigid aluminum-frame tempered-glass 50 W 12 V panel',
        priceMin: 54.0,
        priceMax: 62.0,
      },
      {
        id: 'amz_victron_75_10',
        slot: 'P2',
        store: 'amazon',
        name: 'Victron SmartSolar MPPT 75/10 Charge Controller',
        qty: 1,
        url: 'https://www.amazon.com/s?k=Victron+SmartSolar+MPPT+75%2F10',
        pickSpec: 'Pick: Genuine Victron SmartSolar 75/10 (Bluetooth app presets + built-in LVD)',
        priceMin: 64.0,
        priceMax: 68.0,
      },
      {
        id: 'amz_lifepo4_20ah',
        slot: 'P3',
        store: 'amazon',
        name: '12.8 V 20 Ah LiFePO₄ Battery (Zero Lead · >0 °C Sites Only)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=12.8V+20Ah+LiFePO4+battery+built+in+BMS',
        pickSpec: 'Pick: 12.8 V 20 Ah LiFePO₄ with built-in BMS (NEVER charge below 0 °C!)',
        warningBadge: 'NEVER CHARGE < 0 °C',
        priceMin: 65.0,
        priceMax: 75.0,
      },
      {
        id: 'amz_box1_w1',
        slot: 'P3',
        store: 'amazon',
        name: 'Box 1 — White IP65 Shore Battery Enclosure (320×240×150 mm)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=IP65+white+junction+box+320x240x150+solid+lid',
        pickSpec: 'Pick: Solid white/gray lid, ≥300×300×150 mm (11.8×11.8×5.9 in) or ≥320×240×150 mm interior to fit battery + charge controller (NEVER buy a small 4"×4" box!)',
        priceMin: 28.0,
        priceMax: 35.0,
      }
    );
  } else if (cfg.powerTierId === 'solar_cold_agm') {
    items.push(
      {
        id: 'amz_solar_50w_c1',
        slot: 'P1',
        store: 'amazon',
        name: 'Renogy 50 W 12 V Monocrystalline Rigid Solar Panel (Snow Tilt)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=Renogy+50W+12V+monocrystalline+solar+panel',
        pickSpec: 'Pick: Rigid 50 W 12 V panel (mount at 55–65° steep snow-shed angle)',
        priceMin: 54.0,
        priceMax: 62.0,
      },
      {
        id: 'amz_victron_c1',
        slot: 'P2',
        store: 'amazon',
        name: 'Victron SmartSolar MPPT 75/10 Charge Controller (75 V Cold-Safe)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=Victron+SmartSolar+MPPT+75%2F10',
        pickSpec: 'Pick: Genuine Victron SmartSolar 75/10 (handles 25.2 V sub-zero panel Voc easily)',
        priceMin: 64.0,
        priceMax: 68.0,
      },
      {
        id: 'amz_agm_20ah_c1',
        slot: 'P3',
        store: 'amazon',
        name: '12 V 20 Ah Deep-Cycle AGM SLA Battery (Sub-Zero Safe)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=12V+20Ah+AGM+SLA+battery',
        pickSpec: 'Pick: 12 V 20 Ah AGM SLA (safe to charge below 0 °C; optional 35 Ah for long polar overcast)',
        warningBadge: 'RECYCLE Pb',
        priceMin: 48.0,
        priceMax: 60.0,
      },
      {
        id: 'amz_box1_c1',
        slot: 'P3',
        store: 'amazon',
        name: 'Box 1 — White IP65 Shore Battery Enclosure (320×240×150 mm)',
        qty: 1,
        url: 'https://www.amazon.com/s?k=IP65+white+junction+box+320x240x150+solid+lid',
        pickSpec: 'Pick: Solid white/gray lid, ≥300×300×150 mm (11.8×11.8×5.9 in) or ≥320×240×150 mm interior to fit battery + charge controller (NEVER buy a small 4"×4" box!)',
        priceMin: 28.0,
        priceMax: 35.0,
      }
    );
  }

  // =========================================================================
  // CART 4: SPECIALTY CH4 SENSOR (CH4 Hotspot Mode Only)
  // =========================================================================
  if (isCh4) {
    items.push({
      id: 'spec_tgs2611_e00',
      slot: 'M2',
      store: 'specialty_ch4',
      name: 'Figaro TGS2611-E00 Charcoal-Filtered Methane Sensor',
      qty: 1,
      mpn: 'TGS2611-E00',
      url: 'https://octopart.com/part/figaro/TGS2611-E00',
      pickSpec: 'CRITICAL: Must end in -E00 (charcoal filter)! Click any in-stock distributor in your region on Octopart (e.g., Mouser, RS, Sager, or TME).',
      warningBadge: 'STRICTLY -E00 ONLY',
      priceMin: 18.0,
      priceMax: 24.0,
      backupLinks: [
        { label: 'RS Components (EU/UK) ↗', url: 'https://uk.rs-online.com/web/p/environmental-sensor-ics/1346647' },
      ],
    });
  }

  return items;
}

export function buildDigiKeyCartCsv(items: CartLineItem[]): string {
  // DigiKey myLists & Cart Upload canonical 3-column format:
  //   Col 1: Exact DigiKey Part Number (-ND, MOQ 1 / Cut Tape) — never ambiguous bare numeric MPNs
  //   Col 2: Quantity (sole numeric column so DigiKey's auto-mapper never swaps columns)
  //   Col 3: Short Customer Reference (no long Description text that auto-mapper misreads as part number)
  const dkItems = items.filter((it) => it.store === 'digikey' && (it.dkpn || it.mpn));
  const rows = [
    ['DigiKey Part Number', 'Quantity', 'Customer Reference'],
    ...dkItems.map((it) => {
      const refSlug = it.id.replace(/^dk_/, '').replace(/[^a-zA-Z0-9_-]/g, '');
      return [
        it.dkpn || it.mpn!,
        String(it.qty),
        `GAIA-Slot-${it.slot}-${refSlug}`,
      ];
    }),
  ];
  return (
    rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\r\n') +
    '\r\n'
  );
}

export function buildAmazonOneClickCartUrl(
  items: CartLineItem[],
  checkedMap: Record<string, boolean> = {}
): { url: string | null; includedCount: number; skippedCount: number } {
  const amzItems = items.filter((it) => it.store === 'amazon' && !checkedMap[it.id]);
  const withAsin = amzItems.filter((it) => Boolean(it.asin));
  if (withAsin.length === 0) {
    return { url: null, includedCount: 0, skippedCount: amzItems.length };
  }
  const params = withAsin
    .map((it, idx) => `ASIN.${idx + 1}=${encodeURIComponent(it.asin!)}&Quantity.${idx + 1}=${it.qty}`)
    .join('&');
  return {
    url: `https://www.amazon.com/gp/aws/cart/add.html?${params}`,
    includedCount: withAsin.length,
    skippedCount: amzItems.length - withAsin.length,
  };
}
