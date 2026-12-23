import Mathlib.Analysis.SpecialFunctions.ExpDeriv
import Mathlib.Analysis.SpecialFunctions.Log.Deriv
import Mathlib.Analysis.SpecialFunctions.Pow.Deriv
import Mathlib.Analysis.SpecialFunctions.Trigonometric.Bounds
import Mathlib.Data.Real.Pi.Bounds
import Mathlib.Algebra.Order.BigOperators.Group.Finset
import Mathlib.Tactic

/-!
# Formal Mathematical Verification of GAIA Open Flux Chamber v1 (Bastviken Method)

Machine-checks every analytical physical, statistical, vent-sizing, MOX-confound,
and electrical equation published in:
- `hardware/gaia-flux-chamber-v1/DESIGN_AND_BOM.md`
- `hardware/gaia-flux-chamber-v1/FLUX_PHYSICS_AND_CALIBRATION.md`

Epistemic scope: This file certifies exact real-valued mathematical identities and bounds
under Lean 4's standard foundational axioms (`propext`, `Classical.choice`, `Quot.sound`)
with zero `sorry`s and zero non-standard axioms. It does NOT certify IEEE-754 floating-point
runtime execution on ESP32 silicon, soil lateral gas diffusion, collar insertion artifacts,
empirical wind Venturi coefficients, or unit-specific MOX drift.
-/

namespace GaiaFormal.FluxChamber

open Real Finset

noncomputable section

/-! ## Section 1: Exact Vented-Chamber WPL Cancellation & IUPAC Unit Multipliers -/

/-- Theorem F1.1: Exact vented-chamber WPL mass-balance cancellation.
Expanding `(N_dry * x_dry)' = A * F + x_dry * N_dry'` cancels the evaporative vent-displacement
term `x_dry * N_dry'` identically, leaving `N_dry * x_dry' = A * F`. -/
theorem wpl_vented_chamber_cancellation
    {N_dry x_dry : ℝ → ℝ} {t N' x' : ℝ}
    (hN : HasDerivAt N_dry N' t) (hx : HasDerivAt x_dry x' t) :
    HasDerivAt (fun s => N_dry s * x_dry s) (N' * x_dry t + N_dry t * x') t ∧
    (N' * x_dry t + N_dry t * x') - x_dry t * N' = N_dry t * x' := by
  exact ⟨hN.mul hx, by ring⟩

/-- Theorem F1.2: Exact IUPAC unit conversion constants from `μmol m⁻² s⁻¹`
(`M_C = 12.011`, `M_CO2 = 44.0095`, `M_CH4 = 16.0425`, `86,400 s/d`). -/
theorem iupac_flux_unit_multipliers :
    (12011 / 1000 : ℝ) * (864 / 10) = 10377504 / 10000 ∧
    (440095 / 10000 : ℝ) * (864 / 10000) = 38024208 / 10000000 ∧
    (160425 / 10000 : ℝ) * (864 / 10) = 1386072 / 1000 ∧
    (38024208 / 10000000 : ℝ) * (12011 / 1000) * 1000 =
      (10377504 / 10000 : ℝ) * (440095 / 10000) := by
  norm_num

/-! ## Section 2: Water-Vapor Dilution Flux-Bias Theorem -/

/-- Theorem F2.1: Exact quotient-rule derivative of dry-air mole fraction
`x_dry(t) = c_wet(t) / (1 - x_v(t))`, proving that rising chamber humidity (`x_v' > 0`)
causes raw wet-air slope `c_wet'` to strictly underestimate true dry-air slope `x_dry'`. -/
theorem water_vapor_dilution_flux_bias
    {c_wet x_v : ℝ → ℝ} {t c' xv' : ℝ}
    (hc : HasDerivAt c_wet c' t) (hxv : HasDerivAt x_v xv' t)
    (hxv_lo : 0 ≤ x_v t) (hxv_hi : x_v t < 1)
    (hc_pos : 0 < c_wet t) (hxv'_pos : 0 < xv') :
    let x_dry' : ℝ := c' / (1 - x_v t) + c_wet t * xv' / (1 - x_v t) ^ 2
    HasDerivAt (fun s => c_wet s / (1 - x_v s)) x_dry' t ∧
    c' = (1 - x_v t) * x_dry' - c_wet t * xv' / (1 - x_v t) ∧
    (0 ≤ x_dry' → c' < (1 - x_v t) * x_dry' ∧ (1 - x_v t) * x_dry' ≤ x_dry') := by
  dsimp only
  have hden : 0 < 1 - x_v t := by linarith
  have hden_ne : 1 - x_v t ≠ 0 := ne_of_gt hden
  have h1mx : HasDerivAt (fun s => 1 - x_v s) (-xv') t := by
    simpa using (hasDerivAt_const t (1 : ℝ)).sub hxv
  have hq : HasDerivAt (fun s => c_wet s / (1 - x_v s))
      ((c' * (1 - x_v t) - c_wet t * (-xv')) / (1 - x_v t) ^ 2) t :=
    hc.div h1mx hden_ne
  have hq' : HasDerivAt (fun s => c_wet s / (1 - x_v s))
      (c' / (1 - x_v t) + c_wet t * xv' / (1 - x_v t) ^ 2) t := by
    convert hq using 1
    field_simp [hden_ne]
    ring
  have hsolve : c' = (1 - x_v t) * (c' / (1 - x_v t) + c_wet t * xv' / (1 - x_v t) ^ 2)
      - c_wet t * xv' / (1 - x_v t) := by
    field_simp [hden_ne]
    ring
  refine ⟨hq', hsolve, ?_⟩
  intro hxd_nn
  have hbias_pos : 0 < c_wet t * xv' / (1 - x_v t) := by positivity
  exact ⟨by linarith, by nlinarith⟩

/-! ## Section 3: Centered OLS Baseline-Offset Cancellation & Cauchy–Schwarz `R² ∈ [0, 1]` -/

/-- Sample mean on a finite index set `s`. -/
def sampleMean {ι : Type*} (s : Finset ι) (f : ι → ℝ) : ℝ :=
  (∑ i ∈ s, f i) / (s.card : ℝ)

/-- Centered OLS slope `β̂_1 = S_ty / S_tt`. -/
def olsSlope {ι : Type*} (s : Finset ι) (t y : ι → ℝ) : ℝ :=
  (∑ i ∈ s, (t i - sampleMean s t) * (y i - sampleMean s y)) /
    (∑ i ∈ s, (t i - sampleMean s t) ^ 2)

/-- Centered OLS coefficient of determination `R² = S_ty² / (S_tt * S_yy)`. -/
def olsR2 {ι : Type*} (s : Finset ι) (t y : ι → ℝ) : ℝ :=
  (∑ i ∈ s, (t i - sampleMean s t) * (y i - sampleMean s y)) ^ 2 /
    ((∑ i ∈ s, (t i - sampleMean s t) ^ 2) * (∑ i ∈ s, (y i - sampleMean s y) ^ 2))

/-- Helper: adding a constant `Δ` shifts the sample mean by `Δ`. -/
private lemma sampleMean_add_const {ι : Type*} {s : Finset ι} (hs : s.Nonempty)
    (y : ι → ℝ) (Δ : ℝ) :
    sampleMean s (fun i => y i + Δ) = sampleMean s y + Δ := by
  unfold sampleMean
  have hcard : (s.card : ℝ) ≠ 0 := Nat.cast_ne_zero.mpr (Finset.card_pos.mpr hs).ne'
  rw [Finset.sum_add_distrib, Finset.sum_const, nsmul_eq_mul, add_div, mul_div_cancel_left₀ _ hcard]

/-- Helper: scaling by `g` scales the sample mean by `g`. -/
private lemma sampleMean_const_mul {ι : Type*} (s : Finset ι) (y : ι → ℝ) (g : ℝ) :
    sampleMean s (fun i => g * y i) = g * sampleMean s y := by
  unfold sampleMean
  rw [← Finset.mul_sum, mul_div_assoc]

/-- Theorem F3.1: Exact OLS baseline-offset cancellation and gain equivariance.
Any constant sensor zero-offset drift `Δc₀` (e.g. `±40 ppm` SCD41 static offset) cancels
identically in the closed-chamber OLS flux slope! -/
theorem ols_slope_offset_invariance {ι : Type*} {s : Finset ι} (hs : s.Nonempty)
    (t y : ι → ℝ) (g Δc0 : ℝ) :
    olsSlope s t (fun i => y i + Δc0) = olsSlope s t y ∧
    olsSlope s t (fun i => g * y i + Δc0) = g * olsSlope s t y := by
  have h1 : olsSlope s t (fun i => y i + Δc0) = olsSlope s t y := by
    unfold olsSlope
    congr 1
    apply Finset.sum_congr rfl
    intro i _
    rw [sampleMean_add_const hs y Δc0]
    ring
  have h2 : olsSlope s t (fun i => g * y i + Δc0) = g * olsSlope s t y := by
    unfold olsSlope
    rw [← mul_div_assoc]
    congr 1
    rw [Finset.mul_sum]
    apply Finset.sum_congr rfl
    intro i _
    rw [sampleMean_add_const hs (fun j => g * y j) Δc0, sampleMean_const_mul s y g]
    ring
  exact ⟨h1, h2⟩

/-- Theorem F3.2: Centered OLS coefficient of determination always satisfies `0 ≤ R² ≤ 1`
(via finite Cauchy–Schwarz inequality). -/
theorem ols_r2_bounds {ι : Type*} (s : Finset ι) (t y : ι → ℝ)
    (hStt : 0 < ∑ i ∈ s, (t i - sampleMean s t) ^ 2)
    (hSyy : 0 < ∑ i ∈ s, (y i - sampleMean s y) ^ 2) :
    0 ≤ olsR2 s t y ∧ olsR2 s t y ≤ 1 := by
  unfold olsR2
  have hden : 0 < (∑ i ∈ s, (t i - sampleMean s t) ^ 2) * (∑ i ∈ s, (y i - sampleMean s y) ^ 2) :=
    mul_pos hStt hSyy
  constructor
  · exact div_nonneg (sq_nonneg _) (le_of_lt hden)
  · rw [div_le_one hden]
    exact Finset.sum_mul_sq_le_sq_mul_sq s (fun i => t i - sampleMean s t) (fun i => y i - sampleMean s y)

/-! ## Section 4: Hutchinson–Mosier (HMR) Non-Linear Chamber Model & 3-Point Inversion -/

/-- Exact HMR closed-chamber concentration trajectory `C(t) = C_inf - (C_inf - C_0) * exp(-κ * t)`. -/
def hmrConc (C0 Cinf κ t : ℝ) : ℝ :=
  Cinf - (Cinf - C0) * Real.exp (-κ * t)

/-- Theorem F4.1: Exact HMR ODE satisfaction `C'(t) = κ * (C_inf - C(t))`,
initial condition `C(0) = C_0`, and true initial flux slope `C'(0) = κ * (C_inf - C_0)`. -/
theorem hmr_ode_and_initial_slope (C0 Cinf κ t : ℝ) :
    HasDerivAt (hmrConc C0 Cinf κ) (κ * (Cinf - hmrConc C0 Cinf κ t)) t ∧
    hmrConc C0 Cinf κ 0 = C0 ∧
    κ * (Cinf - hmrConc C0 Cinf κ 0) = κ * (Cinf - C0) := by
  have hlin : HasDerivAt (fun s : ℝ => -κ * s) (-κ) t := by
    simpa using (hasDerivAt_id t).const_mul (-κ)
  have hexp := hlin.exp
  have hmul := hexp.const_mul (Cinf - C0)
  have hsub := (hasDerivAt_const t Cinf).sub hmul
  have hderiv : HasDerivAt (hmrConc C0 Cinf κ) (κ * (Cinf - hmrConc C0 Cinf κ t)) t := by
    convert hsub using 1
    unfold hmrConc
    ring
  have h0 : hmrConc C0 Cinf κ 0 = C0 := by unfold hmrConc; simp
  exact ⟨hderiv, h0, by rw [h0]⟩

/-- Theorem F4.2: Linear secant slope strictly underestimates HMR initial flux for all `u = κ*T > 0`:
`0 < (1 - exp(-u)) / u < 1`. -/
theorem hmr_secant_underestimates {u : ℝ} (hu : 0 < u) :
    0 < (1 - Real.exp (-u)) / u ∧ (1 - Real.exp (-u)) / u < 1 := by
  have hexp_lt : Real.exp (-u) < 1 := Real.exp_lt_one_iff.mpr (by linarith)
  have hpos : 0 < (1 - Real.exp (-u)) / u := div_pos (by linarith) hu
  have hlt1 : (1 - Real.exp (-u)) / u < 1 := by
    rw [div_lt_one hu]
    have h := Real.add_one_lt_exp (show (-u) ≠ 0 by linarith)
    linarith
  exact ⟨hpos, hlt1⟩

/-- Theorem F4.3: HMR curvature amplification factor `ln(1/r) / (1 - r) > 1` for all `r ∈ (0, 1)`. -/
theorem hmr_amplification_gt_one {r : ℝ} (hr0 : 0 < r) (hr1 : r < 1) :
    1 < Real.log (1 / r) / (1 - r) := by
  have hden : 0 < 1 - r := by linarith
  rw [one_lt_div hden]
  have hlog : Real.log r < r - 1 := Real.log_lt_sub_one_of_pos hr0 (ne_of_lt hr1)
  have hinv : Real.log (1 / r) = -Real.log r := by
    rw [one_div, Real.log_inv]
  linarith

/-- Theorem F4.4: Exact 3-point closed-form HMR inversion identity.
Evaluating `Δ_1 = C(T/2) - C(0)` and `Δ_2 = C(T) - C(T/2)` on an exact HMR curve recovers
both `κ` and the exact initial flux slope `C'(0) = κ * (C_inf - C_0)` identically! -/
theorem hmr_three_point_exact_inversion {C0 Cinf κ T : ℝ}
    (hκ : 0 < κ) (hT : 0 < T) (hC : C0 < Cinf) :
    let Δ1 : ℝ := hmrConc C0 Cinf κ (T / 2) - hmrConc C0 Cinf κ 0
    let Δ2 : ℝ := hmrConc C0 Cinf κ T - hmrConc C0 Cinf κ (T / 2)
    let r : ℝ := Δ2 / Δ1
    0 < Δ1 ∧ 0 < Δ2 ∧ r = Real.exp (-κ * (T / 2)) ∧
    (2 / T) * Real.log (1 / r) = κ ∧
    (Δ1 / (T / 2)) * (Real.log (1 / r) / (1 - r)) = κ * (Cinf - C0) := by
  dsimp only
  set e : ℝ := Real.exp (-κ * (T / 2)) with he_def
  have he_pos : 0 < e := Real.exp_pos _
  have he_lt1 : e < 1 := Real.exp_lt_one_iff.mpr (by nlinarith)
  have he2 : Real.exp (-κ * T) = e * e := by
    rw [he_def, ← Real.exp_add]
    congr 1; ring
  have hΔ1 : hmrConc C0 Cinf κ (T / 2) - hmrConc C0 Cinf κ 0 = (Cinf - C0) * (1 - e) := by
    unfold hmrConc; simp [he_def]; ring
  have hΔ2 : hmrConc C0 Cinf κ T - hmrConc C0 Cinf κ (T / 2) = (Cinf - C0) * e * (1 - e) := by
    unfold hmrConc; rw [he2]; rw [← he_def]; ring
  have hΔ1_pos : 0 < (Cinf - C0) * (1 - e) := by nlinarith
  have hΔ2_pos : 0 < (Cinf - C0) * e * (1 - e) :=
    mul_pos (mul_pos (by linarith) he_pos) (by linarith)
  have hr : ((Cinf - C0) * e * (1 - e)) / ((Cinf - C0) * (1 - e)) = e := by
    field_simp [ne_of_gt hΔ1_pos]
    ring
  have hlog : Real.log (1 / e) = κ * (T / 2) := by
    rw [one_div, Real.log_inv, he_def, Real.log_exp]; ring
  have hκ_rec : (2 / T) * Real.log (1 / e) = κ := by
    rw [hlog]; field_simp [ne_of_gt hT]; ring
  have hslope_rec : ((Cinf - C0) * (1 - e) / (T / 2)) * (Real.log (1 / e) / (1 - e)) = κ * (Cinf - C0) := by
    rw [hlog]
    have h1me : 1 - e ≠ 0 := by linarith
    field_simp [ne_of_gt hT, h1me]
    ring
  rw [hΔ1, hΔ2, hr]
  exact ⟨hΔ1_pos, hΔ2_pos, rfl, hκ_rec, hslope_rec⟩

/-! ## Section 5: Xu et al. (2006) Vent-Tube Equilibration & Fickian Diffusive-Loss Bounds -/

/-- Theorem F5.1: For `d = 4.0 mm ID`, `L = 150 mm`, across `V_eff ∈ [5, 30] L`,
`P ∈ [50, 110] kPa`, `T_close = 600 s`, `μ_air = 1.81e-5 Pa·s`, `D_CH4 = 2.12e-5 m²/s`:
- Hagen–Poiseuille pressure equilibration time `τ_P < 0.26 s < 1.0 s`, AND
- Fickian CH₄ diffusive loss fraction `f_loss < 0.00022 < 0.1%`! -/
theorem vent_tube_poiseuille_and_fick_bounds {V_eff P : ℝ}
    (hV_lo : 5 / 1000 ≤ V_eff) (hV_hi : V_eff ≤ 30 / 1000)
    (hP_lo : 50000 ≤ P) :
    let d : ℝ := 4 / 1000
    let L : ℝ := 15 / 100
    let μ : ℝ := 181 / 10000000
    let D_ch4 : ℝ := 212 / 10000000
    let T_close : ℝ := 600
    let τ_P : ℝ := 128 * μ * L * V_eff / (Real.pi * d ^ 4 * P)
    let f_loss : ℝ := Real.pi * d ^ 2 * D_ch4 * T_close / (4 * L * V_eff)
    τ_P < 26 / 100 ∧ τ_P < 1 ∧ f_loss < 22 / 100000 ∧ f_loss < 1 / 1000 := by
  dsimp only
  have hpi_lo : (31415 / 10000 : ℝ) < Real.pi := by linarith [Real.pi_gt_d4]
  have hpi_hi : Real.pi < (31416 / 10000 : ℝ) := by linarith [Real.pi_lt_d4]
  have hV_pos : 0 < V_eff := by linarith
  have hP_pos : 0 < P := by linarith
  have hτ : 128 * (181 / 10000000) * (15 / 100) * V_eff / (Real.pi * (4 / 1000) ^ 4 * P) < 26 / 100 := by
    have hden : 0 < Real.pi * (4 / 1000 : ℝ) ^ 4 * P := by positivity
    rw [div_lt_iff₀ hden]
    nlinarith
  have hf : Real.pi * (4 / 1000) ^ 2 * (212 / 10000000) * 600 / (4 * (15 / 100) * V_eff) < 22 / 100000 := by
    have hden : 0 < 4 * (15 / 100 : ℝ) * V_eff := by positivity
    rw [div_lt_iff₀ hden]
    nlinarith
  exact ⟨hτ, by linarith, hf, by linarith⟩

/-! ## Section 6: TGS2611-E00 Closed-Chamber Log-Derivative Humidity-Confound Separation -/

/-- Theorem F6.1: Exact log-derivative decomposition of the Freundlich + exponential-baseline
MOX resistance inside a closed chamber:
`-d/dt ln R_s(t) = β * (M'/M) + α_H2O * x_v' + α_T * T'`,
and dividing out `R_0(x_v(t), T(t))` isolates `-β * (M'/M)` identically! -/
theorem tgs2611_chamber_log_deriv_decomposition
    {M x_v T : ℝ → ℝ} {t M' xv' T' R0_ref M_ref α_h2o α_T β x_ref T_ref : ℝ}
    (hM : HasDerivAt M M' t) (hxv : HasDerivAt x_v xv' t) (hT : HasDerivAt T T' t)
    (hR0_pos : 0 < R0_ref) (hMref_pos : 0 < M_ref) (hM_pos : 0 < M t) :
    let R0 : ℝ → ℝ := fun s => R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref))
    let Rs : ℝ → ℝ := fun s => R0 s * (M s / M_ref) ^ (-β)
    HasDerivAt (fun s => Real.log (Rs s))
      (-(β * (M' / M t) + α_h2o * xv' + α_T * T')) t ∧
    HasDerivAt (fun s => Real.log (Rs s / R0 s))
      (-(β * (M' / M t))) t := by
  dsimp only
  have hlogM : HasDerivAt (fun s => Real.log (M s)) (M' / M t) t := hM.log (ne_of_gt hM_pos)
  have harg : HasDerivAt (fun s => -α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref))
      (-α_h2o * xv' - α_T * T') t := by
    have h1 := (hxv.sub_const x_ref).const_mul (-α_h2o)
    have h2 := (hT.sub_const T_ref).const_mul α_T
    exact h1.sub h2
  have hRs_log_eq : ∀ᶠ s in nhds t,
      Real.log (R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)) * (M s / M_ref) ^ (-β))
        = Real.log R0_ref + (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref))
          + (-β) * (Real.log (M s) - Real.log M_ref) := by
    have hnear : ∀ᶠ s in nhds t, 0 < M s := hM.continuousAt.eventually (lt_mem_nhds hM_pos)
    filter_upwards [hnear] with s hs
    have hR0s : 0 < R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)) := by positivity
    have hMs : 0 < M s / M_ref := div_pos hs hMref_pos
    have hpow : 0 < (M s / M_ref) ^ (-β) := Real.rpow_pos_of_pos hMs _
    rw [Real.log_mul (ne_of_gt hR0s) (ne_of_gt hpow),
        Real.log_mul (ne_of_gt hR0_pos) (ne_of_gt (Real.exp_pos _)),
        Real.log_exp, Real.log_rpow hMs, Real.log_div (ne_of_gt hs) (ne_of_gt hMref_pos)]
  have h1 : HasDerivAt
      (fun s => Real.log (R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)) * (M s / M_ref) ^ (-β)))
      (-(β * (M' / M t) + α_h2o * xv' + α_T * T')) t := by
    have hrhs := ((hasDerivAt_const t (Real.log R0_ref)).add harg).add
      ((hlogM.sub_const (Real.log M_ref)).const_mul (-β))
    have hcongr := hrhs.congr_of_eventuallyEq hRs_log_eq
    convert hcongr using 1
    ring
  have hratio_log_eq : ∀ᶠ s in nhds t,
      Real.log ((R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)) * (M s / M_ref) ^ (-β)) /
                (R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref))))
        = (-β) * (Real.log (M s) - Real.log M_ref) := by
    have hnear : ∀ᶠ s in nhds t, 0 < M s := hM.continuousAt.eventually (lt_mem_nhds hM_pos)
    filter_upwards [hnear] with s hs
    have hR0s : R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)) ≠ 0 := by positivity
    have hMs : 0 < M s / M_ref := div_pos hs hMref_pos
    rw [mul_div_cancel_left₀ _ hR0s, Real.log_rpow hMs, Real.log_div (ne_of_gt hs) (ne_of_gt hMref_pos)]
  have h2 : HasDerivAt
      (fun s => Real.log ((R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)) * (M s / M_ref) ^ (-β)) /
                          (R0_ref * Real.exp (-α_h2o * (x_v s - x_ref) - α_T * (T s - T_ref)))))
      (-(β * (M' / M t))) t := by
    have hrhs := (hlogM.sub_const (Real.log M_ref)).const_mul (-β)
    have hcongr := hrhs.congr_of_eventuallyEq hratio_log_eq
    convert hcongr using 1
    ring
  exact ⟨h1, h2⟩

/-! ## Section 7: Flux Chamber I²C `N = 9` Pull-Up Compliance & Off-Grid Autonomy -/

/-- Theorem F7.1: Flux Chamber I²C bus with `DS3231` RTC (`N = 9` parallel `10 kΩ` pull-ups)
satisfies `I_OL = 2.61 mA < 3.0 mA` (PASS), whereas adding one unmodified SparkFun `2.2 kΩ`
breakout violates `I_OL > 3.92 mA > 3.0 mA` (FAIL); plus 80%-DoD LiFePO₄ autonomy bounds
(`> 20 days` CO₂-only on 12V 6Ah; `> 11.0 days` full CO₂+CH₄ on 12V 12Ah). -/
theorem chamber_i2c_n9_and_autonomy_bounds :
    let v_drop : ℝ := 33 / 10 - 4 / 10    -- 2.9 V
    let i_max : ℝ := 3 / 1000             -- 3.0 mA
    let r_n9 : ℝ := 10000 / 9
    let r_sf9 : ℝ := (9 / 10000 + 1 / 2200)⁻¹
    let co2_only_days : ℝ := ((128 / 10) * 6 * (8 / 10)) / (296 / 100)
    let full_ch4_days : ℝ := ((128 / 10) * 12 * (8 / 10)) / (111 / 10)
    v_drop / r_n9 = 261 / 100000 ∧
    v_drop / r_n9 < i_max ∧
    i_max < v_drop / r_sf9 ∧
    20 < co2_only_days ∧
    11 < full_ch4_days := by
  norm_num

/-- Theorem F7.2: Global South & temperate solar sizing with conservative `0.65` end-to-end
MPPT derating (heat + dust + MPPT + battery round-trip loss) and `2.5 mA @ 12 V` (`0.72 Wh/d`)
micropower MPPT+LVD draw (`CN3722`/`CN3767` + `< 1 mA` solid-state LVD), contrasted against:
- `25 mA` (`7.2 Wh/d`) backlit-LCD PWM trap (`> 2.4×` CO₂ chamber load),
- `10 mA` (`2.88 Wh/d`) PWM `Renogy Wanderer` (`0.50` PWM derating: net-negative at `1.0 PSH`,
  net-positive at `1.5 PSH`),
- `25 mA` (`7.2 Wh/d`) worst-case `Victron 75/10` on Tier S3 `30 W` at `1.5 PSH` (`> 1.5×` load),
- Cold-weather `-20 °C` 36-cell `V_oc = 25.2335 V` (`< 0.8 V` margin on 26 V UBEC vs `> 24 V`
  margin on 50 V `Pololu #4092`), and
- 50%-DoD locally sourceable AGM SLA (`7 Ah`, `12 Ah`) and 80%-DoD 4S LiFePO₄ autonomy bounds. -/
theorem solar_offgrid_and_global_south_battery_bounds :
    let e_ctrl : ℝ := (25 / 10000) * 12 * 24             -- 0.72 Wh/d (CN3722/CN3767 + <1 mA LVD)
    let e_pwm_10ma : ℝ := (10 / 1000) * 12 * 24          -- 2.88 Wh/d (Renogy Wanderer 10 A PWM)
    let e_bad_pwm : ℝ := (25 / 1000) * 12 * 24           -- 7.20 Wh/d (25 mA backlit-LCD PWM / Victron max)
    let e_co2_tot : ℝ := 296 / 100 + e_ctrl              -- 3.68 Wh/d
    let e_ch4_tot : ℝ := 111 / 10 + e_ctrl               -- 11.82 Wh/d
    let e_ch4_pwm : ℝ := 111 / 10 + e_pwm_10ma           -- 13.98 Wh/d
    let e_ch4_vic : ℝ := 111 / 10 + e_bad_pwm            -- 18.30 Wh/d
    let derate_mppt : ℝ := 65 / 100
    let derate_pwm : ℝ := 50 / 100
    let harv_10w_tropics : ℝ := 10 * 3 * derate_mppt     -- 19.50 Wh/d (3.0 PSH rainy tropics)
    let harv_10w_clearing : ℝ := 10 * (3 / 2) * derate_mppt -- 9.75 Wh/d (1.5 PSH open-sky overcast/clearing)
    let harv_20w_tropics : ℝ := 20 * 3 * derate_mppt     -- 39.00 Wh/d (3.0 PSH rainy tropics)
    let harv_20w_overcast : ℝ := 20 * 1 * derate_mppt    -- 13.00 Wh/d (1.0 PSH MPPT heavy overcast)
    let e_railA_idle : ℝ := (3 / 1000) * 12 * 24         -- 0.864 Wh/d (3 mA low-quiescent Rail A buck)
    let harv_20w_pwm_1 : ℝ := 20 * 1 * derate_pwm        -- 10.00 Wh/d (1.0 PSH PWM)
    let harv_20w_pwm_15 : ℝ := 20 * (3 / 2) * derate_pwm -- 15.00 Wh/d (1.5 PSH PWM)
    let harv_30w_pwm_1 : ℝ := 30 * 1 * derate_pwm        -- 15.00 Wh/d (1.0 PSH 30W zero-solder PWM)
    let harv_30w_mppt_1 : ℝ := 30 * 1 * derate_mppt      -- 19.50 Wh/d (1.0 PSH 30W Victron MPPT)
    let harv_30w_highlat : ℝ := 30 * (3 / 2) * derate_mppt -- 29.25 Wh/d (1.5 PSH sub-Arctic)
    let voc_minus20c : ℝ := (218 / 10) * (1 + (35 / 10000) * 45) -- 25.2335 V at -20 °C
    let sla7_co2_days : ℝ := (12 * 7 * (1 / 2)) / e_co2_tot
    let sla7_ch4_days : ℝ := (12 * 7 * (1 / 2)) / e_ch4_tot
    let sla12_ch4_days : ℝ := (12 * 12 * (1 / 2)) / e_ch4_tot
    let lfp6_co2_days : ℝ := ((128 / 10) * 6 * (8 / 10)) / e_co2_tot
    let lfp12_ch4_days : ℝ := ((128 / 10) * 12 * (8 / 10)) / e_ch4_tot
    e_bad_pwm > 2 * (296 / 100) ∧
    harv_10w_tropics > 5 * e_co2_tot ∧
    harv_10w_clearing > (26 / 10) * e_co2_tot ∧
    harv_20w_tropics > (32 / 10) * e_ch4_tot ∧
    harv_20w_overcast > e_ch4_tot ∧
    harv_20w_pwm_1 < e_ch4_pwm ∧
    harv_20w_pwm_15 > e_ch4_pwm ∧
    harv_20w_pwm_1 > (296 / 100) + e_pwm_10ma + e_railA_idle ∧
    harv_30w_pwm_1 > e_ch4_pwm + e_railA_idle ∧
    harv_30w_mppt_1 > e_ch4_vic + e_railA_idle ∧
    harv_30w_highlat > (15 / 10) * e_ch4_vic ∧
    26 - voc_minus20c < 8 / 10 ∧
    50 - voc_minus20c > 24 ∧
    11 < sla7_co2_days ∧
    (35 / 10) < sla7_ch4_days ∧
    6 < sla12_ch4_days ∧
    16 < lfp6_co2_days ∧
    10 < lfp12_ch4_days := by
  norm_num

/-- Theorem F7.3: BLE 5.0 Extended Advertising + Legacy Fallback RF duty-cycle and daily
energy bounds at `V = 3.3 V` and conservative peak active current `I_act = 150 mA` (`0.15 A`):
- Dual 1M PHY (`t_on = 6 ms`, `T_adv = 4000 ms`): `I_avg = 0.225 mA`, `E_RF = 0.01782 Wh/d`
  (`< 1%` of `1.79 Wh/d` CO₂-only chamber load and `< 0.1%` of `19.16 Wh/d` CO₂+CH₄ load),
- Eco Dual 1M PHY (`t_on = 6 ms`, `T_adv = 5000 ms`): `E_RF = 0.014256 Wh/d < 0.80%` of CO₂-only,
- Long-range Coded PHY S=8 + Legacy 1M (`t_on = 14 ms`, `T_adv = 5000 ms`):
  `E_RF = 0.033264 Wh/d < 2%` of CO₂-only.
Note: isolates active RF TX bursts; silicon light-sleep retention (~0.5–1.0 mA) is disclosed separately. -/
theorem ble_ext_adv_duty_cycle_and_energy_bounds :
    let v : ℝ := 33 / 10
    let i_act : ℝ := 15 / 100
    let e_1m_4s : ℝ := 24 * v * i_act * ((6 / 1000) / 4)
    let e_1m_5s : ℝ := 24 * v * i_act * ((6 / 1000) / 5)
    let e_coded_5s : ℝ := 24 * v * i_act * ((14 / 1000) / 5)
    let co2_base : ℝ := 179 / 100
    let ch4_base : ℝ := 1916 / 100
    e_1m_4s = 1782 / 100000 ∧
    e_1m_4s < (1 / 100) * co2_base ∧
    e_1m_4s < (1 / 1000) * ch4_base ∧
    e_1m_5s = 14256 / 1000000 ∧
    e_1m_5s < (8 / 1000) * co2_base ∧
    e_coded_5s = 33264 / 1000000 ∧
    e_coded_5s < (2 / 100) * co2_base := by
  norm_num

/-- Theorem F7.4: For any positive voltage `V`, active RF current `I_act`, and airtime `t_on`,
increasing the BLE advertising interval (`0 < T₁ < T₂`) strictly lowers daily RF energy. -/
theorem ble_rf_energy_strictly_decreasing_in_interval
    (v i_act t_on T₁ T₂ : ℝ)
    (hv : 0 < v) (hi : 0 < i_act) (ht : 0 < t_on)
    (hT1 : 0 < T₁) (hT : T₁ < T₂) :
    24 * v * i_act * (t_on / T₂) < 24 * v * i_act * (t_on / T₁) := by
  have hpref : 0 < 24 * v * i_act := by positivity
  have hdiv : t_on / T₂ < t_on / T₁ := div_lt_div_of_pos_left ht hT1 hT
  exact mul_lt_mul_of_pos_left hdiv hpref

/-- Theorem F7.5 (Rev 2 Adversarial Hardware Audit Closure): Machine-checked exact rational
bounds for the Rev 2.1 Alpha specification:
1. Exact 12 V chamber daily loads (conservative 48 closures/d — firmware default FSM `1800 s + 600 s = 2400 s`
   runs 36 closures/d, making 48/d strictly conservative! η = 0.85, Rail A quiescent 0.864 Wh/d, servo 0.60 Wh/d
   at 6 V = `12/17` ≈ 0.706 Wh/d at 12 V):
   - 5 V sub-load breakdown (`5.64 Wh/d` Feather CO₂): `3.18 Wh/d` ESP32-S3 @ 80 MHz / BLE-idle (drops `<0.5 Wh/d`
     in true light sleep when BLE off) + `1.92 Wh/d` full-5V Sunon MF30070V3 fan (25% duty) + `0.54 Wh/d` SCD-41/sensors.
   - `DevKitC-1` adds `+2.28 Wh/d` at 5 V (`+2.68 Wh/d` at 12 V) for AMS1117 + CP2102N idle floor.
   - Optional CH₄ (`15.84 Wh/d` @ 5 V) adds `+10.20 Wh/d` (`8.75 Wh/d` 24/7 TGS2611 heater + `1.45 Wh/d` bridge/margin).
   - Resulting 12 V daily loads: Feather CO₂ `17436/2125` (~8.21 Wh/d), DevKitC CO₂ `23136/2125` (~10.89 Wh/d),
     Feather CO₂+CH₄ `42936/2125` (~20.21 Wh/d), DevKitC CO₂+CH₄ `48636/2125` (~22.89 Wh/d).
2. All 4 Rev 2 solar tiers (`G1`, `G2`, `W1`, `C1`) are strictly net-positive at `1.0 PSH` with
   verified zero-sun battery autonomy bounds (`> 3.7 d` G1 7Ah / `> 6.4 d` G1 12Ah, `> 4.6 d` G2 18Ah,
   `> 7.4 d` W1 20Ah LFP, `> 4.6 d` C1 CO₂ @ `-20 °C` 40% derated).
3. `TGS2611-E00` 2:1 tapped divider caps `V_AIN0 ≤ 2.625 V < 3.30 V VDD` even at `R_S = 0 Ω` and
   `V_C = 5.25 V` (+5% rail tolerance).
4. `Feather ESP32-S3` (5.1 kΩ onboard) + 5 STEMMA QT boards (7×10 kΩ) satisfies `I_OL < 2.61 mA < 3.00 mA`.
5. Hollow EPDM D-bulb seal (`≤ 4 N/m` over `0.674 m` perimeter = `2.696 N`) is strictly below
   `5.4 N` lid weight alone (`< 0.5×`), optional calibrated `2.0 N` magnetic rim catch at `0.2567 m`
   lever arm + `0.70 N·m` lid gravity yields `1.2134 N·m < 2.01 N·m` DS3218MG stall torque, and
   enlarged `OD 520 mm` floating ring (`R = 0.260 m`) increases waterplane `I_wp` by `> 2.8×` vs `OD 400 mm`. -/
theorem rev2_solar_autonomy_seal_and_floating_stability :
    let eta : ℝ := 17 / 20
    let e_railA : ℝ := 108 / 125                           -- 0.864 Wh/d
    let e_co2_feather : ℝ := ((564 / 100) + (60 / 100)) / eta + e_railA
    let e_co2_devkit : ℝ := ((564 / 100) + (228 / 100) + (60 / 100)) / eta + e_railA
    let e_ch4_feather : ℝ := ((1584 / 100) + (60 / 100)) / eta + e_railA
    let e_ch4_devkit : ℝ := ((1584 / 100) + (228 / 100) + (60 / 100)) / eta + e_railA
    let e_renogy : ℝ := 288 / 100
    let e_victron : ℝ := 720 / 100
    let g1_load_f : ℝ := e_co2_feather + e_renogy          -- ~11.09 Wh/d
    let g1_load_d : ℝ := e_co2_devkit + e_renogy           -- ~13.77 Wh/d
    let g2_load_f : ℝ := e_ch4_feather + e_renogy          -- ~23.09 Wh/d
    let g2_load_d : ℝ := e_ch4_devkit + e_renogy           -- ~25.77 Wh/d
    let w1_load_f : ℝ := e_ch4_feather + e_victron         -- ~27.41 Wh/d
    let w1_load_d : ℝ := e_ch4_devkit + e_victron          -- ~30.09 Wh/d
    let c1_co2_f : ℝ := e_co2_feather + e_victron          -- ~15.41 Wh/d
    let h_g1_1 : ℝ := 30 * (1 / 2)                         -- 15.00 Wh/d (30W PWM @ 1.0 PSH)
    let h_g2_50_1 : ℝ := 50 * (1 / 2)                      -- 25.00 Wh/d (50W PWM @ 1.0 PSH)
    let h_g2_60_1 : ℝ := 60 * (1 / 2)                      -- 30.00 Wh/d (60W PWM @ 1.0 PSH)
    let h_w1_50_1 : ℝ := 50 * (65 / 100)                   -- 32.50 Wh/d (50W MPPT @ 1.0 PSH)
    let v_ain0_worst : ℝ := (525 / 100) / 2                -- 2.625 V at R_S = 0, V_C = 5.25 V
    let r_eq_feather : ℝ := (7 / 10000 + 1 / 5100)⁻¹
    let i_ol_feather : ℝ := (29 / 10) / r_eq_feather
    let f_bulb_max : ℝ := 4 * (674 / 1000)                 -- 2.696 N max 30%-compression force
    let tau_open_max : ℝ := 2 * (2567 / 10000) + (7 / 10)  -- 1.2134 N*m (2.0 N catch + 0.70 N*m lid gravity)
    let r4_old : ℝ := (200 / 1000 : ℝ)^4 - (1075 / 10000 : ℝ)^4
    let r4_new : ℝ := (260 / 1000 : ℝ)^4 - (110 / 1000 : ℝ)^4
    e_co2_feather = 17436 / 2125 ∧
    e_co2_devkit = 23136 / 2125 ∧
    e_ch4_feather = 42936 / 2125 ∧
    e_ch4_devkit = 48636 / 2125 ∧
    g1_load_f < h_g1_1 ∧
    g1_load_d < h_g1_1 ∧
    g2_load_f < h_g2_50_1 ∧
    g2_load_d < h_g2_60_1 ∧
    w1_load_f < h_w1_50_1 ∧
    w1_load_d < h_w1_50_1 ∧
    (37 / 10) < 42 / g1_load_f ∧
    (64 / 10) < 72 / g1_load_f ∧
    (46 / 10) < 108 / g2_load_f ∧
    (74 / 10) < (2048 / 10) / w1_load_f ∧
    (46 / 10) < 72 / c1_co2_f ∧
    v_ain0_worst < 33 / 10 ∧
    i_ol_feather < 261 / 100000 ∧
    f_bulb_max < 54 / 10 ∧
    tau_open_max < 201 / 100 ∧
    (28 / 10) * r4_old < r4_new := by
  norm_num

/-! ## Section 8: Chamber Footprint Area (Public Satellite-Comparison Explainer) -/

/-- Theorem F8.1: For any circular aperture inner diameter `d ∈ [0.19, 0.22] m` (`EU_DN200_SN4`
ID 190.2 mm, `US_8IN_SDR35` 201.2 mm, `US_8IN_SCH40` 202.7 mm, through the 220 mm floating EVA
ring ID; the printable 160/180 mm parts are collar *heights* that follow these profiles), the
enclosed footprint `A = π d² / 4` lies strictly within `(0.02, 0.04) m²`, matching the public
"~0.02–0.04 m² depending on collar" statement. -/
theorem chamber_footprint_area_bounds {d : ℝ}
    (hd_lo : 19 / 100 ≤ d) (hd_hi : d ≤ 22 / 100) :
    (2 / 100 : ℝ) < Real.pi * d ^ 2 / 4 ∧ Real.pi * d ^ 2 / 4 < 4 / 100 := by
  have hpi_lo : (31415 / 10000 : ℝ) < Real.pi := by linarith [Real.pi_gt_d4]
  have hpi_hi : Real.pi < (31416 / 10000 : ℝ) := by linarith [Real.pi_lt_d4]
  have hd2_lo : (19 / 100 : ℝ) ^ 2 ≤ d ^ 2 := by nlinarith
  have hd2_hi : d ^ 2 ≤ (22 / 100 : ℝ) ^ 2 := by nlinarith
  constructor <;> nlinarith

end

end GaiaFormal.FluxChamber
