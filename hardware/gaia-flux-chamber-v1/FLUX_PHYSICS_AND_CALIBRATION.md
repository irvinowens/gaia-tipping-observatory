# GAIA Open Flux Chamber v1 — Exact Physics, QA/QC Grading & COSORE Data Standard

**License:** `CC-BY-4.0` | **Formal Lean 4 Verification:** [`formal_verification/GaiaFormal/FluxChamber_Physics.lean`](../../formal_verification/GaiaFormal/FluxChamber_Physics.lean)

---

## 1. Exact Vented-Chamber Mass Balance (WPL Cancellation)

Let $V_{\text{eff}} = V_{\text{dome}} + A\,h_{\text{collar}} - V_{\text{sensors}}$ [$\mathrm{m}^3$], collar footprint $A = \pi r^2$ [$\mathrm{m}^2$], chamber pressure $P$ [$\mathrm{Pa}$], headspace temperature $T_K = T + 273.15$ [$\mathrm{K}$], water-vapor mole fraction $x_v = e_v / P \in [0, 1)$, and exact 2019 SI gas constant $R = 8.314462618\,\mathrm{J\,mol^{-1}\,K^{-1}}$.

Total dry-air moles inside the chamber are $N_{\text{dry}} = \frac{P(1 - x_v)V_{\text{eff}}}{R T_K}$ [$\mathrm{mol}$]. In a pressure-equilibrated vented chamber at constant $(P, T_K)$, evaporation displaces air out the vent carrying trace gas at rate $+x_{g,\text{dry}}\frac{dN_{\text{dry}}}{dt}$. Expanding $\frac{d(N_{\text{dry}}x_{g,\text{dry}})}{dt} = A F_g + x_{g,\text{dry}}\frac{dN_{\text{dry}}}{dt}$ cancels the displacement term identically (exact chamber WPL cancellation):
$$F_g^{\text{exact}} = \frac{P\,(1 - x_v)\,V_{\text{eff}}}{R\,T_K\,A}\cdot\left.\frac{d x_{g,\text{dry}}}{dt}\right|_{t=0} \quad [\mu\mathrm{mol\,m^{-2}\,s^{-1}}]$$

**Exact IUPAC Unit Conversions (from $F$ in $\mu\mathrm{mol\,m^{-2}\,s^{-1}}$, $86{,}400\,\mathrm{s\,d^{-1}}$):**
- **Carbon Mass Flux ($\mathrm{mg\,C\,m^{-2}\,d^{-1}}$):** $F \times 12.011 \times 86.4 = \mathbf{1037.7504}\,F$
- **$\text{CO}_2$ Mass Flux ($\mathrm{g\,CO}_2\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$):** $F \times 44.0095 \times 0.0864 = \mathbf{3.8024208}\,F$
- **$\text{CH}_4$ Mass Flux ($\mathrm{mg\,CH}_4\,\mathrm{m}^{-2}\,\mathrm{d}^{-1}$):** $F_{\text{CH}_4} \times 16.0425 \times 86.4 = \mathbf{1386.072}\,F_{\text{CH}_4}$

---

## 2. Water-Vapor Dilution Flux-Bias Theorem (Why Per-Sample Dry-Air Conversion Is Mandatory)

With $x_{\text{dry}}(t) = c_{\text{wet}}(t) / (1 - x_v(t))$ for $x_v(t) \in [0, 1)$, exact differentiation yields:
$$\frac{d x_{\text{dry}}}{dt} = \frac{1}{1 - x_v}\frac{d c_{\text{wet}}}{dt} + \frac{c_{\text{wet}}}{(1 - x_v)^2}\frac{d x_v}{dt}$$
Whenever soil evaporation raises water vapor ($\frac{dx_v}{dt} > 0$) while $c_{\text{wet}} > 0$ and $\frac{dx_{\text{dry}}}{dt} \ge 0$, regressing raw wet $c_{\text{wet}}(t)$ **strictly underestimates** true dry-air slope:
$$\frac{dc_{\text{wet}}}{dt} < (1 - x_v)\frac{dx_{\text{dry}}}{dt} \le \frac{dx_{\text{dry}}}{dt}$$
*Example:* At $30^\circ\mathrm{C}$ with $\mathrm{RH}$ rising $55\% \to 95\%$ over $300\,\mathrm{s}$ ($\frac{dx_v}{dt} = 5.57\times 10^{-5}\,\mathrm{s}^{-1}$, $c_{\text{wet}} = 500\,\mathrm{ppm}$), omitting dry-air conversion creates a **`-0.0287 ppm/s` (`-24.0%`)** false underestimation of a $1.0\,\mu\mathrm{mol\,m^{-2}\,s^{-1}}$ respiration flux!

---

## 3. Exact Baseline-Offset Cancellation & Hutchinson–Mosier (HMR) Non-Linear Chamber Model

1. **Exact OLS Offset Invariance (Why \$50 `SCD41` Achieves 100× Higher SNR in a Chamber):**
   For any sample set $\{(t_i, y_i)\}_{i=1}^N$ with $S_{tt} = \sum (t_i - \bar{t})^2 > 0$, adding ANY constant zero-offset drift $\Delta c_0 \in \mathbb{R}$ leaves centered OLS slope **100% invariant**:
   $$\hat{\beta}_1(y + \Delta c_0) = \hat{\beta}_1(y), \qquad \hat{\beta}_1(g\,y + \Delta c_0) = g\,\hat{\beta}_1(y)$$
   And by Cauchy–Schwarz, the centered coefficient of determination satisfies $R^2 = \frac{S_{ty}^2}{S_{tt}S_{yy}} \in [0, 1]$.
2. **Hutchinson–Mosier (HMR) Exponential Saturation Model:**
   As headspace gas accumulates toward soil pore concentration $C_\infty$, the concentration obeys:
   $$C'(t) = \kappa\,(C_\infty - C(t)), \quad C(0) = C_0 \iff C(t) = C_\infty - (C_\infty - C_0)\,e^{-\kappa t}, \qquad C'(0) = \kappa\,(C_\infty - C_0)$$
   Linear secant fitting over closure duration $T$ strictly underestimates true initial flux for all $u = \kappa T > 0$:
   $$0 < \frac{(C(T) - C(0))/T}{C'(0)} = \frac{1 - e^{-u}}{u} < 1$$
   Given denoised endpoints $(C_0, C_1, C_2)$ at $t = 0, T/2, T$ with $\Delta_1 = C_1 - C_0$, $\Delta_2 = C_2 - C_1$, and $r = \Delta_2 / \Delta_1 \in (0, 1)$, the **exact closed-form 3-point HMR estimator** recovers $\kappa$ and $C'(0)$ identically:
   $$\kappa = \frac{2}{T}\ln\!\left(\frac{1}{r}\right), \qquad C'(0) = \frac{\Delta_1}{T/2}\cdot\frac{\ln(1/r)}{1 - r} > \frac{\Delta_1}{T/2}$$
   *(Firmware caps the HMR amplification factor $m_{\text{HM}} / m_{\text{OLS}} \le 2.0$ to prevent noise blow-up and logs both `fco2_lin` and `fco2_hmr`.)*

---

## 4. Vent Tube Sizing & TGS2611 Closed-Chamber Humidity-Confound Decomposition

1. **Xu et al. (2006) Vent Tube (`d = 4.0 mm ID`, `L = 150 mm`, dual-disk wind baffle):**
   - Hagen–Poiseuille pressure equilibration time across $V_{\text{eff}} \in [4.5, 30]\,\mathrm{L}$, $P \in [50, 110]\,\mathrm{kPa}$:
     $$\tau_P = \frac{128\,\mu_{\text{air}}\,L\,V_{\text{eff}}}{\pi\,d^4\,P} \le \mathbf{0.259\,\mathrm{s}} < 1.0\,\mathrm{s} \quad (\mathbf{0.021\text{–}0.025\,\mathrm{s}}\text{ at nominal } 4.79\text{–}5.51\,\mathrm{L}\text{ Rev 2 headspace, } 101.3\,\mathrm{kPa})$$
   - Fickian diffusive gas loss over $T_{\text{close}} = 600\,\mathrm{s}$ ($D_{\text{CH}_4} = 2.12\times 10^{-5}\,\mathrm{m}^2\,\mathrm{s}^{-1}$):
     $$f_{\text{loss}}^{\text{upper}} = \frac{\pi\,d^2\,D_{\text{CH}_4}\,T_{\text{close}}}{4\,L\,V_{\text{eff}}} \le \mathbf{0.0213\%} < 0.1\%$$
2. **TGS2611-E00 Log-Derivative Confound Decomposition:**
   With $R_s(t) = R_0(x_v(t), T(t))\,(M(t)/M_{\text{ref}})^{-\beta}$ and $R_0(x_v, T) = R_{0,\text{ref}}\exp(-\alpha_{\text{H}_2\text{O}}(x_v - x_{\text{ref}}) - \alpha_T(T - T_{\text{ref}}))$:
   $$-\frac{d\ln R_s}{dt} = \underbrace{\beta\,\frac{M'(t)}{M(t)}}_{\text{True }\text{CH}_4\text{ flux}} + \underbrace{\alpha_{\text{H}_2\text{O}}\,x_v'(t) + \alpha_T\,T'(t)}_{\text{Humidity + thermal confound}}$$
   Dividing $R_s(t)$ by $R_0(x_v(t), T(t))$ cancels $R_{0,\text{ref}}$, $x_v'(t)$, and $T'(t)$ identically ($\frac{d}{dt}\ln(R_s/R_0) = -\beta M'/M$). Firmware asserts **`REJECTED_HUMIDITY_CONFOUND`** on $\text{CH}_4$ strictly at Priority 1 whenever $\mathrm{RH} > 97\%$, $T - T_d < 0.8^\circ\mathrm{C}$, $|\Delta x_v| > 0.015$, or the compensated signal fails to exceed $k_{\text{conf}}\,(\alpha_{\text{H}_2\text{O}}|\Delta x_v| + \alpha_T|\Delta T|)$ ($k_{\text{conf}} = 1.0$ standard, $2.0$ strict).

---

## 5. Deterministic Publication-Grade QA/QC Gates & Ebullition Separation

Evaluated strictly in order after a **90-second SCD41 diffusive deadband** (and 3-point Hampel acoustic spike trim applied before leak-drop evaluation):

| Priority | Grade | Exact Automated Firmware Rule |
| :---: | :--- | :--- |
| **1** | `REJECTED_HUMIDITY_CONFOUND` | *(CH₄ channel; never bypassed by ebullition)* $\mathrm{RH} > 97\%$ OR $T - T_d < 0.8^\circ\mathrm{C}$ OR $|\Delta x_v| > 0.015$ OR $S_{\text{CH}_4} < k_{\text{conf}} H_{\text{conf}}$ |
| **2** | `REJECTED_LEAK` | Hall/reed lid seal breach, sustained vent overpressure $|\Delta P| > 3.0\,\mathrm{Pa}$ (`>30 s`), post-Hampel mid-closure $\text{CO}_2$ drop `> 40 ppm`, or greenhouse heating $|\Delta T| > 2.5^\circ\mathrm{C}$ |
| **3** | `EBULLITION_EVENT` | **Retained separately (NEVER discarded!):** Passes Gates 1–2 AND exhibits a verified persistent $\text{CH}_4$ step-jump $\Delta C_{\text{step}} > \max(5.0\,\mathrm{ppm}, 6\sigma_{\Delta})$ with simultaneous step-window $|\Delta x_v| < 0.002$ and $|\Delta P| < 2.0\,\mathrm{Pa}$. Partitions exact mass-conserving $F_{\text{total}} = F_{\text{diff}} + F_{\text{ebull}}$ via local-lag (`k=3`, 15 s) robust median diffusive slope! |
| **4** | `GRADE_A` / `GRADE_A_NEAR_ZERO` | Passes Gates 1–2, `collar_age >= 24 h`, $|\Delta T| \le 1.5^\circ\mathrm{C}$, AND either (a) above MDF (`|ΔCO₂| >= 30 ppm` or `|ΔCH₄| >= 3 ppm`) with $R^2 \ge 0.95$, OR (b) **valid near-zero flux** (`|ΔC| < MDF` AND `RMSE <= σ_sensor`, eliminating Parkin et al. 2012 upward $R^2$-filtering bias!) |
| **5** | `GRADE_B` / `REJECTED_NOISE` | Passes Gates 1–2 with `0.85 <= R² < 0.95`, OR `1.5 < |ΔT| <= 2.5 °C`, OR `collar_age < 24 h` (including valid near-zero flux during collar spin-up) → `GRADE_B`; above-MDF with `R² < 0.85` and no verified ebullition step → `REJECTED_NOISE` |

---

## 6. Level-0 Raw & COSORE / BAWLD-CH4 Provenance CSV Schema

Every closure cycle writes two linked files to MicroSD:
1. **Level-0 Raw 5-second closure file (`/flux/YYYYMMDD/c_<seq>.csv`):**
   `t_s,co2_wet_ppm,co2_dry_ppm,temp_c,rh_pct,press_pa,x_h2o,tgs_v0_v,tgs_v1_v,tgs_rs_ohm,ch4_dry_ppm,ch4_valid,lid_closed`  
   *(Retaining un-transformed `co2_wet_ppm`, `tgs_v0_v`, and `tgs_v1_v` guarantees that any researcher or GAIA ingestion server can independently recompute dry-air WPL conversion, verify `Vc = 2*V1 ∈ [4.80, 5.20] V`, and re-run Lean-verified OLS/HMR/ebullition solvers without trusting device math.)*
2. **COSORE / BAWLD-CH4 Summary file (`/flux/cosore_summary.csv`):**
   `site_id,node_id,lat_pub,lon_pub,chamber_mode,collar_area_m2,headspace_vol_l,cycle_id,ts_start_utc,closure_dur_s,deadband_s,n_samples,t_mean_c,t_delta_c,rh_mean_pct,p_mean_pa,fco2_lin_umol_m2_s,fco2_hmr_umol_m2_s,fco2_mgc_m2_d,fco2_r2,fco2_rmse_ppm,fch4_total_mgc_m2_d,fch4_diff_mgc_m2_d,fch4_ebull_mgc_m2_d,ch4_regime,co2_grade,ch4_grade,qa_flags,fw_channel,firmware_ver,fw_git_sha,fw_dirty,fw_app_sha256`

---

## 7. Network Data Provenance, Custom Builds & 3-Tier Quarantine Policy

Tinkerers, university labs, and Global South engineers are **100% free to inspect, fork, compile from source, and adapt firmware** (zero DRM, zero flash lockouts). To prevent accidental mathematical bugs in custom forks—or malicious spoofing—from contaminating shared climate datasets, GAIA enforces **four layered controls**:

1. **Safe-by-Default Build Provenance (`repro_flags.py`):** Local or dirty source trees automatically compile with `GAIA_FW_CHANNEL="custom"`, `GAIA_FW_DIRTY=1`, `FLUX_QA_CUSTOM_FIRMWARE = 1 << 13` (`0x2000`), and default `grouptag=gaia-flux-v1-sandbox`. Only clean, tagged CI builds (or bit-for-bit identical local `verify_binary.sh --rebuild` runs) emit `fw_channel="official"` and SLSA-attested `esp_app_get_description()->app_elf_sha256`.
2. **Fork-SHA Privacy Redaction:** Whenever `fw_channel != "official"` or `fw_dirty != 0`, uploaded CSVs and telemetry **automatically redact `fw_git_sha` to `"custom"`** (preserving the real commit SHA only over local USB Serial `STATUS`) so searching a public GitHub fork commit can never deanonymize an operator's home privacy cell.
3. **Level-0 Raw Archival & Server-Side Canonical Re-Computation:** Summary-only pre-computed fluxes are **never** admitted above Tier 0—not even from official binaries. Any ingestion pipeline promoting data to Tier 1/2 independently recomputes fluxes and QA grades from the Level-0 raw 5-second measurands (`co2_wet_ppm`, `tgs_v0_v`, `tgs_v1_v`, `T`, `RH`, `P`, `lid_closed`) using the Lean-verified canonical solver; any `> 1%` flux or QA-grade mismatch triggers **`CLIENT_MATH_MISMATCH`** and auto-demotes to Tier 0 Sandbox. *(Note: self-reported metadata prevents accidental fork bugs, whereas server-side raw re-computation + spatial quarantine mitigate both bugs and adversarial spoofing.)*
4. **Strict 3-Tier Governance (Hard Air-Gap from `GAIA-HSMC`):**
   - **Tier 0 (`SANDBOX / CUSTOM`, `gaia-flux-v1-sandbox`):** All custom/dirty builds and summary-only posts. Full tinkerer dashboard + automated Math-Parity Diff Report; 100% quarantined from public maps, COSORE/BAWLD-CH4 exports, and `GAIA-HSMC`.
   - **Tier 1 (`COMMUNITY_RAW_VERIFIED`, `gaia-flux-v1`):** Official SLSA build + Level-0 raw 5 s series + clean server re-computation + 7-day burn-in + `N ≥ 3` multi-operator spatial corroboration. Exploratory community layer only; **strictly quarantined from `GAIA-HSMC v2.0` tipping alerts**.
   - **Tier 2 (`REFERENCE_CALIBRATED`):** Tier 1 **+** published physical co-location certificate (LI-COR / Picarro / GC Bland–Altman bias & empirical MDF). Eligible for peer-reviewed COSORE/BAWLD-CH4 synthesis and regional ecosystem model validation. *(Custom drivers or improved algorithms graduate into Tier 1 by submitting a PR that passes `test_flux_chamber.cpp`, Lean 4 verification, and maintainer review.)*
5. **Walk-By BLE 5.0 Extended Advertising, RF Power & Rev 2 System Autonomy (`ble_telemetry.hpp`, Lean 4 Theorems `F7.3–F7.5`):**
   - Remote field sites without Wi-Fi or cell service can offload telemetry over **strictly read-only BLE** (zero pairing, zero writable GATT characteristics, zero GPS/PII/fork-SHA in advertisements, TRNG static random BLE address, `SET_BLE OFF` available, RF-silenced during active sampling & servo strokes).
   - The complete 80-byte latest closure summary + provenance + IEEE-802.3 CRC-32 fits in a single unchained 115-byte BLE 5.0 `AUX_ADV_IND` PDU (`T_adv = 4.0 s`, `0 dBm`, 1M PHY) alongside a BLE 4.2 legacy beacon and read-only indexed GATT pages (48 recent closures + full Level-0 raw 5 s closure chunks).
   - **Active RF TX Energy (Machine-Checked in Lean 4 Theorems `F7.3–F7.4`):** At $V = 3.3\,\mathrm{V}$ and conservative peak active current $I_{\mathrm{act}} = 150\,\mathrm{mA}$, $E_{\mathrm{RF}} = 24 V I_{\mathrm{act}} (t_{\mathrm{on}}/T_{\mathrm{adv}})$ yields **`0.01782 Wh/d`** (`< 0.22%` of the Rev 2 `8.21 Wh/d` `Feather S3` CO₂ system load, and `< 1%` of the ultra-conservative `1.79 Wh/d` MCU-only floor proved in Theorem `F7.4`) at `4.0 s` Dual 1M PHY (`t_on = 6 ms`), **`0.014256 Wh/d`** at `5.0 s`, and **`0.033264 Wh/d`** at `5.0 s` Coded PHY S=8 (`t_on = 14 ms`).
   - **Rev 2 System Power, ADC Safety, I²C Sink, Gasket Force & Floating Stiffness (Machine-Checked in Lean 4 Theorem `F7.5`):** Exact rational proofs cover full-system `12 V` loads (`Feather S3`: `8.21`/`20.21 Wh/d`; `DevKitC-1`: `10.89`/`22.89 Wh/d`), `1.0 PSH` net-positive harvest and multi-day zero-sun autonomy across Tiers `G1`/`G2`/`W1`/`C1`, `TGS2611` 2:1 ADC ceiling (`≤ 2.625 V < 3.30 V`), `Feather S3` I²C pull-up sink (`< 2.61 mA < 3.00 mA`), hollow EPDM D-bulb sealing force (`2.696 N < 5.4 N`), and `OD 520 mm` floating ring `> 2.8×` waterplane stiffness. *(Epistemic scope: Lean 4 certifies exact real-valued mathematical inequalities; physical ESP32-S3 modem sleep retention, field seal compression, and sensor calibration require physical bench/field validation.)*

---

## 8. Scientific References

1. **Bastviken, D., Sundgren, I., Natchimuthu, S., Reyier, H., & Gålfalk, M. (2015).** Technical Note: Cost-efficient approaches to measure carbon dioxide ($\text{CO}_2$) fluxes and concentrations in terrestrial and aquatic environments using mini loggers. *Biogeosciences*, 12, 3849–3859. `doi:10.5194/bg-12-3849-2015`
2. **Bastviken, D., Nygren, J., Schenk, J., Parellada Massana, R., & Duc, N. T. (2020).** Technical Note: Facilitating the use of low-cost methane ($\text{CH}_4$) sensors in flux chambers — calibration, data processing, and an open-source make-it-yourself logger. *Biogeosciences*, 17, 3659–3667. `doi:10.5194/bg-17-3659-2020`
3. **Xu, L., Furtaw, M. D., Madsen, R. A., Garcia, R. L., Anderson, D. J., & McDermitt, D. K. (2006).** On maintaining pressure equilibrium between a soil $\text{CO}_2$ flux chamber and the ambient air. *Journal of Geophysical Research: Atmospheres*, 111, D08S10. `doi:10.1029/2005JD006435`
4. **Hutchinson, G. L., & Mosier, A. R. (1981).** Improved soil cover method for field measurement of nitrous oxide fluxes. *Soil Science Society of America Journal*, 45(2), 311–316. `doi:10.2136/sssaj1981.03615995004500020017x`
5. **Parkin, T. B., Venterea, R. T., & Hargreaves, S. K. (2012).** Calculating the detection limits of chamber-based soil greenhouse gas flux measurements. *Journal of Environmental Quality*, 41(3), 705–715. `doi:10.2134/jeq2011.0394`
6. **Bond-Lamberty, B., Christianson, D. S., Malhotra, A., Pennington, S. C., Sihi, D., et al. (2020).** COSORE: A community database for continuous soil respiration and other soil-atmosphere greenhouse gas flux data. *Global Change Biology*, 26(12), 7268–7283. `doi:10.1111/gcb.15353`
7. **Kuhn, M. A., Varner, R. K., Bastviken, D., Crill, P., MacIntyre, S., et al. (2021).** BAWLD-CH4: A comprehensive dataset of methane fluxes from boreal and arctic ecosystems. *Earth System Science Data*, 13, 5151–5189 (`doi:10.5194/essd-13-5151-2021`); complementing eddy-covariance tower syntheses such as **Delwiche, K. B., Knox, S. H., Malhotra, A., et al. (2021)**, FLUXNET-CH4: A global, multi-ecosystem dataset and analysis of methane seasonality from freshwater wetlands, *Earth System Science Data*, 13, 3607–3689 (`doi:10.5194/essd-13-3607-2021`).

