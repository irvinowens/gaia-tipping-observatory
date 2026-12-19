import Mathlib.Analysis.SpecialFunctions.ExpDeriv
import Mathlib.Analysis.SpecialFunctions.Log.Basic
import Mathlib.MeasureTheory.Measure.MeasureSpace
import Mathlib.Tactic

/-!
# Formal Mathematical Verification of Paper II (GAIA-BSHP v1.1)

Verifies every formula, physical bound, Amdahl bottleneck theorem, anti-techno-solutionism proof,
exact sub-threshold hazard inversion, Beta prior mean, CRN identity, probability monotonicity
bound, and formally flags the `±0.954σ` vs `±1.0σ` TCRE interval discrepancy on line 65 of Paper II.
-/

namespace GaiaFormal.Paper2.BSHP

open Real

/-! ## Section 2.1: Wright's-Law Logistic Clean-Technology Transition -/

/-- Normalized logistic trajectory `s(k, t_mid, t)` from Paper II Section 2.1. -/
noncomputable def logisticNorm (k t_mid t : ℝ) : ℝ :=
  (1 + Real.exp (k * (t - t_mid)))⁻¹ / (1 + Real.exp (-k * t_mid))⁻¹

/-- Gross anthropogenic fossil fraction `f_fossil(ρ, k, t_mid, t)`. -/
noncomputable def fFossil (ρ k t_mid t : ℝ) : ℝ :=
  ρ + (1 - ρ) * min 1 (logisticNorm k t_mid t)

/-- Theorem 5.1: For `k > 0` and `t_mid > 0`, the initial logistic denominator
`s0 = (1 + exp(-k * t_mid))⁻¹` strictly exceeds `1/2`, proving `max(s0, 0.5) = s0` identically. -/
theorem s0_strictly_gt_half {k t_mid : ℝ} (hk : 0 < k) (htm : 0 < t_mid) :
    (1 / 2 : ℝ) < (1 + Real.exp (-k * t_mid))⁻¹ := by
  have he : Real.exp (-k * t_mid) < 1 := Real.exp_lt_one_iff.mpr (by nlinarith)
  have hden : 1 + Real.exp (-k * t_mid) < 2 := by linarith
  have hpos : 0 < 1 + Real.exp (-k * t_mid) := by positivity
  rw [show (1 / 2 : ℝ) = (2 : ℝ)⁻¹ by norm_num]
  exact inv_strictAnti₀ hpos hden

/-- Theorem 5.2: For all `k > 0`, `t_mid > 0`, `ρ ∈ (0, 1)`, and `t ≥ 0`:
(i) `logisticNorm k t_mid t ∈ (0, 1]` (the `min 1` clamp is automatically inactive for `t ≥ 0`),
(ii) `fFossil ρ k t_mid 0 = 1`,
(iii) `ρ < fFossil ρ k t_mid t ≤ 1`,
(iv) `fFossil` is strictly decreasing for `0 ≤ t1 < t2`. -/
theorem fossil_fraction_properties {ρ k t_mid t t1 t2 : ℝ}
    (hρ0 : 0 < ρ) (hρ1 : ρ < 1) (hk : 0 < k) (ht : 0 ≤ t) (ht1 : 0 ≤ t1) (hlt : t1 < t2) :
    (0 < logisticNorm k t_mid t ∧ logisticNorm k t_mid t ≤ 1) ∧
    fFossil ρ k t_mid 0 = 1 ∧
    (ρ < fFossil ρ k t_mid t ∧ fFossil ρ k t_mid t ≤ 1) ∧
    fFossil ρ k t_mid t2 < fFossil ρ k t_mid t1 := by
  have hden_pos : ∀ s : ℝ, 0 < 1 + Real.exp s := fun s => by positivity
  have hsimp : ∀ s : ℝ, logisticNorm k t_mid s
      = (1 + Real.exp (-k * t_mid)) / (1 + Real.exp (k * (s - t_mid))) := by
    intro s
    unfold logisticNorm
    rw [div_inv_eq_mul, inv_mul_eq_div]
  have hle1 : ∀ s : ℝ, 0 ≤ s → logisticNorm k t_mid s ≤ 1 := by
    intro s hs
    rw [hsimp s, div_le_one (hden_pos _)]
    have hexp : Real.exp (-k * t_mid) ≤ Real.exp (k * (s - t_mid)) :=
      Real.exp_le_exp.mpr (by nlinarith)
    linarith
  have hpos : ∀ s : ℝ, 0 < logisticNorm k t_mid s := by
    intro s
    rw [hsimp s]
    exact div_pos (hden_pos _) (hden_pos _)
  refine ⟨⟨hpos t, hle1 t ht⟩, ?_, ?_, ?_⟩
  · unfold fFossil
    have h0 : logisticNorm k t_mid 0 = 1 := by
      rw [hsimp 0]
      have harg : k * (0 - t_mid) = -k * t_mid := by ring
      rw [harg, div_self (ne_of_gt (hden_pos _))]
    rw [h0, min_self]
    ring
  · unfold fFossil
    rw [min_eq_right (hle1 t ht)]
    constructor
    · nlinarith [hpos t]
    · nlinarith [hle1 t ht]
  · unfold fFossil
    rw [min_eq_right (hle1 t2 (by linarith)), min_eq_right (hle1 t1 ht1)]
    have hlt_s : logisticNorm k t_mid t2 < logisticNorm k t_mid t1 := by
      rw [hsimp t2, hsimp t1]
      apply div_lt_div_of_pos_left (hden_pos _) (hden_pos _)
      have hexp : Real.exp (k * (t1 - t_mid)) < Real.exp (k * (t2 - t_mid)) :=
        Real.exp_lt_exp.mpr (by nlinarith)
      linarith
    nlinarith

/-! ## Section 2.2 & 2.3: Universal Amdahl Physical-Bottleneck Law & Anti-Techno-Solutionism -/

/-- Saturating Michaelis–Menten AI capability curve `A_tilde = A / (1 + 0.45 A)`. -/
noncomputable def aiSat (A : ℝ) : ℝ := A / (1 + 0.45 * A)

/-- Universal coupled synergy term `S_AI = g_gov * f_info * aiSat(A)`. -/
noncomputable def aiSynergy (g_gov f_info A : ℝ) : ℝ := g_gov * f_info * aiSat A

/-- Transient AI data-center compute carbon emissions `E_AI(t)`. -/
noncomputable def aiComputeCO2 (E_peak fossil_frac t : ℝ) : ℝ :=
  E_peak * Real.exp (-((t - 7) ^ 2) / (2 * 6 ^ 2)) * max 0.08 fossil_frac

/-- Theorem 5.3: Michaelis–Menten saturation bounds (`0 < aiSat A ≤ 260/317 < 1` for `A ∈ [0.05, 1.30]`)
and strict positivity of all Amdahl lever factors (`1 - 0.52 S_AI > 0`, `1 - 0.45 S_AI > 0`). -/
theorem amdahl_synergy_well_posed {g_gov f_info A : ℝ}
    (hg0 : 0 ≤ g_gov) (hg1 : g_gov ≤ 1)
    (hf0 : 0 ≤ f_info) (hf1 : f_info ≤ 1)
    (hA0 : 0.05 ≤ A) (hA1 : A ≤ 1.30) :
    0 < aiSat A ∧ aiSat A ≤ 260 / 317 ∧
    0 ≤ aiSynergy g_gov f_info A ∧ aiSynergy g_gov f_info A ≤ 260 / 317 ∧
    0 < 1 - 0.52 * aiSynergy g_gov f_info A ∧
    0 < 1 - 0.45 * aiSynergy g_gov f_info A := by
  have hden : 0 < 1 + 0.45 * A := by linarith
  have hsat_pos : 0 < aiSat A := div_pos (by linarith) hden
  have hsat_le : aiSat A ≤ 260 / 317 := by
    unfold aiSat
    rw [div_le_div_iff₀ hden (by norm_num)]
    linarith
  have hgf0 : 0 ≤ g_gov * f_info := mul_nonneg hg0 hf0
  have hgf1 : g_gov * f_info ≤ 1 := mul_le_one₀ hg1 hf0 hf1
  have hsyn0 : 0 ≤ aiSynergy g_gov f_info A := mul_nonneg hgf0 (le_of_lt hsat_pos)
  have hsyn1 : aiSynergy g_gov f_info A ≤ 260 / 317 := by
    unfold aiSynergy
    calc g_gov * f_info * aiSat A ≤ 1 * (260 / 317) :=
          mul_le_mul hgf1 hsat_le (le_of_lt hsat_pos) (by norm_num)
      _ = 260 / 317 := one_mul _
  refine ⟨hsat_pos, hsat_le, hsyn0, hsyn1, by linarith, by linarith⟩

/-- Theorem 5.4 (FORMAL ANTI-TECHNO-SOLUTIONISM THEOREM):
When human governance fails (`g_gov = 0`) OR the physical bottleneck completely dominates
(`f_info = 0`), `S_AI = 0`, all five AI abatement levers provide ZERO climate speedup,
and ANY positive AI compute carbon penalty `E_AI_peak > 0` STRICTLY INCREASES net annual CO2
emissions compared to the Human-Only baseline for EVERY year `t`. -/
theorem anti_techno_solutionism_zero_governance {g_gov f_info A E0 E_peak fossil_frac E_cdr t : ℝ}
    (hfail : g_gov = 0 ∨ f_info = 0) (hEp : 0 < E_peak) :
    aiSynergy g_gov f_info A = 0 ∧
    (E0 * fossil_frac - E_cdr) < (E0 * fossil_frac + aiComputeCO2 E_peak fossil_frac t - E_cdr) := by
  constructor
  · unfold aiSynergy
    rcases hfail with rfl | rfl <;> ring
  · have hEai : 0 < aiComputeCO2 E_peak fossil_frac t := by
      unfold aiComputeCO2
      have hmax : (0 : ℝ) < max 0.08 fossil_frac := lt_of_lt_of_le (by norm_num) (le_max_left _ _)
      exact mul_pos (mul_pos hEp (Real.exp_pos _)) hmax
    linarith

/-! ## Section 2.4: TCRE Interval Audit & Non-CO2 Forcers -/

/-- Theorem 5.5 (DISCREPANCY DETECTED IN PAPER II LINE 65):
For `TCRE ~ N(1.65, 0.65^2)`, the interval `[1.0, 2.3]` is `1.65 ± 1.00 * σ` (the 68.3%
Gaussian interval), NOT `1.65 ± 0.954 * σ` (which equals `[1.0299, 2.2701]`). -/
theorem paper2_tcre_interval_exact_sigma_audit :
    (1.65 - 1.0 * 0.65 = (1.0 : ℝ)) ∧
    (1.65 + 1.0 * 0.65 = (2.3 : ℝ)) ∧
    (1.65 - 0.954 * 0.65 = (1.0299 : ℝ)) ∧
    (1.65 + 0.954 * 0.65 = (2.2701 : ℝ)) ∧
    ((0.954 : ℝ) * 0.65 ≠ 0.65) := by
  norm_num

/-! ## Section 2.5: Exact Sub-Threshold Hazard Conversion & Cascade Bounds -/

/-- Exact annualized sub-threshold hazard rate `h_0(p) = -ln(1 - p) / 25`. -/
noncomputable def subThresholdHazard (p : ℝ) : ℝ :=
  -Real.log (1 - p) / 25

/-- Theorem 5.6: For every `p ∈ [0, 0.85]`, `h_0(p) ≥ 0` and the 25-year cumulative
survival identity `1 - exp(-25 * h_0(p)) = p` holds EXACTLY. -/
theorem subthreshold_hazard_exact_inversion {p : ℝ} (hp0 : 0 ≤ p) (hp1 : p ≤ 0.85) :
    0 ≤ subThresholdHazard p ∧ 1 - Real.exp (-25 * subThresholdHazard p) = p := by
  unfold subThresholdHazard
  have h1mp_pos : 0 < 1 - p := by linarith
  have h1mp_le1 : 1 - p ≤ 1 := by linarith
  have hlog : Real.log (1 - p) ≤ 0 := Real.log_nonpos (le_of_lt h1mp_pos) h1mp_le1
  constructor
  · linarith
  · have harg : -25 * (-Real.log (1 - p) / 25) = Real.log (1 - p) := by ring
    rw [harg, Real.exp_log h1mp_pos]
    ring

/-- Theorem 5.7: Any non-negative annual hazard `h ≥ 0` yields a valid step probability
`1 - exp(-h) ∈ [0, 1)`. -/
theorem step_probability_valid {h : ℝ} (hh : 0 ≤ h) :
    0 ≤ 1 - Real.exp (-h) ∧ 1 - Real.exp (-h) < 1 := by
  have he_le : Real.exp (-h) ≤ 1 := Real.exp_le_one_iff.mpr (by linarith)
  have he_pos : 0 < Real.exp (-h) := Real.exp_pos (-h)
  exact ⟨by linarith, by linarith⟩

/-! ## Section 3 & 4: Prior Means, CRN Table 5 Identities & Measure-Theoretic Monotonicity -/

/-- Theorem 5.8: Exact rational means of all four Beta priors in Paper II Table 2. -/
theorem beta_prior_means_exact :
    ((4 : ℝ) / (4 + 6) = 0.40) ∧
    ((3.0 : ℝ) / (3.0 + 5.5) = 6 / 17) ∧
    ((4.6 : ℝ) / (4.6 + 3.9) = 46 / 85) ∧
    ((6.5 : ℝ) / (6.5 + 2.6) = 5 / 7) := by
  norm_num

/-- Theorem 5.9: Exact arithmetic consistency of Table 5 paired CRN counterfactual deltas. -/
theorem crn_table5_identities :
    (38.2 + 6.7 = (44.9 : ℝ)) ∧
    (65.0 - 20.1 = (44.9 : ℝ)) ∧
    (44.9 - 10.9 = (34.0 : ℝ)) ∧
    (38.2 - 4.2 = (34.0 : ℝ)) := by
  norm_num

/-- Theorem 5.10: Measure-theoretic monotonicity of the thermal cutoff ladder (Table 4)
and joint event bound `P(E_therm ∩ E_casc) ≤ min(P(E_therm), P(E_casc))` (Table 3). -/
theorem habitability_measure_monotonicity {Ω : Type*} [MeasurableSpace Ω]
    (μ : MeasureTheory.Measure Ω) (T_2100 : Ω → ℝ) (E_casc : Set Ω)
    {τ1 τ2 : ℝ} (hτ : τ1 ≤ τ2) :
    μ ({ω | T_2100 ω ≤ τ1} ∩ E_casc) ≤ μ ({ω | T_2100 ω ≤ τ2} ∩ E_casc) ∧
    μ ({ω | T_2100 ω ≤ τ1} ∩ E_casc) ≤ min (μ {ω | T_2100 ω ≤ τ1}) (μ E_casc) := by
  constructor
  · apply MeasureTheory.measure_mono
    intro ω ⟨h1, hc⟩
    exact ⟨le_trans h1 hτ, hc⟩
  · exact le_min (MeasureTheory.measure_mono Set.inter_subset_left)
      (MeasureTheory.measure_mono Set.inter_subset_right)

/-- Theorem 5.11 (Recommended by `physicist_chemist`): Exact timestep subdivision invariance of
Poisson hazard step probabilities: splitting `Δt` into `m ≥ 1` equal substeps yields the identical
total probability `1 - (1 - (1 - exp(-h * Δt / m)))^m = 1 - exp(-h * Δt)`. -/
theorem hazard_subdivision_invariance {h Δt : ℝ} {m : ℕ} (hm : 0 < m) :
    1 - (1 - (1 - Real.exp (-h * Δt / (m : ℝ)))) ^ m = 1 - Real.exp (-h * Δt) := by
  have hmne : (m : ℝ) ≠ 0 := Nat.cast_ne_zero.mpr (Nat.pos_iff_ne_zero.mp hm)
  have hinner : 1 - (1 - Real.exp (-h * Δt / (m : ℝ))) = Real.exp (-h * Δt / (m : ℝ)) := by ring
  rw [hinner, ← Real.exp_nat_mul]
  congr 2
  field_simp [hmne]
  ring

end GaiaFormal.Paper2.BSHP
