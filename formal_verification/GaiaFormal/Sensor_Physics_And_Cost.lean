import Mathlib.Analysis.SpecialFunctions.ExpDeriv
import Mathlib.Analysis.SpecialFunctions.Log.Basic
import Mathlib.Analysis.SpecialFunctions.Pow.Real
import Mathlib.Tactic

/-!
# Formal Mathematical Verification of GAIA Open GHG Ground Node v1
# (Atmospheric Sensing Physics, Electrical Safety, Privacy Grid & GCP Cost Scaling)

Machine-checks every analytical equation, physical safety bound, circuit overvoltage proof,
dew-point inversion & subsumption theorem, latitude-normalized privacy-grid bound, and
closed-form GCP open-network scaling cost identity published in:
- `hardware/gaia-node-v1/DESIGN_AND_BOM.md`
- `hardware/gaia-node-v1/OPEN_NETWORK_AND_COST_ANALYSIS.md`

Epistemic scope: This file certifies exact real-valued mathematical identities and bounds
under Lean 4's standard foundational axioms (`propext`, `Classical.choice`, `Quot.sound`)
with zero `sorry`s and zero non-standard axioms. It does NOT certify IEEE-754 floating-point
runtime equivalence on ESP32 silicon, empirical sensor aging/drift/cross-sensitivity, or
future cloud provider pricing changes.
-/

namespace GaiaFormal.SensorNode

open Real

noncomputable section

/-! ## Section 1: WMO CIMO-8 Magnus–Tetens Saturation Vapor Pressure & Dry-Air `xCO₂` -/

/-- WMO CIMO-8 / Sonntag (1990) Magnus–Tetens constants over liquid water. -/
def magnusA : ℝ := 6112 / 1000    -- 6.112 hPa
def magnusB : ℝ := 1762 / 100     -- 17.62
def magnusC : ℝ := 24312 / 100    -- 243.12 °C

/-- Saturation vapor pressure `e_s(T)` [hPa]. -/
def magnusEs (T : ℝ) : ℝ :=
  magnusA * Real.exp (magnusB * T / (T + magnusC))

/-- Actual water vapor partial pressure `e_v(T, RH)` [hPa]. -/
def vaporPressure (T RH : ℝ) : ℝ :=
  (RH / 100) * magnusEs T

/-- Dry-air CO₂ mole fraction `xCO₂ = c_wet / (1 - e_v / P)` [ppm]. -/
def dryAirXCO2 (c_wet T RH P : ℝ) : ℝ :=
  c_wet / (1 - vaporPressure T RH / P)

/-- Theorem S1.1: `e_s(T)` is strictly positive for every temperature `T ∈ ℝ`. -/
theorem magnusEs_pos (T : ℝ) : 0 < magnusEs T := by
  unfold magnusEs magnusA
  positivity

/-- Theorem S1.2: Exact derivative of `e_s(T)` and strict monotonicity for `T > -243.12 °C`. -/
theorem magnusEs_hasDerivAt {T : ℝ} (hT : -magnusC < T) :
    HasDerivAt magnusEs (magnusEs T * (magnusB * magnusC / (T + magnusC) ^ 2)) T := by
  have hden : T + magnusC ≠ 0 := by linarith
  have h1 : HasDerivAt (fun x : ℝ => magnusB * x) magnusB T := by
    simpa using (hasDerivAt_id T).const_mul magnusB
  have h2 : HasDerivAt (fun x : ℝ => x + magnusC) 1 T := by
    simpa using (hasDerivAt_id T).add_const magnusC
  have hq : HasDerivAt (fun x : ℝ => magnusB * x / (x + magnusC))
      ((magnusB * (T + magnusC) - magnusB * T * 1) / (T + magnusC) ^ 2) T :=
    h1.div h2 hden
  have hq' : HasDerivAt (fun x : ℝ => magnusB * x / (x + magnusC))
      (magnusB * magnusC / (T + magnusC) ^ 2) T := by
    convert hq using 1
    ring
  have he := hq'.exp
  have hm := he.const_mul magnusA
  convert hm using 1
  unfold magnusEs
  ring

theorem magnusEs_strictMono {T1 T2 : ℝ} (h1 : -magnusC < T1) (hlt : T1 < T2) :
    magnusEs T1 < magnusEs T2 := by
  unfold magnusEs magnusA
  have hA : (0 : ℝ) < 6112 / 1000 := by norm_num
  apply mul_lt_mul_of_pos_left _ hA
  apply Real.exp_lt_exp.mpr
  have hd1 : 0 < T1 + magnusC := by linarith
  have hd2 : 0 < T2 + magnusC := by linarith
  rw [div_lt_div_iff₀ hd1 hd2]
  unfold magnusB magnusC at *
  nlinarith

/-- Helper rational bound: `exp(x) ≤ 1 + x + x^2/2 + x^3/6 + x^4/24 + x^5/90` for `0 ≤ x ≤ 1`. -/
private lemma exp_le_poly_unit {x : ℝ} (hx0 : 0 ≤ x) (hx1 : x ≤ 1) :
    Real.exp x ≤ 1 + x + x ^ 2 / 2 + x ^ 3 / 6 + x ^ 4 / 24 + x ^ 5 / 90 := by
  have hb := Real.exp_bound (x := x) (n := 5) (by rw [abs_of_nonneg hx0]; exact hx1) (by norm_num)
  have hsum : (∑ m ∈ Finset.range 5, x ^ m / (m.factorial : ℝ))
      = 1 + x + x ^ 2 / 2 + x ^ 3 / 6 + x ^ 4 / 24 := by
    simp [Finset.sum_range_succ, Nat.factorial]
  rw [hsum, abs_le] at hb
  have hrem : |x| ^ 5 * ((5 + 1 : ℕ) / ((Nat.factorial 5 : ℝ) * (5 : ℕ))) = x ^ 5 / 100 := by
    rw [abs_of_nonneg hx0]
    norm_num [Nat.factorial]
    ring
  have h100 : x ^ 5 / 100 ≤ x ^ 5 / 90 := by
    have : 0 ≤ x ^ 5 := by positivity
    linarith
  linarith [hb.2]

/-- Helper lower bound: `1 + x + x^2/2 + x^3/6 + x^4/24 ≤ exp(x)` for `x ≥ 0`. -/
private lemma poly_le_exp_nonneg {x : ℝ} (hx0 : 0 ≤ x) :
    1 + x + x ^ 2 / 2 + x ^ 3 / 6 + x ^ 4 / 24 ≤ Real.exp x := by
  have h := Real.sum_le_exp_of_nonneg hx0 5
  have hsum : (∑ m ∈ Finset.range 5, x ^ m / (m.factorial : ℝ))
      = 1 + x + x ^ 2 / 2 + x ^ 3 / 6 + x ^ 4 / 24 := by
    simp [Finset.sum_range_succ, Nat.factorial]
  linarith

/-- Theorem S1.3: On the certified envelope `T ∈ [-40, 60] °C`, `e_s(T) < 201 hPa`. -/
theorem magnusEs_envelope_upper {T : ℝ} (hT_lo : -40 ≤ T) (hT_hi : T ≤ 60) :
    magnusEs T < 201 := by
  have hle : magnusEs T ≤ magnusEs 60 := by
    rcases eq_or_lt_of_le hT_hi with rfl | hlt
    · exact le_rfl
    · exact le_of_lt (magnusEs_strictMono (by unfold magnusC; linarith) hlt)
  have h60 : magnusEs 60 < 201 := by
    unfold magnusEs magnusA magnusB magnusC
    set y : ℝ := (1762 / 100 * 60 / (60 + 24312 / 100)) / 4 with hy_def
    have hy0 : 0 ≤ y := by rw [hy_def]; norm_num
    have hy1 : y ≤ 1 := by rw [hy_def]; norm_num
    have hexp_eq : Real.exp (1762 / 100 * 60 / (60 + 24312 / 100)) = (Real.exp y) ^ 4 := by
      rw [← Real.exp_nat_mul]
      congr 1
      rw [hy_def]
      ring
    have hexp_y : Real.exp y ≤ 1 + y + y ^ 2 / 2 + y ^ 3 / 6 + y ^ 4 / 24 + y ^ 5 / 90 :=
      exp_le_poly_unit hy0 hy1
    have hy_val : 1 + y + y ^ 2 / 2 + y ^ 3 / 6 + y ^ 4 / 24 + y ^ 5 / 90 < 2394 / 1000 := by
      rw [hy_def]
      norm_num
    have hlt_y : Real.exp y < 2394 / 1000 := lt_of_le_of_lt hexp_y hy_val
    have hpow : (Real.exp y) ^ 4 < (2394 / 1000 : ℝ) ^ 4 :=
      pow_lt_pow_left₀ hlt_y (le_of_lt (Real.exp_pos y)) (by norm_num)
    rw [hexp_eq]
    norm_num at hpow ⊢
    linarith
  linarith

/-- Theorem S1.4: Division-by-zero safety on the certified operational envelope
`T ∈ [-40, 60] °C`, `RH ∈ [0, 100]%`, `P ∈ [500, 1100] hPa`:
`0 ≤ e_v / P < 0.402` and `1 - e_v / P > 0.598 > 0`. -/
theorem xCO2_denom_safe {T RH P : ℝ}
    (hT_lo : -40 ≤ T) (hT_hi : T ≤ 60)
    (hRH0 : 0 ≤ RH) (hRH100 : RH ≤ 100)
    (hP_lo : 500 ≤ P) :
    0 ≤ vaporPressure T RH / P ∧
    vaporPressure T RH / P < 402 / 1000 ∧
    (598 / 1000 : ℝ) < 1 - vaporPressure T RH / P := by
  have hes_pos : 0 < magnusEs T := magnusEs_pos T
  have hes_lt : magnusEs T < 201 := magnusEs_envelope_upper hT_lo hT_hi
  have hev_nn : 0 ≤ vaporPressure T RH := by
    unfold vaporPressure; positivity
  have hev_lt : vaporPressure T RH < 201 := by
    unfold vaporPressure
    nlinarith
  have hP_pos : 0 < P := by linarith
  have hratio_nn : 0 ≤ vaporPressure T RH / P := div_nonneg hev_nn (le_of_lt hP_pos)
  have hratio_lt : vaporPressure T RH / P < 402 / 1000 := by
    rw [div_lt_iff₀ hP_pos]
    nlinarith
  exact ⟨hratio_nn, hratio_lt, by linarith⟩

/-- Theorem S1.5: Exact water-vapor dilution bias identity and strict positivity. -/
theorem xCO2_dilution_identity {c_wet x_h2o : ℝ}
    (hc : 0 < c_wet) (hx0 : 0 < x_h2o) (hx1 : x_h2o < 1) :
    c_wet / (1 - x_h2o) > c_wet ∧
    c_wet / (1 - x_h2o) - c_wet = c_wet * (x_h2o / (1 - x_h2o)) := by
  have hden : 0 < 1 - x_h2o := by linarith
  have hdiff : c_wet / (1 - x_h2o) - c_wet = c_wet * (x_h2o / (1 - x_h2o)) := by
    field_simp [ne_of_gt hden]
    ring
  have hpos : 0 < c_wet * (x_h2o / (1 - x_h2o)) := by positivity
  exact ⟨by linarith, hdiff⟩

/-- Theorem S1.6: Humid tropical benchmark witness at
`T = 30 °C, RH = 80 %, P = 1013.25 hPa, c_wet = 425 ppm`:
water-vapor omission bias lies strictly inside `(14.5, 15.0) ppm`. -/
theorem xCO2_humid_benchmark :
    (145 / 10 : ℝ) < dryAirXCO2 425 30 80 (101325 / 100) - 425 ∧
    dryAirXCO2 425 30 80 (101325 / 100) - 425 < (15 : ℝ) := by
  set y : ℝ := (magnusB * 30 / (30 + magnusC)) / 2 with hy_def
  have hy0 : 0 ≤ y := by rw [hy_def]; unfold magnusB magnusC; norm_num
  have hy1 : y ≤ 1 := by rw [hy_def]; unfold magnusB magnusC; norm_num
  have hexp_eq : Real.exp (magnusB * 30 / (30 + magnusC)) = (Real.exp y) ^ 2 := by
    rw [← Real.exp_nat_mul]
    congr 1
    rw [hy_def]; ring
  have hlo_y : (2623 / 1000 : ℝ) < Real.exp y := by
    have hp := poly_le_exp_nonneg hy0
    have hnum : (2623 / 1000 : ℝ) < 1 + y + y ^ 2 / 2 + y ^ 3 / 6 + y ^ 4 / 24 := by
      rw [hy_def]; unfold magnusB magnusC; norm_num
    linarith
  have hhi_y : Real.exp y < (2635 / 1000 : ℝ) := by
    have hp := exp_le_poly_unit hy0 hy1
    have hnum : 1 + y + y ^ 2 / 2 + y ^ 3 / 6 + y ^ 4 / 24 + y ^ 5 / 90 < (2635 / 1000 : ℝ) := by
      rw [hy_def]; unfold magnusB magnusC; norm_num
    linarith
  have hes_lo : (4205 / 100 : ℝ) < magnusEs 30 := by
    unfold magnusEs magnusA
    rw [hexp_eq]
    nlinarith
  have hes_hi : magnusEs 30 < (4245 / 100 : ℝ) := by
    unfold magnusEs magnusA
    rw [hexp_eq]
    nlinarith
  set x : ℝ := vaporPressure 30 80 / (101325 / 100) with hx_def
  have hx_lo : (3320 / 100000 : ℝ) < x := by
    rw [hx_def]; unfold vaporPressure; linarith
  have hx_hi : x < (3352 / 100000 : ℝ) := by
    rw [hx_def]; unfold vaporPressure; linarith
  have hden_pos : 0 < 1 - x := by linarith
  have hdry : dryAirXCO2 425 30 80 (101325 / 100) - 425 = 425 * x / (1 - x) := by
    unfold dryAirXCO2
    rw [← hx_def]
    field_simp [ne_of_gt hden_pos]
    ring
  rw [hdry]
  constructor
  · rw [lt_div_iff₀ hden_pos]; linarith
  · rw [div_lt_iff₀ hden_pos]; linarith

/-! ## Section 2: Barometric Pressure Compensation & SCD41 Quantization Bound -/

/-- Theorem S2.1: Exact ideal-gas barometric pressure round-trip identity. -/
theorem pressure_comp_roundtrip {c_wet P P_ref : ℝ} (hP : 0 < P) (hPref : 0 < P_ref) :
    (c_wet * (P / P_ref)) * (P_ref / P) = c_wet := by
  field_simp [ne_of_gt hP, ne_of_gt hPref]

/-- Theorem S2.2: Integer hPa quantization error of SCD41 `set_ambient_pressure` on `[700, 1100] hPa`
is strictly below `7.15e-4` (`< 0.31 ppm` at `425 ppm`). -/
theorem scd41_pressure_quantization_bound {P P_reg : ℝ}
    (hP_lo : 700 ≤ P) (hround : |P_reg - P| ≤ 1 / 2) :
    |(P_reg - P) / P| ≤ 1 / 1400 ∧ |(P_reg - P) / P| < 715 / 1000000 := by
  have hP_pos : 0 < P := by linarith
  rw [abs_div, abs_of_pos hP_pos]
  have h1 : |P_reg - P| / P ≤ 1 / 1400 := by
    rw [div_le_iff₀ hP_pos]
    nlinarith
  exact ⟨h1, by linarith⟩

/-! ## Section 3: Magnus–Tetens Dew Point Inversion & Condensation Subsumption -/

/-- Magnus auxiliary parameter `γ(T, RH) = ln(RH/100) + B*T/(T+C)`. -/
def magnusGamma (T RH : ℝ) : ℝ :=
  Real.log (RH / 100) + magnusB * T / (T + magnusC)

/-- Exact Magnus–Tetens dew point `T_d(T, RH)` [°C]. -/
def dewPoint (T RH : ℝ) : ℝ :=
  magnusC * magnusGamma T RH / (magnusB - magnusGamma T RH)

/-- Theorem S3.1: Denominator `B - γ(T, RH)` is strictly positive for `T > -243.12 °C`, `RH ∈ (0, 100]`. -/
theorem dewpoint_denom_pos {T RH : ℝ}
    (hT : -magnusC < T) (hRH0 : 0 < RH) (hRH100 : RH ≤ 100) :
    magnusB - magnusGamma T RH = magnusB * magnusC / (T + magnusC) + Real.log (100 / RH) ∧
    0 < magnusB - magnusGamma T RH := by
  have hden : 0 < T + magnusC := by linarith
  have hlog : Real.log (100 / RH) = -Real.log (RH / 100) := by
    rw [← Real.log_inv]
    congr 1
    field_simp [ne_of_gt hRH0]
  have hlog_nn : 0 ≤ Real.log (100 / RH) := by
    apply Real.log_nonneg
    rw [one_le_div hRH0]
    exact hRH100
  have heq : magnusB - magnusGamma T RH = magnusB * magnusC / (T + magnusC) + Real.log (100 / RH) := by
    unfold magnusGamma
    rw [hlog]
    field_simp [ne_of_gt hden]
    ring
  have hbc : 0 < magnusB * magnusC / (T + magnusC) := by
    unfold magnusB magnusC at *; positivity
  exact ⟨heq, by linarith⟩

/-- Theorem S3.2: Exact dew-point inversion identity `e_s(T_d(T, RH)) = e_v(T, RH)`. -/
theorem dewpoint_exact_inversion {T RH : ℝ}
    (hT : -magnusC < T) (hRH0 : 0 < RH) (hRH100 : RH ≤ 100) :
    magnusEs (dewPoint T RH) = vaporPressure T RH := by
  have hDpos : 0 < magnusB - magnusGamma T RH := (dewpoint_denom_pos hT hRH0 hRH100).2
  have hDne : magnusB - magnusGamma T RH ≠ 0 := ne_of_gt hDpos
  have hBne : magnusB ≠ 0 := by unfold magnusB; norm_num
  have hCne : magnusC ≠ 0 := by unfold magnusC; norm_num
  have hfrac : magnusB * dewPoint T RH / (dewPoint T RH + magnusC) = magnusGamma T RH := by
    unfold dewPoint
    have htd_den : magnusC * magnusGamma T RH / (magnusB - magnusGamma T RH) + magnusC
        = magnusC * magnusB / (magnusB - magnusGamma T RH) := by
      field_simp [hDne]; ring
    rw [htd_den]
    field_simp [hDne, hBne, hCne]
    ring
  unfold vaporPressure magnusEs
  rw [hfrac]
  unfold magnusGamma
  rw [Real.exp_add, Real.exp_log (by positivity)]
  ring

/-- Theorem S3.3: Exact dew-point depression formula and thermodynamic bound `T_d ≤ T`. -/
theorem dewpoint_depression_formula {T RH : ℝ}
    (hT : -magnusC < T) (hRH0 : 0 < RH) (hRH100 : RH ≤ 100) :
    T - dewPoint T RH =
      (T + magnusC) * Real.log (100 / RH) /
        (magnusB * magnusC / (T + magnusC) + Real.log (100 / RH)) ∧
    dewPoint T RH ≤ T := by
  have ⟨hDeq, hDpos⟩ := dewpoint_denom_pos hT hRH0 hRH100
  have hTden : 0 < T + magnusC := by linarith
  have hlog : Real.log (100 / RH) = -Real.log (RH / 100) := by
    rw [← Real.log_inv]; congr 1; field_simp [ne_of_gt hRH0]
  have hlog_nn : 0 ≤ Real.log (100 / RH) := by
    apply Real.log_nonneg; rw [one_le_div hRH0]; exact hRH100
  have hDpos' : 0 < magnusB * magnusC / (T + magnusC) + Real.log (100 / RH) := by linarith
  have hform : T - dewPoint T RH =
      (T + magnusC) * Real.log (100 / RH) /
        (magnusB * magnusC / (T + magnusC) + Real.log (100 / RH)) := by
    unfold dewPoint
    rw [eq_div_iff (ne_of_gt hDpos')]
    have hmul : (T - magnusC * magnusGamma T RH / (magnusB - magnusGamma T RH)) *
        (magnusB - magnusGamma T RH) =
        T * magnusB - (T + magnusC) * magnusGamma T RH := by
      field_simp [ne_of_gt hDpos]
      ring
    rw [← hDeq, hmul]
    unfold magnusGamma
    have hlr : Real.log (RH / 100) = -Real.log (100 / RH) := by linarith
    rw [hlr]
    field_simp [ne_of_gt hTden]
    ring
  have hnn : 0 ≤ T - dewPoint T RH := by
    rw [hform]
    exact div_nonneg (mul_nonneg (le_of_lt hTden) hlog_nn) (le_of_lt hDpos')
  exact ⟨hform, by linarith⟩

/-- Theorem S3.4: Domain subsumption on `T ∈ [-40, 60] °C`:
`RH ∈ (95, 100]%` strictly implies `T - T_d < 1.5 °C` (in fact `< 1.15 °C`). -/
theorem condensation_rh95_subsumption {T RH : ℝ}
    (hT_lo : -40 ≤ T) (hT_hi : T ≤ 60)
    (hRH95 : 95 < RH) (hRH100 : RH ≤ 100) :
    T - dewPoint T RH < 3 / 2 := by
  have hT : -magnusC < T := by unfold magnusC; linarith
  have hRH0 : 0 < RH := by linarith
  have ⟨hform, _⟩ := dewpoint_depression_formula hT hRH0 hRH100
  rw [hform]
  have hTden_pos : 0 < T + magnusC := by linarith
  have hTden_le : T + magnusC ≤ 30312 / 100 := by unfold magnusC; linarith
  have hlog_nn : 0 ≤ Real.log (100 / RH) := by
    apply Real.log_nonneg; rw [one_le_div hRH0]; exact hRH100
  have hlog_lt : Real.log (100 / RH) < 53 / 1000 := by
    have h1 : 100 / RH < 100 / 95 := by
      apply div_lt_div_of_pos_left (by norm_num) (by linarith) hRH95
    have h2 : Real.log (100 / RH) < Real.log (100 / 95) :=
      Real.log_lt_log (by positivity) h1
    have h3 : Real.log (100 / 95) ≤ 100 / 95 - 1 :=
      Real.log_le_sub_one_of_pos (by norm_num)
    linarith
  have hbc : (0 : ℝ) < magnusB * magnusC / (T + magnusC) := by
    unfold magnusB magnusC at *; positivity
  have hDpos : 0 < magnusB * magnusC / (T + magnusC) + Real.log (100 / RH) := by linarith
  rw [div_lt_iff₀ hDpos]
  have hbc_ge : (1413 / 100 : ℝ) < magnusB * magnusC / (T + magnusC) := by
    rw [lt_div_iff₀ hTden_pos]
    unfold magnusB magnusC at *
    nlinarith
  nlinarith

/-! ## Section 4: Electrical Safety, I²C Pull-Up Budget, Thermal Leak & TGS2611 Front-End -/

/-- Theorem S4.1: I²C pull-up sink-current compliance at `V_DD = 3.3 V`, `V_OL = 0.4 V`, `I_OL,max = 3.0 mA`.
- Tier 1 (`7 × 10 kΩ` parallel): `I_OL = 2.03 mA < 3.0 mA` (PASS)
- Tier 1 + Tier 2 (`8 × 10 kΩ` parallel): `I_OL = 2.32 mA < 3.0 mA` (PASS)
- Mixing 1 unmodified SparkFun Qwiic `2.2 kΩ` board: `I_OL > 3.63 mA > 3.0 mA` (FAIL) -/
theorem i2c_pullup_sink_bounds :
    let v_drop : ℝ := 33 / 10 - 4 / 10    -- 2.9 V
    let i_max : ℝ := 3 / 1000             -- 3.0 mA
    let r_t1 : ℝ := 10000 / 7
    let r_t2 : ℝ := 10000 / 8
    let r_sf : ℝ := (8 / 10000 + 1 / 2200)⁻¹
    v_drop / r_t1 = 203 / 100000 ∧
    v_drop / r_t1 < i_max ∧
    v_drop / r_t2 = 232 / 100000 ∧
    v_drop / r_t2 < i_max ∧
    i_max < v_drop / r_sf := by
  norm_num

/-- Theorem S4.2: Conductive thermal resistance of 100 mm 4×28 AWG JST-SH cable exceeds `771 K/W`,
bounding conductive heat leak at `ΔT = 10 K` strictly below `13.0 mW`. -/
theorem cable_thermal_resistance_bound :
    let L : ℝ := 1 / 10
    let k_cu : ℝ := 400
    let A : ℝ := 4 * (81 / 1000000000)    -- 4 * 0.081 mm^2 in m^2
    let R_cond : ℝ := L / (k_cu * A)
    771 < R_cond ∧ 10 / R_cond < 13 / 1000 := by
  norm_num

/-- Theorem S4.3: Unconditional hardware overvoltage proof for the Tier-2 TGS2611-E00
2:1 ratiometric tapped load divider (`VDD_ADS1115 = 3.3 V`).
For ANY `R > 0`, `0 < V_c ≤ 5.25 V`, and ANY `R_s ≥ 0` (including a dead short `R_s = 0`),
`0 < V_0 ≤ V_c / 2 ≤ 2.625 V < 3.3 V`. -/
theorem tgs2611_overvoltage_proof {R V_c R_s : ℝ}
    (hR : 0 < R) (hVc0 : 0 < V_c) (hVc_hi : V_c ≤ 525 / 100) (hRs : 0 ≤ R_s) :
    let V0 : ℝ := V_c * (R / (R_s + 2 * R))
    0 < V0 ∧ V0 ≤ V_c / 2 ∧ V0 ≤ 2625 / 1000 ∧ V0 < 33 / 10 := by
  dsimp only
  have hden : 0 < R_s + 2 * R := by linarith
  have hpos : 0 < V_c * (R / (R_s + 2 * R)) := by positivity
  have hhalf : V_c * (R / (R_s + 2 * R)) ≤ V_c / 2 := by
    rw [mul_div_assoc', div_le_div_iff₀ hden (by norm_num)]
    nlinarith
  exact ⟨hpos, hhalf, by linarith, by linarith⟩

/-- Theorem S4.4: Maximum power transfer bound on TGS2611 sensing element (`P_s_max = 15 mW` datasheet).
For `R_L = 9980 Ω`, `0 < V_c ≤ 5.25 V`, and all `R_s > 0`:
`P_s(R_s) = V_c^2 * R_s / (R_s + R_L)^2 ≤ V_c^2 / (4 * R_L) < 0.70 mW < 15 mW`. -/
theorem tgs2611_max_power_safe {V_c R_s : ℝ}
    (hVc0 : 0 < V_c) (hVc_hi : V_c ≤ 525 / 100) (hRs : 0 < R_s) :
    let R_L : ℝ := 9980
    let P_s : ℝ := V_c ^ 2 * R_s / (R_s + R_L) ^ 2
    P_s ≤ V_c ^ 2 / (4 * R_L) ∧ P_s < 7 / 10000 ∧ P_s < 15 / 1000 := by
  dsimp only
  have hden : 0 < (R_s + 9980) ^ 2 := by positivity
  have hmax : V_c ^ 2 * R_s / (R_s + 9980) ^ 2 ≤ V_c ^ 2 / (4 * 9980) := by
    rw [div_le_div_iff₀ hden (by norm_num)]
    have hsq : 0 ≤ (R_s - 9980) ^ 2 := sq_nonneg _
    nlinarith
  have hnum : V_c ^ 2 / (4 * 9980 : ℝ) < 7 / 10000 := by
    nlinarith
  exact ⟨hmax, by linarith, by linarith⟩

/-- Theorem S4.5: Exact ratiometric inversion cancelling `V_c` and ADC gain identically:
with `V_0 = V_c * R / (R_s + 2*R)` and `V_1 = V_c / 2`, `(2*R) * (V_1 / V_0 - 1) = R_s`. -/
theorem tgs2611_ratiometric_inversion {R V_c R_s : ℝ}
    (hR : 0 < R) (hVc : 0 < V_c) (hRs : 0 ≤ R_s) :
    let V0 : ℝ := V_c * (R / (R_s + 2 * R))
    let V1 : ℝ := V_c / 2
    (2 * R) * (V1 / V0 - 1) = R_s := by
  dsimp only
  have hden : R_s + 2 * R ≠ 0 := by linarith
  have hV0 : V_c * (R / (R_s + 2 * R)) ≠ 0 := by positivity
  field_simp [ne_of_gt hR, ne_of_gt hVc, hden, hV0]
  ring

/-- Theorem S4.6: Freundlich power-law CH₄ plume inversion bijection & strict antitonicity in `R_s`. -/
theorem tgs2611_freundlich_bijection {M_ref R_0 β R_s R_s1 R_s2 : ℝ}
    (hM : 0 < M_ref) (hR0 : 0 < R_0) (hβ : 0 < β) (hRs : 0 < R_s)
    (h1 : 0 < R_s1) (hlt : R_s1 < R_s2) :
    let M : ℝ → ℝ := fun r => M_ref * (r / R_0) ^ (-(1 / β))
    0 < M R_s ∧
    (M R_s / M_ref) ^ (-β) = R_s / R_0 ∧
    M R_s2 < M R_s1 := by
  dsimp only
  have hq : 0 < R_s / R_0 := div_pos hRs hR0
  have hMpos : 0 < M_ref * (R_s / R_0) ^ (-(1 / β)) :=
    mul_pos hM (Real.rpow_pos_of_pos hq _)
  have hinv : (M_ref * (R_s / R_0) ^ (-(1 / β)) / M_ref) ^ (-β) = R_s / R_0 := by
    rw [mul_div_cancel_left₀ _ (ne_of_gt hM)]
    rw [← Real.rpow_mul (le_of_lt hq)]
    have hexp : -(1 / β) * -β = 1 := by field_simp [ne_of_gt hβ]
    rw [hexp, Real.rpow_one]
  have hanti : M_ref * (R_s2 / R_0) ^ (-(1 / β)) < M_ref * (R_s1 / R_0) ^ (-(1 / β)) := by
    apply mul_lt_mul_of_pos_left _ hM
    have hq1 : 0 < R_s1 / R_0 := div_pos h1 hR0
    have hqlt : R_s1 / R_0 < R_s2 / R_0 := div_lt_div_of_pos_right hlt hR0
    have hneg : -(1 / β) < 0 := by
      have : 0 < 1 / β := one_div_pos.mpr hβ
      linarith
    exact Real.rpow_lt_rpow_of_neg hq1 hqlt hneg
  exact ⟨hMpos, hinv, hanti⟩

/-! ## Section 5: Latitude-Normalized Privacy Grid & GCP Open-Network Cost Scaling -/

/-- Nearest-grid coordinate snapper `Δ * floor(x / Δ + 1/2)`. -/
def snapGrid (Δ x : ℝ) : ℝ :=
  Δ * (Int.floor (x / Δ + 1 / 2) : ℝ)

/-- Theorem S5.1: Nearest-grid snapping guarantees `|snapGrid Δ x - x| ≤ Δ / 2` for all `Δ > 0`. -/
theorem privacy_grid_snap_bound {Δ x : ℝ} (hΔ : 0 < Δ) :
    |snapGrid Δ x - x| ≤ Δ / 2 := by
  unfold snapGrid
  set k : ℤ := Int.floor (x / Δ + 1 / 2)
  have hlo : (k : ℝ) ≤ x / Δ + 1 / 2 := Int.floor_le (x / Δ + 1 / 2)
  have hhi : x / Δ + 1 / 2 < (k : ℝ) + 1 := Int.lt_floor_add_one (x / Δ + 1 / 2)
  rw [abs_le]
  constructor
  · have h1 : -(1 / 2 : ℝ) ≤ (k : ℝ) - x / Δ := by linarith
    have hm := mul_le_mul_of_nonneg_left h1 (le_of_lt hΔ)
    have heq : Δ * ((k : ℝ) - x / Δ) = Δ * (k : ℝ) - x := by
      field_simp [ne_of_gt hΔ]; ring
    linarith
  · have h2 : (k : ℝ) - x / Δ ≤ 1 / 2 := by linarith
    have hm := mul_le_mul_of_nonneg_left h2 (le_of_lt hΔ)
    have heq : Δ * ((k : ℝ) - x / Δ) = Δ * (k : ℝ) - x := by
      field_simp [ne_of_gt hΔ]; ring
    linarith

/-- Latitude-normalized longitude grid spacing `Δ_lon(lat) = 0.02° / max(cos(lat), 0.25)`. -/
def latNormLonStep (lat_rad : ℝ) : ℝ :=
  (2 / 100 : ℝ) / max (Real.cos lat_rad) (1 / 4)

/-- Theorem S5.2: For every latitude `lat_rad ∈ ℝ`, `latNormLonStep lat_rad ∈ [0.02°, 0.08°]`
(prevents high-latitude Arctic cell shrinkage while bounding polar cell width). -/
theorem latNormLonStep_bounds (lat_rad : ℝ) :
    (2 / 100 : ℝ) ≤ latNormLonStep lat_rad ∧ latNormLonStep lat_rad ≤ (8 / 100 : ℝ) := by
  unfold latNormLonStep
  have hcos_le : Real.cos lat_rad ≤ 1 := Real.cos_le_one lat_rad
  have hmax_lo : (1 / 4 : ℝ) ≤ max (Real.cos lat_rad) (1 / 4) := le_max_right _ _
  have hmax_hi : max (Real.cos lat_rad) (1 / 4) ≤ 1 := max_le hcos_le (by norm_num)
  have hmax_pos : 0 < max (Real.cos lat_rad) (1 / 4) := by linarith
  constructor
  · rw [le_div_iff₀ hmax_pos]; linarith
  · rw [div_le_iff₀ hmax_pos]; linarith

/-- Closed-form monthly GCP core infrastructure cost models [USD/month] from
`OPEN_NETWORK_AND_COST_ANALYSIS.md` Section 3 (30-day month, zero free-tier conservative bound):
- `8,640` readings/node/month (5-min cadence), `2,880` POSTs/node/month (15-min 3× batched)
- Direct Serverless (no ALB/Armor): `$0.79 / 1M req` + `$0.000124416 / node / mo` (12-mo GCS Parquet)
- Hardened Prod (ALB + Cloud Armor): `$28.25` base + `$1.54 / 1M req` + `$0.000124416 / node / mo`
- Anti-pattern Firestore writes alone: `$1.80 / 1M writes`. -/
def gcpDirectCost5m (N : ℝ) : ℝ :=
  (79 / 100) * (864 / 100000 * N) + (124416 / 1000000000) * N

def gcpProdCoreCost5m (N : ℝ) : ℝ :=
  (2825 / 100) + (154 / 100) * (864 / 100000 * N) + (124416 / 1000000000) * N

def gcpProdCoreCost15mBatch (N : ℝ) : ℝ :=
  (2825 / 100) + (154 / 100) * (288 / 100000 * N) + (124416 / 1000000000) * N

def gcpFirestoreWritesOnly (N : ℝ) : ℝ :=
  (180 / 100) * (864 / 100000 * N)

/-- Theorem S5.3: Exact GCP core cost table benchmarks at `N ∈ {100, 1000, 10000, 100000}` nodes,
exact `$887.04/mo` (`> 64.6%`) 15-min batching savings at `100,000` nodes, and proof that
batched GCS Parquet core beats naive Firestore writes alone by `> $1,070/mo` at `100,000` nodes. -/
theorem gcp_cost_scaling_benchmarks :
    -- N = 100
    gcpDirectCost5m 100 < 70 / 100 ∧
    gcpProdCoreCost5m 100 < 2960 / 100 ∧
    -- N = 1,000
    gcpDirectCost5m 1000 < 696 / 100 ∧
    gcpProdCoreCost5m 1000 < 4169 / 100 ∧
    gcpProdCoreCost15mBatch 1000 < 3282 / 100 ∧
    -- N = 10,000
    gcpProdCoreCost5m 10000 < 16256 / 100 ∧
    gcpProdCoreCost15mBatch 10000 < 7386 / 100 ∧
    -- N = 100,000
    gcpProdCoreCost5m 100000 < 137126 / 100 ∧
    gcpProdCoreCost15mBatch 100000 < 48426 / 100 ∧
    gcpFirestoreWritesOnly 100000 = 155520 / 100 ∧
    -- Batching savings & Firestore anti-pattern separation at N = 100,000
    gcpProdCoreCost5m 100000 - gcpProdCoreCost15mBatch 100000 = 88704 / 100 ∧
    (646 / 1000 : ℝ) * gcpProdCoreCost5m 100000 <
      gcpProdCoreCost5m 100000 - gcpProdCoreCost15mBatch 100000 ∧
    1070 < gcpFirestoreWritesOnly 100000 - gcpProdCoreCost15mBatch 100000 := by
  unfold gcpDirectCost5m gcpProdCoreCost5m gcpProdCoreCost15mBatch gcpFirestoreWritesOnly
  norm_num

/-- Theorem S5.4: For every fleet size `N > 0`, 15-minute 3× batching strictly reduces
hardened GCP monthly core cost relative to 5-minute unbatched uploads, and for all `N ≥ 2600`,
batched GCP core cost (including ALB + Cloud Armor) is strictly cheaper than Firestore writes alone. -/
theorem gcp_batching_dominates_firestore {N : ℝ} (hN : 0 < N) :
    gcpProdCoreCost15mBatch N < gcpProdCoreCost5m N ∧
    (2600 ≤ N → gcpProdCoreCost15mBatch N < gcpFirestoreWritesOnly N) := by
  unfold gcpProdCoreCost15mBatch gcpProdCoreCost5m gcpFirestoreWritesOnly
  constructor
  · linarith
  · intro h2600
    linarith

end

end GaiaFormal.SensorNode
