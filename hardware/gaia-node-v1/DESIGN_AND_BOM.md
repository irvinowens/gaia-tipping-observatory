# GAIA Open GHG Ground Node v1 — Hardware Architecture, Global BOM, Enclosure & Calibration Specification

**Document Status:** `v1.0 — Pre-Bench Specification (Pending Physical Bench & Outdoor Co-Location Validation)`  
**Hardware License:** `CERN-OHL-P-2.0 OR MIT` | **Documentation License:** `CC-BY-4.0`

---

## 1. Scientific Scope & Honest Measurement Envelope

Before purchasing components, builders and researchers must understand the exact physical envelope of sub-\$100 ground sensors relative to WMO Global Atmosphere Watch (GAW) reference instruments (e.g., \$60,000 Picarro G2301 CRDS):

| Gas Species | Hardware Tier | 2026 Ambient Background (NOAA GML) | WMO GAW Goal | Raw Spec (Post-Anchor Field RMSE) | Scientifically Valid Applications | Prohibited / Invalid Claims |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- |
| **$\text{CO}_2$** | **Tier 1 Core** (`SCD41` photoacoustic NDIR or `Senseair Sunrise/S88` optical NDIR + external `SHT45` PTFE + `BMP581/390`) | `~426–430 ppm` dry air (`+2.5–3.0 ppm/yr`) | `±0.1 ppm` | `±(40 ppm + 5%)` raw [`SCD41`]; `~8–15 ppm` RMSE after 72 h MBL anchor & dry-air correction | Diurnal canopy/soil respiration (`+40–150 ppm`), nocturnal boundary-layer trapping, urban domes (`+30–150 ppm`), wildfire/peatland smoke plumes (`+50–500 ppm`), thaw hotspots | Global `2.5 ppm/yr` background trend replacement; WMO GAW equivalence; sub-`10 ppm` absolute attribution |
| **$\text{CH}_4$** | **Tier 2 Optional Add-On** (`Figaro TGS2611-E00` charcoal-filtered MOX + `ADS1115` 16-bit ADC + 2:1 ratiometric front-end) | `~1.94 ppm` (`1940 ppb`) | `±2 ppb` | Relative conductance proxy (`~1–5 ppm` RMSE only after site co-location with $x_{\text{H}_2\text{O}}$ & $T$) | **Local Plume & Hotspot Detection (`+2 to +100+ ppm`)**: permafrost thermokarst vents, wetland ebullition, smoldering peat, landfills, fugitive gas leaks | Ambient `1.94 ppm ± 10 ppb` background tracking; uncalibrated absolute `ppm`/`ppb` claims |
| **$\text{N}_2\text{O}$** | **Excluded** | `~339 ppb` | `±0.1 ppb` | Physically infeasible `< $1,000` (electrochemical LOD `5–20 ppm`, 15–60× ambient; `4.5 µm` IR swamped by 1,250× higher $\text{CO}_2$) | None (rely on NOAA GML / AGAGE QCL & GC-ECD networks) | **Zero-claim rule:** Never claim ambient $\text{N}_2\text{O}$ sensing |

> [!WARNING]
> **Avoid Fake "eCO₂" VOC Sensors (`CCS811`, `SGP30`, `ENS160`):** Cheap metal-oxide IAQ chips estimate "equivalent $\text{CO}_2$" from indoor human VOCs/ethanol and **cannot** measure outdoor atmospheric $\text{CO}_2$. Always verify a true NDIR or photoacoustic $\text{CO}_2$ cell (`SCD41`, `SCD40`, `Senseair Sunrise`, or `Senseair S88`).

---

## 2. Bill of Materials (BOM) — Tier 1 Core & Tier 2 Expansion

### 2.1 Tier 1 — Core $\text{CO}_2$ + Weather Node (**~\$89 Electronics · 100% Solderless**)

All Tier 1 components snap together using polarized 4-pin JST-SH (`STEMMA QT` / `Qwiic`) cables—no soldering iron required.

| Slot | Role | Recommended Primary SKU | Est. Price (Dec 2026) | Key Spec & I²C Addr | Global Fallbacks (EU / APAC / LatAm / Budget) |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **1** | **Wi-Fi MCU** | **Adafruit QT Py ESP32-S3** (8 MB Flash, STEMMA QT, PID `5426` or 2 MB PSRAM PID `5700`) | **\$12.50** | Dual-core ESP32-S3, USB-C, native `Wire1` STEMMA QT (`SDA=41, SCL=40`) | • **Adafruit Feather ESP32-S3** (PID `5477`, \$19.95, built-in LiPo charger)<br>• **Seeed XIAO ESP32S3** (~\$7.50, APAC/EU/Global)<br>• **Generic ESP32-S3-DevKitC-1** (\$6–8) + JST-SH-to-Female jumper (PID `4397`, \$1.50 — still zero-solder!)<br>• **Seeed XIAO ESP32-C3** (~\$5, 4 MB ultra-budget) |
| **2** | **True $\text{CO}_2$ Sensor** | **Adafruit SCD-41** STEMMA QT (PID `5190`, Sensirion photoacoustic NDIR) | **\$49.95** | `400–5000 ppm`, `±(40 ppm + 5%)`, I²C `0x62` | • **Seeed Grove SCD41** (SKU `101020952`, ~\$44.90) + Grove-to-Qwiic cable (PID `4528`, \$1.50)<br>• **Pimoroni / BerryBase / DigiKey / Mouser** `SEK-SCD41` / `5190`<br>• **Budget:** `SCD40` (`0x62`, 400–2000 ppm, ~\$32–45)<br>• **Tier-1B Optical NDIR Upgrade:** `Senseair Sunrise` (`0x68`, ~\$60) or `S88 LP` (UART, ~\$40) |
| **3** | **Precision T & RH** | **Adafruit Sensirion SHT45 with Factory PTFE Membrane** STEMMA QT (PID `6174`) | **\$13.50** | `±0.1 °C`, `±1.0% RH`, IP67 hydrophobic PTFE filter, I²C `0x44` | • **Adafruit SHT45** w/o PTFE (PID `5665`, \$12.50) or **SHT41** (PID `5776`, \$6.95)<br>• **DigiKey/Mouser/TME** `SHT45-AD1F` (`F` = factory PTFE)<br>• **Commodity:** `SHT31-D` (`0x44`, firmware auto-detects) |
| **4** | **Barometric Pressure** | **Adafruit BMP581** STEMMA QT (PID `6411`, IN STOCK) *or* **BMP390** (PID `4816`) | **\$9.95** (`$10.95` BMP390) | `±3 Pa` rel, `±30–50 Pa` abs; I²C `0x47` (`BMP581`) / `0x77` (`BMP390`) | • **SparkFun Qwiic BMP581/390** *(⚠️ MUST cut rear `I2C` pull-up jumper!)*<br>• **Commodity 3.3V GY-BMP280** (\$2, `0x76`/`0x77`) — firmware auto-detects `BMP581` (`0x01=0x50`), `BMP390` (`0x00=0x60`), `BMP280` (`0xD0=0x58`), `BME280` (`0xD0=0x60`) |
| **5** | **Interconnects** | **2× 50 mm + 1× 100 mm STEMMA QT / Qwiic JST-SH 4-pin cables** (PID `4399`, `4210`) | **\$3.00** | Polarized 28 AWG 4-pin JST-SH; 100 mm cable acts as thermal break to SHT45 | Standard 1.0 mm pitch 4-pin JST-SH cables (SparkFun Qwiic, Pimoroni Qw/ST, AliExpress) |
| **6** | **Power & Enclosure** | **Outdoor 5V 1–2A USB-C adapter + Data USB-C cable + 3D-printed white ASA/PETG Stevenson Shield** (or \$5 stacked white PVC plant saucers + 3× M4 stainless rods + 40-mesh SS insect screen) | **~\$10–\$18** *(if printing/DIY)* | Low-albedo shade, 40° louvers, ≥5 cm drip loop | Any UL/CE outdoor-rated 5V USB-C power brick (or 6V 5W solar + 3.2V 4Ah LiFePO₄ for off-grid) |
| | **Tier 1 Total** | **Core Electronics Only / Complete Outdoor Build** | **\$88.90** *(~\$99–\$107 complete)* | | **Budget Global Build (`XIAO S3` + `SCD40` + `SHT41` + `BMP280` + PVC saucers):** **~\$55–\$65** |

### 2.2 Tier 2 — Optional $\text{CH}_4$ Methane Plume Module (**+\$37–\$41 · Basic Breadboard/Soldering**)

> [!IMPORTANT]
> **MUST buy `TGS2611-E00` (with charcoal filter), NEVER `TGS2611-C00`** (unfiltered variant responds strongly to ethanol/VOCs). Mount in a **separate outboard vented pod ≥ 90 mm away** from the SHT45/SCD41 Stevenson shield so its continuous `280 mW` heater never biases temperature or $\text{CO}_2$.

| Slot | Role | Exact Part / SKU | Est. Price | Notes |
| :--- | :--- | :--- | :---: | :--- |
| **T2-1** | **16-Bit I²C ADC** | **Adafruit ADS1115 STEMMA QT** (PID `1085`, I²C `0x48`) | **\$14.95** | Powered at `3.3 V` on STEMMA QT bus; firmware rejects counterfeit 12-bit ADS1015 clones |
| **T2-2** | **$\text{CH}_4$ Plume Element** | **Figaro TGS2611-E00** (DigiKey / Mouser / TME / RS) | **\$18–\$22** | Heated $\text{SnO}_2$ MOX (`5.00 V ± 0.1 V`, `56 mA` heater, `280 mW` continuous); 48–168 h burn-in required |
| **T2-3** | **Ratiometric 2:1 Divider** | **4× `4.99 kΩ ± 0.1%` 25 ppm/°C metal-film resistors + 2× `100 nF` C0G/X7R ceramic caps** | **\$2.00** | Makes `3.3 V` ADS1115 unconditionally overvoltage-proof and cancels $V_C$ / ADC gain drift identically (Section 4) |
| **T2-4** | **Outboard Vent & Cable** | **1.0 µm hydrophobic ePTFE adhesive vent membrane + 1× STEMMA QT cable + regulated 5.0V wire** | **\$2.50** | Dedicated star-ground return for 56 mA heater; **ZERO RTV silicone sealant** (Section 5.4) |

---

## 3. Electrical, I²C Pull-Up & Thermal Isolation Architecture

### 3.1 Exact Daisy-Chain Wiring Order (Thermal & Voltage-Drop Optimal)

```text
[Upper Sealed Housing — Zone C (Warmest: ~47 mW avg MCU)]
  USB-C 5V ──► ESP32-S3 (Wire1: SDA=41, SCL=40 on QT Py; 100 kHz Standard Mode ONLY)
                  │
                  ├── (50 mm JST-SH) ──► [Zone B — Mid Louver] SCD41 CO₂ (0x62)
                  │                         │
                  │                    (50 mm JST-SH)
                  │                         ▼
                  │                      [Zone A — Lower Louver] BMP581 (0x47) / BMP390 (0x77)
                  │                         │
                  │                    (100 mm JST-SH thermal break, clamped to ambient plate)
                  │                         ▼
                  │                      [Zone A — Bottom Intake (Coldest)] SHT45 PTFE (0x44)
                  │
                  └── (Optional Tier 2, ≥90 mm outboard arm — Zone D)
                         ADS1115 (0x48, VDD=3.3V) ◄── 2:1 Ratiometric Divider ◄── TGS2611-E00 (5.0V)
```

- **Mandatory I²C Clock (`100 kHz`):** Sensirion SCD41 max SCL is `100 kHz`. Running `400 kHz` causes intermittent CRC-8 errors on outdoor harnesses.
- **Time-Division Power Multiplexing:** SCD41 IR pulses draw up to `205 mA` peak while ESP32-S3 Wi-Fi TX draws up to `350 mA` peak. Firmware never transmits Wi-Fi during an SCD41 sampling burst, keeping peak load well inside the QT Py's `600 mA` `AP2112K-3.3` LDO.

### 3.2 I²C Pull-Up Resistance Budget (Verified in Lean 4)

Standard-mode I²C limits sink current to $I_{\text{OL,max}} = 3.0\text{ mA}$ at $V_{\text{OL}} = 0.4\text{ V}$ ($V_{\text{DD}} = 3.3\text{ V}$), requiring:
$$R_{\text{pu,min}} = \frac{V_{\text{DD}} - V_{\text{OL}}}{I_{\text{OL,max}}} = \frac{3.3 - 0.4}{0.003} = 966.\overline{6}\,\Omega$$
Each Adafruit BSS138 level-shifted breakout powered at `3.3 V` places `10 kΩ || 10 kΩ = 5.0 kΩ` on the bus:
- **Tier 1 Core** (QT Py `10 kΩ` + SCD41 `5 kΩ` + SHT45 `5 kΩ` + BMP581/390 `5 kΩ` = 7 parallel `10 kΩ` resistors):
  $$R_{\text{pu,T1}} = \frac{10\,000}{7} \approx 1428.6\,\Omega \implies I_{\text{OL,T1}} = \frac{2.9}{1428.6} = \mathbf{2.03\text{ mA}} < 3.0\text{ mA}\quad(\textbf{PASS})$$
- **Tier 1 + Tier 2** (+ ADS1115 `10 kΩ` = 8 parallel `10 kΩ` resistors):
  $$R_{\text{pu,T2}} = \frac{10\,000}{8} = 1250\,\Omega \implies I_{\text{OL,T2}} = \frac{2.9}{1250} = \mathbf{2.32\text{ mA}} < 3.0\text{ mA}\quad(\textbf{PASS})$$
- **Mixing SparkFun Qwiic (`2.2 kΩ` pull-ups) Hazard:** Adding one unmodified `2.2 kΩ` SparkFun breakout drops $R_{\text{pu,eq}}$ to:
  $$R_{\text{pu,SF}} = \left(\frac{8}{10\,000} + \frac{1}{2200}\right)^{-1} \approx 797.1\,\Omega \implies I_{\text{OL,SF}} = \mathbf{3.64\text{ mA}} > 3.0\text{ mA}\quad(\textbf{FAIL})$$
  **Rule:** Cut the rear `I2C` pull-up jumper trace on any SparkFun Qwiic board added to a 3+ sensor chain!

### 3.3 Conductive Thermal Isolation Budget (`< 0.3 °C` Self-Heating Bias)

Four 28 AWG copper conductors ($A = 4 \times 0.081\text{ mm}^2 = 3.24 \times 10^{-7}\text{ m}^2$, $L = 0.10\text{ m}$, $k_{\text{Cu}} = 400\text{ W/(m}\cdot\text{K)}$) yield:
$$R_{\text{cond,cable}} = \frac{L}{k_{\text{Cu}} A} = \frac{0.10}{400 \times 3.24 \times 10^{-7}} \approx 771.6\text{ K/W}$$
Even at $\Delta T_{\text{MCU}} = 10^\circ\text{C}$, conductive heat flux down the 100 mm JST-SH cable is only $Q = \Delta T / R_{\text{cond}} \approx 13.0\text{ mW}$, sunk to ambient air by clamping the cable midpoint to a louver plate before the bottom-mounted SHT45. Combined with the 12 mm twin-plate thermal bulkhead and SCD41 gated periodic burst (13.3% duty cycle, ~2.4 mA avg), SHT45 self-heating stays `< 0.15 °C` in still air and `< 0.05 °C` in light breeze.

---

## 4. Tier-2 TGS2611-E00 Overvoltage-Proof Ratiometric Analog Front-End

Powering `ADS1115` at `3.3 V` on the STEMMA QT bus gives an absolute maximum analog input rating of `VDD + 0.3 V = 3.6 V`. A naive single `10 kΩ` load divider on a `5.0 V` TGS2611 reaches `4.68 V` during strong plumes (`R_S = 0.68 kΩ`), clamping and damaging the `3.3 V` ADC!

**Solution — Ratiometric 2:1 Tapped Load Divider** using four identical `4.99 kΩ ± 0.1%` metal-film resistors ($R = 4.99\text{ k}\Omega$, total load $R_L = 2R = 9.98\text{ k}\Omega$):

```text
Regulated 5.00 V ± 1% Rail (Vc = VH)
   ├──► [TGS2611-E00 Heater Pin 1 ──(Rh ≈ 83 Ω, 56 mA)── Pin 4] ──► Star GND
   ├──► [TGS2611-E00 Sense Pin 3 ──(Rs)── Pin 2]
   │                                       │
   │                                   [RL1 = 4.99 kΩ 0.1%]
   │                                       ├──► ADS1115 AIN0 (V0) ──[100 nF]──► GND
   │                                   [RL2 = 4.99 kΩ 0.1%]
   │                                       └──► GND
   └──► [Rref1 = 4.99 kΩ 0.1%]
           ├──► ADS1115 AIN1 (V1 = Vc / 2) ──[100 nF]──► GND
        [Rref2 = 4.99 kΩ 0.1%]
           └──► GND
```

**Exact Analytical Properties (All Machine-Checked in Lean 4):**
1. **Unconditional Overvoltage Safety ($\forall R_S \ge 0$, even a dead short $R_S = 0$):**
   $$V_0(R_S) = V_C \frac{R}{R_S + 2R} \le \frac{V_C}{2}$$
   At worst-case +5% USB overvoltage ($V_C = 5.25\text{ V}$): $V_{0,\max} = V_{1,\max} = 2.625\text{ V} < 3.3\text{ V} = V_{\text{DD}}$ (`0.675 V` safety margin).
2. **Maximum Sensor Power Dissipation ($\forall R_S > 0$):**
   $$P_S(R_S) = \frac{V_C^2 R_S}{(R_S + R_L)^2} \le \frac{V_C^2}{4 R_L} = \frac{5.25^2}{4 \times 9980} \approx 0.690\text{ mW} \ll 15\text{ mW datasheet max}$$
3. **Exact Ratiometric Inversion (Cancels $V_C$ Drift AND ADC Gain Error):**
   Since $V_1 = V_C / 2$ and $V_0 = V_C R / (R_S + 2R)$:
   $$R_S = R_L \left(\frac{V_1}{V_0} - 1\right)$$
4. **Humidity/Temperature-Compensated Freundlich Plume Model** (Bastviken et al. 2020; Riddick et al. 2020):
   $$R_0(x_{\text{H}_2\text{O}}, T) = R_{0,\text{ref}} \exp\!\Bigl(-\alpha_{\text{H}_2\text{O}}(x_{\text{H}_2\text{O}} - x_{\text{ref}}) - \alpha_T(T - T_{\text{ref}})\Bigr), \qquad M = M_{\text{ref}}\left(\frac{R_S}{R_0(x_{\text{H}_2\text{O}}, T)}\right)^{-1/\beta}$$
   *(Published as `ch4_plume_proxy` relative enhancement unless site co-located against reference gas / CRDS.)*

---

## 5. Atmospheric Physics Equations (1-to-1 with Firmware & Lean 4)

Certified operational envelope $\mathcal{D}$: $T \in [-40^\circ\mathrm{C}, +60^\circ\mathrm{C}]$, $\mathrm{RH} \in [0\%, 100\%]$, $P \in [500, 1100]\,\mathrm{hPa}$.

1. **WMO CIMO-8 / Sonntag (1990) Magnus–Tetens Saturation Vapor Pressure ($A = 6.112\,\mathrm{hPa}$, $B = 17.62$, $C = 243.12\,^\circ\mathrm{C}$):**
   $$e_s(T) = A \exp\!\left(\frac{B \, T}{T + C}\right) \quad [\mathrm{hPa}], \qquad e_v(T, \mathrm{RH}) = \frac{\mathrm{RH}}{100}\, e_s(T), \qquad x_{\text{H}_2\text{O}} = \frac{e_v}{P}$$
2. **Dry-Air $\text{CO}_2$ Mole Fraction (`xCO₂`) & Water-Vapor Dilution Bias:**
   $$x_{\text{CO}_2} = \frac{c_{\text{wet}}}{1 - e_v / P}, \qquad \Delta_{\text{dil}} = x_{\text{CO}_2} - c_{\text{wet}} = c_{\text{wet}}\,\frac{x_{\text{H}_2\text{O}}}{1 - x_{\text{H}_2\text{O}}} \ge 0$$
   *Benchmark:* At $30^\circ\mathrm{C}$, $80\%\text{ RH}$, $1013.25\,\mathrm{hPa}$, $c_{\text{wet}} = 425\,\mathrm{ppm}$: $e_v \approx 33.87\,\mathrm{hPa}$, $x_{\text{H}_2\text{O}} \approx 3.343\%$, $x_{\text{CO}_2} \approx 439.70\,\mathrm{ppm}$ (**$-14.70\,\mathrm{ppm}$ bias if omitted**). On $\mathcal{D}$, $e_s(T) \le e_s(60) < 201\,\mathrm{hPa} \implies 1 - e_v/P > 0.598 > 0$ (strictly division-by-zero safe).
3. **Zero Double-Compensation Pressure Protocol:**
   - For $P \in [700, 1100]\,\mathrm{hPa}$: send $P_{\text{reg}} = \mathrm{round}(P)$ via SCD41 `set_ambient_pressure` (`0xE000`) before every burst (quantization error $|(P_{\text{reg}} - P)/P| \le 0.5/700 < 7.15 \times 10^{-4} \approx 0.30\,\mathrm{ppm}$ at $425\,\mathrm{ppm}$). Treat SCD41 output directly as $c_{\text{wet}}$—do **not** also multiply by $P_{\text{ref}}/P$.
   - For high-altitude $P \in [500, 700)\,\mathrm{hPa}$: send $P_{\text{reg}} = 700$, scale $c_{\text{wet}} = c_{\text{SCD}} \cdot (700 / P)$, and assert `HIGH_ALTITUDE_EXTRAPOLATED`.
4. **Dew-Point Temperature $T_d$ & Condensation Risk Flag:**
   $$\gamma(T, \mathrm{RH}) = \ln\!\left(\frac{\mathrm{RH}}{100}\right) + \frac{B \, T}{T + C}, \qquad T_d(T, \mathrm{RH}) = \frac{C \, \gamma}{B - \gamma}, \qquad T - T_d = \frac{(T + C)\ln(100/\mathrm{RH})}{\frac{BC}{T + C} + \ln(100/\mathrm{RH})} \ge 0$$
   Flag `QA_CONDENSATION_RISK` whenever $(T - T_d < 1.5^\circ\mathrm{C}) \lor (\mathrm{RH} > 95\%)$ (Lean 4 proves $\mathrm{RH} \in (95, 100]\% \implies T - T_d < 1.5^\circ\mathrm{C}$ everywhere on $\mathcal{D}$, with numerical max $1.10^\circ\mathrm{C}$ at $60^\circ\mathrm{C}$).

---

## 6. Outdoor Weatherproofing, Stevenson Shield & Conformal Coating Warnings

- **3D-Printable Shield ([`enclosure/stevenson_shield.scad`](enclosure/stevenson_shield.scad)):** 125 mm outer diameter (fits Prusa MINI, Bambu A1 mini, Ender 3), 8 plates (double-walled solar cap + open-topped support-free 12 mm thermal bulkhead + 5× 40° downward louvers with 4.5 mm inner rain dams + matching 40° bottom albedo baffle), 62 mm inner sensor chamber lined with 316 stainless 40–60 mesh insect screen, assembled on **3× M4×160 mm A4/316 stainless rods**. Print in **bright-white ASA** (or UV-stabilized white PETG; **never PLA or dark filament**).
- **No 3D Printer? \$5 Hardware-Store Alternative:** Stack 6× `150 mm` bright-white UV-resistant plastic plant saucers (cut `60 mm` center holes in the middle 4 plates, leave top and bottom solid), spaced `13 mm` apart on 3× M4 stainless threaded rods with nylon spacers and stainless insect mesh around the center stack.
- **Cable & Moisture Rules:** Mount SCD41 and BMP581/390 **port-down or sideways** (never port-up). Keep factory PTFE on SHT45 (`PID 6174`). Form a **≥50 mm downward U-shaped drip loop** in the USB-C cable before the housing grommet.
- **Conformal Coating Safety Rules (CRITICAL):**
  1. Default citizen builds: **skip conformal coating** on sensor breakouts.
  2. **NEVER coat SHT45, SCD41, BMP581/390, or TGS2611 sensor ports/membranes** or inside JST-SH/USB-C connectors.
  3. **NEVER use silicone conformal coating or RTV silicone sealant anywhere near Tier-2 `TGS2611-E00`**—silicone off-gassing deposits insulating $\text{SiO}_2$ on the heated $\text{SnO}_2$ bead and permanently destroys $\text{CH}_4$ sensitivity.

---

## 7. Outdoor Siting & Calibration Protocol (Why 400 ppm ABC Must Be Disabled)

### Why Factory 400 ppm ABC Corrupts Outdoor Data
Factory Automatic Baseline Calibration (`ASC` on SCD41, `ABC` on Senseair) forces the lowest weekly reading down to **`400.0 ppm`**. Against 2026 global ambient air (`~426–430 ppm`), factory ABC injects an automatic **`-25 to -35 ppm` bias** and erases real secular trends and multi-day wildfire/peatland plumes. **GAIA firmware explicitly disables ASC in volatile RAM on every boot** (`0x2416 = 0`, never wearing out the 2,000-write EEPROM via `persist_settings`) and verifies `get_automatic_self_calibration_enabled() == 0`.

### Tiered Citizen Calibration Protocol
1. **Tier-A (Baseline Citizen Standard — Zero Extra Gear):** Run outdoors for `≥72 hours`. Filter convectively well-mixed afternoons (`13:00–17:00` local solar time, 10 m wind `> 3.5 m/s`, hourly `σ < 5 ppm`, `RH < 80%`). Compute the 5th–10th percentile dry-air $x_{\text{CO}_2}$ and anchor offset $\Delta c_0$ against the NOAA GML Marine Boundary Layer zonal reference (`gml.noaa.gov/ccgg/mbl/`) for your latitude and day-of-year. Store $\Delta c_0$ in metadata without erasing raw readings.
2. **Tier-B (Optional \$5 Soda-Lime Drift Check):** Flow air through a soda-lime + desiccant scrubber tube (`<5 ppm` $\text{CO}_2$) for 10 min every 6 months as a diagnostic zero check (note: SCD41 `FRC` only accepts targets `≥400 ppm`, so use soda-lime for drift auditing on SCD41, or native zeroing on Senseair Sunrise/S88).
3. **Tier-C (Reference Co-Location / Cylinder Span):** 48–72 h co-location alongside a calibrated CRDS/LI-COR or `450/1000 ppm` span cylinder achieves `±5–10 ppm` $\text{CO}_2$ RMSE.

### Outdoor Siting Checklist
- Height **`1.5–2.0 m`** above grass/bare ground (or `≥2.0 m` above roof/canopy).
- **`≥15 m`** from HVAC/dryer/furnace/kitchen/compost exhausts; **`≥25 m`** from roads/idling driveways (unless tagged `urban_roadside`); **`≥5 m`** from dense hedges.
- Unobstructed shaded breeze (north-facing post in NH / south-facing in SH).

---

## 8. Power Budget (USB-C Mains vs. Off-Grid Solar LiFePO₄)

| Configuration | Avg Current @ 5 V | Avg Power | Daily Energy | Recommended Supply |
| :--- | :---: | :---: | :---: | :--- |
| **Tier 1 Core** (5-min gated SCD41 burst + Wi-Fi sync) | `~13–15 mA` | `~65–75 mW` | `~1.8 Wh/day` | Outdoor 5V 1–2A USB-C **OR** 6V 5W solar + 3.2V 4–6Ah LiFePO₄ (w/ 0 °C NTC charge cutoff) |
| **Tier 1 + Tier 2 $\text{CH}_4$** (+ continuous 56 mA TGS2611 heater) | `~72–75 mA` | `~360–375 mW` | `~8.8 Wh/day` | **5V 1–2A USB-C mains strongly recommended** (off-grid requires 15–20 W solar + ≥60 Wh LiFePO₄) |

---

## 9. Epistemic Scope & Lean 4 Verification Note

- **Machine-Checked in Lean 4 + Mathlib ([`Sensor_Physics_And_Cost.lean`](../../formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean)):** All exact real-valued equations in Sections 3, 4, and 5—I²C parallel pull-up & sink-current bounds (`Tier 1 PASS`, `Tier 1+2 PASS`, `SparkFun 2.2 kΩ FAIL`), conductive thermal resistance, TGS2611 ratiometric 2:1 overvoltage bound & exact inversion, max sensor power `< 15 mW`, WMO Magnus–Tetens $e_s(T) > 0$, dry-air $x_{\text{CO}_2}$ denominator safety (`> 0.598`) & humid benchmark witness (`14.5–15.0 ppm`), quantization error bound (`< 7.15e-4`), dew-point exact inversion & subsumption (`RH > 95% ⇒ T - T_d < 1.5 °C`), and Freundlich power-law bijection.
- **Not Machine-Checked (Empirical / Physical Hardware Domain):** Real-world SCD41 aging/acoustic noise, SHT45 hysteresis, TGS2611 unit-specific coefficients and cross-sensitivity to $\text{H}_2$/$\text{CO}$/VOCs, radiation-shield convective flow in wind/sun, and IEEE-754 floating-point runtime execution on ESP32 hardware.
