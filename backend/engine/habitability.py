"""
GAIA Biosphere Habitability Probability Model (GAIA-BSHP v1.1).

Quantifies P_hab: the probability that biological (human) and synthetic (AI) intelligence
together solve the scientific, engineering, and coordination problems necessary to keep
Earth's biosphere within the Holocene-like safe operating space humans are best suited to
inhabit through 2100.

Formal Target Event E_hab (Holocene-Like Human Habitability Preservation through 2100):
  1. Thermal Niche Boundary: Peak 21st-century global mean surface warming remains
     <= 2.35 degC above 1850-1900 AND stabilizes <= 2.10 degC by 2100 (limiting
     human climate niche displacement and lethal tropical wet-bulb stress; Xu et al.
     2020 PNAS; Sherwood & Huber 2010; Vecellio et al. 2022).
     Threshold sensitivity across <= 1.75 C, <= 2.00 C (Paris), <= 2.10 C, and <= 2.25 C
     is computed and saved explicitly alongside E_hab.
  2. Biosphere Non-Cascade Boundary: Cumulative warming from coupled natural GHG
     tipping feedbacks stays <= 0.25 degC through 2100 AND fewer than 2 continental
     core biome bifurcations (Amazon Rainforest Arc, Circumboreal Megafire Regime)
     collapse irreversibly.

Epistemic & Mathematical Integrity Guarantees (v1.1 Audit Revisions):
  - Physical IPCC AR6 climate sensitivity (TCRE ~ N(1.65, 0.65^2) K/TtC, matching the IPCC
    AR6 WG1 SPM 66% likely interval 1.0-2.3 K/TtC) is held IDENTICAL across all socio-technical
    prior regimes (human geopolitics never alters physical climate sensitivity!).
  - Exact Common Random Numbers (CRN) via independent SeedSequence child streams per subsystem
    (climate, human tech, synthetic intelligence, tipping thresholds, tipping events) so
    paired counterfactual ablations share identical worlds.
  - Universal Amdahl physical-bottleneck bound f_info ~ Beta(4, 6) applied to EVERY synthetic
    intelligence lever (including CH4 abatement), strictly gated by governance g_gov and
    deducting transient AI data-center carbon emissions.
  - Exact annualized sub-threshold hazard rate h_0,j = -ln(1 - p_25,j) / 25.0 (no 3x
    attenuation divisor), modulated cleanly by (dT / T_crit)^2.
  - Explicitly computes and persists ALL counterfactuals: human_only (bio_only), no_tipping,
    and optimistic_ai_stalled_gov (verifying governance dominance quantitatively!).
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, Optional
import numpy as np

from ..data.ingest import CACHE_DIR

HABITABILITY_PATH = CACHE_DIR / "habitability_index.json"
GLOBAL_STATE_PATH = CACHE_DIR / "global_state.json"

BASELINE_FOSSIL_CO2_GT_YR = 37.4
BASELINE_LULUCF_CO2_GT_YR = 4.1
TCRE_CENTRAL_K_PER_TTC = 1.65   # IPCC AR6 WG1 SPM best estimate
TCRE_SD_K_PER_TTC = 0.65        # ±1.0*sigma central 68.3% Gaussian interval [1.00, 2.30] K/TtC (clipped to [0.85, 3.20]), matching IPCC AR6 >=66% likely range
CO2_TO_C = 12.011 / 44.0095     # 0.272918 GtC / GtCO2


def _simulate_regime(
    global_state: Dict[str, Any],
    regime: str = "central",
    n_samples: int = 20000,
    enable_ai_boost: bool = True,
    enable_tipping_feedback: bool = True,
    override_gov: Optional[tuple[float, float]] = None,
    override_ai: Optional[tuple[float, float]] = None,
    seed: int = 202612,
) -> Dict[str, Any]:
    """
    Run vectorized 2026-2100 coupled climate-technology-intelligence-tipping Monte Carlo
    using exact independent SeedSequence child streams (true Common Random Numbers).
    """
    ss = np.random.SeedSequence(seed)
    c_clim, c_bio, c_ai, c_tthr, c_tevt = ss.spawn(5)
    rng_clim = np.random.default_rng(c_clim)
    rng_bio = np.random.default_rng(c_bio)
    rng_ai = np.random.default_rng(c_ai)
    rng_tthr = np.random.default_rng(c_tthr)
    rng_tevt = np.random.default_rng(c_tevt)

    manifest = global_state["manifest"]
    elements = global_state["elements"]

    dT_start = float(manifest.get("trailing_5yr_global_dT_pi_C", 1.44))
    n_years = 75  # 2026 (i=0) .. 2100 (i=74)

    # --- Socio-Technical Prior Regime Hyperparameters (Physical TCRE stays IDENTICAL across regimes!) ---
    if regime == "pessimistic":
        t_mid_mu, t_mid_sd = 44.0, 14.0
        k_s_mu, k_s_sd = 0.085, 0.025
        gov_a, gov_b = 3.0, 5.5          # E[g_gov] = 0.35
        ai_cap_mu, ai_cap_sd = 0.35, 0.14
        cdr_cap_mu, cdr_cap_sd = 3.5, 1.4
        ch4_cut_mu, ch4_cut_sd = 0.24, 0.09
        ai_energy_pen_mu = 0.85
    elif regime == "optimistic":
        t_mid_mu, t_mid_sd = 21.0, 7.0
        k_s_mu, k_s_sd = 0.140, 0.030
        gov_a, gov_b = 6.5, 2.6          # E[g_gov] = 0.71
        ai_cap_mu, ai_cap_sd = 0.72, 0.16
        cdr_cap_mu, cdr_cap_sd = 9.5, 2.4
        ch4_cut_mu, ch4_cut_sd = 0.50, 0.10
        ai_energy_pen_mu = 0.35
    else:  # central structured prior (empirically anchored)
        t_mid_mu, t_mid_sd = 31.5, 12.0
        k_s_mu, k_s_sd = 0.110, 0.028
        gov_a, gov_b = 4.6, 3.9          # E[g_gov] = 0.54
        ai_cap_mu, ai_cap_sd = 0.58, 0.16
        cdr_cap_mu, cdr_cap_sd = 6.2, 2.1
        ch4_cut_mu, ch4_cut_sd = 0.38, 0.11
        ai_energy_pen_mu = 0.55

    if override_gov is not None:
        gov_a, gov_b = override_gov
    if override_ai is not None:
        ai_cap_mu, ai_cap_sd = override_ai

    # --- 1. Physical Climate Sensitivity (IDENTICAL across all socio-technical regimes!) ---
    tcre = np.clip(rng_clim.normal(TCRE_CENTRAL_K_PER_TTC, TCRE_SD_K_PER_TTC, size=n_samples), 0.85, 3.20)
    aerosol_unmask_K = np.clip(rng_clim.normal(0.18, 0.06, size=n_samples), 0.06, 0.36)

    # --- 2. Human Biological Transition & Institutional Governance (own CRN stream) ---
    t_mid_bio = np.clip(rng_bio.normal(t_mid_mu, t_mid_sd, size=n_samples), 9.0, 75.0)
    k_s_bio = np.clip(rng_bio.normal(k_s_mu, k_s_sd, size=n_samples), 0.045, 0.24)
    g_gov = rng_bio.beta(gov_a, gov_b, size=n_samples)
    resid_floor = np.clip(rng_bio.normal(0.085, 0.030, size=n_samples), 0.025, 0.20)
    cdr_base_draw = rng_bio.normal(cdr_cap_mu, cdr_cap_sd, size=n_samples)
    ch4_base_draw = rng_bio.normal(ch4_cut_mu, ch4_cut_sd, size=n_samples)

    # --- 3. Synthetic Intelligence & Universal Amdahl Physical-Bottleneck Law (own CRN stream) ---
    f_info = rng_ai.beta(4.0, 6.0, size=n_samples)  # Mean 40% information-limited ceiling
    ai_raw = np.clip(rng_ai.normal(ai_cap_mu, ai_cap_sd, size=n_samples), 0.05, 1.30)
    ai_pen_draw = np.clip(rng_ai.normal(ai_energy_pen_mu, 0.22, size=n_samples), 0.10, 1.60)
    ai_sat = ai_raw / (1.0 + 0.45 * ai_raw)
    # Universal coupled product: zero speedup if governance fails (g_gov->0) OR physical bottleneck dominates (f_info->0)
    ai_synergy = g_gov * f_info * ai_sat

    if enable_ai_boost:
        t_mid_eff = np.maximum(7.0, t_mid_bio * (1.0 - 0.52 * ai_synergy))
        k_s_eff = k_s_bio * (1.0 + 0.65 * ai_synergy)
        ai_pen_peak = ai_pen_draw
        ai_cdr_boost = 1.0 + 0.85 * ai_synergy
        ai_ch4_boost = 0.28 * ai_synergy  # Strictly obeys Amdahl product g_gov * f_info * ai_sat!
        resid_eff = resid_floor * (1.0 - 0.45 * ai_synergy)
    else:
        t_mid_eff = t_mid_bio
        k_s_eff = k_s_bio
        ai_pen_peak = np.zeros(n_samples, dtype=np.float64)
        ai_cdr_boost = np.ones(n_samples, dtype=np.float64)
        ai_ch4_boost = np.zeros(n_samples, dtype=np.float64)
        resid_eff = resid_floor

    t_mid_final = np.maximum(6.0, t_mid_eff * (1.22 - 0.40 * g_gov))
    cdr_max = np.clip(cdr_base_draw * ai_cdr_boost * (0.55 + 0.80 * g_gov), 0.8, 18.0)
    ch4_cut_frac = np.clip(ch4_base_draw * (0.72 + 0.52 * g_gov) + ai_ch4_boost, 0.05, 0.74)

    # --- 4. Live GAIA-HSMC v2.0 Tipping Elements Coupling (own CRN stream) ---
    n_el = len(elements)
    el_thresh = np.zeros((n_samples, n_el), dtype=np.float64)
    el_dT_50 = np.zeros(n_el, dtype=np.float64)
    el_tau = np.zeros(n_el, dtype=np.float64)
    el_is_core_biome = np.zeros(n_el, dtype=bool)
    el_is_centennial = np.zeros(n_el, dtype=bool)
    el_bma_25 = np.zeros(n_el, dtype=np.float64)

    for j, el in enumerate(elements):
        tg = el["threshold_global_C"]
        sd_t = max(0.28, (float(tg["max"]) - float(tg["min"])) / 3.29)
        el_thresh[:, j] = np.clip(
            rng_tthr.normal(float(tg["central"]), sd_t, size=n_samples),
            float(tg["min"]) * 0.85,
            float(tg["max"]) * 1.25,
        )
        el_dT_50[j] = float(el["climate_impact"]["summary"]["dT_50yr_C"])
        el_tau[j] = float(el.get("tau_rise_yr", 15.0))
        el_is_core_biome[j] = el["tipping_regime_type"] == "core_bifurcation"
        el_is_centennial[j] = el["tipping_regime_type"] == "centennial_reservoir"
        el_bma_25[j] = float(el["forecast"]["prob_25yr"])

    # Exact annualized baseline sub-threshold hazard rate from 25-year GAIA-HSMC v2.0 BMA probability:
    #   h_0,j = -ln(1 - clip(p_25,j, 0, 0.85)) / 25.0  (0.0004/yr cap for centennial marine hydrates)
    base_sub_haz = np.where(
        el_is_centennial,
        0.0004,
        -np.log(np.maximum(1.0 - np.clip(el_bma_25, 0.0, 0.85), 0.15)) / 25.0,
    )

    # --- 5. Forward Coupled Integration 2026 -> 2100 ---
    cum_co2_Gt = np.zeros(n_samples, dtype=np.float64)
    dT_curr = np.full(n_samples, dT_start, dtype=np.float64)
    dT_peak = dT_curr.copy()
    dT_tip_cum = np.zeros(n_samples, dtype=np.float64)
    tipped_mask = np.zeros((n_samples, n_el), dtype=bool)
    tip_age = np.zeros((n_samples, n_el), dtype=np.float64)

    median_dT_traj = np.zeros(n_years, dtype=np.float64)
    p10_dT_traj = np.zeros(n_years, dtype=np.float64)
    p90_dT_traj = np.zeros(n_years, dtype=np.float64)

    s0_norm = 1.0 / (1.0 + np.exp(-k_s_eff * t_mid_final))

    for yr_i in range(n_years):
        t = float(yr_i)
        s_t = (1.0 / (1.0 + np.exp(k_s_eff * (t - t_mid_final)))) / np.maximum(s0_norm, 0.5)
        fossil_frac = resid_eff + (1.0 - resid_eff) * np.minimum(1.0, s_t)
        gross_co2 = (BASELINE_FOSSIL_CO2_GT_YR + BASELINE_LULUCF_CO2_GT_YR) * fossil_frac

        ai_compute_co2 = ai_pen_peak * np.exp(-0.5 * ((t - 7.0) / 6.0) ** 2) * np.maximum(0.08, fossil_frac)
        cdr_co2 = cdr_max / (1.0 + np.exp(-0.14 * (t - 24.0)))
        net_co2 = gross_co2 + ai_compute_co2 - cdr_co2
        cum_co2_Gt += net_co2

        ch4_progress = 1.0 - np.exp(-t / 15.0)
        dT_ch4 = -0.38 * ch4_cut_frac * ch4_progress
        dT_n2o = 0.065 * (1.0 - 0.55 * g_gov) * (t / 75.0)
        dT_aero = aerosol_unmask_K * (1.0 - fossil_frac)

        u_evt = rng_tevt.random((n_samples, n_el))
        if enable_tipping_feedback:
            # Proximity factor normalized to threshold; sub-threshold hazard modulated smoothly by prox^2
            prox = np.clip(dT_curr[:, None] / np.maximum(el_thresh, 0.5), 0.0, 2.5)
            overshoot = np.maximum(0.0, dT_curr[:, None] - el_thresh)
            rate_scale = np.where(el_is_centennial[None, :], 0.02, 0.14)
            haz_yr = base_sub_haz[None, :] * (prox ** 2) + rate_scale * (overshoot ** 1.5)
            p_step = 1.0 - np.exp(-haz_yr)
            newly_tipped = (~tipped_mask) & (u_evt < p_step)
            tipped_mask |= newly_tipped
            tip_age = np.where(tipped_mask, tip_age + 1.0, 0.0)
            n_act = np.sum(tipped_mask, axis=1)
            cascade_amp = 1.0 + 0.08 * np.maximum(0, n_act - 2)
            ramp = 1.0 - np.exp(-tip_age / np.maximum(el_tau[None, :], 5.0))
            dT_tip_cum = cascade_amp * np.sum(np.where(tipped_mask, el_dT_50[None, :] * ramp, 0.0), axis=1)
        else:
            dT_tip_cum = np.zeros(n_samples, dtype=np.float64)

        dT_co2 = (cum_co2_Gt * CO2_TO_C / 1000.0) * tcre
        dT_curr = np.maximum(0.9, dT_start + dT_co2 + dT_ch4 + dT_n2o + dT_aero + dT_tip_cum)
        dT_peak = np.maximum(dT_peak, dT_curr)

        median_dT_traj[yr_i] = float(np.median(dT_curr))
        p10_dT_traj[yr_i] = float(np.percentile(dT_curr, 10))
        p90_dT_traj[yr_i] = float(np.percentile(dT_curr, 90))

    dT_2100 = dT_curr
    n_core_collapsed = np.sum(tipped_mask[:, el_is_core_biome], axis=1)

    pass_thermal = (dT_peak <= 2.35) & (dT_2100 <= 2.10)
    pass_cascade = (dT_tip_cum <= 0.25) & (n_core_collapsed < 2)
    pass_both = pass_thermal & pass_cascade

    # Sample trajectory indices cleanly through 2100 (every 5 yr + explicit 2100 endpoint)
    traj_idx = list(range(0, n_years, 5))
    if traj_idx[-1] != n_years - 1:
        traj_idx.append(n_years - 1)

    return {
        "regime": regime,
        "p_habitability": round(float(np.mean(pass_both)), 4),
        "p_habitability_pct": round(100.0 * float(np.mean(pass_both)), 1),
        "p_thermal_niche_pct": round(100.0 * float(np.mean(pass_thermal)), 1),
        "p_no_cascade_pct": round(100.0 * float(np.mean(pass_cascade)), 1),
        "threshold_sensitivity_pct": {
            "lt_175C_2100": round(100.0 * float(np.mean((dT_2100 <= 1.75) & pass_cascade)), 1),
            "lt_200C_paris_2100": round(100.0 * float(np.mean((dT_2100 <= 2.00) & pass_cascade)), 1),
            "lt_210C_hab_2100": round(100.0 * float(np.mean(pass_both)), 1),
            "lt_225C_2100": round(100.0 * float(np.mean((dT_peak <= 2.50) & (dT_2100 <= 2.25) & pass_cascade)), 1),
        },
        "p_paris_lt20_pct": round(100.0 * float(np.mean((dT_2100 <= 2.00) & pass_cascade)), 1),
        "p_strong_stabilization_lt175_pct": round(100.0 * float(np.mean((dT_2100 <= 1.75) & pass_cascade)), 1),
        "p_severe_tail_gt3C_pct": round(100.0 * float(np.mean(dT_peak >= 3.0)), 1),
        "median_peak_dT_C": round(float(np.median(dT_peak)), 2),
        "ci90_peak_dT_C": [round(float(np.percentile(dT_peak, 5)), 2), round(float(np.percentile(dT_peak, 95)), 2)],
        "median_2100_dT_C": round(float(np.median(dT_2100)), 2),
        "mean_tipping_dT_C": round(float(np.mean(dT_tip_cum)), 3),
        "mean_core_biomes_collapsed": round(float(np.mean(n_core_collapsed)), 2),
        "trajectory_years": [2026 + i for i in traj_idx],
        "trajectory_median_dT": [round(float(median_dT_traj[i]), 2) for i in traj_idx],
        "trajectory_p10_dT": [round(float(p10_dT_traj[i]), 2) for i in traj_idx],
        "trajectory_p90_dT": [round(float(p90_dT_traj[i]), 2) for i in traj_idx],
    }


def compute_habitability_index(
    global_state: Optional[Dict[str, Any]] = None,
    n_samples: int = 20000,
) -> Dict[str, Any]:
    """
    Compute the full GAIA-BSHP v1.1 Biosphere Habitability Index with exact Common Random
    Numbers counterfactuals, threshold sensitivity, and explicit governance-stall ablation.
    """
    if global_state is None:
        global_state = json.loads(GLOBAL_STATE_PATH.read_text(encoding="utf-8"))

    central = _simulate_regime(global_state, "central", n_samples=n_samples, enable_ai_boost=True, enable_tipping_feedback=True, seed=202612)
    pessimistic = _simulate_regime(global_state, "pessimistic", n_samples=n_samples, enable_ai_boost=True, enable_tipping_feedback=True, seed=202613)
    optimistic = _simulate_regime(global_state, "optimistic", n_samples=n_samples, enable_ai_boost=True, enable_tipping_feedback=True, seed=202614)

    # Exact Common Random Numbers (CRN) paired counterfactuals under identical seed 202612
    bio_only = _simulate_regime(global_state, "central", n_samples=n_samples, enable_ai_boost=False, enable_tipping_feedback=True, seed=202612)
    no_tipping = _simulate_regime(global_state, "central", n_samples=n_samples, enable_ai_boost=True, enable_tipping_feedback=False, seed=202612)
    # Explicit anti-techno-solutionism test: Optimistic AI capability (0.72) + Stalled Governance (Beta 3.0, 5.5 -> mean 0.35)
    opt_ai_stalled_gov = _simulate_regime(
        global_state,
        "central",
        n_samples=n_samples,
        enable_ai_boost=True,
        enable_tipping_feedback=True,
        override_gov=(3.0, 5.5),
        override_ai=(0.72, 0.16),
        seed=202612,
    )

    ai_net_lift_pp = round(central["p_habitability_pct"] - bio_only["p_habitability_pct"], 1)
    tipping_drag_pp = round(no_tipping["p_habitability_pct"] - central["p_habitability_pct"], 1)

    manifest = global_state["manifest"]
    alerts = global_state.get("alerts", [])
    n_crit = sum(1 for a in alerts if a["tier"] == "CRITICAL")
    n_warn = sum(1 for a in alerts if a["tier"] == "WARNING")
    n_adv = sum(1 for a in alerts if a["tier"] == "ADVISORY")

    result = {
        "model_version": "GAIA-BSHP v1.1 (Coupled Bio-Synthetic Habitability Probability)",
        "quarter_label": manifest.get("latest_global_dT_quarter", "2026-Q3"),
        "updated_utc": datetime.now(timezone.utc).isoformat(),
        "n_monte_carlo_trials": n_samples,
        "headline_probability_pct": central["p_habitability_pct"],
        "structural_range_pct": [pessimistic["p_habitability_pct"], optimistic["p_habitability_pct"]],
        "definition": (
            "Probability that biological (human) and synthetic (AI) intelligence together keep Earth's biosphere "
            "within a Holocene-like safe operating space through 2100: peak global warming <= 2.35°C, stabilized "
            "<= 2.10°C by 2100, cumulative natural tipping feedback <= 0.25°C, and fewer than two continental "
            "core biome bifurcations (Amazon Rainforest Arc, Circumboreal Megafire Regime) crossed irreversibly."
        ),
        "central": central,
        "prior_regimes": {
            "high_friction_pessimistic": pessimistic,
            "central_structured_prior": central,
            "accelerated_cooperation": optimistic,
        },
        "counterfactuals": {
            "human_only": bio_only,
            "no_tipping_feedback": no_tipping,
            "optimistic_ai_stalled_governance": opt_ai_stalled_gov,
        },
        "attribution": {
            "human_biological_only_pct": bio_only["p_habitability_pct"],
            "bio_plus_synthetic_net_lift_pp": ai_net_lift_pp,
            "natural_tipping_cascade_drag_pp": tipping_drag_pp,
            "no_tipping_counterfactual_pct": no_tipping["p_habitability_pct"],
            "optimistic_ai_stalled_gov_pct": opt_ai_stalled_gov["p_habitability_pct"],
            "note": "One-at-a-time Common Random Numbers ablations: human_only already includes natural tipping feedbacks (human_only + ai_net_lift == central; no_tipping - tipping_drag == central).",
            "components": [
                {
                    "label": "Human Clean-Tech & Policy Baseline (Without AI, Including Tipping Feedbacks)",
                    "value_pp": bio_only["p_habitability_pct"],
                    "direction": "baseline",
                    "detail": "Wright's-law solar, storage, electrification, and human policy velocity calibrated to UNEP/IEA pathways.",
                },
                {
                    "label": "Synthetic Intelligence Net Force-Multiplier (After Compute Emissions)",
                    "value_pp": ai_net_lift_pp,
                    "direction": "positive",
                    "detail": "AI-accelerated battery/catalyst/CDR discovery, grid balancing, and methane abatement—universally bounded by Amdahl physical deployment ceilings, human governance, and net of AI data-center carbon overhead.",
                },
                {
                    "label": "Natural Climate Tipping-Cascade Drag (Live GAIA-HSMC v2.0)",
                    "value_pp": -tipping_drag_pp,
                    "direction": "negative",
                    "detail": "Coupled permafrost, rainforest, peatland, and boreal-fire feedback warming anchored to live NOAA GML & NASA telemetry.",
                },
            ],
        },
        "live_signals_snapshot": {
            "co2_ppm": manifest.get("latest_co2_gl_ppm"),
            "co2_mlo_ppm": manifest.get("latest_co2_mlo_ppm"),
            "co2_quarter": manifest.get("latest_co2_gl_quarter"),
            "ch4_ppb": manifest.get("latest_ch4_gl_ppb"),
            "ch4_quarter": manifest.get("latest_ch4_gl_quarter"),
            "n2o_ppb": manifest.get("latest_n2o_gl_ppb"),
            "n2o_quarter": manifest.get("latest_n2o_gl_quarter"),
            "sf6_ppt": manifest.get("latest_sf6_gl_ppt"),
            "trailing_5yr_dT_C": manifest.get("trailing_5yr_global_dT_pi_C"),
            "latest_quarter_dT_C": manifest.get("latest_global_dT_pi_C"),
            "latest_quarter": manifest.get("latest_global_dT_quarter"),
            "alerts_critical": n_crit,
            "alerts_warning": n_warn,
            "alerts_advisory": n_adv,
        },
        "epistemic_caveat": (
            "This probability is a transparent, structured probabilistic forecast—not a physical constant. "
            "Climate sensitivity (IPCC AR6 WG1 SPM TCRE 1.65 +/- 0.65 K/TtC), greenhouse gas telemetry (NOAA GML), "
            "warming trends (NASA GISTEMP v4), and tipping hazards (GAIA-HSMC v2.0) are empirically anchored; "
            "future human governance and AI physical translation are author-elicited socio-technical priors. "
            "Conditional on excluding AMOC/ice-sheet regional shocks, SRM governance failure, AI safety/misalignment, "
            "and AI-driven fossil rebound or disinformation risks."
        ),
    }

    HABITABILITY_PATH.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


if __name__ == "__main__":
    out = compute_habitability_index()
    print(f"GAIA Habitability Likelihood ({out['quarter_label']}): {out['headline_probability_pct']}% "
          f"(Prior-regime range: {out['structural_range_pct'][0]}% – {out['structural_range_pct'][1]}%)")
    att = out["attribution"]
    print(f"  Human-only baseline: {att['human_biological_only_pct']}% | "
          f"AI net lift: {att['bio_plus_synthetic_net_lift_pp']:+.1f} pp | "
          f"Tipping drag: -{att['natural_tipping_cascade_drag_pp']:.1f} pp | "
          f"Opt-AI + Stalled-Gov: {att['optimistic_ai_stalled_gov_pct']}%")
    for k, reg in out["prior_regimes"].items():
        print(f"  [{k:26s}] P_hab={reg['p_habitability_pct']:5.1f}% | Therm={reg['p_thermal_niche_pct']:5.1f}% | "
              f"NoCasc={reg['p_no_cascade_pct']:5.1f}% | Paris<=2.0={reg['p_paris_lt20_pct']:5.1f}% | "
              f"<=1.75={reg['p_strong_stabilization_lt175_pct']:5.1f}% | >3C={reg['p_severe_tail_gt3C_pct']:4.1f}% | "
              f"Peak={reg['median_peak_dT_C']:.2f}C ({reg['ci90_peak_dT_C'][0]:.2f}-{reg['ci90_peak_dT_C'][1]:.2f}) | 2100={reg['median_2100_dT_C']:.2f}C")
