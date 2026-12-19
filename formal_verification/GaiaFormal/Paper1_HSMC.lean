import Mathlib.Analysis.SpecialFunctions.ExpDeriv
import Mathlib.Analysis.SpecialFunctions.Log.Basic
import Mathlib.Analysis.SpecialFunctions.Pow.Real
import Mathlib.Analysis.SpecialFunctions.Trigonometric.ArctanDeriv
import Mathlib.MeasureTheory.Integral.IntervalIntegral
import Mathlib.MeasureTheory.Integral.IntegralEqImproper
import Mathlib.Tactic

/-!
# Formal Mathematical Verification of Paper I (GAIA-HSMC v2.0) — Sections 3.1–3.3

Verifies every analytical identity, limiting behavior, conservation law, quadrature rule,
and probability bound in `papers/paper1_gaia_hsmc.md` Section 3 with zero `sorry`s.
-/

namespace GaiaFormal.Paper1.HSMC

open Real Filter Topology

/-! ## Section 3.1: Singularity-Free 2D Coupled Ornstein–Uhlenbeck (2D-OU) Filter -/

/-- Exact singularity-free helper `phi1(u) = (exp u - 1) / u`, extended by `1` at `u = 0`. -/
noncomputable def phi1 (u : ℝ) : ℝ :=
  if u = 0 then 1 else (Real.exp u - 1) / u

/-- Theorem 1.1: `phi1(u) → 1` as `u → 0` (proving `Phi(dt)` is singularity-free at `λ = γ`). -/
theorem phi1_tendsto_zero : Tendsto phi1 (𝓝 0) (𝓝 1) := by
  have hderiv : HasDerivAt Real.exp 1 0 := by
    simpa [Real.exp_zero] using Real.hasDerivAt_exp 0
  have hslope : Tendsto (fun u : ℝ => (Real.exp u - 1) / u) (𝓝[≠] 0) (𝓝 1) := by
    simpa [hasDerivAt_iff_tendsto_slope_zero, Real.exp_zero, smul_eq_mul, div_eq_inv_mul] using hderiv
  rw [Metric.tendsto_nhds_nhds]
  intro ε hε
  rw [Metric.tendsto_nhdsWithin_nhds] at hslope
  rcases hslope ε hε with ⟨δ, hδ, hspec⟩
  refine ⟨δ, hδ, ?_⟩
  intro u hu
  by_cases h0 : u = 0
  · subst h0
    simp [phi1, hε]
  · simp only [phi1, h0, ↓reduceIte]
    exact hspec h0 hu

/-- Closed-form transition entry `Phi_12(lam, gam, dt) = dt * exp(-lam*dt) * phi1(-(gam - lam)*dt)`. -/
noncomputable def ou2dPhi12 (lam gam dt : ℝ) : ℝ :=
  dt * Real.exp (-lam * dt) * phi1 (-(gam - lam) * dt)

/-- Theorem 1.2: When `lam = gam`, `ou2dPhi12` evaluates cleanly to `dt * exp(-lam*dt)`. -/
theorem ou2dPhi12_confluent (lam dt : ℝ) :
    ou2dPhi12 lam lam dt = dt * Real.exp (-lam * dt) := by
  simp [ou2dPhi12, phi1]

/-- Theorem 1.3: When `lam ≠ gam` and `dt ≠ 0`, `ou2dPhi12` equals `(exp(-lam*dt) - exp(-gam*dt)) / (gam - lam)`. -/
theorem ou2dPhi12_distinct {lam gam dt : ℝ} (hneq : gam ≠ lam) (hdt : dt ≠ 0) :
    ou2dPhi12 lam gam dt = (Real.exp (-lam * dt) - Real.exp (-gam * dt)) / (gam - lam) := by
  have hsub : gam - lam ≠ 0 := sub_ne_zero.mpr hneq
  have hnegsub : -(gam - lam) ≠ 0 := neg_ne_zero.mpr hsub
  have hu : -(gam - lam) * dt ≠ 0 := mul_ne_zero hnegsub hdt
  unfold ou2dPhi12 phi1
  rw [if_neg hu]
  have hexp : Real.exp (-lam * dt) * Real.exp (-(gam - lam) * dt) = Real.exp (-gam * dt) := by
    rw [← Real.exp_add]
    congr 1
    ring
  have hstep1 : dt * Real.exp (-lam * dt) * ((Real.exp (-(gam - lam) * dt) - 1) / (-(gam - lam) * dt))
      = (Real.exp (-lam * dt) * Real.exp (-(gam - lam) * dt) - Real.exp (-lam * dt)) / (-(gam - lam)) := by
    rw [eq_div_iff hnegsub]
    calc dt * Real.exp (-lam * dt) * ((Real.exp (-(gam - lam) * dt) - 1) / (-(gam - lam) * dt)) * -(gam - lam)
        = Real.exp (-lam * dt) * (Real.exp (-(gam - lam) * dt) - 1) * ((-(gam - lam) * dt) / (-(gam - lam) * dt)) := by ring
      _ = Real.exp (-lam * dt) * (Real.exp (-(gam - lam) * dt) - 1) * 1 := by rw [div_self hu]
      _ = Real.exp (-lam * dt) * Real.exp (-(gam - lam) * dt) - Real.exp (-lam * dt) := by ring
  rw [hstep1, hexp, div_neg]
  ring

/-- Theorem 1.4: Exact 2D-OU semigroup identity for the off-diagonal entry (`lam ≠ gam`, `dt1, dt2 ≠ 0`). -/
theorem ou2dPhi12_semigroup_distinct {lam gam dt1 dt2 : ℝ}
    (hneq : gam ≠ lam) (h1 : dt1 ≠ 0) (h2 : dt2 ≠ 0) (h12 : dt1 + dt2 ≠ 0) :
    Real.exp (-lam * dt1) * ou2dPhi12 lam gam dt2 + ou2dPhi12 lam gam dt1 * Real.exp (-gam * dt2)
      = ou2dPhi12 lam gam (dt1 + dt2) := by
  rw [ou2dPhi12_distinct hneq h2, ou2dPhi12_distinct hneq h1, ou2dPhi12_distinct hneq h12]
  have hsub : gam - lam ≠ 0 := sub_ne_zero.mpr hneq
  have he1 : Real.exp (-lam * dt1) * Real.exp (-lam * dt2) = Real.exp (-lam * (dt1 + dt2)) := by
    rw [← Real.exp_add]; congr 1; ring
  have he2 : Real.exp (-gam * dt1) * Real.exp (-gam * dt2) = Real.exp (-gam * (dt1 + dt2)) := by
    rw [← Real.exp_add]; congr 1; ring
  calc Real.exp (-lam * dt1) * ((Real.exp (-lam * dt2) - Real.exp (-gam * dt2)) / (gam - lam)) +
        (Real.exp (-lam * dt1) - Real.exp (-gam * dt1)) / (gam - lam) * Real.exp (-gam * dt2)
      = (Real.exp (-lam * dt1) * Real.exp (-lam * dt2) - Real.exp (-gam * dt1) * Real.exp (-gam * dt2)) / (gam - lam) := by
        ring
    _ = (Real.exp (-lam * (dt1 + dt2)) - Real.exp (-gam * (dt1 + dt2))) / (gam - lam) := by
        rw [he1, he2]

/-- Theorem 1.5: Exact 2D-OU semigroup identity in the confluent case `lam = gam`. -/
theorem ou2dPhi12_semigroup_confluent (lam dt1 dt2 : ℝ) :
    Real.exp (-lam * dt1) * ou2dPhi12 lam lam dt2 + ou2dPhi12 lam lam dt1 * Real.exp (-lam * dt2)
      = ou2dPhi12 lam lam (dt1 + dt2) := by
  simp only [ou2dPhi12_confluent]
  have he : Real.exp (-lam * dt1) * Real.exp (-lam * dt2) = Real.exp (-lam * (dt1 + dt2)) := by
    rw [← Real.exp_add]; congr 1; ring
  calc Real.exp (-lam * dt1) * (dt2 * Real.exp (-lam * dt2)) + dt1 * Real.exp (-lam * dt1) * Real.exp (-lam * dt2)
      = (dt1 + dt2) * (Real.exp (-lam * dt1) * Real.exp (-lam * dt2)) := by ring
    _ = (dt1 + dt2) * Real.exp (-lam * (dt1 + dt2)) := by rw [he]

/-- Theorem 1.6: Exact continuous-time Lyapunov equation `A P + P A^T + Q_c = 0` for the
stationary 2D-OU covariance in `hsmc.py:172-174` (`p11`, `p01`, `p00`), plus strict PD (`det P > 0`). -/
theorem ou2d_stationary_lyapunov_and_pd {lam gam sig_w sig_eta : ℝ}
    (hlam : 0 < lam) (hgam : 0 < gam) (hsw : 0 < sig_w) (hse : 0 < sig_eta) :
    let p11 := sig_eta ^ 2 / (2 * gam)
    let p01 := sig_eta ^ 2 / (2 * gam * (lam + gam))
    let p00 := sig_w ^ 2 / (2 * lam) + sig_eta ^ 2 / (2 * lam * gam * (lam + gam))
    ((-2 * lam * p00 + 2 * p01 + sig_w ^ 2 = 0) ∧
     (-(lam + gam) * p01 + p11 = 0) ∧
     (-2 * gam * p11 + sig_eta ^ 2 = 0) ∧
     (0 < p00 * p11 - p01 ^ 2)) := by
  dsimp only
  have hlg : 0 < lam + gam := by linarith
  refine ⟨?_, ?_, ?_, ?_⟩
  · field_simp; ring
  · field_simp; ring
  · field_simp; ring
  · have hdiff :
        (sig_w ^ 2 / (2 * lam) + sig_eta ^ 2 / (2 * lam * gam * (lam + gam))) *
          (sig_eta ^ 2 / (2 * gam)) -
          (sig_eta ^ 2 / (2 * gam * (lam + gam))) ^ 2
        = sig_w ^ 2 * sig_eta ^ 2 / (4 * lam * gam) +
          sig_eta ^ 4 / (4 * lam * gam * (lam + gam) ^ 2) := by
      field_simp; ring
    rw [hdiff]
    positivity

/-- Theorem 1.7: Exact closed-form evaluation of Paper I's
`J_1(u) = ∫_0^1 s exp(-u s) ds = (1 - (1 + u) exp(-u)) / u^2`. -/
theorem j1_integral_exact {u : ℝ} (hu : u ≠ 0) :
    ∫ s in (0 : ℝ)..1, s * Real.exp (-u * s) = (1 - (1 + u) * Real.exp (-u)) / u ^ 2 := by
  let F : ℝ → ℝ := fun s => -((1 + u * s) * Real.exp (-u * s)) / u ^ 2
  have hderiv : ∀ s ∈ Set.uIcc (0 : ℝ) 1, HasDerivAt F (s * Real.exp (-u * s)) s := by
    intro s _
    have h1 : HasDerivAt (fun t : ℝ => 1 + u * t) u s := by
      simpa using (hasDerivAt_const s (1 : ℝ)).add ((hasDerivAt_id s).const_mul u)
    have hlin : HasDerivAt (fun t : ℝ => -u * t) (-u) s := by
      simpa using (hasDerivAt_id s).const_mul (-u)
    have h2 : HasDerivAt (fun t : ℝ => Real.exp (-u * t)) (Real.exp (-u * s) * (-u)) s :=
      (Real.hasDerivAt_exp (-u * s)).comp s hlin
    have hneg := (h1.mul h2).neg.div_const (u ^ 2)
    convert hneg using 1
    field_simp [hu]
    ring
  have hcont : Continuous (fun s : ℝ => s * Real.exp (-u * s)) := by fun_prop
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv (hcont.intervalIntegrable 0 1)]
  simp only [F, mul_one, mul_zero, add_zero, Real.exp_zero, one_mul]
  field_simp [hu]
  ring

/-- Theorem 1.8: Exact closed-form integral
`J_2(u) = ∫_0^1 s^2 exp(-u s) ds = (2 - (2 + 2u + u^2) exp(-u)) / u^3`. -/
theorem j2_integral_exact {u : ℝ} (hu : u ≠ 0) :
    ∫ s in (0 : ℝ)..1, s ^ 2 * Real.exp (-u * s)
      = (2 - (2 + 2 * u + u ^ 2) * Real.exp (-u)) / u ^ 3 := by
  let F : ℝ → ℝ := fun s => -((2 + 2 * u * s + u ^ 2 * s ^ 2) * Real.exp (-u * s)) / u ^ 3
  have hderiv : ∀ s ∈ Set.uIcc (0 : ℝ) 1, HasDerivAt F (s ^ 2 * Real.exp (-u * s)) s := by
    intro s _
    have hp : HasDerivAt (fun t : ℝ => 2 + 2 * u * t + u ^ 2 * t ^ 2) (2 * u + 2 * u ^ 2 * s) s := by
      have ha : HasDerivAt (fun t : ℝ => 2 + 2 * u * t) (2 * u) s := by
        simpa using (hasDerivAt_const s (2 : ℝ)).add ((hasDerivAt_id s).const_mul (2 * u))
      have hb : HasDerivAt (fun t : ℝ => u ^ 2 * t ^ 2) (2 * u ^ 2 * s) s := by
        have ht2 : HasDerivAt (fun t : ℝ => t ^ 2) (2 * s) s := by
          simpa using (hasDerivAt_pow 2 s)
        convert ht2.const_mul (u ^ 2) using 1
        ring
      exact ha.add hb
    have hlin : HasDerivAt (fun t : ℝ => -u * t) (-u) s := by
      simpa using (hasDerivAt_id s).const_mul (-u)
    have he : HasDerivAt (fun t : ℝ => Real.exp (-u * t)) (Real.exp (-u * s) * (-u)) s :=
      (Real.hasDerivAt_exp (-u * s)).comp s hlin
    have hneg := (hp.mul he).neg.div_const (u ^ 3)
    convert hneg using 1
    field_simp [hu]
    ring
  have hcont : Continuous (fun s : ℝ => s ^ 2 * Real.exp (-u * s)) := by fun_prop
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv (hcont.intervalIntegrable 0 1)]
  simp only [F, mul_one, mul_zero, one_pow, zero_pow (by norm_num : 2 ≠ 0), add_zero, Real.exp_zero]
  field_simp [hu]
  ring

/-! ## Section 3.2: Co-Moving Saddle-Node Normal Form, UCNA & Exact Pontryagin Fold Escape -/

/-- Saddle-node potential `V(u) = α * (u^3 / 3 - m * u)` such that `-V'(u) = α * (m - u^2)`. -/
noncomputable def saddleNodePotential (α m u : ℝ) : ℝ :=
  α * (u ^ 3 / 3 - m * u)

/-- Theorem 2.1: Exact potential-drift identity `-V'(u) = α * (m - u^2)`. -/
theorem saddle_node_drift_from_potential (α m u : ℝ) :
    HasDerivAt (saddleNodePotential α m) (-(α * (m - u ^ 2))) u := by
  have h3 : HasDerivAt (fun x : ℝ => x ^ 3 / 3) (u ^ 2) u := by
    have hp := hasDerivAt_pow 3 u
    convert hp.div_const 3 using 1
    ring
  have hm : HasDerivAt (fun x : ℝ => m * x) m u := by
    simpa using (hasDerivAt_id u).const_mul m
  have hall := (h3.sub hm).const_mul α
  convert hall using 1
  ring

/-- Theorem 2.2: Exact barrier height `ΔV = V(-√m) - V(+√m) = (4/3) * α * m^(3/2)` for `m ≥ 0`. -/
theorem saddle_node_barrier_exact {α m : ℝ} (hm : 0 ≤ m) :
    saddleNodePotential α m (-Real.sqrt m) - saddleNodePotential α m (Real.sqrt m)
      = (4 / 3 : ℝ) * α * (m * Real.sqrt m) := by
  unfold saddleNodePotential
  have hsq : Real.sqrt m ^ 2 = m := Real.sq_sqrt hm
  have hcube : Real.sqrt m ^ 3 = m * Real.sqrt m := by
    calc Real.sqrt m ^ 3 = Real.sqrt m ^ 2 * Real.sqrt m := by ring
      _ = m * Real.sqrt m := by rw [hsq]
  have hneg3 : (-Real.sqrt m) ^ 3 = -(m * Real.sqrt m) := by
    calc (-Real.sqrt m) ^ 3 = -(Real.sqrt m ^ 3) := by ring
      _ = -(m * Real.sqrt m) := by rw [hcube]
  rw [hcube, hneg3]
  ring

/-- Theorem 2.3: Exact local restoring rate at the stable equilibrium `u_+ = +√m`:
`f'(+√m) = -2α√m = -λ_eff < 0`. -/
theorem saddle_node_restoring_rate {α m : ℝ} (hα : 0 < α) (hm : 0 < m) :
    HasDerivAt (fun u : ℝ => α * (m - u ^ 2)) (-(2 * α * Real.sqrt m)) (Real.sqrt m)
      ∧ 0 < 2 * α * Real.sqrt m := by
  constructor
  · have h1 : HasDerivAt (fun u : ℝ => m - u ^ 2) (-(2 * Real.sqrt m)) (Real.sqrt m) := by
      simpa using (hasDerivAt_const (Real.sqrt m) m).sub (hasDerivAt_pow 2 (Real.sqrt m))
    convert h1.const_mul α using 1
    ring
  · positivity

/-- UCNA effective diffusion variance `σ_eff^2 = σ_w^2 + σ_η^2 / (γ * (γ + λ_eff))`. -/
noncomputable def ucnaSigmaSq (sig_w sig_eta gam lam_eff : ℝ) : ℝ :=
  sig_w ^ 2 + sig_eta ^ 2 / (gam * (gam + lam_eff))

/-- Theorem 2.4: UCNA effective diffusion is strictly positive and non-increasing in `λ_eff ≥ 0`,
recovering the exact white-noise limit `σ_w^2 + σ_η^2 / γ^2` at `λ_eff = 0`. -/
theorem ucna_properties {sig_w sig_eta gam lam1 lam2 : ℝ}
    (hsw : 0 < sig_w) (hgam : 0 < gam) (hl1 : 0 ≤ lam1) (hle : lam1 ≤ lam2) :
    0 < ucnaSigmaSq sig_w sig_eta gam lam1 ∧
    ucnaSigmaSq sig_w sig_eta gam lam2 ≤ ucnaSigmaSq sig_w sig_eta gam lam1 ∧
    ucnaSigmaSq sig_w sig_eta gam 0 = sig_w ^ 2 + sig_eta ^ 2 / gam ^ 2 := by
  unfold ucnaSigmaSq
  refine ⟨?_, ?_, ?_⟩
  · have hpos1 : 0 < sig_w ^ 2 := by positivity
    have hnonneg2 : 0 ≤ sig_eta ^ 2 / (gam * (gam + lam1)) := by positivity
    linarith
  · apply add_le_add_left
    apply div_le_div_of_nonneg_left (sq_nonneg sig_eta)
    · positivity
    · nlinarith
  · ring

/-- Theorem 2.5: Exact algebraic prefactor in the backward-Kolmogorov Pontryagin fold-escape
derivation (Paper I lines 87–88):
`(2 / σ^2) * (3 σ^2 / (2 α))^(2/3) * (2/9) = (2/3)^(4/3) * (α * σ)^(-2/3)`. -/
theorem pontryagin_prefactor_exact {α σ : ℝ} (hα : 0 < α) (hσ : 0 < σ) :
    (2 / σ ^ 2) * ((3 * σ ^ 2) / (2 * α)) ^ ((2 : ℝ) / 3) * (2 / 9 : ℝ)
      = ((2 : ℝ) / 3) ^ ((4 : ℝ) / 3) * (α * σ) ^ (-(2 : ℝ) / 3) := by
  have h2 : (0 : ℝ) < 2 := by norm_num
  have h3 : (0 : ℝ) < 3 := by norm_num
  have h1 : ((3 * σ ^ 2) / (2 * α)) ^ ((2 : ℝ) / 3)
      = (3 : ℝ) ^ ((2 : ℝ) / 3) * (σ ^ 2) ^ ((2 : ℝ) / 3)
        / ((2 : ℝ) ^ ((2 : ℝ) / 3) * α ^ ((2 : ℝ) / 3)) := by
    rw [Real.div_rpow (by positivity) (by positivity) ((2 : ℝ) / 3),
        Real.mul_rpow (by positivity) (by positivity),
        Real.mul_rpow (by positivity) (by positivity)]
  rw [h1]
  have hsig : (σ ^ 2) ^ ((2 : ℝ) / 3) = σ ^ ((4 : ℝ) / 3) := by
    rw [show (σ ^ 2 : ℝ) = σ ^ (2 : ℝ) by norm_cast, ← Real.rpow_mul (le_of_lt hσ)]
    norm_num
  rw [hsig]
  have h23 : ((2 : ℝ) / 3) ^ ((4 : ℝ) / 3)
      = (2 : ℝ) ^ ((4 : ℝ) / 3) / (3 : ℝ) ^ ((4 : ℝ) / 3) :=
    Real.div_rpow (by positivity) (by positivity) ((4 : ℝ) / 3)
  have has : (α * σ) ^ (-(2 : ℝ) / 3) = (α ^ ((2 : ℝ) / 3) * σ ^ ((2 : ℝ) / 3))⁻¹ := by
    rw [show (-(2 : ℝ) / 3) = -((2 : ℝ) / 3) by ring, Real.rpow_neg (by positivity),
        Real.mul_rpow (le_of_lt hα) (le_of_lt hσ)]
  rw [h23, has]
  have h2pow : (2 : ℝ) ^ ((4 : ℝ) / 3) * (2 : ℝ) ^ ((2 : ℝ) / 3) = 4 := by
    rw [← Real.rpow_add h2]; norm_num
  have h3pow : (3 : ℝ) ^ ((2 : ℝ) / 3) * (3 : ℝ) ^ ((4 : ℝ) / 3) = 9 := by
    rw [← Real.rpow_add h3]; norm_num
  have hspow : σ ^ ((4 : ℝ) / 3) * σ ^ ((2 : ℝ) / 3) = σ ^ 2 := by
    rw [← Real.rpow_add hσ]; norm_num
  have h2ne : (2 : ℝ) ^ ((2 : ℝ) / 3) ≠ 0 := ne_of_gt (Real.rpow_pos_of_pos h2 _)
  have h3ne : (3 : ℝ) ^ ((4 : ℝ) / 3) ≠ 0 := ne_of_gt (Real.rpow_pos_of_pos h3 _)
  have hane : α ^ ((2 : ℝ) / 3) ≠ 0 := ne_of_gt (Real.rpow_pos_of_pos hα _)
  have hsne : σ ^ ((2 : ℝ) / 3) ≠ 0 := ne_of_gt (Real.rpow_pos_of_pos hσ _)
  have hs2ne : σ ^ 2 ≠ 0 := ne_of_gt (sq_pos_of_pos hσ)
  field_simp [h2ne, h3ne, hane, hsne, hs2ne]
  calc 2 * (3 ^ ((2 : ℝ) / 3) * σ ^ ((4 : ℝ) / 3)) * 2 * (3 ^ ((4 : ℝ) / 3) * (α ^ ((2 : ℝ) / 3) * σ ^ ((2 : ℝ) / 3)))
      = 4 * (3 ^ ((2 : ℝ) / 3) * 3 ^ ((4 : ℝ) / 3)) * (σ ^ ((4 : ℝ) / 3) * σ ^ ((2 : ℝ) / 3)) * α ^ ((2 : ℝ) / 3) := by ring
    _ = 4 * 9 * σ ^ 2 * α ^ ((2 : ℝ) / 3) := by rw [h3pow, hspow]
    _ = (2 ^ ((4 : ℝ) / 3) * 2 ^ ((2 : ℝ) / 3)) * 9 * σ ^ 2 * α ^ ((2 : ℝ) / 3) := by rw [h2pow]
    _ = 2 ^ ((4 : ℝ) / 3) * (σ ^ 2 * (2 ^ ((2 : ℝ) / 3) * α ^ ((2 : ℝ) / 3)) * 9) := by ring

/-- Theorem 2.6: Exact post-fold deterministic slide time from `u = 0` to `-∞`:
`∫_{-∞}^0 1 / (α (d + u^2)) du = π / (2 α √d)` for `α > 0, d > 0`,
matching Paper I's `h_det = 2 α √(-m_eff) / π`. -/
theorem post_fold_slide_time_exact {α d : ℝ} (hα : 0 < α) (hd : 0 < d) :
    Tendsto (fun R : ℝ => ∫ u in (-R)..0, 1 / (α * (d + u ^ 2)))
      atTop (𝓝 (Real.pi / (2 * α * Real.sqrt d))) := by
  have hsd : 0 < Real.sqrt d := Real.sqrt_pos.mpr hd
  let F : ℝ → ℝ := fun u => Real.arctan (u / Real.sqrt d) / (α * Real.sqrt d)
  have hderiv : ∀ u : ℝ, HasDerivAt F (1 / (α * (d + u ^ 2))) u := by
    intro u
    have hdiv : HasDerivAt (fun x : ℝ => x / Real.sqrt d) (1 / Real.sqrt d) u :=
      (hasDerivAt_id u).div_const (Real.sqrt d)
    have hatan := (Real.hasDerivAt_arctan (u / Real.sqrt d)).comp u hdiv
    have hfull := hatan.div_const (α * Real.sqrt d)
    convert hfull using 1
    have hsq : Real.sqrt d ^ 2 = d := Real.sq_sqrt (le_of_lt hd)
    have hsdne : Real.sqrt d ≠ 0 := ne_of_gt hsd
    have hane : α ≠ 0 := ne_of_gt hα
    have hpos : d + u ^ 2 ≠ 0 := by positivity
    have hpos2 : 1 + (u / Real.sqrt d) ^ 2 ≠ 0 := by positivity
    field_simp [hsdne, hane, hpos, hpos2]
    calc (d + u ^ 2) * Real.sqrt d * (α * Real.sqrt d)
        = Real.sqrt d ^ 2 * (α * (d + u ^ 2)) := by ring
      _ = d * (α * (d + u ^ 2)) := by rw [hsq]
  have hint : ∀ R : ℝ,
      ∫ u in (-R)..0, 1 / (α * (d + u ^ 2)) = Real.arctan (R / Real.sqrt d) / (α * Real.sqrt d) := by
    intro R
    have hcont : Continuous (fun u : ℝ => 1 / (α * (d + u ^ 2))) := by
      apply Continuous.div continuous_const
      · fun_prop
      · intro u; positivity
    rw [intervalIntegral.integral_eq_sub_of_hasDerivAt (fun u _ => hderiv u) (hcont.intervalIntegrable (-R) 0)]
    simp only [F, zero_div, Real.arctan_zero, neg_div, Real.arctan_neg, sub_neg_eq_add, zero_add]
  simp_rw [hint]
  have htend : Tendsto (fun R : ℝ => R / Real.sqrt d) atTop atTop :=
    Tendsto.atTop_div_const hsd tendsto_id
  have hatan_top : Tendsto (fun R : ℝ => Real.arctan (R / Real.sqrt d)) atTop (𝓝 (Real.pi / 2)) :=
    (Real.tendsto_arctan_atTop.mono_right nhdsWithin_le_nhds).comp htend
  convert hatan_top.div_const (α * Real.sqrt d) using 1
  ring_nf

/-- Pre-bifurcation unified hazard rate `h_pre(m)` and post-bifurcation `h_post(m)`. -/
noncomputable def hPre (α σ_eff h_fold m : ℝ) : ℝ :=
  let lam := 2 * α * Real.sqrt m
  let B := (8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2
  (lam / (2 * Real.pi)) * Real.exp (-B) * (1 - Real.exp (-B)) + h_fold * Real.exp (-2 * B)

noncomputable def hPost (α h_fold m : ℝ) : ℝ :=
  Real.sqrt (h_fold ^ 2 + (2 * α * Real.sqrt (-m) / Real.pi) ^ 2)

/-- Theorem 2.7: Exact continuity of `h_pre` and `h_post` at the fold `m = 0`,
and strict positivity everywhere. -/
theorem unified_hazard_fold_continuity_and_positivity {α σ_eff h_fold : ℝ}
    (hα : 0 < α) (hσ : 0 < σ_eff) (hhf : 0 < h_fold) :
    hPre α σ_eff h_fold 0 = h_fold ∧
    hPost α h_fold 0 = h_fold ∧
    (∀ m : ℝ, 0 < m → 0 < hPre α σ_eff h_fold m) ∧
    (∀ m : ℝ, m ≤ 0 → h_fold ≤ hPost α h_fold m) := by
  refine ⟨?_, ?_, ?_, ?_⟩
  · simp [hPre]
  · simp [hPost, Real.sqrt_sq (le_of_lt hhf)]
  · intro m hm
    unfold hPre
    dsimp only
    have hB : 0 < (8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2 := by positivity
    have he1 : Real.exp (-((8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2)) < 1 :=
      Real.exp_lt_one_iff.mpr (by linarith)
    have hterm1 : 0 ≤ (2 * α * Real.sqrt m / (2 * Real.pi)) *
        Real.exp (-((8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2)) *
        (1 - Real.exp (-((8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2))) := by
      have h1 : 0 ≤ 2 * α * Real.sqrt m / (2 * Real.pi) := by positivity
      have h2 : 0 ≤ Real.exp (-((8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2)) :=
        le_of_lt (Real.exp_pos _)
      have h3 : 0 ≤ 1 - Real.exp (-((8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2)) := by linarith
      exact mul_nonneg (mul_nonneg h1 h2) h3
    have hterm2 : 0 < h_fold * Real.exp (-2 * ((8 / 3 : ℝ) * α * (m * Real.sqrt m) / σ_eff ^ 2)) :=
      mul_pos hhf (Real.exp_pos _)
    linarith
  · intro m _
    unfold hPost
    calc h_fold = Real.sqrt (h_fold ^ 2) := (Real.sqrt_sq (le_of_lt hhf)).symm
      _ ≤ Real.sqrt (h_fold ^ 2 + (2 * α * Real.sqrt (-m) / Real.pi) ^ 2) := by
        apply Real.sqrt_le_sqrt
        nlinarith [sq_nonneg (2 * α * Real.sqrt (-m) / Real.pi)]

/-! ## Section 3.3: Liu–West, Bayes Factors, BMA, Gauss–Legendre & Survival Conservation -/

/-- Theorem 3.1: Liu–West shrinkage variance preservation `a^2 + h^2 = 1` for all `δ ∈ (1/3, 1]`. -/
theorem liu_west_variance_preservation {δ : ℝ} (hδ1 : (1 : ℝ) / 3 < δ) (hδ2 : δ ≤ 1) :
    let a := (3 * δ - 1) / (2 * δ)
    0 < a ∧ a ≤ 1 ∧ a ^ 2 + (Real.sqrt (1 - a ^ 2)) ^ 2 = 1 := by
  dsimp only
  have hδpos : 0 < δ := by linarith
  have ha_pos : 0 < (3 * δ - 1) / (2 * δ) := div_pos (by linarith) (by linarith)
  have ha_le : (3 * δ - 1) / (2 * δ) ≤ 1 := by
    rw [div_le_one (by linarith)]
    linarith
  have hsq : ((3 * δ - 1) / (2 * δ)) ^ 2 ≤ 1 := by nlinarith
  refine ⟨ha_pos, ha_le, ?_⟩
  rw [Real.sq_sqrt (by linarith)]
  ring

/-- Logistic sigmoid `σ(z) = 1 / (1 + exp(-z))`. -/
noncomputable def sigmoid (z : ℝ) : ℝ := 1 / (1 + Real.exp (-z))

/-- Theorem 3.2: Under equal model priors `P(H1) = P(H0) = 1/2`, Bayes' rule equals `σ(log BF10)`
and strictly lies in `(0, 1)`. -/
theorem bayes_factor_sigmoid_exact (logBF : ℝ) :
    let BF := Real.exp logBF
    BF / (1 + BF) = sigmoid logBF ∧ 0 < sigmoid logBF ∧ sigmoid logBF < 1 := by
  dsimp only
  unfold sigmoid
  have hpos : 0 < Real.exp logBF := Real.exp_pos logBF
  have hneg : 0 < Real.exp (-logBF) := Real.exp_pos (-logBF)
  refine ⟨?_, ?_, ?_⟩
  · rw [Real.exp_neg]
    field_simp [ne_of_gt hpos]
    ring
  · positivity
  · rw [div_lt_one (by linarith)]
    linarith

/-- Theorem 3.3: BMA probability bounds `0 ≤ P_BMA ≤ P_H1 ≤ 1`. -/
theorem bma_bounds {logBF pH1 : ℝ} (hp0 : 0 ≤ pH1) (hp1 : pH1 ≤ 1) :
    0 ≤ sigmoid logBF * pH1 ∧ sigmoid logBF * pH1 ≤ pH1 ∧ sigmoid logBF * pH1 ≤ 1 := by
  have hsig := bayes_factor_sigmoid_exact logBF
  refine ⟨mul_nonneg (le_of_lt hsig.2.1) hp0, ?_, ?_⟩
  · nlinarith [hsig.2.2]
  · nlinarith [hsig.2.2]

/-- Theorem 3.4 (DISCREPANCY DETECTED IN PAPER I LINE 100):
`exp(2.3) < 10`, so `log BF10 ≥ 2.3` corresponds to `BF10 ≥ exp(2.3) ≈ 9.974 < 10`,
NOT `BF10 ≥ 10` (which requires `log BF10 ≥ ln 10 ≈ 2.302585`). -/
theorem paper1_log_bf_23_lt_ln10 : Real.exp (2.3 : ℝ) < 10 := by
  have habs_val : |(0.23 : ℝ)| = 0.23 := abs_of_nonneg (by norm_num)
  have ht : |(0.23 : ℝ)| ≤ 1 := by rw [habs_val]; norm_num
  have hb := Real.exp_bound ht (n := 5) (by norm_num)
  have hstep : Real.exp (0.23 : ℝ) ≤ (1.25861 : ℝ) := by
    have hsum : (∑ m ∈ Finset.range 5, (0.23 : ℝ) ^ m / m.factorial)
        = 1 + 0.23 + 0.23 ^ 2 / 2 + 0.23 ^ 3 / 6 + 0.23 ^ 4 / 24 := by
      simp [Finset.sum_range_succ, Nat.factorial]
    have habs : Real.exp (0.23 : ℝ) - ∑ m ∈ Finset.range 5, (0.23 : ℝ) ^ m / m.factorial
        ≤ |Real.exp (0.23 : ℝ) - ∑ m ∈ Finset.range 5, (0.23 : ℝ) ^ m / m.factorial| :=
      le_abs_self _
    have hnum : (1 + 0.23 + 0.23 ^ 2 / 2 + 0.23 ^ 3 / 6 + 0.23 ^ 4 / 24 : ℝ)
        + |(0.23 : ℝ)| ^ 5 * ((Nat.succ 5 : ℝ) / ((5 : ℕ).factorial * (5 : ℕ))) ≤ 1.25861 := by
      rw [habs_val]
      norm_num [Nat.factorial]
    linarith [habs, hb, hsum, hnum]
  have h10 : Real.exp (2.3 : ℝ) = (Real.exp (0.23 : ℝ)) ^ (10 : ℕ) := by
    rw [← Real.exp_nat_mul]; norm_num
  rw [h10]
  have hpow : (Real.exp (0.23 : ℝ)) ^ (10 : ℕ) ≤ (1.25861 : ℝ) ^ (10 : ℕ) :=
    pow_le_pow_left₀ (le_of_lt (Real.exp_pos _)) hstep 10
  have hlt : (1.25861 : ℝ) ^ (10 : ℕ) < 10 := by norm_num
  linarith

/-- Theorem 3.5: Exactness of 3-point Gauss–Legendre quadrature on `[0, 1]`
(`hsmc.py:792-793`) for all monomials `x^k`, `k = 0, 1, 2, 3, 4, 5`. -/
theorem gauss_legendre_3pt_exact_deg5 :
    let d := Real.sqrt (3 / 20 : ℝ)
    let x1 := (1 / 2 : ℝ) - d
    let x2 := (1 / 2 : ℝ)
    let x3 := (1 / 2 : ℝ) + d
    let w1 := (5 / 18 : ℝ)
    let w2 := (8 / 18 : ℝ)
    let w3 := (5 / 18 : ℝ)
    (w1 + w2 + w3 = 1) ∧
    (w1 * x1 + w2 * x2 + w3 * x3 = 1 / 2) ∧
    (w1 * x1 ^ 2 + w2 * x2 ^ 2 + w3 * x3 ^ 2 = 1 / 3) ∧
    (w1 * x1 ^ 3 + w2 * x2 ^ 3 + w3 * x3 ^ 3 = 1 / 4) ∧
    (w1 * x1 ^ 4 + w2 * x2 ^ 4 + w3 * x3 ^ 4 = 1 / 5) ∧
    (w1 * x1 ^ 5 + w2 * x2 ^ 5 + w3 * x3 ^ 5 = 1 / 6) := by
  dsimp only
  have hd2 : Real.sqrt (3 / 20 : ℝ) ^ 2 = 3 / 20 := Real.sq_sqrt (by norm_num)
  have hd4 : Real.sqrt (3 / 20 : ℝ) ^ 4 = 9 / 400 := by
    calc Real.sqrt (3 / 20 : ℝ) ^ 4 = (Real.sqrt (3 / 20 : ℝ) ^ 2) ^ 2 := by ring
      _ = (3 / 20) ^ 2 := by rw [hd2]
      _ = 9 / 400 := by norm_num
  refine ⟨by norm_num, by ring, ?_, ?_, ?_, ?_⟩
  · nlinarith [hd2]
  · nlinarith [hd2]
  · nlinarith [hd2, hd4]
  · nlinarith [hd2, hd4]

/-- Survival probability sequence `S_k` and quarterly PMF `p_k = S_k * (1 - exp(-H_k))`. -/
noncomputable def survSeq (H : ℕ → ℝ) : ℕ → ℝ
  | 0 => 1
  | k + 1 => survSeq H k * Real.exp (-H k)

noncomputable def pmfSeq (H : ℕ → ℝ) (k : ℕ) : ℝ :=
  survSeq H k * (1 - Real.exp (-H k))

/-- Theorem 3.6: Exact telescoping probability conservation `∑_{k < K} p_k + S_K = 1`
plus non-negativity for all non-negative hazards `H_k ≥ 0`. -/
theorem survival_pmf_conservation (H : ℕ → ℝ) (hH : ∀ k, 0 ≤ H k) (K : ℕ) :
    (∑ k ∈ Finset.range K, pmfSeq H k) + survSeq H K = 1 ∧
    0 < survSeq H K ∧ survSeq H K ≤ 1 ∧ (∀ k, 0 ≤ pmfSeq H k) := by
  have hSpos : ∀ n, 0 < survSeq H n ∧ survSeq H n ≤ 1 := by
    intro n
    induction n with
    | zero => simp [survSeq]
    | succ n ih =>
      simp only [survSeq]
      have he1 : Real.exp (-H n) ≤ 1 := Real.exp_le_one_iff.mpr (by linarith [hH n])
      exact ⟨mul_pos ih.1 (Real.exp_pos _), mul_le_one₀ ih.2 (le_of_lt (Real.exp_pos _)) he1⟩
  have hsum : ∀ n, (∑ k ∈ Finset.range n, pmfSeq H k) + survSeq H n = 1 := by
    intro n
    induction n with
    | zero => simp [survSeq]
    | succ n ih =>
      rw [Finset.sum_range_succ, survSeq, pmfSeq]
      linarith
  refine ⟨hsum K, (hSpos K).1, (hSpos K).2, ?_⟩
  intro k
  unfold pmfSeq
  have he1 : Real.exp (-H k) ≤ 1 := Real.exp_le_one_iff.mpr (by linarith [hH k])
  exact mul_nonneg (le_of_lt (hSpos k).1) (by linarith)

/-- Theorem 3.7: Exact tangent slope matching in `hsmc.py:510-511`:
`d/dμ [y1_base + (2 * u_ref * b_lin) * (u_ref - √(μ_c - μ))]|_{μ = μ_0} = b_lin`. -/
theorem baseline_tangent_match {μ_c μ_0 y1_base b_lin : ℝ} (hgap : 0 < μ_c - μ_0) :
    let u_ref := Real.sqrt (μ_c - μ_0)
    HasDerivAt (fun μ : ℝ => y1_base + (2 * u_ref * b_lin) * (u_ref - Real.sqrt (μ_c - μ)))
      b_lin μ_0 := by
  dsimp only
  have hsub : HasDerivAt (fun μ : ℝ => μ_c - μ) (-1) μ_0 := by
    simpa using (hasDerivAt_const μ_0 μ_c).sub (hasDerivAt_id μ_0)
  have hrpow : HasDerivAt (fun x : ℝ => x ^ ((1 : ℝ) / 2))
      (((1 : ℝ) / 2) * (μ_c - μ_0) ^ ((1 : ℝ) / 2 - 1)) (μ_c - μ_0) :=
    Real.hasDerivAt_rpow_const (Or.inl (ne_of_gt hgap))
  have hsqrt_fn : (fun μ : ℝ => Real.sqrt (μ_c - μ)) = (fun x : ℝ => x ^ ((1 : ℝ) / 2)) ∘ (fun μ : ℝ => μ_c - μ) := by
    funext μ
    exact Real.sqrt_eq_rpow (μ_c - μ)
  have hsqrt : HasDerivAt (fun μ : ℝ => Real.sqrt (μ_c - μ))
      (-1 / (2 * Real.sqrt (μ_c - μ_0))) μ_0 := by
    rw [hsqrt_fn]
    have hcomp := hrpow.comp μ_0 hsub
    convert hcomp using 1
    have hpow : (μ_c - μ_0) ^ ((1 : ℝ) / 2 - 1) = (Real.sqrt (μ_c - μ_0))⁻¹ := by
      rw [show ((1 : ℝ) / 2 - 1) = -((1 : ℝ) / 2) by ring, Real.rpow_neg (le_of_lt hgap),
          ← Real.sqrt_eq_rpow]
    rw [hpow]
    ring
  have hdiff := (hasDerivAt_const μ_0 (Real.sqrt (μ_c - μ_0))).sub hsqrt
  have hmul := hdiff.const_mul (2 * Real.sqrt (μ_c - μ_0) * b_lin)
  have hadd := (hasDerivAt_const μ_0 y1_base).add hmul
  convert hadd using 1
  have hne : Real.sqrt (μ_c - μ_0) ≠ 0 := ne_of_gt (Real.sqrt_pos.mpr hgap)
  field_simp [hne]

/-- Theorem 3.8 (Recommended by `pure_mathematician`): Exact 2D-OU non-Markovian ACF curvature
for pure colored noise (`σ_w = 0`, `λ, γ > 0`, `λ ≠ γ`, `Δ > 0`):
`ρ(2) - ρ(1)^2 = - λ γ (exp(-λ Δ) - exp(-γ Δ))^2 / (γ - λ)^2 < 0`,
explaining why classical AR(1) mistakes red noise for critical slowing down. -/
theorem ou2d_acf_nonmarkov_curvature {lam gam dt : ℝ}
    (hlam : 0 < lam) (hgam : 0 < gam) (hneq : gam ≠ lam) (hdt : 0 < dt) :
    let a := Real.exp (-lam * dt)
    let b := Real.exp (-gam * dt)
    let rho1 := (gam * a - lam * b) / (gam - lam)
    let rho2 := (gam * a ^ 2 - lam * b ^ 2) / (gam - lam)
    rho2 - rho1 ^ 2 = -(lam * gam * (a - b) ^ 2 / (gam - lam) ^ 2) ∧ rho2 - rho1 ^ 2 < 0 := by
  dsimp only
  have hsub : gam - lam ≠ 0 := sub_ne_zero.mpr hneq
  have heq :
      (gam * Real.exp (-lam * dt) ^ 2 - lam * Real.exp (-gam * dt) ^ 2) / (gam - lam) -
        ((gam * Real.exp (-lam * dt) - lam * Real.exp (-gam * dt)) / (gam - lam)) ^ 2
      = -(lam * gam * (Real.exp (-lam * dt) - Real.exp (-gam * dt)) ^ 2 / (gam - lam) ^ 2) := by
    field_simp [hsub]
    ring
  refine ⟨heq, ?_⟩
  rw [heq]
  have hab_ne : Real.exp (-lam * dt) ≠ Real.exp (-gam * dt) := by
    intro h
    have hinj := Real.exp_injective h
    have hmul : (gam - lam) * dt = 0 := by linarith
    rcases mul_eq_zero.mp hmul with hz | hdtz
    · exact hsub hz
    · linarith
  have hsq_pos : 0 < (Real.exp (-lam * dt) - Real.exp (-gam * dt)) ^ 2 :=
    sq_pos_of_ne_zero (sub_ne_zero.mpr hab_ne)
  have hden_pos : 0 < (gam - lam) ^ 2 := sq_pos_of_ne_zero hsub
  have hpos : 0 < lam * gam * (Real.exp (-lam * dt) - Real.exp (-gam * dt)) ^ 2 / (gam - lam) ^ 2 := by
    positivity
  linarith

/-- Theorem 3.9 (Recommended by `pure_mathematician`): Exact R-tipping co-moving equivalence:
`m_eff = μ_c - μ - (c / α) * r ≤ 0  ↔  r ≥ λ_static^2 / (4 α c)` where `λ_static = 2 α √(μ_c - μ)`. -/
theorem rtipping_comoving_equivalence {α c μ_c μ r : ℝ}
    (hα : 0 < α) (hc : 0 < c) (hgap : 0 ≤ μ_c - μ) :
    let lam_static := 2 * α * Real.sqrt (μ_c - μ)
    (μ_c - μ - (c / α) * r ≤ 0) ↔ (lam_static ^ 2 / (4 * α * c) ≤ r) := by
  dsimp only
  have hsq : (2 * α * Real.sqrt (μ_c - μ)) ^ 2 = 4 * α ^ 2 * (μ_c - μ) := by
    have hs : Real.sqrt (μ_c - μ) ^ 2 = μ_c - μ := Real.sq_sqrt hgap
    calc (2 * α * Real.sqrt (μ_c - μ)) ^ 2 = 4 * α ^ 2 * Real.sqrt (μ_c - μ) ^ 2 := by ring
      _ = 4 * α ^ 2 * (μ_c - μ) := by rw [hs]
  rw [hsq]
  have hrhs : 4 * α ^ 2 * (μ_c - μ) / (4 * α * c) = α * (μ_c - μ) / c := by
    field_simp [ne_of_gt hα, ne_of_gt hc]
    ring
  rw [hrhs, div_le_iff₀ hc]
  constructor
  · intro h
    have h1 : (c / α) * r ≥ μ_c - μ := by linarith
    have h2 := mul_le_mul_of_nonneg_left h1 (le_of_lt hα)
    have h3 : α * ((c / α) * r) = c * r := by field_simp [ne_of_gt hα]
    linarith
  · intro h
    have h1 : μ_c - μ ≤ (c / α) * r := by
      rw [show (c / α) * r = r * c / α by ring, le_div_iff₀ hα]
      linarith
    linarith

/-- Theorem 3.10 (Recommended by `pure_mathematician`): Exact positive semi-definiteness of any
2×2 integral process-noise covariance `Q` via Cauchy–Schwarz (`Q_xx Q_ee - Q_xe^2 ≥ 0`) for ALL
`λ ∈ ℝ` (including `λ ≤ 0` at/past the fold). -/
theorem ou2d_Q_psd_cauchy_schwarz {Δ σ_w σ_η I_w : ℝ} (hΔ : 0 ≤ Δ) (hIw : 0 ≤ I_w)
    (f g : ℝ → ℝ) (hf : Continuous f) (hg : Continuous g) :
    let I_ff := ∫ s in (0 : ℝ)..Δ, f s ^ 2
    let I_fg := ∫ s in (0 : ℝ)..Δ, f s * g s
    let I_gg := ∫ s in (0 : ℝ)..Δ, g s ^ 2
    let Q_xx := σ_w ^ 2 * I_w + σ_η ^ 2 * I_ff
    let Q_xe := σ_η ^ 2 * I_fg
    let Q_ee := σ_η ^ 2 * I_gg
    0 ≤ Q_xx ∧ 0 ≤ Q_ee ∧ 0 ≤ Q_xx * Q_ee - Q_xe ^ 2 := by
  dsimp only
  have hff_int : IntervalIntegrable (fun s => f s ^ 2) MeasureTheory.volume 0 Δ :=
    (hf.pow 2).intervalIntegrable 0 Δ
  have hfg_int : IntervalIntegrable (fun s => f s * g s) MeasureTheory.volume 0 Δ :=
    (hf.mul hg).intervalIntegrable 0 Δ
  have hgg_int : IntervalIntegrable (fun s => g s ^ 2) MeasureTheory.volume 0 Δ :=
    (hg.pow 2).intervalIntegrable 0 Δ
  have hff_nn : 0 ≤ ∫ s in (0 : ℝ)..Δ, f s ^ 2 :=
    intervalIntegral.integral_nonneg hΔ (fun s _ => sq_nonneg _)
  have hgg_nn : 0 ≤ ∫ s in (0 : ℝ)..Δ, g s ^ 2 :=
    intervalIntegral.integral_nonneg hΔ (fun s _ => sq_nonneg _)
  have hcs : (∫ s in (0 : ℝ)..Δ, f s * g s) ^ 2 ≤ (∫ s in (0 : ℝ)..Δ, f s ^ 2) * (∫ s in (0 : ℝ)..Δ, g s ^ 2) := by
    have hquad : ∀ t : ℝ, 0 ≤ t ^ 2 * (∫ s in (0 : ℝ)..Δ, f s ^ 2) - 2 * t * (∫ s in (0 : ℝ)..Δ, f s * g s) + (∫ s in (0 : ℝ)..Δ, g s ^ 2) := by
      intro t
      have hnn : 0 ≤ ∫ s in (0 : ℝ)..Δ, (t * f s - g s) ^ 2 :=
        intervalIntegral.integral_nonneg hΔ (fun s _ => sq_nonneg _)
      have hexp : (fun s => (t * f s - g s) ^ 2)
          = (fun s => t ^ 2 * f s ^ 2 - 2 * t * (f s * g s) + g s ^ 2) := by
        funext s; ring
      rw [hexp,
          intervalIntegral.integral_add ((hff_int.const_mul (t ^ 2)).sub (hfg_int.const_mul (2 * t))) hgg_int,
          intervalIntegral.integral_sub (hff_int.const_mul (t ^ 2)) (hfg_int.const_mul (2 * t)),
          intervalIntegral.integral_const_mul, intervalIntegral.integral_const_mul] at hnn
      exact hnn
    by_cases hff0 : (∫ s in (0 : ℝ)..Δ, f s ^ 2) = 0
    · have h0 : ∀ t : ℝ, 0 ≤ -2 * t * (∫ s in (0 : ℝ)..Δ, f s * g s) + (∫ s in (0 : ℝ)..Δ, g s ^ 2) := by
        intro t; simpa [hff0] using hquad t
      have hfg0 : (∫ s in (0 : ℝ)..Δ, f s * g s) = 0 := by
        by_contra hne
        have hbad := h0 ((∫ s in (0 : ℝ)..Δ, g s ^ 2) / (∫ s in (0 : ℝ)..Δ, f s * g s) + 1 / (∫ s in (0 : ℝ)..Δ, f s * g s))
        have hsimp : -2 * ((∫ s in (0 : ℝ)..Δ, g s ^ 2) / (∫ s in (0 : ℝ)..Δ, f s * g s) + 1 / (∫ s in (0 : ℝ)..Δ, f s * g s)) *
            (∫ s in (0 : ℝ)..Δ, f s * g s) + (∫ s in (0 : ℝ)..Δ, g s ^ 2)
            = -(∫ s in (0 : ℝ)..Δ, g s ^ 2) - 2 := by
          field_simp [hne]; ring
        linarith
      rw [hff0, hfg0]; norm_num
    · have hff_pos : 0 < ∫ s in (0 : ℝ)..Δ, f s ^ 2 := lt_of_le_of_ne hff_nn (Ne.symm hff0)
      have hmin := hquad ((∫ s in (0 : ℝ)..Δ, f s * g s) / (∫ s in (0 : ℝ)..Δ, f s ^ 2))
      have hmul := mul_nonneg (le_of_lt hff_pos) hmin
      have hsimp : (∫ s in (0 : ℝ)..Δ, f s ^ 2) *
          (((∫ s in (0 : ℝ)..Δ, f s * g s) / (∫ s in (0 : ℝ)..Δ, f s ^ 2)) ^ 2 * (∫ s in (0 : ℝ)..Δ, f s ^ 2) -
            2 * ((∫ s in (0 : ℝ)..Δ, f s * g s) / (∫ s in (0 : ℝ)..Δ, f s ^ 2)) * (∫ s in (0 : ℝ)..Δ, f s * g s) +
            (∫ s in (0 : ℝ)..Δ, g s ^ 2))
          = (∫ s in (0 : ℝ)..Δ, f s ^ 2) * (∫ s in (0 : ℝ)..Δ, g s ^ 2) - (∫ s in (0 : ℝ)..Δ, f s * g s) ^ 2 := by
        field_simp [hff0]; ring
      linarith
  refine ⟨by positivity, by positivity, ?_⟩
  have h1 : 0 ≤ σ_w ^ 2 * I_w * (σ_η ^ 2 * ∫ s in (0 : ℝ)..Δ, g s ^ 2) := by positivity
  have h2 : 0 ≤ σ_η ^ 4 * ((∫ s in (0 : ℝ)..Δ, f s ^ 2) * (∫ s in (0 : ℝ)..Δ, g s ^ 2) - (∫ s in (0 : ℝ)..Δ, f s * g s) ^ 2) :=
    mul_nonneg (by positivity) (by linarith)
  linarith

/-- Theorem 3.11 (Recommended by `physicist_chemist`): Exact spherical normalization of the
von Mises–Fisher (VMF) puff kernel `∫_{-1}^1 (κ / (2 sinh κ)) * exp(κ u) du = 1` for all `κ > 0`. -/
theorem vmf_kernel_spherical_normalization {κ : ℝ} (hκ : 0 < κ) :
    ∫ u in (-1 : ℝ)..1, (κ / (2 * Real.sinh κ)) * Real.exp (κ * u) = 1 := by
  have hκne : κ ≠ 0 := ne_of_gt hκ
  have hsinh_pos : 0 < Real.sinh κ := Real.sinh_pos_iff.mpr hκ
  have hsinh_ne : Real.sinh κ ≠ 0 := ne_of_gt hsinh_pos
  let F : ℝ → ℝ := fun u => Real.exp (κ * u) / (2 * Real.sinh κ)
  have hderiv : ∀ u ∈ Set.uIcc (-1 : ℝ) 1,
      HasDerivAt F ((κ / (2 * Real.sinh κ)) * Real.exp (κ * u)) u := by
    intro u _
    have hlin : HasDerivAt (fun x : ℝ => κ * x) κ u := by
      simpa using (hasDerivAt_id u).const_mul κ
    have hexp : HasDerivAt (fun x : ℝ => Real.exp (κ * x)) (Real.exp (κ * u) * κ) u :=
      (Real.hasDerivAt_exp (κ * u)).comp u hlin
    convert hexp.div_const (2 * Real.sinh κ) using 1
    ring
  have hcont : Continuous (fun u : ℝ => (κ / (2 * Real.sinh κ)) * Real.exp (κ * u)) := by fun_prop
  rw [intervalIntegral.integral_eq_sub_of_hasDerivAt hderiv (hcont.intervalIntegrable (-1) 1)]
  simp only [F, mul_one, mul_neg]
  rw [← sub_div, Real.sinh_eq]
  have h2 : 2 * ((Real.exp κ - Real.exp (-κ)) / 2) = Real.exp κ - Real.exp (-κ) := by ring
  rw [h2, div_self]
  have hgt : Real.exp (-κ) < Real.exp κ := Real.exp_lt_exp.mpr (by linarith)
  linarith

end GaiaFormal.Paper1.HSMC
